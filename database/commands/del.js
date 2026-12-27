module.exports = {
    name: 'del',
    alias: ['delete', 'd'],
    execute: async ({ ryzu, from, isGroup, isAdmin, quoted, quotedMsgCtx, reply }) => {

        if (!isGroup) return reply("❌ Khusus grup");
        if (!isAdmin) return reply("❌ Admin only");
        if (!quoted) return reply("Reply pesan yang mau dihapus.");

        try {
            const { userPart } = require("../../lib/jid");
            const author = quotedMsgCtx.participant;
            const isBot = [ryzu.user?.id, ryzu.user?.lid].some((id) => id && userPart(id) === userPart(author));
            await ryzu.sendMessage(from, {
                delete: {
                    remoteJid: from,
                    fromMe: isBot,
                    id: quotedMsgCtx.stanzaId,
                    participant: author
                }
            });
        } catch (e) {
            reply("❌ Gagal hapus pesan.");
        }
    }
};
