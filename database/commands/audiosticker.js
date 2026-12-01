/**
 * .sa — Native WhatsApp Sound Sticker Command
 *
 * Membuat satu pesan Sound Sticker native WhatsApp (bukan stiker + audio terpisah):
 * - Video (wajib memiliki audio) → langsung diproses menjadi animated Sound Sticker
 * - Foto → disimpan sebagai pending, lalu pasangkan dengan audio via .sa
 * - Video/audio lebih dari 25 detik otomatis dipotong ke 25 detik pertama
 * - Reply pesan (quotedMessage) → mendukung foto, video, audio, dan document media
 *
 * .sacancel — Membatalkan pending pairing foto/audio
 */

"use strict"

const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const { spawnSync } = require("child_process")
const { downloadContentFromMessage } = require("@whiskeysockets/baileys")
let downloadContentFn = downloadContentFromMessage
const { sendSoundSticker, MAX_SOUND_STICKER_AUDIO_BYTES } = require("../../lib/soundSticker")
const { buildExifBuffer } = require("../../lib/exif")
const { getStickerPack, getStickerAuthor } = require("../../lib/phone")

// ── CONSTANTS ──
const PAIRING_TIMEOUT_MS = 5 * 60 * 1000     // 5 menit
const MAX_VIDEO_DURATION = 25                // detik; lebih panjang → dipotong otomatis
const MAX_AUDIO_DURATION = 25                // detik; lebih panjang → dipotong otomatis
const DURATION_TOLERANCE = 0.05              // toleransi kontainer
const MAX_FILE_SIZE = 16 * 1024 * 1024       // 16 MB
const MAX_WEBP_BYTES = 480 * 1024            // optimasi animated WebP agar ringan
const MAX_CONCURRENT_JOBS = 3

const TMP_DIR = path.join(process.cwd(), "tmp")

// Resolve biner FFmpeg (prioritas ffmpeg-static agar lintas OS)
const FFMPEG_BIN = (() => {
  try {
    const p = require("ffmpeg-static")
    if (p && fs.existsSync(p)) return p
  } catch (_) {}
  return "ffmpeg"
})()

// ── PENDING PAIRING STATE ──
// Key: `${senderJid}::${chatJid}` → { type: "photo"|"audio", filePath, timer, locked, createdAt }
const pendingPairings = new Map()

// ── CONCURRENT JOB LIMITER ──
let activeJobs = 0
const jobQueue = []

function acquireJob() {
  return new Promise((resolve) => {
    if (activeJobs < MAX_CONCURRENT_JOBS) {
      activeJobs++
      resolve()
    } else {
      jobQueue.push(resolve)
    }
  })
}

function releaseJob() {
  activeJobs = Math.max(0, activeJobs - 1)
  if (jobQueue.length > 0) {
    activeJobs++
    jobQueue.shift()()
  }
}

// ── FILE & PAIRING HELPERS ──
function ensureTmp() {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true })
}

function tmpFile(name) {
  return path.join(TMP_DIR, name)
}

function safeUnlink(fp) {
  try {
    if (fp && fs.existsSync(fp)) fs.unlinkSync(fp)
  } catch (_) {}
}

function pairKey(sender, chat) {
  return `${sender}::${chat}`
}

function clearPairing(key) {
  const p = pendingPairings.get(key)
  if (!p) return
  if (p.timer) clearTimeout(p.timer)
  safeUnlink(p.filePath)
  pendingPairings.delete(key)
}

function setPendingPairing(key, data) {
  clearPairing(key)
  const timer = setTimeout(() => clearPairing(key), PAIRING_TIMEOUT_MS)
  timer.unref?.()
  pendingPairings.set(key, {
    ...data,
    timer,
    locked: false,
    createdAt: Date.now(),
  })
}

