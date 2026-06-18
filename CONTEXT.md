# Spine — AI Assistant Context

This file orients coding agents working in the Spine repository. For the full project narrative, see [README.md](README.md). For the canonical rules, see [specifications/spine_type_system_v4.md](specifications/spine_type_system_v4.md).

---

## What This Repository Is

Spine is a **design discipline** for organizing types — not a programming language. The premise: **data is inert; context is sovereign.** Types carry domain meaning beyond memory layout; operations are valid only in the right *context* (scalar, product, or aggregate).

The repo contains:

| Area | Location | Purpose |
|---|---|---|
| **Canonical spec** | `specifications/spine_type_system_v4.md` | v4 rules (current) |
| **Earlier specs** | `specifications/spine_type_system_v{1,2,3}.md` | Historical evolution |
| **Domain schema** | `spine_schema.json` | JSON Schema for `.spine.json` domain files |
| **Examples** | `examples/` | Reference domain definitions |
| **Analyses** | `analyses/` | Research essays (expression problem, type-level derivations) |
| **Codegen** | `spine-codegen/generate.mjs` | `.spine.json` → Lean 4 module |
| **Prelude** | `SpinePrelude.lean` | Shared typeclasses for generated code |
| **Historical Lean** | `SpineTypes.lean` … `SpineV3Dsl.lean` | v1–v3 prototypes and DSL experiments |
| **Generated output** | `generated/` | Codegen output (gitignored; regenerate locally) |

**v4 is canonical.** New domains, codegen, and documentation should follow v4. v1–v3 Lean files are historical reference only.

---

## Core Concepts (v4)

### Three type categories

Every Spine-conformant type is exactly one of:

1. **Scalar** — fixed-width bytes. **Root scalars** (`Float64`, `Int64`) own arithmetic. **Decorators** (`Meters`, `Celsius`, `UserID`) refine a root without adding fields.
2. **Product** — named record of heterogeneous fields (`Particle { id, mass, position }`). Field access, not iteration.
3. **Aggregate** — homogeneous collection (`List<Particle>`). Map, fold, filter; never directly a scalar.

### Spine chains and decay

Types refine linearly: `Bytes ← Root ← D₁ ← D₂`. More specific types substitute for less specific ones *within a chain* (implicit decay via `Coe` / `From`). Siblings (`Celsius` / `Fahrenheit`) do not convert to each other.

### Coalescing (`~`)

Bridge from product/aggregate → scalar context:

- **Decorator** → strips to root (automatic within chain)
- **Product** → projects to a declared field (may have a default)
- **Aggregate** → named reduction only (sum, average, count, custom) — **never a default**

### Dimensional arithmetic (opt-in)

Decorators support **no arithmetic by default** (§5.7). Grant only meaningful operations:

| Operation | Rule |
|---|---|
| `D + D` | Same dimension → `D` |
| `D * Root` | Scalar scaling → `D` |
| `D₁ * D₂` | Cross-dimensional → `D₃` (**must be declared**) |
| `D₁ + D₂` | Different dimensions → **error** |

Derived dimensions (`SquareMeters`, `Joules`) should declare `derivedFrom` metadata matching `dimensionalRules` in the schema (§5.8).

### Five principles

| | |
|---|---|
| P1 | Data is inert — bytes have no behavior |
| P2 | Context is sovereign — operations depend on context |
| P3 | Specificity flows one way — decay within chains only |
| P4 | Semantic loss must be visible — no silent stripping |
| P5 | Operations encode dimensional truth |

---

## Primary Workflow

### 1. Define a domain in JSON

Create a `.spine.json` file conforming to `spine_schema.json`. Use `examples/physics_domain_v4.spine.json` as the reference — it demonstrates spine chains, derived dimensions, opt-out identifiers, products with views, and aggregate reductions.

### 2. Generate Lean 4 code

```bash
node spine-codegen/generate.mjs examples/physics_domain_v4.spine.json
node spine-codegen/generate.mjs examples/physics_domain_v4.spine.json --namespace Physics
```

Output: `generated/<Domain>Domain.lean` — **do not edit by hand**; regenerate from the JSON source.

The generator emits root scalars, decorators with `Coe`/`Coalescable`, opt-in dimensional typeclasses (`DimensionalAdd`, `DimensionalScale`, `DimensionalMul`, `DimensionalDiv`), products with views, aggregate reductions, and structural proofs.

### 3. Build with Lake

This project **has** a Lake package (`lakefile.lean`):

