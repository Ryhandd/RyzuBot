const axios = require("axios")
const yts = require("yt-search")
const { downloadYoutube } = require("../../lib/youtube")
const { UA } = require("../../lib/downloader")

/** Link Spotify valid → URL https://open.spotify.com/... ; selain itu null. */
function parseSpotifyUrl(text) {
  const raw = (String(text || "").match(/https?:\/\/\S+/) || [])[0]
  if (!raw) return null
  try {
    const u = new URL(raw)
    if (u.protocol !== "https:" || u.hostname !== "open.spotify.com") return null
    return `https://open.spotify.com${u.pathname}`
  } catch (_) {
    return null
  }
}

module.exports = {
  name: "spotify",
  alias: ["spotifydl", "sp", "spdl"],
  execute: async (ctx) => {
    const { ryzu, from, msg, q, reply } = ctx
    if (!q) return reply("Masukkan link Spotify!\nContoh: *.spotify https://open.spotify.com/track/4PTG3Z6ehGkBF3zI7YSpG0*")

    await ryzu.sendMessage(from, { text: "⌛ Sedang memproses lagu Spotify..." }, { quoted: msg })

    let title = "Spotify Song"
    let artist = "Various Artists"
    let videoUrl = null

    try {
      // 1️⃣ Dapatkan metadata judul & artis dari link Spotify secara langsung (HTML parsing)
      try {
        console.log(`[SPOTIFY] Mengambil metadata dari link...`)
        const spUrl = parseSpotifyUrl(q)
        if (!spUrl) throw new Error("bukan link Spotify")
        // Hanya ke open.spotify.com, tanpa mengikuti redirect ke host lain
        const res = await axios.get(spUrl, { timeout: 20000, maxRedirects: 0, headers: { "User-Agent": UA } });
        const html = res.data;
        const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
        if (titleMatch) {
          const rawTitle = titleMatch[1].replace(' | Spotify', '').trim();
          const splitMatch = rawTitle.match(/(.+?)\s+-\s+(?:song|song and lyrics|album|single|playlist)\s+by\s+(.+)/i);
          if (splitMatch) {
            title = splitMatch[1].trim();
            artist = splitMatch[2].trim();
          } else {
            const parts = rawTitle.split(' - ');
            title = parts[0] ? parts[0].trim() : title;
            artist = parts[1] ? parts[1].trim() : artist;
          }
        }
      } catch (metaErr) {
        console.error("[SPOTIFY] Gagal memparsing metadata:", metaErr.message);
      }

      console.log(`[SPOTIFY] Menemukan lagu: "${title}" oleh "${artist}"`);

      // 2️⃣ Cari lagu tersebut di YouTube
      // Bukan link Spotify → anggap judul lagu
      const isSpLink = !!parseSpotifyUrl(q)
      if (!isSpLink) title = q
      if (isSpLink && title === "Spotify Song") return reply("❌ Gagal membaca info lagu dari link Spotify tersebut.")
      const searchQuery = isSpLink ? `${artist} - ${title}` : q;
      try {
        console.log(`[SPOTIFY] Mencari di YouTube: "${searchQuery}"`);
        const search = await yts(searchQuery);
        const vid = search.videos[0];
        if (vid && Number(vid.seconds) > 60 * 60) return reply("❌ Durasi lagu terlalu panjang (maksimal 1 jam).");
        if (vid) {
          videoUrl = vid.url;
          console.log(`[SPOTIFY] Menemukan video YouTube: ${videoUrl}`);
        }
      } catch (searchErr) {
        console.error("[SPOTIFY] Gagal mencari di YouTube:", searchErr.message);
      }

      if (!videoUrl) {
        return reply("❌ Gagal menemukan lagu tersebut di YouTube.");
      }

      // 3️⃣ Unduh audio dari YouTube (provider cadangan otomatis, hasil sudah MP3)
      const yt = await downloadYoutube(videoUrl, { audio: true, maxDuration: 60 * 60 })

      await ryzu.sendMessage(from, {
        audio: yt.buffer,
        mimetype: "audio/mpeg",
        fileName: `${title}.mp3`
      }, { quoted: msg })
      await reply(`✅ *Spotify Downloader*\n\n📌 Judul: *${title}*\n👤 Artis: ${artist}`)

    } catch (err) {
      console.error("[SPOTIFY ERROR]", err.message);
      reply("❌ Gagal memproses lagu Spotify. Coba lagi beberapa saat lagi.");
    }
  }
}
