/**
 * Tes menu interaktif (offline): tombol Help / Kontak Owner / Lihat Semua
 * Menu, daftar pilihan kategori & game, cadangan balas angka, dan cadangan
 * kartu teks kalau pesan tombol gagal dikirim.
 *
 * Jalankan: node test/test_menu.js
 */
"use strict"

process.env.SMOKE_TEST = "1"
process.env.MENU_STYLE = "buttons" // tes tombol; mode teks dites terpisah di bawah
process.env.OWNER_NAME = "Rayhand"
process.env.OWNER_CONTACT = "628971614687"
const assert = require("assert")
const fs = require("fs")
const path = require("path")

const ROOT = path.join(__dirname, "..")
const picker = require(path.join(ROOT, "lib", "menuPicker"))
const { sendInteractive, btn } = require(path.join(ROOT, "lib", "interactive"))
const menu = require(path.join(ROOT, "database", "commands", "menu"))

const BOT = "6281111111111@s.whatsapp.net"
const USER = "6283333333333@s.whatsapp.net"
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

function makeSock({ relayFails = false } = {}) {
  const sock = {
    sent: [], relayed: [],
    user: { id: BOT },
    authState: { creds: { me: { id: BOT } } },
    sendMessage: async (jid, content, opts) => {
      sock.sent.push({ jid, content, opts })
      return { key: { id: "SENT" + sock.sent.length, remoteJid: jid, fromMe: true } }
    },
    relayMessage: async (jid, message, opts) => {
      if (relayFails) throw new Error("relay ditolak")
      sock.relayed.push({ jid, message, opts })
      return opts.messageId
    }
  }
  return sock
}

const interactiveOf = (r) => r.message.viewOnceMessage.message.interactiveMessage
const buttonsOf = (r) => interactiveOf(r).nativeFlowMessage.buttons.map((b) => ({ name: b.name, params: JSON.parse(b.buttonParamsJson) }))

function ctx(sock, extra = {}) {
  const replies = []
  return {
    replies,
    ryzu: sock, from: GROUP, msg: { key: { id: "M1", remoteJid: GROUP }, message: { conversation: ".menu" } },
    pushname: "Tester", prefix: ".", sender: USER, isGroup: true,
    funcs: { checkUser() {}, runtime: () => "1j" },
    reply: async (t) => { replies.push(t); return { key: { id: "REPLY" + replies.length } } },
    args: [], ...extra
  }
}

