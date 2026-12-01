const moment = require('moment-timezone')

// ─── SUB-MENU TEXT ──────────────────────────────────────────────────────────
function getSubMenuText(sub, prefix) {
  const menus = {
    rpg: `
📋 *⚔️ RPG & EKONOMI*

┌  ◦ *PROFILE & STATUS*
│  ◦ ${prefix}register / daftar <nama> — Daftar akun RPG baru
│  ◦ ${prefix}unregister / unreg — Batalkan pendaftaran akun RPG
│  ◦ ${prefix}me / profile / inv — Lihat profile & inventory
│  ◦ ${prefix}limit — Cek limit harian
└  ◦ ${prefix}kolam — Kelola kolam ikan & umpan

┌  ◦ *CORE ACTIVITIES*
│  ◦ ${prefix}adventure / adv — Petualangan cari XP & item
│  ◦ ${prefix}mining / tambang — Menambang ore & gem
│  ◦ ${prefix}fishing / mancing — Aktivitas memancing
│  ◦ ${prefix}hunt / berburu — Berburu hewan untuk reward
└  ◦ ${prefix}heal — Sembuhkan HP dengan potion

┌  ◦ *PROGRESSION SYSTEM*
│  ◦ ${prefix}craft <sword|armor|rod> — Crafting equipment
│  ◦ ${prefix}upgrade <sword|armor|rod> — Upgrade level equipment
│  ◦ ${prefix}repair <sword|armor|rod> — Perbaiki equipment rusak
│  ◦ ${prefix}equipment / equip — Lihat & ganti equipment
└  ◦ ${prefix}buff — Cek buff/status efek aktif

┌  ◦ *EKONOMI & TRADING*
│  ◦ ${prefix}money — Cek saldo uang
│  ◦ ${prefix}shop — Buka toko & list harga item
│  ◦ ${prefix}buy <item> <jumlah> — Beli item di toko RPG
│  ◦ ${prefix}sell <item> <jumlah> — Jual item untuk dapat uang
│  ◦ ${prefix}tf <item> <jumlah> @tag — Kirim item ke user lain
│  ◦ ${prefix}invest — Investasikan uang untuk bunga
│  ◦ ${prefix}tarik — Tarik uang dari investasi RPG
│  ◦ ${prefix}maling @tag — Curi item/uang user lain
│  ◦ ${prefix}rampok <nominal> — Rampok uang user lain
└  ◦ ${prefix}top <kategori> — Peringkat/leaderboard RPG

┌  ◦ *BOX & REWARDS*
│  ◦ ${prefix}open <box> — Buka lootbox
│  ◦ ${prefix}daily — Klaim hadiah harian
│  ◦ ${prefix}weekly — Klaim hadiah mingguan
│  ◦ ${prefix}monthly — Klaim hadiah bulanan
│  ◦ ${prefix}yearly — Klaim hadiah tahunan
└  ◦ ${prefix}lotre — Ikut undian lotre harian

💡 Ketik ${prefix}menu untuk kembali`,
    games: `
📋 *🎲 GAMES & WEREWOLF*

┌  ◦ *MINI GAMES*
│  ◦ ${prefix}tictactoe @lawan — Main Tic-Tac-Toe vs player
│  ◦ ${prefix}suit @lawan — Main Gunting-Batu-Kertas
│  ◦ ${prefix}family100 — Game tebak jawaban terpopuler
│  ◦ ${prefix}tebakgambar / tg — Kuis tebak gambar
│  ◦ ${prefix}tebakgenshin — Kuis tebak karakter Genshin Impact
│  ◦ ${prefix}tebakcharanime / tca — Kuis tebak karakter anime
│  ◦ ${prefix}tebakheromlbb — Kuis tebak hero MLBB
│  ◦ ${prefix}tekateki — Jawab teka-teki seru & lucu
│  ◦ ${prefix}asahotak — Kuis puzzle & asah otak
│  ◦ ${prefix}math <level> — Tantangan matematika
│  ◦ ${prefix}judi <bet> <mult> — Taruhan uang
│  ◦ ${prefix}slot <bet> — Main slot machine
└  ◦ ${prefix}chess <elo> — Main catur vs AI

┌  ◦ *WEREWOLF GAME 🐺*
│  ◦ ${prefix}ww join <nama> — Gabung room Werewolf
│  ◦ ${prefix}ww start — Mulai permainan Werewolf
│  ◦ ${prefix}ww info — Info status & role aktif
│  ◦ ${prefix}ww cektim — Info status tim aktif
│  ◦ ${prefix}ww kill @tag — [Role Werewolf] Bunuh target
│  ◦ ${prefix}ww protect @tag — [Role Guardian] Lindungi target
│  ◦ ${prefix}ww ramal @tag — [Role Seer] Intip role target
│  ◦ ${prefix}ww vote @tag — Voting eliminasi siang hari
│  ◦ ${prefix}ww next — Lompati fase permainan
│  ◦ ${prefix}ww out — Keluar dari room Werewolf
│  ◦ ${prefix}ww reset — Reset room game Werewolf
│  ◦ ${prefix}cekrole — Cek role Werewolf pribadi via private chat
└  ◦ ${prefix}ww leaderboard / lb — Papan peringkat Werewolf

💡 Ketik ${prefix}menu untuk kembali`,

    gacha: `
📋 *🎰 GACHA SYSTEM*

┌  ◦ *GACHA PULL*
│  ◦ ${prefix}gacha / pull — Tarik gacha 1x (butuh tiket)
│  ◦ ${prefix}gacha 10 — Tarik gacha 10x sekaligus
│  ◦ ${prefix}gachainfo / ginfo — Informasi rate & detail gacha
└  ◦ ${prefix}gachaindex / igacha — Lihat galeri koleksi gacha

┌  ◦ *TIKET GACHA*
│  ◦ ${prefix}shop — Beli tiket gacha di toko
└  ◦ ${prefix}buy gacha_ticket <jumlah> — Beli langsung tiket gacha

┌  ◦ *PROBABILITAS RATE GACHA*
│  ◦ Common    : 55% (Item biasa)
│  ◦ Rare      : 25% (Item langka)
│  ◦ Epic      : 14% (Item sangat langka)
│  ◦ Legendary :  5% (Item terlangka)
└  ◦ Limited   :  1% (Pity system ke-50)

💡 Ketik ${prefix}menu untuk kembali`,

    media: `
📋 *🎵 MEDIA & DOWNLOADER*

┌  ◦ *DOWNLOADER*
│  ◦ ${prefix}play <judul/link> — Download audio YouTube
│  ◦ ${prefix}ytmp3 <link> — Unduh YouTube jadi MP3
│  ◦ ${prefix}ytmp4 <link> — Unduh YouTube jadi MP4
│  ◦ ${prefix}spotify <link> — Unduh musik/lagu dari Spotify
│  ◦ ${prefix}scribd <link> — Unduh dokumen/PDF dari Scribd
│  ◦ ${prefix}tt <link> — Unduh video TikTok tanpa WM
│  ◦ ${prefix}ig <link> — Unduh foto/video Instagram
│  ◦ ${prefix}fb <link> — Unduh video Facebook
└  ◦ ${prefix}mediafire <link> — Unduh file dari MediaFire

┌  ◦ *IMAGE & MEDIA RANDOM*
│  ◦ ${prefix}pinterest / pin <query> — Cari gambar di Pinterest
│  ◦ ${prefix}neko — Kirim gambar anime Neko random (Nekosia)
│  ◦ ${prefix}waifu — Kirim gambar anime Waifu random (Waifu.im)
│  ◦ ${prefix}foxgirl — Kirim gambar anime Foxgirl random (Nekosia)
│  ◦ ${prefix}wolfgirl — Kirim gambar anime Wolfgirl random (Nekosia)
│  ◦ ${prefix}maid — Kirim gambar anime Maid random (Nekosia)
│  ◦ ${prefix}vtuber — Kirim gambar anime Vtuber random (Nekosia)
│  ◦ ${prefix}nekosia / ns — Cari gambar kustom via Nekosia Engine
│  ◦ ${prefix}keanu [w] [h] [-y] [-g] — Gambar Keanu Reeves resizable
│  ◦ ${prefix}meme — Kirim gambar humor random
└  ◦ ${prefix}darkjokes — Kirim gambar dark jokes random

💡 Ketik ${prefix}menu untuk kembali`,

    tools: `
📋 *🧰 TOOLS & AI*

┌  ◦ *UTILITIES*
│  ◦ ${prefix}ping — Cek kecepatan respon bot
│  ◦ ${prefix}viewonce — Buka pesan sekali lihat (view once)
│  ◦ ${prefix}who / w — Lacak pengirim asli dari reply berantai
│  ◦ ${prefix}cuaca <kota> — Informasi cuaca kota tertentu
│  ◦ ${prefix}kurs <USD ke IDR> — Konversi mata uang global
│  ◦ ${prefix}quote / motivasi — Kirim kutipan motivasi random
│  ◦ ${prefix}kamus <kata> — Cari arti kata resmi di KBBI
│  ◦ ${prefix}translate <kode teks> — Terjemahkan teks
│  ◦ ${prefix}qr <teks/link> — Buat kode QR dari teks/URL
│  ◦ ${prefix}calc <rumus> — Kalkulator matematika instan
│  ◦ ${prefix}shorturl <url> — Persingkat tautan link panjang
│  ◦ ${prefix}base64 / encode / decode — Enkripsi/dekripsi Base64
│  ◦ ${prefix}screenshot / ss <url> — Ambil screenshot website
└  ◦ ${prefix}biner — Konversi teks ke biner dan sebaliknya

┌  ◦ *GAME DATABASE & ID CHECKER*
│  ◦ ${prefix}genshin / gi — Database Wiki Genshin Impact
│  ◦ ${prefix}id ff <id> — Cari info akun Free Fire
│  ◦ ${prefix}id mlbb <id> — Cari info akun Mobile Legends
│  ◦ ${prefix}id codm <id> — Cari info akun COD Mobile
│  ◦ ${prefix}id aov <id> — Cari info akun Arena of Valor
└  ◦ ${prefix}id genshin <id> — Cari info akun Genshin Impact

┌  ◦ *ARTIFICIAL INTELLIGENCE (AI)*
│  ◦ ${prefix}chatgpt — Ngobrol interaktif dengan ChatGPT
│  ◦ ${prefix}ai / tanya <pertanyaan> — Tanya AI apa saja
│  ◦ ${prefix}aiimg <prompt> — Buat gambar dengan AI
│  ◦ ${prefix}remini / hd — Perjelas resolusi foto buram
│  ◦ ${prefix}say <teks> — Ubah teks jadi suara (TTS)
│  ◦ ${prefix}shimi <on/off> — Chatbot Shimi
└  ◦ ${prefix}simi <on/off> — Chatbot Simi

💡 Ketik ${prefix}menu untuk kembali`,

    sticker: `
📋 *🧷 STICKER TOOLS*

┌  ◦ *BUAT STICKER*
│  ◦ ${prefix}sticker / s — Buat sticker dari gambar/video
│  ◦ ${prefix}sa — Buat audio sticker (pasangkan gambar + audio)
│  ◦ ${prefix}sacancel — Batalkan pairing audio sticker
│  ◦ ${prefix}smeme — Buat sticker meme teks (reply gambar)
│  ◦ ${prefix}toimg — Ubah stiker menjadi file gambar
│  ◦ ${prefix}wm <pack|author> — Ganti watermark sticker
└  ◦ ${prefix}qc — Buat stiker quote card dari teks/reply

💡 *Cara Pakai:*
┌  ◦ Kirim/reply gambar dengan ketik ${prefix}sticker
│  ◦ Kirim gambar lalu audio dengan ${prefix}sa (atau sebaliknya)
│  ◦ Kirim/reply stiker dengan ketik ${prefix}toimg
└  ◦ Ketik ${prefix}qc diikuti teks Anda

💡 Ketik ${prefix}menu untuk kembali`,

    fun: `
📋 *🎭 FUN & RANDOM*

┌  ◦ *TEBAK & RAMAL*
│  ◦ ${prefix}apakah <pertanyaan> — Jawab ya/tidak random dari bot
│  ◦ ${prefix}kerangajaib <tanya> — Jawab dari kerang ajaib
│  ◦ ${prefix}tekateki — Kirim teka-teki seru & menantang
│  ◦ ${prefix}tebakumur <nama> — Prediksi umur berdasarkan nama
└  ◦ ${prefix}tebakgender <nama> — Prediksi gender berdasarkan nama

┌  ◦ *KUIS RANDOM & SERU*
│  ◦ ${prefix}iq <nama> — Cek tingkat IQ seseorang (fun)
│  ◦ ${prefix}siapa — Tunjuk member grup secara acak
│  ◦ ${prefix}seberapagay <nama> — Cek seberapa gay seseorang
│  ◦ ${prefix}seberapalesbi <nama> — Cek seberapa lesbi seseorang
│  ◦ ${prefix}seberapaganteng <nama> — Cek persentase ganteng
│  ◦ ${prefix}seberapacantik <nama> — Cek persentase cantik
│  ◦ ${prefix}seberapaimut <nama> — Cek persentase imut
│  ◦ ${prefix}seberapapintar <nama> — Cek persentase pintar
│  ◦ ${prefix}seberapatolol <nama> — Cek persentase tolol
└  ◦ ${prefix}seberapagila <nama> — Cek persentase gila

💡 Ketik ${prefix}menu untuk kembali`,

    admin: `
📋 *👥 GROUP ADMIN*

┌  ◦ *MANAJEMEN ANGGOTA*
│  ◦ ${prefix}kick @tag — Keluarkan member dari grup
│  ◦ ${prefix}adduser <nomor> — Tambahkan nomor ke dalam grup
│  ◦ ${prefix}promote @tag — Angkat member menjadi admin grup
│  ◦ ${prefix}demote @tag — Turunkan jabatan admin jadi member
│  ◦ ${prefix}list / members — Cek status registrasi member grup
└  ◦ ${prefix}del — Hapus pesan bot/orang lain (reply pesan target)

┌  ◦ *BROADCAST & TAG*
│  ◦ ${prefix}tagall <pesan> — Tag semua member grup sekaligus
│  ◦ ${prefix}tagadmin — Tag semua jajaran admin grup
└  ◦ ${prefix}hidetag <pesan> — Tag semua member tanpa mention terlihat

┌  ◦ *FITUR KHUSUS OWNER 👑*
│  ◦ ${prefix}addpremium @tag <hari> — Tambah status premium user
│  ◦ ${prefix}addmoney @tag <jumlah> — Tambah uang user RPG
│  ◦ ${prefix}addexp @tag <jumlah> — Tambah EXP user RPG
│  ◦ ${prefix}addlevel @tag <jumlah> — Tambah level user RPG
│  ◦ ${prefix}setpremium @tag <durasi> — Set status premium user
│  ◦ ${prefix}setmoney @tag <jumlah> — Set uang user RPG
│  ◦ ${prefix}setexp @tag <jumlah> — Set EXP user RPG
│  ◦ ${prefix}setlevel @tag <jumlah> — Set level user RPG
│  ◦ ${prefix}setafk @tag <jam> — Pasang status AFK user
│  ◦ ${prefix}delpremium @tag — Cabut status premium user
│  ◦ ${prefix}delafk @tag — Bersihkan status AFK user
└  ◦ ${prefix}listpremium — Tampilkan daftar seluruh user premium

💡 Ketik ${prefix}menu untuk kembali`,

    all: `
📋 *SEMUA MENU*

━━━ ⚔️ RPG & EKONOMI ━━━
├ ${prefix}register
├ ${prefix}unregister
├ ${prefix}me
├ ${prefix}limit
├ ${prefix}kolam
├ ${prefix}adventure
├ ${prefix}mining
├ ${prefix}fishing
├ ${prefix}hunt
├ ${prefix}heal
├ ${prefix}craft
├ ${prefix}upgrade
├ ${prefix}repair
├ ${prefix}equipment
├ ${prefix}buff
├ ${prefix}money
├ ${prefix}shop
├ ${prefix}buy
├ ${prefix}sell
├ ${prefix}tf
├ ${prefix}invest
├ ${prefix}tarik
├ ${prefix}maling
├ ${prefix}rampok
├ ${prefix}top
├ ${prefix}open
├ ${prefix}daily
├ ${prefix}weekly
├ ${prefix}monthly
├ ${prefix}yearly
└ ${prefix}lotre

━━━ 🎲 GAMES ━━━
├ ${prefix}tictactoe
├ ${prefix}suit
├ ${prefix}family100
├ ${prefix}tebakgambar
├ ${prefix}tebakgenshin
├ ${prefix}tebakcharanime
├ ${prefix}tebakheromlbb
├ ${prefix}tekateki
├ ${prefix}asahotak
├ ${prefix}math
├ ${prefix}judi
├ ${prefix}slot
└ ${prefix}chess

━━━ 🐺 WEREWOLF ━━━
├ ${prefix}ww join
├ ${prefix}ww start
├ ${prefix}ww info
├ ${prefix}ww cektim
├ ${prefix}ww kill
├ ${prefix}ww protect
├ ${prefix}ww ramal
├ ${prefix}ww vote
├ ${prefix}ww next
├ ${prefix}ww out
├ ${prefix}ww reset
├ ${prefix}ww leaderboard
└ ${prefix}cekrole

━━━ 🎰 GACHA ━━━
├ ${prefix}gacha
├ ${prefix}gacha 10
├ ${prefix}gachainfo
├ ${prefix}gachadex
└ ${prefix}buy gacha_ticket

━━━ 🎵 MEDIA ━━━
├ ${prefix}play
├ ${prefix}ytmp3
├ ${prefix}ytmp4
├ ${prefix}spotify
├ ${prefix}scribd
├ ${prefix}tt
├ ${prefix}ig
├ ${prefix}fb
├ ${prefix}mediafire
├ ${prefix}pinterest
├ ${prefix}neko
├ ${prefix}waifu
├ ${prefix}foxgirl
├ ${prefix}wolfgirl
├ ${prefix}maid
├ ${prefix}vtuber
├ ${prefix}nekosia
├ ${prefix}keanu
├ ${prefix}meme
└ ${prefix}darkjokes

━━━ 🧰 TOOLS ━━━
├ ${prefix}ping
├ ${prefix}viewonce
├ ${prefix}who
├ ${prefix}cuaca
├ ${prefix}kurs
├ ${prefix}quote
├ ${prefix}kamus
├ ${prefix}translate
├ ${prefix}qr
├ ${prefix}calc
├ ${prefix}shorturl
├ ${prefix}base64
├ ${prefix}screenshot
├ ${prefix}biner
├ ${prefix}id ff
├ ${prefix}id mlbb
├ ${prefix}id codm
├ ${prefix}id aov
├ ${prefix}id genshin
├ ${prefix}genshin
├ ${prefix}chatgpt
├ ${prefix}ai
├ ${prefix}aiimg
├ ${prefix}remini
├ ${prefix}say
├ ${prefix}shimi
└ ${prefix}simi

━━━ 🧷 STICKER ━━━
├ ${prefix}sticker
├ ${prefix}smeme
├ ${prefix}toimg
├ ${prefix}wm
└ ${prefix}qc

━━━ 🎭 FUN ━━━
├ ${prefix}apakah
├ ${prefix}kerangajaib
├ ${prefix}tekateki
├ ${prefix}tebakumur
├ ${prefix}tebakgender
├ ${prefix}iq
├ ${prefix}siapa
├ ${prefix}seberapagay
├ ${prefix}seberapalesbi
├ ${prefix}seberapaganteng
├ ${prefix}seberapacantik
├ ${prefix}seberapaimut
├ ${prefix}seberapapintar
├ ${prefix}seberapatolol
└ ${prefix}seberapagila

━━━ 👥 ADMIN ━━━
├ ${prefix}kick
├ ${prefix}adduser
├ ${prefix}promote
├ ${prefix}demote
├ ${prefix}list
├ ${prefix}del
├ ${prefix}tagall
├ ${prefix}tagadmin
├ ${prefix}hidetag
├ ${prefix}addpremium
├ ${prefix}setpremium
├ ${prefix}delpremium
└ ${prefix}listpremium

💡 Ketik ${prefix}menu <kategori> untuk detail
   Contoh: *${prefix}menu rpg*`
  }
  return menus[sub] || null
}

