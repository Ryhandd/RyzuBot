/**
 * Tes perilaku fitur (offline, tanpa WhatsApp): pesan masuk lewat ryzu.js dengan
 * socket palsu, lalu balasannya diperiksa. ffmpeg dipakai sungguhan.
 *
 * Jalankan: node test/test_fitur.js
 */
"use strict"

const assert = require("assert")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawnSync } = require("child_process")

process.env.YTDLP_DISABLE = "1"
const ROOT = path.join(__dirname, "..")
const lib = (n) => require(path.join(ROOT, "lib", n))
const { FFMPEG_BIN, probe } = lib("ffmpeg")

const axios = require("axios")
axios.defaults.adapter = () => Promise.reject(new Error("offline"))

// Unduhan media WhatsApp diganti isi buffer ini
let mediaBuffer = Buffer.alloc(0)
const baileysPath = require.resolve("@whiskeysockets/baileys")
const baileys = require(baileysPath)
require.cache[baileysPath].exports = new Proxy(baileys, {
  get: (t, p) => p === "downloadContentFromMessage"
    ? async () => (async function* () { yield mediaBuffer })()
    : t[p]
})

const BOT = "6281111111111@s.whatsapp.net"
const OWNER = "6282222222222@s.whatsapp.net"
const P = ["3", "4", "5", "6"].map((d) => `628${d.repeat(10)}@s.whatsapp.net`)
const GROUP = "120363000000000000@g.us"

let passed = 0, failed = 0
async function t(name, fn) {
  try { await fn(); passed++; console.log(`  ✅ ${name}`) }
  catch (e) { failed++; console.log(`  ❌ ${name}\n     ${e.stack || e.message}`) }
}

