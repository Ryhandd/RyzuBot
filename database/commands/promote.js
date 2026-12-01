module.exports = {
    name: "promote",
    execute: async ({ ryzu, from, msg, reply, isGroup, isAdmin, mentionUser = [], rawMentionUser = [], quotedUser, rawQuotedUser }) => {

        if (!isGroup) return reply("❌ Khusus grup.");
        if (!isAdmin) return reply("❌ Admin only.");

        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        // target = JID asli dari WA (bisa LID) untuk aksi; shown = nomor HP untuk teks
        const target = rawMentionUser[0] || rawQuotedUser || ctx?.mentionedJid?.[0] || ctx?.participant;
        const shown = mentionUser[0] || quotedUser || target;

        if (!target)
            return reply("❌ Tag atau reply member yang mau di-promote.");

        await ryzu.groupParticipantsUpdate(from, [target], "promote");

        await ryzu.sendMessage(from, {
            text: `✅ Berhasil promote @${shown.split("@")[0]}`,
            mentions: [shown]
        }, { quoted: msg });
    }
};