```bash
lake build
```

Libraries: `SpinePrelude`, `SpineV3`, `SpineV3Dsl`, `Generated` (submodules of `generated/`).

### 4. Type-check standalone prototypes (optional)

Historical v1 files can still be checked directly:

```bash
lean SpineTypes.lean
```

Use `#eval` / `#check` inline; VS Code with the Lean 4 extension gives real-time feedback.

---

## Repository Map

```
spine/
├── CONTEXT.md               # This file (AI assistant orientation)
├── README.md                # Full project documentation
├── specifications/          # Formal specs v1–v4
├── spine_schema.json
├── examples/                # .spine.json domain definitions
├── analyses/                # Research essays
│   ├── expression-problem.md
│   ├── expression-problem-v2.md
│   ├── type-level-derivation-analysis.md
│   └── java-expression-problem-enhancements.md
├── spine-codegen/generate.mjs
├── generated/               # gitignored
├── SpinePrelude.lean        # Shared infrastructure for codegen
├── SpineTypes.lean          # v1 prototype
├── SpineV2.lean             # v2 (coalescing)
├── SpineV3.lean             # v3 prototype
├── SpineV3Dsl.lean          # v3 DSL macros
├── SpineDslExample.lean     # DSL usage example
└── lakefile.lean
```

---

## Development Conventions

When making changes in this repo:

1. **Follow v4.** Read `specifications/spine_type_system_v4.md` before adding types, rules, or codegen logic.
2. **Domains live in JSON.** New domains → `.spine.json` + codegen, not hand-written Lean boilerplate.
3. **Never edit generated files.** Change the schema, generator, or source JSON; then regenerate.
4. **Regenerate after schema changes.** Run `node spine-codegen/generate.mjs <file>` and `lake build`.
5. **Opt-in arithmetic.** Do not give decorators operations their root supports unless dimensionally meaningful.
6. **Distinguish products from aggregates.** Different contexts, different operations, different coalescing rules.
7. **Name coalescing explicitly.** Product views and aggregate reductions are extension points — not silent defaults for collections.
8. **Keep analyses in `analyses/`.** Research essays belong there, not at repo root.
9. **Update README.md** when adding major directories, examples, or workflow changes. Update this file when conventions or layout change.

### Minimum viable Spine practice (any language)

- Never use a raw numeric type for a domain value.
- Never define arithmetic on a wrapper unless dimensionally meaningful.
- Make decay explicit when wrappers from different chains interact.
- Distinguish records from collections.
- Name projections when a complex value becomes a scalar.

---

## Historical Lean Implementations

These predate v4's language-agnostic discipline. Useful for understanding evolution; not the primary workflow.

| File | Version | Notes |
|---|---|---|
| `SpineTypes.lean` | v1 | `Spine`, `RootScalar`, `Decorator`, `Aggregate`; `Coe` for context decay |
| `SpineV2.lean` | v2 | `Coalescable` typeclass, `~` operator; Person/Population examples |
| `SpineV3.lean` | v3 | Further prototype exploration |
| `SpineV3Dsl.lean` | v3 | `spine` / `view` macro DSL |
| `SpineDslExample.lean` | v3 | DSL usage demo |
| `SpinePrelude.lean` | v4 codegen | `SpineDecorator`, `Coalescable`, `DimensionalAdd`, etc. |

v1 used a Vertebra/Scalar/Decorator/Aggregate model and treated aggregates broadly. v4 splits **Product** and **Aggregate** and adds dimensional arithmetic rules. Do not conflate the old taxonomy with v4 when writing new code.

---

## Analyses (quick index)

| File | Topic |
|---|---|
| `analyses/expression-problem.md` | How Spine solves both axes of the expression problem |
| `analyses/expression-problem-v2.md` | Above + Java type-level dimensional proofs |
| `analyses/type-level-derivation-analysis.md` | Four strategies for encoding `derivedFrom` in target languages |
| `analyses/java-expression-problem-enhancements.md` | Combined approach for bounded generic extensibility in Java |

---

## Key Invariants (do not violate)

- Operators on decorated types are **opt-in**, not inherited from roots.
- Decorators add **logic only, never data** — same byte width as root.
- Products and aggregates cannot enter scalar context without coalescing.
- Cross-dimensional multiplication requires an explicit rule in the schema.
- `derivedFrom` metadata must be consistent with `dimensionalRules` (codegen validates this).
- Generated code imports `SpinePrelude` — extend the prelude for new shared typeclasses, not individual generated files.
