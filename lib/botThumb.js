"use strict"
/**
 * Thumbnail kecil foto profil bot untuk kartu menu.
 *
 * Foto TIDAK dikirim sebagai pesan gambar (.jpg) yang harus di-download user,
 * tapi ditempel sebagai jpegThumbnail di header pesan, jadi langsung tampil.
 *
 * Sumber (urut): foto profil WhatsApp bot → env MENU_IMAGE → bawaan catbox.
 * Hasil dikecilkan (sharp, kalau tidak ada pakai ffmpeg-static) dan disimpan
 * di RAM 6 jam.
 */

const axios = require("axios")
const { spawn } = require("child_process")

const DEFAULT_IMAGE = "https://files.catbox.moe/cz6tt0.jpg"
const CACHE_MS = 6 * 60 * 60 * 1000
const RETRY_MS = 10 * 60 * 1000
const MAX_BYTES = 60 * 1024 // thumbnail di dalam pesan harus kecil
const SIZE = 256

let cache = null // { buf, at }
let failedAt = 0
let inflight = null

function resizeWithSharp(buf) {
  const sharp = require("sharp")
  return sharp(buf).resize({ width: SIZE, height: SIZE, fit: "cover" }).jpeg({ quality: 70 }).toBuffer()
}

function resizeWithFfmpeg(buf) {
  const ffmpeg = require("ffmpeg-static")
  if (!ffmpeg) throw new Error("ffmpeg-static tidak ada")
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, [
      "-loglevel", "error", "-i", "pipe:0",
      "-vf", `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=increase,crop=${SIZE}:${SIZE}`,
      "-frames:v", "1", "-q:v", "5", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"
    ])
    const out = []
    let err = ""
    p.stdout.on("data", (d) => out.push(d))
    p.stderr.on("data", (d) => { err += d })
    p.on("error", reject)
    p.on("close", (code) => (code === 0 && out.length ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg ${code}: ${err.slice(0, 200)}`))))
    p.stdin.on("error", () => {})
    p.stdin.end(buf)
  })
}

async function shrink(buf) {
  try { return await resizeWithSharp(buf) } catch (_) {}
  return resizeWithFfmpeg(buf)
}

async function download(url) {
  const res = await axios.get(url, { responseType: "arraybuffer", timeout: 10000, maxContentLength: 5 * 1024 * 1024 })
  return Buffer.from(res.data)
}

async function load(ryzu) {
  const sources = []
  try {
    const me = ryzu?.user?.id
    if (me) {
      const { jidNormalizedUser } = require("@whiskeysockets/baileys")
      const url = await ryzu.profilePictureUrl(jidNormalizedUser(me), "image")
      if (url) sources.push(url)
    }
  } catch (_) { /* privasi foto profil / belum ada foto → pakai cadangan */ }
  sources.push(process.env.MENU_IMAGE || DEFAULT_IMAGE)

  let lastErr = null
  for (const url of sources) {
    try {
      const small = await shrink(await download(url))
      if (small.length > MAX_BYTES) throw new Error(`thumbnail ${small.length} B terlalu besar`)
      return small
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr || new Error("tidak ada sumber foto")
}

/** Buffer JPEG kecil, atau null kalau gagal (menu tetap terkirim tanpa foto). */
function getBotThumb(ryzu) {
  if (process.env.SMOKE_TEST) return Promise.resolve(null)
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.buf)
  // Baru gagal → jangan coba unduh lagi dulu; pakai foto lama kalau ada
  if (Date.now() - failedAt < RETRY_MS) return Promise.resolve(cache?.buf || null)
  if (!inflight) {
    inflight = load(ryzu)
      .then((buf) => { cache = { buf, at: Date.now() }; return buf })
      .catch((e) => {
        failedAt = Date.now()
        console.error("[MENU] Foto bot untuk menu gagal dimuat:", e.message)
        return cache?.buf || null
      })
      .finally(() => { inflight = null })
  }
  return inflight
}

module.exports = { getBotThumb, _shrink: shrink, _resizeWithFfmpeg: resizeWithFfmpeg }
