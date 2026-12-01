# 🤖 Ryzu WhatsApp Bot

RyzuBot adalah WhatsApp Bot multi-fungsi berkinerja tinggi berbasis **Baileys (`@whiskeysockets/baileys`)** yang menyajikan berbagai fitur interaktif seperti RPG & Ekonomi, Game Seru, Game Werewolf Multiplayer, Pencarian Media (Pinterest, YouTube, dll), dan terintegrasi dengan sinkronisasi sesi Cloud ke MongoDB.

---

## 🛠️ Persyaratan Sistem
- **Node.js**: Versi `v18.x` atau lebih tinggi
- **MongoDB**: Untuk pencadangan & sinkronisasi sesi secara otomatis
- **FFmpeg**: Diperlukan untuk memproses media (audio/video/sticker)
- **Akun WhatsApp**: Berfungsi sebagai nomor bot

---

## 🔑 Konfigurasi Environment (`.env`)

Buat berkas `.env` di root direktori proyek Anda dan isi variabel berikut:

```env
# --- KONEKSI DATABASE ---
MONGO_URI=mongodb+srv://... # String koneksi MongoDB Anda

# --- KONFIGURASI WHATSAPP BOT ---
BOT_NUMBER=628xxxxxxxxx # Nomor WhatsApp utama bot (wajib menggunakan kode negara, tanpa '+' / 'spasi')
OWNER_NUMBERS=628xxxxxxxxx,628yyyyyyyyy # Daftar nomor WhatsApp owner (pisahkan dengan koma jika lebih dari satu)
LOGIN_METHOD= # Opsi: 'qr', 'pairing', atau kosongkan untuk memilih interaktif di terminal

# --- AI & TRANSLATE API KEYS ---
HF_TOKEN= # Hugging Face Token (untuk fitur AI pendukung)
OPENAI_API_KEY= # OpenAI API Key
GROQ_API_KEY= # Groq API Key
OPENROUTER_API_KEY= # OpenRouter API Key
DEEPSEEK_API_KEY= # DeepSeek API Key

# --- VOICE & AUDIO GENERATOR ---
ELEVENLABS_API_KEY= # ElevenLabs API Key (untuk Text-to-Speech)
VOICE_ID= # ElevenLabs Voice ID (contoh: GrxM8OEUWBzyFR2xP2Qd)

# --- DOWNLOADER & UTILITY APIS ---
BETABOTZ_KEY= # API Key dari api.betabotz.eu.org (untuk ytmp3, ytmp4, dll)
ONEPUNYA_KEY= # API Key dari Onepunya API
VELIXS_KEY= # API Key dari api.velixs.com (untuk ID Game Checker)
```

> [!IMPORTANT]
> - Jika menggunakan `LOGIN_METHOD=pairing`, pastikan `BOT_NUMBER` telah diisi dengan benar di berkas `.env` karena bot akan menggunakan nomor tersebut untuk meminta kode pairing ke WhatsApp.

---

## 🚀 Panduan Deployment

Pilih metode deployment yang sesuai dengan infrastruktur Anda:

### 1. 💻 Local Deployment (Windows / Linux / macOS)
Untuk menjalankan bot di komputer lokal atau Virtual Private Server (VPS) secara manual:

1. **Unduh & Pasang FFmpeg**:
   - **Windows**: Unduh FFmpeg dari situs resmi, ekstrak, dan masukkan direktori `bin` ke dalam *System Environment Variables (PATH)*.
   - **Linux (Ubuntu/Debian)**: Jalankan `sudo apt update && sudo apt install ffmpeg -y`.
   - **macOS**: Jalankan `brew install ffmpeg`.
2. **Instal Dependensi**:
   Jalankan perintah berikut di terminal/command prompt:
   ```bash
   npm install
   ```
3. **Mulai Bot**:
   Jalankan bot menggunakan perintah:
   ```bash
   npm start
   ```

---

### 2. 🎛️ Pterodactyl Panel (Shared Hosting / Bot Hosting)
Pterodactyl sangat populer digunakan untuk menjalankan bot secara 24/7 di layanan hosting bot:

