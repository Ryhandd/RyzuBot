module.exports = {
    name: "kick",
    execute: async ({
        ryzu, from, reply, msg,
        isGroup, isAdmin, mentionUser = [], rawMentionUser = [], quotedUser, rawQuotedUser
    }) => {

        if (!isGroup) return reply("❌ Khusus grup.");
        if (!isAdmin) return reply("❌ Admin only.");

        const ctx = msg.message?.extendedTextMessage?.contextInfo;

        // target = JID asli dari WA (bisa LID) untuk aksi; shown = nomor HP untuk teks
        let target = rawMentionUser[0] || rawQuotedUser || ctx?.mentionedJid?.[0] || ctx?.participant;
        const shown = mentionUser[0] || quotedUser || target;

        if (!target)
            return reply("❌ Tag atau reply member yang mau di-kick.");

        try {
            await ryzu.groupParticipantsUpdate(from, [target], "remove");
            reply(`✅ Berhasil kick @${shown.split('@')[0]}`, {
                mentions: [shown]
            });
        } catch (e) {
            console.error(e);
            reply("❌ Gagal kick.");
        }
    }
};
