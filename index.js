const { webcrypto } = require("crypto")
global.crypto = webcrypto

require("dotenv").config()
const fs = require("fs")
const path = require("path")
const ryzuHandler = require("./ryzu.js")

const {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  DisconnectReason,
  delay,
  makeCacheableSignalKeyStore
} = require("@whiskeysockets/baileys")

const pino = require("pino")
const chalk = require("chalk")
const { logger, baileysLogger, getErrorCount } = require("./lib/logger")
const log = logger("WA")
const logSys = logger("SYS")
const qrcode = require("qrcode-terminal")
const { isLinked, clearUnlinked, normalizeMethod, loginRetryDelay, IDLE_DELAY_MS } = require("./lib/waLogin")
const { createQrPage } = require("./lib/qrPage")
const readline = require("readline")

const question = (text) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  })
  return new Promise((resolve) => rl.question(text, (answer) => {
    rl.close()
    resolve(answer)
  }))
}

let askedNumber = false
const SESI_DIR = "./RyzuSesi"
// Dipakai hanya kalau versi terbaru tidak bisa diambil. Perbarui berkala.
const WA_FALLBACK_VERSION = [2, 3000, 1056715197]
// Jumlah 405 berturut-turut; direset saat koneksi berhasil terbuka.
let consecutive405 = 0
// 440 (sesi diambil instance lain): backoff panjang, lihat connection.update.
let consecutive440 = 0
let lastOpenAt = 0
// Metode login & nomor pairing bertahan lintas reconnect.
let loginMethod = ""
let pairingNumber = null
// Percobaan login beruntun yang habis waktu tanpa ada yang menautkan.
let failedLogins = 0

// ── JADWAL RECONNECT (hanya satu timer, supaya tidak pernah ada dua socket) ──
let reconnectTimer = null
function scheduleReconnect(ms) {
  clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    connectToWhatsApp().catch((e) => {
      logSys.error("Gagal menyambung, coba lagi 10 detik:", e)
      scheduleReconnect(10000)
    })
  }, ms)
}

// ── HALAMAN QR LOGIN (/qr) ──
const qrPage = createQrPage({
  token: process.env.QR_TOKEN,
  onRefresh: () => {
    // Hanya saat sedang jeda menunggu; kalau socket masih aktif, biarkan.
    if (!reconnectTimer) return
    failedLogins = 0
    qrPage.setState("starting")
    scheduleReconnect(0)
  }
})

// ── STATUS GLOBAL UNTUK KEEP-ALIVE ──
let botConnected = false
let botStartedAt = Date.now()
let waSocket = null
// Aktivitas terakhir: dipakai untuk mendeteksi bot "hidup tapi tidak merespons".
let lastInboundAt = 0
let lastOutboundAt = 0
let reconnectCount = 0
let lastDisconnectCode = null

// ── SILENT WEB SERVER (UPTIME ROBOT) ──
// Server HTTP super ringan: hanya membalas 200/JSON kecil, TIDAK menyentuh
// socket WhatsApp sehingga tidak menambah trafik yang bisa memicu spam-check.
// Dibuat SATU KALI saja (bukan per-reconnect) agar tidak bocor port/handler.
let httpServer = null

// Status socket WhatsApp yang sebenarnya (bukan cuma flag kita).
function wsState() {
  try {
    const s = waSocket?.ws?.readyState
    if (s === 1) return "open"
    if (s === 0) return "connecting"
    if (s === 2) return "closing"
    if (s === 3) return "closed"
  } catch (_) {}
  return botConnected ? "open" : "closed"
}

// Bot dianggap hidup kalau flag connect true DAN socket tidak closed.
// Ini menangkap kasus "proses jalan tapi WhatsApp sudah mati".
function botAlive() {
  if (!botConnected) return false
  const st = wsState()
  return st === "open" || st === "connecting"
}

