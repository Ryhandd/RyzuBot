"use strict"
/**
 * Baileys membaca { url: "/path" } sebagai file lokal. Banyak command mengisi
 * url dari jawaban API pihak ketiga, jadi hanya http(s) yang boleh lewat supaya
 * file server seperti .env tidak pernah bisa terkirim ke chat.
 */
const MEDIA_KEYS = ["image", "video", "audio", "document", "sticker"]

function assertRemoteMedia(content) {
  for (const key of MEDIA_KEYS) {
    const url = content?.[key]?.url
    if (url === undefined) continue
    if (!/^https?:\/\//i.test(String(url))) throw new Error("Sumber media tidak valid")
  }
}

/** Pasang pemeriksaan di sock.sendMessage (sekali per socket). */
function guardSocket(sock) {
  if (sock._mediaGuarded) return
  const send = sock.sendMessage
  sock.sendMessage = async (jid, content, ...rest) => {
    assertRemoteMedia(content)
    return send.call(sock, jid, content, ...rest)
  }
  sock._mediaGuarded = true
}

module.exports = { assertRemoteMedia, guardSocket }
