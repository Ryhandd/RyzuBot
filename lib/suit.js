"use strict"
/**
 * Bagian suit yang terjadi di chat pribadi: menerima pilihan kedua pemain,
 * lalu mengumumkan hasilnya di grup. Room dibuat di database/commands/suit.js.
 */
const CHOICES = { batu: "✊ Batu", gunting: "✌️ Gunting", kertas: "✋ Kertas" }
const BEATS = { batu: "gunting", gunting: "kertas", kertas: "batu" }
const CHOOSE_MS = 2 * 60 * 1000

const tag = (jid) => `@${jid.split("@")[0]}`

function closeRoom(id) {
  const room = global.suit?.[id]
  if (!room) return
  clearTimeout(room.waktu)
  delete global.suit[id]
}

/** Mulai fase memilih. Room ditutup kalau ada yang tidak memilih sampai batas waktu. */
function startChoosing(ryzu, room) {
  clearTimeout(room.waktu)
  room.status = "playing"
  room.waktu = setTimeout(() => {
    if (global.suit[room.id] !== room) return
    const late = [room.p1_choose ? null : room.p1, room.p2_choose ? null : room.p2].filter(Boolean)
    closeRoom(room.id)
    ryzu.sendMessage(room.id, { text: `⏰ Suit dibatalkan, ${late.map(tag).join(" dan ")} tidak memilih.`, mentions: late })
      .catch((e) => console.error("[SUIT]", e.message))
  }, CHOOSE_MS)
}

/** true kalau pesan ini adalah pilihan suit. */
async function handleSuitChoice({ ryzu, sender, text, reply }) {
  if (!Object.hasOwn(CHOICES, text)) return false
  const room = Object.values(global.suit || {}).find((r) =>
    r.status === "playing" && ((r.p1 === sender && !r.p1_choose) || (r.p2 === sender && !r.p2_choose)))
  if (!room) return false

  room[room.p1 === sender ? "p1_choose" : "p2_choose"] = text
  await reply(`Kamu memilih ${CHOICES[text]}.`)
  if (!room.p1_choose || !room.p2_choose) return true

  closeRoom(room.id)
  const { p1, p2, p1_choose: a, p2_choose: b } = room
  const result = a === b ? "🤝 SERI!" : `🎉 ${tag(BEATS[a] === b ? p1 : p2)} MENANG!`
  await ryzu.sendMessage(room.id, {
    text: `🎮 *HASIL SUIT*\n\n${tag(p1)}: ${CHOICES[a]}\n${tag(p2)}: ${CHOICES[b]}\n\n${result}`,
    mentions: [p1, p2]
  })
  return true
}

module.exports = { startChoosing, handleSuitChoice, closeRoom }
