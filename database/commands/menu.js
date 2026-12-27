const moment = require('moment-timezone')
const picker = require('../../lib/menuPicker')
const { sendInteractive, btn } = require('../../lib/interactive')
const { getBotThumb } = require('../../lib/botThumb')

// MENU_STYLE=text → matikan tombol, kirim kartu teks biasa (kalau tombol
// tidak muncul di HP user setelah update WhatsApp).
const USE_BUTTONS = () => (process.env.MENU_STYLE || 'buttons').toLowerCase() !== 'text'
const BOT_NAME = 'RyzuBot'

// ─── ISI MENU ───────────────────────────────────────────────────────────────
// Satu sumber data untuk semua tampilan: sub-menu, "semua menu", daftar
// pilihan, dan balas angka. Format baris: [command, keterangan].
// Command null = baris info (bukan perintah).
const MENU = {
  rpg: {
    title: 'RPG & Ekonomi',
    desc: 'Petualangan, mining, toko, hadiah harian',
    intro: 'Kumpulkan item, naikkan level, dan cari uang. Daftar dulu pakai .register <nama>.',
    sections: [
      ['Profil', [
        ['register <nama>', 'daftar akun RPG'],
        ['unregister', 'hapus akun RPG'],
        ['me', 'profil dan inventory'],
        ['limit', 'cek limit harian'],
        ['kolam', 'kelola kolam ikan dan umpan']
      ]],
      ['Aktivitas', [
        ['adventure', 'berpetualang cari XP dan item'],
        ['mining', 'menambang ore dan gem'],
        ['fishing', 'memancing'],
        ['hunt', 'berburu hewan'],
        ['heal', 'pulihkan HP pakai potion']
      ]],
      ['Equipment', [
        ['craft <sword|armor|rod>', 'buat equipment'],
        ['upgrade <sword|armor|rod>', 'naikkan level equipment'],
        ['repair <sword|armor|rod>', 'perbaiki equipment rusak'],
        ['equipment', 'lihat dan ganti equipment'],
        ['buff', 'cek efek yang sedang aktif']
      ]],
      ['Ekonomi', [
        ['money', 'cek saldo'],
        ['shop', 'toko dan daftar harga'],
        ['buy <item> <jumlah>', 'beli item'],
        ['sell <item> <jumlah>', 'jual item'],
        ['tf <item> <jumlah> @tag', 'kirim item ke user lain'],
        ['invest', 'investasikan uang'],
        ['tarik', 'tarik hasil investasi'],
        ['maling @tag', 'curi item atau uang user lain'],
        ['rampok <nominal>', 'rampok bank'],
        ['top <kategori>', 'papan peringkat']
      ]],
      ['Hadiah', [
        ['open <box>', 'buka lootbox'],
        ['daily', 'hadiah harian'],
        ['weekly', 'hadiah mingguan'],
        ['monthly', 'hadiah bulanan'],
        ['yearly', 'hadiah tahunan'],
        ['lotre', 'ikut undian lotre']
      ]]
    ]
  },
  games: {
    title: 'Games',
    desc: 'Tebak-tebakan, catur, werewolf',
    intro: 'Main sendiri atau bareng teman di grup.',
    sections: [
      ['Mini games', [
        ['tebakgambar', 'tebak kata dari gambar'],
        ['tebakgenshin', 'tebak karakter Genshin Impact'],
        ['tebakcharanime', 'tebak karakter anime'],
        ['tebakheromlbb', 'tebak hero MLBB'],
        ['tekateki', 'jawab teka-teki'],
        ['asahotak', 'kuis asah otak'],
        ['family100', 'tebak jawaban terpopuler'],
        ['math <mode>', 'soal matematika (noob sampai insane)'],
        ['chess <elo>', 'catur melawan AI, atau tag lawan'],
        ['tictactoe @lawan', 'tic-tac-toe dengan teman'],
        ['suit @lawan', 'gunting batu kertas'],
        ['slot <taruhan>', 'mesin slot'],
        ['judi <taruhan> <kali>', 'taruhan uang']
      ]],
      ['Werewolf', [
        ['ww join <nama>', 'gabung room'],
        ['ww start', 'mulai permainan'],
        ['ww info', 'status room dan pemain'],
        ['ww cektim', 'status tim'],
        ['ww vote <nomor>', 'voting eliminasi pemain'],
        ['ww kill <nomor>', 'khusus Werewolf: bunuh target (chat pribadi)'],
        ['ww protect <nomor>', 'khusus Guardian: lindungi target (chat pribadi)'],
        ['ww ramal <nomor>', 'khusus Seer: intip role target (chat pribadi)'],
        ['ww next', 'lewati diskusi siang'],
        ['ww out', 'keluar dari room'],
        ['ww reset', 'reset room'],
        ['cekrole', 'cek role lewat chat pribadi'],
        ['ww lb', 'papan peringkat werewolf']
      ]]
    ]
  },
  gacha: {
    title: 'Gacha',
    desc: 'Tarik gacha, rate, koleksi',
    intro: 'Butuh tiket gacha. Tiket bisa dibeli di .shop.',
    sections: [
      ['Perintah', [
        ['gacha', 'tarik gacha 1x'],
        ['gacha 10', 'tarik gacha 10x'],
        ['gachainfo', 'info rate dan detail gacha'],
        ['gachadex', 'galeri koleksi gacha'],
        ['buy gacha_ticket <jumlah>', 'beli tiket gacha']
      ]],
      ['Peluang', [
        [null, 'Common 55%, Rare 25%, Epic 14%'],
        [null, 'Legendary 5%, Limited 1% (pity di tarikan ke-50)']
      ]]
    ]
  },
  media: {
    title: 'Media & Downloader',
    desc: 'YouTube, TikTok, IG, Pinterest',
    intro: 'Kirim link atau judul, bot yang download.',
    sections: [
      ['Downloader', [
        ['play <judul/link>', 'lagu dari YouTube'],
        ['ytmp3 <link>', 'YouTube ke MP3'],
        ['ytmp4 <link>', 'YouTube ke MP4'],
        ['tomp3', 'ubah video jadi file MP3'],
        ['spotify <link>', 'lagu dari Spotify'],
        ['tt <link>', 'video TikTok tanpa watermark'],
        ['ig <link>', 'foto atau video Instagram'],
        ['fb <link>', 'video Facebook'],
        ['mediafire <link>', 'file dari MediaFire'],
        ['scribd <link>', 'dokumen dari Scribd']
      ]],
      ['Gambar', [
        ['pinterest <kata kunci>', 'cari gambar di Pinterest'],
        ['neko / waifu / maid', 'gambar anime acak'],
        ['foxgirl / wolfgirl / vtuber', 'gambar anime acak'],
        ['nekosia <tag>', 'cari gambar anime kustom'],
        ['keanu', 'foto Keanu Reeves'],
        ['meme', 'meme acak'],
        ['darkjokes', 'dark jokes acak']
      ]]
    ]
  },
  tools: {
    title: 'Tools & AI',
    desc: 'AI, cuaca, kurs, QR, translate',
    intro: 'Alat bantu sehari-hari dan AI.',
    sections: [
      ['AI', [
        ['ai <pertanyaan>', 'tanya apa saja'],
        ['chatgpt', 'ngobrol dengan ChatGPT'],
        ['aiimg <prompt>', 'buat gambar dengan AI'],
        ['remini', 'perjelas foto buram (balas foto)'],
        ['say <teks>', 'ubah teks jadi suara'],
        ['simi on/off', 'chatbot Simi'],
        ['shimi on/off', 'chatbot Shimi']
      ]],
      ['Utilitas', [
        ['ping', 'cek kecepatan bot'],
        ['cuaca <kota>', 'info cuaca'],
        ['kurs <USD ke IDR>', 'konversi mata uang'],
        ['translate <kode> <teks>', 'terjemahkan teks'],
        ['kamus <kata>', 'arti kata bahasa Inggris'],
        ['calc <rumus>', 'kalkulator'],
        ['qr <teks/link>', 'buat kode QR'],
        ['shorturl <link>', 'persingkat link'],
        ['ss <link>', 'screenshot website'],
        ['base64 / biner', 'encode dan decode teks'],
        ['quote', 'kutipan motivasi'],
        ['viewonce', 'buka pesan sekali lihat'],
        ['who', 'lacak pengirim asli pesan berantai']
      ]],
      ['Cek akun game', [
        ['id ff <id>', 'Free Fire'],
        ['id mlbb <id>', 'Mobile Legends'],
        ['id codm <id>', 'COD Mobile'],
        ['id aov <id>', 'Arena of Valor'],
        ['id genshin <id>', 'Genshin Impact'],
        ['genshin', 'wiki Genshin Impact']
      ]]
    ]
  },
  sticker: {
    title: 'Sticker',
    desc: 'Sticker, audio sticker, meme',
    intro: 'Kirim atau balas gambar/video dengan perintahnya.',
    sections: [
      ['Perintah', [
        ['sticker / s', 'gambar atau video jadi sticker'],
        ['sa', 'audio sticker (gambar + audio)'],
        ['sacancel', 'batalkan audio sticker'],
        ['smeme <atas|bawah>', 'sticker meme dari gambar'],
        ['qc <teks>', 'sticker quote'],
        ['toimg', 'sticker jadi gambar'],
        ['wm <pack|author>', 'ganti watermark sticker']
      ]]
    ]
  },
  fun: {
    title: 'Fun',
    desc: 'Apakah, kerang ajaib, seberapa',
    intro: 'Hiburan ringan, jangan dibawa serius.',
    sections: [
      ['Tanya bot', [
        ['apakah <pertanyaan>', 'jawaban ya atau tidak'],
        ['kerangajaib <pertanyaan>', 'tanya kerang ajaib'],
        ['tebakumur <nama>', 'tebak umur dari nama'],
        ['tebakgender <nama>', 'tebak gender dari nama'],
        ['iq <nama>', 'cek IQ'],
        ['siapa', 'tunjuk member grup secara acak']
      ]],
      ['Seberapa', [
        ['seberapa<sifat> <nama>', 'cek persentase sifat'],
        [null, 'sifat: ganteng, cantik, imut, pintar, tolol, gila, gay, lesbi'],
        [null, 'contoh: .seberapaganteng Rayhand']
      ]]
    ]
  },
  admin: {
    title: 'Grup & Owner',
    desc: 'Kick, promote, tagall, premium',
    intro: 'Sebagian besar perintah ini khusus admin grup. Bot juga harus jadi admin.',
    sections: [
      ['Anggota', [
        ['kick @tag', 'keluarkan member'],
        ['adduser <nomor>', 'tambahkan nomor ke grup'],
        ['promote @tag', 'jadikan admin'],
        ['demote @tag', 'turunkan dari admin'],
        ['list', 'status registrasi member'],
        ['del', 'hapus pesan (balas pesannya)']
      ]],
      ['Tag', [
        ['tagall <pesan>', 'tag semua member'],
        ['tagadmin', 'tag semua admin'],
        ['hidetag <pesan>', 'tag semua tanpa terlihat']
      ]],
      ['Khusus owner', [
        ['addpremium @tag <hari>', 'tambah premium'],
        ['setpremium @tag <durasi>', 'atur premium'],
        ['delpremium @tag', 'cabut premium'],
        ['listpremium', 'daftar user premium'],
        ['addmoney / setmoney @tag <jumlah>', 'atur uang'],
        ['addexp / setexp @tag <jumlah>', 'atur EXP'],
        ['addlevel / setlevel @tag <jumlah>', 'atur level'],
        ['setafk / delafk @tag', 'atur status AFK']
      ]]
    ]
  }
}

