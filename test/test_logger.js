// Jalankan: node test/test_logger.js
const assert = require("assert")
const { logger, baileysLogger, getRecentErrors, getErrorCount } = require("../lib/logger")

const out = []
const orig = { log: console.log, warn: console.warn, error: console.error }
console.log = console.warn = console.error = (...a) => out.push(a.join(" "))
try {
  const log = logger("TEST")
  log.info("halo")
  log.error("gagal", new Error("boom"))

  // Throttle: 5 pesan sama -> hanya 1 tercetak
  for (let i = 0; i < 5; i++) log.throttle("warn", "k", 60000, "berulang")

  // Logger Baileys: decrypt failure terlihat, tapi berulang diringkas
  const b = baileysLogger()
  for (let i = 0; i < 3; i++) b.error({ key: { remoteJid: `${i}@s.whatsapp.net` }, err: new Error("Bad MAC") }, "failed to decrypt message")
  b.info("info biasa tidak dicetak di level default")
} finally {
  Object.assign(console, orig)
}

assert(out.some((l) => l.includes("[TEST]") && l.includes("halo")))
assert(out.some((l) => l.includes("boom")), "stack error harus tercetak")
assert.strictEqual(out.filter((l) => l.includes("berulang")).length, 1, "throttle harus menahan duplikat")
const dec = out.filter((l) => l.includes("failed to decrypt message"))
assert.strictEqual(dec.length, 1, "decrypt failure dicetak sekali per menit")
assert(dec[0].includes("Bad MAC") && dec[0].includes("chat=0@s.whatsapp.net"))
assert(!out.some((l) => l.includes("info biasa")))
assert.strictEqual(getErrorCount(), 2)
assert.strictEqual(getRecentErrors()[0].tag, "TEST")
console.log("✅ test_logger lulus")

// BAILEYS_LOG_LEVEL=debug tetap tercetak walau LOG_LEVEL default (info)
{
  const out2 = []
  process.env.BAILEYS_LOG_LEVEL = "debug"
  const o = console.log
  console.log = (...a) => out2.push(a.join(" "))
  try { baileysLogger().debug({}, "debug baileys") } finally { console.log = o }
  assert(out2.some((l) => l.includes("debug baileys")), "BAILEYS_LOG_LEVEL harus dihormati")
  console.log("✅ BAILEYS_LOG_LEVEL lulus")
}
