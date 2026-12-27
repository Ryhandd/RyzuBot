const { makeMove } = require('./chessGame.js')

// e4, Nf3, dxe5, Nbd2, e8=Q, e2e4, O-O
const MOVE = /^(?:o-o(?:-o)?|0-0(?:-0)?|[nbrqk]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[qrbn])?[+#]?)$/i

module.exports = async function chessHandler({ from, sender, text, reply, isReply = false }) {
  const game = global.chessGames[from]
  if (!game || (sender !== game.white && sender !== game.black)) return false

  // "nyerah" yang membalas pesan lain adalah jawaban untuk game kuis
  const resign = !isReply && /^(?:resign|nyerah)$/i.test(text)
  if (!resign && !MOVE.test(text)) return false

  await reply(makeMove(from, sender, text))
  return true
}
