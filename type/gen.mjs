#!/usr/bin/env node
// Brand's type scale: derive the font-size tokens from type/scale.json, and project
// the shipped values into a Lean term that type/BrandType proves.
//   node type/gen.mjs          # rewrite the font-size lines of tokens/tokens.json, then write the Lean term
//   node type/gen.mjs --check  # exit 1 if tokens.json drifted from scale.json, or the Lean term is stale
//
// Two directions, on purpose:
//   scale.json  → tokens.json   (this script derives the values; the only place sizes are chosen)
//   tokens.json → Tokens.lean   (the values AS SHIPPED, read back, so the kernel checks what ships,
//                                not what this script believes it wrote)
// This script is UNTRUSTED by the proofs. It copies rem strings as exact decimal fractions;
// every property (on the scale, ≥ floor, how many sizes) is decided by the Lean kernel.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const check = process.argv.includes("--check");
const tokensPath = join(root, "tokens/tokens.json");
const leanPath = join(here, "BrandType/Tokens.lean");

const scale = JSON.parse(readFileSync(join(here, "scale.json"), "utf8"));
const base = BigInt(scale.base.px);
const rn = BigInt(scale.ratio.num), rd = BigInt(scale.ratio.den);

// Nearest whole px to base·(num/den)^k, exactly (BigInt, no floating point).
const stepPx = (k) => {
  const [n, d] = k >= 0 ? [base * rn ** BigInt(k), rd ** BigInt(k)] : [base * rd ** BigInt(-k), rn ** BigInt(-k)];
  return Number((2n * n + d) / (2n * d));
};
// px → rem as an exact decimal string (px/16 terminates: 16 = 2^4).
const rem = (px) => `${+(px / 16).toFixed(4)}rem`;

// 1. Derive: role → px, and the primitive literals those px need (ascending, no orphans).
const roles = Object.entries(scale.steps).map(([name, k]) => ({ name, k, px: stepPx(k) }));
const pxs = [...new Set(roles.map((r) => r.px))].sort((a, b) => a - b);

// 2. Rewrite only the font-size lines of tokens.json (it is hand-formatted; keep every other byte).
const src = readFileSync(tokensPath, "utf8");
const lines = src.split("\n");
const primRe = /^(\s*)"font-size-\d+": \{ "\$type": "dimension", "\$value": "[^"]+" \}(,?)$/;
const firstPrim = lines.findIndex((l) => primRe.test(l));
if (firstPrim < 0) throw new Error("no primitive.font-size-* lines in tokens.json");
let lastPrim = firstPrim;
while (lastPrim + 1 < lines.length && primRe.test(lines[lastPrim + 1])) lastPrim++;
const [, indent] = lines[firstPrim].match(primRe);
const [, , trail] = lines[lastPrim].match(primRe);
const primLines = pxs.map((p, i) =>
  `${indent}"font-size-${p}": { "$type": "dimension", "$value": "${rem(p)}" }${i === pxs.length - 1 ? trail : ","}`);
let out = [...lines.slice(0, firstPrim), ...primLines, ...lines.slice(lastPrim + 1)];
for (const r of roles) {
  const re = new RegExp(`^(\\s*"${r.name}": \\{ "\\$type": "dimension", "\\$value": )"[^"]+"(.*)$`);
  const i = out.findIndex((l) => re.test(l));
  if (i < 0) throw new Error(`size.${r.name} not found in tokens.json`);
  out[i] = out[i].replace(re, `$1"{primitive.font-size-${r.px}}"$2`).replace(/\(\d+(?:\.\d+)?px\)/, `(${r.px}px)`);
}
const derived = out.join("\n");

// 3. Read back what ships (the derived text in write mode; the file itself in --check mode).
const shipped = JSON.parse(check ? src : derived);
const resolve = (v) => {
  for (let d = 0; typeof v === "string" && /^\{[^}]+\}$/.test(v) && d < 10; d++) {
    let n = shipped;
    for (const k of v.slice(1, -1).split(".")) n = n?.[k];
    if (!n) throw new Error(`unresolved ${v}`);
    v = n.$value;
  }
  return v;
};
// "0.875rem" → [875, 1000]: the exact fraction, no rounding.
const frac = (s) => {
  const m = String(s).match(/^(\d+)(?:\.(\d+))?rem$/);
  if (!m) throw new Error(`font size is not a rem literal: ${s}`);
  const dec = m[2] ?? "";
  return [Number(m[1] + dec), 10 ** dec.length];
};
const sizes = Object.entries(shipped.size)
  .filter(([k]) => k.startsWith("text-"))
  .map(([name, t]) => {
    const [num, den] = frac(resolve(t.$value));
    const k = scale.steps[name];
    if (k === undefined) throw new Error(`size.${name} has no step in type/scale.json`);
    return { name, num, den, k };
  });
const prims = Object.entries(shipped.primitive)
  .filter(([k]) => k.startsWith("font-size-"))
  .map(([name, t]) => ({ name, ...Object.fromEntries([["f", frac(t.$value)]]) }));
const recipes = Object.entries(shipped.text ?? {})
  .filter(([k, t]) => !k.startsWith("$") && t.$type === "typography")
  .map(([name, t]) => {
    const m = String(t.$value.fontSize).match(/^\{size\.(text-[a-z0-9-]+)\}$/);
    return { name, size: m ? m[1] : `LITERAL:${t.$value.fontSize}` };
  });
