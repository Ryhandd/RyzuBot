/**
 * Download YouTube (audio MP3 / video MP4) dengan banyak provider cadangan.
 * Dipakai oleh .play / .ytmp3 / .ytmp4 / .video / .spotify.
 */

"use strict"

const axios = require("axios")
const { URL } = require("url")
const { UA, getJson, fetchBuffer, tryProviders, findUrl, toMp3, ytdlpDownload } = require("./downloader")

const YT_REGEX = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})[^\s]*/i

function parseYoutubeUrl(text) {
  const m = String(text || "").match(YT_REGEX)
  return m ? { url: `https://www.youtube.com/watch?v=${m[1]}`, id: m[1] } : null
}

/** Cek apakah buffer MP3 sungguhan: lewati tag ID3, lalu wajib frame MPEG Layer III. */
function isMp3(buf) {
  if (!buf || buf.length < 4) return false
  let i = 0
  if (buf.slice(0, 3).toString("latin1") === "ID3" && buf.length >= 10) {
    // ukuran tag ID3v2 = 4 byte syncsafe (7 bit per byte) + header 10 byte (+10 footer)
    i = 10 + ((buf[6] & 0x7f) << 21 | (buf[7] & 0x7f) << 14 | (buf[8] & 0x7f) << 7 | (buf[9] & 0x7f))
    if (buf[5] & 0x10) i += 10
  }
  while (i < buf.length && buf[i] === 0x00) i++ // lewati padding nol
  // Frame pertama harus tepat di sini dan frame kedua harus menyusul → bukan kebetulan
  const frameLen = (pos) => {
    if (pos + 4 > buf.length) return 0
    const b1 = buf[pos + 1], b2 = buf[pos + 2]
    // sync 11 bit + layer "01" (= Layer III); layer 10 = Layer II, 00 = AAC ADTS
    if (buf[pos] !== 0xff || (b1 & 0xe0) !== 0xe0 || (b1 & 0x06) !== 0x02) return 0
    const ver = (b1 >> 3) & 0x03 // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const brIdx = b2 >> 4, srIdx = (b2 >> 2) & 0x03, pad = (b2 >> 1) & 0x01
    if (ver === 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) return 0
    const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
    const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] }
    const bitrate = (ver === 3 ? BR1 : BR2)[brIdx] * 1000
    return Math.floor(((ver === 3 ? 144 : 72) * bitrate) / SR[ver][srIdx]) + pad
  }
  const len = frameLen(i)
  if (!len) return false
  return frameLen(i + len) > 0 // wajib ada frame kedua (header saja / terpotong ditolak)
}

/** Ambil URL (mp3/mp4), unduh, dan pastikan formatnya sesuai. */
async function urlToMedia(url, audio) {
  const buffer = await fetchBuffer(url)
  if (audio && !isMp3(buffer)) return toMp3(buffer)
  return buffer
}

// ─── Solver ummy/savefrom (kode lama, dipindah dari play.js/spotify.js) ─────

async function savefromDirectUrl(videoUrl) {
  let title = "Video"
  const usable = (urls) => (Array.isArray(urls) ? urls : []).filter((u) => (u.ext === "mp4" || u.name === "MP4") && u.url && String(u.no_audio) !== "true")
  let mp4 = []
  try {
    const res = await getJson(`https://api.siputzx.my.id/api/d/ummy?url=${encodeURIComponent(videoUrl)}`)
    if (res?.status && res.data) {
      title = res.data.meta?.title || title
      mp4 = usable(res.data.url)
    }
  } catch (_) {}

  // Ummy gagal ATAU tidak punya format MP4 + audio → coba SaveFrom
  if (!mp4.length) {
    const res = await getJson(`https://api.siputzx.my.id/api/d/savefrom?url=${encodeURIComponent(videoUrl)}`)
    const first = res?.status && res.data?.[0]
    if (!first || first.type === "error" || !first.data?.[0]) throw new Error("savefrom: " + (first?.message || "respon tidak valid"))
    title = first.data[0].meta?.title || title
    mp4 = usable(first.data[0].url)
  }

  if (!mp4.length) throw new Error("format MP4 dengan audio tidak ditemukan")
  const pick = mp4.find((u) => u.url.includes("googlevideo.com")) || mp4.find((u) => u.isConverterUI || u.downloadable) || mp4[0]
  if (pick.url.includes("googlevideo.com")) return { url: pick.url, title }

  const redirect = await axios.get(pick.url, {
    maxRedirects: 0, timeout: 25_000,
    validateStatus: (s) => s >= 200 && s < 400,
    headers: { "User-Agent": UA, Referer: "https://en.savefrom.net/" }
  })
  const location = redirect.headers.location
  if (!location) throw new Error("savefrom: tidak ada redirect")
  if (location.includes("/download/")) return { url: new URL(location, pick.url).toString(), title }

  const t = new URL(location, pick.url).searchParams.get("t")
  if (!t) throw new Error("savefrom: task id tidak ditemukan")
  const sseUrl = `${new URL(pick.url).origin}/tasks/${t}`

  const response = await axios.get(sseUrl, { responseType: "stream", timeout: 25_000, headers: { Accept: "text/event-stream", "User-Agent": UA } })
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); response.data.destroy(); fn(v) }
    const timer = setTimeout(() => finish(reject, new Error("savefrom: konversi timeout")), 90_000)
    // Simpan potongan baris yang belum lengkap di antara chunk
    const { StringDecoder } = require("string_decoder")
    const decoder = new StringDecoder("utf8")
    let pending = ""
    response.data.on("data", (chunk) => {
      pending += decoder.write(chunk)
      const lines = pending.split(/\r?\n/)
      pending = lines.pop()
      for (const line of lines) {
        if (!line.startsWith("data:")) continue
        try {
          const d = JSON.parse(line.slice(5).trim())
          if (d.downloadUrl) return finish(resolve, { url: d.downloadUrl, title })
          if (d.status === "failed") return finish(reject, new Error("savefrom: konversi gagal"))
        } catch (_) {}
      }
    })
    response.data.on("end", () => finish(reject, new Error("savefrom: SSE selesai tanpa hasil")))
    response.data.on("error", (e) => finish(reject, e))
  })
}

