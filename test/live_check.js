/**
 * Cek LIVE semua API pihak ketiga yang dipakai command (butuh internet).
 * Jalankan di server/PC bot sebelum deploy:   npm run test:live
 *
 * Untuk .tt dan .ytmp3/.ytmp4, setiap provider dicoba satu per satu sehingga
 * kelihatan provider mana yang sedang hidup. Untuk API lain cukup dicek apakah
 * endpoint merespons dengan benar.
 *
 * Opsi env: LIVE_TT_URL, LIVE_YT_URL (ganti link contoh)
 */

"use strict"

require("dotenv").config()
const axios = require("axios")

const TT_URL = process.env.LIVE_TT_URL || "https://www.tiktok.com/@tiktok/video/7106594312292453675"
const YT_URL = process.env.LIVE_YT_URL || "https://www.youtube.com/watch?v=jNQXAC9IVRw" // "Me at the zoo", 19 detik

const pad = (s, n) => String(s).padEnd(n)
const rows = []

async function check(group, name, fn) {
  const t = Date.now()
  try {
    const info = await fn()
    rows.push({ group, name, ok: true, ms: Date.now() - t, info: info || "" })
  } catch (e) {
    rows.push({ group, name, ok: false, ms: Date.now() - t, info: (e.response ? `HTTP ${e.response.status} ` : "") + e.message })
  }
  const r = rows[rows.length - 1]
  console.log(`${r.ok ? "✅" : "❌"} ${pad(group, 12)} ${pad(name, 28)} ${pad(r.ms + "ms", 8)} ${String(r.info).slice(0, 90)}`)
}

const get = (url, opts = {}) => axios.get(url, { timeout: 30000, headers: { "User-Agent": "RyzuBot/2.5 (WhatsApp bot)" }, ...opts })
const expect = (cond, msg) => { if (!cond) throw new Error(msg) }

