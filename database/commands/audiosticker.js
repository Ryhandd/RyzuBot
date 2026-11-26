/**
 * .sa — Audio Sticker Command
 *
 * Menggabungkan gambar/video dengan audio menjadi sepasang sticker + audio.
 * Mendukung dua urutan: gambar dulu lalu audio, atau audio dulu lalu gambar.
 *
 * .sacancel — Membatalkan pending pairing
 */

const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const { execSync } = require("child_process")
const { downloadContentFromMessage } = require("@whiskeysockets/baileys")

// ── CONSTANTS ──
const PAIRING_TIMEOUT_MS = 5 * 60 * 1000     // 5 menit
const MAX_FILE_SIZE = 8 * 1024 * 1024         // 8 MB per media
const MAX_AUDIO_DURATION_S = 120              // 2 menit
const MAX_VIDEO_DURATION_S = 15               // 15 detik (sticker video pendek)
const MAX_CONCURRENT_FFMPEG = 3               // batas FFmpeg paralel

const TMP_DIR = path.join(process.cwd(), "tmp")

// ── PENDING PAIRING STATE ──
// Key: `${senderJid}::${chatJid}` → { type, buffer, filePath, timer, locked }
const pendingPairings = new Map()

// ── CONCURRENT FFMPEG LIMITER ──
let activeFfmpeg = 0
const ffmpegQueue = []

function acquireFfmpeg() {
  return new Promise((resolve) => {
    if (activeFfmpeg < MAX_CONCURRENT_FFMPEG) {
      activeFfmpeg++
      resolve()
    } else {
      ffmpegQueue.push(resolve)
    }
  })
}

function releaseFfmpeg() {
  activeFfmpeg--
  if (ffmpegQueue.length > 0) {
    activeFfmpeg++
    ffmpegQueue.shift()()
  }
}

// ── HELPERS ──

function ensureTmp() {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true })
}

function tmpPath(name) {
  return path.join(TMP_DIR, name)
}

