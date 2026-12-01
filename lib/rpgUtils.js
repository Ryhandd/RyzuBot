// lib/rpgUtils.js
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function safeNum(v, d = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
}

function addMoney(user, amount) {
    user.money = safeNum(user.money);
    amount = safeNum(amount);

    user.money += amount;

    if (user.money > MAX_SAFE)
        user.money = MAX_SAFE;

    if (user.money < 0)
        user.money = 0;

    return user.money;
}

function addExp(user, amount) {
    user.exp = safeNum(user.exp);
    user.exp += safeNum(amount);
    return user.exp;
}

const TIERS = ["stone", "iron", "gold", "diamond", "netherite"];

// Tier equipment disimpan sebagai string ("stone".."netherite").
// Data lama kadang berupa angka (1..5) — ubah ke string, selain itu null.
function tierOf(v) {
    if (typeof v === "number") return TIERS[v - 1] || null;
    if (typeof v === "string" && TIERS.includes(v.toLowerCase())) return v.toLowerCase();
    return null;
}

module.exports = {
    safeNum,
    tierOf,
    TIERS,
    addMoney,
    addExp,
    MAX_SAFE
};
