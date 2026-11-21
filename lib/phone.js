// Helper nomor telepon: ubah "6281234567890" menjadi "+62 812-3456-7890".
// Dipakai untuk watermark stiker supaya ikut nomor bot yang sedang aktif,
// tanpa perlu mengubah kode tiap kali nomor bot berganti.

function normalize(raw) {
  return String(raw || "").replace(/[^0-9]/g, "")
}

// Format nomor jadi gaya Indonesia: +62 812-3456-7890
function formatPhone(raw) {
  let digits = normalize(raw)
  if (!digits) return ""

  // Buang awalan 0 lokal atau "+62"/"62" internasional, simpan kode negara 62.
  if (digits.startsWith("62")) digits = digits.slice(2)
  else if (digits.startsWith("0")) digits = digits.slice(1)

  if (!digits) return "+62"

  // Nomor seluler Indonesia selalu diawali 8. Format bakunya 3-4-4
  // (812-3456-7890), jadi tiga angka pertama dipisah dulu.
  let head
  let rest
  if (digits.startsWith("8") && digits.length > 4) {
    head = digits.slice(0, 3)
    rest = digits.slice(3)
  } else {
    head = ""
    rest = digits
  }

  // Kelompokkan sisa dari kiri per 4 angka. Untuk nomor seluler Indonesia
  // hasilnya 3-4-4 (812-3456-7890) atau 3-4-3 (899-8821-419).
  const groups = []
  if (head) groups.push(head)
  for (let i = 0; i < rest.length; i += 4) groups.push(rest.slice(i, i + 4))

  return `+62 ${groups.join("-")}`
}

// Nomor bot yang sedang tersambung (diisi index.js saat connection === "open").
function liveNumber() {
  return process.env.BOT_NUMBER || global.BOT_JID_NUMBER || ""
}

// Author default untuk EXIF stiker.
function getStickerAuthor() {
  return process.env.STICKER_AUTHOR || formatPhone(liveNumber()) || "+62 882-1064-7338"
}

// Nama paket default untuk EXIF stiker.
function getStickerPack() {
  return process.env.STICKER_PACK || "RyzuBot"
}

module.exports = { formatPhone, getStickerAuthor, getStickerPack }
