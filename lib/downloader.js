/**
 * Helper downloader bersama untuk .tt, .play/.ytmp3/.ytmp4, .spotify, dll.
 *
 * Prinsip:
 *  - Setiap request punya TIMEOUT (dulu tidak ada → command bisa "menggantung").
 *  - Banyak provider dicoba berurutan; kegagalan satu provider tidak menghentikan
 *    yang lain, dan semua alasan gagal dikumpulkan untuk log.
 *  - yt-dlp dipakai sebagai provider paling andal (YouTube, TikTok, IG, FB ...).
 *    Binary diunduh otomatis ke ./bin saat pertama dipakai bila belum ada.
 *
 * ENV opsional:
 *  YTDLP_PATH          path binary yt-dlp sendiri
 *  YTDLP_COOKIES       path cookies.txt (untuk YouTube yang minta "sign in / bot check").
 *                      Jika tidak diisi, ./cookies.txt di folder bot dipakai otomatis bila ada.
 *  YTDLP_PROXY         proxy untuk yt-dlp, mis. socks5://user:pass@host:1080
 *  YTDLP_AUTO_DOWNLOAD=0  jangan unduh yt-dlp otomatis
 *  YTDLP_DISABLE=1     matikan yt-dlp sama sekali
 */

"use strict"

const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawn } = require("child_process")
const axios = require("axios")

const ROOT = path.join(__dirname, "..")
const BIN_DIR = path.join(ROOT, "bin")
const TMP_DIR = path.join(ROOT, "tmp")
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

const API_TIMEOUT = 25_000
const MAX_MEDIA_BYTES = 100 * 1024 * 1024 // batas WhatsApp ±100 MB

let ffmpegPath = null
try { ffmpegPath = require("ffmpeg-static") } catch (_) {}

function ensureTmp() {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true })
  return TMP_DIR
}

function tmpFile(ext) {
  ensureTmp()
  return path.join(TMP_DIR, `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`)
}

function safeUnlink(...files) {
  for (const f of files) {
    if (f) try { fs.unlinkSync(f) } catch (_) {}
  }
}

/** GET JSON dengan timeout + User-Agent. */
async function getJson(url, opts = {}) {
  const res = await axios.get(url, {
    timeout: opts.timeout || API_TIMEOUT,
    headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*", ...(opts.headers || {}) },
    params: opts.params
  })
  return res.data
}

/** Unduh URL menjadi Buffer, dengan batas ukuran & timeout. */
async function fetchBuffer(url, opts = {}) {
  const max = opts.maxBytes || MAX_MEDIA_BYTES
  const res = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: opts.timeout || 120_000,
    maxContentLength: max,
    maxBodyLength: max,
    headers: { "User-Agent": UA, ...(opts.headers || {}) }
  })
  const buf = Buffer.from(res.data)
  if (!buf.length) throw new Error("file kosong")
  const type = String(res.headers?.["content-type"] || "")
  // Beberapa API membalas halaman HTML / JSON error dengan status 200
  if (/text\/html|application\/json/i.test(type)) {
    throw new Error(`bukan file media (${type.split(";")[0]})`)
  }
  return buf
}

/**
 * Coba provider satu per satu. Provider = { name, run: async () => hasil }.
 * Hasil falsy dianggap gagal. Mengembalikan { result, provider, errors }.
 */
