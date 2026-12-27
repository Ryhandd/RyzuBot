// Aturan sesi & jadwal login WhatsApp (tanpa efek samping, gampang dites).

// requestPairingCode() mengisi creds.me SEBELUM perangkat tertaut, jadi me.id
// saja bukan bukti login. creds.account baru ada setelah WhatsApp menerima
// perangkat ini (pair-success), baik lewat QR maupun kode pairing.
function isLinked(creds) {
  return !!(creds?.account && creds?.me?.id)
}

// Buang sisa percobaan pairing yang gagal. Kalau tidak, Baileys mencoba LOGIN
// (bukan daftar) dengan sesi yang belum tertaut dan selalu ditolak 401.
function clearUnlinked(creds) {
  if (isLinked(creds)) return false
  delete creds.me
  delete creds.pairingCode
  creds.registered = false
  return true
}

function normalizeMethod(value) {
  const method = String(value || "").trim().toLowerCase()
  return method === "qr" || method === "pairing" ? method : ""
}

// Tiap percobaan sudah berlangsung beberapa menit. Setelah 3 kali tidak ada
// yang menautkan, jarangkan supaya nomor tidak dibatasi WhatsApp.
const QUICK_ATTEMPTS = 3
const QUICK_DELAY_MS = 3000
const IDLE_DELAY_MS = 10 * 60 * 1000

function loginRetryDelay(failedAttempts) {
  return failedAttempts < QUICK_ATTEMPTS ? QUICK_DELAY_MS : IDLE_DELAY_MS
}

module.exports = { isLinked, clearUnlinked, normalizeMethod, loginRetryDelay, IDLE_DELAY_MS }
