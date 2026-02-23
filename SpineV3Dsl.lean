import SpineV3

namespace SpineV3DSL

open SpineV3

/-!
# Spine v3 DSL: Syntax Extensions for Lean 4

Macros that hide boilerplate and let you write in "Spine language":
- `~expr` — enter scalar context (coalesce)
- `view Name of Source : Result => logic` — define a coalescing view
- `reduction Name of ElemType : Result => logic` — define an aggregate reduction
-/


-- ==============================================================================
-- 1. THE CONTEXT OPERATOR (~)
-- ==============================================================================

-- `~expr` expands to `scalarCtx expr`
syntax:100 "~" term:100 : term

macro_rules
  | `(~$x) => `(scalarCtx $x)


-- ==============================================================================
-- 2. MACRO: DEFINE A VIEW (Product → Scalar coalescing)
-- ==============================================================================

-- Usage: view PersonAsHeight of Person : Float32 => inner.height
-- Generates wrapper struct and Coalescable instance with explicit result type.

syntax "view " ident " of " ident " : " term " => " term : command

macro_rules
  | `(view $viewName of $sourceType : $resultType => $logic) =>
    -- Note: $logic should reference `self` to access the source object
    `(
      structure $viewName where
        inner : $sourceType

      instance : Coalescable $viewName $resultType where
        coalesce self := $logic self.inner
    )


-- ==============================================================================
-- 3. MACRO: DEFINE A REDUCTION (Aggregate → Scalar coalescing)
-- ==============================================================================

-- Usage: reduction Average of Float32 : Float32 => (fun xs => mockAverage xs)
-- Generates a wrapper over List<ElemType> and Coalescable instance.

syntax "reduction " ident " of " ident " : " term " => " term : command

macro_rules
  | `(reduction $name of $elemType : $resultType => $logic) =>
    -- Note: $logic should reference `self` to access the list data
    `(
      structure $name where
        data : List $elemType

      instance : Coalescable $name $resultType where
        coalesce self := $logic self.data
    )

end SpineV3DSL


-- ==============================================================================
-- 4. LIVE DEMO: WRITING IN SPINE v3
-- ==============================================================================

namespace Demo
  open SpineV3DSL
  open SpineV3

  -- A. Define a Product (plain Lean — products are just structures)
  structure Vector2 where
    x : SpineV3.Float32
    y : SpineV3.Float32
  deriving Repr

  instance : Product Vector2 where

  -- B. Define Views (Product → Scalar projections) via DSL
  -- The lambda receives the inner (source) object
  view XComponent of Vector2 : SpineV3.Float32 => (fun v => v.x)
  view YComponent of Vector2 : SpineV3.Float32 => (fun v => v.y)

  -- C. Define a Reduction (Aggregate → Scalar) via DSL
  -- The lambda receives the list data
  reduction VecAverage of SpineV3.Float32 : SpineV3.Float32 => (fun xs => mockAverage xs)

  -- D. Use the language with hybrid decay
  def simulation (v : Vector2) : SpineV3.Float32 :=
    -- Explicit coalescing via ~
    let vx := ~(XComponent.mk v)
    let vy := ~(YComponent.mk v)
    -- Scalar context: arithmetic on root scalars
    SpineV3.Float32.add vx vy

  -- E. Demonstrate implicit decay with decorators
  def temp_calc (c : Celsius) : SpineV3.Float32 :=
    -- Celsius decays implicitly to Float32 (no ~ needed)
    compute_energy c c

  -- F. Aggregate operations
  def avg_of_list (xs : List SpineV3.Float32) : SpineV3.Float32 :=
    ~(VecAverage.mk xs)

  -- G. Test objects
  def test_vec : Vector2 := {
    x := SpineV3.Float32.fromNat 10,
    y := SpineV3.Float32.fromNat 20
  }

  #eval simulation test_vec

end Demo
