module.exports = {
    name: "adduser",
    execute: async ({
        ryzu, from, q, reply,
        isGroup, isAdmin
    }) => {

        if (!isGroup) return reply("❌ Khusus grup.");
        if (!isAdmin) return reply("❌ Admin only.");
        if (!q) return reply("❌ Masukkan nomor.");

        let num = q.replace(/\D/g, "");

        if (num.startsWith("0")) {
            num = "62" + num.slice(1);
        }

        const jid = num + "@s.whatsapp.net";

        try {
            // WhatsApp membalas status per nomor dan tidak melempar error kalau ditolak
            const [res] = (await ryzu.groupParticipantsUpdate(from, [jid], "add")) || [];
            const status = String(res?.status || "200");
            if (status === "200") return reply("✅ User berhasil ditambahkan.");
            if (status === "403") return reply("❌ Privasi user itu tidak mengizinkan ditambahkan ke grup. Kirim link undangan saja.");
            if (status === "409") return reply("❌ User itu sudah ada di grup.");
            reply(`❌ Gagal add user (kode ${status}). Cek nomornya, dan pastikan bot admin.`);
        } catch (err) {
            console.error(err);
            reply("❌ Gagal add user.");
        }
    }
};
