/**
 * Tes menu interaktif (offline): polling kategori, polling games, vote
 * terenkripsi (termasuk jid LID), dan fallback balas angka.
 *
 * Jalankan: node test/test_menu.js
 */
"use strict"

process.env.SMOKE_TEST = "1"
const assert = require("assert")
const crypto = require("crypto")
const path = require("path")
const { aesEncryptGCM, hmacSign, proto } = require("@whiskeysockets/baileys")

const ROOT = path.join(__dirname, "..")
const picker = require(path.join(ROOT, "lib", "menuPicker"))
const menu = require(path.join(ROOT, "database", "commands", "menu"))

const BOT = "6281111111111@s.whatsapp.net"
const BOT_LID = "99999999999999@lid"
const USER = "6283333333333@s.whatsapp.net"
const USER_LID = "88888888888888@lid"
const GROUP = "120363000000000000@g.us"

let passed = 0
async function check(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ✅ ${name}`)
  } catch (e) {
    console.error(`  ❌ ${name}\n     ${e.stack || e.message}`)
    process.exitCode = 1
  }
}

function makeSock(sent) {
  let n = 0
  return {
    user: { id: BOT, lid: BOT_LID },
    authState: { creds: { me: { id: BOT, lid: BOT_LID } } },
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content, opts })
      return { key: { id: "SENT" + ++n, remoteJid: jid, fromMe: true } }
    }
  }
}

// Kebalikan dari decryptPollVote milik Baileys (seperti yang dilakukan HP user)
function encryptVote({ encKey, pollMsgId, creatorJid, voterJid, optionLabel }) {
  const sign = Buffer.concat([
    Buffer.from(pollMsgId), Buffer.from(creatorJid), Buffer.from(voterJid),
    Buffer.from("Poll Vote"), new Uint8Array([1])
  ])
  const key0 = hmacSign(encKey, new Uint8Array(32), "sha256")
  const decKey = hmacSign(sign, key0, "sha256")
  const iv = crypto.randomBytes(12)
  const selected = optionLabel ? [crypto.createHash("sha256").update(optionLabel).digest()] : []
  const plain = proto.Message.PollVoteMessage.encode({ selectedOptions: selected }).finish()
  const encPayload = aesEncryptGCM(plain, decKey, iv, Buffer.from(`${pollMsgId}\u0000${voterJid}`))
  return { encPayload, encIv: iv }
}

function voteMsg({ pollId, participant, vote }) {
  return {
    key: { id: "VOTE" + Math.random(), remoteJid: GROUP, participant, fromMe: false },
    message: { pollUpdateMessage: { pollCreationMessageKey: { id: pollId, remoteJid: GROUP, fromMe: true }, vote } }
  }
}

const baseCtx = (sent, extra = {}) => ({
  ryzu: makeSock(sent), from: GROUP, msg: { key: { id: "M1" }, message: { conversation: ".menu" } },
  pushname: "Tester", prefix: ".", sender: USER, isGroup: true,
  funcs: { checkUser() {}, runtime: () => "1j" },
  reply: async (t) => sent.push({ jid: GROUP, content: { text: t }, reply: true }),
  args: [], ...extra
})

async function main() {
  global.rpg = {}
  console.log("🧪 Menu interaktif")

  const sent = []
  await check(".menu kirim kartu preview (bukan gambar) + polling kategori", async () => {
    await menu.execute(baseCtx(sent))
    assert.strictEqual(sent.length, 2)
    const [card, poll] = sent
    assert.ok(!card.content.image, "tidak boleh kirim pesan gambar")
    assert.ok(card.content.contextInfo.externalAdReply, "harus pakai externalAdReply")
    assert.ok(card.content.text.includes("1. 📜 Semua Menu"))
    assert.strictEqual(poll.content.poll.values.length, menu.CATEGORIES.length)
    assert.strictEqual(poll.content.poll.selectableCount, 1)
    assert.ok(picker.get("SENT1") && picker.get("SENT2"), "kartu & polling terdaftar")
  })

  await check("balas angka ke kartu menu → .menu games", async () => {
    assert.strictEqual(picker.pickByNumber("SENT1", "3"), ".menu games")
    assert.strictEqual(picker.pickByNumber("SENT1", "99"), null)
    assert.strictEqual(picker.pickByNumber("TIDAKADA", "1"), null)
  })

  const pollId = "SENT2"
  const session = picker.get(pollId)
  const gamesLabel = session.options[2].label

  await check("vote polling (jid nomor) didekripsi → .menu games", async () => {
    const vote = encryptVote({ encKey: session.encKey, pollMsgId: pollId, creatorJid: BOT, voterJid: USER, optionLabel: gamesLabel })
    const cmd = picker.resolvePollVote({ ryzu: makeSock([]), msg: voteMsg({ pollId, participant: USER, vote }), senderId: USER })
    assert.strictEqual(cmd, ".menu games")
  })

  await check("vote polling di grup LID tetap terbaca", async () => {
    const vote = encryptVote({ encKey: session.encKey, pollMsgId: pollId, creatorJid: BOT_LID, voterJid: USER_LID, optionLabel: gamesLabel })
    const msg = voteMsg({ pollId, participant: USER_LID, vote })
    msg.key.participantPn = USER
    assert.strictEqual(picker.resolvePollVote({ ryzu: makeSock([]), msg, senderId: USER }), ".menu games")
  })

  await check("vote yang sama datang dua kali → hanya diproses sekali", async () => {
    const vote = encryptVote({ encKey: session.encKey, pollMsgId: pollId, creatorJid: BOT, voterJid: USER, optionLabel: gamesLabel })
    const m = voteMsg({ pollId, participant: USER, vote })
    assert.strictEqual(picker.resolvePollVote({ ryzu: makeSock([]), msg: m, senderId: USER }), ".menu games")
    assert.strictEqual(picker.resolvePollVote({ ryzu: makeSock([]), msg: m, senderId: USER }), "")
  })

  await check("vote dibatalkan → string kosong, polling asing → null", async () => {
    const vote = encryptVote({ encKey: session.encKey, pollMsgId: pollId, creatorJid: BOT, voterJid: USER, optionLabel: null })
    assert.strictEqual(picker.resolvePollVote({ ryzu: makeSock([]), msg: voteMsg({ pollId, participant: USER, vote }), senderId: USER }), "")
    assert.strictEqual(picker.resolvePollVote({ ryzu: makeSock([]), msg: voteMsg({ pollId: "LAIN", participant: USER, vote }), senderId: USER }), null)
  })

  const sent2 = []
  await check(".menu games → teks + polling pilih game", async () => {
    await menu.execute(baseCtx(sent2, { args: ["games"] }))
    assert.ok(sent2[0].content.text.includes("GAMES"))
    const poll = sent2[1].content.poll
    assert.ok(poll && poll.values.length <= 12)
    // reply() tidak lewat socket, jadi polling games = pesan socket pertama (SENT1)
    assert.strictEqual(picker.pickByNumber("SENT1", "1"), ".tebakgambar")
  })

  await check(".menu 3 (angka) sama dengan .menu games", async () => {
    const s = []
    await menu.execute(baseCtx(s, { args: ["3"] }))
    assert.ok(s[0].content.text.includes("GAMES"))
  })

  await check("semua game di polling ada command-nya", async () => {
    const fs = require("fs")
    const names = new Set()
    for (const f of fs.readdirSync(path.join(ROOT, "database", "commands"))) {
      if (!f.endsWith(".js")) continue
      const c = require(path.join(ROOT, "database", "commands", f))
      if (c?.name) names.add(c.name)
      for (const a of c?.alias || []) names.add(a)
    }
    for (const g of menu.GAMES) {
      const name = g.cmd.split(" ")[0]
      assert.ok(names.has(name), `command .${name} tidak ada`)
    }
    // Game yang wajib argumen sudah diberi nilai default supaya langsung mulai
    assert.ok(menu.GAMES.some((g) => /^math (noob|easy|normal|hard|insane)$/.test(g.cmd)))
    assert.ok(menu.GAMES.some((g) => /^chess \d+$/.test(g.cmd)))
  })

  console.log(`\n${process.exitCode ? "❌ Ada yang gagal" : "✅ Semua lulus"} (${passed} lulus)`)
}

main()
