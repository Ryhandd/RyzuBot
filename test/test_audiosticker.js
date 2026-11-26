/**
 * Quick validation test for Audio Sticker (.sa) command
 */

const path = require("path")
const fs = require("fs")
const { execSync } = require("child_process")

let p = 0, f = 0
function ok(c, l) { if (c) { console.log("  ✅", l); p++ } else { console.error("  ❌ FAIL:", l); f++ } }

console.log("\n🧪 Audio Sticker Validation\n")

// Module load
console.log("📦 Module Loading")
const sa = require("../database/commands/audiosticker.js")
ok(sa.name === "sa", "name is 'sa'")
ok(sa.alias.includes("sacancel"), "alias has 'sacancel'")
ok(typeof sa.execute === "function", "has execute function")
ok(sa.category === "tools", "category is 'tools'")

// Lib dependencies
console.log("\n📚 Lib Dependencies")
const { createSticker } = require("../lib/sticker")
ok(typeof createSticker === "function", "createSticker exists")
const { buildExifBuffer } = require("../lib/exif")
ok(typeof buildExifBuffer === "function", "buildExifBuffer exists")

// FFmpeg
console.log("\n🔧 FFmpeg")
const fp = require("ffmpeg-static")
ok(typeof fp === "string" && fs.existsSync(fp), "FFmpeg binary exists at " + fp)

// ryzu.js caption support
console.log("\n📄 ryzu.js Caption Support")
const r = fs.readFileSync(path.join(__dirname, "..", "ryzu.js"), "utf-8")
ok(r.includes("audioMessage?.caption"), "handles audioMessage caption")
ok(r.includes("documentMessage?.caption"), "handles documentMessage caption")
ok(r.includes("documentWithCaptionMessage"), "handles documentWithCaptionMessage")

// Menu
console.log("\n📋 Menu Integration")
const menu = fs.readFileSync(path.join(__dirname, "..", "database", "commands", "menu.js"), "utf-8")
ok(menu.includes("sa —"), "menu includes .sa")
ok(menu.includes("sacancel"), "menu includes .sacancel")

// Security
console.log("\n🔒 Security")
const gi = fs.readFileSync(path.join(__dirname, "..", ".gitignore"), "utf-8")
ok(gi.includes(".env"), ".env in .gitignore")
ok(gi.includes("RyzuSesi"), "RyzuSesi in .gitignore")
ok(gi.includes("tmp"), "tmp in .gitignore")

// Syntax check all command files
console.log("\n🔗 Command Syntax Check")
const cf = path.join(__dirname, "..", "database", "commands")
const files = fs.readdirSync(cf).filter(x => x.endsWith(".js"))
let syntaxOk = true
for (const file of files) {
  try {
    execSync(`node -c "${path.join(cf, file)}"`, { stdio: "pipe" })
  } catch (e) {
    syntaxOk = false
    console.error("  Syntax error in", file)
  }
}
ok(syntaxOk, `All ${files.length} command files pass syntax check`)

// Summary
console.log("\n" + "═".repeat(50))
console.log(`📊 Results: ${p} passed, ${f} failed`)
console.log("═".repeat(50) + "\n")

process.exit(f > 0 ? 1 : 0)
