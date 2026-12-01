"use strict"
/**
 * Menu interaktif berbasis POLLING WhatsApp + fallback balas angka.
 *
 * Kenapa polling, bukan tombol/list?
 *  - Tombol (buttonsMessage), list (listMessage) & native flow sudah tidak
 *    tampil di banyak HP untuk akun WhatsApp biasa (non-Business/non-API).
 *    Kalau dikirim, user sering hanya melihat "pesan tidak didukung".
 *  - Polling tampil normal di Android, iOS, WA Web & Desktop, di grup maupun
 *    chat pribadi. Bot menerima vote terenkripsi lalu mendekripsinya pakai
 *    kunci (messageSecret) yang kita simpan saat polling dikirim.
 *
 * Setiap pesan menu yang dikirim bot didaftarkan di sini (id pesan → daftar
 * opsi & command). Vote polling atau balasan angka ke pesan itu diterjemahkan
 * jadi command biasa (mis. ".menu games" atau ".tebakgambar"), sehingga
 * handler command yang sudah ada tinggal menjalankannya.
 */

const crypto = require("crypto")

const TTL_MS = 24 * 60 * 60 * 1000 // menu kedaluwarsa setelah 24 jam
const MAX_SESSIONS = 500

// id pesan → { options: [{ label, cmd }], encKey?: Buffer, created }
const sessions = new Map()
// id pesan vote yang sudah diproses: event yang sama bisa datang dua kali
// (retry/resend), jangan sampai game ikut jalan dua kali.
const handledVotes = new Map()

function prune(now = Date.now()) {
  for (const [id, s] of sessions) {
    if (now - s.created > TTL_MS) sessions.delete(id)
  }
  // Map menjaga urutan sisip: buang yang paling lama kalau masih kebanyakan
  while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value)
}

/** Daftarkan pesan menu. options = [{ label, cmd }] (label = teks opsi polling). */
function register(msgId, { options, encKey = null }) {
  if (!msgId || !Array.isArray(options) || !options.length) return
  prune()
  sessions.set(msgId, { options, encKey, created: Date.now() })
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

const sha256 = (txt) => crypto.createHash("sha256").update(txt, "utf8").digest()

/**
 * Dekripsi vote dari pollUpdateMessage.
 * Return:
 *   - string command kalau vote cocok dengan salah satu opsi
 *   - ""   kalau polling milik menu ini tapi vote kosong (user batal pilih)
 *   - null kalau polling bukan menu bot / sudah kedaluwarsa / gagal dekripsi
 */
function resolvePollVote({ ryzu, msg, senderId }) {
  const upd = msg?.message?.pollUpdateMessage
  const pollId = upd?.pollCreationMessageKey?.id
  const s = pollId && get(pollId)
  if (!s || !s.encKey || !upd.vote) return null
  const voteId = msg.key?.id
  if (voteId) {
    if (handledVotes.has(voteId)) return ""
    const now = Date.now()
    handledVotes.set(voteId, now)
    if (handledVotes.size > 1000) {
      for (const [id, t] of handledVotes) if (now - t > 10 * 60 * 1000 || handledVotes.size > 1000) handledVotes.delete(id)
    }
  }

  const { decryptPollVote, jidNormalizedUser } = require("@whiskeysockets/baileys")
  const norm = (j) => {
    try { return j ? jidNormalizedUser(j) : null } catch (_) { return null }
  }
  const uniq = (arr) => [...new Set(arr.map(norm).filter(Boolean))]

  // Di grup yang memakai LID, jid pemilih/pembuat yang dipakai saat enkripsi
  // bisa versi nomor (@s.whatsapp.net) atau versi LID (@lid). Coba semua.
  const k = msg.key || {}
  const voters = uniq([
    k.participant, k.participantPn, k.participantAlt, k.participantLid,
    msg.participant, senderId,
    k.remoteJid && !k.remoteJid.endsWith("@g.us") ? k.remoteJid : null,
    k.senderPn, k.remoteJidAlt
  ])
  const me = ryzu?.user || {}
  const creds = ryzu?.authState?.creds?.me || {}
  const creators = uniq([me.id, me.lid, creds.id, creds.lid, upd.pollCreationMessageKey?.participant])

  let vote = null
  for (const voterJid of voters) {
    for (const pollCreatorJid of creators) {
      try {
        vote = decryptPollVote(upd.vote, { pollEncKey: s.encKey, pollCreatorJid, pollMsgId: pollId, voterJid })
        break
      } catch (_) { /* kombinasi jid salah → GCM gagal, coba berikutnya */ }
    }
    if (vote) break
  }
  if (!vote) return null

  const picked = vote.selectedOptions || []
  if (!picked.length) return ""
  for (const opt of s.options) {
    const h = sha256(opt.label)
    if (picked.some((p) => Buffer.from(p).equals(h))) return opt.cmd
  }
  return ""
}

/**
 * Kirim polling menu & daftarkan. Mengembalikan pesan terkirim (atau null).
 * options = [{ label, cmd }], maksimal 12 (batas WhatsApp).
 */
async function sendPoll(ryzu, jid, { name, options }, sendOpts = {}) {
  const opts = options.slice(0, 12)
  const encKey = crypto.randomBytes(32)
  const sent = await ryzu.sendMessage(jid, {
    poll: { name, values: opts.map((o) => o.label), selectableCount: 1, messageSecret: encKey }
  }, sendOpts)
  if (sent?.key?.id) register(sent.key.id, { options: opts, encKey })
  return sent
}

module.exports = { register, get, pickByNumber, resolvePollVote, sendPoll, _sessions: sessions }
