require("dotenv").config()

const fs = require("fs")
const path = require("path")
const axios = require("axios")
// Timeout default untuk semua request HTTP command (dulu tanpa timeout → command bisa
// menggantung selamanya kalau API pihak ketiga tidak merespons)
axios.defaults.timeout = axios.defaults.timeout || 60000
const similarity = require("similarity")
const chalk = require("chalk")

const chessHandler = require("./lib/chess/handler.js")
const { aiChat, cleanAiText } = require("./lib/ai.js")
const { db, initDB, forgetMessage } = require("./lib/db.js")
const mongoose = require("mongoose")
const { connect, User } = require("./lib/mongo")
const { createRpgStore } = require("./lib/rpgStore")
const { parseOwnerNumbers } = require("./lib/owner")
const { hitLimit } = require("./lib/rateLimit")
const dura = require("./lib/durability")
const { migrateGachaItems } = require("./lib/inventory")
const { handleSuitChoice } = require("./lib/suit")
const { guardSocket } = require("./lib/safeMedia")
const { logger } = require("./lib/logger")
const jidUtil = require("./lib/jid")
const logCmd = logger("CMD")
const logBoot = logger("BOOT")

const { downloadContentFromMessage, jidDecode } = require("@whiskeysockets/baileys")

const getMediaType = (message) => {
  if (!message) return null
  if (message.imageMessage) return "image"
  if (message.videoMessage) return "video"
  if (message.stickerMessage) return "sticker"
  return null
}

global.chessGames = global.chessGames || {}
global.shimiCooldown = {}
global.simiCooldown = {}
global.suit = global.suit || {}
global.shimi = global.shimi || {}
global.simi = global.simi || {}
global.rpg = {}
// Room game disimpan di sini, bukan di socket, supaya tidak hilang saat reconnect
global.gameRooms = global.gameRooms || { game: {}, ttt: {}, werewolf: {} }

const store = createRpgStore({
  User,
  isConnected: () => mongoose.connection.readyState === 1,
  dbPath: "./database/userRPG.json",
  log: logger("DB")
})

global.SHIMI_PROMPT = `Kamu adalah SHIMI. Kepribadian: Feminim, Slayy, Gaul, Bestie vibes, Ramah dan playful. Gaya bicara: Bahasa Indonesia gaul, santai, jawaban singkat. Panggilan favorit ke user: "bestiee". Usahakan setiap balasan diakhiri dengan kata "bestiee". Emoji: 🥰 😘 🤭 😍 😋 😜 ❤ 💋 💅 🤣 💖 😭 😱`
global.SIMI_PROMPT = `Kamu adalah SIMI. Kepribadian: Ceria, polos, menggemaskan, ramah. Gaya bicara: Kalimat pendek, bahasa sederhana, nada ceria, pakai emoji 😊✨🐻. Jangan pakai kata kasar. Fokus jawab sesuai pertanyaan.`

const decodeJid = (jid) => {
  if (!jid) return jid
  if (/:\d+@/gi.test(jid)) {
    const decode = jidDecode(jid) || {}
    return (decode.user && decode.server && decode.user + "@" + decode.server) || jid
  }
  return jid
}

