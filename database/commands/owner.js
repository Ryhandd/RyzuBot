// Kartu kontak owner. Di WhatsApp kartu ini punya tombol "Kirim pesan".
const OWNER_NAME = process.env.OWNER_NAME || "Rayhand"
const OWNER_NUMBER = (process.env.OWNER_CONTACT || "628971614687").replace(/[^0-9]/g, "")

module.exports = {
  name: "owner",
  alias: ["own", "kontak"],
  execute: async ({ ryzu, msg, from }) => {
    const intl = `+${OWNER_NUMBER.replace(/^(\d{2})(\d{3})(\d{4})(\d+)$/, "$1 $2-$3-$4")}`
    const vcard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${OWNER_NAME}`,
      `N:;${OWNER_NAME};;;`,
      "ORG:Owner RyzuBot",
      `TEL;type=CELL;type=VOICE;waid=${OWNER_NUMBER}:${intl}`,
      "END:VCARD"
    ].join("\n")

    await ryzu.sendMessage(from || msg.key.remoteJid, {
      contacts: { displayName: OWNER_NAME, contacts: [{ displayName: OWNER_NAME, vcard }] }
    }, { quoted: msg })
  }
}