// ── MEDIA DOWNLOAD ──
async function downloadMedia(mediaMsg, type) {
  if (!mediaMsg || (!mediaMsg.url && !mediaMsg.directPath)) {
    throw new Error("Media tidak tersedia atau sudah kedaluwarsa.")
  }
  const stream = await downloadContentFn(mediaMsg, type)
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > MAX_FILE_SIZE) {
      throw new Error(`File terlalu besar (maks ${MAX_FILE_SIZE / 1024 / 1024} MB)`)
    }
    chunks.push(chunk)
  }
  const buf = Buffer.concat(chunks, size)
  if (!buf.length) throw new Error("File media kosong atau rusak.")
  return buf
}

// ── FFPROBE / FFMPEG MEDIA INSPECTION ──
function probeMedia(fp) {
  // Coba ffprobe dulu
  const r = spawnSync(
    "ffprobe",
    [
      "-v", "error",
      "-show_entries", "format=duration:stream=codec_type",
      "-of", "json",
      fp,
    ],
    { encoding: "utf8", timeout: 15000 }
  )

  if (!r.error && r.status === 0 && r.stdout) {
    try {
      const info = JSON.parse(r.stdout)
      const duration = parseFloat(info.format?.duration) || 0
      const streams = Array.isArray(info.streams) ? info.streams : []
      const hasAudio = streams.some((s) => s.codec_type === "audio")
      const hasVideo = streams.some((s) => s.codec_type === "video")
      return { valid: true, duration, hasAudio, hasVideo }
    } catch (_) {}
  }

  // Fallback jika ffprobe tidak ada di PATH: baca output `ffmpeg -i`
  const fb = spawnSync(FFMPEG_BIN, ["-i", fp], { encoding: "utf8", timeout: 15000 })
  const errText = fb.stderr || ""
  if (/Invalid data found|No such file|could not find codec/i.test(errText)) {
    return { valid: false, duration: 0, hasAudio: false, hasVideo: false }
  }
  let duration = 0
  const m = errText.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (m) {
    duration = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3])
  }
  const hasAudio = /Stream\s+#\d+:\d+.*:\s*Audio:/i.test(errText)
  const hasVideo = /Stream\s+#\d+:\d+.*:\s*Video:/i.test(errText)
  return { valid: hasAudio || hasVideo || duration > 0, duration, hasAudio, hasVideo }
}

// ── FFMPEG CONVERTERS (contain + alpha transparan, tanpa black matte) ──

// format=rgba menjaga alpha sumber (PNG/WebP/MOV transparan) dan memastikan area pad
// benar-benar transparan (alpha=0), bukan yuv420p black bar.
const CONTAIN_WEBP_FILTER =
  "format=rgba," +
  "scale=w=512:h=512:force_original_aspect_ratio=decrease," +
  "pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000"

function convertVideoToWebP(inputPath, outputPath) {
  const presets = [
    { fps: 15, quality: 75 },
    { fps: 12, quality: 55 },
    { fps: 10, quality: 40 },
    { fps: 8, quality: 30 },
    { fps: 6, quality: 25 },
  ]

  let lastErr = ""
  for (const { fps, quality } of presets) {
    const args = [
      "-y", "-i", inputPath,
      "-vf", `${CONTAIN_WEBP_FILTER},fps=${fps}`,
      "-vcodec", "libwebp",
      "-loop", "0",
      "-preset", "default",
      "-an",
      "-vsync", "0",
      "-compression_level", "4",
      "-quality", String(quality),
      "-t", String(MAX_VIDEO_DURATION),
      outputPath,
    ]
    const r = spawnSync(FFMPEG_BIN, args, { stdio: "pipe", timeout: 60000 })
    if (r.status !== 0) {
      lastErr = r.stderr?.toString() || "unknown ffmpeg error"
      throw new Error("FFmpeg gagal konversi video ke WebP: " + lastErr.slice(-200))
    }
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size <= MAX_WEBP_BYTES) {
      return
    }
  }
}

