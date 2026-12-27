// Werewolf: satu-satunya helper eksternal = leaderboard & komposisi role.
// (modul wwUtils/wwAdv/wwRef duplikat sudah dihapus; state game ada di room ryzu.werewolf)
if (!global.wwLeaderboard) global.wwLeaderboard = {}
function getLeaderboard() {
    return Object.entries(global.wwLeaderboard)
        .map(([id, w]) => ({
            id,
            username: w.name || id.split("@")[0],
            wins: w.wins || 0,
            games: w.games || 0,
            winRate: w.games ? Math.round(((w.wins || 0) / w.games) * 100) : 0
        }))
        .sort((a, b) => b.wins - a.wins)
        .slice(0, 10)
}
// Pencatat statistik werewolf (pengganti updatePlayerStats dari wwUtils lama)
function recordWwStats(room) {
    if (!room || !room.player || !room.winner) return;
    for (const pl of room.player) {
        const rec = global.wwLeaderboard[pl.id] || { wins: 0, games: 0, name: pl.nickname };
        rec.name = pl.nickname || rec.name;
        rec.games += 1;
        const won =
            (room.winner === "WEREWOLF" && pl.role === "WEREWOLF") ||
            (room.winner === "VILLAGER" && pl.role !== "WEREWOLF");
        if (won) rec.wins += 1;
        global.wwLeaderboard[pl.id] = rec;
    }
}

function getBalancedRoles(n) {
    const configs = {
        4: ["WEREWOLF", "SEER", "VILLAGER", "VILLAGER"],
        5: ["WEREWOLF", "SEER", "GUARDIAN", "VILLAGER", "VILLAGER"],
        6: ["WEREWOLF", "SEER", "GUARDIAN", "VILLAGER", "VILLAGER", "VILLAGER"],
        7: ["WEREWOLF", "WEREWOLF", "SEER", "GUARDIAN", "VILLAGER", "VILLAGER", "VILLAGER"],
        8: ["WEREWOLF", "WEREWOLF", "SEER", "GUARDIAN", "VILLAGER", "VILLAGER", "VILLAGER", "VILLAGER"]
    };
    if (configs[n]) return [...configs[n]];
    const out = ["WEREWOLF", "SEER", "GUARDIAN"];
    while (out.length < n) out.push(out.length % 4 === 3 ? "WEREWOLF" : "VILLAGER");
    return out;
}

const DAY_MS = 5 * 60 * 1000;
const VOTE_MS = 60 * 1000;
const NIGHT_MS = 60 * 1000;
const MAX_PLAYERS = 10;

const alive = (room) => room.player.filter((p) => p.alive);
const listPlayers = (room) => room.player.map((p, i) => `${i + 1}. ${p.nickname} (${p.alive ? "🟢 Hidup" : "💀 Mati"})`).join("\n");

/** Suara terbanyak, atau null kalau tidak ada suara atau seri. */
function topVote(votes) {
    const count = {};
    for (const id of Object.values(votes)) count[id] = (count[id] || 0) + 1;
    const sorted = Object.entries(count).sort((a, b) => b[1] - a[1]);
    if (!sorted.length || (sorted[1] && sorted[1][1] === sorted[0][1])) return null;
    return sorted[0][0];
}

/** Target dari tag/balasan, nomor urut di .ww cektim, atau nama. */
function findTarget(room, arg, taggedId) {
    const text = String(arg || "").trim().toLowerCase();
    const target =
        (taggedId && room.player.find((p) => p.id === taggedId)) ||
        (/^\d+$/.test(text) && room.player[Number(text) - 1]) ||
        room.player.find((p) => p.nickname.toLowerCase() === text);
    return target || null;
}

// Pesan grup selalu lewat socket yang sedang aktif, karena timer bisa berjalan
// melewati reconnect.
let activeSock = null;
function announce(room, text) {
    return activeSock.sendMessage(room.id, { text }).catch((e) => console.error("[WW] kirim gagal:", e.message));
}

