"use strict"

/**
 * Ubah OWNER_NUMBERS ("0812..., +62 813-...,") menjadi daftar nomor lengkap.
 * Bagian kosong atau terlalu pendek dibuang, karena string kosong dulu membuat
 * semua orang cocok sebagai owner. Awalan 0 dianggap nomor Indonesia.
 */
function parseOwnerNumbers(raw) {
  const out = []
  for (const part of String(raw || "").split(",")) {
    let n = part.split("@")[0].replace(/[^0-9]/g, "")
    if (n.startsWith("0")) n = "62" + n.slice(1)
    if (n.length >= 8 && !out.includes(n)) out.push(n)
  }
  return out
}

module.exports = { parseOwnerNumbers }