const ORDER = ['rpg', 'games', 'gacha', 'media', 'tools', 'sticker', 'fun', 'admin']

const CATEGORIES = [
  { key: 'all', label: 'Semua Menu', desc: 'Daftar singkat semua perintah' },
  ...ORDER.map((key) => ({ key, label: MENU[key].title, desc: MENU[key].desc }))
]

const FOOTER = (prefix) => `_Ketik ${prefix}menu untuk kembali ke menu utama._`

function getSubMenuText(sub, prefix) {
  if (sub === 'all') {
    const blocks = ORDER.map((key) => {
      const cmds = []
      for (const [, rows] of MENU[key].sections) {
        for (const [cmd] of rows) {
          if (!cmd) continue
          for (const part of cmd.split(' / ')) {
            const name = prefix + part.split(' ')[0]
            if (!cmds.includes(name)) cmds.push(name)
          }
        }
      }
      return `*${MENU[key].title}*  (${prefix}menu ${key})\n${cmds.join(', ')}`
    })
    return `*SEMUA MENU*\nDaftar singkat semua perintah. Ketik ${prefix}menu <kategori> untuk penjelasannya.\n\n${blocks.join('\n\n')}\n\n${FOOTER(prefix)}`
  }

  const m = MENU[sub]
  if (!m) return null
  const sections = m.sections.map(([title, rows]) => {
    const lines = rows.map(([cmd, info]) => (cmd
      ? `• ${cmd.split(' / ').map((c) => prefix + c).join(' / ')} — ${info}`
      : `  ${info}`))
    return `*${title}*\n${lines.join('\n')}`
  })
  return `*${m.title.toUpperCase()}*\n${m.intro}\n\n${sections.join('\n\n')}\n\n${FOOTER(prefix)}`
}

