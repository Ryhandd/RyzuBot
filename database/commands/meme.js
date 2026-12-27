const axios = require('axios');

const SUBREDDITS = {
    meme: ['indonesia', 'memes'],
    darkjokes: ['darkmemers', 'dankmemes']
};

/** Satu gambar acak dari subreddit pertama yang punya. GIF dan konten 18+ dilewati. */
async function pickMeme(subs) {
    for (const sub of subs) {
        try {
            const { data } = await axios.get(`https://meme-api.com/gimme/${sub}/20`, { timeout: 20000 });
            const list = (data.memes || []).filter((m) => !m.nsfw && /\.(jpe?g|png)(\?|$)/i.test(m.url));
            if (list.length) return list[Math.floor(Math.random() * list.length)];
        } catch (e) {
            console.warn(`[MEME] r/${sub} gagal:`, e.message);
        }
    }
    return null;
}

module.exports = {
    name: "meme",
    alias: ["memes", "darkjokes"],
    execute: async ({ ryzu, from, msg, reply, command }) => {
        await reply("🔍 Mencari meme tersavage...");

        const meme = await pickMeme(command === 'darkjokes' ? SUBREDDITS.darkjokes : SUBREDDITS.meme);
        if (!meme) return reply("❌ Server meme sedang bermasalah. Coba lagi nanti.");

        await ryzu.sendMessage(from, {
            image: { url: meme.url },
            caption: `🤣 *${meme.title}*\nr/${meme.subreddit}`
        }, { quoted: msg });
    }
};
