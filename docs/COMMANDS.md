# 📋 Daftar Command RyzuBot

Daftar ini disusun dari isi folder `database/commands/` (nama dan alias tiap
command), jadi yang tertulis di sini adalah yang benar-benar dikenali bot.

**Prefix**: bot menerima `.` `!` `#` `/` atau `\` di depan command
(`.menu`, `!menu`, `/menu` sama saja). Contoh di bawah memakai `.`.

**Kolom Akses**

| Tanda | Arti |
|---|---|
| Semua | Bisa dipakai siapa saja, di grup maupun private chat, tanpa daftar |
| RPG | Wajib daftar dulu dengan `.daftar <nama>` |
| Grup | Hanya bisa di grup |
| Admin | Hanya admin grup |
| Owner | Hanya nomor di `OWNER_NUMBERS` |

> Semua user dianggap bebas limit/premium, jadi tidak ada fitur yang dikunci
> karena limit. Yang dikunci hanya RPG (butuh daftar), fitur admin, dan fitur owner.

---

## 🧭 Umum

| Command | Alias | Akses | Fungsi |
|---|---|---|---|
| `.menu` | | Semua | Menu utama (pilih sub-menu lewat polling) |
| `.help` | `.start`, `.panduan` | Semua | Panduan cara pakai bot |
| `.ping` | `.p`, `.speed` | Semua | Cek kecepatan respon |
| `.owner` | `.own` | Semua | Kirim kontak owner |
| `.premium` | `.prem`, `.vip` | Semua | Info status premium |
| `.afk <alasan>` | `.off` | Semua | Pasang status AFK |

## 🎵 Downloader

| Command | Alias | Akses | Fungsi | Butuh `.env` |
|---|---|---|---|---|
| `.play <judul/link>` | | Semua | Cari & kirim audio YouTube | `BETABOTZ_KEY`, `ONEPUNYA_KEY` (opsional, fallback) |
| `.ytmp3 <link>` | | Semua | YouTube ke MP3 | sama seperti `.play` |
| `.ytmp4 <link>` | `.video` | Semua | YouTube ke MP4 | sama seperti `.play` |
| `.tomp3` | `.toaudio` | Semua | Video jadi MP3: kirim video dengan caption `.tomp3`, atau balas videonya (maks 100 MB) | |
| `.tiktok <link>` | `.tt`, `.ttdl` | Semua | Video TikTok tanpa watermark + audio asli | |
| `.instagram <link>` | `.ig`, `.igdl` | Semua | Foto/video Instagram | |
| `.facebook <link>` | `.fb`, `.fbdl` | Semua | Video Facebook | |
| `.spotify <link>` | `.sp`, `.spdl`, `.spotifydl` | Semua | Lagu Spotify | |
| `.mediafire <link>` | `.mfdl` | Semua | File MediaFire | |
| `.scribd <link>` | `.scribddl` | Semua | Dokumen/PDF Scribd | `BETABOTZ_KEY` (opsional) |

> TikTok, Instagram, Facebook, dan Spotify memakai API publik pihak ketiga.
> Kalau API itu sedang mati, command akan gagal walau bot sehat.

## 🖼️ Gambar & Media Random

| Command | Alias | Akses | Fungsi |
|---|---|---|---|
| `.pinterest <query>` | `.pin` | Semua | Cari gambar Pinterest |
| `.nekosia <tag>` | `.ns` | Semua | Cari gambar anime via Nekosia |
| `.neko` / `.foxgirl` / `.wolfgirl` / `.maid` / `.vtuber` | | Semua | Gambar anime random sesuai kategori |
| `.waifu` | `.wf` | Semua | Gambar waifu random |
| `.keanu [w] [h] [-y] [-g]` | `.keanureeves`, `.kr` | Semua | Gambar Keanu Reeves, bisa atur ukuran |
| `.meme` | `.memes`, `.darkjokes` | Semua | Gambar meme / dark jokes random |

## 🧷 Sticker

| Command | Alias | Akses | Fungsi |
|---|---|---|---|
| `.sticker` | `.s`, `.stiker` | Semua | Gambar/video jadi sticker (kirim atau reply) |
| `.smeme <atas\|bawah>` | | Semua | Sticker meme dengan teks (reply gambar) |
| `.qc <teks>` | | Semua | Sticker quote card |
| `.brat <teks>` | | Semua | Sticker teks gaya "brat" |
| `.vbrat <teks>` | | Semua | Versi animasi `.brat` |
| `.wm <pack\|author>` | | Semua | Ganti watermark sticker (reply sticker) |
| `.toimg` | | Semua | Sticker jadi gambar |
| `.tovideo` | `.tovid` | Semua | Sticker animasi jadi video |
| `.sa` | | Semua | Audio sticker: pasangkan gambar/video + audio (maks 25 detik) |
| `.sacancel` | | Semua | Batalkan proses `.sa` |

Watermark default memakai nomor bot (`+62 812-3456-7890`). Ubah lewat
`STICKER_PACK` dan `STICKER_AUTHOR` di `.env`.

## 🤖 AI

| Command | Alias | Akses | Fungsi | Butuh `.env` |
|---|---|---|---|---|
| `.ai <pertanyaan>` | `.tanya`, `.ask`, `.chatgpt`, `.gpt` | Semua | Tanya AI | `AI_API_KEY` |
| `.aiimg <prompt>` | `.draw` | Semua | Buat gambar dengan AI | `HF_TOKEN` (opsional) |
| `.remini` | `.hd`, `.upscale` | Semua | Perjelas foto buram (reply foto). Tanpa key: resolusi naik 2x dan dipertajam, tanpa AI | `BETABOTZ_KEY` (opsional) |
| `.say <teks>` | `.tts`, `.vn` | Semua | Teks jadi suara | `ELEVENLABS_API_KEY`, `VOICE_ID` (opsional) |
| `.shimi on/off` | | Semua | Chatbot Shimi (gaya gaul) | `AI_API_KEY` |
| `.simi on/off` | | Semua | Chatbot Simi (gaya ceria) | `AI_API_KEY` |

## 🧰 Tools

| Command | Alias | Akses | Fungsi | Butuh `.env` |
|---|---|---|---|---|
| `.viewonce` | `.retrieve`, `.q` | Semua | Buka pesan sekali lihat (reply pesannya) | |
| `.who` | `.w` | Semua | Kirim ulang pesan yang di-reply (riwayat 24 jam, pesan yang ditarik ikut terhapus) | |
| `.cuaca <kota>` | `.weather` | Semua | Info cuaca | |
| `.kurs <dari> <ke>` | `.rate` | Semua | Konversi mata uang | |
| `.quote` | `.motivasi` | Semua | Kutipan motivasi random | |
| `.kamus <kata>` | `.define` | Semua | Arti kata bahasa Inggris | |
| `.translate <kode> <teks>` | `.tr`, `.ts` | Semua | Terjemahkan teks atau pesan yang dibalas, contoh `.tr en halo` | |
| `.qr <teks/link>` | | Semua | Buat QR code | |
| `.calc <rumus>` | | Semua | Kalkulator | |
| `.shorturl <url>` | | Semua | Persingkat link | |
| `.base64` | `.encode`, `.decode` | Semua | Encode/decode Base64 | |
| `.biner` | `.binary` | Semua | Teks ke biner dan sebaliknya | |
| `.screenshot <url>` | `.ss` | Semua | Screenshot website | |
| `.genshin` | `.gi` | Semua | Wiki Genshin Impact (karakter, senjata, artifak, dll) | |
| `.id <game> <id>` | `.id-checker` | Semua | Cek akun game: `ff`, `mlbb`, `codm`, `aov`, `genshin` | `VELIXS_KEY` |

## 🎲 Game

| Command | Alias | Akses | Fungsi |
|---|---|---|---|
| `.tictactoe @lawan` | `.ttt`, `.ttc` | Semua | Tic-Tac-Toe |
| `.suit @lawan` | | Grup | Gunting-batu-kertas |
| `.family100` | | Semua | Tebak jawaban terpopuler |
| `.tebakgambar` | `.tg` | Semua | Tebak gambar |
| `.tebakgenshin` | `.tebakgi`, `.tgi` | Semua | Tebak karakter Genshin |
| `.tebakcharanime` | `.tca` | Semua | Tebak karakter anime |
| `.tebakheromlbb` | `.mlbb`, `.tebakml`, `.tebakhero` | Semua | Tebak hero MLBB |
| `.tekateki` | | Semua | Teka-teki |
| `.asahotak` | | Semua | Asah otak |
| `.math <level>` | `.matematika`, `.hitungan` | Semua | Soal matematika |
| `.chess <elo>` / `.chess @lawan` | | Semua | Catur lawan AI atau teman |

Saat kuis berjalan: balas jawaban langsung, `.hint` untuk petunjuk, `nyerah` untuk menyerah.

## 🐺 Werewolf

Semua lewat `.ww` (alias `.werewolf`). Dimainkan di grup.

| Command | Fungsi |
|---|---|
| `.ww join <nama>` | Gabung room |
| `.ww start` | Mulai permainan |
| `.ww info` | Daftar role |
| `.ww rules` | Aturan main |
| `.ww cektim` / `.cektim` / `.wwstatus` | Status game dan nomor pemain |
| `.ww kill <nomor>` | (Werewolf, malam, chat pribadi) bunuh target |
| `.ww protect <nomor>` | (Guardian, malam, chat pribadi) lindungi target |
| `.ww ramal <nomor>` | (Seer, malam, chat pribadi) intip role target |
| `.ww vote <nomor>` | Voting eliminasi, di grup |
| `.ww next` | Lewati diskusi siang |
| `.ww out` | Keluar room |
| `.ww reset` | Reset room |
| `.ww leaderboard` | Peringkat Werewolf |
| `.cekrole` | Ketik di grup game, role dikirim lewat private chat |
| `.wwhelp` | Bantuan Werewolf |

`<nomor>` adalah nomor pemain di `.ww cektim`. Nama pemain juga bisa, dan voting di grup bisa pakai @tag.
Fase siang, voting, dan malam berganti otomatis dengan timer.

## 🎭 Fun

| Command | Alias | Akses |
|---|---|---|
| `.apakah <pertanyaan>` | `.apa` | Semua |
| `.kerangajaib <pertanyaan>` | `.kerang` | Semua |
| `.siapa <pertanyaan>` | | Grup |
| `.iq <nama>` | | Semua |
| `.tebakumur <nama>` | `.umur` | Semua |
| `.tebakgender <nama>` | `.gender` | Semua |
| `.seberapagay` / `.gay` | | Semua |
| `.seberapalesbi` / `.lesbi` | | Semua |
| `.seberapaganteng` / `.ganteng` | | Semua |
| `.seberapacantik` / `.cantik` | | Semua |
| `.seberapaimut` / `.imut` | | Semua |
| `.seberapapintar` / `.pintar` | | Semua |
| `.seberapatolol` / `.tolol` | | Semua |
| `.seberapagila` / `.gila` | | Semua |

> `.siapa` punya alias `.who` di kodenya, tapi `.who` dipakai command lacak
> pengirim (`w.js`). Pakai `.siapa` saja.

## ⚔️ RPG & Ekonomi (wajib `.daftar`)

| Command | Alias | Fungsi |
|---|---|---|
| `.register <nama>` | `.daftar`, `.reg` | Daftar akun RPG |
| `.unreg` | `.unregister`, `.bataldaftar` | Hapus pendaftaran |
| `.profile` | `.me`, `.inv`, `.inventory` | Profil & inventory |
| `.level` | | Info level |
| `.exp` | | Info EXP |
| `.limit` | `.ceklimit`, `.sisalimit` | Cek limit |
| `.money` | | Cek saldo |
| `.adventure` | `.adv` | Petualangan |
| `.mining` | `.tambang` | Menambang |
| `.fishing` | `.mancing` | Memancing |
| `.kolam` | | Kolam ikan & umpan |
| `.hunt` | `.berburu` | Berburu |
| `.heal` | | Pulihkan HP dengan potion |
| `.craft <sword\|armor\|rod>` | `.create`, `.bikin` | Buat equipment |
| `.upgrade <item>` | | Upgrade equipment |
| `.repair <item>` | | Perbaiki equipment |
| `.equipment` | `.equip`, `.gear` | Lihat & ganti equipment |
| `.buff` | `.buffs`, `.effect` | Buff aktif |
| `.shop` | | Toko |
| `.buy <item> <jumlah>` | | Beli item |
| `.sell <item> <jumlah>` | | Jual item |
| `.transfer <item> <jumlah> @tag` | `.tf` | Kirim item/uang |
| `.invest <tipe> <jumlah>` | `.investasi` | Investasi (`.invest list` untuk lihat tipe) |
| `.tarik` | `.wd` | Tarik investasi |
| `.maling @tag` | `.curi`, `.steal` | Curi dari user lain |
| `.rampok <nominal>` | `.merampok` | Rampok bank (min Rp1.000, berisiko) |
| `.top <kategori>` | `.leaderboard`, `.lb`, `.rank` | Leaderboard |
| `.openbox <box>` | `.open`, `.buka` | Buka lootbox |
| `.daily` / `.weekly` / `.monthly` / `.yearly` | `.claim` | Klaim hadiah berkala |
| `.lotre` | `.lotere` | Undian lotre |
| `.gambling <bet>` | `.judi`, `.slot` | Taruhan & slot |
| `.gacha` / `.gacha 10` | `.pull` | Tarik gacha (butuh tiket) |
| `.gachainfo` | `.ginfo`, `.gacha-info` | Rate gacha |
| `.gachadex` | `.igacha`, `.gcollection` | Koleksi gacha |

Tiket gacha dibeli dengan `.buy gacha_ticket <jumlah>`.

## 👥 Admin Grup

| Command | Alias | Akses | Fungsi |
|---|---|---|---|
| `.kick @tag` | | Admin | Keluarkan member |
| `.adduser <nomor>` | | Admin | Tambah member |
| `.promote @tag` | | Admin | Jadikan admin |
| `.demote @tag` | | Admin | Turunkan admin |
| `.del` | `.delete`, `.d` | Admin | Hapus pesan (reply pesannya) |
| `.hidetag <pesan>` | `.h`, `.ht` | Admin / Owner | Tag semua tanpa mention terlihat |
| `.tagall <pesan>` | `.everyone`, `.announcement` | Admin | Tag semua member |
| `.tagadmin` | `.admins`, `.adminlist` | Grup | Tag semua admin |
| `.list` | `.members` | Grup | Status registrasi member |

Fitur admin butuh bot jadi admin grup juga.

## 👑 Owner

Hanya nomor di `OWNER_NUMBERS`.

| Command | Fungsi |
|---|---|
| `.addpremium @tag <hari>` / `.setpremium` / `.delpremium` | Atur premium |
| `.addmoney` / `.setmoney @tag <jumlah>` | Atur uang RPG |
| `.addexp` / `.setexp @tag <jumlah>` | Atur EXP |
| `.addlevel` / `.setlevel @tag <jumlah>` | Atur level |
| `.setafk @tag <jam>` / `.delafk @tag` | Atur AFK user |
| `.listpremium` (`.premiumlist`) | Daftar user premium |