const funcs = {
  saveRPG: (userId) => store.save(userId),

  // Pindahkan data RPG yang tersimpan dengan kunci LID (@lid) ke kunci nomor HP.
  // Tanpa argumen: migrasi semua LID yang pemetaannya sudah diketahui.
  migrateLidUsers: (lidJid, pnJid) => {
    let moved
    if (lidJid && pnJid) {
      moved = jidUtil.migrateUserData(global.rpg, lidJid, pnJid) ? [[lidJid, pnJid]] : []
    } else {
      moved = jidUtil.migrateAll(global.rpg)
    }
    if (!moved.length) return moved
    for (const [lid, pn] of moved) logBoot.info(`Data user ${lid} dipindah ke ${pn}`)
    store.moveKeys(moved).catch((e) => logBoot.warn("Migrasi LID -> nomor HP gagal disimpan:", e.message))
    return moved
  },

  runtime: (s) => {
    s = Number(s)
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600),
      m = Math.floor((s % 3600) / 60), sc = Math.floor(s % 60)
    return (d > 0 ? d + "h " : "") + (h > 0 ? h + "j " : "") + (m > 0 ? m + "m " : "") + sc + "d"
  },

  checkUser: (s) => {
    if (!global.rpg[s]) {
      global.rpg[s] = {
        registered: false, regTime: 0, name: "", premium: false, premiumTime: 0,
        money: 10000, exp: 0, level: 1, health: 100, maxHealth: 100, limit: 10,
        potion: 0, umpan: 0, kayu: 0, batu: 0, besi: 0, emas: 0, diamond: 0,
        ikan: 0, ikan_mas: 0, ikan_lele: 0, ikan_paus: 0, kepiting: 0,
        common: 0, uncommon: 0, mythic: 0, legendary: 0, sampah: 0,
        sword: null, armor: null, rod: null, durability: { sword: 0, armor: 0, rod: 0 },
        pet_wolf: 0, pet_dragon: 0, pet_cat: 0,
        mining_charm: 0, fishing_charm: 0, hunter_charm: 0,
        adventure_badge: 0, golden_emblem: 0,
        gacha_ticket: 0, gacha_pity: 0, gacha_history: [],
        lastAdventure: 0, lastFishing: 0, lastHunt: 0, lastMining: 0,
        lotre: 0, investasi: [], afk: 0, afkReason: "",
        lastDaily: 0, lastWeekly: 0, lastMonthly: 0, lastYearly: 0,
        lastMaling: 0, lastRampok: 0
      }
      if (process.env.MONGO_URI && !store.isSynced()) global.rpg[s]._offlineNew = true
      funcs.saveRPG(s).catch(() => {})
    }
    const u = global.rpg[s]
    if (!u.durability) u.durability = { sword: 0, armor: 0, rod: 0 }
    const tierMap = ["stone", "iron", "gold", "diamond", "netherite"]
    for (const eq of ["sword", "armor", "rod"]) {
      if (typeof u[eq] === "number") u[eq] = tierMap[u[eq] - 1] || null
    }
    const validTier = ["stone", "iron", "gold", "diamond", "netherite"]
    for (const eq of ["sword", "armor", "rod"]) {
      if (!validTier.includes(u[eq])) u[eq] = null
    }
    // Hanya isi durability yang belum pernah ada. Nilai 0 berarti rusak dan harus
    // di-.repair, jangan diisi ulang di sini.
    for (const eq of ["sword", "armor", "rod"]) {
      if (typeof u.durability[eq] !== "number") u.durability[eq] = u[eq] ? dura.max(u[eq]) : 0
    }
    migrateGachaItems(u)
    if (!Array.isArray(u.gacha_history)) u.gacha_history = []
    if (!Array.isArray(u.investasi)) u.investasi = []
    const defaults = { premiumTime: 0, lotre: 0, lastDaily: 0, lastWeekly: 0, lastMonthly: 0, lastYearly: 0, afk: 0, afkReason: "" }
    for (const [key, val] of Object.entries(defaults)) {
      if (u[key] === undefined) u[key] = val
    }
  },

  downloadMedia: async (media, type, maxBytes = 50 * 1024 * 1024) => {
    // Kumpulkan chunk lalu Buffer.concat SEKALI — menghindari O(n²) copy
    // dan churn GC pada media besar (memory leak di host RAM terbatas).
    const stream = await downloadContentFromMessage(media, type)
    const chunks = []
    let size = 0
    for await (const chunk of stream) {
      size += chunk.length
      if (size > maxBytes) throw new Error(`File terlalu besar (maks ${Math.round(maxBytes / 1024 / 1024)} MB)`)
      chunks.push(chunk)
    }
    return Buffer.concat(chunks, size)
  },

  cekLevel: (s) => {
    const u = global.rpg[s]
    if (!u) return false
    let naik = false
    while (u.exp >= u.level * 500) {
      u.exp -= u.level * 500
      u.level++
      u.maxHealth += 20
      u.health = u.maxHealth
      u.money += 1000
      naik = true
    }
    if (naik) funcs.saveRPG(s).catch(() => {})
    return naik
  }
}

const commands = new Map()
const cmdFolder = path.join(__dirname, "database", "commands")

const failedCommands = []
const readCommands = async () => {
  commands.clear()
  failedCommands.length = 0
  if (!fs.existsSync(cmdFolder)) fs.mkdirSync(cmdFolder, { recursive: true })
  const files = fs.readdirSync(cmdFolder).filter((f) => f.endsWith(".js"))
  console.log("📂 Files:", files)
  for (const file of files) {
    try {
      delete require.cache[require.resolve(path.join(cmdFolder, file))]
      const cmd = require(path.join(cmdFolder, file))
      // Hanya daftarkan module yang benar-benar command (punya execute).
      // Ini mencegah library internal (mis. helper game) ikut jadi command.
      if (cmd?.name && typeof cmd.execute === "function") {
        commands.set(cmd.name, cmd)
        console.log(`✅ Loaded: ${cmd.name}`)
      } else {
        logBoot.warn(`${file} dilewati: tidak punya 'name' atau 'execute'`)
      }
    } catch (e) {
      // Command yang gagal di-load = command itu diam saja saat dipanggil.
      // Tampilkan stack supaya baris penyebabnya kelihatan.
      failedCommands.push(file)
      logBoot.error(`Gagal load command ${file}:`, e)
    }
  }
  console.log(`🔥 Total commands: ${commands.size}`)
  if (failedCommands.length) logBoot.warn(`${failedCommands.length} command gagal di-load: ${failedCommands.join(", ")}`)
}

async function init() {
  try {
    await initDB()
  } catch (err) {
    console.error("Local SQLite DB failed to initialize:", err.message)
  }

  store.loadLocal()
  // Berlaku juga kalau MongoDB baru tersambung belakangan
  mongoose.connection.on("connected", () => {
    store.sync().catch((e) => logBoot.warn("Sinkronisasi data RPG ke MongoDB gagal:", e.message))
  })
  if (process.env.MONGO_URI) setInterval(() => connect().catch(() => {}), 5 * 60 * 1000).unref()
  try {
    const ok = await connect()
    if (!ok) throw new Error("MongoDB tidak tersambung (lihat log [MONGO] di atas)")
    await store.sync()
  } catch (e) {
    logBoot.warn(`Data user dimuat dari JSON lokal, bukan MongoDB: ${e.message}`)
  }
  await readCommands()
}

// Disimpan supaya tes bisa menunggu sampai data & command selesai dimuat
const ready = init().then(() => true, (e) => { logBoot.error("Inisialisasi handler gagal:", e); return false })

const shimiFastReply = {
  oy: "apa bestiee??🥰", oyy: "apa bestiee??🥰",
  oi: "kenapa bestiee??🤭", oii: "kenapa bestiee??🤭",
  hi: "hi juga bestiee🥰", hai: "hai juga bestiee🥰",
  halo: "halo juga bestiee🥰", shimi: "iya bestiee🤭", shimii: "iya bestiee🤭",
  "lu siapa": "temenmu yang slayy dan mengbotyy💅💋",
  "siapa lu": "temenmu yang slayy dan mengbotyy💅💋",
}