function convertImageToWebP(inputPath, outputPath) {
  const args = [
    "-y", "-i", inputPath,
    "-vf", CONTAIN_WEBP_FILTER,
    "-vcodec", "libwebp",
    "-lossless", "0",
    "-quality", "82",
    outputPath,
  ]
  const r = spawnSync(FFMPEG_BIN, args, { stdio: "pipe", timeout: 30000 })
  if (r.status !== 0) {
    const err = r.stderr?.toString() || "unknown ffmpeg error"
    throw new Error("FFmpeg gagal konversi foto ke WebP: " + err.slice(-200))
  }
}

function convertAudioToOpus(inputPath, outputPath) {
  // -vn -sn -dn -map 0:a:0 penting agar cover art (mis. di MP3) tidak ikut masuk sebagai stream video Theora di OGG
  const bitrates = ["64k", "48k", "32k"]
  for (const bitrate of bitrates) {
    const args = [
      "-y", "-i", inputPath,
      "-t", String(MAX_AUDIO_DURATION),
      "-vn", "-sn", "-dn",
      "-map", "0:a:0",
      "-c:a", "libopus",
      "-b:a", bitrate,
      "-ar", "48000",
      "-ac", "1",
      outputPath,
    ]
    const r = spawnSync(FFMPEG_BIN, args, { stdio: "pipe", timeout: 30000 })
    if (r.status !== 0) {
      const err = r.stderr?.toString() || "unknown ffmpeg error"
      throw new Error("FFmpeg gagal konversi audio ke OGG/Opus: " + err.slice(-200))
    }
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size <= MAX_SOUND_STICKER_AUDIO_BYTES) {
      return
    }
  }
  throw new Error("Ukuran audio setelah kompresi masih terlalu besar untuk Sound Sticker (maks ~950 KB).")
}

async function addStickerExif(webpBuffer) {
  try {
    const { Image } = require("node-webpmux")
    const img = new Image()
    await img.load(webpBuffer)
    img.exif = buildExifBuffer(getStickerPack(), getStickerAuthor())
    return await img.save(null)
  } catch (_) {
    return webpBuffer
  }
}

// ── MEDIA DETECTION (pesan langsung & quoted message) ──

function unwrapMessage(raw) {
  let m = raw
  for (let i = 0; i < 4 && m; i++) {
    if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message
    else if (m.viewOnceMessage?.message) m = m.viewOnceMessage.message
    else if (m.viewOnceMessageV2?.message) m = m.viewOnceMessageV2.message
    else if (m.viewOnceMessageV2Extension?.message) m = m.viewOnceMessageV2Extension.message
    else if (m.documentWithCaptionMessage?.message) m = m.documentWithCaptionMessage.message
    else break
  }
  return m || null
}

function detectMedia(rawMessage) {
  const m = unwrapMessage(rawMessage)
  if (!m) return { visual: null, audio: null }

  let visual = null
  let audio = null

  if (m.imageMessage) {
    visual = { media: m.imageMessage, kind: "photo", dlType: "image" }
  } else if (m.videoMessage) {
    visual = { media: m.videoMessage, kind: "video", dlType: "video" }
  } else if (m.audioMessage) {
    audio = { media: m.audioMessage, dlType: "audio" }
  } else if (m.documentMessage) {
    const doc = m.documentMessage
    const mime = (doc.mimetype || "").toLowerCase()
    const fname = (doc.fileName || "").toLowerCase()

    if (mime.startsWith("video/") || /\.(mp4|mov|mkv|webm|avi)$/i.test(fname)) {
      visual = { media: doc, kind: "video", dlType: "document" }
    } else if (mime.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif)$/i.test(fname)) {
      // GIF dokumen diperlakukan sebagai video agar animasi tetap jalan
      const isGif = mime === "image/gif" || fname.endsWith(".gif")
      visual = { media: doc, kind: isGif ? "video" : "photo", dlType: "document" }
    } else if (mime.startsWith("audio/") || /\.(mp3|ogg|opus|m4a|aac|wav|flac)$/i.test(fname)) {
      audio = { media: doc, dlType: "document" }
    }
  }

  return { visual, audio }
}

/**
 * Bangun object quoted kompatibel { key, message } untuk mengirim balasan/quote
 * ke pesan pemicu (atau pesan media yang di-reply).
 */
