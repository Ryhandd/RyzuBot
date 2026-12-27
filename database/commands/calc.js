module.exports = {
    name: "calc",
    
    execute: async ({ q, reply }) => {
        if (!q) return reply("Contoh: .calc 2+2");

        try {
        const expr = q.replace(/[x×]/gi, "*").replace(/[÷:]/g, "/").replace(/\^/g, "**").replace(/,/g, ".").trim();
        // Karakter asing ditolak, bukan dibuang: "2a3" jangan dihitung sebagai 23
        if (!/^[0-9+\-*/%.() ]+$/.test(expr)) return reply("❌ Pakai angka dan + - x : ^ % ( ) saja. Contoh: .calc (2+3)x4");
        const result = new Function(`return (${expr})`)();
        if (typeof result !== "number" || Number.isNaN(result)) return reply("❌ Invalid math.");

        return reply(`${q.trim()} = ${Number.isInteger(result) ? result : Number(result.toPrecision(12))}`);
        } catch {
        return reply("❌ Invalid math.");
        }
    }
};