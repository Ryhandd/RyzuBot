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

/** Cek apakah buffer sudah MP3 (ID3 tag atau MPEG frame sync). */
function isMp3(buf) {
  if (!buf || buf.length < 3) return false
  if (buf.slice(0, 3).toString("latin1") === "ID3") return true
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0 // bukan AAC ADTS (layer 00)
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
  let urls = []
  try {
    const res = await getJson(`https://api.siputzx.my.id/api/d/ummy?url=${encodeURIComponent(videoUrl)}`)
    if (res?.status && res.data) {
      title = res.data.meta?.title || title
      urls = res.data.url || []
    }
  } catch (_) {}

  if (!urls.length) {
    const res = await getJson(`https://api.siputzx.my.id/api/d/savefrom?url=${encodeURIComponent(videoUrl)}`)
    const first = res?.status && res.data?.[0]
    if (!first || first.type === "error" || !first.data?.[0]) throw new Error("savefrom: " + (first?.message || "respon tidak valid"))
    title = first.data[0].meta?.title || title
    urls = first.data[0].url || []
  }

  const mp4 = urls.filter((u) => (u.ext === "mp4" || u.name === "MP4") && u.url && String(u.no_audio) !== "true")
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
    response.data.on("data", (chunk) => {
      for (const line of chunk.toString().split("\n")) {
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

function buildProviders(videoUrl, audio) {
  const type = audio ? "ytmp3" : "ytmp4"
  const ONEPUNYA_KEY = process.env.ONEPUNYA_KEY || ""
  const BETA_KEY = process.env.BETABOTZ_KEY || process.env.BETA_KEY || ""
  const list = [
    {
      name: "yt-dlp",
      run: async () => {
        const r = await ytdlpDownload(videoUrl, { audio })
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
 * @param {{ audio: boolean }} opts
 * @returns {Promise<{ buffer: Buffer, title?: string, provider: string }>}
 * @throws Error berisi daftar alasan semua provider gagal
 */
async function downloadYoutube(videoUrl, { audio }) {
  const providers = buildProviders(videoUrl, audio)
  const { result, provider, errors } = await tryProviders(providers, audio ? "YTMP3" : "YTMP4")
  if (result) return { ...result, provider }
  const err = new Error("Semua provider YouTube gagal:\n - " + errors.join("\n - "))
  err.errors = errors
  return Promise.reject(err)
}

module.exports = { parseYoutubeUrl, downloadYoutube, buildProviders, isMp3, savefromDirectUrl }
