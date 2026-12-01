/**
 * Test downloader (.tt / .play / .ytmp3 / .ytmp4 / .spotify) dengan API palsu.
 * Tidak butuh internet: semua request axios dijawab oleh router di bawah,
 * sehingga alur fallback antar-provider & format file yang dikirim bisa dicek.
 *
 * Jalankan: npm run test:dl
 */

"use strict"

process.env.YTDLP_DISABLE = "1"
delete process.env.ONEPUNYA_KEY
delete process.env.BETABOTZ_KEY
delete process.env.BETA_KEY

const assert = require("assert")
const fs = require("fs")
const os = require("os")
const path = require("path")
const Module = require("module")
const { spawnSync } = require("child_process")
const axios = require("axios")
const FFMPEG = require("ffmpeg-static")

// ─── Media contoh (dibuat dengan ffmpeg) ───────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-dl-"))
// Fixture selalu dibersihkan, termasuk bila pembuatan fixture gagal
process.on("exit", () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (_) {} })
function gen(name, args) {
  const out = path.join(tmp, name)
  const r = spawnSync(FFMPEG, ["-y", "-loglevel", "error", ...args, out])
  if (r.status !== 0) throw new Error("ffmpeg gagal membuat " + name + ": " + r.stderr)
  return fs.readFileSync(out)
}
const MP4 = gen("v.mp4", ["-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-f", "lavfi", "-i", "sine=f=440:d=1", "-shortest", "-c:v", "libx264", "-c:a", "aac"])
const M4A = gen("a.m4a", ["-f", "lavfi", "-i", "sine=f=440:d=1", "-c:a", "aac"])
const MP3 = gen("a.mp3", ["-f", "lavfi", "-i", "sine=f=440:d=1", "-c:a", "libmp3lame"])
const MP2 = gen("a.mp2", ["-f", "lavfi", "-i", "sine=f=440:d=1", "-c:a", "mp2"])
const AAC_ID3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]), gen("a.aac", ["-f", "lavfi", "-i", "sine=f=440:d=1", "-c:a", "aac", "-f", "adts"])])
const JPG = gen("i.jpg", ["-f", "lavfi", "-i", "color=c=blue:s=32x32:d=1", "-frames:v", "1"])

// ─── Router axios palsu ────────────────────────────────────────────────────
let routes = []
const calls = []
function route(match, handler) { routes.push({ match, handler }) }
function resetRoutes() { routes = []; calls.length = 0 }
const ok = (data, headers = {}) => ({ status: 200, data, headers })

axios.defaults.adapter = async (config) => {
  let url = config.url
  if (config.params) url += (url.includes("?") ? "&" : "?") + new URLSearchParams(config.params).toString()
  calls.push(url)
  const r = routes.find((x) => (typeof x.match === "string" ? url.includes(x.match) : x.match.test(url)))
  if (!r) {
    const e = new Error("tidak ada route: " + url)
    e.code = "ENOTFOUND"
    throw e
  }
  const res = await r.handler(url, config)
  if (res instanceof Error) throw res
  const out = { config, request: {}, statusText: "OK", headers: {}, ...res }
  if (out.status >= 400) {
    const e = new Error("Request failed with status code " + out.status)
    e.response = out
    throw e
  }
  return out
}

// yt-search palsu
const searches = []
const _load = Module._load
Module._load = function (req) {
  if (req === "yt-search") {
    return async (q) => {
      searches.push(q)
      if (q && typeof q === "object" && q.videoId) return { title: "Lagu Tes", url: `https://youtube.com/watch?v=${q.videoId}`, videoId: q.videoId, seconds: 200, timestamp: "3:20" }
      if (/tidakada/.test(q)) return { videos: [] }
      return { videos: [{ title: "Kokoronashi", url: "https://youtube.com/watch?v=AAAAAAAAAAA", videoId: "AAAAAAAAAAA", seconds: 250, timestamp: "4:10" }] }
    }
  }
  return _load.apply(this, arguments)
}

const tiktok = require("../database/commands/tiktok.js")
const play = require("../database/commands/play.js")
const spotify = require("../database/commands/spotify.js")
const { parseYoutubeUrl, isMp3 } = require("../lib/youtube.js")

