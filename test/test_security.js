/**
 * Tes regresi untuk temuan audit keamanan & data (offline, tanpa WhatsApp).
 * Jalankan: node test/test_security.js
 */
"use strict"

const assert = require("assert")
const fs = require("fs")
const http = require("http")
const os = require("os")
const path = require("path")

const ROOT = path.join(__dirname, "..")
const lib = (n) => require(path.join(ROOT, "lib", n))
const command = (n) => require(path.join(ROOT, "database", "commands", n))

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

const OWNER = "6281234567890@s.whatsapp.net"
const USER = "6283333333333@s.whatsapp.net"
const VICTIM = "6284444444444@s.whatsapp.net"
const BOT = "6281111111111@s.whatsapp.net"
const GROUP = "120363000000000000@g.us"

// ─── Media Baileys palsu: isi "unduhan" ditentukan tes ──────────────────────
let mediaBuffer = Buffer.alloc(0)
let mediaDownloads = 0
const Module = require("module")
const _load = Module._load
Module._load = function (request, ...rest) {
  const mod = _load.call(this, request, ...rest)
  if (request !== "@whiskeysockets/baileys") return mod
  return { ...mod, downloadContentFromMessage: async () => { mediaDownloads++; return (async function* () { yield mediaBuffer })() } }
}

// Model Mongo palsu
function fakeUser(docs = {}) {
  return {
    docs,
    fail: false,
    async find() { return Object.entries(this.docs).map(([_id, data]) => ({ _id, data: structuredClone(data) })) },
    async findByIdAndUpdate(id, { data }) { if (this.fail) throw new Error("mongo mati"); this.docs[id] = structuredClone(data) },
    async deleteOne({ _id }) { delete this.docs[_id] }
  }
}
const quiet = { info() {}, warn() {}, error() {}, throttle() {} }

