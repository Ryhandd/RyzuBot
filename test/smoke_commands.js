/**
 * Smoke test SEMUA command bot (offline, tanpa WhatsApp & tanpa internet).
 *
 * Yang dicek untuk setiap file di database/commands:
 *   1. File bisa di-require tanpa error dan punya `name` + `execute`.
 *   2. Tidak ada nama/alias yang bentrok antar command.
 *   3. Command dijalankan dengan beberapa skenario (tanpa argumen, dengan
 *      argumen, di grup & private, sebagai owner) memakai socket Baileys palsu.
 *      Semua request jaringan (axios / fetch) dipaksa gagal, sehingga yang diuji
 *      adalah: command tidak crash (TypeError dsb.), tidak hang, dan selalu
 *      memberi balasan ke user.
 *
 * Jalankan:  npm run test:smoke
 * Opsi:      SMOKE_ONLY=tiktok,play  (hanya command tertentu)
 *            SMOKE_VERBOSE=1         (tampilkan balasan setiap command)
 */

"use strict"

process.env.SMOKE_TEST = "1"
process.env.YTDLP_DISABLE = "1" // jangan download/jalankan yt-dlp saat smoke test

const fs = require("fs")
const os = require("os")
const path = require("path")
const Module = require("module")

const ROOT = path.join(__dirname, "..")
const CMD_DIR = path.join(ROOT, "database", "commands")
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT || 8000)
const ONLY = (process.env.SMOKE_ONLY || "").split(",").map((s) => s.trim()).filter(Boolean)
const VERBOSE = !!process.env.SMOKE_VERBOSE

// ─── Matikan semua jaringan ────────────────────────────────────────────────
const axios = require("axios")
const netError = () => {
  const e = new Error("SMOKE: network disabled")
  e.code = "ENETDOWN"
  return e
}
axios.defaults.adapter = () => Promise.reject(netError())
const _axiosCreate = axios.create.bind(axios)
axios.create = (cfg = {}) => {
  const inst = _axiosCreate(cfg)
  inst.defaults.adapter = () => Promise.reject(netError())
  return inst
}
global.fetch = async () => { throw netError() }

// Jangan biarkan yt-search menyentuh jaringan
const _load = Module._load
Module._load = function (request, parent, isMain) {
  if (request === "yt-search") {
    return async () => ({ videos: [], all: [] })
  }
  return _load.apply(this, arguments)
}

// Interval/timeout yang dibuat command (game timer dsb.) jangan menahan proses
const _setTimeout = global.setTimeout
const _setInterval = global.setInterval
global.setTimeout = (fn, ms, ...a) => { const t = _setTimeout(fn, Math.min(ms ?? 0, 2_147_483_647), ...a); t.unref?.(); return t }
global.setInterval = (fn, ms, ...a) => { const t = _setInterval(fn, ms, ...a); t.unref?.(); return t }

// ─── Mock ──────────────────────────────────────────────────────────────────
const BOT = "6281111111111@s.whatsapp.net"
const OWNER = "6282222222222@s.whatsapp.net"
const USER = "6283333333333@s.whatsapp.net"
const OTHER = "6284444444444@s.whatsapp.net"
const GROUP = "120363000000000000@g.us"

function makeUser(extra = {}) {
  return {
    registered: true, regTime: Date.now(), name: "Tester", premium: false, premiumTime: 0,
    money: 1_000_000, exp: 100, level: 5, health: 100, maxHealth: 100, limit: 10,
    potion: 5, umpan: 5, kayu: 50, batu: 50, besi: 50, emas: 10, diamond: 10,
    ikan: 3, ikan_mas: 1, ikan_lele: 1, ikan_paus: 0, kepiting: 1,
    common: 1, uncommon: 1, mythic: 0, legendary: 0, sampah: 0,
    sword: "iron", armor: "iron", rod: "iron", durability: { sword: 50, armor: 50, rod: 50 },
    pet_wolf: 0, pet_dragon: 0, pet_cat: 0,
    mining_charm: 0, fishing_charm: 0, hunter_charm: 0,
    adventure_badge: 0, golden_emblem: 0,
    gacha_ticket: 3, gacha_pity: 0, gacha_history: [],
    lastAdventure: 0, lastFishing: 0, lastHunt: 0, lastMining: 0,
    lotre: 0, investasi: [], afk: 0, afkReason: "",
    lastDaily: 0, lastWeekly: 0, lastMonthly: 0, lastYearly: 0,
    lastMaling: 0, lastRampok: 0,
    ...extra
  }
}

