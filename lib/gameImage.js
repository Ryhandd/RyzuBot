"use strict"
/**
 * Pilih soal bergambar yang gambarnya benar-benar bisa diunduh. Link gambar di
 * database/games.js milik pihak ketiga dan sebagian bisa mati sewaktu-waktu.
 */
const { fetchBuffer } = require("./downloader")

// MyAnimeList: buang ukuran thumbnail 100x156 supaya gambarnya tidak buram
const candidates = (url) => {
  const full = url.replace(/(cdn\.myanimelist\.net)\/r\/\d+x\d+\//, "$1/").replace(/(cdn\.myanimelist\.net[^?]*)\?.*$/, "$1")
  return full === url ? [url] : [full, url]
}

async function pickWithImage(list, field, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const soal = list[Math.floor(Math.random() * list.length)]
    if (!/^https?:\/\//.test(soal[field] || "")) continue
    for (const url of candidates(soal[field])) {
      try {
        return { soal, image: await fetchBuffer(url, { timeout: 15000, maxBytes: 10 * 1024 * 1024 }) }
      } catch (e) {
        console.warn(`[GAME] gambar gagal (${url}): ${e.message}`)
      }
    }
  }
  return null
}

module.exports = { pickWithImage }
