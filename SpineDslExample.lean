import Spine_v2

namespace SpineDSL

open SpineV2

/-!
# Spine DSL: Syntax Extensions for Lean 4

This file demonstrates how to turn Lean 4 into a Domain Specific Language
for the Spine system using Macros. This hides the boilerplate of
structures and instances.
-/

-- ==============================================================================
-- 1. SYNTAX SUGAR: THE CONTEXT OPERATOR (~)
-- ==============================================================================

-- We define `~` as a prefix operator that expands to `scalar_context`.
-- Priority is set high to bind tightly.
syntax:100 "~" term:100 : term

macro_rules
  | `(~$x) => `(scalar_context $x)


-- ==============================================================================
-- 2. MACRO: DEFINING SPINES
-- ==============================================================================

-- Syntax: spine Name { field : Type ... }
syntax "spine " ident " { " many(group(ident " : " term)) " }" : command

macro_rules
  | `(spine $name { $[$field : $type]* }) =>
    `(structure $name where
        $[$field : $type]*
      deriving Repr)


-- ==============================================================================
-- 3. MACRO: DEFINING VIEWS (DECORATORS)
-- ==============================================================================

-- Syntax: view Name of Source => logic
-- This automatically generates the wrapper struct AND the Coalescable instance.
syntax "view " ident " of " ident " => " term : command

macro_rules
  | `(view $viewName of $sourceType => $logic) =>
    `(
      -- 1. Create the Wrapper Struct (The Type)
      structure $viewName where
        inner : $sourceType
      deriving Repr

      -- 2. Create the Coalescing Logic (The Mechanism)
      instance : Coalescable $viewName PrimitiveFloat where
        coalesce wrapper :=
          let inner := wrapper.inner
          $logic
    )

end SpineDSL


-- ==============================================================================
-- 4. LIVE DEMO: WRITING IN "SPINE LANG"
-- ==============================================================================

namespace Demo
  open SpineDSL

  -- A. Define the Data Layout (The Spine)
  spine Vector2 {
    x : PrimitiveFloat
    y : PrimitiveFloat
  }

  -- B. Define the Semantics (The Views)
  -- Notice how clean this is compared to the raw Lean code.

  view XOnly of Vector2 => inner.x

  view YOnly of Vector2 => inner.y

  -- C. Use the Language
  -- We can now use the `~` syntax natively.
  def simulation (v : Vector2) : PrimitiveFloat :=
    let val_x := ~(XOnly.mk v)  -- "Enter scalar context via XOnly"
    let val_y := ~(YOnly.mk v)  -- "Enter scalar context via YOnly"
    val_x -- return x

  -- Helper to show it works
  def test_obj : Vector2 := {
    x := PrimitiveFloat.mk (Spine.mk (ByteArray.mk #[0,0,0,0]) (by simp)),
    y := PrimitiveFloat.mk (Spine.mk (ByteArray.mk #[0,0,0,0]) (by simp))
  }

  #eval simulation test_obj

end Demo