function safeUnlink(filePath) {
  try { if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch (_) {}
}

function pairingKey(sender, chat) {
  return `${sender}::${chat}`
}

function clearPairing(key) {
  const p = pendingPairings.get(key)
  if (!p) return
  if (p.timer) clearTimeout(p.timer)
  safeUnlink(p.filePath)
  pendingPairings.delete(key)
}

async function downloadMedia(media, type) {
  const stream = await downloadContentFromMessage(media, type)
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > MAX_FILE_SIZE) throw new Error("File terlalu besar (maks 8 MB)")
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

/**
 * Probe durasi file media menggunakan ffprobe
 */
function probeDuration(filePath) {
  try {
    const out = execSync(
      `ffprobe -v error -show_entries format=duration -of csv=p=0 "${filePath}"`,
      { encoding: "utf-8", timeout: 10000 }
    ).trim()
    return parseFloat(out) || 0
  } catch (_) {
    return 0
  }
}

/**
 * Cek apakah video memiliki audio stream
 */
function videoHasAudio(filePath) {
  try {
    const out = execSync(
      `ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${filePath}"`,
      { encoding: "utf-8", timeout: 10000 }
    ).trim()
    return out.includes("audio")
  } catch (_) {
    return false
  }
}

/**
 * Ekstrak audio dari video → opus ogg
 */
function extractAudioFromVideo(videoPath, outputPath) {
  execSync(
    `ffmpeg -y -i "${videoPath}" -vn -acodec libopus -b:a 64k "${outputPath}"`,
    { stdio: "pipe", timeout: 30000 }
  )
}

/**
 * Konversi audio ke format Opus OGG (kompatibel WhatsApp audio message)
 */
function convertAudioToOpus(inputPath, outputPath) {
  execSync(
    `ffmpeg -y -i "${inputPath}" -acodec libopus -b:a 64k -vn "${outputPath}"`,
    { stdio: "pipe", timeout: 30000 }
  )
}

/**
 * Buat sticker WebP dari buffer gambar/video
 * Re-use createSticker dari lib/sticker.js
 */
async function makeSticker(buffer, isVideo = false) {
  const { createSticker } = require("../../lib/sticker")
  return await createSticker(buffer, { isVideo })
}

// ── DETECT MEDIA TYPE ──

function detectVisualMedia(msg) {
  const m = msg.message
  if (!m) return null

  // Langsung di pesan
  if (m.imageMessage) return { media: m.imageMessage, type: "image" }
  if (m.videoMessage) return { media: m.videoMessage, type: "video" }

  return null
}

function detectAudioMedia(msg) {
  const m = msg.message
  if (!m) return null

  if (m.audioMessage) return { media: m.audioMessage, type: "audio" }
  // Cek juga document dengan mimetype audio
  if (m.documentMessage) {
    const mime = (m.documentMessage.mimetype || "").toLowerCase()
    if (mime.startsWith("audio/") || mime.includes("mp3") || mime.includes("ogg") || mime.includes("m4a") || mime.includes("aac") || mime.includes("opus")) {
      return { media: m.documentMessage, type: "document" }
    }
  }
  // Cek documentWithCaptionMessage
  if (m.documentWithCaptionMessage?.message?.documentMessage) {
    const docMsg = m.documentWithCaptionMessage.message.documentMessage
    const mime = (docMsg.mimetype || "").toLowerCase()
    if (mime.startsWith("audio/") || mime.includes("mp3") || mime.includes("ogg") || mime.includes("m4a") || mime.includes("aac") || mime.includes("opus")) {
      return { media: docMsg, type: "document" }
    }
  }

  return null
}

// ── MAIN COMMAND ──

module.exports = {
  name: "sa",
  alias: ["sacancel"],
  category: "tools",

  async execute(ctx) {
    const { ryzu, msg, from, sender, command, reply, prefix } = ctx

    // ── .sacancel ──
    if (command === "sacancel") {
      const key = pairingKey(sender, from)
      if (pendingPairings.has(key)) {
        clearPairing(key)
        return reply("✅ Pairing audio sticker dibatalkan.")
      }
      return reply("❌ Tidak ada pending pairing yang aktif.")
    }

    // ── .sa ──
    const key = pairingKey(sender, from)
    const existing = pendingPairings.get(key)

    // Cek apakah sudah ada pairing yang sedang diproses (locked)
    if (existing?.locked) {
      return reply("⏳ Pairing sebelumnya masih diproses. Tunggu sebentar...")
    }

    const visual = detectVisualMedia(msg)
    const audio = detectAudioMedia(msg)

    // Tidak ada media sama sekali
    if (!visual && !audio) {
      if (existing) {
        const need = existing.type === "visual" ? "audio" : "gambar/video"
        return reply(`⏳ Kamu sudah mengirim ${existing.type === "visual" ? "gambar/video" : "audio"}.\nSekarang kirim ${need} dengan caption *${prefix}sa* untuk memasangkannya.\n\nUntuk membatalkan: *${prefix}sacancel*`)
      }
      return reply(
        `🎵 *Audio Sticker*\n\n` +
        `Kirim gambar/video/audio dengan caption *${prefix}sa*\n` +
        `untuk membuat pasangan sticker + audio.\n\n` +
        `📌 Urutan bebas: gambar dulu atau audio dulu.\n` +
        `⏰ Batas waktu pairing: 5 menit.\n` +
        `❌ Batalkan: *${prefix}sacancel*`
      )
    }

    ensureTmp()
    const id = crypto.randomBytes(6).toString("hex")

    // ── CASE 1: User mengirim VISUAL (gambar/video) ──
    if (visual) {
      // Cek apakah ada pending audio → pair!
      if (existing && existing.type === "audio") {
        return await processPairing(ctx, key, existing, visual, "visual")
      }

      // Belum ada pending → simpan visual sebagai pending
      try {
        // Kalau sudah ada pending visual, hapus dulu
        if (existing && existing.type === "visual") clearPairing(key)

        const buffer = await downloadMedia(visual.media, visual.type)

        // Validasi video
        if (visual.type === "video") {
          const tmpFile = tmpPath(`sa_vprobe_${id}.mp4`)
          fs.writeFileSync(tmpFile, buffer)
          const dur = probeDuration(tmpFile)
          if (dur > MAX_VIDEO_DURATION_S) {
            safeUnlink(tmpFile)
            return reply(`❌ Video terlalu panjang (${Math.round(dur)}s). Maksimal ${MAX_VIDEO_DURATION_S} detik.`)
          }

          // Cek apakah video punya audio
          const hasAudio = videoHasAudio(tmpFile)
          safeUnlink(tmpFile)

          // Simpan info
          const filePath = tmpPath(`sa_visual_${id}`)
          fs.writeFileSync(filePath, buffer)

          const timer = setTimeout(() => {
            clearPairing(key)
          }, PAIRING_TIMEOUT_MS)
          timer.unref?.()

          pendingPairings.set(key, {
            type: "visual",
            mediaType: "video",
            hasAudio,
            buffer,
            filePath,
            timer,
            locked: false,
            createdAt: Date.now()
          })

          let extraMsg = ""
          if (hasAudio) {
            extraMsg = "\n\n💡 Video ini memiliki audio. Jika ingin menggunakan audio bawaan video, kirim *pesan teks* `.sa audio` sebagai gantinya."
          }

          return reply(`🎬 Video diterima! Sekarang kirim file audio dengan perintah *${prefix}sa* untuk memasangkannya.${extraMsg}\n\n⏰ Batas waktu: 5 menit\n❌ Batalkan: *${prefix}sacancel*`)

        } else {
          // Gambar biasa
          const filePath = tmpPath(`sa_visual_${id}`)
          fs.writeFileSync(filePath, buffer)

          const timer = setTimeout(() => {
            clearPairing(key)
          }, PAIRING_TIMEOUT_MS)
          timer.unref?.()

          pendingPairings.set(key, {
            type: "visual",
            mediaType: "image",
            hasAudio: false,
            buffer,
            filePath,
            timer,
            locked: false,
            createdAt: Date.now()
          })

          return reply(`🖼️ Gambar diterima! Sekarang kirim file audio dengan perintah *${prefix}sa* untuk memasangkannya.\n\n⏰ Batas waktu: 5 menit\n❌ Batalkan: *${prefix}sacancel*`)
        }

      } catch (e) {
        console.error("[SA] Error menyimpan visual:", e.message)
        return reply(`❌ Gagal mengunduh media: ${e.message}`)
      }
    }

    // ── CASE 2: User mengirim AUDIO ──
    if (audio) {
      // Cek apakah ada pending visual → pair!
      if (existing && existing.type === "visual") {
        return await processPairing(ctx, key, existing, audio, "audio")
      }

      // Belum ada pending → simpan audio sebagai pending
      try {
        // Kalau sudah ada pending audio, hapus dulu
        if (existing && existing.type === "audio") clearPairing(key)

        const dlType = audio.type === "document" ? "document" : "audio"
        const buffer = await downloadMedia(audio.media, dlType)

        // Validasi durasi
        const tmpFile = tmpPath(`sa_aprobe_${id}`)
        fs.writeFileSync(tmpFile, buffer)
        const dur = probeDuration(tmpFile)
        safeUnlink(tmpFile)
        if (dur > MAX_AUDIO_DURATION_S) {
          return reply(`❌ Audio terlalu panjang (${Math.round(dur)}s). Maksimal ${MAX_AUDIO_DURATION_S} detik.`)
        }

        const filePath = tmpPath(`sa_audio_${id}`)
        fs.writeFileSync(filePath, buffer)

        const timer = setTimeout(() => {
          clearPairing(key)
        }, PAIRING_TIMEOUT_MS)
        timer.unref?.()

        pendingPairings.set(key, {
          type: "audio",
          buffer,
          filePath,
          timer,
          locked: false,
          createdAt: Date.now()
        })

        return reply(`🎵 Audio diterima! Sekarang kirim gambar atau video dengan perintah *${prefix}sa* untuk memasangkannya.\n\n⏰ Batas waktu: 5 menit\n❌ Batalkan: *${prefix}sacancel*`)

      } catch (e) {
        console.error("[SA] Error menyimpan audio:", e.message)
        return reply(`❌ Gagal mengunduh audio: ${e.message}`)
      }
    }
  }
}

// ── PAIRING PROCESSOR ──

async function processPairing(ctx, key, pending, newMedia, newType) {
  const { ryzu, msg, from, sender, reply, prefix } = ctx
  const id = crypto.randomBytes(6).toString("hex")

  // Lock pairing supaya tidak diproses dua kali
  pending.locked = true

  let visualBuffer, audioBuffer
  let tmpFiles = []

  try {
    // Unduh media baru
    if (newType === "visual") {
      // Pending = audio, baru = visual
      audioBuffer = pending.buffer || fs.readFileSync(pending.filePath)

      const dlType = newMedia.type
      visualBuffer = await downloadMedia(newMedia.media, dlType)

      // Validasi video
      if (newMedia.type === "video") {
        const tmpFile = tmpPath(`sa_vpair_${id}.mp4`)
        fs.writeFileSync(tmpFile, visualBuffer)
        tmpFiles.push(tmpFile)
        const dur = probeDuration(tmpFile)
        if (dur > MAX_VIDEO_DURATION_S) {
          clearPairing(key)
          return reply(`❌ Video terlalu panjang (${Math.round(dur)}s). Maksimal ${MAX_VIDEO_DURATION_S} detik.`)
        }
      }
    } else {
      // Pending = visual, baru = audio
      visualBuffer = pending.buffer || fs.readFileSync(pending.filePath)

      // Cek apakah user mengirim teks "audio" untuk menggunakan audio bawaan video
      // (Ini sudah ditangani di atas, di sini hanya pairing normal)

      const dlType = newMedia.type === "document" ? "document" : "audio"
      audioBuffer = await downloadMedia(newMedia.media, dlType)

      // Validasi durasi audio
      const tmpAudioProbe = tmpPath(`sa_apair_probe_${id}`)
      fs.writeFileSync(tmpAudioProbe, audioBuffer)
      tmpFiles.push(tmpAudioProbe)
      const dur = probeDuration(tmpAudioProbe)
      if (dur > MAX_AUDIO_DURATION_S) {
        clearPairing(key)
        return reply(`❌ Audio terlalu panjang (${Math.round(dur)}s). Maksimal ${MAX_AUDIO_DURATION_S} detik.`)
      }
    }

    reply("⏳ Memproses audio sticker...")

    await acquireFfmpeg()

    try {
      // === 1. Buat sticker dari visual ===
      const isVideo = (newType === "visual" && newMedia.type === "video") ||
                      (newType === "audio" && pending.mediaType === "video")
      const sticker = await makeSticker(visualBuffer, isVideo)

      // === 2. Konversi audio ke format OGG Opus (kompatibel WA audio) ===
      const rawAudioPath = tmpPath(`sa_raw_audio_${id}`)
      const opusAudioPath = tmpPath(`sa_opus_${id}.ogg`)
      fs.writeFileSync(rawAudioPath, audioBuffer)
      tmpFiles.push(rawAudioPath, opusAudioPath)

      convertAudioToOpus(rawAudioPath, opusAudioPath)

      const opusBuffer = fs.readFileSync(opusAudioPath)

      // === 3. Kirim sticker ===
      const stickerMsg = await ryzu.sendMessage(from, { sticker }, { quoted: msg })

      // === 4. Kirim audio (quote sticker agar terkait) ===
      await ryzu.sendMessage(from, {
        audio: opusBuffer,
        mimetype: "audio/ogg; codecs=opus",
        ptt: false
      }, { quoted: stickerMsg })

      // Sukses!
      await ryzu.sendMessage(from, {
        text: "✅ Audio sticker berhasil dibuat! 🎵🖼️"
      }, { quoted: msg })

    } finally {
      releaseFfmpeg()
    }

    // Bersihkan pairing
    clearPairing(key)

  } catch (e) {
    console.error("[SA] Error processing pairing:", e.message)
    clearPairing(key)
    reply(`❌ Gagal membuat audio sticker: ${e.message}`)
  } finally {
    // Bersihkan semua file sementara
    tmpFiles.forEach(safeUnlink)
  }
}

// ── SPECIAL HANDLER: Video dengan audio bawaan ──
// Ini ditangani ketika user reply `.sa audio` pada pending video
// Tapi karena command system hanya menangkap `.sa` dengan media,
// kita perlu cek khusus di execute()

// Override execute untuk menangani `.sa audio` tanpa media
const originalExecute = module.exports.execute
module.exports.execute = async function(ctx) {
  const { msg, sender, from, reply, command, q, prefix } = ctx

  if (command === "sa" && q && q.toLowerCase().trim() === "audio") {
    // User mengirim ".sa audio" → gunakan audio bawaan video yang sudah pending
    const key = pairingKey(sender, from)
    const pending = pendingPairings.get(key)

    if (!pending || pending.type !== "visual" || pending.mediaType !== "video") {
      return reply("❌ Tidak ada pending video yang memiliki audio bawaan.")
    }

    if (!pending.hasAudio) {
      return reply("❌ Video yang kamu kirim tidak memiliki audio.")
    }

    if (pending.locked) {
      return reply("⏳ Pairing masih diproses. Tunggu sebentar...")
    }

    pending.locked = true
    const id = crypto.randomBytes(6).toString("hex")
    let tmpFiles = []

    try {
      reply("⏳ Mengekstrak audio dari video dan memproses sticker...")

      await acquireFfmpeg()
      try {
        const visualBuffer = pending.buffer || fs.readFileSync(pending.filePath)

        // Ekstrak audio dari video
        const videoPath = tmpPath(`sa_video_extract_${id}.mp4`)
        const extractedAudioPath = tmpPath(`sa_extracted_${id}.ogg`)
        fs.writeFileSync(videoPath, visualBuffer)
        tmpFiles.push(videoPath, extractedAudioPath)

        extractAudioFromVideo(videoPath, extractedAudioPath)
        const audioBuffer = fs.readFileSync(extractedAudioPath)

        // Buat sticker dari video
        const sticker = await makeSticker(visualBuffer, true)

        // Kirim sticker
        const stickerMsg = await ctx.ryzu.sendMessage(from, { sticker }, { quoted: msg })

        // Kirim audio
        await ctx.ryzu.sendMessage(from, {
          audio: audioBuffer,
          mimetype: "audio/ogg; codecs=opus",
          ptt: false
        }, { quoted: stickerMsg })

        await ctx.ryzu.sendMessage(from, {
          text: "✅ Audio sticker berhasil dibuat dari video! 🎵🎬"
        }, { quoted: msg })

      } finally {
        releaseFfmpeg()
      }

      clearPairing(key)

    } catch (e) {
      console.error("[SA] Error extracting video audio:", e.message)
      clearPairing(key)
      reply(`❌ Gagal mengekstrak audio dari video: ${e.message}`)
    } finally {
      tmpFiles.forEach(safeUnlink)
    }
    return
  }

  // Kalau bukan ".sa audio", jalankan handler asli
  return originalExecute(ctx)
}
