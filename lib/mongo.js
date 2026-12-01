process.env.NODE_NO_WARNINGS = '1';
const mongoose = require("mongoose")
const log = require("./logger").logger("MONGO")

const userSchema = new mongoose.Schema({
  _id: String,
  data: mongoose.Schema.Types.Mixed
})

const User = mongoose.model("User", userSchema)

// Jika MongoDB tidak terhubung, query harus GAGAL CEPAT (bukan menggantung
// 10 detik karena buffering). Tanpa ini, perintah seperti .chess/.ww yang
// memakai saveRPG() akan menggantung sebelum bot sempat membalas.
mongoose.set("bufferCommands", false)

let mongoAvailable = true
let isConnecting = false
let mongoWarned = false
let noUriWarned = false
let everConnected = false

// connect() sengaja TIDAK mematikan mongoAvailable secara permanen:
// InstaBox free plan sering gagal connect saat cold start / wake-up.
// Setiap pemanggilan berikutnya akan mencoba lagi.
const connect = async () => {
  if (mongoose.connection.readyState === 1) return true
  if (isConnecting) return false

  isConnecting = true
  try {
    if (!process.env.MONGO_URI) {
      // Dulu diam-diam pakai JSON lokal. Sekarang diberi tahu sekali.
      if (!noUriWarned) {
        log.warn("MONGO_URI tidak diset: data RPG & backup sesi hanya disimpan lokal (database/userRPG.json)")
        noUriWarned = true
      }
      mongoAvailable = false
      isConnecting = false
      return false
    }

    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000
    })

    log.info("✅ MongoDB terhubung")
    everConnected = true
    mongoAvailable = true
    mongoWarned = false
    isConnecting = false
    return true
  } catch (err) {
    isConnecting = false
    // Log hanya sekali per menit agar log host tidak banjir
    if (!mongoWarned) {
      log.warn(`MongoDB gagal tersambung, pakai JSON lokal dulu (${hintFor(err)}): ${err.message}`)
      mongoWarned = true
      setTimeout(() => { mongoWarned = false }, 60000).unref?.()
    }
    return false
  }
}

// Petunjuk singkat penyebab umum supaya tidak perlu menebak dari pesan mentah.
function hintFor(err) {
  const m = String(err?.message || "")
  if (/Invalid scheme|Invalid connection string|URI must/i.test(m)) return "format MONGO_URI salah"
  if (/auth|Authentication failed|bad auth/i.test(m)) return "username/password salah"
  if (/ENOTFOUND|querySrv|EAI_AGAIN/i.test(m)) return "DNS/host tidak ditemukan"
  if (/whitelist|IP.*not allowed|Server selection timed out|ETIMEDOUT/i.test(m)) return "timeout, cek IP whitelist Atlas/internet"
  return "cek MONGO_URI & jaringan"
}

mongoose.connection.on("disconnected", () => {
  if (mongoAvailable && everConnected) log.warn("Koneksi MongoDB terputus, sementara simpan ke JSON lokal")
  mongoAvailable = false
})
mongoose.connection.on("reconnected", () => { log.info("MongoDB tersambung kembali") })
mongoose.connection.on("connected", () => { mongoAvailable = true })
mongoose.connection.on("error", (e) => { log.throttle("error", "conn-error", 60 * 1000, "Error koneksi MongoDB:", e.message) })

module.exports = { connect, User, isMongoAvailable: () => mongoAvailable }