// ─── MENU INTERAKTIF (TOMBOL + DAFTAR PILIHAN, CADANGAN BALAS ANGKA) ───────
const picker = require('../../lib/menuPicker')
const { sendInteractive, btn } = require('../../lib/interactive')

// MENU_STYLE=text → matikan tombol, kirim kartu teks biasa (kalau tombol
// tidak muncul di HP user setelah update WhatsApp).
const USE_BUTTONS = (process.env.MENU_STYLE || 'buttons').toLowerCase() !== 'text'

const MENU_IMAGE = process.env.MENU_IMAGE || 'https://files.catbox.moe/cz6tt0.jpg'
const OWNER_LINK = 'https://wa.me/628971614687'

const CATEGORIES = [
  { key: 'all', label: '📜 Semua Menu', desc: 'Daftar singkat semua command' },
  { key: 'rpg', label: '⚔️ RPG & Ekonomi', desc: 'Adventure, mining, shop, daily' },
  { key: 'games', label: '🎲 Games & Werewolf', desc: 'Pilih game yang mau dimainkan' },
  { key: 'gacha', label: '🎰 Gacha', desc: 'Pull gacha, rate & koleksi' },
  { key: 'media', label: '🎵 Media & Downloader', desc: 'YouTube, TikTok, IG, Pinterest' },
  { key: 'tools', label: '🧰 Tools & AI', desc: 'AI, cuaca, kurs, QR, translate' },
  { key: 'sticker', label: '🧷 Sticker', desc: 'Sticker, audio sticker, smeme' },
  { key: 'fun', label: '🎭 Fun & Random', desc: 'Apakah, kerang ajaib, seberapa' },
  { key: 'admin', label: '👥 Group Admin', desc: 'Kick, promote, tagall, owner' }
]

