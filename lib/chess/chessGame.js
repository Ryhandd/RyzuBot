const { createInitialBoard } = require('./chessBoard.js')
const { getLegalMoves, isKingInCheck } = require('./chessMoves.js')
const { renderBoard } = require('./chessRender.js')

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

const other = (color) => (color === 'w' ? 'b' : 'w')

/* =========================
   ATURAN LANGKAH
========================= */

/** Posisi setelah satu langkah. Tidak mengubah posisi asal. */
function applyMove(pos, { from, to, promotion }) {
  const board = { ...pos.board }
  const castling = { w: { ...pos.castling.w }, b: { ...pos.castling.b } }
  const piece = board[from]
  const [color, type] = piece
  delete board[from]
  board[to] = piece
  let enPassant = null

  if (type === 'p') {
    if (pos.enPassant?.square === to) delete board[pos.enPassant.pawn]
    if (Math.abs(to[1] - from[1]) === 2) {
      enPassant = { square: from[0] + (color === 'w' ? '3' : '6'), pawn: to }
    }
    if (to[1] === '1' || to[1] === '8') board[to] = color + (promotion || 'q')
  }

  if (type === 'k') {
    // Rokade: raja pindah dua kolom, benteng ikut
    if (from[0] === 'e' && (to[0] === 'g' || to[0] === 'c')) {
      const rank = from[1]
      const [rookFrom, rookTo] = to[0] === 'g' ? ['h', 'f'] : ['a', 'd']
      board[rookTo + rank] = board[rookFrom + rank]
      delete board[rookFrom + rank]
    }
    castling[color].king = false
  }

  // Benteng yang pindah ATAU dimakan menghilangkan hak rokade sisi itu
  for (const sq of [from, to]) {
    if (sq === 'a1') castling.w.rookA = false
    if (sq === 'h1') castling.w.rookH = false
    if (sq === 'a8') castling.b.rookA = false
    if (sq === 'h8') castling.b.rookH = false
  }

  return { board, castling, enPassant }
}

function castlingMoves(pos, color) {
  const rank = color === 'w' ? '1' : '8'
  const king = 'e' + rank
  const rights = pos.castling[color]
  if (!rights.king || pos.board[king] !== color + 'k' || isKingInCheck(pos.board, color)) return []

  const safe = (sq) => {
    const board = { ...pos.board }
    delete board[king]
    board[sq] = color + 'k'
    return !isKingInCheck(board, color)
  }
  const empty = (files) => [...files].every((f) => !pos.board[f + rank])

  const moves = []
  if (rights.rookH && empty('fg') && safe('f' + rank)) moves.push({ from: king, to: 'g' + rank })
  if (rights.rookA && empty('bcd') && safe('d' + rank)) moves.push({ from: king, to: 'c' + rank })
  return moves
}

/** Semua langkah sah, sudah termasuk rokade, en passant, dan raja tidak boleh terancam. */
function legalMoves(pos, color) {
  const moves = []
  for (const from in pos.board) {
    if (pos.board[from][0] !== color) continue
    for (const to of getLegalMoves(from, pos.board, pos.enPassant)) moves.push({ from, to })
  }
  return [...moves, ...castlingMoves(pos, color)]
    .map((m) => ({ ...m, piece: pos.board[m.from][1], next: applyMove(pos, m) }))
    .filter((m) => !isKingInCheck(m.next.board, color))
}

/* =========================
   BOT
========================= */

function material(board, color) {
  let score = 0
  for (const sq in board) score += (board[sq][0] === color ? 1 : -1) * PIECE_VALUE[board[sq][1]]
  return score
}

function pickBotMove(moves, color, elo) {
  const random = () => moves[Math.floor(Math.random() * moves.length)]
  // elo rendah: acak. 800-1399: kadang blunder. 1400+: selalu langkah terbaik.
  if (elo < 800 || (elo < 1400 && Math.random() < 0.3)) return random()

  const score = (m) => {
    // elo tinggi ikut menghitung balasan terbaik lawan, jadi tidak asal makan bidak
    if (elo < 1400) return material(m.next.board, color)
    const replies = legalMoves(m.next, other(color))
    if (!replies.length) return isKingInCheck(m.next.board, other(color)) ? 1000 : 0
    return Math.min(...replies.map((r) => material(r.next.board, color)))
  }
  const scored = moves.map((m) => ({ m, s: score(m) }))
  const best = Math.max(...scored.map((x) => x.s))
  const top = scored.filter((x) => x.s === best)
  return top[Math.floor(Math.random() * top.length)].m
}

/* =========================
   NOTASI
========================= */