// ─── ctx palsu ─────────────────────────────────────────────────────────────
function makeCtx(command, q, extra = {}) {
  const sent = []
  const replies = []
  const ryzu = { sendMessage: async (jid, content) => { sent.push(content); return { key: { id: "X" } } } }
  return {
    sent, replies,
    ctx: { ryzu, from: "1@s.whatsapp.net", msg: { key: {} }, command, q, args: q.split(" "), reply: async (t) => { replies.push(String(t)) }, ...extra }
  }
}

let passed = 0, failed = 0
async function test(name, fn) {
  resetRoutes()
  const log = console.log, warn = console.warn, err = console.error
  console.log = console.warn = console.error = () => {}
  try {
    await fn()
    console.log = log; console.warn = warn; console.error = err
    console.log("  ✅", name); passed++
  } catch (e) {
    console.log = log; console.warn = warn; console.error = err
    console.log("  ❌", name, "\n     ", e.message); failed++
  }
}

const TT = "https://vt.tiktok.com/ZSabc123/"

async function main() {
  console.log("\n🎵 TikTok (.tt)")

  await test("tanpa link → pesan cara pakai", async () => {
    const { ctx, replies, sent } = makeCtx("tt", "")
    await tiktok.execute(ctx)
    assert.match(replies[0], /Masukkan link TikTok/)
    assert.equal(sent.length, 0)
  })

  await test("tikwm sukses → kirim video (buffer mp4)", async () => {
    route("tikwm.com/api", () => ok({ code: 0, data: { title: "Halo", author: { nickname: "budi" }, play: "/video/media/play/1.mp4" } }))
    route("tikwm.com/video/media/play/1.mp4", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.equal(sent.length, 1)
    assert.ok(Buffer.isBuffer(sent[0].video))
    assert.equal(sent[0].mimetype, "video/mp4")
    assert.match(sent[0].caption, /budi/)
  })

  await test("link diambil dari teks yang di-reply", async () => {
    route("tikwm.com/api", () => ok({ code: 0, data: { title: "x", play: "https://cdn.test/v.mp4" } }))
    route("cdn.test/v.mp4", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("tt", "", { quoted: { conversation: `cek ini ${TT}` } })
    await tiktok.execute(ctx)
    assert.ok(sent[0]?.video)
  })

  await test("slideshow foto → semua gambar + audio", async () => {
    route("tikwm.com/api", () => ok({ code: 0, data: { title: "foto", images: ["https://cdn.test/1.jpg", "https://cdn.test/2.jpg"], music: "https://cdn.test/m.mp3" } }))
    route(/cdn\.test\/\d\.jpg/, () => ok(JPG, { "content-type": "image/jpeg" }))
    route("cdn.test/m.mp3", () => ok(MP3, { "content-type": "audio/mpeg" }))
    const { ctx, sent } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.equal(sent.filter((s) => s.image).length, 2)
    assert.equal(sent.filter((s) => s.audio).length, 1)
    assert.equal(sent.find((s) => s.audio).mimetype, "audio/mpeg")
  })

  await test("slideshow: foto ke-2 gagal dikirim → tidak ulang dari awal / tidak dobel", async () => {
    route("tikwm.com/api", () => ok({ code: 0, data: { images: ["https://cdn.test/1.jpg", "https://cdn.test/2.jpg", "https://cdn.test/3.jpg"] } }))
    route("api/d/tiktok/v2", () => ok({ status: true, data: { images: ["https://cdn.test/1.jpg", "https://cdn.test/2.jpg", "https://cdn.test/3.jpg"] } }))
    route(/cdn\.test\/\d\.jpg/, () => ok(JPG, { "content-type": "image/jpeg" }))
    const { ctx, sent, replies } = makeCtx("tt", TT)
    let n = 0
    ctx.ryzu.sendMessage = async (jid, content) => { if (content.image && ++n === 2) throw new Error("socket closed"); sent.push(content) }
    await tiktok.execute(ctx)
    assert.equal(sent.filter((s) => s.image).length, 1)
    assert.match(replies[replies.length - 1], /1 dari 3/)
  })

  await test("siputzx v2: link HD mati → pakai link standar; images [null] → video", async () => {
    route("tikwm.com/api", () => ok({ code: -1 }))
    route("api/d/tiktok/v2", () => ok({ status: true, data: { images: [null], no_watermark_link_hd: "https://hd.test/v.mp4", no_watermark_link: "https://sd.test/v.mp4" } }))
    route("hd.test", () => ({ status: 404, data: "" }))
    route("sd.test", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.ok(sent[0]?.video, "video standar tidak terkirim")
  })

  await test("tikwm error → fallback siputzx v2", async () => {
    route("tikwm.com/api", () => ok({ code: -1, msg: "Url parsing is failed!" }))
    route("api/d/tiktok/v2", () => ok({ status: true, data: { text: "v2", no_watermark_link: "https://cdn2.test/v.mp4" } }))
    route("cdn2.test/v.mp4", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.ok(sent[0]?.video)
  })

  await test("link media tikwm mati (HTML) → lanjut provider berikutnya", async () => {
    route("tikwm.com/api", () => ok({ code: 0, data: { play: "https://dead.test/v.mp4" } }))
    route("dead.test", () => ok(Buffer.from("<html>blocked</html>"), { "content-type": "text/html" }))
    route("api/d/tiktok/v2", () => ({ status: 500, data: {} }))
    route("api/d/tiktok?", () => ok({ status: true, data: { no_watermark: "https://cdn3.test/v.mp4" } }))
    route("cdn3.test", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.equal(sent.length, 1)
    assert.ok(sent[0].video)
  })

  await test("semua provider gagal → pesan error rapi, tidak crash", async () => {
    const { ctx, sent, replies } = makeCtx("tt", TT)
    await tiktok.execute(ctx)
    assert.equal(sent.length, 0)
    assert.match(replies[replies.length - 1], /Gagal mendownload TikTok/)
  })

  console.log("\n▶️  YouTube (.play / .ytmp3 / .ytmp4)")

  await test("parseYoutubeUrl: watch, youtu.be, shorts, music", async () => {
    assert.equal(parseYoutubeUrl("https://youtu.be/dQw4w9WgXcQ?si=x").id, "dQw4w9WgXcQ")
    assert.equal(parseYoutubeUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ").id, "dQw4w9WgXcQ")
    assert.equal(parseYoutubeUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=1").id, "dQw4w9WgXcQ")
    assert.equal(parseYoutubeUrl("https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ").id, "dQw4w9WgXcQ")
    assert.equal(parseYoutubeUrl("kokoronashi"), null)
  })

  await test("isMp3 mengenali mp3 & menolak m4a/mp4/mp2/aac+ID3", async () => {
    assert.ok(isMp3(MP3))
    assert.ok(!isMp3(M4A))
    assert.ok(!isMp3(MP4))
    assert.ok(!isMp3(MP2), "MPEG Layer II dianggap mp3")
    assert.ok(!isMp3(AAC_ID3), "AAC dengan tag ID3 dianggap mp3")
    assert.ok(!isMp3(Buffer.from([0xff, 0xfb, 0x90, 0x00])), "header saja dianggap mp3")
    assert.ok(!isMp3(MP3.slice(0, 150)), "frame terpotong (cuma 1 header) dianggap mp3")
  })

  await test("halaman HTML besar (status 200) tidak dikirim sebagai video", async () => {
    route("api/d/ytmp4", () => ok({ status: true, data: { dl: "https://dl.test/big.mp4" } }))
    route("dl.test/big.mp4", () => ok(Buffer.alloc(300_000, 60), { "content-type": "text/html; charset=utf-8" }))
    const { ctx, sent } = makeCtx("ytmp4", "https://youtu.be/dQw4w9WgXcQ")
    await play.execute(ctx)
    assert.equal(sent.filter((s) => s.video).length, 0)
  })

  await test("Ummy hanya punya MP4 tanpa audio → tetap coba SaveFrom", async () => {
    route("api/d/ytmp3", () => ok({ status: false }))
    route("api/d/ummy", () => ok({ status: true, data: { url: [{ ext: "mp4", url: "https://x.test/noaudio.mp4", no_audio: true }] } }))
    route("api/d/savefrom", () => ok({ status: true, data: [{ type: "success", data: [{ meta: { title: "SF" }, url: [{ ext: "mp4", url: "https://rr2.googlevideo.com/ok.mp4" }] }] }] }))
    route("googlevideo.com", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("ytmp3", "kokoronashi")
    await play.execute(ctx)
    assert.ok(sent.find((s) => s.audio))
    assert.ok(calls.some((u) => u.includes("api/d/savefrom")))
  })

  await test(".ytmp3 judul → siputzx mp3 → audio/mpeg", async () => {
    route("api/d/ytmp3", () => ok({ status: true, data: { title: "Kokoronashi", dl: "https://dl.test/a.mp3" } }))
    route("dl.test/a.mp3", () => ok(MP3, { "content-type": "audio/mpeg" }))
    const { ctx, sent } = makeCtx("ytmp3", "kokoronashi")
    await play.execute(ctx)
    const a = sent.find((s) => s.audio)
    assert.ok(a, "audio tidak terkirim")
    assert.equal(a.mimetype, "audio/mpeg")
    assert.ok(isMp3(a.audio))
    assert.match(a.fileName, /Kokoronashi\.mp3/)
  })

  await test(".ytmp3 provider kasih m4a → otomatis dikonversi ke MP3", async () => {
    route("api/d/ytmp3", () => ok({ status: true, data: { download: { url: "https://dl.test/a.m4a" } } }))
    route("dl.test/a.m4a", () => ok(M4A, { "content-type": "audio/mp4" }))
    const { ctx, sent } = makeCtx("ytmp3", "https://youtu.be/dQw4w9WgXcQ")
    await play.execute(ctx)
    const a = sent.find((s) => s.audio)
    assert.ok(a && isMp3(a.audio), "hasil bukan mp3")
  })

  await test(".play siputzx gagal → fallback savefrom (googlevideo) + konversi", async () => {
    route("api/d/ytmp3", () => ok({ status: false, error: "down" }))
    route("api/d/ummy", () => ok({ status: true, data: { meta: { title: "SF" }, url: [{ ext: "mp4", url: "https://rr1.googlevideo.com/v.mp4" }] } }))
    route("googlevideo.com", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("play", "kokoronashi")
    await play.execute(ctx)
    const a = sent.find((s) => s.audio)
    assert.ok(a && isMp3(a.audio))
  })

  await test("SaveFrom SSE: record terpotong di 2 chunk tetap terbaca", async () => {
    const { Readable } = require("stream")
    route("api/d/ytmp3", () => ok({ status: false }))
    route("api/d/ummy", () => ok({ status: true, data: { url: [{ ext: "mp4", url: "https://conv.test/start", downloadable: true }] } }))
    route("conv.test/start", () => ({ status: 302, data: "", headers: { location: "/wait?t=abc" } }))
    route("conv.test/tasks/abc", () => ok(Readable.from([Buffer.from('data: {"status":"process'), Buffer.from('ing"}\ndata: {"downloadUrl":"https://conv.test/f'), Buffer.from('ile.mp4"}\n')])))
    route("conv.test/file.mp4", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("ytmp3", "kokoronashi")
    await play.execute(ctx)
    assert.ok(sent.find((s) => s.audio && isMp3(s.audio)))
  })

  await test(".ytmp4 → kirim video mp4", async () => {
    route("api/d/ytmp4", () => ok({ status: true, data: { dl: "https://dl.test/v.mp4" } }))
    route("dl.test/v.mp4", () => ok(MP4, { "content-type": "video/mp4" }))
    const { ctx, sent } = makeCtx("ytmp4", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    await play.execute(ctx)
    const v = sent.find((s) => s.video)
    assert.ok(v && Buffer.isBuffer(v.video))
    assert.ok(calls.some((u) => u.includes("api/d/ytmp4")), "endpoint ytmp4 tidak dipanggil")
  })

  await test("semua provider gagal → pesan error rapi", async () => {
    const { ctx, sent, replies } = makeCtx("ytmp3", "kokoronashi")
    await play.execute(ctx)
    assert.equal(sent.filter((s) => s.audio).length, 0)
    assert.match(replies[replies.length - 1], /Gagal mendownload dari YouTube/)
  })

  await test("Betabotz IP belum whitelist → pesan whitelist", async () => {
    process.env.BETABOTZ_KEY = "x"
    try {
      route("betabotz", () => ({ status: 403, data: { status: false, message: "IP not in whitelist", ip: "1.2.3.4" } }))
      const { ctx, replies } = makeCtx("ytmp3", "kokoronashi")
      await play.execute(ctx)
      assert.match(replies[replies.length - 1], /whitelist/i)
      assert.match(replies[replies.length - 1], /1\.2\.3\.4/)
    } finally { delete process.env.BETABOTZ_KEY }
  })

  await test("judul tidak ditemukan", async () => {
    const { ctx, replies } = makeCtx("play", "tidakada")
    await play.execute(ctx)
    assert.match(replies[0], /tidak ditemukan/)
  })

  console.log("\n🎧 Spotify")

  await test(".spotify link → cari di YouTube → kirim MP3", async () => {
    route("open.spotify.com", () => ok("<html><title>Kokoronashi - song and lyrics by GUMI | Spotify</title></html>", { "content-type": "text/html" }))
    route("api/d/ytmp3", () => ok({ status: true, data: { dl: "https://dl.test/a.mp3" } }))
    route("dl.test/a.mp3", () => ok(MP3, { "content-type": "audio/mpeg" }))
    const { ctx, sent, replies } = makeCtx("spotify", "https://open.spotify.com/track/4PTG3Z6ehGkBF3zI7YSpG0")
    await spotify.execute(ctx)
    const a = sent.find((s) => s.audio)
    assert.ok(a && isMp3(a.audio))
    assert.match(replies.join("\n"), /GUMI/)
    assert.ok(searches.includes("GUMI - Kokoronashi"), "query YouTube bukan dari metadata Spotify: " + JSON.stringify(searches))
  })

  await test(".spotify host palsu tidak di-request (SSRF)", async () => {
    route("/", () => ok("<title>x</title>", { "content-type": "text/html" }))
    const { ctx } = makeCtx("spotify", "https://evil.test/open.spotify.com/track/1")
    await spotify.execute(ctx)
    assert.ok(!calls.some((u) => u.includes("evil.test")), "bot me-request host selain open.spotify.com")
  })

  console.log("\n📷 IG / FB")
  const ig = require("../database/commands/instagram.js")
  const fb = require("../database/commands/facebook.js")
  await test(".ig / .fb menolak link non-resmi tanpa request apa pun", async () => {
    for (const [cmd, mod, q] of [["ig", ig, "https://evil.test/instagram.com/p/x"], ["fb", fb, "http://169.254.169.254/latest"]]) {
      const { ctx, replies } = makeCtx(cmd, q)
      await mod.execute(ctx)
      assert.match(replies[0], /tidak valid/)
    }
    assert.equal(calls.length, 0)
  })

  console.log("\n🔐 yt-dlp auto-download")
  await test("checksum SHA-256 tidak cocok → binary tidak dipasang", async () => {
    const { getYtdlp } = require("../lib/downloader")
    const binFile = path.join(__dirname, "..", "bin", process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp")
    if (fs.existsSync(binFile)) return // sudah terpasang di mesin ini, lewati
    const env = { DIS: process.env.YTDLP_DISABLE, PATH: process.env.PATH, YP: process.env.YTDLP_PATH }
    delete process.env.YTDLP_DISABLE; delete process.env.YTDLP_PATH; process.env.PATH = ""
    try {
      route("SHA2-256SUMS", () => ok("0000000000000000000000000000000000000000000000000000000000000000  yt-dlp_linux\n0000  yt-dlp.exe\n0000  yt-dlp_macos\n0000  yt-dlp_linux_aarch64\n"))
      route("releases/latest/download/", () => ok(Buffer.from("fake-binary")))
      const bin = await getYtdlp()
      assert.equal(bin, null)
      assert.ok(calls.some((u) => u.includes("SHA2-256SUMS")), "checksum tidak diperiksa")
      assert.ok(!fs.existsSync(binFile), "binary palsu terpasang")
      assert.ok(!fs.existsSync(binFile + ".part"))
    } finally {
      process.env.PATH = env.PATH
      if (env.DIS !== undefined) process.env.YTDLP_DISABLE = env.DIS
      if (env.YP !== undefined) process.env.YTDLP_PATH = env.YP
    }
  })

  fs.rmSync(tmp, { recursive: true, force: true })
  console.log(`\nHasil: ${passed} lolos, ${failed} gagal`)
  process.exit(failed ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
