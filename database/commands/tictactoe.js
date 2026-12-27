module.exports = {
    name: "tictactoe",
    alias: ["ttt", "ttc"],
    execute: async ({ ryzu, from, sender, msg, mentionUser = [], quotedUser, reply, prefix, command }) => {
        
        if (!ryzu.ttt) ryzu.ttt = {};
        if (!ryzu.ttt[from]) ryzu.ttt[from] = {};

        let lawan = mentionUser[0] || quotedUser;
        if (!lawan) return reply(`Tag lawan! Contoh: ${prefix + command} @tag`);

        if (lawan === sender) return reply("Masa main sama diri sendiri?");
        if (lawan.split('@')[0] === String(ryzu.user?.id || '').split(':')[0].split('@')[0]) return reply("Bot nggak mau main, lagi sibuk!");

        // Game yang ditinggal lebih dari 10 menit tidak mengunci pemainnya lagi
        for (const [id, room] of Object.entries(ryzu.ttt[from])) {
            if (Date.now() - (room.lastMove || 0) > 10 * 60 * 1000) delete ryzu.ttt[from][id];
        }

        let activeRooms = Object.values(ryzu.ttt[from]);
        let isAlreadyPlaying = activeRooms.find(room => 
            room.p1 === sender || room.p2 === sender || 
            room.p1 === lawan || room.p2 === lawan
        );

        if (isAlreadyPlaying) {
            return reply("❌ Kamu atau lawanmu masih dalam pertandingan TicTacToe yang belum selesai!");
        }

        let teks = `🎮 *TIC TAC TOE*\n\n`;
        teks += `❌ @${sender.split('@')[0]}\n`;
        teks += `⭕ @${lawan.split('@')[0]}\n\n`;
        teks += `⬜⬜⬜\n⬜⬜⬜\n⬜⬜⬜\n\n`;
        teks += `Giliran: @${sender.split('@')[0]}\n`;
        teks += `Balas/Reply pesan ini dengan angka *1-9* untuk mengisi.`;

        let kirimSoal = await ryzu.sendMessage(from, { text: teks, mentions: [sender, lawan] }, { quoted: msg });

        ryzu.ttt[from][kirimSoal.key.id] = {
            id: kirimSoal.key.id,
            p1: sender,
            p2: lawan,
            board: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
            turn: sender,
            lastMove: Date.now(),
            status: "PLAYING"
        };
    }
};