function makeSocket(sent) {
  const participants = [
    { id: BOT, admin: "admin" },
    { id: OWNER, admin: "superadmin" },
    { id: USER, admin: null },
    { id: OTHER, admin: null }
  ]
  const base = {
    user: { id: BOT, name: "RyzuBot" },
    authState: { creds: { me: { id: BOT } } },
    game: {}, ttt: {}, suit: {},
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content, opts })
      return { key: { id: "MSG" + sent.length, remoteJid: jid, fromMe: true }, message: {} }
    },
    groupMetadata: async () => ({ id: GROUP, subject: "Grup Tes", participants, owner: OWNER }),
    profilePictureUrl: async () => { throw netError() },
    onWhatsApp: async (...n) => n.flat().map((x) => ({ jid: String(x).replace(/\D/g, "") + "@s.whatsapp.net", exists: true })),
    relayMessage: async (jid, message, opts) => { sent.push({ jid, content: message, opts, relay: true }); return "RELAY" },
    groupParticipantsUpdate: async () => [],
    groupSettingUpdate: async () => {},
    sendPresenceUpdate: async () => {},
    readMessages: async () => {},
    updateBlockStatus: async () => {},
    ws: { on() {}, close() {} },
    ev: { on() {}, off() {}, emit() {} }
  }
  // Method yang tidak dikenal → async noop, agar command lain tetap bisa jalan
  return new Proxy(base, {
    get(t, p) {
      if (p in t) return t[p]
      if (typeof p === "symbol" || p === "then") return undefined
      return async () => {}
    }
  })
}

function makeFuncs() {
  return {
    saveRPG: async () => {},
    runtime: (s) => `${Math.floor(Number(s))}d`,
    checkUser: (s) => { if (!global.rpg[s]) global.rpg[s] = makeUser({ registered: false }) },
    downloadMedia: async () => Buffer.alloc(0),
    cekLevel: () => false
  }
}

function buildCtx({ cmdName, text, isGroup, isCreator, sent, ryzu }) {
  const from = isGroup ? GROUP : USER
  const sender = isCreator ? OWNER : USER
  const prefix = "."
  const args = text ? text.split(/ +/) : []
  const msg = {
    key: { id: "TESTMSG", remoteJid: from, participant: isGroup ? sender : undefined, fromMe: false },
    pushName: "Tester",
    message: { conversation: `.${cmdName}${text ? " " + text : ""}` },
    messageTimestamp: Math.floor(Date.now() / 1000)
  }
  global.rpg[sender] = global.rpg[sender] || makeUser()
  const reply = async (t) => { if (t) sent.push({ jid: from, content: { text: String(t) }, reply: true }) ; return { key: { id: "R" + sent.length } } }
  return {
    ryzu, m: { messages: [msg], type: "notify" }, msg, from, sender, pushname: "Tester",
    body: msg.message.conversation, args, q: args.join(" "), prefix, command: cmdName,
    isGroup, isCreator, isAdmin: isCreator, isBotAdmin: true,
    participants: isGroup ? [{ id: BOT, admin: "admin" }, { id: OWNER, admin: "superadmin" }, { id: USER, admin: null }] : [],
    groupMetadata: isGroup ? { id: GROUP, subject: "Grup Tes", participants: [] } : null,
    mentionUser: [], quoted: null, quotedMsgCtx: null, quotedUser: null,
    reply, funcs: makeFuncs(), axios, exec: (c, cb) => cb && cb(new Error("exec disabled")),
    user: global.rpg[sender], isPremium: true
  }
}

// Command yang memang boleh diam (tambahkan di sini bila perlu, beri alasan)
const SILENT_OK = new Set([])

const SCENARIOS = [
  { label: "tanpa argumen (private)", text: "", isGroup: false, isCreator: false },
  { label: "dengan argumen (private)", text: "test", isGroup: false, isCreator: false },
  { label: "tanpa argumen (grup, owner)", text: "", isGroup: true, isCreator: true },
  { label: "argumen angka (grup)", text: "1", isGroup: true, isCreator: false },
  { label: "argumen link (private)", text: "https://example.com/abc", isGroup: false, isCreator: false }
]

function withTimeout(p, ms) {
  let t
  return Promise.race([
    p.finally(() => clearTimeout(t)),
    new Promise((_, rej) => { t = _setTimeout(() => rej(Object.assign(new Error(`timeout ${ms}ms`), { isTimeout: true })), ms) })
  ])
}

// Error yang berasal dari jaringan yang kita matikan → bukan bug kode
const isNetError = (e) => e && (e.code === "ENETDOWN" || /SMOKE: network disabled/.test(e.message || ""))

