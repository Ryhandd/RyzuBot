const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { runFfmpeg, withTmpDir } = require('../../lib/ffmpeg');

const MAX_CHARS = 1000;

/** Gabungkan satu atau beberapa MP3 menjadi satu voice note OGG Opus. */
function convertMp3ToOggOpus(parts) {
    return withTmpDir(async (dir) => {
        const input = path.join(dir, 'in.mp3');
        const output = path.join(dir, 'out.ogg');
        fs.writeFileSync(input, Buffer.concat(parts));
        await runFfmpeg(['-y', '-i', input, '-vn', '-c:a', 'libopus', '-b:a', '48k', '-ac', '1', output]);
        return fs.readFileSync(output);
    });
}

/** Google TTS menolak teks di atas 200 karakter, jadi dipotong per kata. */
function splitText(text, max = 180) {
    const out = [];
    let cur = '';
    for (const word of text.split(/\s+/).flatMap((w) => w.match(new RegExp(`.{1,${max}}`, 'gu')) || [])) {
        if (cur && cur.length + word.length + 1 > max) { out.push(cur); cur = ''; }
        cur = cur ? `${cur} ${word}` : word;
    }
    if (cur) out.push(cur);
    return out;
}

async function googleTts(text) {
    const parts = [];
    for (const chunk of splitText(text)) {
        const res = await axios.get('https://translate.google.com/translate_tts', {
            params: { ie: 'UTF-8', q: chunk, tl: 'id', client: 'tw-ob' }, responseType: 'arraybuffer', timeout: 20000
        });
        parts.push(Buffer.from(res.data));
    }
    return convertMp3ToOggOpus(parts);
}

async function elevenLabs(text, apiKey) {
    const voiceId = process.env.VOICE_ID || 'ErXwobaYiN019PkySvjV';
    const res = await axios.post(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.8, similarity_boost: 0.75 }
    }, {
        headers: { Accept: 'audio/mpeg', 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
        responseType: 'arraybuffer'
    });
    return convertMp3ToOggOpus([Buffer.from(res.data)]);
}

module.exports = {
    name: 'say',
    alias: ['tts', 'vn'],
    category: 'tools',
    desc: 'Mengubah teks menjadi VN menggunakan ElevenLabs (Suara Cowok Smooth)',
    splitText,
    async execute(ctx) {
        const { ryzu, from, msg, q, reply } = ctx;
        
        if (!q) return reply('Ketik teksnya juga dong, contoh: .say Halo apa kabar?');

        if (q.length > MAX_CHARS) return reply(`❌ Teks terlalu panjang (maks ${MAX_CHARS} karakter).`);

        await reply('Sedang memproses suara... 🎙️');

        const apiKey = process.env.ELEVENLABS_API_KEY;
        let audio = null;
        if (apiKey) {
            try {
                audio = await elevenLabs(q, apiKey);
            } catch (e) {
                console.error('[SAY] ElevenLabs gagal, pakai Google TTS:', e.response?.status || e.message);
            }
        }
        try {
            audio = audio || await googleTts(q);
        } catch (e) {
            console.error('[SAY] Google TTS gagal:', e.message);
            return reply('❌ Gagal memproses suara.');
        }
        await ryzu.sendMessage(from, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    }
};