function startKeepAliveServer() {
  if (httpServer) return httpServer
  const http = require("http")
  const port = Number(process.env.PORT) || 3000

  httpServer = http.createServer((req, res) => {
    const url = (req.url || "/").split("?")[0]

    if (qrPage.handle(req, res)) return

    if (req.method === "HEAD") {
      res.writeHead(200, { "Content-Type": "text/plain" })
      return res.end()
    }

    if (url === "/health" || url === "/status") {
      let mongo = "unknown"
      try {
        const { isMongoAvailable } = require("./lib/mongo")
        mongo = isMongoAvailable() ? "up" : "down"
      } catch (_) { mongo = "error" }

      const alive = botAlive()
      res.writeHead(200, { "Content-Type": "application/json" })
      return res.end(JSON.stringify({
        status: alive ? "ok" : "degraded",
        bot: alive ? "connected" : "disconnected",
        ws: wsState(),
        mongo,
        uptime: Math.floor((Date.now() - botStartedAt) / 1000),
        ram: Math.round(process.memoryUsage().rss / 1024 / 1024) + "MB",
        reconnects: reconnectCount,
        lastDisconnect: lastDisconnectCode,
        lastInboundAgo: lastInboundAt ? Math.floor((Date.now() - lastInboundAt) / 1000) : null,
        // Hanya jumlah: detail error (nomor/chat/args) tidak dibuka ke
        // endpoint publik. Detailnya ada di log (journalctl).
        errors: getErrorCount(),
        time: new Date().toISOString()
      }))
    }

    // /healthz: teks polos untuk Uptime Robot KEYWORD monitor.
    // 200 + "OK ..." = sehat. 503 + "FAIL ..." = bermasalah.
    // Dipakai supaya monitoring tidak cuma tahu server hidup, tapi juga
    // tahu WhatsApp-nya benar-benar tersambung.
    if (url === "/healthz" || url === "/ping") {
      let mongo = "unknown"
      try {
        const { isMongoAvailable } = require("./lib/mongo")
        mongo = isMongoAvailable() ? "up" : "down"
      } catch (_) { mongo = "error" }

      const alive = botAlive()
      const up = Math.floor((Date.now() - botStartedAt) / 1000)
      const body = alive
        ? `OK bot=connected ws=${wsState()} mongo=${mongo} uptime=${up}s`
        : `FAIL bot=disconnected ws=${wsState()} mongo=${mongo} uptime=${up}s`
      res.writeHead(alive ? 200 : 503, { "Content-Type": "text/plain; charset=utf-8" })
      return res.end(body)
    }

    res.writeHead(200, { "Content-Type": "text/plain" })
    res.end("RyzuBot alive")
  })

  httpServer.on("error", (e) => {
    console.error("[KEEP-ALIVE]", e.message)
    // EADDRINUSE bukan alasan mematikan bot: tetap bisa dipakai kalau
    // memang ada proses lain di port yang sama (mis. sisa deploy lama).
    if (e.code === "EADDRINUSE") {
      console.error(chalk.yellow(`⚠️ Port ${port} sudah dipakai. Bot tetap jalan tanpa keep-alive server.`))
    }
  })
  httpServer.listen(port, () => {
    console.log(chalk.green(`🌐 Keep-alive server: http://localhost:${port}`))
  })
  return httpServer
}

// ── PEMBERSIH MEDIA LAMA (cegah disk & RAM leak) ──
function startMediaCleaner() {
  const MAX_AGE = 24 * 60 * 60 * 1000 // 24 jam

  // tmp/ dipakai sticker & fitur lain untuk file sementara. Kalau proses berhenti di
  // tengah jalan (crash/restart saat bikin stiker), file sisa bisa menumpuk.
  const cleanTmp = () => {
    const base = path.join(__dirname, "tmp")
    if (!fs.existsSync(base)) return 0
    let removed = 0
    for (const file of fs.readdirSync(base)) {
      const p = path.join(base, file)
      try {
        if (Date.now() - fs.statSync(p).mtimeMs > MAX_AGE) {
          fs.rmSync(p, { recursive: true, force: true })
          removed++
        }
      } catch (_) {}
    }
    return removed
  }

  const sweep = () => {
    const base = "./media"
    if (!fs.existsSync(base)) return
    let removed = 0
    for (const type of fs.readdirSync(base)) {
      const dir = `${base}/${type}`
      try {
        if (!fs.statSync(dir).isDirectory()) continue
        for (const file of fs.readdirSync(dir)) {
          const p = `${dir}/${file}`
          try {
            if (Date.now() - fs.statSync(p).mtimeMs > MAX_AGE) {
              fs.unlinkSync(p)
              removed++
            }
          } catch (_) {}
        }
      } catch (_) {}
    }
    removed += cleanTmp()
    if (removed) console.log(chalk.gray(`🧹 Media sweep: ${removed} file lama dihapus`))
  }
  sweep()
  const timer = setInterval(sweep, 6 * 60 * 60 * 1000)
  timer.unref?.()
}

