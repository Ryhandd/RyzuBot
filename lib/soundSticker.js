/**
 * lib/soundSticker.js — Native WhatsApp Sound Sticker Sender
 *
 * Mengirim satu pesan Sound Sticker native WhatsApp (WebP visual + OGG/Opus audio)
 * menggunakan wire layout field 134 (`audioStickerMessage`) yang dipakai klien
 * WhatsApp terbaru:
 *
 *   Message {
 *     [35: messageContextInfo]
 *     134: FutureProofMessage {
 *       1: Message {
 *         26: StickerMessage {
 *           ...field standar StickerMessage (1..22, termasuk contextInfo=17, isAnimated=13)...
 *           24: varint 0
 *           [25: string emoji]
 *           26: AudioMessage { url, mimetype="audio/ogg; codecs=opus", fileSha256, ... }
 *         }
 *       }
 *     }
 *   }
 *
 * Alasan patch runtime:
 *   Baileys ^6.7.16 (WAProto) belum mendefinisikan Message.field 134 maupun
 *   StickerMessage.field 24/25/26, dan protobufjs akan membuang field tak dikenal
 *   saat Message.encode() dipanggil oleh relayMessage().
 *
 * Mekanisme isolasi:
 *   - Tidak ada file di node_modules/ yang diubah (aman setelah npm install).
 *   - Hanya monkey-patch proto.Message.encode sekali saat modul dimuat.
 *   - Pesan normal yang tidak memiliki marker internal `_soundStickerField134`
 *     diteruskan langsung ke OriginalEncode tanpa perubahan apa pun.
 *   - Marker `stickerMessage` tetap dipertahankan di objek JS agar Baileys
 *     relayMessage() menetapkan atribut stanza `mediatype="sticker"`, lalu
 *     field 26 top-level dihapus pada salinan sementara saat encode sehingga
 *     wire payload hanya berisi field 134 (termasuk di dalam deviceSentMessage).
 */

"use strict"

const crypto = require("crypto")
const {
  proto,
  prepareWAMessageMedia,
  generateMessageIDV2,
  jidNormalizedUser,
} = require("@whiskeysockets/baileys")

const $protobuf = require("protobufjs/minimal")

// Batas ukuran audio WhatsApp Sound Sticker (~950 KB aman di bawah ~1 MB)
const MAX_SOUND_STICKER_AUDIO_BYTES = 950 * 1024

// ─── Media upload helpers ────────────────────────────────────────────────────

/**
 * Upload buffer WebP sebagai sticker via pipeline media Baileys.
 * @param {object} sock
 * @param {Buffer} webpBuffer
 * @param {boolean} isAnimated
 * @returns {Promise<object>} StickerMessage fields terisi URL/CDN/keys
 */
async function uploadSticker(sock, webpBuffer, isAnimated = false) {
  const prepared = await prepareWAMessageMedia(
    {
      sticker: webpBuffer,
      isAnimated: Boolean(isAnimated),
      width: 512,
      height: 512,
    },
    {
      upload: sock.waUploadToServer,
      logger: sock.logger,
      options: {},
    }
  )
  return prepared.stickerMessage
}

/**
 * Upload buffer audio OGG/Opus via pipeline media Baileys.
 * Mimetype wajib persis "audio/ogg; codecs=opus" agar klien WhatsApp mau memutar suara.
 * @param {object} sock
 * @param {Buffer} oggBuffer
 * @param {number} durationSeconds
 * @returns {Promise<object>} AudioMessage fields terisi URL/CDN/keys
 */
async function uploadAudio(sock, oggBuffer, durationSeconds) {
  if (oggBuffer.length > MAX_SOUND_STICKER_AUDIO_BYTES) {
    throw new Error(
      `Ukuran audio Sound Sticker (${Math.round(oggBuffer.length / 1024)} KB) melebihi batas (~950 KB)`
    )
  }

  const seconds = Math.max(1, Math.round(Number(durationSeconds) || 1))
  const prepared = await prepareWAMessageMedia(
    {
      audio: oggBuffer,
      mimetype: "audio/ogg; codecs=opus",
      ptt: false,
      seconds,
    },
    {
      upload: sock.waUploadToServer,
      logger: sock.logger,
      options: {},
    }
  )
  return prepared.audioMessage
}

// ─── Wire encoder untuk field 134 ────────────────────────────────────────────

/**
 * Bangun inner bytes untuk field 134 (FutureProofMessage):
 *   FutureProofMessage {
 *     1: Message {
 *       26: StickerMessage { ...standard..., 24: 0, [25: emoji], 26: AudioMessage }
 *     }
 *   }
 *
 * Mengembalikan Buffer isi field 134 (TANPA outer tag 134 + length),
 * siap ditulis dengan `writer.uint32((134 << 3) | 2).bytes(innerBytes)`.
 *
 * @param {object} stickerMsg - StickerMessage (sudah termasuk contextInfo jika ada)
 * @param {object} audioMsg   - AudioMessage hasil upload
 * @param {object} [options]  - { emoji }
 * @returns {Buffer}
 */
