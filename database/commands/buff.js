const buff = require('../../lib/equipmentBuff');
const { tierOf } = require('../../lib/rpgUtils');

module.exports = {
    name: "buff",
    alias: ["buffs", "effect"],
    execute: async ({ sender, reply }) => {
        const u = global.rpg[sender];
        const d = u.durability || {};
        const sword = tierOf(u.sword), armor = tierOf(u.armor), rod = tierOf(u.rod);
        let txt = `✨ *ACTIVE BUFFS*\n\n`;
        let active = false;

        // ===== EQUIPMENT =====
        // Tier tersimpan sebagai string ("iron" dst.) — dulu dicek "> 0" sehingga tidak pernah tampil
        if (sword && d.sword > 0) {
            const v = ((buff.swordDropBonus(sword, d.sword) - 1) * 100).toFixed(0);
            txt += `⚔️ Sword ${sword.toUpperCase()}: +${v}% Hunt Drop\n`;
            active = true;
        }

        if (armor && d.armor > 0) {
            const v = (buff.armorReduce(armor, d.armor) * 100).toFixed(0);
            txt += `🛡️ Armor ${armor.toUpperCase()}: -${v}% Damage\n`;
            active = true;
        }

        if (rod && d.rod > 0) {
            const v = ((buff.rodFishingBonus(rod, d.rod) - 1) * 100).toFixed(0);
            txt += `🎣 Rod ${rod.toUpperCase()}: +${v}% Fishing\n`;
            active = true;
        }

        // ===== CHARMS =====
        if (u.mining_charm) {
            txt += `⛏️ Mining Charm: +10% Mining Result\n`;
            active = true;
        }

        if (u.fishing_charm) {
            txt += `🎣 Fishing Charm: +10% Fishing Result\n`;
            active = true;
        }

        if (u.hunter_charm) {
            txt += `🏹 Hunter Charm: +15% Hunt Drop\n`;
            active = true;
        }

        // ===== BADGE =====
        if (u.adventure_badge) {
            txt += `🛡️ Adventure Badge: -10% Adventure Damage\n`;
            active = true;
        }

        // ===== PET =====
        if (u.pet_wolf) {
            txt += `🐺 Pet Wolf: +10% Hunt Drop\n`;
            active = true;
        }

        if (u.pet_dragon) {
            txt += `🐉 Pet Dragon: +5% Global EXP\n`;
            active = true;
        }

        // ===== LIMITED =====
        if (u.golden_emblem) {
            txt += `🌟 Golden Emblem: Prestige Item (Special Event)\n`;
            active = true;
        }

        if (!active)
            txt += `❌ Tidak ada buff aktif saat ini.`;

        reply(txt);
    }
};