// ─── Provider ───────────────────────────────────────────────────────────────

function buildProviders(videoUrl, audio, maxDuration) {
  const type = audio ? "ytmp3" : "ytmp4"
  const ONEPUNYA_KEY = process.env.ONEPUNYA_KEY || ""
  const BETA_KEY = process.env.BETABOTZ_KEY || process.env.BETA_KEY || ""
  const list = [
    {
      name: "yt-dlp",
      run: async () => {
        const r = await ytdlpDownload(videoUrl, { audio, maxDuration })
        return { buffer: audio && !isMp3(r.buffer) ? await toMp3(r.buffer, r.ext) : r.buffer, title: r.title }
      }
    },
    {
      name: `siputzx-${type}`,
      run: async () => {
        const res = await getJson(`https://api.siputzx.my.id/api/d/${type}?url=${encodeURIComponent(videoUrl)}`, { timeout: 60_000 })
        if (res?.status === false) throw new Error(res.error || res.message || "status false")
        const url = findUrl(res?.data ?? res, ["dl", "download", "downloadUrl", "download_url", audio ? "mp3" : "mp4", "url", "link"])
        if (!url) throw new Error("link tidak ditemukan")
        return { buffer: await urlToMedia(url, audio), title: res?.data?.title || res?.data?.metadata?.title }
      }
    },
    {
      name: "savefrom",
      run: async () => {
        const r = await savefromDirectUrl(videoUrl)
        return { buffer: await urlToMedia(r.url, audio), title: r.title }
      }
    }
  ]
  if (ONEPUNYA_KEY) {
    list.push({
      name: "onepunya",
      run: async () => {
        const res = await getJson(`https://onepunya.qzz.io/api/download/youtube?url=${encodeURIComponent(videoUrl)}&apikey=${ONEPUNYA_KEY}`, { timeout: 60_000 })
        const r = res?.status && res.result
        const url = r && (audio ? (r.mp3 || r.audio || r.url) : (r.mp4 || r.video || r.url))
        if (!url) throw new Error(res?.message || "link tidak ditemukan")
        return { buffer: await urlToMedia(url, audio), title: r.title }
      }
    })
  }
  if (BETA_KEY) {
    list.push({
      name: "betabotz",
      run: async () => {
        let res
        try {
          res = await getJson(`https://api.betabotz.eu.org/api/download/${type}?url=${encodeURIComponent(videoUrl)}&apikey=${BETA_KEY}`, { timeout: 60_000 })
        } catch (e) {
          res = e.response?.data
          if (!res) throw e
        }
        if (/whitelist/i.test(res?.message || "")) {
          const err = new Error(`IP server belum di-whitelist di Betabotz (IP: ${res.ip || "?"})`)
          err.userMessage = `⚠️ *IP server bot belum di-whitelist di Betabotz!*\nIP: *${res.ip || "tidak diketahui"}*\nWhitelist di https://api.betabotz.eu.org/profile`
          throw err
        }
        const url = audio ? res?.result?.mp3 : res?.result?.mp4
        if (!url) throw new Error(res?.message || "link tidak ditemukan")
        return { buffer: await urlToMedia(url, audio), title: res.result.title }
      }
    })
  }
  return list
}

/**
 * @param {string} videoUrl  link YouTube
 * @param {{ audio: boolean, maxDuration?: number }} opts
 * @returns {Promise<{ buffer: Buffer, title?: string, provider: string }>}
 * @throws Error berisi daftar alasan semua provider gagal
 */
async function downloadYoutube(videoUrl, { audio, maxDuration }) {
  const providers = buildProviders(videoUrl, audio, maxDuration)
  const { result, provider, errors } = await tryProviders(providers, audio ? "YTMP3" : "YTMP4")
  if (result) return { ...result, provider }
  const err = new Error("Semua provider YouTube gagal:\n - " + errors.join("\n - "))
  err.errors = errors
  return Promise.reject(err)
}

module.exports = { parseYoutubeUrl, downloadYoutube, buildProviders, isMp3, savefromDirectUrl }