// ─── DAFTAR "PILIH MENU" PER KATEGORI ───────────────────────────────────────
// Bagian yang harus diisi user: <...>, @tag, atau pilihan seperti on/off.
const isArg = (tok) => /[<@|]/.test(tok) || (tok.includes('/') && tok.length > 1)

function parseCommand(part) {
  const toks = part.split(' ')
  const nameToks = []
  for (const t of toks) {
    if (isArg(t) && nameToks.length) break
    nameToks.push(t)
  }
  return { name: nameToks.join(' '), needsArgs: nameToks.length < toks.length || isArg(nameToks[0]) }
}

// Game yang bisa langsung mulai dengan nilai bawaan
const QUICK = {
  'math <mode>': { run: 'math normal', note: 'mode normal' },
  'chess <elo>': { run: 'chess 1000', note: 'ELO 1000' }
}

// Perintah yang menghapus data: dari tombol hanya tampilkan cara pakai, tidak langsung jalan
const CONFIRM = new Set(['unregister', 'ww reset'])

// Perintah yang butuh media atau pesan yang dibalas: dari tombol tampilkan cara pakai
const MEDIA = {
  sticker: 'Kirim gambar/video dengan caption perintah ini, atau balas gambar/video.',
  s: 'Kirim gambar/video dengan caption perintah ini, atau balas gambar/video.',
  sa: 'Kirim video bersuara, atau foto lalu balas audio, dengan perintah ini.',
  smeme: 'Kirim atau balas gambar dengan perintah ini.',
  tomp3: 'Kirim video dengan caption perintah ini, atau balas videonya.',
  toimg: 'Balas sticker dengan perintah ini.',
  remini: 'Kirim atau balas foto dengan perintah ini.',
  del: 'Balas pesan bot yang mau dihapus dengan perintah ini.'
}