// ── HAPUS SESI LOKAL ──
function hapusSesi() {
  if (fs.existsSync(SESI_DIR)) {
    fs.rmSync(SESI_DIR, { recursive: true, force: true })
    console.log(chalk.yellow("🗑️  Sesi lokal dihapus"))
  }
}

// ── BERSIHKAN FILE SESI SIGNAL YANG STALE/RUSAK (HANYA 0-BYTE) ──
function cleanSessionKeys() {
  if (!fs.existsSync(SESI_DIR)) return
  try {
    const files = fs.readdirSync(SESI_DIR)
    let cleaned = 0
    for (const file of files) {
      // HANYA hapus file yang 0-byte / benar-benar rusak (JANGAN hapus sender-key-*.json!)
      const filePath = `${SESI_DIR}/${file}`
      try {
        const stat = fs.statSync(filePath)
        if (stat.size === 0) {
          fs.unlinkSync(filePath)
          cleaned++
        }
      } catch (_) {}
    }
    if (cleaned > 0) {
      console.log(chalk.yellow(`🧹 Dibersihkan ${cleaned} file sesi 0-byte yang rusak`))
    }
  } catch (e) {
    console.error("Gagal membersihkan file sesi:", e.message)
  }
}

let backupTimeout = null
function debouncedBackupSesi(delayMs = 2500) {
  if (backupTimeout) clearTimeout(backupTimeout)
  backupTimeout = setTimeout(() => {
    backupSesi()
  }, delayMs)
  backupTimeout.unref?.()
}

function localLinked() {
  try {
    return isLinked(JSON.parse(fs.readFileSync(`${SESI_DIR}/creds.json`, "utf-8")))
  } catch (_) {
    return false
  }
}

// ── BACKUP SESI KE MONGODB ──
async function backupSesi() {
  try {
    const { User, connect } = require("./lib/mongo")
    const connected = await connect()
    if (!connected) return
    // Sesi yang belum tertaut tidak berguna dan bisa menimpa backup yang valid.
    if (!localLinked()) return
    const sesiFiles = {}
    for (const file of fs.readdirSync(SESI_DIR)) {
      if (
        file === "creds.json" ||
        file.startsWith("app-state-") ||
        file.startsWith("sender-key-") ||
        file.startsWith("session-") ||
        file.startsWith("pre-key-")
      ) {
        try {
          sesiFiles[file] = fs.readFileSync(`${SESI_DIR}/${file}`, "utf-8")
        } catch (_) {}
      }
    }
    if (Object.keys(sesiFiles).length > 0) {
      await User.findByIdAndUpdate(
        "__sesi__",
        { _id: "__sesi__", data: sesiFiles },
        { upsert: true }
      )
      console.log(chalk.green("✅ Sesi (creds, pre-keys & session keys) di-backup ke MongoDB"))
    }
  } catch (e) {
    console.error(chalk.red("Backup sesi gagal:"), e.message)
  }
}

