"use strict"
/**
 * Kirim pesan interaktif WhatsApp (native flow): tombol & daftar pilihan
 * (bottom sheet dengan radio button + tombol Kirim).
 *
 * Baileys tidak menyediakan helper resmi untuk ini, jadi pesan dibangun
 * manual lalu dikirim dengan relayMessage + node <biz> supaya WhatsApp mau
 * merender tombolnya.
 *
 * CATATAN: WhatsApp tidak resmi mendukung pesan ini dari akun biasa
 * (non-Business API). Saat ini tampil di sebagian besar Android/iOS/WA Web,
 * tapi bisa berubah sewaktu-waktu. Karena itu menu tetap mendukung
 * balas angka & ketik manual (.menu games) sebagai cadangan.
 *
 * Jawaban user datang sebagai interactiveResponseMessage →
 * nativeFlowResponseMessage.paramsJson = {"id": "..."}; ryzu.js sudah
 * mengubah id itu menjadi teks command.
 */

const BIZ_NODE = {
  tag: "biz",
  attrs: {},
  content: [{
    tag: "interactive",
    attrs: { type: "native_flow", v: "1" },
    content: [{ tag: "native_flow", attrs: { v: "9", name: "mixed" } }]
  }]
}

const btn = {
  /** Tombol biasa: saat diklik, bot menerima `id` seperti user mengetiknya. */
  reply: (text, id) => ({ name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: text, id }) }),
  /** Tombol buka link. */
  url: (text, url) => ({ name: "cta_url", buttonParamsJson: JSON.stringify({ display_text: text, url, merchant_url: url }) }),
  /**
   * Tombol yang membuka daftar pilihan (bottom sheet).
   * sections = [{ title, rows: [{ title, description?, id }] }]
   */
  list: (text, sections) => ({
    name: "single_select",
    buttonParamsJson: JSON.stringify({
      title: text,
      sections: sections.map((s) => ({
        title: s.title,
        highlight_label: s.highlight || undefined,
        rows: s.rows.map((r) => ({ header: r.header || "", title: r.title, description: r.description || "", id: r.id }))
      }))
    })
  })
}

/**
 * header (opsional):
 *   { title }                          → judul teks
 *   { title, thumbnail: Buffer, name } → kartu lokasi dengan foto kecil
 *                                        (tampil langsung, tanpa download)
 * Mengembalikan { key: { id } } seperti sendMessage.
 */
async function sendInteractive(ryzu, jid, { body, footer = "", header = null, buttons, mentions = [] }, { quoted } = {}) {
  const { generateWAMessageFromContent, proto } = require("@whiskeysockets/baileys")

  let hdr = { title: header?.title || "", subtitle: "", hasMediaAttachment: false }
  if (header?.thumbnail) {
    hdr = {
      title: header.title || "",
      subtitle: "",
      hasMediaAttachment: true,
      locationMessage: {
        degreesLatitude: 0,
        degreesLongitude: 0,
        name: header.name || header.title || "",
        jpegThumbnail: header.thumbnail
      }
    }
  }

  const interactiveMessage = proto.Message.InteractiveMessage.create({
    body: proto.Message.InteractiveMessage.Body.create({ text: body }),
    footer: proto.Message.InteractiveMessage.Footer.create({ text: footer }),
    header: proto.Message.InteractiveMessage.Header.create(hdr),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons, messageParamsJson: "" }),
    contextInfo: mentions.length ? { mentionedJid: mentions } : undefined
  })

  const userJid = ryzu.user?.id || ryzu.authState?.creds?.me?.id
  const wamsg = generateWAMessageFromContent(jid, {
    viewOnceMessage: {
      message: {
        messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
        interactiveMessage
      }
    }
  }, { quoted, userJid })

  await ryzu.relayMessage(jid, wamsg.message, { messageId: wamsg.key.id, additionalNodes: [BIZ_NODE] })
  return wamsg
}

module.exports = { sendInteractive, btn }
