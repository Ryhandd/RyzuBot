# 🤖 RyzuBot

Bot WhatsApp multi-fungsi berbasis [Baileys](https://github.com/WhiskeySockets/Baileys)
(`@whiskeysockets/baileys`). Bisa dipakai di grup maupun private chat.

**Fitur utama**

- 🎵 **Downloader**: YouTube (MP3/MP4), TikTok, Instagram, Facebook, Spotify, MediaFire, Scribd
- 🧷 **Sticker**: gambar/video ke sticker, meme, quote card, brat, audio sticker (`.sa`, gambar/video + audio maks 25 detik, lebih panjang dipotong otomatis)
- 🤖 **AI**: tanya jawab, chatbot Shimi/Simi, buat gambar, perjelas foto, text-to-speech
- 🎲 **Game**: tebak-tebakan, tic-tac-toe, suit, family100, catur vs AI, Werewolf multiplayer
- ⚔️ **RPG & Ekonomi**: adventure, mining, fishing, crafting, toko, investasi, gacha, leaderboard
- 👥 **Admin grup**: kick, add, promote/demote, tagall, hidetag, hapus pesan
- 💾 **Sesi di MongoDB**: sesi WhatsApp dicadangkan otomatis, jadi pindah server tidak perlu pairing ulang
- 🩺 **Health check**: endpoint `/healthz` untuk monitor uptime
- 🛡️ **Anti dobel instance**: kalau sesi dipakai bot lain (kode `440`), bot menunggu makin lama, bukan reconnect terus-terusan

📋 **Daftar semua command: [`docs/COMMANDS.md`](docs/COMMANDS.md)**
☁️ **Deploy ke InstaBox: [`docs/deploy-instabox.md`](docs/deploy-instabox.md)**

---

## Persyaratan

- Node.js 18 atau lebih baru (disarankan 22)
- FFmpeg (untuk sticker, audio, video)
- yt-dlp (diunduh otomatis ke `./bin`), plus **deno** dan `cookies.txt` kalau YouTube minta login di VPS (lihat bagian YouTube di bawah)
- MongoDB (disarankan [MongoDB Atlas](https://www.mongodb.com/atlas) gratis)
- Nomor WhatsApp untuk bot

## Mulai cepat (lokal)

```bash
git clone https://github.com/Ryhandd/RyzuBot.git
cd RyzuBot
npm install
cp .env.example .env   # lalu isi nilainya
npm start
```

Saat pertama jalan:

- `LOGIN_METHOD=pairing`: terminal menampilkan **KODE PAIRING ANDA**. Di HP buka
  **WhatsApp → Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor
  telepon saja**, lalu masukkan kodenya.
- `LOGIN_METHOD=qr`: terminal menampilkan QR. Di HP buka **WhatsApp → Perangkat
  tertaut → Tautkan perangkat**, lalu scan QR-nya.

Setelah tersambung, kirim `.menu` ke nomor bot.

`.menu` mengirim pesan singkat dengan foto profil bot (thumbnail, tidak perlu di-download) dan tiga tombol: **Help** (panduan), **Kontak Owner** (kartu kontak owner), dan **Lihat Semua Menu** (daftar kategori dari bawah layar: pilih satu, kirim, isi menunya muncul). Setelah memilih kategori, bot mengirim pesan singkat dengan tombol **Pilih Menu** berisi perintah di kategori itu: perintah tanpa isian langsung dijalankan, yang butuh isian (mis. `.play <judul>`) menampilkan cara pakainya. Pilihan **Semua Menu** (atau ketik `.menu all`) membuka satu daftar **Pilih Menu** berisi semua perintah, dikelompokkan per kategori. Cadangan: balas pesan menu dengan angka, atau ketik `.menu games`, `.menu 3`, dst. Tombol ini tidak resmi didukung WhatsApp untuk akun biasa; kalau suatu saat tidak muncul, set env `MENU_STYLE=text`. Foto diambil dari foto profil bot; kalau gagal pakai env `MENU_IMAGE` (URL). Nama & nomor kartu kontak owner bisa diatur lewat `OWNER_NAME` dan `OWNER_CONTACT`.

Kalau `LOGIN_METHOD` kosong dan terminal interaktif, bot menanyakan mau pakai
QR atau pairing.

## Konfigurasi `.env`

Salin dari [`.env.example`](.env.example). Yang wajib diisi:

| Variabel | Keterangan |
|---|---|
| `BOT_NUMBER` | Nomor bot, angka saja dengan kode negara (`6281234567890`) |
| `OWNER_NUMBERS` | Nomor owner, pisah koma (`628111,628222`) |
| `LOGIN_METHOD` | `pairing` atau `qr` |
| `MONGO_URI` | Connection string MongoDB (`mongodb+srv://...`) |
| `AI_API_KEY` | API key AI (dipakai `.ai`, `.shimi`, `.simi`) |

Opsional:

| Variabel | Keterangan |
|---|---|
| `AI_BASE_URL`, `AI_MODEL` | Endpoint & model AI (default di `.env.example`) |
| `DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Fallback AI |
| `BETABOTZ_KEY`, `ONEPUNYA_KEY` | Downloader YouTube (`.play`, `.ytmp3`, `.ytmp4`) |
| `BETA_KEY` | `.scribd` |
| `VELIXS_KEY` | `.translate`, `.id` |
| `HF_TOKEN` | `.aiimg` |
| `ELEVENLABS_API_KEY`, `VOICE_ID` | `.say` (text-to-speech) |
| `STICKER_PACK`, `STICKER_AUTHOR` | Watermark sticker (default: nomor bot) |
| `PORT` | Port health check, default `3000` |
| `RESET_SESSION` | `true` untuk hapus sesi lama saat start |
| `FORCE_TAKEOVER` | `true` untuk paksa ambil alih dari instance lain |

> [!IMPORTANT]
> `.env` berisi rahasia. Jangan pernah di-commit (sudah ada di `.gitignore`).

## Deploy

### InstaBox (disarankan, 24/7)

Bot berjalan sebagai service systemd `ryzubot` di `/opt/ryzubot/RyzuBot`.

```bash
# pasang (jalankan 2x: pertama membuat .env, kedua menyalakan service)
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash
bash /opt/ryzubot/RyzuBot/set-env.sh
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash

# lihat kode pairing
sudo journalctl -u ryzubot -f

# update
cd /opt/ryzubot/RyzuBot && git pull && npm install --omit=dev && sudo systemctl restart ryzubot
```

Panduan lengkap, termasuk reset sesi dan troubleshooting:
**[`docs/deploy-instabox.md`](docs/deploy-instabox.md)**.
Supaya mesin tidak auto-pause: [`docs/uptime-robot.md`](docs/uptime-robot.md).

### Lainnya

- **PM2**: `pm2 start ecosystem.config.json` (sesuaikan `cwd` di file itu).
- **Docker**: `docker build -t ryzubot . && docker run -d --env-file .env -p 3000:3000 ryzubot`.
  Pakai `LOGIN_METHOD=pairing`, lalu `docker logs -f <container>` untuk kode pairing.
- **Railway / Heroku**: otomatis memakai `Procfile` (`worker: node index.js`). Isi
  variabel `.env` di dashboard, kode pairing muncul di log deploy.
- **Pterodactyl**: upload repo (tanpa `node_modules`), buat `.env` di File Manager,
  set entrypoint `index.js`, lalu Start. Kode pairing muncul di Console.

## Tes sebelum deploy

| Perintah | Isi |
|---|---|
| `npm test` | Smoke test **semua command + alias** (offline) dan test downloader `.tt` / `.play` / `.ytmp3` / `.ytmp4` / `.spotify` dengan API palsu |
| `npm run test:live` | Cek **live** semua API pihak ketiga dari server/PC bot (butuh internet). Kelihatan provider mana yang hidup/mati |
| `npm run test:ytdlp` | Cek yt-dlp terpasang & bisa download + konversi MP3 |
| `npm run test:sa` | Test lengkap Sound Sticker (`.sa`) |

### Downloader & yt-dlp
`.tt`, `.ytmp3`/`.ytmp4`/`.play`, `.spotify`, `.ig`, `.fb` mencoba beberapa provider berurutan
(tikwm, siputzx, savefrom, onepunya/betabotz bila key diisi) dengan **yt-dlp** sebagai cadangan paling andal.
Binary yt-dlp resmi diunduh otomatis ke `./bin` saat pertama dipakai. Env opsional:

```env
YTDLP_PATH=          # pakai binary yt-dlp sendiri
YTDLP_COOKIES=       # path cookies.txt (default: ./cookies.txt di folder bot, dipakai otomatis bila ada)
YTDLP_PROXY=         # opsional, mis. socks5://user:pass@host:1080 (proxy residensial)
YTDLP_AUTO_DOWNLOAD= # isi 0 untuk mematikan unduh otomatis
YTDLP_DISABLE=       # isi 1 untuk mematikan yt-dlp sama sekali
```

### YouTube error "Sign in to confirm you're not a bot"
YouTube memblokir IP server/VPS (datacenter). Agar `.ytmp3` / `.ytmp4` / `.play` jalan, bot butuh **cookies akun YouTube + deno**:

1. **Pakai akun Google cadangan** (bukan akun utama, ada risiko kena limit/ban).
2. Di PC, buka **Firefox** → login YouTube dengan akun itu → buka satu video sampai bisa diputar.
   Lalu buka jendela **Private/Incognito baru**, login di sana, buka `youtube.com/robots.txt`, export cookies, lalu **tutup jendela private** (supaya cookies tidak langsung diganti YouTube).
3. Export cookies ke format Netscape `cookies.txt`, paling aman langsung pakai yt-dlp di PC:
   ```bash
   yt-dlp --cookies-from-browser firefox --cookies cookies.txt --skip-download "https://www.youtube.com/watch?v=jNQXAC9IVRw"
   ```
   (Chrome/Edge versi baru tidak bisa dibaca yt-dlp, pakai Firefox. Hindari ekstensi "cookies.txt" yang tidak jelas karena ada yang terbukti malware.)
4. Upload `cookies.txt` ke folder bot (sejajar `index.js`), mis. `scp cookies.txt root@server:/opt/ryzubot/RyzuBot/`.
   File ini sudah di-`.gitignore`, **jangan dibagikan**, isinya sama dengan login akun.
5. Pasang **deno** di server (dipakai yt-dlp untuk memecahkan tantangan JavaScript YouTube):
   ```bash
   apt install -y unzip && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh
   ```
6. Update yt-dlp lalu tes: `./bin/yt-dlp -U && npm run test:live`, lalu restart bot.

Cookies biasanya **kedaluwarsa ±2 minggu** atau saat akun logout. Kalau error muncul lagi, ulangi langkah 2–4.

## Health check

| URL | Isi |
|---|---|
| `/healthz` | `OK bot=connected ...` (200) atau `FAIL ...` (503) |
| `/health` | JSON status lengkap (bot, websocket, mongo, uptime, RAM) |
| `HEAD /` | 200 kosong |

## Manajemen sesi

- Sesi disimpan di folder `RyzuSesi/` dan dicadangkan otomatis ke MongoDB.
- Kalau folder sesi hilang (pindah server, redeploy), bot memulihkannya dari MongoDB saat start.
- Reset total (logout/ganti nomor): **matikan bot dulu**, jalankan `npm run reset`
  (pastikan sesi MongoDB ikut terhapus), lalu start ulang dan pairing lagi.
- **Hanya satu bot boleh jalan per nomor.** Bot mencatat instance aktif di MongoDB
  supaya dua proses tidak memakai sesi yang sama (penyebab umum logout `401`/`405`).
- Kalau log menampilkan `Sesi WhatsApp ini dipakai instance lain (440)`, ada bot lain
  yang memakai sesi ini. Bot menunggu 30 detik, lalu makin lama sampai maks 10 menit.
  Cari dan matikan instance lainnya: `sudo systemctl status ryzubot`, `pgrep -af index.js`,
  `pm2 ls`, atau bot di PC/hosting lain.

## Struktur folder

```
index.js              # koneksi WhatsApp, login, health server
ryzu.js               # handler pesan & router command
database/commands/    # satu file = satu command (name, alias, execute)
lib/                  # helper: AI, MongoDB, sticker, RPG, catur, dll
scrape/               # scraper/AI tambahan
docs/                 # dokumentasi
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

Restart bot, lalu `.halo` atau `.hai` langsung bisa dipakai. Konteks lain yang
tersedia di `execute`: `ryzu`, `msg`, `from`, `sender`, `args`, `q`, `prefix`,
`command`, `isGroup`, `isAdmin`, `isBotAdmin`, `isCreator`, `participants`, `quoted`.

## Lisensi

MIT