function ffmpeg(args) {
  const r = spawnSync(FFMPEG_BIN, ["-loglevel", "error", ...args], { maxBuffer: 1 << 26 })
  assert.strictEqual(r.status, 0, String(r.stderr))
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-fitur-"))
  process.chdir(tmp)
  fs.mkdirSync("database")
  fs.copyFileSync(path.join(ROOT, "database", "games.js"), path.join(tmp, "database", "games.js"))
  Object.assign(process.env, { OWNER_NUMBERS: "6282222222222", NOTIFY_OWNER_ERRORS: "false", MONGO_URI: "", BETABOTZ_KEY: "", BETA_KEY: "" })

  const handler = require(path.join(ROOT, "ryzu.js"))
  await handler.ready
  const { _reset } = lib("rateLimit")
  const sent = []
  const sock = {
    user: { id: BOT }, ev: { on() {}, off() {} },
    groupMetadata: async () => ({ id: GROUP, subject: "Tes", participants: [{ id: BOT, admin: "admin" }, ...[OWNER, ...P].map((id) => ({ id, admin: null }))] }),
    sendMessage: async (to, content, opts) => { sent.push({ to, ...content, opts }); return { key: { id: "S" + n + "_" + sent.length, remoteJid: to, fromMe: true }, message: {} } },
    profilePictureUrl: async () => { throw new Error("offline") },
    sendPresenceUpdate: async () => {}, readMessages: async () => {}, relayMessage: async () => "R"
  }
  let n = 0
  handler.bindEvents?.(sock)
  const send = async (text, { from = P[0], chat = GROUP, message, ctx } = {}) => {
    _reset(); sent.length = 0
    await handler(sock, { type: "notify", messages: [{
      key: { id: "IN" + (++n), remoteJid: chat, participant: chat === GROUP ? from : undefined, fromMe: false }, pushName: "Tes",
      message: message || { extendedTextMessage: { text, contextInfo: ctx || {} } }
    }] })
    return said()
  }
  const said = () => sent.map((s) => s.text || s.caption || "").join("\n")
  const pm = (text, from) => send(text, { from, chat: from })
  const last = (key) => sent.filter((s) => s[key]).pop()
  for (const id of [OWNER, ...P]) {
    handler.funcs?.checkUser?.(id)
    await send(".ping", { from: id })
    Object.assign(global.rpg[id], { registered: true, name: "Tes", limit: 1000, money: 1e6 })
  }

  console.log("\n[1] .tomp3")
  ffmpeg(["-f", "lavfi", "-i", "testsrc=d=2:s=160x120", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", "-y", "suara.mp4"])
  ffmpeg(["-f", "lavfi", "-i", "testsrc=d=1:s=160x120", "-pix_fmt", "yuv420p", "-y", "bisu.mp4"])
  const video = fs.readFileSync("suara.mp4")
  const isMp3 = async () => {
    const out = last("audio")
    assert.ok(out, "tidak ada audio: " + said())
    assert.strictEqual(out.mimetype, "audio/mpeg")
    fs.writeFileSync("hasil.mp3", out.audio)
    const info = await probe("hasil.mp3")
    assert.ok(info.hasAudio && !info.hasVideo && Math.abs(info.duration - 2) < 0.3, JSON.stringify(info))
  }
  await t("video dengan caption .tomp3", async () => {
    mediaBuffer = video
    await send("", { message: { videoMessage: { caption: ".tomp3", mimetype: "video/mp4" } } })
    await isMp3()
  })
  await t("membalas video dengan .tomp3 (grup, chat pribadi, pesan sementara)", async () => {
    const ctx = { stanzaId: "V", participant: P[1], quotedMessage: { videoMessage: { mimetype: "video/mp4" } } }
    await send(".tomp3", { ctx }); await isMp3()
    await send(".tomp3", { ctx, chat: P[0] }); await isMp3()
    await send("", { message: { ephemeralMessage: { message: { extendedTextMessage: { text: ".tomp3", contextInfo: ctx } } } } }); await isMp3()
  })
  await t("video yang dikirim sebagai dokumen", async () => {
    await send(".tomp3", { ctx: { stanzaId: "V", participant: P[1], quotedMessage: { documentMessage: { mimetype: "video/mp4", fileName: "a.mp4" } } } })
    await isMp3()
  })
  await t("tanpa video, video bisu, dan file rusak → pesan yang jelas", async () => {
    assert.match(await send(".tomp3"), /Kirim video/)
    const ctx = { stanzaId: "V", participant: P[1], quotedMessage: { videoMessage: {} } }
    mediaBuffer = fs.readFileSync("bisu.mp4")
    assert.match(await send(".tomp3", { ctx }), /tidak punya suara/)
    mediaBuffer = Buffer.from("bukan video")
    assert.match(await send(".tomp3", { ctx }), /Gagal mengubah/)
    assert.ok(!last("audio"))
  })

  console.log("\n[2] Game")
  await t("tekateki bisa dijawab", async () => {
    await send(".tekateki")
    const id = sock.game?.[GROUP]?.tekateki?.id || global.gameRooms.game[GROUP].tekateki.id
    const game = global.gameRooms.game[GROUP].tekateki
    const before = global.rpg[P[0]].money
    await send(game.jawaban_asli, { ctx: { stanzaId: id, participant: BOT, quotedMessage: { conversation: "x" } } })
    assert.ok(global.rpg[P[0]].money > before, said())
    assert.ok(!global.gameRooms.game[GROUP]?.tekateki)
  })
  await t("suit: tantang, terima, pilih di chat pribadi, hasil di grup", async () => {
    await send(".suit", { ctx: { mentionedJid: [P[1]] } })
    assert.match(await send(".suit acc", { from: P[1] }), /SUIT DIMULAI/)
    assert.match(await pm("batu", P[0]), /Kamu memilih/)
    await pm("gunting", P[1])
    const res = sent.find((s) => s.to === GROUP)
    assert.match(res.text, new RegExp(`@${P[0].split("@")[0]} MENANG`))
    assert.ok(!global.suit[GROUP])
  })
  await t("catur melawan teman: giliran, langkah ilegal, skakmat", async () => {
    await send(".chess", { ctx: { mentionedJid: [P[1]] } })
    const g = global.chessGames[GROUP]
    assert.ok(g, said())
    const [w, b] = [g.white, g.black]
    await send("f3", { from: w }); await send("e5", { from: b }); await send("g4", { from: w })
    assert.match(await send("Qh4", { from: b }), /mat/i)
    assert.ok(!global.chessGames[GROUP])
  })
  await t("werewolf: satu game penuh sampai ada pemenang", async () => {
    for (const [i, p] of P.entries()) assert.match(await send(`.ww join Pemain${"ABCD"[i]}`, { from: p }), /Berhasil join/)
    assert.match(await send(".ww start"), /GAME DIMULAI/)
    const room = global.gameRooms.werewolf[GROUP]
    assert.strictEqual(sent.filter((s) => P.includes(s.to)).length, 4, "role dikirim ke tiap pemain")
    const by = (r) => room.player.filter((p) => p.role === r)
    const [wolf] = by("WEREWOLF")
    assert.ok(wolf, JSON.stringify(room.player))
    const num = (p) => room.player.indexOf(p) + 1
    const victim = room.player.find((p) => p.role !== "WEREWOLF")

    assert.match(await send(".ww next"), /FASE VOTING/)
    // seri 1-1 → tidak ada yang keluar
    for (const p of room.player) await send(`.ww vote ${p === wolf ? num(victim) : p === victim ? num(wolf) : num(p)}`, { from: p.id })
    assert.match(said(), /Tidak ada yang dieliminasi[\s\S]*FASE MALAM/)
    assert.match(await send(`.ww kill ${num(victim)}`, { from: wolf.id }), /chat pribadi/, "kill di grup ditolak")
    assert.match(await pm(`.ww kill ${num(wolf)}`, wolf.id), /sesama/)

    let log = await pm(`.ww kill ${num(victim)}`, wolf.id)
    assert.match(log, /Target malam ini/)
    for (const g of by("GUARDIAN")) log += await pm(`.ww protect ${num(victim)}`, g.id)
    for (const s of by("SEER")) log += await pm(`.ww ramal ${wolf.nickname}`, s.id)
    assert.match(log, /HARI KE-2/)
    assert.strictEqual(victim.alive, by("GUARDIAN").length > 0)

    await send(".ww next", { from: wolf.id })
    for (const p of room.player.filter((x) => x.alive)) await send(p === wolf ? `.ww vote ${num(p)}` : ".ww vote", { from: p.id, ctx: p === wolf ? {} : { mentionedJid: [wolf.id] } })
    assert.match(said(), /Warga menang/)
    assert.ok(!global.gameRooms.werewolf[GROUP])
  })
  await t("werewolf menang saat jumlahnya sama dengan warga", async () => {
    for (const [i, p] of P.entries()) await send(`.ww join Pemain${"ABCD"[i]}`, { from: p })
    await send(".ww start")
    const room = global.gameRooms.werewolf[GROUP]
    const wolf = room.player.find((p) => p.role === "WEREWOLF")
    const others = room.player.filter((p) => p !== wolf)
    others[0].alive = false
    await send(".ww next", { from: wolf.id })
    for (const p of room.player.filter((x) => x.alive)) await send(`.ww vote ${room.player.indexOf(others[1]) + 1}`, { from: p.id })
    assert.match(said(), /Werewolf menang/)
  })
  await t("werewolf: perintah tanpa room tidak crash", async () => {
    for (const c of ["out", "reset", "next", "cektim", "vote 1", "kill 1", "start"]) assert.match(await send(`.ww ${c}`), /❌|🤫/, c)
  })

  console.log("\n[3] RPG")
  await t("item gacha berefek, item lama diaktifkan sekali saja", () => {
    const { applyGachaItem, migrateGachaItems } = lib("inventory")
    const u = { inventory: [{ id: "potion" }, { id: "potion" }] }
    migrateGachaItems(u); migrateGachaItems(u)
    assert.strictEqual(u.potion, 2)
    assert.strictEqual(u.inventory.length, 0)
    applyGachaItem(u, { id: "potion" })
    assert.strictEqual(u.potion, 3)
  })
  await t("gear rusak (durability 0) tidak pulih sendiri", async () => {
    global.rpg[P[0]].sword = "iron"
    global.rpg[P[0]].durability.sword = 0
    await send(".ping")
    assert.strictEqual(global.rpg[P[0]].durability.sword, 0)
  })

  console.log("\n[4] Alat")
  await t("calc dan biner", async () => {
    assert.match(await send(".calc (2+3)x4"), /= 20/)
    assert.match(await send(".calc 2^3"), /= 8/)
    assert.match(await send(".calc 2a3"), /❌/)
    assert.match(await send(".biner 01101000 01101001"), /hi/)
  })
  await t("translate: format kode|teks, kode teks, dan balasan", () => {
    const { parseInput } = require(path.join(ROOT, "database/commands/translate.js"))
    assert.deepStrictEqual(parseInput("en|halo dunia", ""), { target: "en", text: "halo dunia" })
    assert.deepStrictEqual(parseInput("en halo dunia", ""), { target: "en", text: "halo dunia" })
    assert.deepStrictEqual(parseInput("halo dunia", ""), { target: null, text: "halo dunia" })
    assert.deepStrictEqual(parseInput("en", "halo"), { target: "en", text: "halo" })
  })
  await t(".id dengan game dan ID tidak crash", async () => {
    assert.match(await send(".id ff 12345"), /Sedang mengecek ID \*12345\*/)
  })
  await t(".quote mengirim kutipan, bukan kode QR", async () => {
    await send(".quote")
    assert.ok(said().length > 10 && !last("image"))
  })
  await t(".hd tanpa API key: resolusi naik 2x", async () => {
    ffmpeg(["-f", "lavfi", "-i", "testsrc=s=101x75", "-frames:v", "1", "-y", "a.jpg"])
    mediaBuffer = fs.readFileSync("a.jpg")
    await send("", { message: { imageMessage: { caption: ".hd" } } })
    fs.writeFileSync("hd.jpg", last("image").image)
    const info = await probe("hd.jpg")
    assert.deepStrictEqual([info.width, info.height], [202, 150])
  })
  await t(".qc mengirim stiker", async () => {
    await send(".qc halo 100% 'aman'")
    assert.ok(last("sticker")?.sticker.length > 500, said())
  })
  await t(".keanu: SVG jadi JPEG sesuai ukuran", async () => {
    const { svgToJpeg } = require(path.join(ROOT, "database/commands/keanu.js"))
    const jpg = fs.readFileSync("a.jpg").toString("base64")
    fs.writeFileSync("k.jpg", await svgToJpeg(`<svg><image xlink:href="data:image/jpeg;base64,${jpg}"/></svg>`, 201, 300, true))
    const info = await probe("k.jpg")
    assert.deepStrictEqual([info.width, info.height], [201, 300])
  })
  await t(".toimg untuk stiker animasi", async () => {
    ffmpeg(["-f", "lavfi", "-i", "testsrc=d=1:s=128x128:r=5", "-loop", "0", "-y", "s.webp"])
    mediaBuffer = fs.readFileSync("s.webp")
    await send(".toimg", { ctx: { stanzaId: "X", participant: P[1], quotedMessage: { stickerMessage: { isAnimated: true } } } })
    assert.ok(last("image"), said())
  })

  process.chdir(ROOT)
  // Di Windows file SQLite masih terbuka, jadi folder sementara boleh tertinggal
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (_) {}
  console.log(`\nHasil: ${passed} lolos, ${failed} gagal`)
  process.exit(failed ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
