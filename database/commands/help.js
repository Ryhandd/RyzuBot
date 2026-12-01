module.exports = {
  name: "help",
  alias: ["start", "panduan"],
  execute: async ({ reply, prefix, pushname }) => {
    const p = prefix
    const name = pushname || "kamu"

    const teks = `*PANDUAN RYZUBOT*
Halo, ${name}. RyzuBot bisa dipakai di chat pribadi maupun grup. Semua perintah diawali tanda titik, contoh ${p}menu.

*Mulai dari sini*
1. Ketik ${p}menu, lalu ketuk *Lihat Semua Menu* untuk memilih kategori.
2. Fitur umum seperti AI, downloader, sticker, dan game langsung bisa dipakai tanpa daftar.
3. Mau main RPG? Daftar dulu dengan ${p}register <nama>, cek profil di ${p}me, lalu klaim ${p}daily.

*Yang paling sering dipakai*
• ${p}play <judul lagu> — download lagu dari YouTube
• ${p}tt <link> — download video TikTok tanpa watermark
• ${p}s — kirim atau balas gambar/video untuk dijadikan sticker
• ${p}ai <pertanyaan> — tanya apa saja ke AI
• ${p}tebakgambar — main tebak gambar bareng grup

*Cara pakai perintah*
• Teks dalam <...> diganti sendiri, contoh ${p}cuaca Jakarta.
• Perintah untuk orang lain: tag orangnya (@nama) atau balas pesannya.
• Perintah untuk gambar/video: kirim dengan caption perintahnya, atau balas medianya.

*Catatan*
• Saat ini semua user bebas limit dan fitur premium terbuka gratis. Cek di ${p}limit.
• Tolong jangan spam perintah, bot punya jeda supaya nomornya tetap aman.
• Ada kendala atau saran? Ketik ${p}owner untuk menghubungi owner.`

    return reply(teks)
  }
}