const shippedPx = [...new Set(sizes.map((s) => (16 * s.num) / s.den))].sort((a, b) => a - b);
const int = (k) => (k < 0 ? `(${k})` : `${k}`);

const lean = `/- GENERATED by type/gen.mjs from tokens/tokens.json (the values as shipped) and type/scale.json.
   Do not edit. Every property is decided by the kernel in Theorems.lean. -/
import BrandType.Scale

namespace BrandType

/-- The scale as declared in type/scale.json. -/
def scale : Scale := { base := ${scale.base.px}, num := ${scale.ratio.num}, den := ${scale.ratio.den}, floor := ${scale.floor.px}, maxSizes := ${scale.maxSizes} }

/-- Every size.text-* as shipped: its rem value as the exact fraction num/den, and the step it is assigned. -/
def textSizes : List Size := [
${sizes.map((s) => `  { name := "${s.name}", num := ${s.num}, den := ${s.den}, step := ${int(s.k)} }`).join(",\n")}
]

/-- Every primitive.font-size-* literal as shipped (rem, exact fraction). -/
def primitives : List Lit := [
${prims.map((p) => `  { name := "${p.name}", num := ${p.f[0]}, den := ${p.f[1]} }`).join(",\n")}
]

/-- Each typography recipe and the size it names (a non-reference would appear as LITERAL:…). -/
def recipes : List (String × String) := [
${recipes.map((r) => `  ("${r.name}", "${r.size}")`).join(",\n")}
]

/-- The distinct px values that ship, ascending (proposed; checked against textSizes). -/
def shipped : List Nat := [${shippedPx.join(", ")}]

end BrandType
`;

// ---- Evidence, in aya's format (bounded-systems/aya tools/gen.mjs): every token is PROVEN (named
// theorems, which BrandType/Evidence.lean #checks) or needs a BLESSED exception; every choice
// needs a blessing, a hanko signature over the sha256 pin of its record. A changed record
// unblesses itself. The choices are the two unprovable inputs: the scale (base, ratio) and the
// role assignment (which step each role takes, the floor, the size budget).
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`
  : JSON.stringify(v);
const pin = (v) => createHash("sha256").update(canon(v)).digest("hex");
const choices = [
  { subject: "type/scale", record: { base: scale.base.px, ratio: [scale.ratio.num, scale.ratio.den] } },
  { subject: "type/roles", record: { steps: scale.steps, floor: scale.floor.px, maxSizes: scale.maxSizes } },
].map(({ subject, record }) => ({ subject, pin: pin(record) }));
const how = (k) => `${scale.base.px}px × (${scale.ratio.num}/${scale.ratio.den})^${k} = ${(scale.base.px * (scale.ratio.num / scale.ratio.den) ** k).toFixed(2)}px → ${stepPx(k)}px`;
const pxOfPrim = (p) => (16 * p.f[0]) / p.f[1];
const stepOfPx = (px) => roles.find((r) => r.px === px)?.k;
const tokensEv = [
  ...sizes.map((s) => ({ name: `size.${s.name}`, value: rem((16 * s.num) / s.den), inputs: "type/scale, type/roles",
    derivation: `step ${s.k}: ${how(s.k)}`,
    theorems: ["roles_are_steps", "roles_above_floor", "shipped_is_roles", "few_sizes", "sizes_separated"], open: [] })),
  ...prims.map((p) => ({ name: `primitive.${p.name}`, value: `${p.f[0] / p.f[1]}rem`, inputs: "type/scale",
    derivation: stepOfPx(pxOfPrim(p)) === undefined ? "not a step in use" : `step ${stepOfPx(pxOfPrim(p))}: ${how(stepOfPx(pxOfPrim(p)))}`,
    theorems: ["literals_on_scale", "literals_used"], open: [] })),
  ...recipes.map((r) => ({ name: `text.${r.name}`, value: `{size.${r.size}}`, inputs: "type/roles",
    derivation: `fontSize names size.${r.size}`, theorems: ["recipes_use_roles"], open: [] })),
];
const evidence = {
  $description: "Generated by type/gen.mjs. Each token is PROVEN (theorems, checked by lake build) or needs a BLESSED exception; every choice needs a blessing. type/tools/evidence-check.mjs (aya's gate) enforces it against type/blessings.json.",
  canon: "sha256 over JSON with keys sorted, no whitespace",
  scope: "bounded-systems/brand",
  choices,
  tokens: tokensEv,
};
const evidenceLean = `/- GENERATED by type/gen.mjs. Do not edit.
   Binds type/evidence.json to the kernel: every theorem it names exists. -/
import BrandType.Theorems

namespace BrandType

${[...new Set(tokensEv.flatMap((e) => e.theorems))].map((t) => `#check @${t}`).join("\n")}

end BrandType
`;
const readOr = (p) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
const evPath = join(here, "evidence.json"), evLeanPath = join(here, "BrandType/Evidence.lean");

let stale = false;
const outputs = [[tokensPath, derived, src], [leanPath, lean, readOr(leanPath)],
  [evPath, JSON.stringify(evidence, null, 2) + "\n", readOr(evPath)], [evLeanPath, evidenceLean, readOr(evLeanPath)]];
for (const [path, text, cur] of outputs) {
  if (check) {
    if (cur !== text) { console.error(`stale: ${path} (run node type/gen.mjs)`); stale = true; }
  } else if (cur !== text) writeFileSync(path, text);
}
if (stale) process.exit(1);
if (!check) console.log(`scale ${scale.base.px}px × ${scale.ratio.num}/${scale.ratio.den}: ${pxs.join(", ")} px`);
