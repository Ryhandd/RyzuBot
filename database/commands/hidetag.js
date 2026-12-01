module.exports = {
    name: "hidetag",
    alias: ["h", "ht"],
    execute: async ({ ryzu, from, isGroup, isAdmin, isCreator, participants, q, msg, quoted, reply }) => {
        if (!isGroup) return reply("❌ Fitur khusus grup.");
        if (!isAdmin && !isCreator) return reply("❌ Khusus admin grup.");

        const jids = participants.map(v => v.id);

        // Baileys tidak punya ryzu.copyNForward (dulu dipanggil di sini → crash
        // saat .hidetag dipakai sambil reply pesan). Ambil teks/medianya saja.
        const quotedText =
            quoted?.conversation ||
            quoted?.extendedTextMessage?.text ||
            quoted?.imageMessage?.caption ||
            quoted?.videoMessage?.caption ||
            "";

        const text = q || quotedText;
        if (!text) return reply("Contoh: .hidetag halo semua (atau reply pesan teks)");

        await ryzu.sendMessage(from, { text, mentions: jids }, { quoted: msg });
    }
};
