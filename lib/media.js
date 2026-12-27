"use strict"
/** Buka pembungkus pesan WhatsApp dan kenali jenis medianya. Dipakai .sa dan .tomp3. */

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
  } else if (m.videoMessage || m.ptvMessage) {
    // ptvMessage = pesan video bulat
    visual = { media: m.videoMessage || m.ptvMessage, kind: "video", dlType: "video" }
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

module.exports = { unwrapMessage, detectMedia }