async function unitTests() {
  console.log("\n[1] Unit")
  const { parseOwnerNumbers } = lib("owner")
  const { hitLimit, _reset } = lib("rateLimit")
  const { assertRemoteMedia } = lib("safeMedia")
  const { createRpgStore } = lib("rpgStore")
  const { runFfmpeg } = lib("ffmpeg")

  await t("OWNER_NUMBERS: koma/spasi sisa dibuang, awalan 0 jadi 62", () => {
    assert.deepStrictEqual(parseOwnerNumbers(" , 0812-3456-7890,, +62 813 0000 1111 , "), ["6281234567890", "6281300001111"])
    assert.deepStrictEqual(parseOwnerNumbers(", ,"), [])
    assert.deepStrictEqual(parseOwnerNumbers(undefined), [])
  })

  await t("media dari path lokal / file: ditolak, http(s) & buffer boleh", () => {
    for (const url of ["/app/.env", ".env", "file:///etc/passwd", "C:\\bot\\.env", ""]) {
      assert.throws(() => assertRemoteMedia({ document: { url } }), undefined, url)
    }
    assertRemoteMedia({ image: { url: "https://x.y/a.jpg" } })
    assertRemoteMedia({ image: Buffer.from("x") })
    assertRemoteMedia({ text: "halo" })
  })

  await t("mediafire: hanya host mediafire.com asli", () => {
    const { mediafireUrl } = command("mediafire")
    assert.ok(mediafireUrl("https://www.mediafire.com/file/a/b.zip/file"))
    assert.ok(mediafireUrl("//download123.mediafire.com/x", "https://www.mediafire.com/"))
    for (const bad of [
      "http://evil.com/mediafire.com/file/x", "https://mediafire.com.evil.com/file/x", "https://evilmediafire.com/file/x",
      "https://mediafire.com@evil.com/file/x", "file:///app/.env", "http://127.0.0.1/?mediafire.com/file/"
    ]) assert.strictEqual(mediafireUrl(bad), null, bad)
  })

  await t("mediafire: link palsu tidak pernah diakses", async () => {
    let hit = 0
    const srv = http.createServer((q, r) => { hit++; r.end(`<a id="downloadButton" href="${ROOT}/package.json">`) })
    await new Promise((r) => srv.listen(0, "127.0.0.1", r))
    const sent = []
    await command("mediafire").execute({
      ryzu: { sendMessage: async (j, c) => sent.push(c) }, from: "x", msg: {}, reply: async (text) => sent.push({ text }),
      q: `http://127.0.0.1:${srv.address().port}/mediafire.com/file/x`
    })
    srv.close()
    assert.strictEqual(hit, 0)
    assert.ok(!sent.some((c) => c.document))
  })

  await t("batas spam: burst, per grup, dan kuota AI harian", () => {
    _reset()
    let now = 1e12
    for (let i = 0; i < 5; i++) assert.strictEqual(hitLimit({ sender: "a", chat: "g", now }), null)
    assert.ok(hitLimit({ sender: "a", chat: "g", now }).text, "peringatan pertama")
    assert.strictEqual(hitLimit({ sender: "a", chat: "g", now }).text, null, "berikutnya diam")
    assert.strictEqual(hitLimit({ sender: "b", chat: "g", now }), null, "user lain tidak kena")
    assert.strictEqual(hitLimit({ sender: "a", chat: "g", now: now + 11000 }), null, "boleh lagi setelah 10 detik")

    _reset()
    for (let i = 0; i < 30; i++) assert.strictEqual(hitLimit({ sender: "u" + i, chat: "g", now }), null)
    assert.ok(hitLimit({ sender: "u99", chat: "g", now }), "grup dibatasi 30/menit")

    _reset()
    let ok = 0
    for (let i = 0; i < 60; i++) { now += 20000; if (!hitLimit({ sender: "c", chat: "c", ai: true, now })) ok++ }
    assert.strictEqual(ok, 30)
    assert.strictEqual(hitLimit({ sender: "c", chat: "c", now: now + 20000 }), null, "command biasa tetap boleh")
    _reset()
  })

  const store = (User, state, dir) => createRpgStore({ User, isConnected: () => state.up, dbPath: path.join(dir, "rpg.json"), log: quiet })
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-rpg-"))

  await t("RPG: progres saat MongoDB mati tidak tertimpa data lama setelah restart", async () => {
    const dir = tmp()
    const User = fakeUser({ [USER]: { money: 100, level: 1 } })
    const state = { up: true }
    global.rpg = {}
    let s = store(User, state, dir)
    s.loadLocal(); await s.sync()
    state.up = false
    global.rpg[USER].money = 999999
    await s.save(USER)

    global.rpg = {} // restart
    state.up = true
    s = store(User, state, dir)
    s.loadLocal(); await s.sync()
    assert.strictEqual(global.rpg[USER].money, 999999)
    assert.strictEqual(User.docs[USER].money, 999999, "MongoDB ikut diperbarui")
  })

  await t("RPG: tersimpan ulang setelah MongoDB hidup lagi tanpa restart", async () => {
    const User = fakeUser()
    const state = { up: true }
    global.rpg = { [USER]: { money: 1 } }
    const s = store(User, state, tmp())
    await s.sync()
    User.fail = true
    global.rpg[USER].money = 2
    await s.save(USER)
    assert.strictEqual(User.docs[USER].money, 1)
    User.fail = false
    await s.sync()
    assert.strictEqual(User.docs[USER].money, 2)
  })

  await t("RPG: data MongoDB yang lebih baru tetap menang, termasuk data lama tanpa cap waktu", async () => {
    const User = fakeUser({ a: { money: 5, _updatedAt: 200 }, b: { level: 9, exp: 0, money: 1 }, c: { level: 1, exp: 0, money: 1 }, __sesi__: { x: 1 } })
    global.rpg = { a: { money: 1, _updatedAt: 100 }, b: { level: 2, exp: 0, money: 1 }, c: { level: 4, exp: 0, money: 1 } }
    await store(User, { up: true }, tmp()).sync()
    assert.strictEqual(global.rpg.a.money, 5)
    assert.strictEqual(global.rpg.b.level, 9)
    assert.strictEqual(global.rpg.c.level, 4)
    assert.ok(!global.rpg.__sesi__, "dokumen sistem bukan user")
  })

  await t("RPG: akun default saat MongoDB belum terbaca tidak menimpa akun asli", async () => {
    const User = fakeUser({ [USER]: { registered: true, money: 5000 } })
    const state = { up: false }
    global.rpg = { [USER]: { registered: false, money: 10000, _offlineNew: true } }
    const s = store(User, state, tmp())
    await s.save(USER)
    state.up = true
    await s.save(USER)
    assert.strictEqual(User.docs[USER].money, 5000)
    assert.strictEqual(global.rpg[USER].registered, true)
  })

  await t("ffmpeg: ada batas waktu dan event loop tidak membeku", async () => {
    let ticks = 0
    const iv = setInterval(() => ticks++, 20)
    await assert.rejects(runFfmpeg(["-re", "-f", "lavfi", "-i", "testsrc=d=30", "-f", "null", "-"], { timeout: 700 }), /melebihi/)
    clearInterval(iv)
    assert.ok(ticks > 15, `event loop hanya jalan ${ticks}x`)
  })

  await t("AI: kepribadian terkirim dan batas waktu berfungsi", async () => {
    let body = null
    const srv = http.createServer((req, res) => {
      let raw = ""
      req.on("data", (c) => { raw += c })
      req.on("end", () => {
        body = JSON.parse(raw)
        if (body.model === "hang") return // tidak pernah menjawab
        res.setHeader("Content-Type", "application/json")
        res.end(JSON.stringify({ choices: [{ message: { content: "oke" } }] }))
      })
    })
    await new Promise((r) => srv.listen(0, "127.0.0.1", r))
    process.env.AI_API_KEY = "tes"
    process.env.AI_BASE_URL = `http://127.0.0.1:${srv.address().port}`
    process.env.AI_TIMEOUT_MS = "500"
    try {
      const { aiChat } = lib("ai")
      assert.strictEqual(await aiChat({ system: "SHIMI", messages: [{ role: "user", content: "hai" }] }), "oke")
      assert.deepStrictEqual(body.messages.map((m) => m.role), ["system", "user"])
      assert.strictEqual(body.messages[0].content, "SHIMI")
      const start = Date.now()
      assert.strictEqual(await aiChat({ messages: "x", model: "hang" }), null)
      assert.ok(Date.now() - start < 3000)
    } finally {
      srv.closeAllConnections(); srv.close()
      delete process.env.AI_API_KEY
      delete process.env.AI_BASE_URL
    }
  })

  await t("tidak ada API key Betabotz tertulis di kode", () => {
    for (const f of fs.readdirSync(path.join(ROOT, "database", "commands"))) {
      assert.ok(!/Btz-\w+/.test(fs.readFileSync(path.join(ROOT, "database", "commands", f), "utf8")), f)
    }
  })
}

