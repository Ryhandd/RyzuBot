"use strict"
/**
 * Batas pemakaian supaya kuota AI tidak dihabiskan satu orang dan nomor bot
 * tidak terlihat seperti spammer. Hitungan disimpan di RAM (reset saat restart).
 */
const envInt = (name, def) => {
  const n = parseInt(process.env[name], 10)
  return Number.isFinite(n) && n > 0 ? n : def
}

const LIMITS = {
  user: { max: 5, ms: 10 * 1000 },
  chat: { max: 30, ms: 60 * 1000 },
  ai: { max: 5, ms: 60 * 1000 }
}
const AI_DAILY_PER_USER = envInt("AI_DAILY_PER_USER", 30)
const AI_DAILY_TOTAL = envInt("AI_DAILY_TOTAL", 500)
const WARN_EVERY_MS = 30 * 1000
const MAX_KEYS = 5000

const hits = new Map() // key -> waktu pemakaian di dalam jendela
const warned = new Map() // sender -> waktu peringatan terakhir
let day = ""
let daily = new Map()

const recent = (key, ms, now) => (hits.get(key) || []).filter((t) => now - t < ms)

function sweep(now) {
  if (hits.size > MAX_KEYS) {
    for (const [k, list] of hits) if (now - list[list.length - 1] > 60 * 1000) hits.delete(k)
  }
  if (warned.size > MAX_KEYS) {
    for (const [k, t] of warned) if (now - t > WARN_EVERY_MS) warned.delete(k)
  }
}

/**
 * Catat satu pemakaian. Mengembalikan null kalau boleh, atau { text } kalau
 * dibatasi. text = null berarti cukup diam (peringatan baru saja dikirim).
 */
function hitLimit({ sender, chat, ai = false, now = Date.now() }) {
  sweep(now)
  const today = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10) // ganti hari jam 00.00 WIB
  if (today !== day) { day = today; daily = new Map() }

  const block = (text) => {
    if (now - (warned.get(sender) || 0) < WARN_EVERY_MS) return { text: null }
    warned.set(sender, now)
    return { text }
  }

  const checks = [[`user:${sender}`, LIMITS.user], [`chat:${chat}`, LIMITS.chat]]
  if (ai) checks.push([`ai:${sender}`, LIMITS.ai])
  for (const [key, { max, ms }] of checks) {
    if (recent(key, ms, now).length >= max) return block("⏳ Pelan-pelan ya, coba lagi sebentar.")
  }
  if (ai) {
    if ((daily.get(sender) || 0) >= AI_DAILY_PER_USER) return block(`❌ Jatah AI kamu hari ini habis (${AI_DAILY_PER_USER}x). Coba lagi besok.`)
    if ((daily.get("*") || 0) >= AI_DAILY_TOTAL) return block("❌ Kuota AI bot hari ini habis. Coba lagi besok.")
    for (const k of [sender, "*"]) daily.set(k, (daily.get(k) || 0) + 1)
  }
  for (const [key, { ms }] of checks) hits.set(key, [...recent(key, ms, now), now])
  return null
}

function _reset() { hits.clear(); warned.clear(); daily.clear() }

module.exports = { hitLimit, _reset, AI_DAILY_PER_USER, AI_DAILY_TOTAL }
