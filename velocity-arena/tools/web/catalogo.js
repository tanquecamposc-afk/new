// Generates docs/CATALOGO.md from the game itself (web/index.html): items, rarities, prices, pass tracks and challenges.
// Usage: node tools/web/catalogo.js > docs/CATALOGO.md
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../../web/index.html"), "utf8");
const blocks = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/src|type/.test(m[1])).map((m) => m[2]);
const src = blocks.sort((a, b) => b.length - a.length)[0];
function grab(name, open) {   // returns the literal that follows "const NAME = "
  const a = src.indexOf("const " + name + " = "); if (a < 0) throw new Error(name); let i = src.indexOf(open, a), d = 0, j = i;
  const close = open === "[" ? "]" : "}"; for (; j < src.length; j++) { if (src[j] === open) d++; else if (src[j] === close && !--d) break; }
  return eval("(" + src.slice(i, j + 1) + ")");
}
const ITEMS = grab("ITEMS", "["), RARITY = grab("RARITY", "["), PBR = grab("PRICE_BY_RARITY", "["), PM = grab("PRICE_MULT", "{");
const PASS = grab("PASS", "{"), PF = grab("PASS_FREE", "{"), PP = grab("PASS_PREM", "{"), MIL = grab("PASS_MILESTONES", "[");
const SLOT = grab("SLOT_TYPES", "{"), CH = grab("CHALLENGES", "["), WK = grab("WEEKLY", "["), SS = grab("SEASONAL", "[");
const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i])); const priceFor = (it) => Math.round(PBR[it.rarity || 0] * (PM[it.type] || 1) / 10) * 10;
for (const s of SS) if (s.item && ITEM[s.item]) ITEM[s.item].ch = s.text;
const passOf = {}; for (const [tr, tab] of [["gratis", PF], ["premium", PP]]) for (const [t, v] of Object.entries(tab)) for (const id of [].concat(v)) passOf[id] = "Pase " + tr + " · nivel " + t;
const source = (it) => it.free ? "Inicial" : passOf[it.id] || (it.ch ? "Desafío: " + it.ch : null) || (it.rank != null ? "Recompensa de rango" : null) || ("season" in it ? "Recompensa de temporada" : null) || (it.price ? priceFor(it) + " CR" : "—");
const out = [];
out.push("# Catálogo de VELOCITY ARENA (generado desde el juego)", "", "> `node tools/web/catalogo.js > docs/CATALOGO.md`. Todo es original y cosmético: ningún objeto cambia la física ni da ventaja.", "");
out.push("## Rarezas y precios", "", "| Rareza | Precio base (CR) |", "|---|---|"); RARITY.forEach((r, k) => out.push("| " + r + " | " + PBR[k] + " |"));
out.push("", "Multiplicador por tipo: " + Object.entries(PM).map(([k, v]) => (SLOT[k] || k) + " ×" + v).join(", ") + ". Paquetes: suma de su contenido × 0,75 (lo que ya tienes se descuenta y devuelve créditos).", "");
const types = [...new Set(ITEMS.map((i) => i.type))].filter((t) => t !== "boost");
out.push("## Objetos (" + ITEMS.filter((i) => i.type !== "boost" && i.type !== "pack").length + " cosméticos + " + ITEMS.filter((i) => i.type === "pack").length + " paquetes)", "");
for (const t of types) { const list = ITEMS.filter((i) => i.type === t); out.push("### " + (SLOT[t] || (t === "pack" ? "Paquetes" : t)) + " (" + list.length + ")", "", "| Nombre | Rareza | Cómo se consigue |", "|---|---|---|");
  for (const it of list) out.push("| " + it.name + (it.anim ? " (animada)" : "") + " | " + RARITY[it.rarity || 0] + " | " + source(it) + " |"); out.push(""); }
out.push("## " + PASS.name, "", "Del " + PASS.start + " al " + PASS.end + " · " + PASS.tiers + " niveles · " + PASS.tierXP + " XP por nivel · tras el 100, niveles extra cada " + PASS.bonusXP + " XP · premium " + PASS.premium + " CR (moneda virtual).", "");
out.push("Los niveles sin objeto dan créditos o potenciadores. Hitos: " + MIL.join(", ") + ".", "", "| Nivel | Gratis | Premium |", "|---|---|---|");
for (let t = 1; t <= PASS.tiers; t++) { if (!PF[t] && !PP[t]) continue; const n = (v) => v ? [].concat(v).map((id) => ITEM[id] ? ITEM[id].name : id).join(" + ") : "créditos"; out.push("| " + t + (MIL.includes(t) ? " ★" : "") + " | " + n(PF[t]) + " | " + n(PP[t]) + " |"); }
out.push("", "## Desafíos", "");
for (const [title, list] of [["Diarios (3 al día de este grupo)", CH], ["Semanales (5 por semana de este grupo)", WK], ["De temporada (todos)", SS]]) { out.push("### " + title, "", "| Desafío | XP | CR | Objeto |", "|---|---|---|---|"); for (const c of list) out.push("| " + c.text + " | " + c.xp + " | " + c.cr + " | " + (c.item && ITEM[c.item] ? ITEM[c.item].name : "") + " |"); out.push(""); }
console.log(out.join("\n"));
