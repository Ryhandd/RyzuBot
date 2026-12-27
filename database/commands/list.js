module.exports = {
    name: "list",
    alias: ["members"],
    desc: "Cek status registrasi member grup",
    async execute(ctx) {
        const { participants, reply, isGroup } = ctx;
        if (!isGroup) return reply("❌ Khusus grup.");
        
        let teks = `📋 *LIST MEMBER GRUP*\n\n`;
        let i = 1;
        for (let p of participants) {
            let jid = p.id;
            // Jangan membuat akun RPG untuk member yang belum pernah memakai bot
            let u = global.rpg[jid] || {};
            let status = u.registered ? "✅" : "❌";
            let nama = u.name ? u.name : `@${jid.split('@')[0]}`;
            
            teks += `${i++}. ${nama} ${status}\n`;
        }
        
        teks += `\n*Keterangan:* ✅ Terdaftar | ❌ Belum`;
        reply(teks);
    }
};