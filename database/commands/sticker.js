const axios = require("axios")
const FormData = require("form-data")
const fs = require("fs")
const path = require("path")
const { downloadContentFromMessage } = require("@whiskeysockets/baileys")
const webp = require("node-webpmux")
const { getStickerAuthor, getStickerPack } = require("../../lib/phone")
const { runFfmpeg, probe, withTmpDir } = require("../../lib/ffmpeg")

const MAX_MEDIA_BYTES = 32 * 1024 * 1024
const MAX_STICKER_SECONDS = 30 // batas durasi video untuk stiker animasi

const buildExifBuffer = (pack, author) => {
  const json = {
    "sticker-pack-id": `ryzubot-${Date.now()}`,
    "sticker-pack-name": pack,
    "sticker-pack-publisher": author,
    "emojis": ["🚀"]
  }
  const exifHeader = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00])
  const jsonBuffer = Buffer.from(JSON.stringify(json), "utf-8")
  const exif = Buffer.concat([exifHeader, jsonBuffer])
  exif.writeUIntLE(jsonBuffer.length, 14, 4)
  return exif
}

// ================= STICKER MAKER =================
// Skala proporsional maks 512, lalu pad transparan ke 512x512 agar tidak gepeng di WA
const STICKER_FILTER = "format=rgba,scale='if(gt(iw,ih),512,-2)':'if(gt(iw,ih),-2,512)',pad=512:512:(512-iw)/2:(512-ih)/2:color=black@0"

async function makeSticker(buffer, isVideo = false, pack = getStickerPack(), author = getStickerAuthor()) {
  return withTmpDir(async (dir) => {
    const input = path.join(dir, "in")
    const output = path.join(dir, "out.webp")
    fs.writeFileSync(input, buffer)

    const args = isVideo
      ? ["-y", "-i", input, "-t", String(MAX_STICKER_SECONDS), "-vcodec", "libwebp", "-vf", `${STICKER_FILTER},fps=15`,
        "-loop", "0", "-preset", "default", "-an", "-vsync", "0", output]
      : ["-y", "-i", input, "-vcodec", "libwebp", "-vf", STICKER_FILTER, output]
    try {
      await runFfmpeg(args)
    } catch (e) {
      console.error("[STICKER]", e.message)
      throw new Error("Gagal memproses media (ffmpeg). Pastikan file gambar/video valid.")
    }

    const img = new webp.Image()
    await img.load(output)
    img.exif = buildExifBuffer(pack, author)
    return img.save(null)
  })
}

// ================= SMEME CADANGAN (tanpa internet) =================
const FONT_FILES = [
  "C:/Windows/Fonts/impact.ttf",
  "C:/Windows/Fonts/arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
]

// Teks user ditulis ke file dan dibaca ffmpeg lewat textfile, jadi tidak pernah
// menjadi bagian dari perintah maupun filter.
async function overlayText(imgBuffer, top, bottom) {
  return withTmpDir(async (dir) => {
    fs.writeFileSync(path.join(dir, "in.jpg"), imgBuffer)
    const font = FONT_FILES.find((f) => fs.existsSync(f))
    if (font) fs.copyFileSync(font, path.join(dir, "font.ttf"))

    const filters = []
    for (const [name, text, y] of [["top.txt", top, "20"], ["bottom.txt", bottom, "h-text_h-20"]]) {
      if (!text) continue
      fs.writeFileSync(path.join(dir, name), text)
      filters.push(
        `drawtext=${font ? "fontfile=font.ttf:" : ""}textfile=${name}:expansion=none:fontsize=48:fontcolor=white:` +
        `borderw=3:bordercolor=black:x=(w-text_w)/2:y=${y}`
      )
    }
    // drawtext tidak ada di ffmpeg-static, jadi pakai ffmpeg sistem.
    await runFfmpeg(["-y", "-i", "in.jpg", ...(filters.length ? ["-vf", filters.join(",")] : []), "out.png"], { cwd: dir, bin: "ffmpeg" })
    return makeSticker(fs.readFileSync(path.join(dir, "out.png")), false)
  })
}

// ================= QC CADANGAN (tanpa server) =================
function wrapText(text, max) {
  const lines = []
  for (const para of text.split("\n")) {
    let line = ""
    for (let word of para.split(/\s+/)) {
      while (word.length > max) {
        if (line) { lines.push(line); line = "" }
        lines.push(word.slice(0, max))
        word = word.slice(max)
      }
      if (line && line.length + 1 + word.length > max) { lines.push(line); line = word }
      else line = line ? `${line} ${word}` : word
    }
    lines.push(line)
  }
  return lines
}