const simiFastReply = {
  hai: "haiii 😊", halo: "halo 😊", hi: "hii ✨",
  simi: "iyaaa 😊", simii: "iyaaa 😊",
  "kamu siapa": "aku simi 😊", "siapa kamu": "aku simi, temennyaa kamu ✨",
}

// Cache JID owner (termasuk LID-nya). Pemetaan LID -> nomor HP ada di lib/jid.js
const ownerJidCache = new Set()
const ownerNumbers = parseOwnerNumbers(process.env.OWNER_NUMBERS)
if (!ownerNumbers.length) logBoot.warn("OWNER_NUMBERS kosong atau tidak valid: tidak ada yang dianggap owner")

// Command yang memakai kuota AI berbayar
const AI_COMMANDS = new Set(["ai", "aiimg", "say", "remini"])
// Command yang hak aksesnya wajib dicek ke WhatsApp saat itu juga, bukan dari cache
const ADMIN_COMMANDS = new Set(["adduser", "kick", "promote", "demote", "del", "hidetag", "tagall"])

const isAdminRole = (p) => p.admin === "admin" || p.admin === "superadmin" || p.admin === true
const isAdminOf = (participants, ...ids) => {
  const known = ids.filter(Boolean)
  return participants.some((p) => isAdminRole(p) && (
    known.includes(jidUtil.participantJid(p)) || known.includes(jidUtil.normalizeJid(p.id)) ||
    known.includes(jidUtil.participantLid(p))
  ))
}

// Kirim error ke owner via WA, maksimal 1x per 10 menit per jenis error
// supaya error berulang tidak membanjiri chat owner (dan memicu spam-check WA).
const ownerNotified = new Map()
let ownerSock = null
function notifyOwner(text, key) {
  const to = ownerNumbers[0]
  if (!to || !ownerSock || process.env.NOTIFY_OWNER_ERRORS === "false") return
  const jid = to + "@s.whatsapp.net"
  const now = Date.now()
  if (now - (ownerNotified.get(key) || 0) < 10 * 60 * 1000) return
  ownerNotified.set(key, now)
  if (ownerNotified.size > 200) {
    for (const [k, t] of ownerNotified) if (now - t >= 10 * 60 * 1000) ownerNotified.delete(k)
  }
  ownerSock.sendMessage(jid, { text }).catch((e) => logCmd.warn("Gagal kirim notifikasi error ke owner:", e.message))
}