async function main() {
  global.rpg = {}
  console.log("🧪 Menu interaktif")

  await check(".menu kirim tombol Help, Kontak Owner, Lihat Semua Menu (pesan pendek)", async () => {
    const sock = makeSock()
    await menu.execute(ctx(sock))
    assert.strictEqual(sock.sent.length, 0, "tidak boleh kirim gambar/teks terpisah")
    assert.strictEqual(sock.relayed.length, 1)
    const r = sock.relayed[0]
    assert.strictEqual(r.opts.additionalNodes[0].tag, "biz", "node biz wajib supaya tombol tampil")
    const b = buttonsOf(r)
    assert.deepStrictEqual(b.map((x) => x.name), ["quick_reply", "quick_reply", "single_select"])
    assert.deepStrictEqual(b.map((x) => x.params.display_text || x.params.title), ["Help", "Kontak Owner", "Lihat Semua Menu"])
    assert.strictEqual(b[0].params.id, ".help")
    assert.strictEqual(b[1].params.id, ".owner")
    const rows = b[2].params.sections[0].rows
    assert.deepStrictEqual(rows.map((x) => x.id), menu.CATEGORIES.map((c) => `.menu ${c.key}`))
    const body = interactiveOf(r).body.text
    assert.ok(body.includes("Lihat Semua Menu"))
    assert.ok(!body.includes("RPG & Ekonomi"), "daftar kategori tidak ditulis di pesan .menu")
    assert.ok(body.split("\n").length <= 10, "pesan .menu harus pendek")
  })

  await check("balas angka ke pesan tombol → nomor sama dengan urutan di daftar", async () => {
    const sock = makeSock()
    await menu.execute(ctx(sock))
    const id = sock.relayed[0].opts.messageId
    assert.strictEqual(picker.pickByNumber(id, "1"), ".menu all")
    assert.strictEqual(picker.pickByNumber(id, "3"), ".menu games")
    assert.strictEqual(picker.pickByNumber(id, "99"), null)
    assert.strictEqual(picker.pickByNumber("TIDAKADA", "1"), null)
  })

  await check("tombol gagal dikirim → kartu teks + preview foto (bukan gambar)", async () => {
    const sock = makeSock({ relayFails: true })
    await menu.execute(ctx(sock))
    assert.strictEqual(sock.sent.length, 1)
    const c = sock.sent[0].content
    assert.ok(!c.image, "tidak boleh kirim pesan gambar")
    assert.ok(c.contextInfo.externalAdReply)
    assert.ok(c.text.includes("1. Semua Menu"))
    assert.ok(!c.text.includes("Lihat Semua Menu"), "teks tombol tidak ada di kartu cadangan")
    assert.strictEqual(picker.pickByNumber("SENT1", "2"), ".menu rpg")
  })

  await check("header foto = kartu lokasi dengan thumbnail (tanpa download)", async () => {
    const sock = makeSock()
    const thumb = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
    await sendInteractive(sock, GROUP, { body: "x", header: { title: "RyzuBot", thumbnail: thumb }, buttons: [btn.reply("a", ".a")] })
    const h = interactiveOf(sock.relayed[0]).header
    assert.strictEqual(h.hasMediaAttachment, true)
    assert.ok(Buffer.from(h.locationMessage.jpegThumbnail).equals(thumb))
    assert.ok(!h.imageMessage)
  })

  await check("pilih kategori → pesan pendek + tombol Pilih Menu (berlaku semua kategori)", async () => {
    for (const key of Object.keys(menu.MENU)) {
      const sock = makeSock()
      const c = ctx(sock, { args: [key] })
      await menu.execute(c)
      assert.strictEqual(c.replies.length, 0, `${key}: tidak boleh kirim teks panjang`)
      assert.strictEqual(sock.relayed.length, 1)
      const r = sock.relayed[0]
      assert.ok(interactiveOf(r).body.text.split("\n").length <= 8, `${key}: pesan harus pendek`)
      const b = buttonsOf(r)
      assert.deepStrictEqual(b.map((x) => [x.name, x.params.title]), [["single_select", "Pilih Menu"]])
      const ids = b[0].params.sections.flatMap((sec) => sec.rows.map((row) => row.id))
      assert.strictEqual(new Set(ids).size, ids.length, `${key}: id pilihan harus unik`)
    }
  })

  await check("Pilih Menu games: game langsung jalan, yang perlu isian tampilkan cara pakai", async () => {
    const sock = makeSock()
    await menu.execute(ctx(sock, { args: ["games"] }))
    const rows = buttonsOf(sock.relayed[0])[0].params.sections.flatMap((sec) => sec.rows)
    const byTitle = Object.fromEntries(rows.map((r) => [r.title, r.id]))
    assert.strictEqual(byTitle[".tebakgambar"], ".tebakgambar")
    assert.strictEqual(byTitle[".math"], ".math normal")
    assert.strictEqual(byTitle[".chess"], ".chess 1000")
    assert.strictEqual(byTitle[".tictactoe"], ".menu cara tictactoe @lawan")
    assert.strictEqual(byTitle[".ww start"], ".ww start")
    // kartu tombol tidak menampilkan nomor → angka tidak menjalankan apa pun
    assert.strictEqual(picker.pickByNumber(sock.relayed[0].opts.messageId, "1"), null)
  })

  await check("tombol kategori gagal → daftar bernomor yang bisa dibalas angka", async () => {
    const c = ctx(makeSock({ relayFails: true }), { args: ["games"] })
    await menu.execute(c)
    assert.strictEqual(c.replies.length, 1)
    assert.ok(c.replies[0].includes("1. .tebakgambar"), c.replies[0].slice(0, 200))
    assert.ok(c.replies[0].includes("Balas pesan ini dengan nomornya"))
    assert.strictEqual(picker.pickByNumber("REPLY1", "1"), ".tebakgambar")
  })

  await check("alias tanpa isian ikut isian bersama (addmoney / setmoney @tag <jumlah>), owner tidak langsung jalan", async () => {
    const rows = menu.buildPickerSections("admin", ".").flatMap((sec) => sec.rows)
    const byTitle = Object.fromEntries(rows.map((r) => [r.title, r.id]))
    assert.strictEqual(byTitle[".addmoney"], ".menu cara addmoney @tag <jumlah>")
    assert.strictEqual(byTitle[".setmoney"], ".menu cara setmoney @tag <jumlah>")
    assert.ok(byTitle[".addexp"].startsWith(".menu cara addexp "))
    assert.ok(byTitle[".addlevel"].startsWith(".menu cara addlevel "))
    assert.ok(byTitle[".listpremium"].startsWith(".menu cara "))
    const rpg = Object.fromEntries(menu.buildPickerSections("rpg", ".").flatMap((sec) => sec.rows).map((r) => [r.title, r.id]))
    assert.strictEqual(rpg[".unregister"], ".menu cara unregister", "hapus akun tidak boleh jalan dari satu ketukan")
    const c = ctx(makeSock(), { args: ["cara", "addmoney", "@tag", "<jumlah>"] })
    await menu.execute(c)
    assert.ok(c.replies[0].includes("Ketik: .addmoney @tag <jumlah>"), c.replies[0])
  })

  await check("cadangan teks tetap memuat info (peluang gacha), cara pakai cukup nama perintah", async () => {
    const c = ctx(makeSock({ relayFails: true }), { args: ["gacha"] })
    await menu.execute(c)
    assert.ok(c.replies[0].includes("Legendary 5%"), c.replies[0])
    const c2 = ctx(makeSock(), { args: ["cara", "craft"] })
    await menu.execute(c2)
    assert.ok(c2.replies[0].includes("Ketik: .craft <sword|armor|rod>"), c2.replies[0])
  })

  await check("perintah yang butuh media/balasan tidak langsung jalan dari tombol", async () => {
    const all = Object.keys(menu.MENU).flatMap((k) => menu.buildPickerSections(k, ".").flatMap((sec) => sec.rows))
    const byTitle = Object.fromEntries(all.map((r) => [r.title, r.id]))
    for (const t of [".sticker", ".s", ".toimg", ".remini", ".del"]) assert.ok(byTitle[t].startsWith(".menu cara "), t)
    const c = ctx(makeSock(), { args: ["cara", "remini"] })
    await menu.execute(c)
    assert.ok(c.replies[0].includes("balas foto"), c.replies[0])
  })

  await check(".menu cara <perintah> → cara pakai singkat", async () => {
    const c = ctx(makeSock(), { args: ["cara", "craft", "<sword|armor|rod>"] })
    await menu.execute(c)
    assert.ok(c.replies[0].includes("Ketik: .craft <sword|armor|rod>") && c.replies[0].includes("buat equipment"))
  })

  await check("Semua Menu → satu daftar Pilih Menu berisi semua perintah", async () => {
    const sock = makeSock()
    await menu.execute(ctx(sock))
    const rows = buttonsOf(sock.relayed[0])[2].params.sections[0].rows
    assert.strictEqual(rows[0].id, ".menu all")
    const s2 = makeSock()
    const c = ctx(s2, { args: ["all"] })
    await menu.execute(c)
    assert.strictEqual(c.replies.length, 0, "tidak kirim teks panjang")
    const r = s2.relayed[0]
    assert.ok(interactiveOf(r).body.text.includes("SEMUA MENU"))
    const b = buttonsOf(r)
    assert.deepStrictEqual(b.map((x) => [x.name, x.params.title]), [["single_select", "Pilih Menu"]])
    const secs = b[0].params.sections
    assert.deepStrictEqual(secs.map((x) => x.title), Object.keys(menu.MENU).map((k) => menu.MENU[k].title))
    const ids = secs.flatMap((x) => x.rows.map((row) => row.id))
    assert.strictEqual(new Set(ids).size, ids.length, "id unik")
    for (const id of [".tebakgambar", ".menu cara craft <sword|armor|rod>", ".gacha"]) assert.ok(ids.includes(id), id)
    // cadangan teks: bernomor & bisa dibalas angka
    const c2 = ctx(makeSock({ relayFails: true }), { args: ["all"] })
    await menu.execute(c2)
    assert.ok(c2.replies[0].includes("SEMUA MENU") && c2.replies[0].includes("1. "))
  })

  await check(".menu 3 (angka) sama dengan .menu games", async () => {
    const sock = makeSock()
    await menu.execute(ctx(sock, { args: ["3"] }))
    assert.ok(interactiveOf(sock.relayed[0]).body.text.includes("GAMES"))
  })

  await check("semua perintah yang ditulis di menu benar-benar ada", async () => {
    const names = new Set()
    for (const f of fs.readdirSync(path.join(ROOT, "database", "commands"))) {
      if (!f.endsWith(".js")) continue
      const c = require(path.join(ROOT, "database", "commands", f))
      if (c?.name) names.add(c.name)
      for (const a of c?.alias || []) names.add(a)
    }
    const missing = []
    for (const m of Object.values(menu.MENU)) {
      for (const [, rows] of m.sections) {
        for (const [cmd] of rows) {
          if (!cmd || cmd.startsWith("seberapa<")) continue
          for (const part of cmd.split(" / ")) if (!names.has(part.split(" ")[0])) missing.push(part)
        }
      }
    }
    assert.deepStrictEqual(missing, [])
    for (const k of Object.keys(menu.MENU).concat("all")) assert.ok(menu.getSubMenuText(k, ".").includes("Ketik .menu untuk kembali"))
  })

  await check("Kontak Owner kirim kartu kontak Rayhand", async () => {
    const owner = require(path.join(ROOT, "database", "commands", "owner"))
    const sock = makeSock()
    await owner.execute({ ryzu: sock, from: GROUP, msg: { key: { id: "M", remoteJid: GROUP } } })
    const c = sock.sent[0].content.contacts
    assert.strictEqual(c.displayName, "Rayhand")
    assert.ok(/FN:Rayhand/.test(c.contacts[0].vcard) && /waid=628971614687/.test(c.contacts[0].vcard))
  })

  await check("Help membalas panduan", async () => {
    const help = require(path.join(ROOT, "database", "commands", "help"))
    let out = ""
    await help.execute({ reply: (t) => { out = t }, prefix: ".", pushname: "Tester" })
    assert.ok(out.includes("PANDUAN") && out.includes(".menu") && out.includes(".owner"))
  })

  await check("foto bot dikecilkan jadi thumbnail kecil (ffmpeg)", async () => {
    const { _resizeWithFfmpeg } = require(path.join(ROOT, "lib", "botThumb"))
    const out = await _resizeWithFfmpeg(fs.readFileSync(path.join(ROOT, "database", "image", "flins.jpg")))
    assert.ok(out[0] === 0xff && out[1] === 0xd8, "hasil JPEG")
    assert.ok(out.length < 60 * 1024)
  })

  await check("MENU_STYLE=text → tanpa tombol, kartu teks", async () => {
    process.env.MENU_STYLE = "text"
    try {
      const sock = makeSock()
      await menu.execute(ctx(sock))
      assert.strictEqual(sock.relayed.length, 0)
      assert.ok(sock.sent[0].content.text.includes("1. Semua Menu"))
    } finally {
      process.env.MENU_STYLE = "buttons"
    }
  })

  await check("pilihan dari daftar (respon native flow) dijalankan ryzu.js", async () => {
    // Jalankan ryzu.js di proses terpisah dengan folder kerja sementara dan
    // tanpa MongoDB, supaya tes tidak pernah menyentuh database asli.
    const os = require("os")
    const { spawnSync } = require("child_process")
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-menu-"))
    const realDb = path.join(ROOT, "database", "userRPG.json")
    const stamp = () => (fs.existsSync(realDb) ? String(fs.statSync(realDb).mtimeMs) : "none")
    const before = stamp()
    try {
      const r = spawnSync(process.execPath, [__filename, "--integration"], {
        cwd: tmp,
        env: { ...process.env, MONGO_URI: "", SMOKE_TEST: "1", MENU_STYLE: "buttons", NODE_PATH: path.join(ROOT, "node_modules") },
        encoding: "utf8",
        timeout: 60000
      })
      const out = (r.stdout || "") + (r.stderr || "")
      assert.ok(out.includes("INTEGRATION_OK"), `proses integrasi gagal:\n${out.slice(-1500)}`)
      assert.strictEqual(stamp(), before, "database/userRPG.json asli tidak boleh berubah")
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  console.log(`\n${process.exitCode ? "❌ Ada yang gagal" : "✅ Semua lulus"} (${passed} lulus)`)
  process.exit(process.exitCode || 0)
}

async function integration() {
  // Dipanggil dari proses anak (cwd = folder sementara, tanpa MongoDB)
  global.rpg = {}
  const handler = require(path.join(ROOT, "ryzu.js"))
  // Tunggu init() ryzu.js selesai (data user & command dimuat), gagal kalau tidak
  const ok = await Promise.race([handler.ready, new Promise((r) => setTimeout(() => r("timeout"), 30000))])
  if (ok !== true) throw new Error(`init ryzu.js tidak selesai: ${ok}`)
  const sock = makeSock()
  sock.groupMetadata = async () => ({ id: GROUP, subject: "Tes", participants: [{ id: BOT, admin: "admin" }, { id: USER }] })
  const full = new Proxy(sock, { get: (t, p) => (p in t ? t[p] : (p === "then" || typeof p === "symbol") ? undefined : async () => {}) })
  await handler(full, {
    type: "notify",
    messages: [{
      key: { id: "RESP1", remoteJid: GROUP, participant: USER, fromMe: false },
      pushName: "Tester",
      messageTimestamp: Math.floor(Date.now() / 1000),
      message: { interactiveResponseMessage: { nativeFlowResponseMessage: { name: "single_select", paramsJson: JSON.stringify({ id: ".menu games" }) } } }
    }]
  })
  assert.strictEqual(sock.relayed.length, 1, "tombol Pilih Menu terkirim")
  assert.ok(interactiveOf(sock.relayed[0]).body.text.includes("GAMES"), "kategori games")

  let n = 0
  const { _reset: resetLimit } = require(path.join(ROOT, "lib", "rateLimit"))
  const send = (message) => resetLimit() || handler(full, { type: "notify", messages: [{
    key: { id: "IN" + (++n), remoteJid: GROUP, participant: USER, fromMe: false },
    pushName: "Tester", messageTimestamp: Math.floor(Date.now() / 1000), message
  }] })
  // Tombol Help/Kontak Owner (quick_reply) → id dijalankan
  await send({ interactiveResponseMessage: { nativeFlowResponseMessage: { name: "quick_reply", paramsJson: JSON.stringify({ id: ".owner" }) } } })
  assert.ok(sock.sent.some((x) => x.content.contacts), "Kontak Owner kirim kontak")
  // Klik tombol yang sampai sebagai teks label → tetap jalan setelah .menu
  await send({ conversation: ".menu" })
  sock.sent.length = 0
  await send({ conversation: "Help" })
  assert.ok(sock.sent.some((x) => String(x.content.text || "").includes("PANDUAN")), "Help kirim panduan")
  sock.sent.length = 0
  await send({ conversation: "Kontak Owner" })
  assert.ok(sock.sent.some((x) => x.content.contacts), "teks Kontak Owner kirim kontak")
  // Tombol model lama
  sock.sent.length = 0
  await send({ buttonsResponseMessage: { selectedButtonId: ".help", selectedDisplayText: "Help" } })
  assert.ok(sock.sent.some((x) => String(x.content.text || "").includes("PANDUAN")), "buttonsResponse pakai id")
  console.log("INTEGRATION_OK")
  process.exit(0)
}

if (process.argv.includes("--integration")) {
  integration().catch((e) => { console.error(e.stack || e); process.exit(1) })
} else {
  main()
}
