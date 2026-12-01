"use strict"
/**
 * Cadangan menu interaktif: "balas angka".
 *
 * Setiap pesan menu yang dikirim bot didaftarkan di sini (id pesan → daftar
 * opsi & command). Kalau user me-reply pesan itu dengan angka ("3"), angka
 * diterjemahkan jadi command biasa (mis. ".menu games" atau ".tebakgambar"),
 * lalu handler command yang sudah ada tinggal menjalankannya.
 */

const TTL_MS = 24 * 60 * 60 * 1000 // menu kedaluwarsa setelah 24 jam
const MAX_SESSIONS = 500

// id pesan → { options: [{ label, cmd }], created }
const sessions = new Map()

function prune(now = Date.now()) {
  for (const [id, s] of sessions) {
    if (now - s.created > TTL_MS) sessions.delete(id)
  }
  // Map menjaga urutan sisip: buang yang paling lama kalau masih kebanyakan
  while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value)
}

/** Daftarkan pesan menu. options = [{ label, cmd }]. */
function register(msgId, { options }) {
  if (!msgId || !Array.isArray(options) || !options.length) return
  prune()
  sessions.set(msgId, { options, created: Date.now() })
}

function get(msgId) {
  const s = sessions.get(msgId)
  if (!s) return null
  if (Date.now() - s.created > TTL_MS) {
    sessions.delete(msgId)
    return null
  }
  return s
}

/** Balasan angka ("3") ke pesan menu → command, atau null. */
function pickByNumber(msgId, text) {
  const s = get(msgId)
  if (!s) return null
  const n = Number(String(text || "").trim())
  if (!Number.isInteger(n) || n < 1 || n > s.options.length) return null
  return s.options[n - 1].cmd
}

module.exports = { register, get, pickByNumber }