1. **Persiapkan File**:
   - Kompres seluruh isi folder `RyzuBot` ke dalam format `.zip` (kecuali folder `node_modules` dan `.env` lokal).
   - Masuk ke File Manager di panel Pterodactyl Anda, unggah berkas `.zip` tersebut, lalu ekstrak.
2. **Konfigurasi Environment**:
   - Buat berkas baru bernama `.env` menggunakan fitur editor di panel File Manager.
   - Salin isi dari konfigurasi environment di atas dan isi nilainya.
3. **Konfigurasi Startup**:
   - Masuk ke tab **Startup** di Pterodactyl.
   - Pastikan **JS File / Entrypoint** diatur ke `index.js`.
   - Jika ada variabel `Metode Login` di startup panel, sesuaikan atau biarkan bot membaca dari `.env`.
4. **Instalasi Dependensi**:
   - Masuk ke tab **Console** lalu klik tombol **Start**. 
   - Sebagian besar *Egg* Node.js pada Pterodactyl akan mendeteksi `package.json` secara otomatis dan melakukan `npm install` sebelum menjalankan bot.
   - Jika bot gagal berjalan karena dependensi hilang, klik tombol **Reinstall** pada menu pengaturan server Pterodactyl Anda.
5. **Koneksi WhatsApp**:
   - Lihat konsol Pterodactyl Anda. QR Code (ASCII) atau Pairing Code akan tercetak di log konsol. Gunakan kode tersebut untuk menautkan perangkat WhatsApp Anda.

---

### 3. 🚂 Railway Deployment (Cloud Platform)
Untuk men-deploy bot tanpa server fisik menggunakan Railway:

1. **Hubungkan dengan GitHub**:
   Buat repositori pribadi (*private repository*) di GitHub Anda dan unggah seluruh berkas proyek `RyzuBot` (pastikan `node_modules` dan `.env` masuk ke dalam `.gitignore`).
2. **Buat Project di Railway**:
   - Masuk ke dashboard Railway, pilih **New Project** -> **Deploy from GitHub repo**.
   - Pilih repositori `RyzuBot` Anda.
3. **Tambahkan Database MongoDB (Opsional jika sudah ada)**:
   - Anda bisa menambahkan layanan MongoDB bawaan dari Railway atau menggunakan MongoDB Atlas eksternal.
4. **Konfigurasi Variabel Lingkungan (Variables)**:
   - Masuk ke tab **Variables** di Railway.
   - Masukkan seluruh isi dari berkas `.env` satu per satu sebagai key-value (terutama `MONGO_URI`, `OWNER_NUMBERS`, `BOT_NUMBER`, dll).
   - Atur `LOGIN_METHOD` menjadi `qr` atau `pairing`.
5. **Proses Deploy**:
   - Railway akan mendeteksi berkas `Procfile` secara otomatis (`worker: node index.js`) dan menjalankan bot di latar belakang.
   - Buka tab **Deployments** -> **View Logs** untuk melihat proses *generate* QR Code atau Pairing Code untuk ditautkan ke WhatsApp Anda.

### 4. ☁️ InstaBox (VPS 24/7 + Anti Auto-Pause)