/** Tafsiran yang mungkin dari input user, dari yang paling pas. */
function parseInput(text) {
  const s = text.trim().replace(/[+#]$/, '')
  if (/^(?:o-o-o|0-0-0)$/i.test(s)) return [{ castle: 'c' }]
  if (/^(?:o-o|0-0)$/i.test(s)) return [{ castle: 'g' }]

  const read = (str) => {
    const m = str.match(/^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=?([QRBN]))?$/)
    if (!m) return null
    const [, piece, file, rank, capture, to, promo] = m
    // "e2e4": bidak apa pun di petak asal
    const exact = !piece && file && rank
    return {
      piece: piece ? piece.toLowerCase() : exact ? null : 'p',
      file, rank, capture: !!capture, to, promotion: promo?.toLowerCase()
    }
  }
  // Huruf besar = perwira. Huruf kecil juga diterima: "nf3", "bc4", "e8q"
  const lower = s.toLowerCase()
  const promoted = lower.replace(/([a-h][18])=?([qrbn])$/, (_, sq, p) => `${sq}=${p.toUpperCase()}`)
  const asPiece = /^[nbrqk]/.test(lower) ? lower[0].toUpperCase() + lower.slice(1) : null
  const order = /^[NBRQK]/.test(s) ? [asPiece] : [promoted, asPiece]
  return order.map((x) => x && read(x)).filter(Boolean)
}

function findMove(moves, text) {
  for (const p of parseInput(text)) {
    const hit = moves.filter((m) => p.castle
      ? m.piece === 'k' && m.from[0] === 'e' && m.to[0] === p.castle
      : m.to === p.to && (!p.piece || m.piece === p.piece) &&
        (!p.file || m.from[0] === p.file) && (!p.rank || m.from[1] === p.rank))
    if (hit.length === 1) return { move: hit[0], promotion: p.promotion }
    if (hit.length > 1) return { ambiguous: hit.map((m) => m.from + m.to) }
  }
  return {}
}

/* =========================
   GAME
========================= */

const STALE_MS = 60 * 60 * 1000

/** Game yang masih berjalan. Yang ditinggal lebih dari 1 jam dianggap selesai. */
function activeGame(roomId) {
  const game = global.chessGames[roomId]
  if (game && Date.now() - game.lastMove > STALE_MS) {
    delete global.chessGames[roomId]
    return null
  }
  return game || null
}

function startChessGame(roomId, white, black, options = {}) {
  global.chessGames[roomId] = {
    white,
    black,
    turn: 'w',
    board: createInitialBoard(),
    enPassant: null,
    castling: {
      w: { king: true, rookA: true, rookH: true },
      b: { king: true, rookA: true, rookH: true }
    },
    history: [],
    lastMove: Date.now(),
    vsBot: options.vsBot || false,
    botElo: options.botElo || 0
  }
  return renderBoard(global.chessGames[roomId].board)
}

function play(game, move, promotion) {
  Object.assign(game, promotion ? applyMove(game, { ...move, promotion }) : move.next)
  game.history.push(move.from + move.to)
  game.turn = other(game.turn)
  game.lastMove = Date.now()
}

/** Teks akhir game kalau pihak yang jalan tidak punya langkah, atau null. */
function endText(game) {
  const check = isKingInCheck(game.board, game.turn)
  if (legalMoves(game, game.turn).length) return { over: false, text: check ? '\n⚠️ CHECK!' : '' }
  const winner = game.turn === 'w' ? 'Hitam' : 'Putih'
  return { over: true, text: check ? `\n♚ CHECKMATE! ${winner} menang.` : '\n🤝 STALEMATE, seri.' }
}

const who = (game, color) => {
  const jid = color === 'w' ? game.white : game.black
  return jid ? `@${jid.split('@')[0]}` : '🤖 Bot'
}

function makeMove(roomId, sender, text) {
  const game = activeGame(roomId)
  if (!game) return '❌ Tidak ada game catur. Mulai dengan .chess'

  if (/^(?:resign|nyerah)$/i.test(text)) {
    const color = sender === game.white ? 'w' : 'b'
    delete global.chessGames[roomId]
    return `🏳️ ${color === 'w' ? 'Putih' : 'Hitam'} menyerah. ${who(game, other(color))} menang!\n\n${renderBoard(game.board)}`
  }

  if (sender !== (game.turn === 'w' ? game.white : game.black)) return '⏳ Bukan giliranmu'

  const { move, promotion, ambiguous } = findMove(legalMoves(game, game.turn), text)
  if (ambiguous) return `❌ Ada lebih dari satu bidak yang bisa ke sana. Tulis petak asalnya: ${ambiguous.join(' / ')}`
  if (!move) return '❌ Langkah tidak legal'

  play(game, move, promotion)
  let out = `♟️ ${text}`
  let end = endText(game)
  out += end.text

  if (!end.over && game.vsBot) {
    const botMove = pickBotMove(legalMoves(game, game.turn), game.turn, game.botElo)
    play(game, botMove)
    end = endText(game)
    out += `\n🤖 Bot (${game.botElo}) main: ${botMove.from}${botMove.to}${end.text}`
  }

  if (end.over) delete global.chessGames[roomId]
  else if (!game.vsBot) out += `\nGiliran ${game.turn === 'w' ? 'Putih' : 'Hitam'}: ${who(game, game.turn)}`
  return `${out}\n\n${renderBoard(game.board)}`
}

module.exports = {
  name: 'chessGame',
  startChessGame,
  activeGame,
  legalMoves,
  applyMove,
  makeMove
}