function setPhase(room, phase, ms) {
    clearTimeout(room.timer);
    room.phase = phase;
    room.timer = setTimeout(() => nextPhase(room).catch((e) => console.error("[WW]", e)), ms);
}

/** Cek pemenang. Kalau ada: umumkan, catat statistik, tutup room. */
async function finishIfWon(room) {
    const wolves = alive(room).filter((p) => p.role === "WEREWOLF").length;
    const others = alive(room).length - wolves;
    if (wolves > 0 && wolves < others) return false;

    room.winner = wolves === 0 ? "VILLAGER" : "WEREWOLF";
    clearTimeout(room.timer);
    delete room.rooms[room.id];
    recordWwStats(room);
    const roles = room.player.map((p) => `${getRoleEmoji(p.role)} ${p.nickname}: ${p.role}${p.alive ? "" : " 💀"}`).join("\n");
    await announce(room, `🏁 *GAME SELESAI*\n\n${room.winner === "VILLAGER" ? "👤 Warga menang, semua werewolf tereliminasi!" : "🐺 Werewolf menang, warga kalah jumlah!"}\n\n${roles}`);
    return true;
}

async function startDay(room, news = "") {
    setPhase(room, "day", DAY_MS);
    await announce(room, `${news}☀️ *HARI KE-${room.day}, FASE SIANG (5 menit)*\nSilakan berdiskusi. Pemain bisa ketik *.ww next* untuk langsung voting.`);
}

async function nextPhase(room) {
    if (room.rooms[room.id] !== room) return;

    if (room.phase === "day") {
        room.votes = {};
        setPhase(room, "vote", VOTE_MS);
        return announce(room, `🗳️ *FASE VOTING (1 menit)*\nKetik *.ww vote <nomor>* di sini.\n\n${listPlayers(room)}`);
    }

    if (room.phase === "vote") {
        const out = room.player.find((p) => p.id === topVote(room.votes));
        if (out) out.alive = false;
        await announce(room, out
            ? `💀 *${out.nickname}* dieliminasi lewat voting. Perannya: ${getRoleEmoji(out.role)} ${out.role}.`
            : "🤷 Tidak ada yang dieliminasi (tidak ada suara atau hasilnya seri).");
        if (await finishIfWon(room)) return;
        room.kills = {};
        room.guarded = null;
        room.seen = false;
        setPhase(room, "night", NIGHT_MS);
        return announce(room, `🌙 *FASE MALAM (1 menit)*\nWerewolf, Seer, dan Guardian: lakukan aksi lewat *chat pribadi bot*.\n\n${listPlayers(room)}`);
    }

    // Malam selesai
    const victim = room.player.find((p) => p.id === topVote(room.kills));
    let news = "🌅 Malam berlalu dengan tenang, tidak ada korban.\n\n";
    if (victim && victim.id !== room.guarded) {
        victim.alive = false;
        news = `🌅 Pagi ini *${victim.nickname}* ditemukan tewas. Perannya: ${getRoleEmoji(victim.role)} ${victim.role}.\n\n`;
    }
    room.day++;
    if (victim && !victim.alive) {
        await announce(room, news.trim());
        news = "";
        if (await finishIfWon(room)) return;
    }
    return startDay(room, news);
}

/** Semua pemain malam sudah beraksi → tidak perlu menunggu waktu habis. */
function nightDone(room) {
    const has = (role) => alive(room).some((p) => p.role === role);
    const wolves = alive(room).filter((p) => p.role === "WEREWOLF");
    return wolves.every((w) => room.kills[w.id]) && (!has("GUARDIAN") || room.guarded) && (!has("SEER") || room.seen);
}

const HELP = `📖 *PERINTAH WEREWOLF*

*Di grup*
.ww join [nama] - Join game
.ww start - Mulai game (min 4 orang)
.ww cektim - Lihat pemain dan nomornya
.ww vote [nomor] - Vote saat fase voting
.ww next - Lewati diskusi siang
.ww out - Keluar sebelum mulai
.ww reset - Batalkan game

*Di chat pribadi bot*
.ww kill [nomor] - Bunuh (Werewolf)
.ww protect [nomor] - Lindungi (Guardian)
.ww ramal [nomor] - Ramal (Seer)
.cekrole - Cek role kamu

*Lainnya*
.ww info - Daftar role
.ww rules - Aturan main
.ww lb - Leaderboard`;

