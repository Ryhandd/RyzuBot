// Logger terpusat RyzuBot.
//
// Tujuan: masalah gampang dilacak di `journalctl -u ryzubot` tanpa banjir log.
// - Setiap baris punya waktu + tag ([WA], [CMD], [MONGO], ...).
// - Pesan yang sama berulang-ulang diringkas (throttle) per kunci.
// - Error terakhir disimpan di memori supaya bisa dilihat dari /status.
//
// Env:
//   LOG_LEVEL          debug | info | warn | error   (default: info)
//   BAILEYS_LOG_LEVEL  trace | debug | info | warn | error | fatal | silent (default: error)

const chalk = require("chalk")
const pino = require("pino")

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 }
const minLevel = LEVELS[String(process.env.LOG_LEVEL || "info").toLowerCase()] || LEVELS.info

const COLORS = { debug: chalk.gray, info: chalk.cyan, warn: chalk.yellow, error: chalk.red }

function ts() {
  // Waktu lokal server, cukup jam:menit:detik (tanggal sudah ada di journald).
  const d = new Date()
  return d.toTimeString().slice(0, 8)
}

function fmtExtra(extra) {
  if (extra === undefined || extra === null || extra === "") return ""
  if (extra instanceof Error) return " " + (extra.stack || extra.message)
  if (typeof extra === "object") {
    try { return " " + JSON.stringify(extra) } catch (_) { return " [object]" }
  }
  return " " + String(extra)
}

// ── Ring buffer error terakhir (untuk /status) ──
const recentErrors = []
const MAX_RECENT = 20
let errorCount = 0

function remember(tag, msg, extra) {
  errorCount++
  recentErrors.push({
    time: new Date().toISOString(),
    tag,
    msg: String(msg).slice(0, 300),
    detail: extra instanceof Error ? String(extra.message).slice(0, 300) : undefined
  })
  if (recentErrors.length > MAX_RECENT) recentErrors.shift()
}

function write(level, tag, msg, extra, force = false) {
  // force: level sudah difilter di tempat lain (logger Baileys via pino).
  if (!force && LEVELS[level] < minLevel) return
  const line = `${chalk.gray(ts())} ${COLORS[level](level.toUpperCase().padEnd(5))} ${chalk.bold(`[${tag}]`)} ${msg}${fmtExtra(extra)}`
  if (level === "error") {
    remember(tag, msg, extra)
    console.error(line)
  } else if (level === "warn") {
    console.warn(line)
  } else {
    console.log(line)
  }
}

// ── Throttle: pesan dengan kunci sama maksimal sekali per `windowMs`. ──
// Kalau ada yang ditahan, jumlahnya ditampilkan di cetakan berikutnya.
const throttles = new Map()
function throttled(level, key, windowMs, tag, msg, extra, force = false) {
  const now = Date.now()
  const t = throttles.get(key)
  if (t && now - t.at < windowMs) {
    t.suppressed++
    return false
  }
  const suffix = t?.suppressed ? chalk.gray(` (+${t.suppressed}x serupa sejak terakhir)`) : ""
  throttles.set(key, { at: now, suppressed: 0 })
  // Jaga Map tetap kecil.
  if (throttles.size > 500) {
    for (const [k, v] of throttles) if (now - v.at > 60 * 60 * 1000) throttles.delete(k)
  }
  write(level, tag, msg + suffix, extra, force)
  return true
}

function makeTagged(tag) {
  return {
    debug: (msg, extra) => write("debug", tag, msg, extra),
    info: (msg, extra) => write("info", tag, msg, extra),
    warn: (msg, extra) => write("warn", tag, msg, extra),
    error: (msg, extra) => write("error", tag, msg, extra),
    // log.throttle("warn", "kunci-unik", 60000, "pesan", err)
    throttle: (level, key, windowMs, msg, extra) => throttled(level, `${tag}:${key}`, windowMs, tag, msg, extra)
  }
}

// ── Logger untuk Baileys ──
// Sebelumnya `level: "silent"` sehingga gagal dekripsi pesan dll tidak terlihat.
// Sekarang level default "error", diformat ringkas satu baris, dan pesan yang
// sama di-throttle 60 detik supaya error berulang tidak membanjiri log.
const PINO_LEVEL_NAME = { 10: "trace", 20: "debug", 30: "info", 40: "warn", 50: "error", 60: "fatal" }

function summarizeBaileys(obj) {
  const parts = []
  const err = obj.err || obj.error
  if (err) parts.push(err.message || err.msg || (typeof err === "string" ? err : JSON.stringify(err).slice(0, 200)))
  if (obj.key?.remoteJid) parts.push(`chat=${obj.key.remoteJid}`)
  if (obj.key?.participant) parts.push(`from=${obj.key.participant}`)
  if (obj.trace) parts.push(String(obj.trace).split("\n")[0])
  return parts.join(" | ")
}

const baileysStream = {
  write(line) {
    let obj
    try { obj = JSON.parse(line) } catch (_) { return }
    const lvlName = PINO_LEVEL_NAME[obj.level] || "info"
    const level = lvlName === "fatal" ? "error" : (lvlName === "trace" ? "debug" : lvlName)
    const msg = obj.msg || "(tanpa pesan)"
    const detail = summarizeBaileys(obj)
    // Kunci throttle = pesan + jenis error, bukan per chat, supaya
    // "failed to decrypt message" dari 50 chat tetap jadi 1 baris/menit.
    const errKey = (obj.err || obj.error)?.message || ""
    throttled(level, `baileys:${msg}:${errKey}`, 60 * 1000, "BAILEYS", msg + (detail ? ` — ${detail}` : ""), undefined, true)
  }
}

function baileysLogger() {
  const level = String(process.env.BAILEYS_LOG_LEVEL || "error").toLowerCase()
  return pino({ level }, baileysStream)
}

module.exports = {
  logger: makeTagged,
  baileysLogger,
  getRecentErrors: () => recentErrors.slice(),
  getErrorCount: () => errorCount
}
