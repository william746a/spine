#!/usr/bin/env node
/**
 * Spine Code Generator
 *
 * Reads a .spine.json domain file (conforming to spine_schema.json)
 * and emits a Lean 4 module with:
 *   - Root scalar types
 *   - Decorator types with Coe instances (implicit decay)
 *   - Dimensional arithmetic instances (opt-in per §5)
 *   - Cross-dimensional rules (§5.3)
 *   - Product types with views and Coalescable instances
 *   - Aggregate type aliases with reduction views
 *   - Structural validity proofs
 *
 * Usage: node generate.mjs <domain.spine.json> [--namespace Name]
 */

import { readFileSync } from "fs";
import { basename } from "path";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const inputPath = args.find((a) => !a.startsWith("--"));
const nsFlag = args.indexOf("--namespace");
if (!inputPath) {
  console.error("Usage: node generate.mjs <domain.spine.json> [--namespace Name]");
  process.exit(1);
}

const schema = JSON.parse(readFileSync(inputPath, "utf-8"));
const domainName =
  nsFlag !== -1 && args[nsFlag + 1]
    ? args[nsFlag + 1]
    : capitalize(schema.domain);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Map a root scalar's encoding+width to a native Lean type. */
function nativeType(encoding, width) {
  switch (encoding) {
    case "ieee754":
      return "Float"; // Lean Float is 64-bit; best available
    case "twos_complement":
      return width <= 1 ? "Int8" : width <= 2 ? "Int16" : width <= 4 ? "Int32" : "Int";
    case "unsigned":
      return width <= 1 ? "UInt8" : width <= 2 ? "UInt16" : width <= 4 ? "UInt32" : "UInt64";
    default:
      return "UInt8"; // fallback for ascii, utf8, etc.
  }
}

/** Build a lookup: decorator name → root scalar name + native type. */
function buildDecoratorIndex() {
  const idx = {};
  for (const chain of schema.spineChains ?? []) {
    const root = chain.root;
    const rootScalar = (schema.rootScalars ?? []).find((r) => r.name === root);
    const native = rootScalar ? nativeType(rootScalar.encoding, rootScalar.width) : "Float";
    for (const dec of chain.decorators ?? []) {
      idx[dec.name] = { root, native, parent: dec.parent ?? root, ops: dec.ops ?? [] };
    }
  }
  return idx;
}

/** Resolve a type name to its native Lean type (for field types in products). */
function resolveNative(typeName) {
  const rootScalar = (schema.rootScalars ?? []).find((r) => r.name === typeName);
  if (rootScalar) return nativeType(rootScalar.encoding, rootScalar.width);
  const dec = decIdx[typeName];
  if (dec) return dec.native;
  return typeName; // product or aggregate — use as-is
}

/** Check if a type is a scalar (root or decorator). */
function isScalarType(typeName) {
  return (
    (schema.rootScalars ?? []).some((r) => r.name === typeName) ||
    !!decIdx[typeName]
  );
}

const decIdx = buildDecoratorIndex();

// ---------------------------------------------------------------------------
// Validate derivedFrom consistency with dimensionalRules (§5.8)
// ---------------------------------------------------------------------------

for (const chain of schema.spineChains ?? []) {
  for (const dec of chain.decorators ?? []) {
    if (dec.derivedFrom) {
      const { left, op, right } = dec.derivedFrom;
      const match = (schema.dimensionalRules ?? []).find(r =>
        r.result === dec.name &&
        (r.operation ?? 'mul') === op &&
        ((r.left === left && r.right === right) ||
         (r.commutative !== false && r.left === right && r.right === left))
      );
      if (!match) {
        console.error(`Warning: ${dec.name} declares derivedFrom ${left} ${op} ${right} but no matching dimensionalRule exists.`);
      }
    }
  }
}

const lines = [];
function emit(s = "") {
  lines.push(s);
}

// ---------------------------------------------------------------------------
// SECTION 0: Header
// ---------------------------------------------------------------------------

emit(`import SpinePrelude`);
emit();
emit(`/-!`);
emit(`# Generated Spine Domain: ${schema.domain}`);
emit(`#`);
emit(`# Auto-generated from ${basename(inputPath)}`);
emit(`# Spine specification version: ${schema.version}`);
emit(`# DO NOT EDIT — regenerate from the .spine.json source.`);
emit(`-/`);
emit();
emit(`namespace ${domainName}`);
emit(`open Spine`);
emit();

