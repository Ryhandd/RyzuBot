const { db } = require("../../lib/db.js")

module.exports = {
  name: "who",
  alias: ["w"],
  execute: async ({ ryzu, from, msg, reply, funcs }) => {
    const id = msg.message?.extendedTextMessage?.contextInfo?.stanzaId
    if (!id) return reply("Reply pesan dulu.")

    // chat_id ikut dicek supaya pesan dari chat lain tidak bisa dibuka
    const data = db.prepare("SELECT * FROM messages WHERE id = ? AND chat_id = ?").get(id, from)
    if (!data) return reply("❌ Pesan tidak ditemukan.")

    if (data.media_type && data.media_ref) {
      try {
        const ref = JSON.parse(data.media_ref)
        const media = await funcs.downloadMedia({ ...ref, mediaKey: Buffer.from(ref.mediaKey, "base64") }, data.media_type)
        const payload = { [data.media_type]: media }
        if (data.text) payload.caption = data.text
        return ryzu.sendMessage(from, payload, { quoted: msg })
      } catch (e) {
        console.error("[W] Gagal mengambil media:", e.message)
        if (!data.text) return reply("❌ Media pesan itu tidak bisa diambil lagi.")
      }
    }

    return ryzu.sendMessage(from, { text: data.text || "[Pesan kosong]" }, { quoted: msg })
  }
}