const GAMES = [
  { cmd: 'tebakgambar', label: '🖼️ Tebak Gambar' },
  { cmd: 'tebakgenshin', label: '✨ Tebak Genshin' },
  { cmd: 'tebakcharanime', label: '🎌 Tebak Char Anime' },
  { cmd: 'tebakheromlbb', label: '🛡️ Tebak Hero MLBB' },
  { cmd: 'tekateki', label: '🤔 Teka-teki' },
  { cmd: 'asahotak', label: '🧠 Asah Otak' },
  { cmd: 'family100', label: '👨‍👩‍👧 Family 100' },
  { cmd: 'math normal', label: '➗ Math (normal)' },
  { cmd: 'chess 1000', label: '♟️ Catur vs AI (ELO 1000)' },
  { cmd: 'tictactoe', label: '⭕ Tic-Tac-Toe' },
  { cmd: 'slot', label: '🎰 Slot' },
  { cmd: 'ww', label: '🐺 Werewolf' }
]

const numbered = (list) => list.map((o, i) => ({ ...o, label: `${i + 1}. ${o.label}` }))

// ─── THUMBNAIL KECIL (sekali unduh, disimpan di RAM) ────────────────────────
// Foto bot tampil sebagai thumbnail kartu (lokasi/externalAdReply), BUKAN pesan gambar,
// jadi user tidak perlu tap-download foto setiap kali ketik .menu.
let thumbCache = null
let thumbFailedAt = 0
let thumbInflight = null
function getThumb() {
  if (thumbCache) return Promise.resolve(thumbCache)
  // Beberapa .menu bersamaan saat cache kosong → cukup satu unduhan
  if (!thumbInflight) thumbInflight = fetchThumb().finally(() => { thumbInflight = null })
  return thumbInflight
}
async function fetchThumb() {
  if (thumbCache) return thumbCache
  if (process.env.SMOKE_TEST) return null
  if (Date.now() - thumbFailedAt < 10 * 60 * 1000) return null
  try {
    const axios = require('axios')
    const res = await axios.get(MENU_IMAGE, { responseType: 'arraybuffer', timeout: 8000, maxContentLength: 5 * 1024 * 1024 })
    let buf = Buffer.from(res.data)
    try {
      // Kecilkan supaya pesan tetap ringan (~20-40 KB)
      const sharp = require('sharp')
      buf = await sharp(buf).resize({ width: 300, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
    } catch (_) { /* sharp tidak ada → pakai apa adanya kalau tidak terlalu besar */ }
    if (buf.length > 150 * 1024) throw new Error(`thumbnail terlalu besar (${buf.length} B)`)
    thumbCache = buf
    return buf
  } catch (e) {
    thumbFailedAt = Date.now()
    console.error('[MENU] Gagal ambil thumbnail:', e.message)
    return null
  }
}

// Kirim daftar pilihan game. Tombol gagal → daftar angka biasa.
async function sendGamePicker({ ryzu, from, msg, prefix, reply }) {
  const games = GAMES.map((g, i) => ({ ...g, n: i + 1, id: `${prefix}${g.cmd}` }))
  const options = games.map((g) => ({ label: g.label, cmd: g.id }))
  const numberedText = games.map((g) => `${g.n}. ${g.label}`).join('\n')
  if (USE_BUTTONS) {
    try {
      const sent = await sendInteractive(ryzu, from, {
        body: `🎮 *Mau main apa?*\nKetuk *Pilih Game*, centang salah satu, lalu tekan Kirim.\n\nAtau balas pesan ini dengan angkanya:\n${numberedText}`,
        footer: 'RyzuBot • Games',
        buttons: [btn.list('🎮 Pilih Game', [{ title: 'Mini Games', rows: games.map((g) => ({ title: g.label, description: `${prefix}${g.cmd}`, id: g.id })) }])]
      }, { quoted: msg })
      picker.register(sent?.key?.id, { options })
      return
    } catch (e) {
      console.error('[MENU] Tombol games gagal, pakai teks:', e.message)
    }
  }
  const sent = await reply(`🎮 *Mau main apa?* Balas pesan ini dengan angkanya:\n${numberedText}`)
  picker.register(sent?.key?.id, { options })
}

async function sendSubMenu({ ryzu, from, msg, prefix, sub, reply }) {
  const text = getSubMenuText(sub, prefix)
  if (!text) return false
  await reply(text)
  if (sub === 'games') await sendGamePicker({ ryzu, from, msg, prefix, reply })
  return true
}

const menuModule = {
  name: 'menu',
  alias: [], // 'help' sudah dipakai help.js
  getSubMenuText,
  CATEGORIES,
  GAMES,
  execute: async ({ ryzu, from, msg, reply, pushname, prefix, sender, funcs, args }) => {
    funcs.checkUser(sender)
    const sub = args.length ? args.shift().toLowerCase() : ''

    // ─── SUB MENU (.menu games, vote polling, atau balas angka) ─────────────
    if (sub) {
      const byNumber = /^\d+$/.test(sub) ? CATEGORIES[Number(sub) - 1]?.key : null
      if (await sendSubMenu({ ryzu, from, msg, prefix, sub: byNumber || sub, reply })) return
    }

    // ─── DATA USER & BOT ────────────────────────────────────────────────────
    const user = global.rpg[sender] || {}
    const tanggal = moment().tz('Asia/Jakarta').format('DD MMMM YYYY')
    const waktu = moment().tz('Asia/Jakarta').format('HH:mm:ss')
    const status = user.premium ? '⭐ Premium' : '👤 Free User'
    const nama = user.name || pushname
    const limit = user.limit ?? 10
    const maxLimit = 10
    const uptimeStr = funcs.runtime(process.uptime())

    const cats = numbered(CATEGORIES)
    const menuText =
`Hi @${sender.split('@')[0]}

┌  ◦ Uptime : ${uptimeStr}
│  ◦ Tanggal : ${tanggal}
│  ◦ Waktu : ${waktu}
└  ◦ Prefix Used : [ ${prefix} ]

╔══ Info Bot ══╗
│ Bot Name : RyzuBot
│ Total Fitur : 100+
│ Owner Bot : wa.me/628971614687
╚══════════════

╔══ Info User ══╗
│ Name : ${nama}
│ Status : ${status}
│ Limit : ${maxLimit - limit}/${maxLimit} • Sisa : ${limit}
╚══════════════

┌  ◦ *DAFTAR MENU*
${cats.map((c, i) => `${i === cats.length - 1 ? '└' : '│'}  ${c.label}`).join('\n')}

👇 Ketuk *Lihat Semua Menu*, pilih kategori, lalu tekan Kirim.
Atau *balas pesan ini* dengan angkanya (contoh: 3),
atau ketik ${prefix}menu <kategori>, misal ${prefix}menu games`

    const options = cats.map((c) => ({ label: c.label, cmd: `${prefix}menu ${c.key}` }))

    try {
      const thumb = await getThumb()

      if (USE_BUTTONS) {
        try {
          const sent = await sendInteractive(ryzu, from, {
            body: menuText,
            footer: 'RyzuBot • Multi-Device',
            header: { title: 'RyzuBot', name: `Halo ${nama} 👋`, thumbnail: thumb },
            mentions: [sender],
            buttons: [
              btn.reply('❓ Help', `${prefix}help`),
              btn.url('👑 Kontak Owner', OWNER_LINK),
              btn.list('📋 Lihat Semua Menu', [{
                title: 'Kategori Menu',
                rows: CATEGORIES.map((c) => ({ title: c.label, description: c.desc, id: `${prefix}menu ${c.key}` }))
              }])
            ]
          }, { quoted: msg })
          picker.register(sent?.key?.id, { options })
          return
        } catch (e) {
          console.error('[MENU] Tombol gagal, pakai kartu teks:', e.message)
        }
      }

      // Cadangan: kartu teks dengan foto sebagai preview (tanpa download)
      const externalAdReply = {
        title: 'RyzuBot',
        body: `Halo ${nama}! Balas angka untuk pilih menu 👇`,
        mediaType: 1,
        thumbnailUrl: MENU_IMAGE,
        renderLargerThumbnail: true,
        sourceUrl: OWNER_LINK
      }
      if (thumb) externalAdReply.thumbnail = thumb
      const card = await ryzu.sendMessage(from, {
        text: menuText.replace(/👇 Ketuk \*Lihat Semua Menu\*.*\n/, '👇 '),
        contextInfo: { mentionedJid: [sender], externalAdReply }
      }, { quoted: msg })
      picker.register(card?.key?.id, { options })
    } catch (e) {
      console.error('[MENU ERROR]', e.message)
      return reply(`❌ Error: ${e.message}`)
    }
  }
}

module.exports = menuModule