/** "addmoney / setmoney @tag <jumlah>" → ["addmoney @tag <jumlah>", "setmoney @tag <jumlah>"]:
 *  isian di bentuk terakhir juga berlaku untuk alias sebelumnya yang polos. */
function expandParts(cmd) {
  const parts = cmd.split(' / ')
  const last = parts[parts.length - 1].split(' ')
  const shared = last.slice(parseCommand(parts[parts.length - 1]).name.split(' ').length).join(' ')
  return parts.map((p) => (shared && !p.includes(' ') ? `${p} ${shared}` : p))
}

/** Seksi untuk tombol "Pilih Menu": perintah tanpa isian langsung jalan,
 *  yang butuh isian menampilkan cara pakainya. */
function buildPickerSections(key, prefix) {
  const seen = new Set()
  const sections = []
  for (const [title, rows] of MENU[key].sections) {
    const out = []
    for (const [cmd, info] of rows) {
      if (!cmd) continue
      for (const part of expandParts(cmd)) {
        const parsed = parseCommand(part)
        const { name } = parsed
        // Perintah khusus owner tidak dijalankan langsung dari tombol
        const needsArgs = parsed.needsArgs || /owner/i.test(title) || CONFIRM.has(name) || !!MEDIA[name]
        const quick = QUICK[part]
        const id = quick ? `${prefix}${quick.run}` : needsArgs ? `${prefix}menu cara ${part}` : `${prefix}${part}`
        if (seen.has(id)) continue
        seen.add(id)
        const description = quick ? `${info}, ${quick.note}` : needsArgs ? `${info} (perlu isian)` : info
        out.push({ title: prefix + name, description, id })
      }
    }
    if (out.length) sections.push({ title, rows: out })
  }
  return sections
}

