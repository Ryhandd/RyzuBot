/**
 * Comprehensive Automated Test Suite for Native WhatsApp Sound Sticker (.sa)
 *
 * Menguji:
 * 1. Module loading & registration (audiosticker.js, lib/soundSticker.js, ryzu.js, menu.js)
 * 2. Native protobuf wire layout (field 134 -> 1 -> 26 StickerMessage -> 24:0 + 26:AudioMessage)
 *    termasuk deviceSentMessage nested encoding & normal message isolation
 * 3. FFmpeg / FFprobe media processing nyata:
 *    - Video 3 detik dengan audio -> animated WebP (yuva420p, 512x512) + OGG/Opus
 *    - Video tepat 5 detik dengan audio -> lolos & terproses
 *    - Video 10 detik -> diterima utuh (batas 25 detik)
 *    - Video 30 detik -> dipotong otomatis ke 25 detik & tetap terkirim
 *    - Audio 30 detik -> dipotong otomatis ke 25 detik saat konversi Opus
 *    - Video tanpa audio -> ditolak dengan pesan tepat
 *    - Foto + MP3 -> static WebP + OGG/Opus
 *    - Foto + OGG -> static WebP + OGG/Opus
 *    - Foto portrait (200x400), landscape (400x200), PNG transparan (alpha channel terjaga)
 *    - Video portrait (240x480), landscape (480x240), video background hitam asli, video alpha
 *    - File rusak -> error jelas & tmp bersih
 * 4. Pairing & Quoted Message (End-to-End handler dengan mock Baileys socket):
 *    - Quoted video, quoted photo, quoted audio
 *    - Isolasi 2 user bersamaan di grup yang sama
 *    - Pairing timeout + .sacancel
 *    - Audio tanpa pending foto -> pesan penolakan/penunggu tepat
 *    - Tidak pernah mengirim fallback 2 pesan terpisah
 * 5. Syntax check seluruh command file & security (.gitignore)
 */

"use strict"

const assert = require("assert")
const fs = require("fs")
const path = require("path")
const vm = require("vm")
const { spawnSync } = require("child_process")
const pb = require("protobufjs/minimal")
const { proto } = require("@whiskeysockets/baileys")

const ROOT = path.join(__dirname, "..")
const TMP_TEST = path.join(ROOT, "tmp", "_test_sa")
const FFMPEG = require("ffmpeg-static")

let passed = 0
let failed = 0

function check(cond, label) {
  if (cond) {
    console.log("  ✅", label)
    passed++
  } else {
    console.error("  ❌ FAIL:", label)
    failed++
  }
}

async function checkAsync(fn, label) {
  try {
    await fn()
    console.log("  ✅", label)
    passed++
  } catch (e) {
    console.error("  ❌ FAIL:", label, "→", e.message)
    failed++
  }
}

function genVideo(outPath, { size = "320x240", duration = 3, withAudio = true, color = "blue" } = {}) {
  const args = ["-y", "-f", "lavfi", "-i", `color=c=${color}:s=${size}:d=${duration}:r=15`]
  if (withAudio) {
    args.push("-f", "lavfi", "-i", `sine=frequency=440:duration=${duration}`)
    args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest")
  } else {
    args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-an")
  }
  args.push(outPath)
  const r = spawnSync(FFMPEG, args, { stdio: "pipe" })
  if (r.status !== 0) throw new Error("genVideo failed: " + r.stderr?.toString())
}

function genImage(outPath, { size = "320x240", color = "red", alpha = false } = {}) {
  const src = alpha ? `color=c=${color}@0.5:s=${size}:d=1,format=rgba` : `color=c=${color}:s=${size}:d=1`
  const r = spawnSync(FFMPEG, ["-y", "-f", "lavfi", "-i", src, "-frames:v", "1", outPath], { stdio: "pipe" })
  if (r.status !== 0) throw new Error("genImage failed: " + r.stderr?.toString())
}

function genAudio(outPath, { duration = 3, codec = "libmp3lame" } = {}) {
  const r = spawnSync(FFMPEG, [
    "-y", "-f", "lavfi", "-i", `sine=frequency=523:duration=${duration}`,
    "-c:a", codec, outPath
  ], { stdio: "pipe" })
  if (r.status !== 0) throw new Error("genAudio failed: " + r.stderr?.toString())
}

