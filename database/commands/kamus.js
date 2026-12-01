const axios = require("axios");

const UA = { "User-Agent": "RyzuBot/2.5 (WhatsApp bot)" }
const stripHtml = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim()

async function fromDictionaryApi(word) {
    const data = (await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { timeout: 15000, headers: UA })).data[0]
    return {
        word: data.word,
        phonetic: data.phonetics?.find((p) => p.text)?.text,
        meanings: data.meanings.map((m) => ({
            pos: m.partOfSpeech,
            defs: m.definitions.map((d) => ({ def: d.definition, ex: d.example }))
        }))
    }
}

// Cadangan: Wiktionary REST API
async function fromWiktionary(word) {
    const data = (await axios.get(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, { timeout: 15000, headers: UA })).data
    const en = data.en || Object.values(data)[0]
    if (!en?.length) throw new Error("tidak ditemukan")
    const meanings = en.map((m) => ({
        pos: m.partOfSpeech,
        defs: (m.definitions || []).map((d) => ({ def: stripHtml(d.definition), ex: stripHtml(d.examples?.[0]) || undefined })).filter((d) => d.def)
    })).filter((m) => m.defs.length)
    if (!meanings.length) throw new Error("tidak ditemukan")
    return { word, meanings }
}

module.exports = {
    name: "kamus",
    alias: ["define"],
    fromDictionaryApi,
    fromWiktionary,

    execute: async ({ q, reply }) => {
        if (!q) return reply("Contoh: .kamus serendipity")
        let data
        for (const src of [fromDictionaryApi, fromWiktionary]) {
            try { data = await src(q.trim()); break } catch (_) {}
        }
        if (!data) return reply(`❌ Kata "${q}" tidak ditemukan di kamus.`)

        let text = `📖 *KAMUS - ${data.word.toUpperCase()}*\n\n`
        if (data.phonetic) text += `🔊 Fonetik: ${data.phonetic}\n\n`
        data.meanings.slice(0, 2).forEach((m) => {
            text += `📝 *${String(m.pos).toUpperCase()}*\n`
            m.defs.slice(0, 2).forEach((d, i) => {
                text += `${i + 1}. ${d.def}\n`
                if (d.ex) text += `   _"${d.ex}"_\n`
            })
            text += "\n"
        })
        return reply(text.trim())
    }
}