function buildReplyQuote(msg) {
  if (!msg?.key?.id || !msg?.message) return null
  return msg
}

// ── CORE PROCESSORS ──

async function processVideoSoundSticker(ctx, videoBuffer) {
  const { ryzu, from, msg, reply } = ctx
  const id = crypto.randomBytes(6).toString("hex")
  const tmpFiles = []

  await acquireJob()
  try {
    const videoPath = tmpFile(`sa_vid_${id}.bin`)
    const webpPath = tmpFile(`sa_vid_${id}.webp`)
    const audioPath = tmpFile(`sa_vid_${id}.ogg`)
    tmpFiles.push(videoPath, webpPath, audioPath)
    fs.writeFileSync(videoPath, videoBuffer)

    const info = probeMedia(videoPath)
    if (!info.valid || !info.hasVideo) {
      return reply("❌ File video tidak valid atau rusak.")
    }
    if (!info.hasAudio) {
      return reply("❌ Video ini tidak memiliki audio. Kirim video yang memiliki suara.")
    }

    await reply(
      info.duration > MAX_VIDEO_DURATION + DURATION_TOLERANCE
        ? `⏳ Video ${Math.round(info.duration)} detik, dipotong otomatis ke ${MAX_VIDEO_DURATION} detik pertama. Memproses Sound Sticker...`
        : "⏳ Memproses Sound Sticker dari video..."
    )

    convertVideoToWebP(videoPath, webpPath)
    const webpBuf = await addStickerExif(fs.readFileSync(webpPath))

    convertAudioToOpus(videoPath, audioPath)
    const opusBuf = fs.readFileSync(audioPath)
    const audioInfo = probeMedia(audioPath)
    const audioDur = audioInfo.duration || info.duration || 1

    await sendSoundSticker(ryzu, from, webpBuf, opusBuf, {
      isAnimated: true,
      durationSeconds: audioDur,
      quoted: buildReplyQuote(msg),
    })
    await ryzu.sendMessage(from, { text: "✅ Sound Sticker berhasil dibuat!" }, { quoted: msg })
  } catch (e) {
    console.error("[SA] Video processing error:", e)
    await reply(`❌ Gagal membuat Sound Sticker: ${e.message}`)
  } finally {
    releaseJob()
    tmpFiles.forEach(safeUnlink)
  }
}

async function processPhotoAudioSoundSticker(ctx, photoBuffer, audioBuffer) {
  const { ryzu, from, msg, reply } = ctx
  const id = crypto.randomBytes(6).toString("hex")
  const tmpFiles = []

  await acquireJob()
  try {
    const photoPath = tmpFile(`sa_img_${id}.bin`)
    const webpPath = tmpFile(`sa_img_${id}.webp`)
    const rawAudio = tmpFile(`sa_aud_${id}.bin`)
    const opusPath = tmpFile(`sa_aud_${id}.ogg`)
    tmpFiles.push(photoPath, webpPath, rawAudio, opusPath)

    fs.writeFileSync(photoPath, photoBuffer)
    fs.writeFileSync(rawAudio, audioBuffer)

    const audioInfo = probeMedia(rawAudio)
    if (!audioInfo.valid || !audioInfo.hasAudio) {
      return reply("❌ File audio tidak valid atau tidak memiliki stream suara.")
    }
    await reply(
      audioInfo.duration > MAX_AUDIO_DURATION + DURATION_TOLERANCE
        ? `⏳ Audio ${Math.round(audioInfo.duration)} detik, dipotong otomatis ke ${MAX_AUDIO_DURATION} detik pertama. Memproses Sound Sticker...`
        : "⏳ Memproses Sound Sticker dari foto + audio..."
    )

    convertImageToWebP(photoPath, webpPath)
    const webpBuf = await addStickerExif(fs.readFileSync(webpPath))

    convertAudioToOpus(rawAudio, opusPath)
    const opusBuf = fs.readFileSync(opusPath)
    const opusInfo = probeMedia(opusPath)

    await sendSoundSticker(ryzu, from, webpBuf, opusBuf, {
      isAnimated: false,
      durationSeconds: opusInfo.duration || audioInfo.duration || 1,
      quoted: buildReplyQuote(msg),
    })
    await ryzu.sendMessage(from, { text: "✅ Sound Sticker berhasil dibuat!" }, { quoted: msg })
  } catch (e) {
    console.error("[SA] Photo+Audio processing error:", e)
    await reply(`❌ Gagal membuat Sound Sticker: ${e.message}`)
  } finally {
    releaseJob()
    tmpFiles.forEach(safeUnlink)
  }
}