function findCommand(part) {
  for (const m of Object.values(MENU)) {
    for (const [, rows] of m.sections) {
      for (const [cmd, info] of rows) {
        if (cmd && expandParts(cmd).includes(part)) return { part, info }
      }
    }
  }
  // ".menu cara craft" → cocokkan nama perintahnya saja
  const name = parseCommand(part).name
  for (const m of Object.values(MENU)) {
    for (const [, rows] of m.sections) {
      for (const [cmd, info] of rows) {
        const hit = cmd && expandParts(cmd).find((p) => parseCommand(p).name === name)
        if (hit) return { part: hit, info }
      }
    }
  }
  return null
}

function usageText(part, prefix) {
  const found = findCommand(part)
  if (!found) return null
  const name = parseCommand(found.part).name
  const media = MEDIA[name]
  const hasArgs = parseCommand(found.part).needsArgs
  return `*Cara pakai ${prefix}${name}*\n` +
    `Ketik: ${prefix}${found.part}\n` +
    `Fungsi: ${found.info}` +
    (media ? `\n\n${media}` : '') +
    (hasArgs ? `\n\nGanti bagian <...> dengan isianmu. Untuk @tag, tag orangnya atau balas pesannya.` : '')
}

/** "Semua Menu": semua perintah dalam satu daftar, satu seksi per kategori. */
function buildAllSections(prefix) {
  const seen = new Set()
  return ORDER.map((key) => {
    const rows = buildPickerSections(key, prefix).flatMap((s) => s.rows).filter((r) => !seen.has(r.id) && seen.add(r.id))
    return { title: MENU[key].title, rows }
  }).filter((s) => s.rows.length)
}

const ALL_MENU = { title: 'Semua Menu', intro: 'Semua perintah RyzuBot dalam satu daftar, dikelompokkan per kategori.', sections: [] }

async function sendSubMenu({ ryzu, from, msg, prefix, sub, reply }) {
  const isAll = sub === 'all'
  const m = isAll ? ALL_MENU : MENU[sub]
  if (!m) return false

  const sections = isAll ? buildAllSections(prefix) : buildPickerSections(sub, prefix)
  const options = sections.flatMap((s) => s.rows.map((r) => ({ label: r.title, cmd: r.id })))
  if (USE_BUTTONS()) {
    try {
      const notes = m.sections.flatMap(([, rows]) => rows.filter(([cmd]) => !cmd).map(([, info]) => info))
      // Kartu ini tidak menampilkan nomor, jadi tidak didaftarkan untuk balas angka
      await sendInteractive(ryzu, from, {
        body: `*${m.title.toUpperCase()}*\n${m.intro}${notes.length ? `\n\n${notes.join('\n')}` : ''}\n\nKetuk *Pilih Menu*, pilih satu, lalu kirim.`,
        footer: `${BOT_NAME} • ketik ${prefix}menu untuk kembali`,
        buttons: [btn.list('Pilih Menu', sections)]
      }, { quoted: msg })
      return true
    } catch (e) {
      console.error('[MENU] Tombol Pilih Menu gagal, pakai teks:', e.message)
    }
  }
  // Cadangan tanpa tombol: daftar bernomor, bisa dibalas angka
  let n = 0
  const groups = isAll ? sections.map((sec) => [sec.title, []]) : m.sections
  const body = groups.map(([title, rows]) => {
    // Baris info (tanpa perintah) tetap ditampilkan, tanpa nomor
    const infos = rows.filter(([cmd]) => !cmd).map(([, info]) => info)
    const sec = sections.find((x) => x.title === title)
    const lines = (sec?.rows || []).map((r) => `${++n}. ${r.title} — ${r.description}`)
    return `*${title}*\n${[...lines, ...infos].join('\n')}`
  }).join('\n\n')
  const sent = await reply(`*${m.title.toUpperCase()}*\n${m.intro}\n\n${body}\n\nBalas pesan ini dengan nomornya untuk memilih.\n${FOOTER(prefix)}`)
  picker.register(sent?.key?.id, { options })
  return true
}