// ── RESTORE SESI DARI MONGODB ──
async function restoreSesi() {
  try {
    const isResetRequested =
      process.env.RESET_SESSION === "true" ||
      process.env.RESET_SESSION === "1" ||
      fs.existsSync("./RESET_SESSION") ||
      fs.existsSync("./reset_session")

    if (isResetRequested) {
      console.log(chalk.yellow("⚠️ Permintaan RESET_SESSION terdeteksi. Menghapus sesi lokal & MongoDB..."))
      hapusSesi()
      await hapusSesiMongo()
      if (fs.existsSync("./RESET_SESSION")) try { fs.unlinkSync("./RESET_SESSION") } catch (_) {}
      if (fs.existsSync("./reset_session")) try { fs.unlinkSync("./reset_session") } catch (_) {}
      return false
    }

    // Sesi lokal yang sudah tertaut selalu dipakai lebih dulu.
    if (localLinked()) {
      console.log(chalk.green("✅ Sesi lokal terdeteksi & valid"))
      return true
    }

    const { User, connect } = require("./lib/mongo")
    const connected = await connect()
    if (!connected) return false

    const sesiDoc = await User.findById("__sesi__")
    let cloudCreds = null
    try { cloudCreds = JSON.parse(sesiDoc?.data?.["creds.json"]) } catch (_) {}
    if (isLinked(cloudCreds)) {
      if (!fs.existsSync(SESI_DIR)) fs.mkdirSync(SESI_DIR, { recursive: true })
      for (const [filename, content] of Object.entries(sesiDoc.data)) {
        if (
          filename === "creds.json" ||
          filename.startsWith("app-state-") ||
          filename.startsWith("sender-key-") ||
          filename.startsWith("session-") ||
          filename.startsWith("pre-key-")
        ) {
          fs.writeFileSync(`${SESI_DIR}/${filename}`, content)
        }
      }
      console.log(chalk.green("✅ Sesi dipulihkan dari MongoDB"))
      return true
    }
    return false
  } catch (e) {
    console.error(chalk.red("Restore sesi gagal:"), e.message)
    return false
  }
}

// ── HAPUS SESI DARI MONGODB ──
async function hapusSesiMongo() {
  try {
    const { User, connect } = require("./lib/mongo")
    await connect()
    await User.findByIdAndDelete("__sesi__")
    console.log(chalk.yellow("🗑️  Sesi MongoDB dihapus"))
  } catch (e) {
    logger("MONGO").warn("Gagal menghapus backup sesi di MongoDB:", e)
  }
}

// ── CLAIM INSTANCE (cegah 2 proses pakai sesi WhatsApp yang sama) ──
// InstaBox bisa menjalankan proses baru sebelum proses lama benar-benar mati.
// Dua instance dengan creds yang sama akan saling tendang (logout 401 / 405).
// Claim ini dipegang selama proses hidup lalu dilepas otomatis saat exit/crash.
const os = require("os")
const INSTANCE_ID = `${os.hostname()}-${process.pid}-${Date.now()}`
const INSTANCE_TTL_MS = 3 * 60 * 1000
let instanceTimer = null

async function claimInstance(force = process.env.FORCE_TAKEOVER === "true" || process.env.FORCE_TAKEOVER === "1") {
  try {
    const { User, connect } = require("./lib/mongo")
    if (!(await connect())) return null // Mongo mati: lanjut tanpa guard

    const now = Date.now()
    const doc = await User.findById("__instance__").catch(() => null)
    const holder = doc?.data || null
    const fresh = holder && now - Number(holder.heartbeat || 0) < INSTANCE_TTL_MS

    if (fresh && holder.id !== INSTANCE_ID && !force) {
      return { busy: true, holder }
    }

    await User.findByIdAndUpdate(
      "__instance__",
      { _id: "__instance__", data: { id: INSTANCE_ID, heartbeat: now } },
      { upsert: true }
    )
    if (instanceTimer) clearInterval(instanceTimer)
    instanceTimer = setInterval(() => {
      User.findByIdAndUpdate("__instance__", { "data.heartbeat": Date.now() }).catch(() => {})
    }, 60000)
    instanceTimer.unref?.()

    return { busy: false, tookOver: !!(fresh && holder && holder.id !== INSTANCE_ID) }
  } catch (e) {
    logger("MONGO").warn("Cek instance ganda gagal, lanjut tanpa guard:", e.message)
    return null
  }
}

function releaseInstance() {
  try {
    if (instanceTimer) clearInterval(instanceTimer)
    const { User } = require("./lib/mongo")
    User.findOneAndDelete({ _id: "__instance__", "data.id": INSTANCE_ID }).catch(() => {})
  } catch (_) {}
}

