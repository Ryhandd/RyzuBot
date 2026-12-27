// Helper JID: ubah LID (ID anonim WhatsApp, contoh 5100294048140@lid) menjadi
// JID nomor HP asli (contoh 6289700020005@s.whatsapp.net).
//
// Di grup yang memakai "addressing mode" LID, WhatsApp tidak lagi mengirim nomor
// HP pengirim / orang yang di-tag, tapi ID acak @lid. Akibatnya bot membaca
// nomor yang salah (misal .addpremium @target tersimpan ke 5100294048140).
// Modul ini mengumpulkan pasangan LID -> nomor HP dari semua sumber yang
// diberikan Baileys (metadata grup, key pesan, kontak, lidMapping) lalu dipakai
// di satu tempat untuk sender, mention, reply, cek owner/admin dan data RPG.

const PN_SERVER = "s.whatsapp.net"

// Map<lidUser (angka saja), pnJid>
const lidToPn = new Map()
const MAX_CACHE = 50000

function userPart(jid) {
  return String(jid || "").split("@")[0].split(":")[0]
}

function serverPart(jid) {
  const s = String(jid || "")
  const i = s.indexOf("@")
  return i === -1 ? "" : s.slice(i + 1)
}

function isLid(jid) {
  return serverPart(jid) === "lid"
}

function isPn(jid) {
  const srv = serverPart(jid)
  return srv === PN_SERVER || srv === "c.us"
}

// "62812...:5@s.whatsapp.net" -> "62812...@s.whatsapp.net", "x@c.us" -> "x@s.whatsapp.net"
function normalizeJid(jid) {
  if (!jid || typeof jid !== "string") return jid
  const srv = serverPart(jid)
  if (!srv) return jid
  const user = userPart(jid)
  return `${user}@${srv === "c.us" ? PN_SERVER : srv}`
}

// Daftarkan pasangan LID <-> nomor HP. Argumen boleh JID lengkap atau angka saja.
function remember(lid, pn) {
  if (!lid || !pn) return false
  const lidUser = userPart(lid).replace(/[^0-9]/g, "")
  if (!lidUser) return false
  let pnJid
  if (String(pn).includes("@")) {
    if (!isPn(pn)) return false
    pnJid = normalizeJid(pn)
  } else {
    const digits = String(pn).replace(/[^0-9]/g, "")
    if (!digits) return false
    pnJid = `${digits}@${PN_SERVER}`
  }
  if (userPart(pnJid) === lidUser) return false
  if (lidToPn.size >= MAX_CACHE && !lidToPn.has(lidUser)) {
    lidToPn.delete(lidToPn.keys().next().value)
  }
  const changed = lidToPn.get(lidUser) !== pnJid
  lidToPn.set(lidUser, pnJid)
  return changed
}

function lookup(lid) {
  return lidToPn.get(userPart(lid).replace(/[^0-9]/g, "")) || null
}

// Ambil nomor HP dari 1 participant metadata grup. Mendukung bentuk
// Baileys 6.7.x ({ id, jid, lid }) dan 7.x ({ id, phoneNumber, lid }).
function participantPn(p) {
  if (!p) return null
  for (const c of [p.phoneNumber, p.jid, p.id]) {
    if (c && isPn(c)) return normalizeJid(c)
  }
  return null
}

function participantLid(p) {
  if (!p) return null
  for (const c of [p.lid, p.id]) {
    if (c && isLid(c)) return normalizeJid(c)
  }
  return null
}

// JID terbaik untuk satu participant: nomor HP kalau diketahui, kalau tidak LID-nya.
function participantJid(p) {
  if (!p) return null
  return participantPn(p) || lookup(participantLid(p)) || normalizeJid(p.id)
}

function learnFromParticipants(participants) {
  let n = 0
  for (const p of participants || []) {
    if (remember(participantLid(p), participantPn(p))) n++
  }
  return n
}

// Key pesan: Baileys 6.7.x mengisi senderPn/participantPn, 7.x mengisi
// remoteJidAlt/participantAlt.
function learnFromKey(key) {
  if (!key) return
  const pairs = [
    [key.participant, key.participantPn],
    [key.participantLid, key.participant],
    [key.participant, key.participantAlt],
    [key.participantAlt, key.participant],
    [key.remoteJid, key.senderPn],
    [key.senderLid, key.remoteJid],
    [key.remoteJid, key.remoteJidAlt],
    [key.remoteJidAlt, key.remoteJid],
  ]
  for (const [a, b] of pairs) {
    if (a && b && isLid(a) && isPn(b)) remember(a, b)
  }
}

// Kontak dari event contacts.upsert/update ({ id, lid, jid, phoneNumber }).
function learnFromContacts(contacts) {
  for (const c of contacts || []) {
    remember(participantLid(c), participantPn(c))
  }
}

// Ubah JID apa pun ke bentuk nomor HP kalau bisa. Tidak pernah melempar error;
// kalau LID belum dikenal, LID-nya dikembalikan apa adanya.
async function resolveJid(jid, sock) {
  if (!jid || typeof jid !== "string") return jid
  const norm = normalizeJid(jid)
  if (!isLid(norm)) return norm
  const cached = lookup(norm)
  if (cached) return cached
  // Baileys 7.x menyimpan pemetaan resmi di signalRepository.lidMapping
  const mapping = sock?.signalRepository?.lidMapping
  if (mapping && typeof mapping.getPNForLID === "function") {
    try {
      const pn = await mapping.getPNForLID(norm)
      if (pn && isPn(pn)) {
        remember(norm, pn)
        return normalizeJid(pn)
      }
    } catch (_) {}
  }
  return norm
}

async function resolveJids(jids, sock) {
  const out = []
  for (const j of jids || []) {
    const r = await resolveJid(j, sock)
    if (r && !out.includes(r)) out.push(r)
  }
  return out
}

// Pindahkan data user yang dulu tersimpan dengan kunci LID ke kunci nomor HP.
// Kalau dua-duanya ada, yang dipertahankan adalah data yang "lebih maju"
// (terdaftar, level, exp, uang), lalu kunci LID dihapus.
function score(u) {
  if (!u || typeof u !== "object") return -1
  return (u.registered ? 1e18 : 0) + (u.premium ? 1e17 : 0) +
    (Number(u.level) || 0) * 1e12 + (Number(u.exp) || 0) + (Number(u.money) || 0) / 1e6
}

function migrateUserData(store, lidJid, pnJid) {
  if (!store || !lidJid || !pnJid || lidJid === pnJid) return false
  if (!Object.prototype.hasOwnProperty.call(store, lidJid)) return false
  const fromLid = store[lidJid]
  const existing = store[pnJid]
  if (!existing || score(fromLid) > score(existing)) store[pnJid] = fromLid
  delete store[lidJid]
  return true
}

// Migrasi semua kunci @lid di store yang pemetaannya sudah diketahui.
function migrateAll(store) {
  const moved = []
  for (const key of Object.keys(store || {})) {
    if (!isLid(key)) continue
    const pn = lookup(key)
    if (pn && migrateUserData(store, key, pn)) moved.push([key, pn])
  }
  return moved
}

function _reset() { lidToPn.clear() }

module.exports = {
  isLid, isPn, normalizeJid, userPart,
  remember, lookup,
  participantPn, participantLid, participantJid,
  learnFromParticipants, learnFromKey, learnFromContacts,
  resolveJid, resolveJids,
  migrateUserData, migrateAll, score,
  _reset, _cache: lidToPn,
}
