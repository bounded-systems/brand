---
bump: major
---
type scale derived and proven: every font size is now a step of one modular scale (base 16px, ratio 9/8), declared in type/scale.json and proven in Lean (type/BrandType) on the shipped tokens. Seven sizes ship: 14/16/18/23/26/46/52px. text-micro, text-label, text-caption and text-small rise to 14px (the UI floor; was 10–13px), and text-h3 goes from 24px to 23px. BREAKING: the off-scale primitives font-size-10, -11, -12, -13 and -24 are removed from tokens.ts; font-size-23 is added. type/gen.mjs derives the tokens and `--check` fails CI when tokens.json drifts from the scale.
