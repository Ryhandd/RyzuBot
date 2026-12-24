"use strict"
/**
 * Menjalankan ffmpeg tanpa membekukan bot dan tanpa shell.
 *
 * - spawn dengan array argumen: teks dari user tidak pernah dibaca shell.
 * - Async, ada batas waktu, dan maksimal MAX_JOBS proses sekaligus.
 */
const { spawn } = require("child_process")
const crypto = require("crypto")
const fs = require("fs")
const path = require("path")

const MAX_JOBS = 2
const DEFAULT_TIMEOUT_MS = 60 * 1000
const MAX_LOG = 64 * 1024
const TMP_DIR = path.join(__dirname, "..", "tmp")

// Binary dari ffmpeg-static ikut npm install, jadi jalan juga di Docker/Windows.
const FFMPEG_BIN = (() => {
  try {
    const p = require("ffmpeg-static")
    if (p && fs.existsSync(p)) return p
  } catch (_) {}
  return "ffmpeg"
})()

let active = 0
const waiting = []

async function acquire() {
  if (active < MAX_JOBS) { active++; return }
  await new Promise((resolve) => waiting.push(resolve))
}

function release() {
  const next = waiting.shift()
  if (next) next()
  else active--
}

function exec(bin, args, { timeout, cwd, allowFail }) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] })
    let stderr = ""
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; p.kill("SIGKILL") }, timeout)
    p.stderr.on("data", (d) => { stderr = (stderr + d).slice(-MAX_LOG) })
    p.on("error", (e) => { clearTimeout(timer); reject(e) })
    p.on("close", (code) => {
      clearTimeout(timer)
      if (timedOut) return reject(new Error(`ffmpeg melebihi ${Math.round(timeout / 1000)} detik`))
      if (code !== 0 && !allowFail) return reject(new Error(`ffmpeg gagal (${code}): ${stderr.slice(-300)}`))
      resolve(stderr)
    })
  })
}

/** Jalankan ffmpeg. Mengembalikan isi stderr; reject kalau gagal atau kelamaan. */
async function runFfmpeg(args, { timeout = DEFAULT_TIMEOUT_MS, cwd, bin = FFMPEG_BIN, allowFail = false } = {}) {
  await acquire()
  try {
    return await exec(bin, ["-hide_banner", "-nostdin", ...args], { timeout, cwd, allowFail })
  } finally {
    release()
  }
}

/** Baca durasi, dimensi, dan jenis stream dari `ffmpeg -i` (tidak butuh ffprobe). */
async function probe(file) {
  const out = await runFfmpeg(["-i", file], { timeout: 15000, allowFail: true })
  const d = out.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0
  const hasAudio = /Stream\s+#\d+:\d+.*:\s*Audio:/i.test(out)
  const video = out.match(/Stream\s+#\d+:\d+.*:\s*Video:.*/i)
  const dim = video && video[0].match(/\b(\d{2,5})x(\d{2,5})\b/)
  return {
    valid: (hasAudio || !!video) && !/Invalid data found|could not find codec/i.test(out),
    duration, hasAudio, hasVideo: !!video,
    width: dim ? Number(dim[1]) : 0,
    height: dim ? Number(dim[2]) : 0
  }
}

/** Beri fn sebuah folder kerja unik, lalu hapus folder itu apa pun hasilnya. */
async function withTmpDir(fn) {
  const dir = path.join(TMP_DIR, `job_${crypto.randomBytes(6).toString("hex")}`)
  fs.mkdirSync(dir, { recursive: true })
  try {
    return await fn(dir)
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch (_) {}
  }
}

module.exports = { FFMPEG_BIN, runFfmpeg, probe, withTmpDir }
