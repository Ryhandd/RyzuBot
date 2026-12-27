# ☁️ Deploy RyzuBot di InstaBox

Panduan ini untuk menjalankan RyzuBot 24/7 di mesin InstaBox (Debian/Ubuntu)
sebagai service systemd bernama `ryzubot`.

| Hal | Nilai |
|---|---|
| Folder bot | `/opt/ryzubot/RyzuBot` |
| Service | `ryzubot` (systemd, auto-restart, auto-start saat boot) |
| Konfigurasi | `/opt/ryzubot/RyzuBot/.env` |
| Log | `sudo journalctl -u ryzubot` |
| Port keep-alive | `3000` (`/healthz`, `/health`) |

---

## 1. Persiapan

Siapkan dulu:

1. **Nomor WhatsApp untuk bot.** Sebaiknya nomor khusus, bukan nomor pribadi.
2. **MongoDB.** Paling gampang pakai [MongoDB Atlas](https://www.mongodb.com/atlas)
   paket gratis (M0). Buat cluster, buat user database, lalu di **Network Access**
   tambahkan `0.0.0.0/0` (atau IP InstaBox). Salin connection string
   `mongodb+srv://user:pass@cluster.xxxxx.mongodb.net/ryzu`.
   MongoDB dipakai untuk menyimpan sesi WhatsApp dan data RPG, jadi bot tidak
   perlu pairing ulang setelah pindah server atau redeploy.
3. **API key AI** (`AI_API_KEY`) untuk `.ai`, `.shimi`, `.simi`.
4. Akses `sudo` di terminal InstaBox. Cek dengan `sudo -v`.

## 2. Pasang bot

Di terminal InstaBox:

```bash
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash
```

Skrip ini memasang `git`, `ffmpeg`, build tools, Node.js 22, meng-clone repo ke
`/opt/ryzubot/RyzuBot`, lalu membuat `.env` dari `.env.example`.

Pada run pertama skrip **berhenti** karena `.env` masih kosong. Itu normal.

## 3. Isi `.env`

Cara termudah (tanpa editor, tinggal jawab pertanyaan):

```bash
bash /opt/ryzubot/RyzuBot/set-env.sh
```

Atau edit manual:

```bash
nano /opt/ryzubot/RyzuBot/.env
```

Isi minimal yang wajib:

```env
BOT_NUMBER=6281234567890        # nomor bot, angka saja, pakai kode negara
OWNER_NUMBERS=6281234567890     # nomor owner, pisah koma kalau lebih dari satu
LOGIN_METHOD=pairing            # pairing (disarankan di server) atau qr
AI_API_KEY=bwr_live_xxxxxxxx
MONGO_URI=mongodb+srv://user:pass@cluster.xxxxx.mongodb.net/ryzu
PORT=3000
```

Key opsional (fitur terkait tetap jalan tanpa key, tapi bisa gagal atau
pakai fallback):

| Variabel | Dipakai oleh |
|---|---|
| `BETABOTZ_KEY`, `ONEPUNYA_KEY` | `.play`, `.ytmp3`, `.ytmp4` (`BETABOTZ_KEY` juga untuk `.remini` dan `.scribd`) |
| `VELIXS_KEY` | `.translate`, `.id` |
| `HF_TOKEN` | `.aiimg` |
| `ELEVENLABS_API_KEY`, `VOICE_ID` | `.say` |
| `DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | fallback AI |
| `STICKER_PACK`, `STICKER_AUTHOR` | watermark sticker (default nomor bot) |
| `RESET_SESSION` | `true` = hapus sesi lama saat start (lihat bagian 7) |
| `FORCE_TAKEOVER` | `true` = paksa ambil alih kalau ada instance lain yang masih tercatat hidup |

Daftar lengkap ada di [`.env.example`](../.env.example).

> [!IMPORTANT]
> Jangan pernah commit `.env` ke GitHub. File ini sudah ada di `.gitignore`
> dan izinnya `600` (hanya bisa dibaca user kamu).

## 4. Jalankan installer lagi

```bash
curl -fsSL https://raw.githubusercontent.com/Ryhandd/RyzuBot/main/instabox-install.sh | bash
```

Sekarang skrip memasang paket Node, mendaftarkan service `ryzubot`, lalu
menyalakannya. Di akhir, skrip menampilkan 40 baris log terakhir.

## 5. Tautkan WhatsApp (kode pairing)

Kode pairing muncul di log service. Buka log live:

```bash
sudo journalctl -u ryzubot -f
```

Cari baris:

```
KODE PAIRING ANDA: ABCD-EFGH
```

Lalu di HP nomor bot: **WhatsApp → Perangkat tertaut → Tautkan perangkat →
Tautkan dengan nomor telepon saja**, masukkan kode tersebut. Kode cepat
kedaluwarsa, jadi masukkan segera.

Kalau sudah tersambung, log menampilkan status koneksi terbuka. Tekan
`Ctrl+C` untuk keluar dari log (bot tetap jalan).

Kode pairing tidak muncul, atau sudah kedaluwarsa? Restart service untuk
meminta kode baru:

```bash
sudo systemctl restart ryzubot
sudo journalctl -u ryzubot -f
```

### Alternatif: scan QR dari laptop

Isi dua baris ini di `.env`. `PUBLIC_URL` adalah URL port 3000 dari tab **Ports**
di dashboard InstaBox:

```env
LOGIN_METHOD=qr
PUBLIC_URL=https://3000-xxxx.instabox.tech
```

Restart bot, lalu ambil link-nya:

```bash
sudo systemctl restart ryzubot
sleep 20; sudo journalctl -u ryzubot -n 200 --no-pager | grep "LINK QR LOGIN" | tail -1
```

Buka link itu di laptop, lalu scan QR-nya dari HP nomor bot. QR di halaman itu
berganti sendiri. Link berisi token rahasia, jadi jangan dibagikan. Link baru
dibuat setiap bot start.

Kalau tiga percobaan lewat tanpa di-scan, bot berhenti sebentar (10 menit).
Klik **Tampilkan QR baru** di halaman itu untuk langsung mencoba lagi.

Tes dengan mengirim `.ping` ke nomor bot.

## 6. Update bot

Setiap ada perubahan di GitHub:

```bash
cd /opt/ryzubot/RyzuBot
git pull
npm install --omit=dev --no-audit --no-fund
sudo systemctl restart ryzubot
```

`npm install` hanya perlu kalau `package.json` berubah, tapi aman dijalankan
setiap kali. Sesi WhatsApp tidak hilang saat update, jadi tidak perlu pairing
ulang.

Alternatif satu baris: jalankan lagi installer dari langkah 4. Installer
melakukan `git fetch` + `reset --hard` ke `origin/main`, memasang paket, lalu
me-restart service. `.env` tidak disentuh.

> [!WARNING]
> `reset --hard` di installer membuang perubahan lokal di folder bot. Kalau
> kamu mengedit file langsung di server, pakai `git pull` saja.

Kalau `git pull` menolak karena ada perubahan lokal:

```bash
git status            # lihat file apa yang berubah
# simpan perubahan lokal (termasuk file baru), tarik update, kembalikan perubahan.
# Rantai && berhenti di langkah pertama yang gagal.
git stash push -u -m "sebelum-update-$(date +%s)" \
  && git pull \
  && git stash pop \
  && npm install --omit=dev --no-audit --no-fund \
  && sudo systemctl restart ryzubot
```

## 7. Perintah sehari-hari

| Tujuan | Perintah |
|---|---|
| Status service | `sudo systemctl status ryzubot` |
| Log live | `sudo journalctl -u ryzubot -f` |
| 100 baris log terakhir | `sudo journalctl -u ryzubot -n 100 --no-pager` |
| Restart | `sudo systemctl restart ryzubot` |
| Stop | `sudo systemctl stop ryzubot` |
| Start | `sudo systemctl start ryzubot` |
| Cek kesehatan | `curl -s localhost:3000/healthz` |
| Status lengkap (JSON) | `curl -s localhost:3000/health` |

### Reset sesi (ganti nomor / logout / pairing ulang dari nol)

```bash
sudo systemctl stop ryzubot
cd /opt/ryzubot/RyzuBot
npm run reset                 # hapus folder RyzuSesi + sesi di MongoDB
# pastikan output ada "Sesi di MongoDB (__sesi__) telah dihapus".
# Kalau muncul "Tidak terhubung ke MongoDB", perbaiki koneksi lalu ulangi
# npm run reset. Kalau tidak, bot bisa memulihkan sesi lama dari MongoDB.
sudo systemctl start ryzubot
sudo journalctl -u ryzubot -f # tunggu KODE PAIRING ANDA
```

Cara lain (sekali pakai): buat file kosong `touch RESET_SESSION` di folder bot
lalu restart service. File itu dihapus setelah dipakai, walaupun penghapusan
sesi di MongoDB gagal. Cek log ada baris `Sesi MongoDB dihapus`; kalau tidak
ada atau MongoDB sedang tidak terhubung, pakai prosedur `npm run reset` di atas.

> Hindari `RESET_SESSION=true` di `.env` untuk service. Nilai `.env` hanya
> dibaca saat proses start, jadi selama proses itu hidup bot bisa menghapus
> sesi lagi setiap reconnect walau `.env` sudah dikembalikan ke `false`.

## 8. Cegah InstaBox auto-pause

InstaBox mem-pause mesin yang tidak menerima trafik. Pasang Uptime Robot ke
`http://<ip-atau-domain>:3000/healthz` dengan keyword `OK` tiap 5 menit.
Panduan lengkap: [`uptime-robot.md`](uptime-robot.md).

## 9. Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| Installer: `.env masih berisi placeholder` | Isi `.env` dulu (langkah 3) |
| Installer: `sudo butuh password` | Jalankan `sudo -v`, lalu ulangi installer |
| Log: `Instance lain masih hidup` | Ada proses bot lain (mis. `npm start` manual di terminal) memakai sesi yang sama. Matikan proses itu. Kalau yakin tidak ada, tunggu 3 menit atau set `FORCE_TAKEOVER=true` sekali |
| Log: `dipakai instance lain (440)` | Ada bot lain dengan sesi yang sama (mis. `npm start` manual, PM2, atau bot di PC). Cek `pgrep -af index.js` dan `pm2 ls`, matikan yang lain. Bot menunggu sendiri (30 detik sampai 10 menit) lalu mencoba lagi |
| `.ytmp3` / `.play` error "Sign in to confirm you're not a bot" | YouTube memblokir IP VPS. Pasang `cookies.txt` dan deno, lihat bagian YouTube di [README](../README.md) |
| Log: `connection closed` berulang, `401` / `405` | Sesi tidak valid / logout dari HP. Lakukan reset sesi (langkah 7) |
| Log: `Gagal meminta kode pairing` | `BOT_NUMBER` salah format (harus `628...`, tanpa `+`/spasi), atau terlalu sering minta kode. Tunggu beberapa menit lalu restart |
| `/healthz` menjawab `FAIL` | Proses hidup tapi WhatsApp putus. Lihat log |
| MongoDB gagal konek | Cek `MONGO_URI` dan whitelist IP di Atlas (**Network Access**) |
| Sticker/audio gagal | Pastikan `ffmpeg -version` jalan |
| `better-sqlite3` error setelah upgrade Node | `cd /opt/ryzubot/RyzuBot && npm rebuild better-sqlite3 --build-from-source` lalu restart |
| Service mati karena RAM | Service dibatasi `MemoryMax=800M`. Cek `sudo systemctl status ryzubot`, systemd otomatis menyalakan ulang |

> [!NOTE]
> Jangan jalankan `npm start` manual selagi service `ryzubot` aktif. Dua proses
> dengan sesi yang sama akan saling menendang dari WhatsApp. Kalau perlu
> menjalankan manual, `sudo systemctl stop ryzubot` dulu.
