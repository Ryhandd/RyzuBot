const fs = require("fs")
const path = require("path")
const { detectMedia } = require("../../lib/media")
const { runFfmpeg, probe, withTmpDir } = require("../../lib/ffmpeg")

const MAX_MB = 100 // batas video WhatsApp

module.exports = {
  name: "tomp3",
  alias: ["toaudio"],
  execute: async ({ ryzu, from, msg, quoted, reply, prefix, funcs }) => {
    const found = [detectMedia(msg.message).visual, detectMedia(quoted).visual].find((v) => v?.kind === "video")
    if (!found) {
      return reply(`Kirim video dengan caption *${prefix}tomp3*, atau balas videonya dengan *${prefix}tomp3*.`)
    }
    if (Number(found.media.fileLength) > MAX_MB * 1024 * 1024) return reply(`❌ Video terlalu besar (maks ${MAX_MB} MB).`)

    await reply("⏳ Mengubah video ke MP3...")
    let video
    try {
      video = await funcs.downloadMedia(found.media, found.dlType, MAX_MB * 1024 * 1024)
    } catch (e) {
      console.error("[TOMP3] unduh gagal:", e.message)
      return reply(/terlalu besar/.test(e.message) ? `❌ ${e.message}` : "❌ Gagal mengunduh video. Kirim ulang videonya lalu coba lagi.")
    }

    let audio
    try {
      audio = await withTmpDir(async (dir) => {
        const input = path.join(dir, "in")
        const output = path.join(dir, "out.mp3")
        await fs.promises.writeFile(input, video)
        const info = await probe(input)
        if (!info.valid) throw new Error("File video tidak valid atau rusak.")
        if (!info.hasAudio) return null
        await runFfmpeg(["-y", "-i", input, "-vn", "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", "128k", output], { timeout: 180000 })
        return fs.promises.readFile(output)
      })
    } catch (e) {
      console.error("[TOMP3] konversi gagal:", e.message)
      return reply("❌ Gagal mengubah video ke MP3. Pastikan videonya tidak rusak.")
    }
    if (!audio) return reply("❌ Video ini tidak punya suara.")

    await ryzu.sendMessage(from, { audio, mimetype: "audio/mpeg", fileName: `audio_${Date.now()}.mp3` }, { quoted: msg })
  }
}
