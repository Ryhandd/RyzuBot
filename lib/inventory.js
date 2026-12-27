/**
 * Library untuk mengelola item inventory RPG
 * Lokasi: lib/inventory.js
 */

const items_data = {
    // COMMON
    "potion": { name: "🧪 Health Potion", durability: "Sekali Pakai" },
    "gacha_ticket": { name: "🎟️ Gacha Ticket", durability: "Sekali Pakai" },

    // RARE
    "mining_charm": { name: "⛏️ Mining Charm", durability: "100" },
    "fishing_charm": { name: "🎣 Fishing Charm", durability: "100" },
    "hunter_charm": { name: "🏹 Hunter Charm", durability: "100" },

    // EPIC
    "pet_wolf": { name: "🐺 Loyal Wolf", durability: "Infinite" },
    "adventure_badge": { name: "🏅 Adventurer Badge", durability: "Permanent" },

    // LEGENDARY
    "pet_dragon": { name: "🐉 Ancient Dragon", durability: "Infinite" },

    // LIMITED
    "golden_emblem": { name: "🔱 Golden Emblem", durability: "Permanent" },
    "ancient_relic": { name: "🏺 Ancient Relic", durability: "Permanent" }
};

/**
 * Membuat object item lengkap berdasarkan ID dan rarity
 * @param {string} itemId 
 * @param {string} rarity 
 * @returns {object}
 */
function createItem(itemId, rarity) {
    const base = items_data[itemId] || { name: itemId, durability: "Unknown" };
    
    return {
        id: itemId,
        name: base.name,
        rarity: rarity, // 'common', 'rare', dll
        durability: base.durability,
        obtainedAt: Date.now()
    };
}

// Item gacha yang efeknya dibaca dari user[id] (lihat buff.js, hunt.js, mining.js, dst.)
const EFFECT_ITEMS = [
    "mining_charm", "fishing_charm", "hunter_charm",
    "pet_wolf", "adventure_badge", "pet_dragon", "golden_emblem"
];
const CONSUMABLES = ["potion", "gacha_ticket"];

/** Berikan satu hasil gacha: potion/tiket masuk saldo, sisanya masuk inventory + efeknya aktif. */
function applyGachaItem(user, item) {
    if (CONSUMABLES.includes(item.id)) {
        user[item.id] = (Number(user[item.id]) || 0) + 1;
        return;
    }
    user.inventory.push(item);
    if (EFFECT_ITEMS.includes(item.id)) user[item.id] = (Number(user[item.id]) || 0) + 1;
}

/** Dulu hasil gacha hanya masuk inventory tanpa efek. Aktifkan sekali untuk item lama. */
function migrateGachaItems(user) {
    if (user.gachaApplied) return;
    user.gachaApplied = true;
    if (!Array.isArray(user.inventory) || !user.inventory.length) return;
    const old = user.inventory;
    user.inventory = [];
    for (const item of old) applyGachaItem(user, item);
}

module.exports = {
    createItem,
    applyGachaItem,
    migrateGachaItems,
    items_data
};