// ── COMMAND EXPORT ──

module.exports = {
  name: "sa",
  alias: ["sacancel"],
  category: "tools",

  // Diekspor untuk automated testing
  _internals: {
    setDownloadFn(fn) { downloadContentFn = fn || downloadContentFromMessage },
    pendingPairings,
    pairKey,
    clearPairing,
    probeMedia,
    convertVideoToWebP,
    convertImageToWebP,
    convertAudioToOpus,
    detectMedia,
    unwrapMessage,
    MAX_VIDEO_DURATION,
    MAX_AUDIO_DURATION,
    PAIRING_TIMEOUT_MS,
  },

  async execute(ctx) {
    const { msg, from, sender, command, reply, prefix, quoted } = ctx
    const key = pairKey(sender, from)

    // ── .sacancel ──
    if (command === "sacancel") {
      if (pendingPairings.has(key)) {
        clearPairing(key)
        return reply("✅ Pairing Sound Sticker dibatalkan.")
      }
      return reply("❌ Tidak ada pending pairing yang aktif.")
    }

    // ── .sa ──
    ensureTmp()
    const existing = pendingPairings.get(key)
    if (existing?.locked) {
      return reply("⏳ Sound Sticker kamu masih diproses. Tunggu sebentar...")
    }

    // Deteksi media pada pesan langsung dan pesan yang di-reply (quoted)
    const direct = detectMedia(msg?.message)
    const quotedFound = quoted ? detectMedia(quoted) : { visual: null, audio: null }

    const visual = direct.visual || quotedFound.visual
    const audio = direct.audio || quotedFound.audio

    // 1. Jika pesan langsung berisi photo DAN quoted berisi audio (atau sebaliknya),
    //    langsung pasangkan tanpa butuh langkah tambahan!
    if (direct.visual?.kind === "photo" && quotedFound.audio) {
      try {
        const [photoBuf, audioBuf] = await Promise.all([
          downloadMedia(direct.visual.media, direct.visual.dlType),
          downloadMedia(quotedFound.audio.media, quotedFound.audio.dlType),
        ])
        clearPairing(key)
        return await processPhotoAudioSoundSticker(ctx, photoBuf, audioBuf)
      } catch (e) {
        return reply(`❌ Gagal mengunduh media: ${e.message}`)
      }
    }
    if (direct.audio && quotedFound.visual?.kind === "photo") {
      try {
        const [photoBuf, audioBuf] = await Promise.all([
          downloadMedia(quotedFound.visual.media, quotedFound.visual.dlType),
          downloadMedia(direct.audio.media, direct.audio.dlType),
        ])
        clearPairing(key)
        return await processPhotoAudioSoundSticker(ctx, photoBuf, audioBuf)
      } catch (e) {
        return reply(`❌ Gagal mengunduh media: ${e.message}`)
      }
    }

    // 2. VIDEO (langsung proses menggunakan audio asli video, tanpa pairing)
    if (visual?.kind === "video") {
      try {
        const videoBuf = await downloadMedia(visual.media, visual.dlType)
        return await processVideoSoundSticker(ctx, videoBuf)
      } catch (e) {
        return reply(`❌ Gagal mengunduh video: ${e.message}`)
      }
    }

    // 3. FOTO
    if (visual?.kind === "photo") {
      // Jika sudah ada pending audio milik user di chat ini → langsung gabungkan
      if (existing && existing.type === "audio") {
        existing.locked = true
        clearTimeout(existing.timer)
        try {
          const photoBuf = await downloadMedia(visual.media, visual.dlType)
          const audioBuf = fs.readFileSync(existing.filePath)
          clearPairing(key)
          return await processPhotoAudioSoundSticker(ctx, photoBuf, audioBuf)
        } catch (e) {
          clearPairing(key)
          return reply(`❌ Gagal memproses foto + audio: ${e.message}`)
        }
      }

      // Belum ada pending audio → simpan foto sebagai pending
      try {
        const photoBuf = await downloadMedia(visual.media, visual.dlType)
        const id = crypto.randomBytes(6).toString("hex")
        const photoPath = tmpFile(`sa_pend_img_${id}.bin`)
        fs.writeFileSync(photoPath, photoBuf)

        setPendingPairing(key, { type: "photo", filePath: photoPath })
        return reply(
          "🖼️ Foto diterima! Sekarang kirim audio dengan caption .sa untuk membuat Sound Sticker.\n\n" +
          `⏰ Batas waktu: 5 menit | Batalkan: *${prefix}sacancel*`
        )
      } catch (e) {
        return reply(`❌ Gagal mengunduh foto: ${e.message}`)
      }
    }

    // 4. AUDIO
    if (audio) {
      // Jika sudah ada pending foto milik user di chat ini → langsung gabungkan
      if (existing && existing.type === "photo") {
        existing.locked = true
        clearTimeout(existing.timer)
        try {
          const audioBuf = await downloadMedia(audio.media, audio.dlType)
          const photoBuf = fs.readFileSync(existing.filePath)
          clearPairing(key)
          return await processPhotoAudioSoundSticker(ctx, photoBuf, audioBuf)
        } catch (e) {
          clearPairing(key)
          return reply(`❌ Gagal memproses audio: ${e.message}`)
        }
      }

      // Belum ada pending foto → validasi audio & simpan sebagai pending (untuk mendukung alur reply foto setelah kirim audio)
      try {
        const audioBuf = await downloadMedia(audio.media, audio.dlType)
        const id = crypto.randomBytes(6).toString("hex")
        const probePath = tmpFile(`sa_pend_aud_${id}.bin`)
        fs.writeFileSync(probePath, audioBuf)

        const info = probeMedia(probePath)
        if (!info.valid || !info.hasAudio) {
          safeUnlink(probePath)
          return reply("❌ File audio tidak valid atau tidak memiliki stream suara.")
        }

        setPendingPairing(key, { type: "audio", filePath: probePath })
        return reply(
          "🎵 Audio diterima, tetapi belum ada foto yang menunggu. Kirim foto terlebih dahulu dengan caption .sa.\n\n" +
          `⏰ Batas waktu: 5 menit | Batalkan: *${prefix}sacancel*`
        )
      } catch (e) {
        return reply(`❌ Gagal mengunduh audio: ${e.message}`)
      }
    }

    // 5. Tidak ada media (langsung maupun quoted)
    if (existing) {
      const need = existing.type === "photo" ? "audio" : "foto"
      const have = existing.type === "photo" ? "foto" : "audio"
      return reply(
        `⏳ Kamu sudah mengirim *${have}*.\n` +
        `Sekarang kirim atau reply *${need}* dengan *${prefix}sa* untuk membuat Sound Sticker.\n\n` +
        `❌ Batalkan: *${prefix}sacancel*`
      )
    }

    return reply(
      `🎵 *Sound Sticker (${prefix}sa)*\n\n` +
      `Buat satu pesan stiker WhatsApp bersuara (ketuk stiker untuk memutar suara):\n` +
      `• Kirim atau reply *video* (wajib bersuara) dengan *${prefix}sa*\n` +
      `• Kirim atau reply *foto* dengan *${prefix}sa*, lalu kirim/reply *audio*\n` +
      `• Maks ${MAX_VIDEO_DURATION} detik, lebih panjang dipotong otomatis\n\n` +
      `❌ Batalkan pairing: *${prefix}sacancel*`
    )
  },
}
