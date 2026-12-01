/**
 * Tes LID -> nomor HP (offline, tanpa WhatsApp).
 *
 * Masalah: di grup "mode LID" WhatsApp mengirim ID anonim (5100294048140@lid)
 * untuk pengirim & orang yang di-tag, sehingga .addpremium @target dulu
 * menyimpan premium ke 5100294048140, bukan ke 6289700020005.
 *
 * Bagian 1: unit test lib/jid.js
 * Bagian 2: end-to-end ryzu.js dengan socket Baileys palsu di grup mode LID
 *
 * Jalankan: node test/test_lid.js
 */

"use strict"

const assert = require("assert")
const fs = require("fs")
const os = require("os")
const path = require("path")

const ROOT = path.join(__dirname, "..")
const jid = require(path.join(ROOT, "lib", "jid.js"))

let passed = 0
let failed = 0
async function t(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ✅ ${name}`)
  } catch (e) {
    failed++
    console.log(`  ❌ ${name}\n     ${e.stack || e.message}`)
  }
}

const OWNER_PN = "6282222222222@s.whatsapp.net"
const OWNER_LID = "211111111111111@lid"
const TARGET_PN = "6289700020005@s.whatsapp.net"
const TARGET_LID = "5100294048140@lid"
const BOT_PN = "6281111111111@s.whatsapp.net"
const BOT_LID = "199999999999999@lid"
const GROUP = "120363000000000000@g.us"

async function unitTests() {
  console.log("\n[1] lib/jid.js")

  await t("normalizeJid buang device suffix & c.us", () => {
    assert.strictEqual(jid.normalizeJid("6281:12@s.whatsapp.net"), "6281@s.whatsapp.net")
    assert.strictEqual(jid.normalizeJid("6281@c.us"), "6281@s.whatsapp.net")
    assert.strictEqual(jid.normalizeJid("5100294048140:3@lid"), "5100294048140@lid")
  })

  await t("LID tak dikenal dikembalikan apa adanya (tidak crash)", async () => {
    jid._reset()
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_LID)
    assert.strictEqual(await jid.resolveJid(null), null)
    assert.strictEqual(await jid.resolveJid(TARGET_PN), TARGET_PN)
  })

  await t("participant Baileys 6.7.x ({ id: lid, jid: pn })", async () => {
    jid._reset()
    jid.learnFromParticipants([{ id: TARGET_LID, jid: TARGET_PN, lid: TARGET_LID, admin: null }])
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_PN)
  })

  await t("participant Baileys 7.x ({ id: lid, phoneNumber: pn })", async () => {
    jid._reset()
    jid.learnFromParticipants([{ id: TARGET_LID, phoneNumber: TARGET_PN }])
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_PN)
  })

  await t("participant mode lama ({ id: pn, lid })", async () => {
    jid._reset()
    jid.learnFromParticipants([{ id: TARGET_PN, lid: TARGET_LID }])
    assert.strictEqual(await jid.resolveJid("5100294048140:7@lid"), TARGET_PN)
    assert.strictEqual(jid.participantJid({ id: TARGET_PN, lid: TARGET_LID }), TARGET_PN)
  })

  await t("key pesan: participantPn / senderPn / participantAlt", async () => {
    jid._reset()
    jid.learnFromKey({ remoteJid: GROUP, participant: TARGET_LID, participantPn: TARGET_PN })
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_PN)
    jid._reset()
    jid.learnFromKey({ remoteJid: TARGET_LID, senderPn: TARGET_PN })
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_PN)
    jid._reset()
    jid.learnFromKey({ remoteJid: GROUP, participant: TARGET_LID, participantAlt: TARGET_PN })
    assert.strictEqual(await jid.resolveJid(TARGET_LID), TARGET_PN)
  })

  await t("fallback ke sock.signalRepository.lidMapping (Baileys 7)", async () => {
    jid._reset()
    const sock = { signalRepository: { lidMapping: { getPNForLID: async (l) => l === TARGET_LID ? "6289700020005:0@s.whatsapp.net" : null } } }
    assert.strictEqual(await jid.resolveJid(TARGET_LID, sock), TARGET_PN)
    // hasilnya di-cache
    assert.strictEqual(jid.lookup(TARGET_LID), TARGET_PN)
  })

  await t("lidMapping error tidak bikin crash", async () => {
    jid._reset()
    const sock = { signalRepository: { lidMapping: { getPNForLID: async () => { throw new Error("x") } } } }
    assert.strictEqual(await jid.resolveJid(TARGET_LID, sock), TARGET_LID)
  })

  await t("resolveJids buang duplikat", async () => {
    jid._reset()
    jid.remember(TARGET_LID, TARGET_PN)
    assert.deepStrictEqual(await jid.resolveJids([TARGET_LID, TARGET_PN]), [TARGET_PN])
  })

  await t("migrasi data RPG dari kunci LID ke nomor HP", () => {
    jid._reset()
    jid.remember(TARGET_LID, TARGET_PN)
    const store = { [TARGET_LID]: { registered: true, level: 9, premium: true } }
    const moved = jid.migrateAll(store)
    assert.deepStrictEqual(moved, [[TARGET_LID, TARGET_PN]])
    assert.strictEqual(store[TARGET_LID], undefined)
    assert.strictEqual(store[TARGET_PN].level, 9)
  })

  await t("migrasi: kalau dua-duanya ada, data yang lebih maju dipertahankan", () => {
    const store = {
      [TARGET_LID]: { registered: false, level: 1, exp: 0 },
      [TARGET_PN]: { registered: true, level: 20, exp: 999 },
    }
    jid.migrateUserData(store, TARGET_LID, TARGET_PN)
    assert.strictEqual(store[TARGET_PN].level, 20)
    assert.ok(!(TARGET_LID in store))
  })
}

// ─── End-to-end ─────────────────────────────────────────────────────────────
function makeSock(sent, participants) {
  return {
    user: { id: "6281111111111:5@s.whatsapp.net", lid: "199999999999999:5@lid" },
    game: {},
    ev: { on() {} },
    groupMetadata: async () => ({ id: GROUP, subject: "Tes LID", addressingMode: "lid", participants }),
    sendMessage: async (to, content) => { sent.push({ to, content }); return { key: { id: "BOT" + sent.length, remoteJid: to } } },
    groupParticipantsUpdate: async (g, ids, action) => { sent.push({ action, ids }); return [] },
    profilePictureUrl: async () => { throw new Error("no pp") },
  }
}

function groupMsg({ text, from = OWNER_LID, fromPn, mentioned = [] }) {
  return {
    type: "notify",
    messages: [{
      key: { remoteJid: GROUP, id: "M" + Math.random().toString(36).slice(2), fromMe: false, participant: from, ...(fromPn ? { participantPn: fromPn } : {}) },
      pushName: "Tester",
      messageTimestamp: Math.floor(Date.now() / 1000),
      message: { extendedTextMessage: { text, contextInfo: { mentionedJid: mentioned } } },
    }],
  }
}

async function e2eTests() {
  console.log("\n[2] ryzu.js (grup mode LID, socket palsu)")

  // Simpan data di folder sementara supaya database asli tidak tersentuh
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-lid-"))
  process.chdir(tmp)
  fs.mkdirSync(path.join(tmp, "database"))
  // beberapa game me-require database/games.js relatif terhadap cwd
  fs.symlinkSync(path.join(ROOT, "database", "games.js"), path.join(tmp, "database", "games.js"))
  process.env.OWNER_NUMBERS = "6282222222222"
  process.env.NOTIFY_OWNER_ERRORS = "false"
  delete process.env.MONGO_URI
  jid._reset()

  // Data lama yang dulu tersimpan dengan kunci LID (bug lama)
  fs.writeFileSync(path.join(tmp, "database", "userRPG.json"), JSON.stringify({
    [TARGET_LID]: { registered: true, name: "Target", level: 7, exp: 70, money: 5, premium: false, premiumTime: 0 },
  }))

  const handler = require(path.join(ROOT, "ryzu.js"))
  // tunggu init() (load JSON lokal & command) selesai
  for (let i = 0; i < 100 && !(global.rpg && global.rpg[TARGET_LID]); i++) await new Promise((r) => setTimeout(r, 50))
  await new Promise((r) => setTimeout(r, 500))

  // Di grup mode LID, metadata hanya berisi LID + nomor HP di field jid (6.7.x)
  const participants = [
    { id: OWNER_LID, jid: OWNER_PN, lid: OWNER_LID, admin: "superadmin" },
    { id: TARGET_LID, jid: TARGET_PN, lid: TARGET_LID, admin: null },
    { id: BOT_LID, jid: BOT_PN, lid: BOT_LID, admin: "admin" },
  ]
  const sent = []
  const sock = makeSock(sent, participants)
  const lastText = () => {
    const m = [...sent].reverse().find((s) => s.content && (s.content.text || s.content.caption))
    return m ? (m.content.text || m.content.caption) : ""
  }

  await t(".addpremium @target menyimpan premium ke nomor asli, bukan LID", async () => {
    sent.length = 0
    await handler(sock, groupMsg({ text: ".addpremium @5100294048140 7", mentioned: [TARGET_LID] }))
    const txt = lastText()
    assert.ok(!/Khusus Owner/i.test(txt), "owner (pengirim LID) harus dikenali: " + txt)
    assert.ok(txt.includes("6289700020005"), "balasan harus menyebut nomor asli: " + txt)
    assert.ok(!txt.includes("5100294048140"), "balasan tidak boleh menyebut LID: " + txt)
    assert.ok(global.rpg[TARGET_PN]?.premium, "premium harus tersimpan di " + TARGET_PN)
    assert.ok(!global.rpg[TARGET_LID], "kunci LID tidak boleh dipakai lagi")
  })

  await t("data lama yang tersimpan di kunci LID ikut pindah ke nomor asli", () => {
    assert.strictEqual(global.rpg[TARGET_PN].name, "Target")
    assert.strictEqual(global.rpg[TARGET_PN].level, 7)
  })

  await t("pengirim LID dibaca sebagai nomor asli (sender & data RPG)", async () => {
    sent.length = 0
    await handler(sock, groupMsg({ text: "halo", from: TARGET_LID }))
    assert.ok(!Object.keys(global.rpg).some((k) => k.endsWith("@lid")), "tidak boleh ada user baru dengan kunci @lid: " + Object.keys(global.rpg))
  })

  await t("non-owner tetap ditolak (LID tidak salah dianggap owner)", async () => {
    sent.length = 0
    await handler(sock, groupMsg({ text: ".addmoney @6282222222222 100", from: TARGET_LID, mentioned: [OWNER_LID] }))
    assert.ok(/Khusus Owner/i.test(lastText()), lastText())
  })

  await t("cek admin grup pakai nomor asli (kick oleh admin LID jalan)", async () => {
    sent.length = 0
    await handler(sock, groupMsg({ text: ".kick @5100294048140", mentioned: [TARGET_LID] }))
    const act = sent.find((s) => s.action === "remove")
    assert.ok(act, "kick harus dieksekusi (admin & bot admin dikenali): " + lastText())
    assert.deepStrictEqual(act.ids, [TARGET_LID], "aksi grup memakai JID asli dari WA")
    assert.ok(lastText().includes("6289700020005"), lastText())
  })

  await t("pemetaan dari key.participantPn juga dipakai (tanpa metadata grup)", async () => {
    jid._reset()
    global.groupCache?.clear?.()
    const sock2 = makeSock(sent, [])
    sock2.groupMetadata = async () => { throw new Error("rate-overlimit") }
    sent.length = 0
    await handler(sock2, groupMsg({ text: ".setmoney @x 1", from: OWNER_LID, fromPn: OWNER_PN, mentioned: [] }))
    assert.ok(!/Khusus Owner/i.test(lastText()), "owner dari participantPn harus dikenali: " + lastText())
  })
}

;(async () => {
  await unitTests()
  await e2eTests()
  console.log(`\nHasil: ${passed} lolos, ${failed} gagal`)
  process.exit(failed ? 1 : 0)
})()