function buildField134InnerBytes(stickerMsg, audioMsg, options = {}) {
  const baseStickerBytes = proto.Message.StickerMessage.encode(
    proto.Message.StickerMessage.fromObject(stickerMsg)
  ).finish()

  const audioObj = proto.Message.AudioMessage.fromObject({
    ...audioMsg,
    mimetype: "audio/ogg; codecs=opus",
  })
  // WhatsApp Sound Sticker mengosongkan ptt (bukan voice note terpisah)
  delete audioObj.ptt
  const audioBytes = proto.Message.AudioMessage.encode(audioObj).finish()

  // Append field 24 (varint 0), opsional field 25 (emoji), dan field 26 (AudioMessage)
  // ke dalam StickerMessage.
  const extraWriter = $protobuf.Writer.create()
  extraWriter.uint32((24 << 3) | 0).uint32(0)
  if (options.emoji) {
    extraWriter.uint32((25 << 3) | 2).string(String(options.emoji))
  }
  extraWriter.uint32((26 << 3) | 2).bytes(audioBytes)

  const fullStickerBytes = Buffer.concat([
    Buffer.from(baseStickerBytes),
    Buffer.from(extraWriter.finish()),
  ])

  // Inner Message { 26: StickerMessage }
  const innerMsgWriter = $protobuf.Writer.create()
  innerMsgWriter.uint32((26 << 3) | 2).bytes(fullStickerBytes)
  const innerMsgBytes = innerMsgWriter.finish()

  // FutureProofMessage { 1: innerMessage }
  const fpWriter = $protobuf.Writer.create()
  fpWriter.uint32((1 << 3) | 2).bytes(innerMsgBytes)
  return Buffer.from(fpWriter.finish())
}

// ─── Runtime patch proto.Message.encode (sekali saja) ────────────────────────

let _patched = false

function applyEncodePatch() {
  if (_patched) return
  _patched = true

  const OriginalEncode = proto.Message.encode

  proto.Message.encode = function patchedMessageEncode(message, writer) {
    if (message && Buffer.isBuffer(message._soundStickerField134)) {
      const extra134 = message._soundStickerField134

      // Salin own properties tanpa stickerMessage dan marker internal agar:
      // 1) top-level field 26 (stickerMessage biasa) tidak ikut terkirim,
      // 2) field lain seperti messageContextInfo (35) tetap ter-encode normal,
      // 3) objek asli `message` tidak termutasi sehingga getMediaType(message) tetap 'sticker',
      // 4) bekerja identik baik pada encode(msg) maupun nested deviceSentMessage(msg, writer).
      const clean = proto.Message.create()
      for (const key of Object.keys(message)) {
        if (key === "stickerMessage" || key === "_soundStickerField134") continue
        clean[key] = message[key]
      }

      const w = OriginalEncode.call(this, clean, writer)
      w.uint32((134 << 3) | 2).bytes(extra134)
      return w
    }

    return OriginalEncode.call(this, message, writer)
  }

  for (const key of Object.keys(OriginalEncode)) {
    proto.Message.encode[key] = OriginalEncode[key]
  }
  proto.Message.encode._original = OriginalEncode
}

applyEncodePatch()

// ─── Main sender ─────────────────────────────────────────────────────────────

/**
 * Bangun proto.Message siap relay untuk satu Sound Sticker native WhatsApp.
 */
function buildSoundStickerMessage(stickerMsg, audioMsg, options = {}) {
  const { isAnimated = false, quoted, sockUserId, emoji } = options

  const stickerObj = {
    ...stickerMsg,
    mimetype: "image/webp",
    width: 512,
    height: 512,
    isAnimated: Boolean(isAnimated),
    stickerSentTs: Date.now(),
  }

  if (quoted && quoted.key?.id && quoted.message) {
    const meJid = sockUserId ? jidNormalizedUser(sockUserId) : undefined
    const rawParticipant = quoted.key.fromMe
      ? meJid
      : quoted.participant || quoted.key.participant || quoted.key.remoteJid
    const ctx = {
      stanzaId: quoted.key.id,
      participant: rawParticipant ? jidNormalizedUser(rawParticipant) : undefined,
      quotedMessage: quoted.message,
    }
    if (options.jid && quoted.key.remoteJid && options.jid !== quoted.key.remoteJid) {
      ctx.remoteJid = quoted.key.remoteJid
    }
    stickerObj.contextInfo = proto.ContextInfo.fromObject(ctx)
  }

  const field134Inner = buildField134InnerBytes(stickerObj, audioMsg, { emoji })

  const message = proto.Message.fromObject({
    stickerMessage: stickerObj,
  })
  // Marker non-proto untuk hook encode
  message._soundStickerField134 = field134Inner
  return message
}

/**
 * Kirim satu pesan native WhatsApp Sound Sticker.
 *
 * @param {object} sock       Baileys socket
 * @param {string} jid        Chat JID tujuan
 * @param {Buffer} webpBuffer Buffer stiker WebP (512x512, static atau animated)
 * @param {Buffer} oggBuffer  Buffer audio OGG/Opus
 * @param {object} [options]  { isAnimated, durationSeconds, quoted, emoji }
 * @returns {Promise<object>} Info pesan terkirim (kompatibel untuk { quoted })
 */
async function sendSoundSticker(sock, jid, webpBuffer, oggBuffer, options = {}) {
  const { isAnimated = false, durationSeconds = 1, quoted, emoji } = options

  const [stickerMsg, audioMsg] = await Promise.all([
    uploadSticker(sock, webpBuffer, isAnimated),
    uploadAudio(sock, oggBuffer, durationSeconds),
  ])

  const message = buildSoundStickerMessage(stickerMsg, audioMsg, {
    isAnimated,
    quoted,
    jid,
    sockUserId: sock.user?.id,
    emoji,
  })

  const msgId = typeof generateMessageIDV2 === "function"
    ? generateMessageIDV2(sock.user?.id)
    : crypto.randomBytes(8).toString("hex").toUpperCase()

  await sock.relayMessage(jid, message, { messageId: msgId })

  return {
    key: {
      remoteJid: jid,
      fromMe: true,
      id: msgId,
    },
    message,
    messageTimestamp: Math.floor(Date.now() / 1000),
  }
}

module.exports = {
  MAX_SOUND_STICKER_AUDIO_BYTES,
  uploadSticker,
  uploadAudio,
  buildField134InnerBytes,
  buildSoundStickerMessage,
  sendSoundSticker,
}