// ── MAIN ──
async function connectToWhatsApp() {
  const { User, connect } = require("./lib/mongo")
  await connect()

  const claim = await claimInstance()
  if (claim?.busy) {
    console.error(chalk.red(
      `\n⛔ Instance lain masih hidup (pid ${claim.holder?.id || "?"}).\n` +
      "   Hentikan dulu instance lama, atau set FORCE_TAKEOVER=true untuk memaksa ambil alih.\n"
    ))
    process.exit(0)
  }
  if (claim?.tookOver) {
    console.log(chalk.yellow("⚠️ Instance lama sudah mati (heartbeat basi). Ambil alih sesi."))
  }

  await restoreSesi()

  // Host PaaS (InstaBox/Uptime) tidak punya TTY: matikan mode interaktif
  if (!process.stdin.isTTY) process.stdin.isTTY = false

  // Bersihkan session-*.json & sender-key-*.json stale yang memicu 'No sessions'
  cleanSessionKeys()

  const { state, saveCreds } = await useMultiFileAuthState(SESI_DIR)
  clearUnlinked(state.creds)

  // Auto-sync ke MongoDB setiap kali Baileys memperbarui session keys / pre-keys
  const originalKeysSet = state.keys.set
  state.keys.set = async (data) => {
    await originalKeysSet(data)
    debouncedBackupSesi()
  }

  // Versi WhatsApp Web yang usang ditolak server WA dengan kode 405.
  // Urutan: versi WA Web terbaru -> versi dari repo Baileys -> fallback statis.
  // Catatan: fetchLatestBaileysVersion() TIDAK melempar error saat gagal,
  // ia diam-diam mengembalikan versi bawaan paket (bisa sangat lama).
  let version = null
  let versionSource = ""
  try {
    if (typeof fetchLatestWaWebVersion === "function") {
      const v = await fetchLatestWaWebVersion({ timeout: 10000 })
      if (v?.isLatest && Array.isArray(v.version)) { version = v.version; versionSource = "web.whatsapp.com" }
    }
  } catch (_) {}
  if (!version) {
    try {
      const v = await fetchLatestBaileysVersion()
      if (v?.isLatest && Array.isArray(v.version)) { version = v.version; versionSource = "repo Baileys" }
    } catch (_) {}
  }
  if (!version) {
    version = WA_FALLBACK_VERSION
    versionSource = "fallback statis (gagal ambil versi terbaru, cek DNS/internet)"
  }
  console.log(chalk.gray(`[WA] versi ${version.join(".")} dari ${versionSource}`))

  global.groupCache = global.groupCache || new Map()

  const cachedGroupMetadata = async (jid) => {
    if (!jid || !jid.endsWith("@g.us")) return null
    const cached = global.groupCache.get(jid)
    if (cached && (Date.now() - cached.time < 10 * 60 * 1000)) {
      return cached.data
    }
    try {
      const meta = await ryzu.groupMetadata(jid)
      if (meta) {
        global.groupCache.set(jid, { data: meta, time: Date.now() })
        return meta
      }
    } catch (_) {}
    return null
  }

  // Logger Baileys: dulu "silent" sehingga gagal dekripsi pesan tidak terlihat.
  // Sekarang level error (atur via BAILEYS_LOG_LEVEL), ringkas & di-throttle.
  const waLogger = baileysLogger()
  const ryzu = makeWASocket({
    logger: waLogger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, waLogger)
    },
    cachedGroupMetadata,
    browser: ["Mac OS", "chrome", "121.0.6167.159"],
    version,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    markOnlineOnConnect: false,
    // Kurangi beban RAM & trafik (aman untuk host 512MB)
    keepAliveIntervalMs: 30000,
    retryRequestDelayMs: 2000,
    maxMsgRetryCount: 3,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000
  })
  waSocket = ryzu

  let currentMethod = ""
  const isRegistered = isLinked(state.creds)

  if (isRegistered) {
    askedNumber = true
    console.log(chalk.green("ℹ️ Sesi terdeteksi, menghubungkan otomatis..."))
  }

  // ── AUTHENTICATION / LOGIN SYSTEM ──
  if (!isRegistered && !askedNumber) {
    askedNumber = true
    let method = normalizeMethod(process.env.LOGIN_METHOD)
    let phoneNumber = process.env.BOT_NUMBER || ""

    if (!method) {
      if (process.stdin.isTTY) {
        console.log(chalk.cyan.bold("\n[ METODE LOGIN RYZU BOT ]"))
        console.log(`1. ${chalk.green("QR Code")} (Scan via WhatsApp Web)`)
        console.log(`2. ${chalk.green("Pairing Code")} (Tautkan menggunakan Nomor Telepon)`)
        
        let choice = ""
        while (choice !== "1" && choice !== "2") {
          choice = await question(chalk.yellow("Pilih metode login (1/2): "))
          choice = choice.trim()
        }
        method = choice === "1" ? "qr" : "pairing"
      } else {
        method = "qr"
      }
    }

    currentMethod = method
    loginMethod = method

    if (method === "qr") {
      console.log(chalk.cyan("\n[ RYZU QR SYSTEM ]"))
      console.log(chalk.yellow("Tunggu sebentar, sedang menghasilkan QR Code..."))
    } else if (method === "pairing") {
      console.log(chalk.cyan("\n[ RYZU PAIRING SYSTEM ]"))
      
      if (process.stdin.isTTY) {
        let promptText = phoneNumber
          ? `Masukkan nomor WhatsApp Anda (atau tekan ${chalk.cyan("[ENTER]")} untuk pakai ${chalk.green(phoneNumber)} dari .env): `
          : `Masukkan nomor WhatsApp Anda (contoh: 628123456789): `

        let inputNum = ""
        while (true) {
          inputNum = await question(chalk.yellow(promptText))
          inputNum = inputNum.trim().replace(/[^0-9]/g, "")
          
          if (inputNum) {
            phoneNumber = inputNum
            break
          } else if (phoneNumber) {
            // User menekan Enter dan ada nomor default dari .env
            break
          } else {
            console.log(chalk.red("❌ Nomor tidak boleh kosong! Silakan masukkan nomor WhatsApp Anda."))
          }
        }
      } else {
        phoneNumber = (phoneNumber || "").replace(/[^0-9]/g, "")
      }

      if (!phoneNumber) {
        console.log(chalk.red("❌ Error: LOGIN_METHOD diset ke 'pairing' tapi BOT_NUMBER tidak diset di env, dan terminal non-interaktif!"))
        process.exit(1)
      }
      
      // Kode diminta saat socket siap (event qr pertama), bukan setelah delay
      // tetap. Disimpan di level modul supaya tiap reconnect memintanya lagi.
      pairingNumber = phoneNumber
    }
  }
  if (!isRegistered && loginMethod) currentMethod = loginMethod

  if (!isRegistered) qrPage.setState(currentMethod === "qr" ? "starting" : "disabled")

  let linkShown = false
  let pairingRequested = false
  const requestPairing = async () => {
    if (pairingRequested || !pairingNumber || ryzu.authState?.creds?.registered) return
    pairingRequested = true
    console.log(chalk.yellow(`\nMeminta kode pairing untuk nomor: ${chalk.green(pairingNumber)}...`))
    try {
      const code = await ryzu.requestPairingCode(pairingNumber)
      console.log(`\n ${chalk.yellow("KODE PAIRING ANDA:")} ${chalk.cyan.bold(code)} \n`)
      console.log(chalk.yellow("Masukkan kode ini di WhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon\n"))
    } catch (err) {
      console.error(chalk.red("Gagal meminta kode pairing:"), err.message)
    }
  }

  // Kumpulkan pemetaan LID -> nomor HP dari kontak & event Baileys, supaya
  // tag/pengirim bisa dibaca sebagai nomor asli (lihat lib/jid.js).
  const jidUtil = require("./lib/jid")
  ryzuHandler.bindEvents(ryzu)
  ryzu.ev.on("contacts.upsert", (c) => jidUtil.learnFromContacts(c))
  ryzu.ev.on("contacts.update", (c) => jidUtil.learnFromContacts(c))
  ryzu.ev.on("groups.upsert", (groups) => {
    for (const g of groups || []) jidUtil.learnFromParticipants(g.participants)
  })
  ryzu.ev.on("lid-mapping.update", (u) => {
    for (const m of [].concat(u || [])) jidUtil.remember(m?.lid, m?.pn)
  })

  ryzu.ev.on("creds.update", async () => {
    await saveCreds()
    await backupSesi()
  })

  // ── CONNECTION UPDATE ──
  ryzu.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr, isNewLogin } = update

    if (qr && currentMethod === "pairing") {
      requestPairing()
    } else if (qr) {
      qrPage.setQr(qr)
      if (!linkShown) {
        linkShown = true
        const base = process.env.PUBLIC_URL || `http://localhost:${Number(process.env.PORT) || 3000}`
        console.log(chalk.green(`\n🔗 LINK QR LOGIN: ${qrPage.link(base)}`))
        console.log(chalk.gray("   Buka di browser laptop. Jangan bagikan link ini."))
      }
      console.log(chalk.yellow("\n⚠️ Scan QR Code berikut untuk login:"))
      qrcode.generate(qr, { small: true })
    }

    if (isNewLogin) {
      failedLogins = 0
      qrPage.setState("linking")
    }

    if (connection === "open") {
      askedNumber = true
      botConnected = true
      consecutive405 = 0
      failedLogins = 0
      qrPage.setState("connected")
      lastOpenAt = Date.now()
      if (reconnectCount > 0) console.log(chalk.gray(`[HEALTH] reconnected (#${reconnectCount})`))
      // Simpan nomor yang benar-benar tersambung, dipakai untuk watermark stiker.
      global.BOT_JID_NUMBER = ryzu.user?.id?.split(":")[0] || null
      console.log(chalk.green("\n✅ Ryzu Bot Berhasil Terhubung ke WhatsApp!"))
      console.log(chalk.cyan(`📱 Nomor: ${ryzu.user?.id?.split(":")[0] || "Unknown"}`))
      console.log(chalk.cyan(`⏰ Waktu: ${new Date().toLocaleString("id-ID")}\n`))
      // Backup sesi baru ke MongoDB
      backupSesi()
    }

    if (connection === "close") {
      botConnected = false
      reconnectCount++
      const statusCode = lastDisconnect?.error?.output?.statusCode
      lastDisconnectCode = statusCode ?? null
      const reason = lastDisconnect?.error?.output?.payload?.error
      console.log(chalk.yellow(`⚠️  Koneksi putus. Code: ${statusCode} | Reason: ${reason || "unknown"}`))
      const linked = isLinked(ryzu.authState?.creds)
      qrPage.setState(linked ? "linking" : currentMethod === "qr" ? "starting" : "disabled")

      if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
        console.log(chalk.red("❌ Sesi tidak valid! Menghapus sesi dan pairing ulang..."))
        // Hapus sesi lama supaya bisa pairing ulang
        hapusSesi()
        askedNumber = false
        // Tunggu backup terhapus dulu, supaya sesi lama tidak dipulihkan lagi.
        hapusSesiMongo().finally(() => scheduleReconnect(3000))
      } else if (statusCode === 405) {
        // 405 = server WA menolak handshake (biasanya versi WA Web usang atau
        // jaringan/IP). Ini BUKAN tanda sesi rusak: jangan hapus sesi, karena
        // itu memaksa pairing ulang dan tetap gagal kalau penyebabnya versi.
        consecutive405++
        const wait = Math.min(5000 * 2 ** (consecutive405 - 1), 5 * 60 * 1000)
        console.log(chalk.red(
          `❌ WhatsApp menolak koneksi (405) #${consecutive405}. Sesi TIDAK dihapus. ` +
          `Coba lagi dalam ${Math.round(wait / 1000)} detik...`
        ))
        if (consecutive405 === 3) {
          console.log(chalk.yellow(
            "   Kalau terus 405: cek baris [WA] versi di atas (harus dari web.whatsapp.com), " +
            "update Baileys, atau set RESET_SESSION=true untuk pairing ulang manual."
          ))
        }
        scheduleReconnect(wait)
      } else if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
        // 440 = sesi yang sama dibuka di tempat lain (instance bot kedua, atau
        // `node index.js` manual saat service systemd juga jalan). Reconnect
        // cepat hanya membuat dua instance saling tendang tanpa henti.
        // Counter hanya direset kalau koneksi sempat stabil > 2 menit.
        consecutive440 = Date.now() - lastOpenAt < 2 * 60 * 1000 ? consecutive440 + 1 : 1
        const wait = Math.min(30000 * 2 ** (consecutive440 - 1), 10 * 60 * 1000)
        console.log(chalk.red(
          `⛔ Sesi WhatsApp ini dipakai instance lain (440) #${consecutive440}. ` +
          `Coba lagi dalam ${Math.round(wait / 1000)} detik.\n` +
          "   Pastikan hanya SATU bot yang jalan: cek 'sudo systemctl status ryzubot', " +
          "'pgrep -af index.js', 'pm2 ls', dan bot di PC/hosting lain."
        ))
        scheduleReconnect(wait)
      } else if (statusCode === DisconnectReason.restartRequired || statusCode === 515) {
        console.log(chalk.yellow("🔄 Memulihkan koneksi WhatsApp (Code 515)..."))
        scheduleReconnect(1000)
      } else if (!linked && (linkShown || pairingRequested)) {
        // Belum ada yang scan QR / memasukkan kode sampai waktunya habis.
        failedLogins++
        const wait = loginRetryDelay(failedLogins)
        if (wait === IDLE_DELAY_MS) {
          if (currentMethod === "qr") qrPage.setState("idle")
          console.log(chalk.yellow(
            `⏸️ Belum ada yang login. Coba lagi dalam ${wait / 60000} menit, ` +
            "atau restart bot (mode QR: klik 'Tampilkan QR baru') untuk langsung mencoba."
          ))
        }
        scheduleReconnect(wait)
      } else {
        console.log(chalk.yellow("🔄 Reconnecting dalam 3 detik..."))
        scheduleReconnect(3000)
      }
    }
  })

  // ── MESSAGE HANDLER ──
  ryzu.ev.on("messages.upsert", async (m) => {
    if (m.type !== "notify") return
    lastInboundAt = Date.now()
    
    // Proses semua pesan dalam upsert secara paralel
    const promises = m.messages.map(async (msg) => {
      if (!msg?.message) {
        // Pesan masuk tapi isinya kosong = gagal didekripsi (sesi Signal
        // pengirim rusak/kadaluarsa). Dulu dibuang diam-diam; sekarang dicatat
        // (maks 1x/menit) supaya "bot tidak merespons" bisa dilacak.
        if (msg?.messageStubType === 2) { // WAMessageStubType.CIPHERTEXT
          log.throttle("warn", "undecryptable", 60 * 1000,
            `Pesan tidak bisa didekripsi dari ${msg.key?.participant || msg.key?.remoteJid || "?"}` +
            (msg.messageStubParameters?.[0] ? ` (${msg.messageStubParameters[0]})` : ""))
        }
        return
      }
      try {
        await ryzuHandler(ryzu, { ...m, messages: [msg] })
      } catch (e) {
        const text = String(e?.message || e)
        if (/No sessions|Session|bad mac/i.test(text)) {
          log.throttle("warn", "signal-session", 60 * 1000, `Signal session: ${text}`)
        } else {
          log.error(`Handler crash (chat=${msg.key?.remoteJid}):`, e)
        }
      }
    })

    await Promise.allSettled(promises)
  })

  // ── GRACEFUL SHUTDOWN (dipasang HANYA SEKALI di bootstrap, bukan per-reconnect) ──
  return ryzu
}

