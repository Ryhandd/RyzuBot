module.exports = {
  name: "siapa",
  alias: [], // ".who" dipakai w.js (lacak pengirim pesan)

  execute: async ({ ryzu, from, msg, reply }) => {
    const isGroup = msg.key.remoteJid.endsWith("@g.us")

    if (!isGroup) return reply("Fitur khusus grup.")

    const metadata = await ryzu.groupMetadata(from)
    const participants = metadata.participants

    const random = participants[Math.floor(Math.random() * participants.length)]
    // Di grup mode LID, random.id berupa LID: pakai nomor HP-nya kalau ada
    const tag = require("../../lib/jid").participantJid(random) || random.id

    return ryzu.sendMessage(from, {
      text: `👤 Jawabannya adalah: @${tag.split("@")[0]}`,
      mentions: [tag]
    }, { quoted: msg })
  }
}