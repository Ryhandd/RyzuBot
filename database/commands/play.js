const yts = require("yt-search")
const { parseYoutubeUrl, downloadYoutube } = require("../../lib/youtube")

const MAX_DURATION_SEC = 60 * 60 // 1 jam
const VIDEO_AS_DOC_BYTES = 60 * 1024 * 1024

const cleanName = (s) => String(s || "audio").replace(/[\\/:*?"<>|]+/g, "").slice(0, 100).trim() || "audio"

module.exports = {
  name: "play",
  alias: ["ytmp3", "ytmp4", "video", "yta", "ytv"],
  execute: async (ctx) => {
    const { ryzu, from, msg, command, q, reply } = ctx
    if (!q) return reply(`Kirim link atau judul videonya!\nContoh: *.${command} kokoronashi*`)

    const isVideo = ["video", "ytmp4", "ytv"].includes(command)

    // 1) Tentukan video
    let link = parseYoutubeUrl(q)
    let info = null
    try {
      if (link) {
        info = await yts({ videoId: link.id }).catch(() => null)
      } else {
        const search = await yts(q)
        info = search?.videos?.[0]
        if (!info) return reply("❌ Video tidak ditemukan.")
        link = { url: info.url, id: info.videoId }
      }
    } catch (e) {
      console.error("[PLAY] pencarian gagal:", e.message)
      if (!link) return reply("❌ Gagal mencari video. Coba lagi atau kirim link YouTube langsung.")
    }

    const seconds = Number(info?.seconds || info?.duration?.seconds || 0)
    if (seconds > MAX_DURATION_SEC) {
      return reply(`❌ Durasi video terlalu panjang (${info.timestamp}). Maksimal 1 jam.`)
    }

    await reply(
      `⌛ Memproses *${command.toUpperCase()}*...\n\n` +
      (info?.title ? `🎵 ${info.title}\n` : "") +
      (info?.timestamp ? `⏱️ ${info.timestamp}\n` : "") +
      `🔗 ${link.url}`
    )

    // 2) Unduh (provider cadangan otomatis)
    // Durasi belum diketahui (metadata gagal) → yt-dlp menolak video > 1 jam
    // lewat --match-filter, dan ukuran file tetap dibatasi ±100 MB.
    let result
    try {
      result = await downloadYoutube(link.url, { audio: !isVideo, maxDuration: MAX_DURATION_SEC })
    } catch (e) {
      console.error(`[PLAY] ${e.message}`)
      const errs = e.errors || []
      const wl = errs.find((x) => /whitelist/i.test(x))
      if (wl) return reply(`❌ Gagal download.\n⚠️ ${wl}\nWhitelist IP server di https://api.betabotz.eu.org/profile`)
      return reply("❌ Gagal mendownload dari YouTube (semua server gagal). Coba lagi beberapa saat lagi.")
    }

    const title = info?.title || result.title || "YouTube"

    // 3) Kirim
    if (isVideo) {
      if (result.buffer.length > VIDEO_AS_DOC_BYTES) {
        return ryzu.sendMessage(from, { document: result.buffer, mimetype: "video/mp4", fileName: `${cleanName(title)}.mp4`, caption: `✅ ${title}` }, { quoted: msg })
      }
      return ryzu.sendMessage(from, { video: result.buffer, mimetype: "video/mp4", caption: `✅ Selesai: *${title}*` }, { quoted: msg })
    }

    // Dulu mimetype "audio/mp4" dipakai untuk file MP3 → audio sering gagal diputar / gagal terkirim
    await ryzu.sendMessage(from, { audio: result.buffer, mimetype: "audio/mpeg", fileName: `${cleanName(title)}.mp3` }, { quoted: msg })
  }
}