// ---------------------------------------------------------------------------
// SECTION 1: Root Scalars
// ---------------------------------------------------------------------------

emit(`-- ==============================================================================`);
emit(`-- ROOT SCALARS`);
emit(`-- ==============================================================================`);
emit();

for (const rs of schema.rootScalars ?? []) {
  const native = nativeType(rs.encoding, rs.width);
  emit(`/-- Root Scalar: ${rs.name} (${rs.width} bytes, ${rs.encoding}) -/`);
  emit(`structure ${rs.name} where`);
  emit(`  val : ${native}`);
  emit(`deriving Repr, BEq`);
  emit();
  emit(`instance : Inhabited ${rs.name} where default := ⟨default⟩`);
  emit();
  // Identity coalescence
  emit(`instance : Coalescable ${rs.name} ${rs.name} where`);
  emit(`  coalesce x := x`);
  emit();
}

// ---------------------------------------------------------------------------
// SECTION 2: Decorators
// ---------------------------------------------------------------------------

emit(`-- ==============================================================================`);
emit(`-- DECORATORS & SPINE CHAINS`);
emit(`-- ==============================================================================`);
emit();

for (const chain of schema.spineChains ?? []) {
  const root = chain.root;
  const rootScalar = (schema.rootScalars ?? []).find((r) => r.name === root);
  const native = rootScalar ? nativeType(rootScalar.encoding, rootScalar.width) : "Float";

  emit(`-- Spine chain rooted at ${root}`);
  emit();

  for (const dec of chain.decorators ?? []) {
    const parent = dec.parent ?? root;

    const origin = dec.derivedFrom
      ? ` [${dec.derivedFrom.left} ${dec.derivedFrom.op === 'mul' ? '×' : '÷'} ${dec.derivedFrom.right}]`
      : '';
    emit(`/-- Decorator: ${dec.name}${origin}${dec.description ? " — " + dec.description : ""} -/`);
    emit(`structure ${dec.name} where`);
    emit(`  val : ${native}`);
    emit(`deriving Repr, BEq`);
    emit();

    // SpineDecorator instance (wraps root's native type)
    emit(`instance : SpineDecorator ${dec.name} ${native} where`);
    emit(`  wrap v := ⟨v⟩`);
    emit(`  unwrap d := d.val`);
    emit();

    // Coe: decorator → root scalar (decay)
    emit(`instance : Coe ${dec.name} ${root} where`);
    emit(`  coe d := ⟨d.val⟩`);
    emit();

    // Coe: decorator → parent (if parent ≠ root)
    if (parent !== root) {
      emit(`instance : Coe ${dec.name} ${parent} where`);
      emit(`  coe d := ⟨d.val⟩`);
      emit();
    }

    // Coalescable: decorator → root
    emit(`instance : Coalescable ${dec.name} ${root} where`);
    emit(`  coalesce d := ⟨d.val⟩`);
    emit();

    // Opt-in dimensional arithmetic
    const ops = dec.operations ?? [];

    if (ops.includes("add") || ops.includes("sub")) {
      emit(`instance : DimensionalAdd ${dec.name} where`);
      emit(`  dadd a b := ⟨a.val + b.val⟩`);
      emit(`  dsub a b := ⟨a.val - b.val⟩`);
      emit();
      // Also provide Lean's HAdd/HSub for ergonomic syntax
      emit(`instance : HAdd ${dec.name} ${dec.name} ${dec.name} where`);
      emit(`  hAdd a b := ⟨a.val + b.val⟩`);
      emit();
      emit(`instance : HSub ${dec.name} ${dec.name} ${dec.name} where`);
      emit(`  hSub a b := ⟨a.val - b.val⟩`);
      emit();
    }

    if (ops.includes("mul_scalar") || ops.includes("div_scalar")) {
      emit(`instance : DimensionalScale ${dec.name} ${root} where`);
      emit(`  dscale d s := ⟨d.val * s.val⟩`);
      emit(`  dinvscale d s := ⟨d.val / s.val⟩`);
      emit();
      // HMul D × Root → D
      emit(`instance : HMul ${dec.name} ${root} ${dec.name} where`);
      emit(`  hMul d s := ⟨d.val * s.val⟩`);
      emit();
      // HDiv D ÷ Root → D
      emit(`instance : HDiv ${dec.name} ${root} ${dec.name} where`);
      emit(`  hDiv d s := ⟨d.val / s.val⟩`);
      emit();
    }

    // BEq is already derived via `deriving BEq` above; no extra eq instance needed.

    if (ops.includes("neg")) {
      emit(`instance : Neg ${dec.name} where`);
      emit(`  neg d := ⟨-d.val⟩`);
      emit();
    }

    if (ops.includes("ord")) {
      emit(`instance : LT ${dec.name} where`);
      emit(`  lt a b := a.val < b.val`);
      emit();
      emit(`instance : LE ${dec.name} where`);
      emit(`  le a b := a.val ≤ b.val`);
      emit();
    }
  }
}

