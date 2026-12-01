const { getJson, fetchBuffer, ytdlpDownload } = require("../../lib/downloader")

const TT_REGEX = /https?:\/\/(?:[a-z0-9-]+\.)*(?:tiktok\.com|tiktokv\.com|douyin\.com)\/[^\s]+/i

const absTikwm = (u) => (!u ? null : u.startsWith("http") ? u : `https://www.tikwm.com${u.startsWith("/") ? "" : "/"}${u}`)

// Setiap provider mengembalikan:
// { title, author, video?: string|Buffer, images?: string[], music?: string }
const providers = (url) => [
  {
    // tikwm: API gratis paling stabil, mendukung video, slideshow foto & musik
    name: "tikwm",
    run: async () => {
      const res = await getJson("https://www.tikwm.com/api/", { params: { url, hd: 1 } })
      if (res?.code !== 0 || !res.data) throw new Error(res?.msg || "respon tidak valid")
      const d = res.data
      const imgs = Array.isArray(d.images) ? d.images.filter((x) => typeof x === "string" && x).map(absTikwm) : []
      const images = imgs.length ? imgs : null
      const candidates = [d.hdplay, d.play, d.wmplay].filter(Boolean).map(absTikwm)
      const video = images ? null : (candidates.length ? candidates : null)
      if (!video && !images) throw new Error("tidak ada media")
      return { title: d.title, author: d.author?.nickname || d.author?.unique_id, video, images, music: absTikwm(d.music || d.music_info?.play) }
    }
  },
  {
    name: "siputzx-v2",
    run: async () => {
      const res = await getJson(`https://api.siputzx.my.id/api/d/tiktok/v2?url=${encodeURIComponent(url)}`)
      const d = res?.status && res.data
      if (!d) throw new Error("respon tidak valid")
      const imgs = Array.isArray(d.images) ? d.images.map((i) => i?.url || i).filter((x) => typeof x === "string" && x) : []
      const images = imgs.length ? imgs : null
      // Beberapa kandidat: kalau link HD mati, link standar dicoba dulu
      const candidates = [d.no_watermark_link_hd, d.no_watermark_link, d.watermark_link].filter(Boolean)
      const video = images ? null : (candidates.length ? candidates : null)
      if (!video && !images) throw new Error("tidak ada media")
      return { title: d.text || d.title, video, images, music: d.music_link }
    }
  },
  {
    name: "siputzx-v1",
    run: async () => {
      const res = await getJson(`https://api.siputzx.my.id/api/d/tiktok?url=${encodeURIComponent(url)}`)
      const d = res?.status && res.data
      if (!d) throw new Error("respon tidak valid")
      const urls = d.urls || []
      const video = d.no_watermark || d.video || d.watermark || (Array.isArray(urls) ? urls[0] : null)
      if (!video) throw new Error("tidak ada media")
      return { title: d.title || d.metadata?.title, video }
    }
  },
  {
    // Cadangan terakhir: yt-dlp langsung ke TikTok (tanpa API pihak ketiga)
    name: "yt-dlp",
    run: async () => {
      const r = await ytdlpDownload(url, { audio: false, timeoutMs: 120_000 })
      return { title: r.title, video: r.buffer }
    }
  }
]

// src: Buffer | url | [url, url cadangan, ...]
const toBuffer = async (src) => {
  if (Buffer.isBuffer(src)) return src
  const list = Array.isArray(src) ? src : [src]
  let lastErr
  for (const u of list) {
    try {
      return await fetchBuffer(u, { headers: { Referer: "https://www.tiktok.com/" } })
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr || new Error("tidak ada link media")
}

module.exports = {
  name: "tiktok",
  alias: ["tt", "ttdl", "tiktokdl"],
  providers,
  execute: async (ctx) => {
    const { ryzu, from, msg, q, reply, command } = ctx
    const quotedText = ctx.quoted?.conversation || ctx.quoted?.extendedTextMessage?.text || ""
    const url = (q.match(TT_REGEX) || quotedText.match(TT_REGEX) || [])[0]
    if (!url) {
      return reply(`Masukkan link TikTok!\nContoh: *.${command || "tt"} https://vt.tiktok.com/ZSxxxxxx/*`)
    }

    await reply("⌛ Sedang memproses TikTok...")

    const errors = []
    // Coba provider berurutan. Kalau data didapat tapi medianya gagal diunduh,
    // lanjut ke provider berikutnya.
    for (const p of providers(url)) {
      let result
      try {
        result = await p.run()
      } catch (e) {
        errors.push(`${p.name}: ${e.message}`)
        continue
      }

      const caption = `✅ *TikTok Downloader*\n\n${result.author ? `👤 ${result.author}\n` : ""}📌 ${(result.title || "-").slice(0, 300)}`
      // Unduh semua media dulu. Gagal di tahap ini → aman pindah ke provider lain,
      // karena belum ada yang terkirim ke user.
      let media
      try {
        media = result.images
          ? await Promise.all(result.images.slice(0, 20).map(toBuffer))
          : [await toBuffer(result.video)]
      } catch (e) {
        errors.push(`${p.name} (unduh media): ${e.message}`)
        continue
      }

      // Tahap kirim: jangan pindah provider lagi (bisa bikin foto dobel)
      let sent = 0
      try {
        if (result.images) {
          for (; sent < media.length; sent++) {
            await ryzu.sendMessage(from, { image: media[sent], caption: sent === 0 ? `${caption}\n🖼️ ${result.images.length} foto` : undefined }, { quoted: msg })
          }
        } else {
          await ryzu.sendMessage(from, { video: media[0], mimetype: "video/mp4", caption }, { quoted: msg })
          sent = 1
        }
      } catch (e) {
        console.error(`[TIKTOK] gagal kirim media (${sent}/${media.length}):`, e.message)
        return reply(sent ? `⚠️ Baru ${sent} dari ${media.length} foto yang terkirim, sisanya gagal dikirim.` : "❌ Media berhasil diunduh tapi gagal dikirim ke WhatsApp. Coba lagi.")
      }
      console.log(`[TIKTOK] ✅ ${p.name}`)

      // Audio hanya dikirim otomatis untuk slideshow foto (video sudah ada suaranya)
      if (result.images && result.music) {
        try {
          const audio = await toBuffer(result.music)
          await ryzu.sendMessage(from, { audio, mimetype: "audio/mpeg" }, { quoted: msg })
        } catch (e) {
          console.warn("[TIKTOK] audio gagal:", e.message)
        }
      }
      return
    }

    console.error("[TIKTOK] semua provider gagal:\n - " + errors.join("\n - "))
    return reply("❌ Gagal mendownload TikTok. Pastikan link benar & videonya publik, lalu coba lagi beberapa saat lagi.")
  }
}
