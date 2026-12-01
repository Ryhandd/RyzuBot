module.exports = {
    name: "base64",
    alias: ["encode", "decode"], 

    execute: async ({ command, q, reply }) => {
        if (!q) return reply(`Contoh penggunaan:\n.encode teks\n.decode dGVrcw==\n.base64 encode teks / .base64 decode dGVrcw==`);

        try {
            if (command === "encode") {
                const encoded = Buffer.from(q).toString("base64");
                return reply(encoded);
            } 
            
            if (command === "decode" || /^(decode|dec|d)$/i.test(q.split(" ")[0])) {
                const input = command === "decode" ? q : q.split(" ").slice(1).join(" ");
                if (!input) return reply("Contoh: .base64 decode dGVrcw==");
                return reply(Buffer.from(input, "base64").toString("utf-8"));
            }

            // .base64 <teks> / .base64 encode <teks> → encode
            if (command === "base64") {
                const input = /^(encode|enc|e)$/i.test(q.split(" ")[0]) ? q.split(" ").slice(1).join(" ") : q;
                return reply(Buffer.from(input).toString("base64"));
            }

            if (command === "decode") {
                const decoded = Buffer.from(q, "base64").toString("utf-8");
                return reply(decoded);
            }
        } catch (e) {
            return reply("❌ Terjadi kesalahan: Pastikan format base64 benar.");
        }
    }
};