// ── BOOTSTRAP: semua handler proses didaftarkan satu kali ──
startKeepAliveServer()
startMediaCleaner()

let shuttingDown = false
const gracefulShutdown = (signal) => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(chalk.yellow(`\n👋 Bot dimatikan (${signal})...`))
  try { waSocket?.end?.(undefined) } catch (_) {}
  try { httpServer?.close?.() } catch (_) {}
  releaseInstance()
  setTimeout(() => process.exit(0), 1500).unref?.()
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"))
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"))

process.on("unhandledRejection", (reason) => {
  const msg = String(reason?.message || reason)
  // Error sesi Signal sering & biasanya pulih sendiri: tetap dicatat, tapi
  // maksimal 1x per 5 menit (dulu dibuang total sehingga tidak terlacak).
  if (/No sessions|bad mac|Session error/i.test(msg)) {
    logSys.throttle("warn", "rejection-session", 5 * 60 * 1000, `Unhandled rejection (sesi Signal): ${msg}`)
    return
  }
  // Error identik berulang (mis. timeout API yang sama) diringkas per menit.
  logSys.throttle("error", `rejection:${msg.slice(0, 120)}`, 60 * 1000, "Unhandled rejection:", reason instanceof Error ? reason : msg)
})

process.on("uncaughtException", (err) => {
  logSys.error("Uncaught exception:", err)
})

scheduleReconnect(0)