async function main() {
  global.rpg = {}
  // Global yang biasanya disiapkan ryzu.js
  global.chessGames = {}
  global.shimiCooldown = {}
  global.simiCooldown = {}
  global.msgHistory = {}
  global.suit = {}
  global.shimi = {}
  global.simi = {}
  const tmpCwd = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-smoke-"))

  const files = fs.readdirSync(CMD_DIR).filter((f) => f.endsWith(".js")).sort()
  const problems = []
  const warnings = []
  const loaded = []
  const names = new Map()

  // 1) Load
  for (const f of files) {
    let mod
    try {
      mod = require(path.join(CMD_DIR, f))
    } catch (e) {
      problems.push(`${f}: gagal di-require → ${e.message}`)
      continue
    }
    if (!mod?.name || typeof mod.execute !== "function") {
      warnings.push(`${f}: bukan command (tidak punya name/execute) — dilewati loader`)
      continue
    }
    for (const n of [mod.name, ...(mod.alias || [])]) {
      const key = String(n).toLowerCase()
      if (names.has(key) && names.get(key) !== f) problems.push(`${f}: nama/alias "${key}" bentrok dengan ${names.get(key)}`)
      else names.set(key, f)
    }
    loaded.push({ file: f, mod })
  }

  // 2) Execute
  const results = []
  for (const { file, mod } of loaded) {
    if (ONLY.length && !ONLY.includes(mod.name) && !ONLY.includes(file.replace(/\.js$/, ""))) continue
    const row = { file, name: mod.name, ok: true, notes: [] }
    // Semua skenario untuk nama utama + 2 skenario untuk setiap alias
    // (banyak file memakai `command` untuk menentukan perilaku, mis. .ytmp3 vs .play)
    const runs = [
      ...SCENARIOS.map((sc) => ({ ...sc, cmdName: mod.name })),
      ...(mod.alias || []).flatMap((a) => [SCENARIOS[0], SCENARIOS[1]].map((sc) => ({ ...sc, cmdName: a, label: `.${a} ${sc.label}` })))
    ]
    for (const sc of runs) {
      const sent = []
      const ryzu = makeSocket(sent)
      const ctx = buildCtx({ ...sc, sent, ryzu })
      const cwd = process.cwd()
      const _log = console.log, _err = console.error, _warn = console.warn
      if (!VERBOSE) console.log = console.error = console.warn = () => {}
      try {
        await withTimeout(Promise.resolve().then(() => mod.execute(ctx)), TIMEOUT_MS)
        if (sent.length === 0 && !SILENT_OK.has(sc.cmdName)) {
          row.ok = false
          row.notes.push(`[${sc.label}] GAGAL: tidak ada balasan sama sekali`)
        }
      } catch (e) {
        if (isNetError(e)) {
          row.notes.push(`[${sc.label}] error jaringan tidak ditangani (user lihat "❌ Error: ...")`)
        } else {
          row.ok = false
          row.notes.push(`[${sc.label}] CRASH: ${e.isTimeout ? e.message : (e.stack || e.message).split("\n").slice(0, 3).join(" | ")}`)
        }
      } finally {
        console.log = _log; console.error = _err; console.warn = _warn
        if (process.cwd() !== cwd) process.chdir(cwd)
      }
      if (VERBOSE) {
        const last = sent.map((s) => s.content?.text || s.content?.caption || Object.keys(s.content || {}).join("+")).join(" ⏎ ")
        console.log(`   · ${sc.cmdName} [${sc.label}] → ${String(last).slice(0, 160).replace(/\n/g, " ")}`)
      }
    }
    results.push(row)
  }

  // 3) Report
  console.log(`\n📦 ${files.length} file, ${loaded.length} command dimuat, ${names.size} nama+alias\n`)
  for (const w of warnings) console.log("  ⚠️ ", w)
  for (const r of results) {
    const icon = !r.ok ? "❌" : r.notes.length ? "⚠️ " : "✅"
    console.log(`  ${icon} ${r.name.padEnd(16)} ${r.file}`)
    for (const n of r.notes) console.log(`        ${n}`)
  }
  const crashed = results.filter((r) => !r.ok)
  for (const p of problems) console.log("  ❌", p)
  console.log(`\nHasil: ${results.length - crashed.length}/${results.length} command lolos, ${crashed.length} crash, ${problems.length} masalah load/alias, ${results.filter((r) => r.ok && r.notes.length).length} dengan peringatan`)

  fs.rmSync(tmpCwd, { recursive: true, force: true })
  process.exit(crashed.length || problems.length ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
