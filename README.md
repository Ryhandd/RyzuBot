<div align="center">

# 🤖 RyzuBot

**Bot WhatsApp multi-fungsi untuk grup dan private chat.**
Downloader, sticker, AI, game, RPG, dan alat admin grup dalam satu bot.

[![Version](https://img.shields.io/badge/version-2.5.0-blue?style=flat-square)](package.json)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20.19-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Baileys](https://img.shields.io/badge/Baileys-6.x-25D366?style=flat-square&logo=whatsapp&logoColor=white)](https://github.com/WhiskeySockets/Baileys)
[![MongoDB](https://img.shields.io/badge/MongoDB-session%20backup-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/atlas)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow?style=flat-square)](LICENSE)

[Fitur](#-fitur) · [Mulai Cepat](#-mulai-cepat) · [Konfigurasi](#%EF%B8%8F-konfigurasi) · [Deploy](#-deploy) · [Daftar Command](docs/COMMANDS.md) · [Troubleshooting](#-troubleshooting)

</div>

---

## 📖 Tentang

RyzuBot adalah bot WhatsApp berbasis [Baileys](https://github.com/WhiskeySockets/Baileys)
(`@whiskeysockets/baileys`) dengan lebih dari 100 command. Bot ini dirancang untuk
berjalan 24/7 di server: sesi WhatsApp dicadangkan otomatis ke MongoDB, ada endpoint
health check untuk monitor uptime, dan ada perlindungan supaya satu nomor tidak
dipakai dua instance sekaligus.

## ✨ Fitur

| Kategori | Isi |
|---|---|
| 🎵 **Downloader** | YouTube (MP3/MP4), TikTok, Instagram, Facebook, Spotify, MediaFire, Scribd, video ke MP3 (`.tomp3`), dengan beberapa provider cadangan dan yt-dlp sebagai fallback |
| 🧷 **Sticker** | Gambar/video ke sticker, meme, quote card, brat, dan sticker bersuara (`.sa`, audio maks 25 detik, lebih panjang dipotong otomatis) |
| 🤖 **AI** | Tanya jawab, chatbot Shimi/Simi, buat gambar, perjelas foto, text-to-speech |
| 🧰 **Tools** | Terjemahan, kalkulator, cuaca, kurs, kamus, dan utilitas lain |
| 🎲 **Game** | Tebak-tebakan, tic-tac-toe, suit, Family 100, catur melawan AI atau teman, Werewolf multiplayer |
| ⚔️ **RPG & Ekonomi** | Adventure, mining, fishing, crafting, toko, investasi, gacha, leaderboard |
| 👥 **Admin Grup** | Kick, add, promote/demote, tagall, hidetag, hapus pesan |
| 👑 **Owner** | Perintah khusus pemilik bot |

**Di balik layar**

- 💾 **Sesi tersimpan di MongoDB.** Pindah server atau redeploy tidak perlu pairing ulang.
- 🩺 **Health check.** Endpoint `/healthz` dan `/health` untuk monitor uptime.
- 🛡️ **Anti dobel instance.** Kalau sesi dipakai bot lain (kode `440`), bot menunggu makin lama, bukan reconnect terus-menerus.
- 🧪 **Test otomatis.** Smoke test untuk semua command dan alias, plus cek live API pihak ketiga.

> 📋 Daftar lengkap command, alias, dan hak aksesnya ada di **[`docs/COMMANDS.md`](docs/COMMANDS.md)**.

## 💬 Cara Pakai

Bot menerima prefix `.` `!` `#` `/` atau `\`, jadi `.menu`, `!menu`, dan `/menu` sama saja.
Kirim **`.menu`** ke nomor bot untuk memulai.

`.menu` menampilkan foto profil bot dengan tiga tombol:

| Tombol | Fungsi |
|---|---|
| **Help** | Panduan cara pakai bot |
| **Kontak Owner** | Kartu kontak pemilik bot |
| **Lihat Semua Menu** | Daftar kategori. Pilih satu, lalu tombol **Pilih Menu** menampilkan perintah di kategori itu |

Perintah tanpa isian langsung dijalankan dari menu. Perintah yang butuh isian
(misalnya `.play <judul>`) menampilkan cara pakainya. Pilihan **Semua Menu**
(atau `.menu all`) membuka semua perintah dalam satu daftar, dikelompokkan per kategori.

Cara lain: balas pesan menu dengan angka, atau ketik langsung `.menu games`, `.menu 3`, dan seterusnya.

> [!NOTE]
> Tombol interaktif tidak resmi didukung WhatsApp untuk akun biasa. Kalau suatu
> saat tidak muncul, set `MENU_STYLE=text` di `.env`.

## 🚀 Mulai Cepat

### Persyaratan

- **Node.js 20.19+** (disarankan 22)
- **MongoDB**, misalnya [MongoDB Atlas](https://www.mongodb.com/atlas) versi gratis
- **Nomor WhatsApp** khusus untuk bot
- FFmpeg sudah ikut terpasang lewat `ffmpeg-static` (khusus cadangan `.smeme` butuh `ffmpeg` sistem), dan yt-dlp diunduh otomatis ke `./bin` saat pertama dipakai

### Instalasi

```bash
git clone https://github.com/Ryhandd/RyzuBot.git
cd RyzuBot
npm install
cp .env.example .env   # lalu isi nilainya
npm start
```

### Menautkan WhatsApp

| `LOGIN_METHOD` | Langkah |
|---|---|
| `pairing` | Terminal menampilkan **KODE PAIRING ANDA**. Di HP buka **WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon saja**, lalu masukkan kodenya. |
| `qr` | Log menampilkan `LINK QR LOGIN`. Buka link itu di laptop, lalu di HP buka **WhatsApp → Perangkat tertaut → Tautkan perangkat** dan scan QR-nya. QR berganti sendiri di halaman itu, dan juga tampil di terminal. |
| *(kosong)* | Kalau terminal interaktif, bot menanyakan mau pakai QR atau pairing. |

Setelah tersambung, kirim `.menu` ke nomor bot.

## ⚙️ Konfigurasi

Salin [`.env.example`](.env.example) menjadi `.env`, lalu isi nilainya.

> [!IMPORTANT]
> `.env` berisi rahasia. Jangan pernah di-commit (sudah ada di `.gitignore`).

**Wajib**

| Variabel | Keterangan |
|---|---|
| `BOT_NUMBER` | Nomor bot, angka saja dengan kode negara (`6281234567890`) |
| `OWNER_NUMBERS` | Nomor owner lengkap dengan kode negara, pisahkan dengan koma (`6281234567890,6289876543210`) |
| `LOGIN_METHOD` | `pairing` atau `qr` |
| `PUBLIC_URL` | Alamat publik bot untuk link QR, mis. `https://3000-xxxx.instabox.tech`. Kosong = `http://localhost:3000` |
| `QR_TOKEN` | Opsional, token tetap link QR (min. 16 karakter). Kosong = acak tiap start |
| `MONGO_URI` | Connection string MongoDB (`mongodb+srv://...`) |
| `AI_API_KEY` | API key AI (dipakai `.ai`, `.shimi`, `.simi`) |

<details>
<summary><b>Opsional</b> (klik untuk membuka)</summary>

| Variabel | Keterangan |
|---|---|
| `AI_BASE_URL`, `AI_MODEL` | Endpoint dan model AI (default ada di `.env.example`) |
| `DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Fallback AI |
| `BETABOTZ_KEY`, `ONEPUNYA_KEY` | Downloader YouTube (`.play`, `.ytmp3`, `.ytmp4`). `BETABOTZ_KEY` juga dipakai `.remini` |
| `AI_DAILY_PER_USER`, `AI_DAILY_TOTAL` | Batas pemakaian AI per hari (default 30 per orang, 500 total) |
| `HISTORY_HOURS` | Lama riwayat pesan untuk `.w` disimpan, default 24 jam |
| `VELIXS_KEY` | `.id` |
| `HF_TOKEN` | `.aiimg` |
| `ELEVENLABS_API_KEY`, `VOICE_ID` | `.say` (text-to-speech) |
| `STICKER_PACK`, `STICKER_AUTHOR` | Watermark sticker (default: nomor bot) |
| `MENU_STYLE` | Isi `text` untuk menu tanpa tombol |
| `MENU_IMAGE` | URL gambar menu, dipakai kalau foto profil bot gagal diambil |
| `OWNER_NAME`, `OWNER_CONTACT` | Nama dan nomor di kartu kontak owner |
| `PORT` | Port health check, default `3000` |
| `RESET_SESSION` | `true` untuk menghapus sesi lama saat start |
| `FORCE_TAKEOVER` | `true` untuk memaksa ambil alih dari instance lain |
| `YTDLP_PATH` | Pakai binary yt-dlp sendiri |
| `YTDLP_COOKIES` | Path `cookies.txt` (default `./cookies.txt`, dipakai otomatis bila ada) |
| `YTDLP_PROXY` | Proxy untuk yt-dlp, misalnya `socks5://user:pass@host:1080` |
| `YTDLP_AUTO_DOWNLOAD` | Isi `0` untuk mematikan unduh otomatis yt-dlp |
| `YTDLP_DISABLE` | Isi `1` untuk mematikan yt-dlp sama sekali |

</details>

## ☁️ Deploy

### InstaBox (disarankan untuk 24/7)

Bot berjalan sebagai service systemd `ryzubot` di `/opt/ryzubot/RyzuBot`.

```bash
# Pasang (jalankan 2x: pertama membuat .env, kedua menyalakan service)
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash
bash /opt/ryzubot/RyzuBot/set-env.sh
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash

# Lihat kode pairing
sudo journalctl -u ryzubot -f

# Update
cd /opt/ryzubot/RyzuBot && git pull && npm install --omit=dev && sudo systemctl restart ryzubot
```

📘 Panduan lengkap, termasuk reset sesi dan troubleshooting: **[`docs/deploy-instabox.md`](docs/deploy-instabox.md)**
⏱️ Supaya mesin tidak auto-pause: **[`docs/uptime-robot.md`](docs/uptime-robot.md)**

### Platform lain

| Platform | Cara |
|---|---|
| **PM2** | `pm2 start ecosystem.config.json` (sesuaikan `cwd` di file itu) |
| **Docker** | `docker build -t ryzubot . && docker run -d --env-file .env -p 3000:3000 ryzubot`. Pakai `LOGIN_METHOD=pairing`, lalu `docker logs -f <container>` untuk melihat kode pairing. |
| **Railway / Heroku** | Otomatis memakai `Procfile` (`worker: node index.js`). Isi variabel `.env` di dashboard, kode pairing muncul di log deploy. |
| **Pterodactyl** | Upload repo (tanpa `node_modules`), buat `.env` di File Manager, set entrypoint `index.js`, lalu Start. Kode pairing muncul di Console. |

### Health check

| Endpoint | Respons |
|---|---|
| `GET /healthz` | `OK bot=connected ...` (200) atau `FAIL ...` (503) |
| `GET /health` | JSON status lengkap (bot, websocket, MongoDB, uptime, RAM) |
| `HEAD /` | 200 tanpa isi |

## 🧪 Pengujian

| Perintah | Isi |
|---|---|
| `npm test` | Smoke test **semua command dan alias** (offline), test perilaku fitur, test menu, dan test downloader dengan API palsu |
| `npm run test:sec` | Regresi keamanan dan data RPG (offline) |
| `npm run test:live` | Cek **live** semua API pihak ketiga dari server/PC bot, untuk melihat provider mana yang hidup atau mati |
| `npm run test:ytdlp` | Cek yt-dlp terpasang dan bisa download serta konversi ke MP3 |
| `npm run test:sa` | Test lengkap sticker bersuara (`.sa`) |

## 🔐 Manajemen Sesi

- Sesi disimpan di folder `RyzuSesi/` dan dicadangkan otomatis ke MongoDB.
- Kalau folder sesi hilang (pindah server atau redeploy), bot memulihkannya dari MongoDB saat start.
- **Hanya satu bot boleh jalan per nomor.** Bot mencatat instance aktif di MongoDB supaya
  dua proses tidak memakai sesi yang sama (penyebab umum logout `401`/`405`).
- **Reset total** (logout atau ganti nomor): matikan bot dulu, jalankan `npm run reset`
  (pastikan sesi MongoDB ikut terhapus), lalu start ulang dan pairing lagi.

## 🛠️ Troubleshooting

<details>
<summary><b>Log menampilkan "Sesi WhatsApp ini dipakai instance lain (440)"</b></summary>

<br>

Ada bot lain yang memakai sesi ini. Bot menunggu 30 detik, lalu makin lama sampai
maksimal 10 menit. Cari dan matikan instance lainnya:

```bash
sudo systemctl status ryzubot
pgrep -af index.js
pm2 ls
```

Periksa juga bot yang mungkin masih jalan di PC atau hosting lain.

</details>

<details>
<summary><b>Downloader gagal atau provider mati</b></summary>

<br>

`.tt`, `.ytmp3`, `.ytmp4`, `.play`, `.spotify`, `.ig`, dan `.fb` mencoba beberapa provider
berurutan (tikwm, siputzx, savefrom, onepunya/betabotz bila key diisi) dengan **yt-dlp**
sebagai cadangan paling andal. Jalankan `npm run test:live` untuk melihat provider mana
yang sedang bermasalah. Pengaturan yt-dlp ada di bagian [Konfigurasi](#%EF%B8%8F-konfigurasi).

</details>

<details>
<summary><b>YouTube error "Sign in to confirm you're not a bot"</b></summary>

<br>

YouTube memblokir IP server/VPS (datacenter). Agar `.ytmp3`, `.ytmp4`, dan `.play` jalan,
bot butuh **cookies akun YouTube** dan **deno**:

1. **Pakai akun Google cadangan**, bukan akun utama, karena ada risiko kena limit atau ban.
2. Di PC, buka **Firefox**, login YouTube dengan akun itu, lalu putar satu video.
   Setelah itu buka jendela **Private/Incognito baru**, login di sana, buka
   `youtube.com/robots.txt`, export cookies, lalu **tutup jendela private** (supaya
   cookies tidak langsung diganti YouTube).
3. Export cookies ke format Netscape `cookies.txt`. Cara paling aman memakai yt-dlp di PC:
   ```bash
   yt-dlp --cookies-from-browser firefox --cookies cookies.txt --skip-download "https://www.youtube.com/watch?v=jNQXAC9IVRw"
   ```
   Chrome/Edge versi baru tidak bisa dibaca yt-dlp, jadi pakai Firefox. Hindari ekstensi
   "cookies.txt" yang tidak jelas karena ada yang terbukti malware.
4. Upload `cookies.txt` ke folder bot (sejajar `index.js`), misalnya
   `scp cookies.txt root@server:/opt/ryzubot/RyzuBot/`. File ini sudah di-`.gitignore`.
   **Jangan dibagikan**, isinya sama dengan login akun.
5. Pasang **deno** di server (dipakai yt-dlp untuk tantangan JavaScript YouTube):
   ```bash
   apt install -y unzip && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh
   ```
6. Update yt-dlp lalu tes: `./bin/yt-dlp -U && npm run test:live`, kemudian restart bot.

Cookies biasanya **kedaluwarsa sekitar 2 minggu** atau saat akun logout. Kalau error
muncul lagi, ulangi langkah 2 sampai 4.

</details>

<details>
<summary><b>Tombol menu tidak muncul</b></summary>

<br>

Set `MENU_STYLE=text` di `.env` lalu restart bot. Menu akan tampil sebagai teks biasa,
dan kategori tetap bisa dipilih dengan membalas angka atau mengetik `.menu <kategori>`.

</details>

## 🧩 Pengembangan

### Struktur folder

```
index.js              # koneksi WhatsApp, login, health server
ryzu.js               # handler pesan & router command
database/commands/    # satu file = satu command (name, alias, execute)
lib/                  # helper: AI, MongoDB, sticker, RPG, catur, dll
scrape/               # scraper/AI tambahan
docs/                 # dokumentasi
test/                 # smoke test & cek live API
instabox-install.sh   # installer InstaBox (systemd)
set-env.sh            # pengisi .env interaktif
reset_sesi.js         # hapus sesi lokal + MongoDB (npm run reset)
```

### Menambah command

Buat file baru di `database/commands/`:

```js
module.exports = {
  name: "halo",
  alias: ["hai"],
  execute: async ({ reply, pushname }) => {
    reply(`Halo ${pushname}!`)
  },
}
```

Restart bot, lalu `.halo` atau `.hai` langsung bisa dipakai. Konteks lain yang tersedia
di `execute`: `ryzu`, `msg`, `from`, `sender`, `args`, `q`, `prefix`, `command`,
`isGroup`, `isAdmin`, `isBotAdmin`, `isCreator`, `participants`, `quoted`.

Jalankan `npm test` sebelum push untuk memastikan semua command masih terdaftar dengan benar.

## 📄 Lisensi

Dirilis di bawah lisensi **MIT**. Lihat [`LICENSE`](LICENSE).

<div align="center">

Dibuat oleh **Ryzu** · Laporkan bug atau saran di [Issues](https://github.com/Ryhandd/RyzuBot/issues)

</div>