async function tryProviders(providers, tag = "DL") {
  const errors = []
  for (const p of providers) {
    try {
      const result = await p.run()
      if (result) {
        console.log(`[${tag}] ✅ ${p.name}`)
        return { result, provider: p.name, errors }
      }
      errors.push(`${p.name}: hasil kosong`)
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`)
    }
    console.warn(`[${tag}] ❌ ${errors[errors.length - 1]}`)
  }
  return { result: null, provider: null, errors }
}

/** Cari URL http pertama di object (untuk API yang format JSON-nya sering berubah). */
function findUrl(obj, keys = ["dl", "download", "download_url", "downloadUrl", "url", "link", "result"], depth = 0) {
  if (!obj || depth > 4) return null
  if (typeof obj === "string") return /^https?:\/\//.test(obj) ? obj : null
  if (Array.isArray(obj)) {
    for (const v of obj) { const u = findUrl(v, keys, depth + 1); if (u) return u }
    return null
  }
  if (typeof obj === "object") {
    for (const k of keys) {
      if (k in obj) { const u = findUrl(obj[k], keys, depth + 1); if (u) return u }
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === "object") { const u = findUrl(v, keys, depth + 1); if (u) return u }
    }
  }
  return null
}

// ─── ffmpeg ────────────────────────────────────────────────────────────────

function runFfmpeg(args, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg tidak tersedia"))
    const p = spawn(ffmpegPath, ["-y", "-hide_banner", "-loglevel", "error", ...args])
    let err = ""
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("ffmpeg timeout")) }, timeoutMs)
    p.stderr.on("data", (d) => { err += d })
    p.on("error", (e) => { clearTimeout(t); reject(e) })
    p.on("close", (code) => {
      clearTimeout(t)
      code === 0 ? resolve() : reject(new Error(`ffmpeg gagal (${code}): ${err.slice(-200)}`))
    })
  })
}

/** Ubah buffer audio/video apa pun menjadi MP3 (Buffer). */
async function toMp3(buffer, inExt = "mp4") {
  const input = tmpFile(inExt)
  const output = tmpFile("mp3")
  try {
    fs.writeFileSync(input, buffer)
    await runFfmpeg(["-i", input, "-vn", "-c:a", "libmp3lame", "-b:a", "128k", output])
    const out = fs.readFileSync(output)
    if (!out.length) throw new Error("hasil MP3 kosong")
    return out
  } finally {
    safeUnlink(input, output)
  }
}

// ─── yt-dlp ────────────────────────────────────────────────────────────────

function ytdlpAssetName() {
  const arch = os.arch()
  switch (process.platform) {
    case "win32": return arch === "ia32" ? "yt-dlp_x86.exe" : "yt-dlp.exe"
    case "darwin": return "yt-dlp_macos"
    case "linux":
      if (arch === "arm64") return "yt-dlp_linux_aarch64"
      if (arch === "arm") return "yt-dlp_linux_armv7l"
      return "yt-dlp_linux"
    default: return null
  }
}

function which(cmd) {
  const exts = process.platform === "win32" ? [".exe", ".cmd", ""] : [""]
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    for (const ext of exts) {
      const f = path.join(dir, cmd + ext)
      try { if (fs.statSync(f).isFile()) return f } catch (_) {}
    }
  }
  return null
}

let ytdlpPromise = null

/** Path binary yt-dlp (unduh otomatis jika perlu) atau null. */
function getYtdlp() {
  if (process.env.YTDLP_DISABLE === "1") return Promise.resolve(null)
  if (ytdlpPromise) return ytdlpPromise
  ytdlpPromise = (async () => {
    if (process.env.YTDLP_PATH && fs.existsSync(process.env.YTDLP_PATH)) return process.env.YTDLP_PATH
    const local = path.join(BIN_DIR, process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp")
    if (fs.existsSync(local)) return local
    const sys = which("yt-dlp")
    if (sys) return sys
    if (process.env.YTDLP_AUTO_DOWNLOAD === "0") return null
    const asset = ytdlpAssetName()
    if (!asset) return null
    try {
      console.log(`[yt-dlp] Mengunduh ${asset} ke ./bin (sekali saja)...`)
      const base = "https://github.com/yt-dlp/yt-dlp/releases/latest/download"
      const res = await axios.get(`${base}/${asset}`, {
        responseType: "arraybuffer", timeout: 180_000, maxRedirects: 10, headers: { "User-Agent": UA }
      })
      // Verifikasi SHA-256 dengan daftar checksum resmi rilis yang sama
      const sums = await axios.get(`${base}/SHA2-256SUMS`, { timeout: 30_000, maxRedirects: 10, headers: { "User-Agent": UA }, responseType: "text" })
      const expected = String(sums.data).split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((p) => p[1] === asset)?.[0]
      const actual = require("crypto").createHash("sha256").update(Buffer.from(res.data)).digest("hex")
      if (!expected || expected.toLowerCase() !== actual) throw new Error(`checksum yt-dlp tidak cocok (${asset})`)
      if (!fs.existsSync(BIN_DIR)) fs.mkdirSync(BIN_DIR, { recursive: true })
      // Tulis ke file sementara lalu rename → tidak ada binary setengah jadi
      const part = `${local}.part`
      try {
        fs.writeFileSync(part, Buffer.from(res.data))
        if (process.platform !== "win32") fs.chmodSync(part, 0o755)
        fs.renameSync(part, local)
      } catch (e) {
        safeUnlink(part)
        throw e
      }
      console.log("[yt-dlp] Siap:", local)
      return local
    } catch (e) {
      console.warn("[yt-dlp] Gagal mengunduh binary:", e.message)
      ytdlpPromise = null // coba lagi lain kali
      return null
    }
  })()
  return ytdlpPromise
}

function runProcess(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true })
    let out = "", err = ""
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("yt-dlp timeout")) }, timeoutMs)
    p.stdout.on("data", (d) => { out += d })
    p.stderr.on("data", (d) => { err += d })
    p.on("error", (e) => { clearTimeout(t); reject(e) })
    p.on("close", (code) => {
      clearTimeout(t)
      if (code === 0) return resolve(out)
      const line = err.split("\n").reverse().find((l) => /ERROR/.test(l)) || err.slice(-300)
      reject(new Error(line.trim() || `yt-dlp exit ${code}`))
    })
  })
}

/** cookies.txt untuk yt-dlp: YTDLP_COOKIES, atau ./cookies.txt di folder bot. */
function cookiesFile() {
  const p = process.env.YTDLP_COOKIES || path.join(__dirname, "..", "cookies.txt")
  try { return fs.statSync(p).size > 0 ? p : null } catch (_) { return null }
}

/**
 * Unduh media dengan yt-dlp.
 * @param {string} url
 * @param {{ audio?: boolean, timeoutMs?: number }} opts
 * @returns {Promise<{ buffer: Buffer, title: string, ext: string } | null>}
 */
async function ytdlpDownload(url, opts = {}) {
  const bin = await getYtdlp()
  if (!bin) throw new Error("yt-dlp tidak tersedia")
  ensureTmp()
  // Folder unik per pemanggilan: file yang dibaca pasti milik panggilan ini,
  // dan sisa file parsial (timeout/gagal) ikut terhapus di finally.
  const dir = fs.mkdtempSync(path.join(TMP_DIR, "ytdlp_"))
  const args = [
    "--no-playlist", "--no-warnings", "--no-progress", "--restrict-filenames",
    // Hanya extractor situs resmi; extractor "generic" (URL apa saja) dimatikan.
    // allowGeneric hanya dipakai test integrasi (server lokal).
    "--use-extractors", opts.allowGeneric ? "default" : "default,-generic",
    "--max-filesize", "95M", "-o", path.join(dir, "media.%(ext)s"),
    "--no-simulate", "--print", "before_dl:%(title)s"
  ]
  if (opts.maxDuration) args.push("--match-filter", `duration<=${opts.maxDuration}`)
  if (ffmpegPath) args.push("--ffmpeg-location", ffmpegPath)
  const cookies = cookiesFile()
  if (cookies) {
    // Client "ios"/"tv" mengabaikan cookies → paksa client yang memakai cookies
    args.push("--cookies", cookies, "--extractor-args", "youtube:player_client=web,mweb,android")
  }
  if (process.env.YTDLP_PROXY) args.push("--proxy", process.env.YTDLP_PROXY)
  if (opts.audio) {
    args.push("-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "5")
  } else {
    args.push("-f", "b[ext=mp4][height<=720]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720]/b", "--merge-output-format", "mp4")
  }
  args.push("--", url)

  try {
    let out
    try {
      out = await runProcess(bin, args, opts.timeoutMs || 240_000)
    } catch (e) {
      if (/sign in to confirm|not a bot|cookies/i.test(e.message || "")) {
        e.message = (cookies
          ? "YouTube menolak (cookies.txt kedaluwarsa/tidak valid, export ulang). "
          : "YouTube minta login (IP server diblokir) → pasang cookies.txt, lihat README. ") + e.message
      }
      throw e
    }
    const title = out.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || "Media"
    const files = fs.readdirSync(dir).filter((f) => f.startsWith("media.") && !/\.(part|ytdl|temp)$/.test(f))
    if (files.length !== 1) throw new Error(opts.maxDuration ? "yt-dlp tidak menghasilkan file (mungkin durasi melebihi batas)" : "yt-dlp tidak menghasilkan file")
    const file = path.join(dir, files[0])
    let buffer = fs.readFileSync(file)
    if (!buffer.length) throw new Error("file yt-dlp kosong")
    let ext = path.extname(file).slice(1).toLowerCase()
    // Pemanggil video mengirim sebagai video/mp4 → pastikan benar-benar MP4 (H.264/AAC)
    if (!opts.audio && ext !== "mp4") {
      const mp4 = path.join(dir, "converted.mp4")
      await runFfmpeg(["-i", file, "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-movflags", "+faststart", mp4], 300_000)
      buffer = fs.readFileSync(mp4)
      ext = "mp4"
    }
    return { buffer, title, ext: ext || (opts.audio ? "mp3" : "mp4") }
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch (_) {}
  }
}

module.exports = {
  UA, API_TIMEOUT, MAX_MEDIA_BYTES, TMP_DIR,
  getJson, fetchBuffer, tryProviders, findUrl,
  toMp3, runFfmpeg, tmpFile, safeUnlink, ensureTmp,
  getYtdlp, ytdlpDownload, cookiesFile
}