// ─── MENU UTAMA ─────────────────────────────────────────────────────────────
const menuModule = {
  name: 'menu',
  alias: [], // 'help' sudah dipakai help.js
  getSubMenuText,
  buildPickerSections,
  CATEGORIES,
  MENU,
  execute: async ({ ryzu, from, msg, reply, pushname, prefix, sender, funcs, args }) => {
    funcs.checkUser(sender)
    const sub = args.length ? args.shift().toLowerCase() : ''

    // .menu games, .menu 3, pilihan dari daftar, atau balas angka
    if (sub === 'cara') {
      const text = usageText(args.join(' '), prefix)
      if (text) return reply(text)
    }
    if (sub) {
      const byNumber = /^\d+$/.test(sub) ? CATEGORIES[Number(sub) - 1]?.key : null
      if (await sendSubMenu({ ryzu, from, msg, prefix, sub: byNumber || sub, reply })) return
    }

    const user = global.rpg[sender] || {}
    const now = moment().tz('Asia/Jakarta')
    const nama = user.name || pushname || 'kamu'
    const status = user.premium ? 'Premium' : 'Free'
    const limit = user.limit ?? 10

    const info =
`Halo, *${nama}*! Ada yang bisa ${BOT_NAME} bantu?

Status  : ${status}
Limit   : ${limit} tersisa
Aktif   : ${funcs.runtime(process.uptime())}
Waktu   : ${now.format('DD/MM/YYYY HH:mm')} WIB`

    const options = CATEGORIES.map((c) => ({ label: c.label, cmd: `${prefix}menu ${c.key}` }))
    const thumb = await getBotThumb(ryzu)

    if (USE_BUTTONS()) {
      try {
        const sent = await sendInteractive(ryzu, from, {
          body: `${info}\n\nKetuk *Lihat Semua Menu* untuk memilih kategori.`,
          footer: `${BOT_NAME} • ketik ${prefix}help untuk panduan`,
          header: { title: BOT_NAME, name: BOT_NAME, thumbnail: thumb },
          buttons: [
            btn.reply('Help', `${prefix}help`),
            btn.reply('Kontak Owner', `${prefix}owner`),
            btn.list('Lihat Semua Menu', [{
              title: 'Kategori',
              // "Semua Menu" tidak ditaruh di sini supaya tidak ada pesan panjang
              rows: CATEGORIES.map((c) => ({ title: c.label, description: c.desc, id: `${prefix}menu ${c.key}` }))
            }])
          ]
        }, { quoted: msg })
        picker.register(sent?.key?.id, {
          options,
          labels: { help: `${prefix}help`, 'kontak owner': `${prefix}owner` },
          chat: from
        })
        return
      } catch (e) {
        console.error('[MENU] Tombol gagal, pakai kartu teks:', e.message)
      }
    }

    // Cadangan tanpa tombol: kartu teks, foto bot sebagai preview (bukan file)
    try {
      const externalAdReply = { title: BOT_NAME, body: `Halo, ${nama}`, mediaType: 1, renderLargerThumbnail: false, sourceUrl: `https://wa.me/${(process.env.OWNER_CONTACT || '628971614687').replace(/[^0-9]/g, '')}` }
      if (thumb) externalAdReply.thumbnail = thumb
      const list = CATEGORIES.map((c, i) => `${i + 1}. ${c.label}`).join('\n')
      const card = await ryzu.sendMessage(from, {
        text: `${info}\n\n*Pilih menu*, balas pesan ini dengan nomornya:\n${list}\n\nAtau ketik ${prefix}menu <kategori>, misalnya ${prefix}menu games.`,
        contextInfo: { externalAdReply }
      }, { quoted: msg })
      picker.register(card?.key?.id, { options })
    } catch (e) {
      console.error('[MENU ERROR]', e.message)
      return reply(`Menu gagal dikirim: ${e.message}`)
    }
  }
}

module.exports = menuModule
