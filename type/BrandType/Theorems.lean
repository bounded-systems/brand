import BrandType.Tokens

/-! The brand's type scale, checked by the kernel on the values in tokens/tokens.json.

    Every theorem is closed by `decide +kernel`. The generator's proposals (the step each role
    claims, the list of distinct sizes) are trusted for nothing. -/
namespace BrandType

/-- Every size.text-* role is exactly its assigned step of the scale (16px × (9/8)^k, nearest px). -/
theorem roles_are_steps : ∀ z ∈ textSizes, IsStep scale z := by
  decide +kernel

/-- No literal font size outside the scale: every primitive.font-size-* is a whole-px step. -/
theorem literals_on_scale :
    ∀ l ∈ primitives, WholePx l.num l.den ∧ OnScale scale (pxOf l.num l.den) := by
  decide +kernel

/-- …and every literal is used by some role: no orphan sizes for a page to reach for. -/
theorem literals_used :
    ∀ l ∈ primitives, ∃ z ∈ textSizes, pxOf z.num z.den = pxOf l.num l.den := by
  decide +kernel

/-- Every functional text size clears the UI floor (12px). -/
theorem roles_above_floor : ∀ z ∈ textSizes, scale.floor ≤ pxOf z.num z.den := by
  decide +kernel

/-- The floor is 12px and the smallest size that ships is 14px. -/
theorem floor_and_min : scale.floor = 12 ∧ shipped.head? = some 14 := by
  decide +kernel

/-- `shipped` is exactly the set of sizes the roles use. -/
theorem shipped_is_roles :
    (∀ z ∈ textSizes, pxOf z.num z.den ∈ shipped) ∧
    (∀ p ∈ shipped, ∃ z ∈ textSizes, pxOf z.num z.den = p) := by
  decide +kernel

/-- Few sizes: at most `maxSizes` (7) distinct sizes ship, and they are 14/16/18/23/26/46/52. -/
theorem few_sizes : shipped.length ≤ scale.maxSizes ∧ shipped = [14, 16, 18, 23, 26, 46, 52] := by
  decide +kernel

/-- Ascending, and each size is ≥ 10% larger than the one below: no two sizes a reader confuses. -/
theorem sizes_separated : Separated shipped := by
  decide +kernel

/-- Every typography recipe takes its size from a size.text-* role, never a literal. -/
theorem recipes_use_roles : ∀ r ∈ recipes, r.2 ∈ textSizes.map (·.name) := by
  decide +kernel

/-! Not vacuous: the sizes the design-tell detectors flagged are off the scale or under the floor. -/

/-- 10px ("Try it", Impeccable undersized-ui-text) is under the floor… -/
example : ¬ scale.floor ≤ 10 := by decide +kernel
/-- …and the old 12px caption is no step at all (the nearest are 11.24 and 12.64). -/
example : ¬ OnScale scale 12 := by decide +kernel
/-- The old h3 (24px) is not a step: 22.78 → 23, 25.63 → 26. -/
example : ¬ OnScale scale 24 := by decide +kernel
/-- 15px is not a step either. -/
example : ¬ OnScale scale 15 := by decide +kernel
/-- 14px is (16·8/9 = 14.22). -/
example : OnScale scale 14 := by decide +kernel

end BrandType
