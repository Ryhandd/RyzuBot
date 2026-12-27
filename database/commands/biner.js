module.exports = {
  name: "biner",
  alias: ["binary"],
  execute: async ({ reply, q, prefix, command }) => {

    if (!q) {
      return reply(`Contoh:
${prefix + command} halo
${prefix + command} 01101000 01100001 01101100 01101111`);
    }

    try {
      const isBinary = /^[01\s]+$/.test(q);

      if (isBinary) {
        // Dipotong per 8 bit, jadi biner tanpa spasi juga terbaca
        const bytes = q.trim().split(/\s+/).flatMap(bin => bin.length > 8 ? bin.match(/.{1,8}/g) : [bin]);
        const text = Buffer.from(bytes.map(bin => parseInt(bin, 2))).toString("utf-8");

        return reply(`📥 Biner ke Teks:
${text}`);
      } else {
        const binary = [...Buffer.from(q, "utf-8")]
          .map(byte => byte.toString(2).padStart(8, "0"))
          .join(" ");

        return reply(`📤 Teks ke Biner:
${binary}`);
      }

    } catch (err) {
      console.error(err);
      reply("❌ Error pas convert. Input lu aneh.");
    }
  }
};