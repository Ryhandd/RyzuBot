const axios = require("axios")

async function huggingFace(prompt) {
  const res = await axios.post(
    "https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-xl-base-1.0",
    { inputs: prompt },
    {
      headers: {
        Authorization: `Bearer ${process.env.HF_TOKEN}`,
        "Content-Type": "application/json",
        Accept: "image/png"
      },
      responseType: "arraybuffer",
      timeout: 120000
    }
  )
  return res.data
}

// Cadangan tanpa key
async function pollinations(prompt) {
  const res = await axios.get(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1000))}`, {
    params: { width: 1024, height: 1024, nologo: true, safe: true, seed: Math.floor(Math.random() * 1e9) },
    responseType: "arraybuffer",
    timeout: 120000
  })
  if (!String(res.headers["content-type"]).startsWith("image/")) throw new Error("balasan bukan gambar")
  return res.data
}

module.exports = {
  name: "aiimg",
  alias: ["draw"],
  execute: async ({ ryzu, from, q, reply, msg }) => {
    if (!q) return reply("Mau digambarin apa?")

    await reply("⏳ Ryzu AI sedang menggambar...")

    let image = null
    for (const run of process.env.HF_TOKEN ? [huggingFace, pollinations] : [pollinations]) {
      try {
        image = Buffer.from(await run(q))
        break
      } catch (e) {
        console.error(`[AIIMG] ${run.name} gagal:`, e.response?.status || e.message)
      }
    }
    if (!image) return reply("❌ Server gambar sedang sibuk. Coba lagi sebentar.")

    await ryzu.sendMessage(from, { image, caption: `🖼️ Ryzu AI\n\nPrompt: ${q}` }, { quoted: msg })
  }
}
