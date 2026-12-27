const { startChessGame, activeGame, makeMove } = require("../../lib/chess/chessGame.js")

const HOW = 'Kirim langkah seperti e4, Nf3, exd5, O-O, atau e2e4. Ketik *nyerah* untuk menyerah.'

module.exports = {
  name: 'chess',
  alias: ['catur'],
  execute({ from, sender, args, reply, isGroup, mentionUser, quotedUser }) {
    const game = activeGame(from)
    if (['resign', 'nyerah'].includes(args[0]?.toLowerCase())) {
      if (!game) return reply('❌ Tidak ada game catur yang berjalan.')
      if (sender !== game.white && sender !== game.black) return reply('❌ Kamu bukan pemain game ini.')
      return reply(makeMove(from, sender, 'resign'))
    }
    if (game) return reply('♟️ Game catur sudah berjalan. Pemainnya bisa ketik *nyerah* untuk mengakhiri.')

    if (args[0] && !isNaN(args[0])) {
      const elo = Math.max(200, Math.min(2000, Number(args[0])))
      const board = startChessGame(from, sender, null, { vsBot: true, botElo: elo })
      return reply(`♟️ Game catur dimulai!\n🤖 Lawan BOT (ELO ${elo})\nKamu Putih (huruf besar), jalan dulu.\n\n${board}\n${HOW}`)
    }

    const lawan = mentionUser?.[0] || quotedUser
    if (lawan && isGroup) {
      if (lawan === sender) return reply('❌ Tidak bisa melawan diri sendiri.')
      const board = startChessGame(from, sender, lawan)
      return reply(`♟️ Game catur dimulai!\nPutih: @${sender.split('@')[0]}\nHitam: @${lawan.split('@')[0]}\nPutih jalan dulu.\n\n${board}\n${HOW}`)
    }
    return reply('Tag lawan di grup atau isi ELO bot (200 sampai 2000).\nContoh: .chess @lawan atau .chess 1000')
  }
}