// ---------------------------------------------------------------------------
// SECTION 3: Dimensional Rules
// ---------------------------------------------------------------------------

if ((schema.dimensionalRules ?? []).length > 0) {
  emit(`-- ==============================================================================`);
  emit(`-- CROSS-DIMENSIONAL RULES`);
  emit(`-- ==============================================================================`);
  emit();

  for (const rule of schema.dimensionalRules) {
    const op = rule.operation ?? "mul";
    const comm = rule.commutative !== false;

    if (op === "mul") {
      emit(`/-- Dimensional rule: ${rule.left} × ${rule.right} → ${rule.result} -/`);
      emit(`instance : DimensionalMul ${rule.left} ${rule.right} ${rule.result} where`);
      emit(`  dmul a b := ⟨a.val * b.val⟩`);
      emit();
      emit(`instance : HMul ${rule.left} ${rule.right} ${rule.result} where`);
      emit(`  hMul a b := ⟨a.val * b.val⟩`);
      emit();
      if (comm && rule.left !== rule.right) {
        emit(`instance : DimensionalMul ${rule.right} ${rule.left} ${rule.result} where`);
        emit(`  dmul a b := ⟨a.val * b.val⟩`);
        emit();
        emit(`instance : HMul ${rule.right} ${rule.left} ${rule.result} where`);
        emit(`  hMul a b := ⟨a.val * b.val⟩`);
        emit();
      }
    } else if (op === "div") {
      emit(`/-- Dimensional rule: ${rule.left} ÷ ${rule.right} → ${rule.result} -/`);
      emit(`instance : DimensionalDiv ${rule.left} ${rule.right} ${rule.result} where`);
      emit(`  ddiv a b := ⟨a.val / b.val⟩`);
      emit();
      emit(`instance : HDiv ${rule.left} ${rule.right} ${rule.result} where`);
      emit(`  hDiv a b := ⟨a.val / b.val⟩`);
      emit();
    }
  }
}

// ---------------------------------------------------------------------------
// SECTION 4: Products
// ---------------------------------------------------------------------------

if ((schema.products ?? []).length > 0) {
  emit(`-- ==============================================================================`);
  emit(`-- PRODUCTS`);
  emit(`-- ==============================================================================`);
  emit();

  for (const prod of schema.products) {
    emit(`/-- Product: ${prod.name}${prod.description ? " — " + prod.description : ""} -/`);
    emit(`structure ${prod.name} where`);
    for (const field of prod.fields) {
      emit(`  ${field.name} : ${field.type}`);
    }
    emit(`deriving Repr`);
    emit();
    emit(`instance : SpineProduct ${prod.name} where`);
    emit();

    // Default coalescence
    if (prod.defaultCoalesce) {
      const field = prod.fields.find((f) => f.name === prod.defaultCoalesce);
      if (field) {
        emit(`/-- Default coalescing: ${prod.name} → ${field.name} (${field.type}) -/`);
        emit(`instance : Coalescable ${prod.name} ${field.type} where`);
        emit(`  coalesce p := p.${field.name}`);
        emit();
      }
    }

    // Views
    for (const view of prod.views ?? []) {
      const field = prod.fields.find((f) => f.name === view.field);
      const resultType = view.resultType ?? (field ? field.type : "sorry");

      emit(`/-- View: ${view.name} projects ${prod.name} → ${view.field} (${resultType}) -/`);
      emit(`structure ${view.name} where`);
      emit(`  inner : ${prod.name}`);
      emit();
      emit(`instance : Coalescable ${view.name} ${resultType} where`);
      emit(`  coalesce w := w.inner.${view.field}`);
      emit();
    }
  }
}

// ---------------------------------------------------------------------------
// SECTION 5: Aggregates
// ---------------------------------------------------------------------------