async function commandTests() {
  console.log("\n[2] Command")
  const funcs = { saved: [], saveRPG: async (id) => { funcs.saved.push(id) }, checkUser() {}, cekLevel() {} }

  await t(".smeme: teks berisi perintah shell tidak dijalankan", async () => {
    const axios = require("axios")
    const adapter = axios.defaults.adapter
    axios.defaults.adapter = () => Promise.reject(new Error("offline")) // paksa jalur cadangan ffmpeg
    const { spawnSync } = require("child_process")
    const { FFMPEG_BIN } = lib("ffmpeg")
    mediaBuffer = spawnSync(FFMPEG_BIN, ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=320x240", "-frames:v", "1", "-f", "mjpeg", "-"]).stdout
    const mark = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-rce-")), "kena")
    const sent = []
    try {
      await command("sticker").execute({
        ryzu: { sendMessage: async (j, c) => sent.push(c) }, from: "x", command: "smeme", prefix: ".",
        msg: { message: { imageMessage: {} } }, reply: async (text) => sent.push({ text }),
        q: `$(touch ${mark})\`touch ${mark}\`|";touch ${mark};' & touch ${mark}`
      })
    } finally { axios.defaults.adapter = adapter }
    assert.ok(!fs.existsSync(mark), "perintah dari chat ikut dijalankan")
    assert.ok(sent.length > 1, "user tetap dapat balasan")
  })

  await t(".yearly: armor netherite tidak turun, yang belum punya dapat stone", async () => {
    for (const [before, after] of [["netherite", "netherite"], [null, "stone"]]) {
      global.rpg = { [USER]: { money: 0, exp: 0, armor: before, durability: { sword: 0, armor: 1, rod: 0 } } }
      await command("claim").execute({ sender: USER, command: "yearly", reply: async () => {}, funcs })
      assert.strictEqual(global.rpg[USER].armor, after)
      assert.ok(global.rpg[USER].durability.armor > 1)
    }
  })

  await t(".maling: data pelaku dan korban sama-sama disimpan", async () => {
    global.rpg = { [USER]: { money: 0 }, [VICTIM]: { money: 100000 } }
    const random = Math.random
    Math.random = () => 0.1
    funcs.saved.length = 0
    try {
      await command("malingPVP").execute({ sender: USER, mentionUser: [VICTIM], reply: async () => {}, funcs, from: GROUP, msg: {}, ryzu: { sendMessage: async () => {} } })
    } finally { Math.random = random }
    assert.ok(global.rpg[VICTIM].money < 100000)
    assert.deepStrictEqual([...funcs.saved].sort(), [USER, VICTIM].sort())
  })
}

async function handlerTests() {
  console.log("\n[3] ryzu.js (socket palsu)")
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-sec-"))
  process.chdir(tmp)
  fs.mkdirSync("database")
  fs.symlinkSync(path.join(ROOT, "database", "games.js"), path.join(tmp, "database", "games.js"), "file")
  process.env.OWNER_NUMBERS = "6281234567890, ,"
  process.env.NOTIFY_OWNER_ERRORS = "false"
  process.env.MONGO_URI = ""
  global.rpg = {}
  const log = console.log
  console.log = () => {}
  const handler = require(path.join(ROOT, "ryzu.js"))
  assert.strictEqual(await handler.ready, true)
  console.log = log
  const { db } = lib("db")
  const { _reset } = lib("rateLimit")

  const sent = []
  const listeners = {}
  let admins = [USER]
  const sock = {
    user: { id: BOT },
    ev: { on: (name, fn) => { listeners[name] = fn } },
    groupMetadata: async () => ({ id: GROUP, subject: "Tes", participants: [
      { id: BOT, admin: "admin" }, ...[OWNER, USER, VICTIM].map((id) => ({ id, admin: admins.includes(id) ? "admin" : null }))
    ] }),
    sendMessage: async (to, content) => { sent.push(content); return { key: { id: "S" + sent.length } } },
    groupParticipantsUpdate: async (g, ids, action) => { sent.push({ action }); return [] }
  }
  handler.bindEvents(sock)
  let n = 0
  const send = async (text, { from = USER, chat = GROUP, message, ctx, keepLimit } = {}) => {
    if (!keepLimit) _reset()
    sent.length = 0
    const id = "IN" + (++n)
    await handler(sock, { type: "notify", messages: [{
      key: { id, remoteJid: chat, participant: chat === GROUP ? from : undefined, fromMe: false }, pushName: "T",
      message: message || { extendedTextMessage: { text, contextInfo: ctx || {} } }
    }] })
    return id
  }
  const said = () => sent.map((s) => s.text || "").join("\n")

  await t("owner: hanya nomor yang sama persis", async () => {
    const isOwner = async (from) => {
      await send(".setmoney 5", { from, chat: from })
      return !/khusus owner/i.test(said())
    }
    assert.strictEqual(await isOwner(OWNER), true)
    for (const num of ["81234567890", "1234567890", "996281234567890", "6283333333333"]) {
      assert.strictEqual(await isOwner(num + "@s.whatsapp.net"), false, num)
    }
  })

  await t(".tagall: member biasa ditolak, admin boleh", async () => {
    await send(".tagall halo", { from: VICTIM })
    assert.ok(/khusus admin/i.test(said()), said())
    assert.ok(!sent.some((s) => s.mentions?.length > 1))
    await send(".tagall halo", { from: USER })
    assert.ok(sent.some((s) => s.mentions?.length > 1))
  })

  await t(".kick: admin yang baru dicopot langsung ditolak", async () => {
    const ctx = { mentionedJid: [VICTIM] }
    await send(".kick @x", { ctx })
    assert.ok(sent.some((s) => s.action === "remove"))
    admins = []
    await send(".kick @x", { ctx })
    assert.ok(!sent.some((s) => s.action === "remove"))
    assert.ok(/admin only/i.test(said()))
    admins = [USER]
  })

  await t("media di chat tidak diunduh otomatis, .w mengambilnya saat diminta", async () => {
    mediaDownloads = 0
    mediaBuffer = Buffer.from("isi-foto")
    const id = await send("", { message: { imageMessage: { url: "https://mmg.whatsapp.net/x", mediaKey: Buffer.alloc(32), caption: "foto" } } })
    assert.strictEqual(mediaDownloads, 0)
    assert.ok(!fs.existsSync(path.join(ROOT, "media", "image", `${id}.jpg`)))
    await send(".w", { ctx: { stanzaId: id } })
    assert.strictEqual(mediaDownloads, 1)
    assert.ok(sent.some((s) => s.image?.toString() === "isi-foto" && s.caption === "foto"), said())
  })

  await t(".w: pesan yang ditarik dan pesan chat lain tidak bisa dibuka", async () => {
    const id = await send("rahasia banget")
    await send(".w", { ctx: { stanzaId: id } })
    assert.ok(/rahasia banget/.test(said()))
    await send(".w", { from: VICTIM, chat: VICTIM, ctx: { stanzaId: id } })
    assert.ok(!/rahasia banget/.test(said()), "bocor ke chat lain")
    listeners["messages.update"]([{ key: { remoteJid: GROUP, id }, update: { message: null } }])
    await send(".w", { ctx: { stanzaId: id } })
    assert.ok(/tidak ditemukan/i.test(said()), said())
    assert.ok(!/rahasia banget/.test(said()))
  })

  await t("riwayat pesan lebih dari 24 jam dihapus", async () => {
    await db.prepare("INSERT INTO messages (id, chat_id, text, timestamp) VALUES ('LAMA', 'x', 'lama', ?)").run(Date.now() - 25 * 3600 * 1000)
    await lib("db").initDB()
    assert.ok(!db.prepare("SELECT 1 FROM messages WHERE id = 'LAMA'").get())
    assert.ok(db.prepare("SELECT 1 FROM messages LIMIT 1").get(), "pesan baru tetap ada")
  })

  await t("spam command dibatasi, owner tidak", async () => {
    _reset()
    const count = async (from) => {
      let answered = 0
      for (let i = 0; i < 8; i++) { await send("bot", { from, chat: from, keepLimit: true }); if (/RyzuBot disini/.test(said())) answered++ }
      return answered
    }
    assert.strictEqual(await count(USER), 5)
    assert.strictEqual(await count(OWNER), 8)
  })
}

;(async () => {
  await unitTests()
  await commandTests()
  await handlerTests()
  console.log(`\nHasil: ${passed} lolos, ${failed} gagal`)
  process.exit(failed ? 1 : 0)
})()