/** Kartu putih berisi foto profil bulat, nama, dan teks. */
async function quoteCard(name, text, photoUrl) {
  // Font biasa tidak punya emoji dan akan menampilkannya sebagai kotak
  const clean = (t) => String(t || "").replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, "").trim()
  const photo = photoUrl
    ? await axios.get(photoUrl, { responseType: "arraybuffer", timeout: 10000 }).then((r) => Buffer.from(r.data)).catch(() => null)
    : null

  return withTmpDir(async (dir) => {
    const left = photo ? 116 : 24
    const lines = wrapText(clean(text), photo ? 19 : 24).slice(0, 10)
    const height = Math.max(photo ? 112 : 0, 72 + lines.length * 38 + 16)
    const font = FONT_FILES.slice(1).find((f) => fs.existsSync(f))
    if (font) fs.copyFileSync(font, path.join(dir, "font.ttf"))
    fs.writeFileSync(path.join(dir, "name.txt"), clean(name).slice(0, 22) || "User")

    const draw = (file, size, color, y) =>
      `drawtext=${font ? "fontfile=font.ttf:" : ""}textfile=${file}:expansion=none:fontsize=${size}:fontcolor=${color}:x=${left}:y=${y}`
    const texts = [draw("name.txt", 26, "0x1f7aec", 20)]
    lines.forEach((line, i) => {
      if (!line) return
      fs.writeFileSync(path.join(dir, `l${i}.txt`), line)
      texts.push(draw(`l${i}.txt`, 30, "0x111111", 62 + i * 38))
    })

    const args = ["-y", "-f", "lavfi", "-i", `color=c=white:s=512x${height}`]
    let filter = `[0]${texts.join(",")}[out]`
    if (photo) {
      fs.writeFileSync(path.join(dir, "pp"), photo)
      args.push("-i", "pp")
      filter = "[1]scale=80:80:force_original_aspect_ratio=increase,crop=80:80,format=rgba," +
        "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-39.5,Y-39.5),40),255,0)'[pp];" +
        `[0]${texts.join(",")}[card];[card][pp]overlay=18:16[out]`
    }
    await runFfmpeg([...args, "-filter_complex", filter, "-map", "[out]", "-frames:v", "1", "out.png"], { cwd: dir, bin: "ffmpeg" })
    return fs.readFileSync(path.join(dir, "out.png"))
  })
}

// ================= STIKER ANIMASI -> MP4 =================
// ffmpeg tidak bisa membaca webp animasi, jadi frame didekode node-webpmux lalu
// disusun di atas kanvas (frame webp sering hanya berisi bagian yang berubah).
async function animatedWebpToMp4(buffer) {
  await webp.Image.initLib()
  const img = new webp.Image()
  await img.load(buffer)
  const frames = img.frames || []
  if (!frames.length) throw new Error("Stiker tidak punya frame animasi")

  const { width, height } = img
  if (width * height > 1024 * 1024 || frames.length > 600) throw new Error("Stiker animasi terlalu besar")
  const avgDelay = frames.reduce((a, f) => a + (f.delay || 100), 0) / frames.length
  const fps = Math.min(30, Math.max(5, Math.round(1000 / avgDelay)))

  return withTmpDir(async (dir) => {
    const raw = path.join(dir, "frames.rgba")
    const output = path.join(dir, "out.mp4")
    const canvas = Buffer.alloc(width * height * 4)

    for (let i = 0; i < frames.length; i++) {
      const f = frames[i]
      const x0 = f.x || 0
      const y0 = f.y || 0
      const px = Buffer.from(await img.getFrameData(i))
      for (let y = 0; y < f.height && y0 + y < height; y++) {
        for (let x = 0; x < f.width && x0 + x < width; x++) {
          const s = (y * f.width + x) * 4
          const d = ((y0 + y) * width + x0 + x) * 4
          const a = px[s + 3]
          if (a === 255 || !f.blend) px.copy(canvas, d, s, s + 4)
          else if (a > 0) {
            for (let c = 0; c < 3; c++) canvas[d + c] = (px[s + c] * a + canvas[d + c] * (255 - a)) / 255
            canvas[d + 3] = Math.max(a, canvas[d + 3])
          }
        }
      }
      await fs.promises.appendFile(raw, canvas)
      if (f.dispose) {
        for (let y = y0; y < Math.min(height, y0 + f.height); y++) {
          canvas.fill(0, (y * width + x0) * 4, (y * width + Math.min(width, x0 + f.width)) * 4)
        }
      }
    }

    // libx264 butuh dimensi genap
    await runFfmpeg([
      "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-framerate", String(fps), "-i", raw,
      "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "fast",
      "-movflags", "+faststart", output
    ])
    return fs.readFileSync(output)
  })
}

