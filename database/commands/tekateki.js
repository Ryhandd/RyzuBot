const path = require('path');
const db = require(path.join(process.cwd(), 'database', 'games.js'));

module.exports = {
    name: "tekateki",
    execute: async ({ ryzu, from, reply, msg }) => {

        if (!ryzu.game) ryzu.game = {};
        if (!ryzu.game[from]) ryzu.game[from] = {};

        if (ryzu.game[from]['tekateki']) {
            return reply("Masih ada Teka-Teki lain yang berjalan! Jawab dulu atau ketik *nyerah*.");
        }

        const soal = db.dbTekaTeki[Math.floor(Math.random() * db.dbTekaTeki.length)];

        let caption = `*TEKA TEKI*\n\n`;
        caption += `📝 Soal: ${soal.soal}\n\n`;
        caption += `⏳ Waktu: 3 Menit\n`;
        caption += `💡 Balas/Reply pesan ini & ketik *.hint* untuk bantuan\n`;
        caption += `🏳️ Balas/Reply pesan ini & ketik *nyerah* untuk menyerah`;

        const kirimSoal = await ryzu.sendMessage(from, { text: caption }, { quoted: msg });

        ryzu.game[from]['tekateki'] = {
            id: kirimSoal.key.id,
            tipe: 'tekateki',
            soal: soal.soal,
            jawaban: soal.jawaban.toLowerCase().trim(),
            jawaban_asli: soal.jawaban,
            timeout: setTimeout(() => {
                if (ryzu.game[from] && ryzu.game[from]['tekateki']) {
                    ryzu.sendMessage(from, {
                        text: `⏰ *WAKTU HABIS*\n\nJawaban: *${soal.jawaban}*`
                    }, { quoted: kirimSoal });
                    delete ryzu.game[from]['tekateki'];
                }
            }, 180000)
        };
    }
};