async function inspectWebP(buf) {
  const { Image } = require("node-webpmux")
  const fp = path.join(TMP_TEST, "_inspect.webp")
  const frameFp = path.join(TMP_TEST, "_inspect_frame0.webp")
  const cRaw = path.join(TMP_TEST, "_c.raw")
  const mRaw = path.join(TMP_TEST, "_m.raw")
  fs.writeFileSync(fp, buf)

  const img = new Image()
  await img.load(fp)

  // If animated, demux frame 0 via node-webpmux (FFmpeg webp decoder doesn't decode animated WebP)
  let decodeTarget = fp
  if (img.hasAnim && img.frames?.length) {
    const demuxed = await img.demux({ buffers: true })
    if (demuxed?.[0]) {
      fs.writeFileSync(frameFp, demuxed[0])
      decodeTarget = frameFp
    }
  }

  // format=rgba before crop avoids yuva420p odd-size crop failure
  spawnSync(FFMPEG, [
    "-y", "-v", "error", "-i", decodeTarget,
    "-vf", "format=rgba,crop=2:2:0:0", "-f", "rawvideo", "-pix_fmt", "rgba", cRaw
  ], { stdio: "pipe" })
  spawnSync(FFMPEG, [
    "-y", "-v", "error", "-i", decodeTarget,
    "-vf", "format=rgba,crop=2:2:256:256", "-f", "rawvideo", "-pix_fmt", "rgba", mRaw
  ], { stdio: "pipe" })

  const cornerRgba = fs.existsSync(cRaw) ? [...fs.readFileSync(cRaw).slice(0, 4)] : []
  const centerRgba = fs.existsSync(mRaw) ? [...fs.readFileSync(mRaw).slice(0, 4)] : []
  for (const f of [frameFp, cRaw, mRaw]) { try { fs.unlinkSync(f) } catch {} }

  return {
    width: img.width,
    height: img.height,
    hasAlpha: img.hasAlpha,
    hasAnim: img.hasAnim,
    cornerRgba,
    centerRgba,
  }
}

function parseWire(buf) {
  const r = pb.Reader.create(buf)
  const out = []
  while (r.pos < r.len) {
    const tag = r.uint32()
    const id = tag >>> 3
    const wt = tag & 7
    if (wt === 0) out.push({ id, wt, val: r.uint64() })
    else if (wt === 2) out.push({ id, wt, val: Buffer.from(r.bytes()) })
    else { r.skipType(wt); out.push({ id, wt, val: null }) }
  }
  return out
}

// Mock media downloader helper (used after loading audiosticker via _internals.setDownloadFn)
async function mockDownload(media, type) {
  if (media?._mockBuf) {
    const buf = media._mockBuf
    return (async function* () { yield buf })()
  }
  throw new Error("Unexpected real download in unit test")
}

