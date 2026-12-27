const axios = require("axios")

const LANGS = new Set(("af sq am ar hy az eu be bn bs bg ca ceb zh zh-cn zh-tw hr cs da nl en eo et fi fr gl ka de el gu ht ha he hi hu is ig id ga it ja jv kn kk km ko ku ky lo la lv lt lb mk mg ms ml mt mi mr mn my ne no fa pl pt pa ro ru sm gd sr st sn sd si sk sl so es su sw sv tl tg ta te th tr uk ur uz vi cy xh yi yo zu").split(" "))

const textOf = (m) =>
  m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || m?.videoMessage?.caption || ""

/** "en|halo", "en halo", "halo", atau ".tr en" sambil membalas pesan. */
function parseInput(q, quotedText) {
  const m = q.match(/^([a-z]{2,3}(?:-[a-z]{2})?)(?:\s*\|\s*|\s+|$)([\s\S]*)$/i)
  const hasLang = m && LANGS.has(m[1].toLowerCase())
  const rest = (hasLang ? m[2] : q).trim()
  // Satu kata yang kebetulan mirip kode bahasa ("no", "it") tetap dianggap teks
  if (hasLang && !rest && !quotedText) return { target: null, text: q.trim() }
  return { target: hasLang ? m[1].toLowerCase() : null, text: rest || quotedText }
}

async function translate(text, target) {
  const { data } = await axios.post("https://translate.googleapis.com/translate_a/single",
    new URLSearchParams({ q: text }), { params: { client: "gtx", sl: "auto", tl: target, dt: "t" }, timeout: 20000 })
  const result = (data?.[0] || []).map((x) => x?.[0] || "").join("")
  if (!result) throw new Error("respon kosong")
  return { result, source: data[2] || "auto" }
}

module.exports = {
  name: "translate",
  alias: ["tr", "ts"],
  parseInput,
  execute: async ({ command, prefix, q, quoted, reply }) => {
    const { target, text } = parseInput(q, textOf(quoted))
    if (!text) return reply(`Kirim atau balas teks yang ingin diterjemahkan!\nContoh: *${prefix}${command} en halo apa kabar*`)
    if (text.length > 4000) return reply("❌ Teks terlalu panjang (maks 4000 karakter).")

    try {
      let to = target || "id"
      let r = await translate(text, to)
      // Tanpa kode bahasa: teks Indonesia diterjemahkan ke Inggris
      if (!target && r.source === "id") r = await translate(text, to = "en")
      return reply(`*TRANSLATE* (${r.source} → ${to})\n\n${r.result}`)
    } catch (err) {
      console.error("TRANSLATE ERROR:", err.message)
      return reply("❌ Terjemahan gagal, server sedang bermasalah. Coba lagi nanti.")
    }
  }
}