module.exports = async function ryzuHandler(ryzu, m) {
  ownerSock = ryzu
  guardSocket(ryzu)
  try {
    const msg = m.messages[0]
    if (!msg || !msg.message) return
    // Chat dengan pesan sementara membungkus isi pesan. Dibuka sekali di sini supaya
    // semua command (balasan game, sticker, .del, dst.) membaca bentuk yang sama.
    if (msg.message.ephemeralMessage?.message) msg.message = msg.message.ephemeralMessage.message

    const msgId = msg.key.id
    const from = msg.key.remoteJid
    if (!from || from === "status@broadcast") return

    const isGroup = from.endsWith("@g.us")

    // === SENDER ===
    let sender
    if (isGroup) {
      sender = msg.key.participant || msg.participant || msg.key.remoteJid
    } else {
      // Pesan dari HP nomor bot sendiri: pengirimnya bot, bukan lawan chat
      sender = (msg.key.fromMe && (ryzu.user?.id || ryzu.authState?.creds?.me?.id)) || msg.key.remoteJid
    }

    // Pelajari pasangan LID <-> nomor HP dari key pesan (senderPn/participantPn)
    jidUtil.learnFromKey(msg.key)
    const rawSenderId = decodeJid(sender)
    let senderId = rawSenderId
    const pushname = msg.pushName || "User"

    // === BOT IDENTITY ===
    const botId = jidUtil.normalizeJid(decodeJid(ryzu.user?.id || ryzu.authState?.creds?.me?.id))
    const botLid = ryzu.user?.lid ? jidUtil.normalizeJid(ryzu.user.lid) : null

    // === GRUP METADATA ===
    // Dilakukan AWAL agar LID bisa di-resolve sebelum cek isCreator
    let groupMetadata = null
    let participants = []
    let isAdmin = false
    let isBotAdmin = false

    if (isGroup) {
      try {
        global.groupCache = global.groupCache || new Map()
        const cached = global.groupCache.get(from)
        // Gunakan cache jika masih baru (< 5 menit)
        if (cached && (Date.now() - cached.time < 5 * 60 * 1000)) {
          groupMetadata = cached.data
        } else {
          groupMetadata = await ryzu.groupMetadata(from)
          if (groupMetadata) {
            global.groupCache.set(from, { data: groupMetadata, time: Date.now() })
          }
        }
      } catch (err) {
        // Jika fetch gagal (e.g. rate limit), gunakan cache lama jika ada
        const cached = global.groupCache?.get(from)
        if (cached) groupMetadata = cached.data
      }

      if (groupMetadata) {
        participants = groupMetadata?.participants || []

        // Simpan mapping LID -> nomor HP dari metadata grup
        if (jidUtil.learnFromParticipants(participants) > 0) funcs.migrateLidUsers()

        for (const p of participants) {
          const pNum = jidUtil.userPart(jidUtil.participantJid(p))
          // Kalau participant ini adalah owner, cache JID-nya (termasuk LID)
          if (ownerNumbers.includes(pNum)) {
            ownerJidCache.add(jidUtil.normalizeJid(p.id))
            const pLid = jidUtil.participantLid(p)
            if (pLid) ownerJidCache.add(pLid)
          }
        }
        senderId = await jidUtil.resolveJid(rawSenderId, ryzu)
        isAdmin = isAdminOf(participants, senderId, jidUtil.normalizeJid(rawSenderId))
        isBotAdmin = isAdminOf(participants, botId, botLid)
      }
    }

    // === RESOLVE NOMOR DARI LID ===
    // senderId selalu diusahakan berupa nomor HP (628xxx@s.whatsapp.net), bukan LID.
    senderId = await jidUtil.resolveJid(senderId, ryzu)
    if (jidUtil.isLid(rawSenderId) && !jidUtil.isLid(senderId)) {
      funcs.migrateLidUsers(jidUtil.normalizeJid(rawSenderId), senderId)
    }
    const resolvedNum = jidUtil.isLid(senderId) ? "" : jidUtil.userPart(senderId).replace(/[^0-9]/g, "")

    const isCreator =
      ownerJidCache.has(senderId) ||                          // JID sudah dikenal owner
      ownerJidCache.has(jidUtil.normalizeJid(rawSenderId)) || // LID owner yang sudah dikenal
      ownerNumbers.includes(resolvedNum)                      // Nomor lengkap harus sama persis

    const _baseMsg = msg.message?.ephemeralMessage?.message || msg.message
    let rawText = (
      _baseMsg?.conversation ||
      _baseMsg?.extendedTextMessage?.text ||
      _baseMsg?.imageMessage?.caption ||
      _baseMsg?.videoMessage?.caption ||
      _baseMsg?.audioMessage?.caption ||
      _baseMsg?.documentMessage?.caption ||
      _baseMsg?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
      _baseMsg?.buttonsResponseMessage?.selectedDisplayText ||
      _baseMsg?.listResponseMessage?.singleSelectReply?.selectedRowId ||
      _baseMsg?.listResponseMessage?.title ||
      ""
    ).trim()

    // ─── HANDLE NATIVE FLOW INTERACTIVE MESSAGE RESPONSE ───────────────────
    const interactiveResp = msg.message?.interactiveResponseMessage ||
                            msg.message?.viewOnceMessage?.message?.interactiveResponseMessage ||
                            msg.message?.viewOnceMessageV2?.message?.interactiveResponseMessage ||
                            msg.message?.ephemeralMessage?.message?.interactiveResponseMessage ||
                            msg.message?.ephemeralMessage?.message?.viewOnceMessage?.message?.interactiveResponseMessage ||
                            msg.message?.ephemeralMessage?.message?.viewOnceMessageV2?.message?.interactiveResponseMessage;
    if (interactiveResp) {
      const nf = interactiveResp.nativeFlowResponseMessage
      if (nf?.paramsJson) {
        try {
          const params = JSON.parse(nf.paramsJson);
          const id = params.id || params.selected_id || params.selectedId
          if (id) rawText = String(id);
        } catch (e) {
          console.error("Failed to parse nativeFlowResponseMessage paramsJson:", e);
        }
      } else if (interactiveResp.singleSelectReply?.selectedRowId) {
        rawText = interactiveResp.singleSelectReply.selectedRowId;
      }
      if (!rawText) rawText = String(interactiveResp.body?.text || "").trim()
      console.log(`[MENU] Respon tombol: name=${nf?.name || "-"} params=${String(nf?.paramsJson || "").slice(0, 120)} → ${rawText || "(kosong)"}`)
    }

    // Tombol model lama (buttons/template): pakai id-nya, bukan teks labelnya
    const legacyBtnId = _baseMsg?.buttonsResponseMessage?.selectedButtonId || _baseMsg?.templateButtonReplyMessage?.selectedId
    if (legacyBtnId) rawText = String(legacyBtnId).trim()

    // Klik tombol yang sampai sebagai teks label biasa ("Help", "Kontak Owner")
    if (rawText && !/^[\\/!#.]/.test(rawText) && rawText.length <= 30) {
      const quotedId = _baseMsg?.extendedTextMessage?.contextInfo?.stanzaId || interactiveResp?.contextInfo?.stanzaId
      const byLabel = require("./lib/menuPicker").pickByLabel({ msgId: quotedId, chat: from, text: rawText })
      if (byLabel) rawText = byLabel
    }

    // Vote polling tidak dipakai bot: abaikan
    if (msg.message?.pollUpdateMessage) return

    // ─── MENU: BALAS ANGKA KE PESAN MENU ───────────────────────────────────
    // Balasan "3" ke pesan menu bot diubah jadi command (mis. ".menu games").
    if (/^\d{1,2}$/.test(rawText)) {
      const replyTo = _baseMsg?.extendedTextMessage?.contextInfo?.stanzaId
      const picked = replyTo && require("./lib/menuPicker").pickByNumber(replyTo, rawText)
      if (picked) rawText = picked
    }

    const sendMsg = async (content, options = {}) => {
      try {
        if (isGroup && (!global.groupCache || !global.groupCache.has(from))) {
          try {
            global.groupCache = global.groupCache || new Map()
            const meta = await ryzu.groupMetadata(from)
            if (meta) global.groupCache.set(from, { data: meta, time: Date.now() })
          } catch (_) {}
        }
        return await ryzu.sendMessage(from, content, { quoted: msg, ...options })
      } catch (err) {
        logCmd.throttle("warn", "send-quoted", 60 * 1000, `Kirim balasan ber-quote gagal (${err.message}), coba tanpa quote`)
        try {
          return await ryzu.sendMessage(from, content, options)
        } catch (err2) {
          // Dulu hanya message singkat: sekarang jelas ke chat mana & kenapa.
          logCmd.error(`Gagal kirim pesan ke ${from}:`, err2.message)
        }
      }
    }

    // "@628xxx" di teks hanya jadi tag kalau nomornya ada di `mentions`
    const mentionsIn = (teks) => [...teks.matchAll(/@(\d{7,20})\b/g)].map(([, num]) => {
      const lid = `${num}@lid`
      const isLid = participants.some((p) => jidUtil.participantLid(p) === lid) || !!global.rpg[lid]
      return isLid ? lid : `${num}@s.whatsapp.net`
    })

    const reply = (teks, { mentions, contextInfo, ...options } = {}) => {
      if (!teks) return
      const text = String(teks)
      const tagged = mentions || mentionsIn(text)
      return sendMsg({
        text,
        ...(tagged.length ? { mentions: tagged } : {}),
        contextInfo: { linkPreview: false, ...(contextInfo || {}) }
      }, options)
    }

    // === RIWAYAT PESAN (dipakai .w) ===
    // Media tidak diunduh di sini, cukup simpan referensinya. File baru diambil
    // kalau .w benar-benar dipakai.
    try {
      const mediaType = getMediaType(msg.message)
      const media = mediaType ? msg.message[`${mediaType}Message`] : null
      const mediaRef = media?.mediaKey ? JSON.stringify({
        url: media.url, directPath: media.directPath, mimetype: media.mimetype,
        mediaKey: Buffer.from(media.mediaKey).toString("base64")
      }) : null
      await db.prepare(`INSERT OR IGNORE INTO messages (id, chat_id, sender, text, media_type, media_ref, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(msgId, from, senderId, rawText, mediaType, mediaRef, Date.now())
    } catch (e) {
      logCmd.throttle("warn", "history", 10 * 60 * 1000, "Gagal menyimpan riwayat pesan:", e.message)
    }

    // === PARSING ===
    const body = rawText
    const text = body.trim()
    const bodyLow = text.toLowerCase()
    const prefixMatch = text.match(/^[\\/!#.]/)
    const prefix = prefixMatch ? prefixMatch[0] : "."
    const isCmd = prefixMatch !== null
    const args = text.slice(isCmd ? prefix.length : 0).trim().split(/ +/)
    const commandName = isCmd ? args.shift().toLowerCase() : ""
    const q = args.join(" ")

    // === INIT USER ===
    funcs.checkUser(senderId)

    // true = boleh lanjut. Kalau dibatasi, user diberi tahu sekali lalu didiamkan.
    const withinLimit = (ai = false) => {
      if (isCreator) return true
      const limited = hitLimit({ sender: senderId, chat: from, ai })
      if (limited?.text) reply(limited.text)
      return !limited
    }

    // === BOT TRIGGER ===
    if (!isCmd && (bodyLow === "bot" || bodyLow === "ryzu" || bodyLow === "ryzubot")) {
      if (!withinLimit()) return
      return reply("RyzuBot disini!\nKetik *.menu* untuk daftar perintah.");
    }

    // === CHESS ===
    const isReplyMsg = !!_baseMsg?.extendedTextMessage?.contextInfo?.stanzaId
    const chessHandled = await chessHandler({ from, sender: senderId, text, reply, isReply: isReplyMsg })
    if (chessHandled) return

    // === SUIT (pilihan dikirim lewat chat pribadi) ===
    if (!isGroup && !isCmd && await handleSuitChoice({ ryzu, sender: senderId, text: bodyLow, reply })) return

    // mentionedJid bisa berisi LID (@lid) -> ubah ke nomor HP asli
    const rawMentionUser = _baseMsg?.extendedTextMessage?.contextInfo?.mentionedJid || []

    // Baca contextInfo dari berbagai jenis pesan (teks reply, caption image/video/audio/document)
    const _ctxInfo =
      _baseMsg?.extendedTextMessage?.contextInfo ||
      _baseMsg?.imageMessage?.contextInfo ||
      _baseMsg?.videoMessage?.contextInfo ||
      _baseMsg?.audioMessage?.contextInfo ||
      _baseMsg?.documentMessage?.contextInfo ||
      _baseMsg?.documentWithCaptionMessage?.message?.documentMessage?.contextInfo ||
      null

    const mentionUser = await jidUtil.resolveJids(
      rawMentionUser.length ? rawMentionUser : (_ctxInfo?.mentionedJid || []), ryzu)

    const quoted = _ctxInfo?.quotedMessage
    const quotedMsg = quoted
      ? quoted.ephemeralMessage?.message ||
        quoted.viewOnceMessageV2Extension?.message ||
        quoted.viewOnceMessageV2?.message ||
        quoted.viewOnceMessage?.message ||
        quoted.documentWithCaptionMessage?.message ||
        quoted
      : null

    // === SHIMI ===
    if (!isCmd && shimiFastReply[bodyLow] && global.shimi?.[senderId]) {
      return sendMsg({ text: shimiFastReply[bodyLow] })
    }
    if (!isCmd && global.shimi?.[senderId] && text) {
      const now = Date.now()
      if (now - (global.shimiCooldown[senderId] || 0) < 3000) return
      global.shimiCooldown[senderId] = now
      // Anti-ban: SHIMI tidak membalas setiap pesan agar tidak terlihat bot agresif
      if (Math.random() < 0.4) return
      if (!withinLimit(true)) return
      const out = await aiChat({
        system: global.SHIMI_PROMPT,
        messages: [{ role: "user", content: text }],
        maxTokens: 150,
        temperature: 1.1
      })
      if (out) return sendMsg({ text: cleanAiText(out) || "apaan dah" })
    }

    // === SIMI ===
    if (!isCmd && simiFastReply[bodyLow] && global.simi?.[senderId]) {
      return sendMsg({ text: simiFastReply[bodyLow] })
    }
    if (!isCmd && global.simi?.[senderId] && text) {
      const now = Date.now()
      if (now - (global.simiCooldown[senderId] || 0) < 3000) return
      global.simiCooldown[senderId] = now
      if (Math.random() < 0.4) return
      if (!withinLimit(true)) return
      const out = await aiChat({
        system: global.SIMI_PROMPT,
        messages: [{ role: "user", content: text }],
        maxTokens: 120,
        temperature: 0.6
      })
      if (out) return sendMsg({ text: cleanAiText(out) || "hmm?? 🤔" })
    }

    // === GAME OBJECTS ===
    if (!ryzu.game) ryzu.game = global.gameRooms.game
    if (!ryzu.ttt) ryzu.ttt = global.gameRooms.ttt
    if (!ryzu.werewolf) ryzu.werewolf = global.gameRooms.werewolf

    // === TIC TAC TOE ===
    if (ryzu.ttt?.[from] && Object.keys(ryzu.ttt[from]).length > 0) {
      let isReplyId = _baseMsg?.extendedTextMessage?.contextInfo?.stanzaId;
      if (isReplyId && ryzu.ttt[from][isReplyId]) {
        const room = ryzu.ttt[from][isReplyId];
        
        if ((senderId === room.p1 || senderId === room.p2) && /^[1-9]$/.test(bodyLow)) {
          if (senderId !== room.turn) return;
          const nomor = parseInt(bodyLow) - 1;
          if (room.board[nomor] === "X" || room.board[nomor] === "O") return reply("❌ Kotak sudah terisi!");
          
          room.board[nomor] = senderId === room.p1 ? "X" : "O";
          room.turn = senderId === room.p1 ? room.p2 : room.p1;
          room.lastMove = Date.now();
          
          const WIN_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
          const checkWin = (b) => {
            for (const [a, c, d] of WIN_LINES) {
              if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
            }
            return null;
          }
          const renderBoard = (b) => {
            let res = "";
            for (let i = 0; i < 9; i++) {
              res += b[i] === "X" ? "❌" : b[i] === "O" ? "⭕" : "⬜";
              if ((i + 1) % 3 === 0) res += "\n";
            }
            return res;
          }
          
          const winner = checkWin(room.board);
          const tie = room.board.every((x) => x === "X" || x === "O");
          const boardTeks = renderBoard(room.board);
          
          if (winner) {
            await sendMsg({ text: `🎮 *TIC TAC TOE*\n\n${boardTeks}\n🎉 @${senderId.split("@")[0]} MENANG!`, mentions: [senderId] });
            delete ryzu.ttt[from][isReplyId];
          } else if (tie) {
            await sendMsg({ text: `🎮 *TIC TAC TOE*\n\n${boardTeks}\n🤝 SERI!`, mentions: [room.p1, room.p2] });
            delete ryzu.ttt[from][isReplyId];
          } else {
            let nextMsg = await sendMsg({ text: `🎮 *TIC TAC TOE*\n\n${boardTeks}\nGiliran: @${room.turn.split("@")[0]}\nBalas pesan ini untuk membalas!`, mentions: [room.turn] });
            if (nextMsg?.key?.id) {
              ryzu.ttt[from][nextMsg.key.id] = room;
            }
            delete ryzu.ttt[from][isReplyId];
          }
          return;
        }
      }
    }

    // === AFK ===
    if (!isCmd || commandName !== "delafk") {
      for (const jid of mentionUser) {
        const t = global.rpg[jid]
        if (t?.afk > 0) {
          const waktu = funcs.runtime((Date.now() - t.afk) / 1000)
          sendMsg({ text: `🔇 @${jid.split("@")[0]} sedang AFK!\nAlasan: ${t.afkReason || "-"}\nSejak: ${waktu} lalu.`, mentions: [jid] })
        }
      }
      if (global.rpg[senderId]?.afk > 0) {
        const waktu = funcs.runtime((Date.now() - global.rpg[senderId].afk) / 1000)
        sendMsg({ text: `✨ @${senderId.split("@")[0]} kembali online!\nBerhenti AFK setelah: ${waktu}`, mentions: [senderId] })
        global.rpg[senderId].afk = 0
        global.rpg[senderId].afkReason = ""
        funcs.saveRPG(senderId).catch(() => {})
      }
    }

    // === GAME HANDLER ===
    if (ryzu.game[from] && Object.keys(ryzu.game[from]).length > 0 && body) {

      let isReplyId = _baseMsg?.extendedTextMessage?.contextInfo?.stanzaId; 
      let activeGames = Object.values(ryzu.game[from]);
      let room = null;

      if (isReplyId) {
        room = activeGames.find(g => g.id === isReplyId);
      }

      if (!room && ryzu.game[from]["family100"]) {
        const isJawabanFamily = ryzu.game[from]["family100"].jawaban.includes(bodyLow);
        if (isJawabanFamily || bodyLow === "nyerah") {
          room = ryzu.game[from]["family100"];
        }
      }

      if (!room) {
        if (bodyLow === "nyerah" || bodyLow === prefix + "hint") {
          if (activeGames.length > 0 && activeGames.some(g => g.tipe !== "family100")) {
             return reply("❌ Wajib reply pesan soal gamenya untuk nyerah/hint ya!");
          }
        }
        
      } else { 

        // === HINT ===
        if (bodyLow === prefix + "hint") {
          if (room.tipe === "family100") return reply("❌ Family 100 tidak memiliki hint!");
          const user = global.rpg[senderId];
          const isPremium = true;
          if (!isPremium && user.limit <= 0) return reply("❌ Limit habis!");
          if (!isPremium) { user.limit -= 1; funcs.saveRPG(senderId).catch(() => {}); }
          if (room.deskripsi) return reply(`💡 *PETUNJUK*\n\n${room.deskripsi}`);
          const jaw = Array.isArray(room.jawaban) ? room.jawaban[0] : room.jawaban;
          // Angka ikut ditutup, kalau tidak hint soal matematika = jawabannya
          const clue = jaw.replace(/[a-zA-Z0-9]/g, (c, i) => i === 0 || jaw[i - 1] === " " ? c : "_");
          return reply(`💡 *HINT*\n\n${clue.toUpperCase()}`);
        }

        // === NYERAH ===
        if (bodyLow === "nyerah") {
          if (room.tipe === "family100") {
            let teks = `🏳️ *MENYERAH*\n\nSoal: *${room.soal}*\n\n🗝️ Jawaban:\n`;
            room.jawaban_asli.forEach((j, i) => {
              const p = room.penjawab?.[j.toLowerCase().trim()];
              teks += `${i + 1}. ${j}${p ? ` ✅ @${p.split("@")[0]}` : " ❌"}\n`;
            });
            if (room.timeout) clearTimeout(room.timeout);
            delete ryzu.game[from][room.tipe];
            return ryzu.sendMessage(from, { text: teks, mentions: Object.values(room.penjawab || {}) }, { quoted: msg });
          } else {
            const listJawaban = Array.isArray(room.jawaban_asli) ? room.jawaban_asli.join(', ') : (room.jawaban_asli || room.jawaban);
            const captionNyerah = `🏳️ *MENYERAH*\n\n🗝️ Jawaban: *${listJawaban.toUpperCase()}*`;
            if (room.timeout) clearTimeout(room.timeout);
            const backupImg = room.img; 
            const tipeGame = room.tipe;
            delete ryzu.game[from][room.tipe];
            if (tipeGame === 'tebakheromlbb' && backupImg) {
              return ryzu.sendMessage(from, { image: { url: backupImg }, caption: captionNyerah }, { quoted: msg });
            }
            return reply(captionNyerah);
          }
        }

        // === JAWABAN BENAR ===
        if (!isCmd) {
          if (room.tipe === "family100") {
            const index = room.jawaban.indexOf(bodyLow);
            if (index >= 0 && !room.terjawab.includes(bodyLow)) {
              room.terjawab.push(bodyLow);
              room.penjawab[bodyLow] = senderId;
              global.rpg[senderId].money += 5000;
              global.rpg[senderId].exp += 500;
              const up = funcs.cekLevel(senderId);
              funcs.saveRPG(senderId).catch(() => {});
              let teks = `✅ *BENAR!*\n📝 Soal: *${room.soal}*\n\n`;
              const mentions = [];
              room.jawaban_asli.forEach((j, i) => {
                const lj = j.toLowerCase().trim();
                const isTerjawab = room.terjawab.includes(lj);
                const penjawab = room.penjawab?.[lj];

                if (isTerjawab && penjawab) {
                    mentions.push(penjawab);
                    teks += `${i + 1}. ${j} ✅ @${penjawab.split("@")[0]}\n`;
                  } else teks += `${i + 1}. ??\n`;
              });
              teks += `\n🎁 +5000 Money | +500 EXP${up ? "\n🎊 LEVEL UP!" : ""}`;
              if (room.terjawab.length === room.jawaban.length) {
                teks += `\n\n🎉 SEMUA TERJAWAB!`;
                if (room.timeout) clearTimeout(room.timeout);
                delete ryzu.game[from][room.tipe];
              }
              return ryzu.sendMessage(from, { text: teks, mentions }, { quoted: msg });
            }
          } else {
            const targetJawaban = room.jawaban;
            // Jawaban angka harus tepat: "1234" dan "1235" 75% mirip tapi salah
            const getSimilarity = (ans, input) => (room.tipe === "math" ? 0 : similarity(input, ans))

            let maxSim = 0

            if (Array.isArray(targetJawaban)) {
              for (const j of targetJawaban) {
                const sim = bodyLow === j ? 1 : getSimilarity(j, bodyLow)
                if (sim > maxSim) maxSim = sim
              }
            } else {
              maxSim = bodyLow === targetJawaban ? 1 : getSimilarity(targetJawaban, bodyLow)
            }

            if (maxSim >= 0.75) {
              let money = 5000, exp = 500;
              if (room.hadiah) { money = room.hadiah.money; exp = room.hadiah.exp; }
              global.rpg[senderId].money += money;
              global.rpg[senderId].exp += exp;
              const up = funcs.cekLevel(senderId);
              if (room.timeout) clearTimeout(room.timeout);
              delete ryzu.game[from][room.tipe];
              funcs.saveRPG(senderId).catch(() => {});
              return reply(`✅ *BENAR!*\n💰 +${money} Money\n✨ +${exp} EXP${up ? "\n🎊 LEVEL UP!" : ""}`);
            }

            if (maxSim >= 0.5) {
              return reply("🤏 Dikit lagi!");
            }
          }
        }
      }
    }

    // === COMMAND HANDLER ===
    if (isCmd) {
      const cmd = commands.get(commandName) || [...commands.values()].find((x) => x.alias?.includes(commandName))
      if (!cmd) return
      if (!withinLimit(AI_COMMANDS.has(cmd.name))) return

      // Admin yang baru dicopot langsung kehilangan akses: ambil data grup terbaru.
      // Kalau gagal diambil, anggap bukan admin.
      if (isGroup && ADMIN_COMMANDS.has(cmd.name)) {
        try {
          groupMetadata = await ryzu.groupMetadata(from)
          global.groupCache.set(from, { data: groupMetadata, time: Date.now() })
          participants = groupMetadata.participants || []
          isAdmin = isAdminOf(participants, senderId, jidUtil.normalizeJid(rawSenderId))
          isBotAdmin = isAdminOf(participants, botId, botLid)
        } catch (err) {
          isAdmin = false
          logCmd.warn(`Gagal cek admin terbaru di ${from}:`, err.message)
        }
      }

      const user = global.rpg[senderId]

      // Kategori command RPG yang memerlukan pendaftaran user
      const rpgCommands = new Set([
        "adventure", "adv",
        "buff",
        "daily", "weekly", "monthly", "yearly", "claim", "klaim",
        "craft",
        "equipment", "equip",
        "exp",
        "fishing", "mancing",
        "gacha", "pull",
        "gachadex", "igacha",
        "gachainfo", "ginfo",
        "judi", "slot",
        "heal",
        "hunt", "berburu",
        "invest",
        "kolam",
        "level",
        "lotre",
        "maling",
        "mining", "tambang",
        "money",
        "open", "openbox",
        "profile", "me", "inv", "inventory",
        "rampok", "merampok",
        "repair",
        "shop", "buy", "sell",
        "tarik",
        "top", "leaderboard",
        "transfer", "tf",
        "upgrade"
      ])

      const isRpgCmd = rpgCommands.has(commandName) || rpgCommands.has(cmd.name) || (cmd.category && cmd.category.toLowerCase() === "rpg")
      const isRegistrationCmd = ["register", "reg", "daftar", "unregister", "unreg", "bataldaftar"].includes(commandName) || ["register", "unreg"].includes(cmd.name)

      // Fitur daftar hanya berlaku jika user meminta command-command RPG
      if (!user.registered && isRpgCmd && !isRegistrationCmd) {
        return reply("❌ *FITUR RPG TERKUNCI*\n\nAnda belum terdaftar. Silahkan daftar terlebih dahulu dengan *.daftar nama* untuk mengakses fitur RPG!")
      }

      // Nonaktifkan fitur khusus premium (semua user dianggap premium / bebas limit)
      const isPremium = true

      if (user.premium && user.premiumTime !== -1 && Date.now() > user.premiumTime) {
        user.premium = false
        user.premiumTime = 0
        funcs.saveRPG(senderId).catch(() => {})
      }

      const rawQuotedUser = _ctxInfo?.participant || _ctxInfo?.remoteJid || null
      const quotedUser = rawQuotedUser ? await jidUtil.resolveJid(decodeJid(rawQuotedUser), ryzu) : null

      // participants untuk command: id = nomor HP (kalau diketahui), lid & rawId tetap tersedia
      const ctxParticipants = participants.map((p) => ({
        ...p, id: jidUtil.participantJid(p) || p.id, lid: jidUtil.participantLid(p) || p.lid, rawId: p.id
      }))

      const ctx = {
        ryzu, m, msg, from, sender: senderId, pushname, body, args, q, prefix,
        command: commandName, isGroup, isCreator, isAdmin, isBotAdmin, participants: ctxParticipants,
        groupMetadata, mentionUser, rawMentionUser, rawQuotedUser, quoted: quotedMsg, quotedMsgCtx: _ctxInfo, quotedUser, reply, funcs,
        axios, user, isPremium
      }

      const startedAt = Date.now()
      logCmd.debug(`.${commandName} oleh ${senderId} di ${from}`)
      try {
        await cmd.execute(ctx)
        user.exp += 10
        funcs.cekLevel(senderId)
        funcs.saveRPG(senderId).catch(() => {})
      } catch (err) {
        // ID pendek supaya laporan user ("error E7K2") bisa dicocokkan ke log.
        const errId = Math.random().toString(36).slice(2, 6).toUpperCase()
        logCmd.error(
          `#${errId} .${commandName} gagal | user=${senderId} chat=${from} args="${String(q || "").slice(0, 80)}"`,
          err
        )
        reply(`❌ Error: ${err?.message || err}\n_Kode: ${errId}_`)
        notifyOwner(`⚠️ *COMMAND ERROR* #${errId}\n.${commandName}: ${err?.message || err}`, `cmd:${commandName}`)
      } finally {
        const took = Date.now() - startedAt
        if (took > 30000) logCmd.warn(`.${commandName} lambat: ${Math.round(took / 1000)} detik`)
      }
    }

  } catch (e) {
    logCmd.error(`Handler utama crash (chat=${m?.messages?.[0]?.key?.remoteJid}):`, e)
    notifyOwner(`⚠️ *BOT ERROR*\n\n${e.message}`, `main:${e.message}`)
  }
}

module.exports.ready = ready

// Dipanggil index.js sekali untuk setiap socket baru
module.exports.bindEvents = (sock) => {
  const dropGroup = (id) => global.groupCache?.delete(id)
  sock.ev.on("group-participants.update", (u) => dropGroup(u?.id))
  sock.ev.on("groups.update", (list) => { for (const g of list || []) dropGroup(g.id) })
  // Pesan yang ditarik pengirimnya ikut dihapus dari riwayat
  sock.ev.on("messages.update", (list) => {
    for (const { key, update } of list || []) {
      if (update?.message === null) forgetMessage(key.remoteJid, key.id)
    }
  })
}
