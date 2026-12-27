// Halaman /qr: menampilkan QR login WhatsApp di browser dan memperbaruinya
// sendiri. Halamannya boleh terbuka, tapi QR hanya diberikan kalau token cocok.
// Token ada di belakang tanda # pada link, jadi tidak ikut terkirim di URL dan
// tidak tercatat di log proxy.
const { randomBytes, timingSafeEqual, createHash } = require("crypto")
const QRCode = require("qrcode-terminal/vendor/QRCode")
const ErrorLevel = require("qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel")

const MIN_TOKEN_LENGTH = 16

function qrSvg(text) {
  const qr = new QRCode(-1, ErrorLevel.L)
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const quiet = 4 // margin putih wajib supaya kamera bisa membaca
  let d = ""
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`
    }
  }
  const size = count + quiet * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${d}"/></svg>`
}

const digest = (s) => createHash("sha256").update(String(s)).digest()

const page = (nonce) => `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Login RyzuBot</title>
<style nonce="${nonce}">
  :root { color-scheme: light dark; --bg: #f4f5f4; --fg: #18211c; --muted: #56615b; --accent: #0b6b45; --on-accent: #fff }
  @media (prefers-color-scheme: dark) { :root { --bg: #121714; --fg: #eaf0ec; --muted: #a3afa8; --accent: #5fd39f; --on-accent: #0c1510 } }
  * { box-sizing: border-box }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--fg); font: 16px/1.5 system-ui, sans-serif }
  main { width: min(100%, 420px); text-align: center }
  h1 { margin: 0 0 4px; font-size: 24px }
  #status { margin: 0 0 20px; color: var(--muted); min-height: 48px }
  #qr { display: block; width: 100%; aspect-ratio: 1; border-radius: 12px; background: #fff }
  ol { margin: 20px 0 0; padding-left: 20px; text-align: left; color: var(--muted) }
  button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 8px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; cursor: pointer }
  button:focus-visible { outline: 3px solid var(--fg); outline-offset: 2px }
  [hidden] { display: none !important }
</style>
</head>
<body>
<main>
  <h1>Login RyzuBot</h1>
  <p id="status" role="status">Memuat QR…</p>
  <img id="qr" alt="QR login WhatsApp" hidden>
  <button id="refresh" type="button" hidden>Tampilkan QR baru</button>
  <ol id="steps" hidden>
    <li>Buka WhatsApp di HP nomor bot.</li>
    <li>Masuk ke Perangkat tertaut, lalu Tautkan perangkat.</li>
    <li>Arahkan kamera ke QR ini.</li>
  </ol>
</main>
<script nonce="${nonce}">
  const $ = (id) => document.getElementById(id)
  const token = new URLSearchParams(location.hash.slice(1)).get("token") || ""
  const TEXT = {
    starting: "Menyiapkan QR…",
    qr: "Scan pakai HP nomor bot. QR berganti sendiri.",
    linking: "QR terbaca. Menyambungkan bot…",
    connected: "Bot sudah tersambung ke WhatsApp. Halaman ini boleh ditutup.",
    idle: "QR kedaluwarsa karena belum di-scan.",
    disabled: "Mode QR belum aktif. Isi LOGIN_METHOD=qr di .env, lalu restart bot."
  }
  const call = (path, method) => fetch(path, { method, cache: "no-store", headers: { Authorization: "Bearer " + token } })

  function show(state, image) {
    $("status").textContent = TEXT[state] || state
    if (image) $("qr").src = image
    else $("qr").removeAttribute("src")
    $("qr").hidden = $("steps").hidden = !image
    $("refresh").hidden = state !== "idle"
  }

  async function poll() {
    let wait = 2000
    try {
      const res = await call("/qr/state", "GET")
      if (res.status === 401) return show("Link ini tidak berlaku. Ambil link terbaru dari log bot.")
      if (!res.ok) throw new Error(res.status)
      const data = await res.json()
      show(data.state, data.image)
      if (data.state === "connected") wait = 10000
    } catch (_) {
      show("Bot tidak menjawab. Mencoba lagi…")
      wait = 5000
    }
    setTimeout(poll, wait)
  }

  $("refresh").addEventListener("click", async () => {
    show("starting")
    try { await call("/qr/refresh", "POST") } catch (_) {}
  })
  addEventListener("hashchange", () => location.reload())
  poll()
</script>
</body>
</html>`

function createQrPage({ token, onRefresh = () => {} } = {}) {
  const secret = String(token || "").length >= MIN_TOKEN_LENGTH ? String(token) : randomBytes(24).toString("hex")
  const secretHash = digest(secret)
  let state = "starting"
  let image = null

  const authorized = (req) => {
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || "")
    return !!match && timingSafeEqual(digest(match[1]), secretHash)
  }

  const json = (res, code, body) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" })
    res.end(JSON.stringify(body))
  }

  return {
    setState(next) {
      state = next
      image = null
    },
    setQr(text) {
      image = "data:image/svg+xml;base64," + Buffer.from(qrSvg(text)).toString("base64")
      state = "qr"
    },
    link(baseUrl) {
      return `${String(baseUrl).replace(/\/+$/, "")}/qr#token=${encodeURIComponent(secret)}`
    },
    // true = request sudah dijawab di sini.
    handle(req, res) {
      const url = (req.url || "/").split("?")[0]

      if (url === "/qr" && req.method === "GET") {
        const nonce = randomBytes(16).toString("base64")
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
          "X-Robots-Tag": "noindex",
          "Content-Security-Policy": `default-src 'none'; img-src data:; connect-src 'self'; style-src 'nonce-${nonce}'; ` +
            `script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
        })
        res.end(page(nonce))
        return true
      }

      const isState = url === "/qr/state" && req.method === "GET"
      const isRefresh = url === "/qr/refresh" && req.method === "POST"
      if (!isState && !isRefresh) return false

      if (!authorized(req)) {
        json(res, 401, { error: "unauthorized" })
        return true
      }
      if (isRefresh) {
        if (state === "idle") onRefresh()
        json(res, 202, { ok: true })
        return true
      }
      json(res, 200, { state, image })
      return true
    }
  }
}

module.exports = { createQrPage, qrSvg }