/** Frame pertama stiker animasi (rgba), atau null kalau stikernya tidak bergerak. */
async function firstFrame(buffer) {
  await webp.Image.initLib()
  const img = new webp.Image()
  await img.load(buffer)
  if (!img.frames?.length) return null
  const { width, height } = img.frames[0]
  return { width, height, data: Buffer.from(await img.getFrameData(0)) }
}

// ================= UTIL =================
async function genBrat(text, outPath) {
  const url = `https://api.siputzx.my.id/api/m/brat?text=${encodeURIComponent(text)}`
  const res = await axios.get(url, { responseType: "arraybuffer" })
  fs.writeFileSync(outPath, res.data)
}

async function uploadToQuax(buffer) {
  const form = new FormData()
  form.append("files[]", buffer, { filename: "img.jpg", contentType: "image/jpeg" })
  const res = await axios.post("https://qu.ax/upload.php", form, {
    headers: {
      ...form.getHeaders(),
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    },
    timeout: 30000
  })
  if (res.data && res.data.success && res.data.files && res.data.files[0]) {
    return res.data.files[0].url
  }
  throw new Error("qu.ax upload failed")
}

async function uploadToTmpfiles(buffer) {
  const form = new FormData()
  form.append("file", buffer, { filename: "img.jpg", contentType: "image/jpeg" })
  const res = await axios.post("https://tmpfiles.org/api/v1/upload", form, {
    headers: form.getHeaders(),
    timeout: 20000
  })
  const url = res.data.data.url.replace("tmpfiles.org/", "tmpfiles.org/dl/")
  return url
}

async function uploadToCatbox(buffer) {
  const form = new FormData()
  form.append("reqtype", "fileupload")
  form.append("fileToUpload", buffer, { filename: "img.jpg", contentType: "image/jpeg" })
  const res = await axios.post("https://catbox.moe/user/api.php", form, {
    headers: {
      ...form.getHeaders(),
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    },
    timeout: 30000
  })
  return res.data.trim()
}

async function uploadImage(buffer) {
  try {
    const url = await uploadToQuax(buffer)
    if (url && url.startsWith("https://")) return url
    throw new Error("qu.ax gagal")
  } catch (e0) {
    console.warn("[SMEME] qu.ax gagal, mencoba Catbox:", e0.message)
    try {
      const url = await uploadToCatbox(buffer)
      if (url && url.startsWith("https://")) return url
      throw new Error("Catbox gagal")
    } catch (e1) {
      console.warn("[SMEME] Catbox gagal, fallback ke tmpfiles:", e1.message)
      try {
        return await uploadToTmpfiles(buffer)
      } catch (e2) {
        console.error("[SMEME] Semua upload gagal:", e2.message)
        throw new Error("Upload gambar gagal")
      }
    }
  }
}

// ================= HELPER =================
async function downloadMedia(message, type) {
  const stream = await downloadContentFromMessage(message, type)
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > MAX_MEDIA_BYTES) throw new Error(`File terlalu besar (maks ${MAX_MEDIA_BYTES / 1024 / 1024} MB)`)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

function getQuoted(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.quotedMessage || null
}

function getImage(msg) {
  const q = getQuoted(msg)
  return (
    q?.imageMessage ||
    q?.viewOnceMessageV2?.message?.imageMessage ||
    msg.message?.imageMessage ||
    null
  )
}

