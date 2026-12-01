/**
 * Test integrasi yt-dlp: unduh binary otomatis (jika belum ada) lalu download
 * video dari server HTTP lokal → cek hasil MP4 & konversi MP3.
 * Dilewati (exit 0) jika binary yt-dlp tidak bisa didapat (mis. offline).
 *
 * Jalankan: npm run test:ytdlp
 */

"use strict"

const assert = require("assert")
const fs = require("fs")
const os = require("os")
const path = require("path")
const http = require("http")
const { spawnSync } = require("child_process")
const FFMPEG = require("ffmpeg-static")
const { getYtdlp, ytdlpDownload } = require("../lib/downloader")
const { isMp3 } = require("../lib/youtube")

async function main() {
  const tmpRoot = path.join(__dirname, "..", "tmp")
  const listYtdlp = () => (fs.existsSync(tmpRoot) ? fs.readdirSync(tmpRoot).filter((f) => f.startsWith("ytdlp_")) : [])
  const before = new Set(listYtdlp())
  const bin = await getYtdlp()
  if (!bin) {
    console.log("⏭️  yt-dlp tidak tersedia (offline?) — test dilewati")
    return
  }
  const ver = spawnSync(bin, ["--version"]).stdout.toString().trim()
  console.log("  ✅ yt-dlp siap:", bin, ver)

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryzu-ytdlp-"))
  const mp4 = path.join(tmp, "clip.mp4")
  const r = spawnSync(FFMPEG, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=green:s=64x64:d=2", "-f", "lavfi", "-i", "sine=f=330:d=2", "-shortest", "-c:v", "libx264", "-c:a", "aac", mp4])
  assert.equal(r.status, 0, "ffmpeg gagal")

  const server = http.createServer((req, res) => {
    const data = fs.readFileSync(mp4)
    res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": data.length })
    res.end(data)
  }).listen(0, "127.0.0.1")
  await new Promise((r) => server.once("listening", r))
  const url = `http://127.0.0.1:${server.address().port}/clip.mp4`

  let failed = 0
  try {
    const v = await ytdlpDownload(url, { audio: false, timeoutMs: 60_000, allowGeneric: true })
    assert.ok(v.buffer.length > 1000)
    assert.equal(v.buffer.slice(4, 8).toString(), "ftyp")
    console.log("  ✅ download video →", v.ext, v.buffer.length, "byte")

    const a = await ytdlpDownload(url, { audio: true, timeoutMs: 60_000, allowGeneric: true })
    assert.ok(isMp3(a.buffer), "hasil audio bukan mp3")
    console.log("  ✅ download audio → mp3", a.buffer.length, "byte")
  } catch (e) {
    failed++
    console.log("  ❌", e.message)
  } finally {
    server.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  const leftovers = listYtdlp().filter((f) => !before.has(f))
  if (leftovers.length) { failed++; console.log("  ❌ file tmp tertinggal:", leftovers) }
  process.exit(failed ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