async function main() {
  console.log(`\n🔎 Live check API RyzuBot — ${new Date().toLocaleString("id-ID")}\n`)

  // TikTok: tiap provider
  const tiktok = require("../database/commands/tiktok.js")
  const { fetchBuffer } = require("../lib/downloader")
  for (const p of tiktok.providers(TT_URL)) {
    await check(".tt", p.name, async () => {
      const r = await p.run()
      const src = r.images ? r.images[0] : r.video
      const buf = Buffer.isBuffer(src) ? src : await fetchBuffer(src, { headers: { Referer: "https://www.tiktok.com/" } })
      return `${r.images ? r.images.length + " foto" : "video"} ${(buf.length / 1024).toFixed(0)} KB`
    })
  }

  // YouTube: tiap provider (audio)
  const { buildProviders } = require("../lib/youtube")
  for (const audio of [true, false]) {
    for (const p of buildProviders(YT_URL, audio)) {
      await check(audio ? ".ytmp3" : ".ytmp4", p.name, async () => {
        const r = await p.run()
        return `${audio ? "mp3" : "mp4"} ${(r.buffer.length / 1024).toFixed(0)} KB ${r.title || ""}`
      })
    }
  }
  await check(".play", "yt-search", async () => {
    const r = await require("yt-search")("kokoronashi")
    expect(r.videos?.length, "tidak ada hasil")
    return r.videos[0].title
  })

  // API lain (cukup cek respons)
  const simple = [
    [".cuaca", "wttr.in", () => get("https://wttr.in/Jakarta?format=j1"), (d) => d.current_condition],
    [".cuaca", "open-meteo (cadangan)", async () => ({ status: 200, data: await require("../database/commands/cuaca.js").fromOpenMeteo("Jakarta") }), (d) => d.suhu !== undefined],
    [".kurs", "open.er-api.com", () => get("https://open.er-api.com/v6/latest/USD"), (d) => d.rates?.IDR],
    [".kamus", "dictionaryapi.dev", () => get("https://api.dictionaryapi.dev/api/v2/entries/en/hello"), (d) => Array.isArray(d)],
    [".kamus", "wiktionary (cadangan)", async () => ({ status: 200, data: await require("../database/commands/kamus.js").fromWiktionary("hello") }), (d) => d.meanings.length],
    [".genshin", "genshin.jmp.blue", () => get("https://genshin.jmp.blue/characters"), (d) => Array.isArray(d)],
    [".genshin", "github data (cadangan)", () => get("https://raw.githubusercontent.com/genshindev/api/master/assets/data/characters/albedo/en.json"), (d) => d.name],
    [".waifu", "waifu.im", () => get("https://api.waifu.im/images?included_tags=waifu"), (d) => d.images || d.items],
    [".waifu", "nekos.best (cadangan)", () => get("https://nekos.best/api/v2/waifu?amount=1"), (d) => d.results?.[0]?.url],
    [".nekosia", "nekosia.cat", () => get("https://api.nekosia.cat/api/v1/images/catgirl"), (d) => d.success !== false],
    [".nekosia", "nekos.best (cadangan)", () => get("https://nekos.best/api/v2/neko?amount=1"), (d) => d.results?.[0]?.url],
    [".meme", "meme-api.com", () => get("https://meme-api.com/gimme/indonesia"), (d) => d.url],
    [".darkjokes", "meme-api.com", () => get("https://meme-api.com/gimme/darkmemers/5"), (d) => d.memes?.length],
    [".aiimg", "pollinations (cadangan)", () => get("https://image.pollinations.ai/prompt/a%20red%20cat?width=256&height=256", { responseType: "arraybuffer" }), (d) => d.byteLength > 1000],
    [".tebakgender", "genderize.io", () => get("https://api.genderize.io/?name=andi"), (d) => "gender" in d],
    [".qr", "qrserver.com", () => get("https://api.qrserver.com/v1/create-qr-code/?data=test", { responseType: "arraybuffer" }), (d) => d.byteLength > 100],
    [".shorturl", "tinyurl.com", () => get("https://tinyurl.com/api-create.php?url=https://google.com"), (d) => /tinyurl/.test(d)],
    [".ss", "thum.io", () => get("https://image.thum.io/get/width/400/https://google.com", { responseType: "arraybuffer" }), (d) => d.byteLength > 1000],
    [".pinterest", "bing images", () => get("https://www.bing.com/images/search?q=kucing"), (d) => String(d).length > 1000],
    [".say", "google tts", () => get("https://translate.google.com/translate_tts?ie=UTF-8&q=halo&tl=id&client=tw-ob", { responseType: "arraybuffer" }), (d) => d.byteLength > 500],
    ...["savefrom", "sssinstagram", "igram", "fastdl"].map((ep) => [".ig", `siputzx ${ep}`, () => get(`https://api.siputzx.my.id/api/d/${ep}?url=` + encodeURIComponent("https://www.instagram.com/p/CgK7Hh_O7j_/")), (d) => d.status && (d.data?.[0]?.data?.[0] || d.data?.[0]?.url)]),
    ...["savefrom", "facebook"].map((ep) => [".fb", `siputzx ${ep}`, () => get(`https://api.siputzx.my.id/api/d/${ep}?url=` + encodeURIComponent("https://www.facebook.com/watch/?v=1015321325432543")), (d) => d.status && (Array.isArray(d.data) ? d.data[0]?.data?.[0] : d.data)]),
    [".translate", "google translate", () => get("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=id&dt=t&q=hello"), (d) => d?.[0]?.[0]?.[0]],
    [".brat", "siputzx brat", () => get("https://api.siputzx.my.id/api/m/brat?text=halo", { responseType: "arraybuffer" }), (d) => d.byteLength > 500]
  ]
  for (const [group, name, req, valid] of simple) {
    await check(group, name, async () => {
      const res = await req()
      expect(valid(res.data), "format respons tidak sesuai")
      return `HTTP ${res.status}`
    })
  }

  // Status yt-dlp untuk YouTube
  const { cookiesFile } = require("../lib/downloader")
  const { spawnSync } = require("child_process")
  const deno = spawnSync("deno", ["--version"]).status === 0
  console.log(`\nℹ️  yt-dlp YouTube: cookies.txt ${cookiesFile() ? "✅ " + cookiesFile() : "❌ belum ada"}, deno ${deno ? "✅" : "❌ belum terpasang"}`)
  if (!cookiesFile() || !deno) console.log("   Server datacenter biasanya butuh keduanya agar .ytmp3/.ytmp4 jalan. Lihat README bagian YouTube.")

  const bad = rows.filter((r) => !r.ok)
  const groupsDown = [...new Set(rows.map((r) => r.group))].filter((g) => rows.filter((r) => r.group === g).every((r) => !r.ok))
  console.log(`\n${rows.length - bad.length}/${rows.length} cek OK.`)
  if (groupsDown.length) console.log(`⚠️  Command yang SEMUA providernya mati: ${groupsDown.join(", ")}`)
  else console.log("✅ Setiap command masih punya minimal satu provider yang hidup.")
  process.exit(groupsDown.length ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
