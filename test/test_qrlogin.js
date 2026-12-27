// Jalankan: node test/test_qrlogin.js
const assert = require("assert")
const http = require("http")
const { isLinked, clearUnlinked, normalizeMethod, loginRetryDelay, IDLE_DELAY_MS } = require("../lib/waLogin")
const { createQrPage, qrSvg } = require("../lib/qrPage")

// requestPairingCode() mengisi me.id sebelum tertaut: itu belum login.
const pending = { me: { id: "628@s.whatsapp.net", name: "~" }, pairingCode: "ABCD1234", registered: true, noiseKey: {} }
assert.strictEqual(isLinked(pending), false)
assert.strictEqual(clearUnlinked(pending), true)
assert.deepStrictEqual(pending, { registered: false, noiseKey: {} })

const linked = { me: { id: "628:1@s.whatsapp.net" }, account: { details: "x" } }
assert.strictEqual(isLinked(linked), true)
assert.strictEqual(clearUnlinked(linked), false)
assert(linked.me)
assert.strictEqual(isLinked(null), false)

assert.strictEqual(normalizeMethod(" QR "), "qr")
assert.strictEqual(normalizeMethod("barcode"), "")
assert(loginRetryDelay(1) < 10000 && loginRetryDelay(2) < 10000)
assert.strictEqual(loginRetryDelay(3), IDLE_DELAY_MS)

assert.match(qrSvg("x".repeat(260)), /^<svg .*<\/svg>$/)

async function main() {
  const token = "token-uji-0123456789"
  let refreshed = 0
  const qr = createQrPage({ token, onRefresh: () => refreshed++ })
  const server = http.createServer((req, res) => {
    if (!qr.handle(req, res)) { res.writeHead(404); res.end() }
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  const base = `http://127.0.0.1:${server.address().port}`
  const call = (path, method = "GET", t = token) => fetch(base + path, { method, headers: t ? { Authorization: `Bearer ${t}` } : {} })
  try {
    assert.strictEqual(qr.link("https://a.b/"), `https://a.b/qr#token=${token}`)

    qr.setQr("rahasia-qr")
    const html = await call("/qr", "GET", null)
    assert.strictEqual(html.status, 200)
    const body = await html.text()
    assert(!body.includes(token) && !body.includes("data:image/svg"), "halaman publik tidak boleh memuat token/QR")

    for (const bad of [null, "salah", token + "x"]) {
      const res = await call("/qr/state", "GET", bad)
      assert.strictEqual(res.status, 401)
      assert(!(await res.text()).includes("svg"))
      assert.strictEqual((await call("/qr/refresh", "POST", bad)).status, 401)
    }

    const data = await (await call("/qr/state")).json()
    assert.strictEqual(data.state, "qr")
    assert(data.image.startsWith("data:image/svg+xml;base64,"))

    // QR lama tidak boleh tertinggal setelah status berubah.
    qr.setState("linking")
    assert.deepStrictEqual(await (await call("/qr/state")).json(), { state: "linking", image: null })

    await call("/qr/refresh", "POST")
    assert.strictEqual(refreshed, 0, "refresh hanya berlaku saat jeda")
    qr.setState("idle")
    await call("/qr/refresh", "POST")
    assert.strictEqual(refreshed, 1)

    assert.strictEqual((await call("/lain")).status, 404)
    assert.notStrictEqual(createQrPage({ token: "pendek" }).link(""), "/qr#token=pendek")
  } finally {
    server.close()
    server.closeAllConnections?.()
  }
  console.log("✅ test_qrlogin lulus")
}

main().catch((e) => { console.error(e); process.exit(1) })