// ================= COMMAND =================
module.exports = {
  quoteCard,
  name: "sticker",
  alias: ["s", "stiker", "smeme", "qc", "wm", "brat", "vbrat", "toimg", "tovideo", "tovid"],
  async execute({ ryzu, from, msg, command, q, reply, prefix, pushname, sender }) {

    // ================= S / STIKER =================
    if (["sticker", "s", "stiker"].includes(command)) {
      const quoted = getQuoted(msg)
      const media =
        quoted?.imageMessage ||
        quoted?.videoMessage ||
        quoted?.stickerMessage ||
        msg.message?.imageMessage ||
        msg.message?.videoMessage

      if (!media) return reply("Reply gambar / video / sticker")

      let type = "image"
      if (quoted?.videoMessage || msg.message?.videoMessage) type = "video"
      if (quoted?.stickerMessage) type = "sticker"

      const isVideo = type === "video"
      const buffer = await downloadMedia(media, type)
      // Ukuran proporsional, tidak di-crop
      const sticker = await makeSticker(buffer, isVideo)

      return ryzu.sendMessage(from, { sticker }, { quoted: msg })
    }

    // ================= SMEME =================
    if (command === "smeme") {
      const image = getImage(msg)
      if (!image) return reply(`Reply gambar + teks\nContoh: ${prefix}smeme atas|bawah`)

      if (!q || !q.includes("|")) return reply(`Format salah!\nContoh: ${prefix}smeme teks atas|teks bawah`)

      const [rawTop, rawBottom] = q.split("|").map((t) => t.trim())
      const top = (rawTop || "_").replace(/_/g, "__")
      const bottom = (rawBottom || "_").replace(/_/g, "__")

      reply("⏳ Membuat smeme...")

      let imgBuffer
      try {
        imgBuffer = await downloadMedia(image, "image")
      } catch (e) {
        return reply("❌ Gagal download gambar.")
      }

      const dims = await withTmpDir((dir) => {
        const file = path.join(dir, "in.jpg")
        fs.writeFileSync(file, imgBuffer)
        return probe(file)
      }).catch(() => null)

      const origW = dims?.width || 512
      const origH = dims?.height || 512
      console.log(`[SMEME] Dimensi asli: ${origW}x${origH}`)

      try {
        const imageUrl = await uploadImage(imgBuffer)
        console.log("[SMEME] Image URL:", imageUrl)

        const bgEncoded = encodeURIComponent(imageUrl)
        const topEncoded = encodeURIComponent(top)
        const botEncoded = encodeURIComponent(bottom)

        // Gunakan dimensi asli, tanpa watermark (hapus font impact supaya default, tidak ada logo)
        // memegen tidak menambah watermark sendiri, pastikan tidak ada param watermark
        const memeUrl = `https://api.memegen.link/images/custom/${topEncoded}/${botEncoded}.png?background=${bgEncoded}&width=${origW}&height=${origH}`
        console.log("[SMEME] Meme URL:", memeUrl)

        const meme = await axios.get(memeUrl, {
          responseType: "arraybuffer",
          timeout: 30000,
          headers: { "User-Agent": "Mozilla/5.0" }
        })

        if (!meme.data || meme.data.byteLength < 1000) {
          throw new Error("Response meme terlalu kecil")
        }

        // Buat stiker dengan dimensi proporsional (tidak paksa 512x512)
        const sticker = await makeSticker(Buffer.from(meme.data), false)
        return ryzu.sendMessage(from, { sticker }, { quoted: msg })

      } catch (e) {
        console.error("[SMEME] Error:", e.message)

        // Fallback: tempel teks langsung pakai ffmpeg, dimensi asli
        try {
          console.log("[SMEME] Mencoba fallback ffmpeg overlay...")
          const sticker = await overlayText(imgBuffer, rawTop, rawBottom)
          return ryzu.sendMessage(from, { sticker }, { quoted: msg })
        } catch (fallbackErr) {
          console.error("[SMEME] Fallback juga gagal:", fallbackErr.message)
          return reply("❌ Gagal membuat smeme. Coba lagi nanti.")
        }
      }
    }

    // ================= QC =================
    if (command === "qc") {
      if (!q) return reply("Teksnya mana?")
      const pp = await ryzu.profilePictureUrl(sender, "image").catch(() => null)

      let buffer
      try {
        const res = await axios.post("https://bot.lyo.su/quote/generate", {
          type: "quote",
          format: "png",
          backgroundColor: "#ffffff",
          width: 512,
          height: 512,
          scale: 2,
          messages: [{
            avatar: true,
            from: { name: pushname, ...(pp && { photo: { url: pp } }) },
            text: q
          }]
        }, { timeout: 8000 })
        buffer = Buffer.from(res.data.result.image, "base64")
      } catch (e) {
        console.warn("[QC] server quote gagal, dibuat lokal:", e.message)
      }

      try {
        const sticker = await makeSticker(buffer || await quoteCard(pushname, q, pp), false)
        return ryzu.sendMessage(from, { sticker }, { quoted: msg })
      } catch (e) {
        console.error("[QC]", e.message)
        return reply("❌ QC error.")
      }
    }

    // ================= BRAT (STATIC) =================
    if (command === "brat") {
      if (!q) return reply("Teksnya mana?")
      try {
        const res = await axios.get(`https://api.siputzx.my.id/api/m/brat?text=${encodeURIComponent(q)}`, { responseType: "arraybuffer" })
        const sticker = await makeSticker(res.data)
        return ryzu.sendMessage(from, { sticker }, { quoted: msg })
      } catch {
        return reply("❌ Error server.")
      }
    }

    // ================= VBRAT (ANIMASI) =================
    if (command === "vbrat") {
      if (!q) return reply("Teksnya mana?")
      const words = q.split(" ").slice(0, 6)
      if (words.length < 2) return reply("Minimal 2 kata biar jadi animasi.")

      reply("⏳ Membuat brat animasi...")
      try {
        const videoBuffer = await withTmpDir(async (dir) => {
          let list = ""
          for (let i = 0; i < words.length; i++) {
            await genBrat(words.slice(0, i + 1).join(" "), path.join(dir, `brat_${i}.png`))
            list += `file 'brat_${i}.png'\nduration 0.45\n`
          }
          fs.writeFileSync(path.join(dir, "list.txt"), list)
          await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-pix_fmt", "yuv420p", "-movflags", "faststart", "out.mp4"], { cwd: dir })
          return fs.readFileSync(path.join(dir, "out.mp4"))
        })
        const sticker = await makeSticker(videoBuffer, true)
        await ryzu.sendMessage(from, { sticker }, { quoted: msg })
      } catch (e) {
        console.error(e)
        reply("❌ Gagal membuat vbrat.")
      }
    }

    // ================= WM =================
    if (command === "wm") {
      const quoted = getQuoted(msg)
      if (!quoted?.stickerMessage) return reply("Reply stikernya.")
      // .wm            -> hapus watermark sama sekali
      // .wm |Ryhnd.    -> hanya author "Ryhnd." (teks abu-abu)
      // .wm Ryhnd.|    -> hanya pack "Ryhnd." (teks putih/tebal)
      // .wm Punya|Ryhnd. -> pack + author
      // Bagian yang dikosongkan tetap kosong (tidak diisi default bot).
      const text = (q || "").trim()
      const sep = text.indexOf("|")
      if (text && sep === -1) {
        return reply(
          `Format: ${prefix}wm Pack|Author\n` +
          `• ${prefix}wm |Ryhnd. → hanya teks abu-abu\n` +
          `• ${prefix}wm Ryhnd.| → hanya teks putih\n` +
          `• ${prefix}wm → hapus watermark`
        )
      }
      const pack = text ? text.slice(0, sep).trim() : ""
      const author = text ? text.slice(sep + 1).trim() : ""

      try {
        const buffer = await downloadMedia(quoted.stickerMessage, "sticker")
        const img = new webp.Image()
        await img.load(buffer)

        // Kosong dua-duanya = buang EXIF, jadi stiker tanpa watermark.
        img.exif = pack || author ? buildExifBuffer(pack, author) : undefined

        const stickerWithExif = await img.save(null)
        return ryzu.sendMessage(from, { sticker: stickerWithExif }, { quoted: msg })
      } catch (e) {
        console.error("WM Error:", e)
        return reply("❌ Gagal menyisipkan WM.")
      }
    }

    // ================= TOIMG =================
    if (command === "toimg") {
      const quoted = getQuoted(msg)
      if (!quoted?.stickerMessage) return reply("Reply stikernya.")

      try {
        const buffer = await downloadMedia(quoted.stickerMessage, "sticker")
        const image = await withTmpDir(async (dir) => {
          const input = path.join(dir, "in.webp")
          const output = path.join(dir, "out.png")
          const frame = await firstFrame(buffer)
          if (frame) {
            fs.writeFileSync(input, frame.data)
            await runFfmpeg(["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${frame.width}x${frame.height}`, "-i", input, "-frames:v", "1", output])
            return fs.readFileSync(output)
          }
          fs.writeFileSync(input, buffer)
          await runFfmpeg(["-y", "-i", input, output])
          return fs.readFileSync(output)
        })
        await ryzu.sendMessage(from, { image }, { quoted: msg })
      } catch (e) {
        console.error(e)
        reply("❌ Gagal convert ke gambar.")
      }
    }

    // ================= TOVIDEO =================
    if (["tovideo", "tovid"].includes(command)) {
      const quoted = getQuoted(msg)
      if (!quoted?.stickerMessage) return reply("Reply stikernya.")
      if (!quoted.stickerMessage.isAnimated) return reply("Stiker yang dibalas bukan stiker animasi.")

      try {
        const buffer = await downloadMedia(quoted.stickerMessage, "sticker")
        const video = await animatedWebpToMp4(buffer)
        await ryzu.sendMessage(from, { video, mimetype: "video/mp4" }, { quoted: msg })
      } catch (e) {
        console.error("[TOVID ERROR]:", e.message)
        reply("❌ Gagal convert ke video. Pastikan stiker animasi valid.")
      }
    }
  }
}