InstaBox mem-pause mesin kalau tidak ada trafik masuk. Bot menyediakan endpoint
`/healthz` untuk dipantau [Uptime Robot](https://uptimerobot.com) setiap 5 menit,
sehingga mesin dianggap aktif terus.

Panduan lengkap: [`docs/uptime-robot.md`](docs/uptime-robot.md)

Ringkasnya:

1. Pasang bot: `curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash`
2. Isi `.env`: `bash /opt/ryzubot/RyzuBot/set-env.sh`
3. Cek `curl -s localhost:3000/healthz` → harus `OK bot=connected ws=open ...`
4. Daftar Uptime Robot → **Add New Monitor** → tipe **Keyword** →
   URL `http://<ip-mesin>:3000/healthz`, keyword `OK`, interval 5 menit.

Endpoint yang tersedia:

| URL | Kegunaan |
|---|---|
| `/healthz` | teks `OK ...` (200) / `FAIL ...` (503) — untuk Uptime Robot keyword |
| `/health` | JSON status lengkap (bot, ws, mongo, uptime, RAM, reconnect) |
| `HEAD /` | 200 kosong — ping ringan |

---

## 🧪 Tes Sebelum Deploy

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

---

## 💾 Manajemen Sesi (Cloud Sync)

RyzuBot dilengkapi dengan sinkronisasi sesi berbasis cloud yang sangat andal:
- **Pencadangan Otomatis**: Setiap kali ada pembaruan sesi (seperti pergantian kunci enkripsi dari Baileys), bot akan mencadangkan folder sesi (`RyzuSesi`) langsung ke database MongoDB.
- **Pemulihan Otomatis**: Jika Anda berpindah server, melakukan *redeploy*, atau folder `RyzuSesi` di lokal terhapus, bot akan mengunduh dan memulihkan sesi dari MongoDB saat startup. Anda tidak perlu melakukan scan ulang QR Code.

---

## 📋 Fitur Utama & Perintah

> [!NOTE]
> - **Dukungan Chat**: Bot dapat digunakan secara fleksibel di **Private Chat (PC)** maupun **Grup WhatsApp (GC)**.
> - **Akses Tanpa Daftar & Bebas Limit**: Seluruh fitur utama bot (AI, Downloader, Media, Games, Sticker, Tools, Fun) dapat digunakan oleh **semua pengguna tanpa perlu mendaftar (`.daftar`)** dan **tanpa batasan limit/premium**.
> - **Pendaftaran Akun (`.daftar`)**: Pendaftaran akun hanya diperlukan apabila Anda ingin menggunakan fitur **RPG & Ekonomi**.

### ⚔️ RPG & Ekonomi *(Memerlukan Registrasi `.daftar`)*
- **Registrasi & Profil**: `.register / .daftar <nama>`, `.me`, `.limit`, `.kolam`.
- **Aktivitas RPG**: `.adventure`, `.mining`, `.fishing`, `.hunt`, `.heal`.
- **Kerajinan & Perlengkapan**: `.craft`, `.upgrade`, `.repair`, `.equipment`, `.buff`.
- **Ekonomi & Toko**: `.money`, `.shop`, `.buy`, `.sell`, `.tf`, `.invest`, `.tarik`.
- **Kriminal & Peringkat**: `.maling`, `.rampok`, `.top`.
- **Hadiah & Lotre**: `.open`, `.daily`, `.weekly`, `.monthly`, `.yearly`, `.lotre`.

### 🎲 Game Interaktif & Werewolf Multiplayer *(Bisa Tanpa Daftar)*
- **Multiplayer**: `.tictactoe`, `.suit`, `.family100`.
- **Tebak-tebakan**: `.tebakgambar`, `.tebakgenshin`, `.tebakcharanime`, `.tebakheromlbb`, `.tekateki`, `.asahotak`.
- **Kasino & Klasik**: `.math`, `.judi`, `.slot`, `.chess`.
- **Werewolf Room**: `.ww join`, `.ww start`, `.ww info`, `.ww cektim`, `.ww kill`, `.ww protect`, `.ww ramal`, `.ww vote`, `.ww next`, `.ww out`, `.ww reset`, `.ww leaderboard`, `.cekrole`.

### 🔮 Fitur Lainnya *(Bisa Tanpa Daftar & Bebas Limit)*
- **Sistem Gacha**: `.gacha`, `.gacha 10`, `.gachainfo`, `.gachadex`, `.buy gacha_ticket`.
- **Pencarian Media & Keanu**: `.pinterest <query>`, `.neko`, `.waifu`, `.meme`, `.darkjokes`, `.keanu [w] [h] [-y] [-g]`.
- **Downloader**: Pengunduhan media langsung dari YouTube (audio `.play`/`.ytmp3` & video `.ytmp4`), TikTok (termasuk audio track asli), Instagram, Facebook, Scribd, dan MediaFire.
- **Utilitas & Alat**: `.screenshot / .ss <url>`, `.qr <teks/link>`, `.shorturl <url>`, `.base64`, `.biner`, `.calc`.
- **Wiki Game Database**: `.genshin / .gi` untuk eksplorasi data game Genshin Impact (karakter, senjata, artifak, musuh, dll.) dan mengunduh aset gambar/kartu karakter secara langsung.
