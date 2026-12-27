const axios = require("axios")
const fs = require("fs")
const path = require("path")
const { downloadContentFromMessage } = require("@whiskeysockets/baileys")
const { runFfmpeg, withTmpDir } = require("../../lib/ffmpeg")
const { unwrapMessage } = require("../../lib/media")

/** Perbaikan wajah/detail lewat Betabotz. Mengembalikan URL atau null kalau tidak tersedia. */
async function remini(buffer) {
  const apiKey = process.env.BETABOTZ_KEY || process.env.BETA_KEY
  if (!apiKey) return null
  try {
    const res = await axios.post(
      `https://api.betabotz.eu.org/api/tools/remini-v2?apikey=${encodeURIComponent(apiKey)}`,
      { image: buffer.toString("base64") },
      { timeout: 60000 }
    )
    const url = res.data?.result
    return typeof url === "string" && url.startsWith("http") ? url : null
  } catch (e) {
    console.error("[REMINI] Betabotz gagal:", e.message) // objek error axios memuat URL berisi API key
    return null
  }
}

/** Cadangan tanpa API: perbesar 2x (sisi terpanjang maks 4096px) dan pertajam. */
function upscale(buffer) {
  return withTmpDir(async (dir) => {
    fs.writeFileSync(path.join(dir, "in"), buffer)
    await runFfmpeg([
      "-i", "in", "-frames:v", "1",
      "-vf", "scale='trunc(iw*min(2,4096/max(iw,ih))/2)*2':'trunc(ih*min(2,4096/max(iw,ih))/2)*2':flags=lanczos,unsharp=5:5:0.8",
      "-q:v", "2", "-y", "out.jpg"
    ], { cwd: dir })
    return fs.readFileSync(path.join(dir, "out.jpg"))
  })
}

module.exports = {
  name: "remini",
  alias: ["hd", "upscale"],
  upscale,
  async execute({ ryzu, msg, quoted, from, reply }) {
    const img = unwrapMessage(msg.message)?.imageMessage || unwrapMessage(quoted)?.imageMessage
    if (!img) return reply("❌ Kirim / Reply gambar dengan caption *.remini*")

    await reply("⏳ Memproses gambar...")
    try {
      const chunks = []
      for await (const c of await downloadContentFromMessage(img, "image")) chunks.push(c)
      const buffer = Buffer.concat(chunks)

      const url = await remini(buffer)
      await ryzu.sendMessage(from, url
        ? { image: { url }, caption: "✨ Upscale selesai!" }
        : { image: await upscale(buffer), caption: "✨ Resolusi dinaikkan dan dipertajam (tanpa AI)." },
      { quoted: msg })
    } catch (e) {
      console.error("[REMINI]", e.message)
      reply("❌ Upscale gagal.")
    }
  }
}