async function run() {
  fs.mkdirSync(TMP_TEST, { recursive: true })
  console.log("\n🧪 Native Sound Sticker (.sa) Test Suite\n")

  // 1. Module Loading
  console.log("📦 1. Module Loading & Integration")
  const sa = require("../database/commands/audiosticker.js")
  sa._internals.setDownloadFn(mockDownload)
  const ss = require("../lib/soundSticker.js")
  check(sa.name === "sa", "audiosticker.name === 'sa'")
  check(Array.isArray(sa.alias) && sa.alias.includes("sacancel"), "alias includes 'sacancel'")
  check(typeof sa.execute === "function", "execute() exported")
  check(typeof ss.sendSoundSticker === "function", "lib/soundSticker.sendSoundSticker exported")

  const ryzuSrc = fs.readFileSync(path.join(ROOT, "ryzu.js"), "utf8")
  check(ryzuSrc.includes("audioMessage?.caption"), "ryzu.js reads audioMessage caption")
  check(ryzuSrc.includes("documentMessage?.caption"), "ryzu.js reads documentMessage caption")
  check(ryzuSrc.includes("ephemeralMessage"), "ryzu.js unwraps ephemeralMessage")
  check(ryzuSrc.includes("quotedMsgCtx"), "ryzu.js passes quotedMsgCtx")

  // Menu dirender dari data, jadi cek teks yang benar-benar dilihat user
  const stickerMenu = require(path.join(ROOT, "database", "commands", "menu.js")).getSubMenuText("sticker", ".")
  check(stickerMenu.includes(".sa —") && stickerMenu.includes(".sacancel"), "menu.js includes .sa and .sacancel")

  const gi = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8")
  check(gi.includes(".env") && gi.includes("RyzuSesi") && gi.includes("tmp"), ".gitignore protects secrets/session/tmp")

  // 2. Protobuf Wire Layout
  console.log("\n🧬 2. Native Protobuf Wire Layout (Field 134)")
  const dummySticker = {
    url: "https://mmg.whatsapp.net/v/t62.15575-24/abc",
    fileSha256: Buffer.alloc(32, 1),
    fileEncSha256: Buffer.alloc(32, 2),
    mediaKey: Buffer.alloc(32, 3),
    directPath: "/v/t62.15575-24/abc",
    fileLength: 12345,
    mediaKeyTimestamp: 1700000000,
  }
  const dummyAudio = {
    url: "https://mmg.whatsapp.net/v/t62.7114-24/xyz",
    mimetype: "audio/ogg; codecs=opus",
    fileSha256: Buffer.alloc(32, 4),
    fileEncSha256: Buffer.alloc(32, 5),
    mediaKey: Buffer.alloc(32, 6),
    directPath: "/v/t62.7114-24/xyz",
    fileLength: 6789,
    seconds: 4,
    mediaKeyTimestamp: 1700000000,
  }
  const built = ss.buildSoundStickerMessage(dummySticker, dummyAudio, {
    isAnimated: true,
    quoted: {
      key: { id: "Q123", remoteJid: "123@g.us", participant: "628111@s.whatsapp.net" },
      message: { conversation: "hi" },
    },
  })
  check(Boolean(built.stickerMessage), "JS message retains stickerMessage for relayMessage mediatype='sticker'")
  const wire = proto.Message.encode(built).finish()
  const top = parseWire(wire)
  check(!top.some(f => f.id === 26), "Wire payload drops top-level field 26 (no duplicate plain sticker)")
  const f134 = top.find(f => f.id === 134)
  check(Boolean(f134), "Wire payload has top-level field 134")
  const fpInner = parseWire(f134.val).find(f => f.id === 1)
  const msg26 = parseWire(fpInner.val).find(f => f.id === 26)
  check(Boolean(msg26), "134.1 contains field 26 (StickerMessage)")
  const smFields = parseWire(msg26.val)
  const f24 = smFields.find(f => f.id === 24)
  const f26Audio = smFields.find(f => f.id === 26)
  const f17Ctx = smFields.find(f => f.id === 17)
  check(f24 && Number(f24.val) === 0, "StickerMessage has field 24 = 0")
  check(Boolean(f17Ctx), "StickerMessage retains field 17 (contextInfo) when quoted")
  check(Boolean(f26Audio), "StickerMessage has nested field 26 (AudioMessage)")
  const amFields = parseWire(f26Audio.val)
  const mimeField = amFields.find(f => f.id === 2)
  check(mimeField && mimeField.val.toString("utf8") === "audio/ogg; codecs=opus", "AudioMessage mimetype === 'audio/ogg; codecs=opus'")
  check(!amFields.some(f => f.id === 6), "AudioMessage omits ptt field (not a voice note)")

  // Normal message unaffected
  const normalMsg = proto.Message.fromObject({ conversation: "hello world" })
  const normalWire = proto.Message.encode(normalMsg).finish()
  const normalDecoded = proto.Message.decode(normalWire)
  check(normalDecoded.conversation === "hello world", "Normal proto.Message.encode unaffected")

  // Nested deviceSentMessage encoding
  const dsm = proto.Message.fromObject({ deviceSentMessage: { destinationJid: "628111@s.whatsapp.net", message: built } })
  const dsmWire = proto.Message.encode(dsm).finish()
  const dsmF31 = parseWire(dsmWire).find(f => f.id === 31)
  const dsmMsg = parseWire(dsmF31.val).find(f => f.id === 2)
  check(parseWire(dsmMsg.val).some(f => f.id === 134), "deviceSentMessage nested encode preserves field 134")

  // 3. FFmpeg Conversion, Aspect Ratio, Transparency
  console.log("\n🎬 3. FFmpeg Conversion, Transparency & Aspect Ratio")
  const portImg = path.join(TMP_TEST, "port.jpg")
  const landImg = path.join(TMP_TEST, "land.jpg")
  const alphaPng = path.join(TMP_TEST, "alpha.png")
  const portVid = path.join(TMP_TEST, "port.mp4")
  const landVid = path.join(TMP_TEST, "land.mp4")
  const blackVid = path.join(TMP_TEST, "black.mp4")
  const vid3s = path.join(TMP_TEST, "vid3s.mp4")
  const vid5s = path.join(TMP_TEST, "vid5s.mp4")
  const vid30s = path.join(TMP_TEST, "vid30s.mp4")
  const vid10s = path.join(TMP_TEST, "vid10s.mp4")
  const vidSilent = path.join(TMP_TEST, "vid_silent.mp4")
  const mp3_3s = path.join(TMP_TEST, "aud3s.mp3")
  const ogg_3s = path.join(TMP_TEST, "aud3s.ogg")
  const mp3_30s = path.join(TMP_TEST, "aud30s.mp3")

  genImage(portImg, { size: "200x400", color: "red" })
  genImage(landImg, { size: "400x200", color: "green" })
  genImage(alphaPng, { size: "300x300", color: "blue", alpha: true })
  genVideo(portVid, { size: "240x480", duration: 2, withAudio: true })
  genVideo(landVid, { size: "480x240", duration: 2, withAudio: true })
  genVideo(blackVid, { size: "320x320", duration: 2, withAudio: true, color: "black" })
  genVideo(vid3s, { size: "320x320", duration: 3, withAudio: true })
  genVideo(vid5s, { size: "320x320", duration: 5, withAudio: true })
  genVideo(vid30s, { size: "320x320", duration: 30, withAudio: true })
  genVideo(vid10s, { size: "320x320", duration: 10, withAudio: true })
  genVideo(vidSilent, { size: "320x320", duration: 3, withAudio: false })
  genAudio(mp3_3s, { duration: 3, codec: "libmp3lame" })
  genAudio(ogg_3s, { duration: 3, codec: "libopus" })
  genAudio(mp3_30s, { duration: 30, codec: "libmp3lame" })

  const outPortImg = path.join(TMP_TEST, "port_img.webp")
  const outLandImg = path.join(TMP_TEST, "land_img.webp")
  const outAlphaImg = path.join(TMP_TEST, "alpha_img.webp")
  const outPortVid = path.join(TMP_TEST, "port_vid.webp")
  const outLandVid = path.join(TMP_TEST, "land_vid.webp")
  const outBlackVid = path.join(TMP_TEST, "black_vid.webp")

  await sa._internals.convertImageToWebP(portImg, outPortImg)
  await sa._internals.convertImageToWebP(landImg, outLandImg)
  await sa._internals.convertImageToWebP(alphaPng, outAlphaImg)
  await sa._internals.convertVideoToWebP(portVid, outPortVid)
  await sa._internals.convertVideoToWebP(landVid, outLandVid)
  await sa._internals.convertVideoToWebP(blackVid, outBlackVid)

  const iPortImg = await inspectWebP(fs.readFileSync(outPortImg))
  const iLandImg = await inspectWebP(fs.readFileSync(outLandImg))
  const iAlphaImg = await inspectWebP(fs.readFileSync(outAlphaImg))
  const iPortVid = await inspectWebP(fs.readFileSync(outPortVid))
  const iLandVid = await inspectWebP(fs.readFileSync(outLandVid))
  const iBlackVid = await inspectWebP(fs.readFileSync(outBlackVid))

  check(iPortImg.width === 512 && iPortImg.height === 512 && iPortImg.cornerRgba[3] === 0 && iPortImg.centerRgba[3] === 255,
    `Portrait photo WebP 512x512 contain with transparent pad (corner alpha=${iPortImg.cornerRgba[3]}, center alpha=${iPortImg.centerRgba[3]})`)
  check(iLandImg.width === 512 && iLandImg.height === 512 && iLandImg.cornerRgba[3] === 0 && iLandImg.centerRgba[3] === 255,
    `Landscape photo WebP 512x512 contain with transparent pad (corner alpha=${iLandImg.cornerRgba[3]}, center alpha=${iLandImg.centerRgba[3]})`)
  check(iAlphaImg.centerRgba[3] > 0 && iAlphaImg.centerRgba[3] < 200,
    `PNG alpha channel preserved (center alpha=${iAlphaImg.centerRgba[3]})`)
  check(iPortVid.width === 512 && iPortVid.height === 512 && iPortVid.cornerRgba[3] === 0 && iPortVid.centerRgba[3] === 255,
    `Portrait video WebP 512x512 transparent pad (corner alpha=${iPortVid.cornerRgba[3]})`)
  check(iLandVid.width === 512 && iLandVid.height === 512 && iLandVid.cornerRgba[3] === 0 && iLandVid.centerRgba[3] === 255,
    `Landscape video WebP 512x512 transparent pad (corner alpha=${iLandVid.cornerRgba[3]})`)
  check(iBlackVid.centerRgba[3] === 255 && iBlackVid.centerRgba[0] < 15,
    `Video with real black background preserves opaque black content (alpha=${iBlackVid.centerRgba[3]})`)

  // Audio conversion check (no extra video streams)
  const outOpus = path.join(TMP_TEST, "out_test.ogg")
  await sa._internals.convertAudioToOpus(mp3_3s, outOpus)
  const opusProbe = await sa._internals.probeMedia(outOpus)
  check(opusProbe.valid && opusProbe.hasAudio && !opusProbe.hasVideo, "Opus audio output has audio stream and zero video/cover-art streams")

  // 4. End-to-End Handler Execution (Mock Socket + Quoted + Pairing)
  console.log("\n🤖 4. End-to-End Command Scenarios (Mock Socket)")

  // Patch sock.waUploadToServer & relayMessage on mock socket
  function makeMockSock() {
    const sent = []
    return {
      sent,
      user: { id: "62899999999@s.whatsapp.net" },
      logger: { debug() {}, warn() {}, info() {}, error() {} },
      waUploadToServer: async () => ({
        mediaUrl: "https://mmg.whatsapp.net/mock/media",
        directPath: "/mock/media",
      }),
      relayMessage: async (jid, message, opts) => {
        // Trigger proto.Message.encode just like real Baileys!
        const bytes = proto.Message.encode(message).finish()
        sent.push({ kind: "relay", jid, message, bytes, opts })
      },
      sendMessage: async (jid, content, opts) => {
        sent.push({ kind: "sendMessage", jid, content, opts })
        return { key: { id: "M_" + sent.length, remoteJid: jid, fromMe: true } }
      },
    }
  }

  function makeCtx(sock, { sender = "628111@s.whatsapp.net", from = "628111@s.whatsapp.net", command = "sa", msg, quoted = null } = {}) {
    const replies = []
    return {
      replies,
      ctx: {
        ryzu: sock,
        msg: msg || { key: { id: "IN_" + Date.now(), remoteJid: from, participant: sender }, message: { conversation: "." + command } },
        from,
        sender,
        command,
        prefix: ".",
        quoted,
        reply: async (t) => { replies.push(t); return { key: { id: "R_" + replies.length } } },
      },
    }
  }

  // Video 3s -> 1 native sound sticker + 1 confirmation text
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vid3s)
    const { ctx } = makeCtx(sock, {
      msg: { key: { id: "V3", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: buf, url: "m" } } },
    })
    await sa.execute(ctx)
    const relays = sock.sent.filter(s => s.kind === "relay")
    const texts = sock.sent.filter(s => s.kind === "sendMessage" && s.content.text)
    const plainStickers = sock.sent.filter(s => s.kind === "sendMessage" && s.content.sticker)
    const plainAudios = sock.sent.filter(s => s.kind === "sendMessage" && s.content.audio)
    assert.strictEqual(relays.length, 1, "exactly 1 relayMessage")
    assert.strictEqual(plainStickers.length, 0, "no separate plain sticker")
    assert.strictEqual(plainAudios.length, 0, "no separate audio player")
    assert.ok(parseWire(relays[0].bytes).some(f => f.id === 134), "relayed bytes carry field 134")
    assert.ok(texts.some(t => t.content.text.includes("Sound Sticker berhasil dibuat")), "success text sent")
  }, "Video 3s with audio -> 1 native Sound Sticker (no separate audio)")

  // Video exact 5s
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vid5s)
    const { ctx } = makeCtx(sock, {
      msg: { key: { id: "V5", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: buf, url: "m" } } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
  }, "Video exact 5s -> accepted & sent as native Sound Sticker")

  // Video 10s -> accepted (under 25s limit, no trim notice)
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vid10s)
    const { ctx, replies } = makeCtx(sock, {
      msg: { key: { id: "V10", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: buf, url: "m" } } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
    assert.ok(!replies.some(r => r.includes("dipotong")))
  }, "Video 10s -> accepted without trimming")

  // Video 30s -> auto-trimmed to 25s and still sent
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vid30s)
    const { ctx, replies } = makeCtx(sock, {
      msg: { key: { id: "V30", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: buf, url: "m" } } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
    assert.ok(replies.some(r => r.includes("dipotong otomatis ke 25 detik")), "trim notice sent")
  }, "Video 30s -> auto-trimmed to 25s & sent as native Sound Sticker")

  // Audio 30s -> Opus output trimmed to 25s
  await checkAsync(async () => {
    const out = path.join(TMP_TEST, "aud30s_trim.ogg")
    await sa._internals.convertAudioToOpus(mp3_30s, out)
    const d = (await sa._internals.probeMedia(out)).duration
    assert.ok(d > 24 && d <= 25.1, `trimmed duration ${d}`)
    assert.strictEqual(sa._internals.MAX_AUDIO_DURATION, 25)
    assert.strictEqual(sa._internals.MAX_VIDEO_DURATION, 25)
  }, "Audio 30s -> trimmed to 25s on Opus conversion")

  // Video without audio -> rejected
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vidSilent)
    const { ctx, replies } = makeCtx(sock, {
      msg: { key: { id: "VS", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: buf, url: "m" } } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 0)
    assert.ok(replies.some(r => r.includes("tidak memiliki audio")))
  }, "Video without audio -> rejected with exact prompt message")

  // Photo + MP3 pairing (and quoted photo!)
  await checkAsync(async () => {
    const sock = makeMockSock()
    const imgBuf = fs.readFileSync(portImg)
    const mp3Buf = fs.readFileSync(mp3_3s)
    // Step 1: User replies to a photo with .sa
    const c1 = makeCtx(sock, {
      sender: "userA@s.whatsapp.net",
      from: "grp1@g.us",
      quoted: { imageMessage: { _mockBuf: imgBuf, url: "m" } },
    })
    await sa.execute(c1.ctx)
    assert.ok(c1.replies.some(r => r.includes("Foto diterima")))

    // Step 2: User sends MP3 via quoted message
    const c2 = makeCtx(sock, {
      sender: "userA@s.whatsapp.net",
      from: "grp1@g.us",
      quoted: { audioMessage: { _mockBuf: mp3Buf, url: "m" } },
    })
    await sa.execute(c2.ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
  }, "Quoted Photo + Quoted MP3 -> pairs into 1 native Sound Sticker")

  // Photo + OGG pairing
  await checkAsync(async () => {
    const sock = makeMockSock()
    const imgBuf = fs.readFileSync(landImg)
    const oggBuf = fs.readFileSync(ogg_3s)
    const c1 = makeCtx(sock, {
      sender: "userB@s.whatsapp.net",
      from: "grp1@g.us",
      msg: { key: { id: "P1", remoteJid: "grp1@g.us" }, message: { imageMessage: { caption: ".sa", _mockBuf: imgBuf, url: "m" } } },
    })
    await sa.execute(c1.ctx)
    const c2 = makeCtx(sock, {
      sender: "userB@s.whatsapp.net",
      from: "grp1@g.us",
      msg: { key: { id: "A1", remoteJid: "grp1@g.us" }, message: { audioMessage: { caption: ".sa", _mockBuf: oggBuf, url: "m" } } },
    })
    await sa.execute(c2.ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
  }, "Direct Photo + Direct OGG -> pairs into 1 native Sound Sticker")

  // Quoted video
  await checkAsync(async () => {
    const sock = makeMockSock()
    const buf = fs.readFileSync(vid3s)
    const { ctx } = makeCtx(sock, {
      sender: "userC@s.whatsapp.net",
      from: "grp1@g.us",
      quoted: { videoMessage: { _mockBuf: buf, url: "m" } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
  }, "Quoted video with .sa -> processes directly")

  // Audio without pending photo
  await checkAsync(async () => {
    const sock = makeMockSock()
    const mp3Buf = fs.readFileSync(mp3_3s)
    const c1 = makeCtx(sock, {
      sender: "userAudioFirst@s.whatsapp.net",
      from: "grp1@g.us",
      msg: { key: { id: "AF1", remoteJid: "grp1@g.us" }, message: { audioMessage: { caption: ".sa", _mockBuf: mp3Buf, url: "m" } } },
    })
    await sa.execute(c1.ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 0)
    assert.ok(c1.replies.some(r => r.includes("belum ada foto yang menunggu")))
    // Cleanup via .sacancel
    const c2 = makeCtx(sock, { sender: "userAudioFirst@s.whatsapp.net", from: "grp1@g.us", command: "sacancel" })
    await sa.execute(c2.ctx)
    assert.ok(c2.replies.some(r => r.includes("dibatalkan")))
  }, "Audio without pending photo + .sacancel")

  // Two users pairing concurrently in same group (isolation)
  await checkAsync(async () => {
    const sock = makeMockSock()
    const imgA = fs.readFileSync(portImg)
    const imgB = fs.readFileSync(landImg)
    const audA = fs.readFileSync(mp3_3s)

    await sa.execute(makeCtx(sock, {
      sender: "u1@s.whatsapp.net", from: "grp@g.us",
      msg: { key: { id: "1", remoteJid: "grp@g.us" }, message: { imageMessage: { caption: ".sa", _mockBuf: imgA, url: "m" } } },
    }).ctx)
    await sa.execute(makeCtx(sock, {
      sender: "u2@s.whatsapp.net", from: "grp@g.us",
      msg: { key: { id: "2", remoteJid: "grp@g.us" }, message: { imageMessage: { caption: ".sa", _mockBuf: imgB, url: "m" } } },
    }).ctx)

    // u1 sends audio -> only u1's pairing completes; u2 stays pending!
    await sa.execute(makeCtx(sock, {
      sender: "u1@s.whatsapp.net", from: "grp@g.us",
      msg: { key: { id: "3", remoteJid: "grp@g.us" }, message: { audioMessage: { caption: ".sa", _mockBuf: audA, url: "m" } } },
    }).ctx)

    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 1)
    assert.ok(!sa._internals.pendingPairings.has("u1@s.whatsapp.net::grp@g.us"), "u1 cleared")
    assert.ok(sa._internals.pendingPairings.has("u2@s.whatsapp.net::grp@g.us"), "u2 preserved")
    sa._internals.clearPairing("u2@s.whatsapp.net::grp@g.us")
  }, "Concurrent 2-user pairing in same group stays isolated")

  // Corrupted video buffer
  await checkAsync(async () => {
    const sock = makeMockSock()
    const corrupt = Buffer.from("NOT_A_VALID_VIDEO_FILE_BYTES_12345")
    const { ctx, replies } = makeCtx(sock, {
      msg: { key: { id: "COR", remoteJid: "123@g.us" }, message: { videoMessage: { caption: ".sa", _mockBuf: corrupt, url: "m" } } },
    })
    await sa.execute(ctx)
    assert.strictEqual(sock.sent.filter(s => s.kind === "relay").length, 0)
    assert.ok(replies.some(r => r.includes("tidak valid")))
  }, "Corrupted video file -> rejected gracefully without crash")

  // 5. Fast In-Process Syntax Check for all files
  console.log("\n🔗 5. Syntax Check (All Modified & Command Files)")
  const checkFiles = [
    path.join(ROOT, "ryzu.js"),
    path.join(ROOT, "lib", "soundSticker.js"),
    ...fs.readdirSync(path.join(ROOT, "database", "commands"))
      .filter(f => f.endsWith(".js"))
      .map(f => path.join(ROOT, "database", "commands", f)),
  ]
  let syntaxErrors = 0
  for (const f of checkFiles) {
    try {
      new vm.Script(fs.readFileSync(f, "utf8"), { filename: f })
    } catch (e) {
      syntaxErrors++
      console.error("  Syntax error in", f, e.message)
    }
  }
  check(syntaxErrors === 0, `All ${checkFiles.length} JS files pass syntax check`)

  // Cleanup temp test folder & check no leftover sa_* files
  fs.rmSync(TMP_TEST, { recursive: true, force: true })
  const leftover = fs.readdirSync(path.join(ROOT, "tmp")).filter(f => f.startsWith("sa_"))
  check(leftover.length === 0, "Zero leftover temporary sa_* files")

  console.log("\n" + "═".repeat(52))
  console.log(`📊 Results: ${passed} passed, ${failed} failed`)
  console.log("═".repeat(52) + "\n")
  process.exit(failed > 0 ? 1 : 0)
}

run().catch((e) => {
  console.error("Fatal test error:", e)
  process.exit(1)
})