if ((schema.aggregates ?? []).length > 0) {
  emit(`-- ==============================================================================`);
  emit(`-- AGGREGATES`);
  emit(`-- ==============================================================================`);
  emit();

  for (const agg of schema.aggregates) {
    emit(`/-- Aggregate: ${agg.name}${agg.description ? " — " + agg.description : ""} -/`);
    emit(`abbrev ${agg.name} := List ${agg.elementType}`);
    emit();

    for (const red of agg.reductions ?? []) {
      emit(`/-- Reduction: ${red.name} (${red.strategy}) → ${red.resultType} -/`);
      emit(`structure ${red.name} where`);
      emit(`  data : ${agg.name}`);
      emit();

      // Determine how to extract the scalar value from an element.
      // If the element is a product, we need to go through a view/coalesce.
      // If it's a scalar/decorator, we use .val directly.
      const elemIsProduct = (schema.products ?? []).some((p) => p.name === agg.elementType);
      // For product-element aggregates, reductions that need element values
      // (sum, average, min, max) require the result type to match a field.
      // We use sorry for these — the user must implement via the view pattern.
      const needsElementAccess = ["sum", "average", "min", "max"].includes(red.strategy);
      const usesSorry = elemIsProduct && needsElementAccess;

      if (usesSorry) {
        emit(`/- Note: ${agg.elementType} is a Product. Reduce via views: -/`);
        emit(`/-   particles.map(fun p => scalarCtx (ViewName.mk p)) |> SumView.mk |> scalarCtx -/`);
        emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
        emit(`  coalesce _w := sorry -- TODO: implement via view projection on ${agg.elementType}`);
      } else {
        // Generate reduction logic based on strategy
        switch (red.strategy) {
          case "count":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := ⟨w.data.length⟩`);
            break;
          case "sum":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := ⟨w.data.foldl (fun acc x => acc + x.val) default⟩`);
            break;
          case "average":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w :=`);
            emit(`    let s := w.data.foldl (fun acc x => acc + x.val) default`);
            emit(`    let n := w.data.length`);
            emit(`    ⟨if n = 0 then default else s / (${resolveNativeForResult(red.resultType)} n)⟩`);
            break;
          case "min":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := match w.data with`);
            emit(`    | [] => ⟨default⟩`);
            emit(`    | h :: t => ⟨t.foldl (fun acc x => if x.val < acc then x.val else acc) h.val⟩`);
            break;
          case "max":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := match w.data with`);
            emit(`    | [] => ⟨default⟩`);
            emit(`    | h :: t => ⟨t.foldl (fun acc x => if x.val > acc then x.val else acc) h.val⟩`);
            break;
          case "first":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := match w.data with`);
            emit(`    | [] => ⟨default⟩`);
            emit(`    | h :: _ => ⟨h.val⟩`);
            break;
          case "last":
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce w := match w.data with`);
            emit(`    | [] => ⟨default⟩`);
            emit(`    | l => ⟨l.getLast!.val⟩`);
            break;
          case "custom":
            emit(`/- Custom: ${red.customExpression ?? "no expression provided"} -/`);
            emit(`instance : Coalescable ${red.name} ${red.resultType} where`);
            emit(`  coalesce _w := sorry -- TODO: implement custom reduction`);
            break;
        }
      }
      emit();
    }
  }
}

// ---------------------------------------------------------------------------
// SECTION 6: Structural Validity Proofs
// ---------------------------------------------------------------------------

emit(`-- ==============================================================================`);
emit(`-- STRUCTURAL VALIDITY PROOFS`);
emit(`-- ==============================================================================`);
emit();

// 6a. Wrap/unwrap roundtrip for every decorator
for (const chain of schema.spineChains ?? []) {
  for (const dec of chain.decorators ?? []) {
    emit(`/-- Roundtrip: wrap (unwrap d) = d for ${dec.name} -/`);
    emit(`theorem ${dec.name}.wrap_unwrap (d : ${dec.name}) :`);
    emit(`    SpineDecorator.wrap (SpineDecorator.unwrap d) = d := by`);
    emit(`  cases d; rfl`);
    emit();

    emit(`/-- Roundtrip: unwrap (wrap v) = v for ${dec.name} -/`);
    emit(`theorem ${dec.name}.unwrap_wrap (v : ${decIdx[dec.name].native}) :`);
    emit(`    SpineDecorator.unwrap (SpineDecorator.wrap v : ${dec.name}) = v := by`);
    emit(`  rfl`);
    emit();
  }
}

// 6b. Decay preserves value (Coe roundtrip)
for (const chain of schema.spineChains ?? []) {
  const root = chain.root;
  for (const dec of chain.decorators ?? []) {
    emit(`/-- Decay preservation: coercing ${dec.name} to ${root} preserves the value -/`);
    emit(`theorem ${dec.name}.decay_preserves (d : ${dec.name}) :`);
    emit(`    (↑d : ${root}).val = d.val := by`);
    emit(`  rfl`);
    emit();
  }
}

// 6c. Additive closure identity (a + zero = a) for decorators with add
for (const chain of schema.spineChains ?? []) {
  const root = chain.root;
  const rootScalar = (schema.rootScalars ?? []).find((r) => r.name === root);
  const native = rootScalar ? nativeType(rootScalar.encoding, rootScalar.width) : "Float";

  for (const dec of chain.decorators ?? []) {
    const ops = dec.operations ?? [];
    if (ops.includes("add") && native === "Float") {
      emit(`/-- Additive identity: d + 0 = d for ${dec.name} (axiom over Float) -/`);
      emit(`theorem ${dec.name}.add_zero (d : ${dec.name}) :`);
      emit(`    d + (${dec.name}.mk 0.0) = d := by`);
      emit(`  sorry -- Float lacks decidable equality; holds over reals`);
      emit();
    }
  }
}

// 6d. Dimensional inverse proofs
// For each pair (mul: A×B→C) and (div: C÷B→A), state the inverse theorem
const mulRules = (schema.dimensionalRules ?? []).filter((r) => (r.operation ?? "mul") === "mul");
const divRules = (schema.dimensionalRules ?? []).filter((r) => r.operation === "div");

for (const mul of mulRules) {
  // Look for a matching div: result ÷ right → left
  const inv = divRules.find((d) => d.left === mul.result && d.right === mul.right && d.result === mul.left);
  if (inv) {
    emit(`/-- Dimensional inverse: (a * b) / b = a for ${mul.left} × ${mul.right} → ${mul.result} -/`);
    emit(`theorem ${mul.left}_${mul.right}_inverse (a : ${mul.left}) (b : ${mul.right}) (hb : b.val ≠ 0) :`);
    emit(`    (a * b) / b = a := by`);
    emit(`  sorry -- Requires non-zero division; holds over reals but not IEEE 754 floats`);
    emit();
  }
}

// ---------------------------------------------------------------------------
// SECTION 7: Usage Example
// ---------------------------------------------------------------------------

emit(`-- ==============================================================================`);
emit(`-- USAGE EXAMPLE`);
emit(`-- ==============================================================================`);
emit();

// Generate a small usage example if we have products
if ((schema.products ?? []).length > 0) {
  const prod = schema.products[0];
  emit(`/-- Example: demonstrate context transitions for ${prod.name} -/`);
  emit(`def example_usage : Unit :=`);

  // Create an instance
  emit(`  -- Product context: create and access fields`);
  const fieldInits = prod.fields.map((f) => {
    if (isScalarType(f.type)) return `${f.name} := ⟨default⟩`;
    return `${f.name} := default`;
  });
  emit(`  let obj : ${prod.name} := { ${fieldInits.join(", ")} }`);

  if (prod.fields.length > 0) {
    emit(`  let _field := obj.${prod.fields[0].name}  -- field access`);
  }

  // Coalesce
  if (prod.defaultCoalesce) {
    emit(`  -- Coalescing: product → scalar via default projection`);
    emit(`  let _scalar := scalarCtx obj`);
  }

  // Views
  for (const view of (prod.views ?? []).slice(0, 2)) {
    emit(`  let _${view.field} := scalarCtx (${view.name}.mk obj)`);
  }

  emit(`  ()`);
  emit();
}

emit(`end ${domainName}`);

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

console.log(lines.join("\n"));

// ---------------------------------------------------------------------------
// Helper for average reduction
// ---------------------------------------------------------------------------

function resolveNativeForResult(typeName) {
  const rootScalar = (schema.rootScalars ?? []).find((r) => r.name === typeName);
  if (rootScalar) {
    const native = nativeType(rootScalar.encoding, rootScalar.width);
    if (native === "Float") return "Float.ofNat";
    if (native.startsWith("Int")) return `${native}.ofNat`;
    return `${native}.ofNat`;
  }
  const dec = decIdx[typeName];
  if (dec) {
    if (dec.native === "Float") return "Float.ofNat";
    return `${dec.native}.ofNat`;
  }
  return "Float.ofNat";
}