module.exports = {
    name: "ww",
    alias: ["werewolf", "cekrole", "cektim", "wwstatus", "wwhelp"],
    description: "Main Werewolf Game",
    execute: async ({ ryzu, from, sender, args, command, reply, isGroup, isAdmin, isCreator, mentionUser, quotedUser }) => {
        activeSock = ryzu;
        if (!ryzu.werewolf) ryzu.werewolf = {};
        const rooms = ryzu.werewolf;

        let cmd = (args.shift() || "").toLowerCase();
        const arg = args.join(" ").trim();
        if (command === "cekrole") cmd = "cekrole";
        if (command === "cektim" || command === "wwstatus") cmd = "cektim";
        if (command === "wwhelp") cmd = "info";
        if (!cmd) return reply(HELP);

        // Di chat pribadi: pakai game yang sedang diikuti pemain ini
        const room = isGroup
            ? rooms[from]
            : Object.values(rooms).find((r) => r.status === "playing" && r.player.some((p) => p.id === sender));
        const me = room?.player.find((p) => p.id === sender);
        const tagged = mentionUser?.[0] || quotedUser;

        // Aksi malam: hanya lewat chat pribadi supaya perannya tidak ketahuan
        const nightAction = (role) => {
            if (isGroup) return "🤫 Kirim perintah ini lewat *chat pribadi bot* supaya peranmu tidak ketahuan.";
            if (!room) return "❌ Kamu tidak sedang ikut game Werewolf.";
            if (me.role !== role || !me.alive) return `❌ Kamu bukan ${role} yang masih hidup.`;
            if (room.phase !== "night") return "❌ Belum malam. Tunggu fase malam.";
            const target = findTarget(room, arg);
            if (!target || !target.alive) return `❌ Target tidak valid. Pilih nomor pemain yang hidup:\n${listPlayers(room)}`;
            return target;
        };
        const afterNight = () => (nightDone(room) ? nextPhase(room) : undefined);

        switch (cmd) {
            case "lb":
            case "leaderboard": {
                const lb = getLeaderboard();
                if (!lb.length) return reply("❌ Belum ada data leaderboard.");
                return reply(`🏆 *LEADERBOARD WEREWOLF*\n\n${lb.map((p, i) => `${i + 1}. ${p.username}\n   Win: ${p.wins} | Games: ${p.games} | WR: ${p.winRate}%`).join("\n")}`);
            }

            case "rules":
                return reply("📖 *RULES WEREWOLF*\n\n1. Game minimal 4 orang, maksimal 10.\n2. Siang (5 menit): diskusi di grup.\n3. Voting (1 menit): eliminasi yang dicurigai. Hasil seri berarti tidak ada yang keluar.\n4. Malam (1 menit): Werewolf membunuh, Seer meramal, Guardian melindungi, semuanya lewat chat pribadi bot.\n5. Warga menang kalau semua werewolf mati. Werewolf menang kalau jumlahnya sama atau lebih banyak dari warga.\n6. Jangan menyebarkan role di grup!");

            case "info":
                return reply("🎭 *DAFTAR ROLE WEREWOLF*\n\n🐺 *WEREWOLF*\nBunuh 1 warga setiap malam\n\n👤 *VILLAGER*\nVoting untuk mengeliminasi yang dicurigai\n\n🔮 *SEER*\nRamal role 1 pemain setiap malam\n\n🛡️ *GUARDIAN*\nLindungi 1 orang setiap malam\n\nKetik *.ww* untuk daftar perintah.");

            case "cekrole":
                if (!room || room.status !== "playing") return reply("❌ Tidak ada game WW yang sedang berlangsung.");
                if (!me) return reply("❌ Kamu bukan peserta game ini.");
                await ryzu.sendMessage(sender, { text: `🎭 *ROLE KAMU: ${me.role}*\n${getRoleDescription(me.role)}\nStatus: ${me.alive ? "🟢 Hidup" : "🔴 Mati"}\n\n_Jangan bagikan role ke orang lain!_` });
                return isGroup ? reply("✅ Role kamu dikirim ke chat pribadi.") : undefined;

            case "cektim":
                if (!room) return reply("❌ Tidak ada room Werewolf.");
                return reply(`📊 *STATUS WEREWOLF*\n${room.status === "playing" ? `🎮 Hari ke-${room.day}, fase ${({ day: "siang", vote: "voting", night: "malam" })[room.phase]}` : "⏳ Menunggu dimulai"}\n\n👥 *PEMAIN (${room.player.length}/${MAX_PLAYERS})*\n${listPlayers(room)}`);

            case "join": {
                if (!isGroup) return reply("❌ Join harus dari grup.");
                if (room?.status === "playing") return reply("❌ Game sudah dimulai.");
                if (!arg) return reply("❌ Masukkan nama anda! Contoh: *.ww join Ryzu*");
                if (arg.length > 20 || /^\d+$/.test(arg)) return reply("❌ Nama maksimal 20 karakter dan tidak boleh angka saja.");
                if (me) return reply("❌ Kamu sudah join.");
                if (room?.player.length >= MAX_PLAYERS) return reply("❌ Sudah penuh.");
                if (room?.player.some((p) => p.nickname.toLowerCase() === arg.toLowerCase())) return reply("❌ Nama itu sudah dipakai pemain lain.");
                if (Object.values(rooms).some((r) => r !== room && r.player.some((p) => p.id === sender))) return reply("❌ Kamu masih ikut game Werewolf di grup lain.");

                const r = room || (rooms[from] = { id: from, status: "waiting", player: [], day: 1, phase: "day", votes: {}, kills: {} });
                // Tidak ikut ter-serialize, hanya untuk menghapus room saat game selesai
                Object.defineProperty(r, "rooms", { value: rooms, configurable: true });
                r.player.push({ id: sender, role: "", alive: true, nickname: arg });
                return reply(`✅ Berhasil join dengan nama *${arg}*!\n\n👥 Peserta: ${r.player.length}/${MAX_PLAYERS}\n${r.player.map((p, i) => `${i + 1}. ${p.nickname}`).join("\n")}`);
            }

            case "start": {
                if (!isGroup) return reply("❌ Mulai game dari grup.");
                if (!room || room.player.length < 4) return reply("❌ Minimal 4 pemain.");
                if (room.status === "playing") return reply("❌ Game sudah jalan.");
                if (!me) return reply("❌ Hanya pemain yang sudah join yang bisa memulai.");

                room.status = "playing";
                room.day = 1;
                const roles = getBalancedRoles(room.player.length);
                for (let i = roles.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [roles[i], roles[j]] = [roles[j], roles[i]];
                }
                room.player.forEach((p, i) => { p.role = roles[i]; p.alive = true; });

                const wolves = room.player.filter((p) => p.role === "WEREWOLF");
                const failed = [];
                for (const p of room.player) {
                    const team = p.role === "WEREWOLF" && wolves.length > 1 ? `\n\nTim werewolf: ${wolves.map((w) => w.nickname).join(", ")}` : "";
                    try {
                        await ryzu.sendMessage(p.id, { text: `🎮 *GAME WEREWOLF DIMULAI!*\n\n🎭 Role Kamu: *${p.role}*\n${getRoleDescription(p.role)}${team}\n\nNomor pemain:\n${room.player.map((x, i) => `${i + 1}. ${x.nickname}`).join("\n")}` });
                    } catch (e) {
                        failed.push(p.nickname);
                    }
                }

                const scenarios = [
                    "🌕 Desa diserang werewolf misterius...",
                    "🌲 Malam gelap, suara lolongan terdengar...",
                    "🏚️ Warga mulai curiga satu sama lain..."
                ];
                return startDay(room, `🎮 *GAME DIMULAI!*\n${scenarios[Math.floor(Math.random() * scenarios.length)]}\nRole sudah dikirim ke chat pribadi.${failed.length ? `\n⚠️ Gagal kirim role ke: ${failed.join(", ")}. Chat bot dulu lalu ketik .cekrole.` : ""}\n\n`);
            }

            case "kill": {
                const target = nightAction("WEREWOLF");
                if (typeof target === "string") return reply(target);
                if (target.role === "WEREWOLF") return reply("❌ Tidak bisa membunuh sesama werewolf.");
                room.kills[sender] = target.id;
                await reply(`✅ Target malam ini: *${target.nickname}*.`);
                return afterNight();
            }

            case "protect": {
                const target = nightAction("GUARDIAN");
                if (typeof target === "string") return reply(target);
                room.guarded = target.id;
                await reply(`✅ Kamu melindungi *${target.nickname}* malam ini.`);
                return afterNight();
            }

            case "ramal": {
                const target = nightAction("SEER");
                if (typeof target === "string") return reply(target);
                if (room.seen) return reply("❌ Kamu sudah meramal malam ini.");
                room.seen = true;
                await reply(`🔮 *HASIL RAMALAN*\n${getRoleEmoji(target.role)} ${target.nickname}: *${target.role}*`);
                return afterNight();
            }

            case "vote": {
                if (!isGroup) return reply("❌ Vote dilakukan di grup.");
                if (!room || room.status !== "playing" || room.phase !== "vote") return reply("❌ Belum fase voting.");
                if (!me?.alive) return reply("❌ Kamu tidak bisa vote.");
                const target = findTarget(room, arg, tagged);
                if (!target || !target.alive) return reply("❌ Target tidak valid. Pakai nomor, nama, atau tag pemain yang hidup.");
                room.votes[sender] = target.id;
                const total = alive(room).length;
                await reply(`✅ ${me.nickname} mem-vote ${target.nickname} (${Object.keys(room.votes).length}/${total})`);
                return Object.keys(room.votes).length >= total ? nextPhase(room) : undefined;
            }

            case "next":
                if (!room || room.status !== "playing") return reply("❌ Tidak ada game yang berjalan.");
                if (!me?.alive) return reply("❌ Hanya pemain yang masih hidup.");
                if (room.phase !== "day") return reply("❌ Hanya fase siang yang bisa dilewati.");
                return nextPhase(room);

            case "out":
                if (!room || !me) return reply("❌ Kamu tidak ada di room Werewolf.");
                if (room.status === "playing") return reply("❌ Jangan kabur!");
                room.player = room.player.filter((p) => p.id !== sender);
                if (!room.player.length) delete rooms[from];
                return reply("✅ Berhasil keluar.");

            case "reset":
                if (!room) return reply("❌ Tidak ada room Werewolf.");
                if (!me && !isAdmin && !isCreator) return reply("❌ Hanya pemain atau admin grup.");
                clearTimeout(room.timer);
                delete rooms[room.id];
                return reply("✅ Game direset.");

            default:
                return reply(`🤔 Perintah tidak dikenali: ".ww ${cmd}"\nKetik *.ww* untuk daftar perintah.`);
        }
    }
};

// Helper Functions
function getRoleDescription(role) {
    const descriptions = {
        "WEREWOLF": "🐺 Bunuh warga di malam hari\n(Aksi di chat pribadi bot: .ww kill [nomor])",
        "VILLAGER": "👤 Cari werewolf dan vote saat siang\n(Aksi di grup: .ww vote [nomor])",
        "SEER": "🔮 Ramal role pemain tiap malam\n(Aksi di chat pribadi bot: .ww ramal [nomor])",
        "GUARDIAN": "🛡️ Lindungi warga tiap malam\n(Aksi di chat pribadi bot: .ww protect [nomor])",
    };
    return descriptions[role] || "Peran tidak diketahui";
}

function getRoleEmoji(role) {
    const emojis = { "WEREWOLF": "🐺", "VILLAGER": "👤", "SEER": "🔮", "GUARDIAN": "🛡️" };
    return emojis[role] || "❓";
}