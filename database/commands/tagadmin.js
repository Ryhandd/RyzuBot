module.exports = {
    name: "tagadmin",
    alias: ["admins", "adminlist"],
    execute: async ({ ryzu, from, reply, participants, groupMetadata, msg, isGroup, sender: senderPn }) => {
        if (!isGroup) return reply("❌ Khusus grup.");
        try {
            const metadata = groupMetadata || await ryzu.groupMetadata(from);

            const groupAdmins = participants
                .filter(v => v.admin)
                .map(v => v.id);

            // participants[].id sudah berupa nomor HP (lihat ryzu.js); owner dari
            // metadata bisa LID, jadi utamakan versi nomor HP-nya.
            const ownerJid =
                metadata.ownerPn || metadata.ownerJid ||
                participants.find(v => v.admin === 'superadmin')?.id ||
                metadata.owner ||
                null;

            const senderJid = senderPn || msg.key.participant || msg.key.remoteJid;

            const normalize = jid =>
                jid ? jid.split(':')[0] : null;

            const sender = normalize(senderJid);
            const owner = normalize(ownerJid);

            let teks = `⋙ *TAG ADMIN - RYZU BOT* ⋘\n\n`;
            teks += `🏘️ *Grup:* ${metadata.subject}\n`;
            teks += `👤 *Oleh:* @${sender.split('@')[0]}\n\n`;

            if (owner) {
                teks += `👑 *Group Owner:* @${owner.split('@')[0]}\n`;
            }

            teks += `👤 *Daftar Admin:*\n`;
            groupAdmins.forEach((admin, i) => {
                teks += ` ${i + 1}. ◦ @${admin.split('@')[0]}\n`;
            });

            teks += `\n___________________________________________`;

            const mentions = [
                sender,
                ...(owner ? [owner] : []),
                ...groupAdmins
            ];
            await ryzu.sendMessage(
                from,
                {
                    text: teks,
                    mentions
                },
                { quoted: msg }
            );

        } catch (err) {
            console.error(err);
            reply("❌ Error.");
        }
    }
};
