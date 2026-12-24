"use strict"
/**
 * Penyimpanan data RPG: MongoDB + JSON lokal.
 *
 * Setiap penyimpanan memberi cap waktu `_updatedAt` per user. Saat keduanya
 * dimuat, versi terbaru yang dipakai. Perubahan selama MongoDB mati dicatat dan
 * dikirim setelah tersambung lagi, jadi data lama di MongoDB tidak menimpanya.
 */
const fs = require("fs")
const path = require("path")
const { score } = require("./jid")

// Dokumen sistem (__sesi__, __instance__) ada di koleksi yang sama, bukan user.
const isUserKey = (id) => !String(id).startsWith("__")

/** true kalau data lokal lebih baru daripada data MongoDB. */
function localIsNewer(local, remote) {
  if (!remote) return true
  // Akun default yang dibuat saat MongoDB belum terbaca tidak boleh menimpa akun asli.
  if (local._offlineNew) return false
  const l = Number(local._updatedAt) || 0
  const r = Number(remote._updatedAt) || 0
  if (l || r) return l > r
  // Data lama tanpa cap waktu: pertahankan yang progresnya lebih jauh.
  return score(local) > score(remote)
}

function createRpgStore({ User, isConnected, dbPath, log }) {
  const dirty = new Set() // user yang belum sampai ke MongoDB
  const removed = new Set() // kunci LID yang sudah dipindah ke nomor HP
  let synced = false
  let syncing = null
  let writeBlocked = false

  function writeLocal() {
    if (writeBlocked) return
    const tmp = `${dbPath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(global.rpg, null, 2))
    fs.renameSync(tmp, dbPath)
  }

  function loadLocal() {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
    if (!fs.existsSync(dbPath)) return
    try {
      const data = JSON.parse(fs.readFileSync(dbPath))
      for (const [id, u] of Object.entries(data)) if (isUserKey(id) && u) global.rpg[id] = u
      log.info(`Loaded ${Object.keys(global.rpg).length} users dari ${dbPath}`)
    } catch (err) {
      // Amankan file asli dulu supaya tidak tertimpa data kosong saat disimpan.
      const backup = `${dbPath}.corrupt-${Date.now()}`
      try {
        fs.copyFileSync(dbPath, backup)
        log.error(`${dbPath} rusak/tidak bisa dibaca, salinan disimpan di ${backup}:`, err.message)
      } catch (copyErr) {
        writeBlocked = true
        log.error(
          `${dbPath} rusak dan gagal dicadangkan (${copyErr.message}). ` +
          "File TIDAK akan ditimpa; data RPG baru hanya tersimpan di MongoDB sampai file diperbaiki:",
          err.message
        )
      }
    }
  }

  async function mergeRemote() {
    const docs = await User.find({})
    const seen = new Set()
    for (const { _id: id, data } of docs) {
      if (!isUserKey(id) || !data || removed.has(id)) continue
      seen.add(id)
      const local = global.rpg[id]
      if (!local) {
        global.rpg[id] = data
      } else if (localIsNewer(local, data)) {
        dirty.add(id)
      } else {
        // Isi di tempat: command yang sedang jalan memegang referensi objek ini.
        for (const k of Object.keys(local)) delete local[k]
        Object.assign(local, data)
        dirty.delete(id)
      }
    }
    for (const [id, u] of Object.entries(global.rpg)) {
      if (!seen.has(id)) dirty.add(id)
      delete u._offlineNew
    }
    synced = true
    log.info(`Data ${seen.size} user dari MongoDB digabung dengan data lokal`)
  }

  async function flush() {
    for (const id of [...dirty]) {
      dirty.delete(id)
      if (!global.rpg[id]) continue
      try {
        await User.findByIdAndUpdate(id, { _id: id, data: global.rpg[id] }, { upsert: true })
      } catch (e) {
        dirty.add(id)
        throw e
      }
    }
    for (const id of [...removed]) {
      await User.deleteOne({ _id: id })
      removed.delete(id)
    }
  }

  /** Gabungkan dengan MongoDB (sekali) lalu kirim semua yang tertunda. */
  async function sync() {
    if (!isConnected()) return false
    if (!synced) {
      syncing = syncing || mergeRemote().finally(() => { syncing = null })
      await syncing
    }
    await flush()
    return true
  }

  async function trySync() {
    try {
      await sync()
    } catch (e) {
      log.throttle("error", "saveRPG", 60 * 1000, "Data RPG belum tersimpan ke MongoDB, dicoba lagi nanti:", e.message)
    }
  }

  async function save(userId) {
    // Baca data MongoDB dulu sebelum memberi cap waktu baru ke data lokal
    if (!synced) await trySync()
    for (const id of userId ? [userId] : Object.keys(global.rpg)) {
      if (!global.rpg[id]) continue
      global.rpg[id]._updatedAt = Date.now()
      dirty.add(id)
    }
    try {
      writeLocal()
    } catch (e) {
      log.throttle("error", "saveLocal", 60 * 1000, `Gagal menulis ${dbPath}:`, e.message)
    }
    await trySync()
  }

  async function moveKeys(pairs) {
    for (const [from] of pairs) { dirty.delete(from); removed.add(from) }
    for (const [, to] of pairs) await save(to)
  }

  return { loadLocal, sync, save, moveKeys, isSynced: () => synced }
}

module.exports = { createRpgStore, localIsNewer }
