# The Spine Type System Specification (v4)

**Version:** 0.4 (Design Discipline)
**Status:** Specification

---

## 1. What Spine Is

Spine is not a language. It is a **design discipline** — a set of principles for organizing types in any sufficiently expressive typed language (Lean, Haskell, Rust, TypeScript, F#, etc.).

The discipline is built on one premise: **data is inert; context is sovereign.** A sequence of bytes has no intrinsic meaning. Meaning comes from the type that interprets those bytes, and from the context in which that type is used.

Most type systems enforce *structural* correctness (this function expects an `int`, you gave it a `string`). Spine enforces *semantic* correctness (this function expects a *temperature*, you gave it a *distance* — even though both are `float64` underneath).

### 1.1. What Changed from v1–v3

Versions 1–3 explored Spine as a DSL with macros and custom typeclasses. The honest conclusion: the mechanisms we built (coercions, wrapper structs, coalescing typeclasses) already exist in every modern typed language. The value of Spine is not the machinery — it is the **rules for when and how to use that machinery.**

This version drops all implementation artifacts and presents Spine purely as a specification that can be practiced in any language.

---

## 2. Core Principles

### P1. Data Is Inert

All values are ultimately fixed-width byte sequences. A `Float64` is 8 bytes. A `Person` is a contiguous block of field bytes. Bytes have no behavior — only types give them meaning.

### P2. Context Is Sovereign

A value's behavior is determined entirely by the context in which it appears. The same 8 bytes might be a temperature, a distance, or a price — the type (context) decides what operations are valid.

### P3. Specificity Flows One Way

Types form refinement chains (spines) from general to specific. A more specific type can always be used where a less specific type is expected, but never the reverse. This is the vertebral metaphor: each vertebra builds on the one below it.

### P4. Semantic Loss Must Be Visible

When a value loses semantic information (a `Celsius` becomes a raw `Float64`), that loss must be either (a) an automatic consequence of a well-defined decay rule, or (b) explicitly requested by the programmer. Silent semantic loss is a bug.

### P5. Operations Encode Dimensional Truth

Arithmetic on decorated types must respect dimensional semantics. Addition preserves dimension; multiplication may change it. The type system should reflect what operations *mean*, not just what the hardware can compute.

---

## 3. Type Taxonomy

Every type in a Spine-conformant system belongs to exactly one of three categories. These categories determine which operations are valid.

### 3.1. Scalar

A fixed-width interpretation of bytes. The atomic unit.

**Root Scalars** interpret raw bytes: `Float32`, `Int64`, `Char8`. They own arithmetic and comparison operators.

**Decorators** refine a Root Scalar with domain semantics: `Celsius`, `Meters`, `USD`, `UserID`. A Decorator:

- Occupies exactly the same bytes as its Root.
- Adds no data fields — only semantic constraints and domain methods.
- Belongs to exactly one spine chain rooted at one Root Scalar.

### 3.2. Product

A named record of heterogeneous fields. `Person { id: Int64, name: String, height: Float32 }`.

- Fixed, deterministic layout.
- Supports field access, projection, structural update.
- Not iterable. Not a collection.

### 3.3. Aggregate

A homogeneous collection. `List<Float32>`, `List<Person>`, `String` (as `List<Char>`).

- Variable length.
- Supports functor operations: map, fold, filter.
- Not directly operable as a scalar.

### 3.4. Why Three?

A `Person` and a `List<Person>` need different operations. A `Float32` and a `Person` need different operations. Two distinctions, three categories. Collapsing any two together (as v1 and v2 did) loses precision.

---

## 4. Spine Chains and Decay

### 4.1. The Chain

A **spine chain** is a linear refinement sequence:

$$\mathbb{B}[n] \leftarrow \text{Root} \leftarrow D_1 \leftarrow D_2 \leftarrow \dots$$

Reading right to left: each type IS-A its parent. `Celsius` IS-A `Float32` IS-A `Bytes(4)`.

**Example:**

```
Bytes(4) ← Float32 ← Temperature ← Celsius
                                  ← Fahrenheit
```

`Celsius` and `Fahrenheit` are siblings. Both decay to `Float32`. Neither converts to the other implicitly.

### 4.2. Decay Rules

**Implicit decay** (within a chain): When a function expects a Root Scalar and receives a Decorator from that chain, the Decorator automatically strips its semantic tag and passes through as the Root. This is covariant substitution.

```
function compute_energy(mass: Float32, accel: Float32) -> Float32

var c: Celsius = 100.0
compute_energy(c, c)    // VALID — Celsius decays to Float32
```

**Explicit coalescing** (`~`): Required when:

- A Product enters scalar context: `~person` yields its identifying scalar.
- An Aggregate enters scalar context: `~AverageView(heights)` reduces many to one.
- Sibling decorators interact: `(~celsius) + (~fahrenheit)` — both must decay to their common Root before combining.

**The rule:** If the compiler cannot resolve the transition via a single step down one spine chain, the programmer must be explicit.

---

## 5. Operation Semantics (Dimensional Rules)

This is the core addition in v4. Operations on decorated types must respect what those operations *mean* dimensionally.

### 5.1. Additive Operations (`+`, `-`)

Addition and subtraction are **dimension-preserving**. Adding two values of the same dimension produces a value of that dimension.

$$D + D \rightarrow D$$
$$D - D \rightarrow D$$

```
celsius_a + celsius_b    → Celsius      // VALID
meters_a - meters_b      → Meters       // VALID
celsius_a + meters_b     → TYPE ERROR   // dimensions don't match
```

**Rationale:** 20°C + 5°C = 25°C. The result is still a temperature. This is a dimensional truth.

### 5.2. Scalar Scaling (`*`, `/` with Root)

Multiplying a decorated value by a dimensionless scalar (its Root) **preserves the dimension**.

$$D \times \text{Root} \rightarrow D$$
$$D \div \text{Root} \rightarrow D$$

```
meters_a * 2.0           → Meters       // scaling preserves dimension
celsius_a / 3.0          → Celsius      // VALID
```

**Rationale:** Doubling a distance gives a distance. Halving a temperature gives a temperature.

### 5.3. Cross-Dimensional Multiplication

Multiplying two decorated values produces a **different dimension**. The result type must be explicitly declared.

$$D_1 \times D_2 \rightarrow D_3 \quad \text{(where } D_3 \text{ is explicitly defined)}$$

```
meters_a * meters_b      → SquareMeters // must be declared
force * distance          → Energy      // must be declared
```

If no result type is declared for a particular combination, the operation is a **TYPE ERROR**. This prevents meaningless computations like `UserID * Celsius`.

### 5.4. Same-Dimension Multiplication

Multiplying two values of the **same** dimension collapses to the Root. This is analogous to a dot product or inner product — the dimensions cancel.

$$D \times D \rightarrow \text{Root}$$

```
meters_a * meters_b      → SquareMeters // if SquareMeters is declared
meters_a * meters_b      → Float64      // if SquareMeters is NOT declared (fallback)
```

The designer chooses: either declare the compound dimension, or accept decay to Root.

### 5.5. Comparison Operations

Comparisons are valid only between values of the **same dimension**. The result is always `Bool`.

$$D \leq D \rightarrow \text{Bool}$$

```
celsius_a < celsius_b     → Bool        // VALID
celsius_a < meters_b      → TYPE ERROR  // comparing temperature to distance
```

### 5.6. Summary Table

| Operation | Types | Result | Must Declare? |
|---|---|---|---|
| `a + b` | `D × D` | `D` | No |
| `a - b` | `D × D` | `D` | No |
| `a * s` | `D × Root` | `D` | No |
| `a / s` | `D ÷ Root` | `D` | No |
| `a * b` | `D₁ × D₂` | `D₃` | Yes |
| `a * b` | `D × D` | `Root` (or `D²`) | Optional |
| `a < b` | `D × D` | `Bool` | No |
| `a + b` | `D₁ × D₂` | — | ERROR |

### 5.7. Inapplicable Operations

Some decorators should not support certain operations at all:

- `UserID + UserID` — meaningless. User IDs are identifiers, not quantities.
- `Bool * Bool` — meaningless in most domains.

A decorator **opts in** to dimensional operations. By default, a decorator supports no arithmetic — only its Root does. This is the reverse of most languages, where all numbers support all operations. In Spine, semantics must be explicitly granted.

### 5.8. Base and Derived Dimensions

Decorators that participate in dimensional arithmetic fall into two categories:

**Base dimensions** are not derived from other dimensions. They represent fundamental measurable quantities in the domain: `Meters`, `Seconds`, `Kilograms`. A base dimension decorator has no dimensional origin — it is defined directly as a semantic refinement of its Root Scalar.

**Derived dimensions** exist because of cross-dimensional operations on other decorators. `SquareMeters` exists because `Meters × Meters` needs a result type. `MetersPerSecond` exists because `Meters ÷ Seconds` needs a result type. `Newtons` exists because `Kilograms × MetersPerSecond` needs a result type.

A derived decorator SHOULD self-document its dimensional origin: which two operands and which operation produce it. This is **identity metadata** — it answers "what is this type, semantically?" rather than "what operations are valid?" (which is the role of §5.3's dimensional rules).

$$\text{SquareMeters} \equiv \text{Meters} \times \text{Meters}$$
$$\text{MetersPerSecond} \equiv \text{Meters} \div \text{Seconds}$$
$$\text{Newtons} \equiv \text{Kilograms} \times \text{MetersPerSecond}$$
$$\text{Joules} \equiv \text{Newtons} \times \text{Meters}$$

**The distinction matters for tooling.** A code generator, documentation tool, or schema validator can inspect a decorator and immediately know:
- Whether it is a base or derived dimension (presence or absence of derivation metadata)
- What its dimensional origin is (without scanning the separate dimensional rules)
- Whether the dimensional rules are consistent with the declared origin

**Relationship to dimensional rules.** The derivation metadata documents the type's identity. The dimensional rules (§5.3) declare what operations are valid at runtime. These are complementary: derivation says "SquareMeters IS Meters times Meters"; dimensional rules say "the operation Meters × Meters is permitted and yields SquareMeters." A schema validator SHOULD check that every derivation declaration has a corresponding entry in the dimensional rules.

---

## 6. Context Rules

### 6.1. Scalar Context

**Triggered by:** Arithmetic, comparison, bitwise operations.

**Valid:** Root Scalars and Decorators (decorators decay or use dimensional rules from §5).

**Invalid:** Products and Aggregates — must coalesce first.

### 6.2. Product Context

**Triggered by:** Field access, projection, structural update, pattern matching.

**Valid:** Products.

**Invalid:** Scalars (no fields), Aggregates (map to access element fields).

### 6.3. Aggregate Context

**Triggered by:** Map, fold, filter, iteration, indexing.

**Valid:** Aggregates.

**Invalid:** Scalars (not iterable), Products (not collections).

### 6.4. Coalescing (`~`)

The bridge between contexts.

| Source | `~` Produces | Mechanism |
|---|---|---|
| Root Scalar | Itself (identity) | — |
| Decorator | Its Root | Strip semantic tag |
| Product | A scalar field | Projection (must be declared) |
| Aggregate | A single scalar | Reduction (must always be explicit) |

Products may declare a **default** projection (e.g., `Person` coalesces to `id`). Aggregates never have a default — the reduction strategy (`Average`, `Sum`, `Length`, etc.) must always be specified.

---

## 7. Practicing Spine

### 7.1. In Lean 4

Use `structure` for all types. Use `Coe` instances for implicit spine decay. Define a `Coalescable` typeclass for explicit coalescing. Use `instance` declarations to opt decorators into dimensional arithmetic.

### 7.2. In Haskell

Use `newtype` for decorators. Use `Coercible` for implicit decay. Define dimensional typeclasses for arithmetic. Use `GeneralizedNewtypeDeriving` sparingly — only for operations the decorator semantically supports.

### 7.3. In Rust

Use single-field tuple structs for decorators. Implement `From`/`Into` for spine decay. Use traits for dimensional arithmetic. Do not implement `Add` for types where addition is meaningless.

### 7.4. In TypeScript

Use branded types (`type Celsius = number & { __brand: 'Celsius' }`) for decorators. Use utility functions for decay and coalescing. Dimensional arithmetic requires runtime wrapper objects or a build-time type checker plugin.

### 7.5. In Java

Use `record` types (Java 16+) for decorators: `record Celsius(double value) {}`. Records enforce the no-added-state rule naturally — they are transparent, final data carriers. For implicit decay, define a `toRoot()` method or implement a `Decay<Float64>` interface. For dimensional arithmetic, define narrow interfaces (`Addable<T>`, `Scalable<T>`) and implement only the operations that are semantically valid — Java's nominal typing makes opt-in arithmetic natural, since a class only has the methods you give it. For coalescing, define a `Coalescable<R>` interface with a `coalesce()` method on Products. Use sealed interfaces to constrain spine chains (`sealed interface Temperature permits Celsius, Fahrenheit`).

### 7.6. In Any Language

The minimum viable Spine practice:

1. **Never use a raw numeric type for a domain value.** Wrap it. `Celsius`, not `float`.
2. **Never define arithmetic on a wrapper unless the operation is dimensionally meaningful.**
3. **When two wrappers interact, make the decay explicit.** Don't let the compiler silently strip meaning.
4. **Distinguish your records from your collections.** They are not the same thing.
5. **When a complex value must become a scalar, name the projection.** "Person as ID" and "Person as height" are different operations. Don't default silently.

---

## 8. Relationship to Prior Art

| System | Relationship to Spine |
|---|---|
| F# Units of Measure | Covers §5 (dimensional rules) with compiler enforcement. Does not address Products, Aggregates, or coalescing. |
| Haskell newtypes | Covers spine chains (wrap/unwrap). No dimensional arithmetic enforcement. |
| Rust newtype pattern | Same as Haskell newtypes. `Deref` provides implicit decay. |
| Scala opaque types | Covers decorators. No cross-context rules. |
| Perl scalar/list context | Covers §6 (context separation). No type safety. |
| DDD Value Objects | Covers the philosophy (wrap domain values). No formal operation rules. |

Spine's contribution is **combining** all of these into one coherent discipline with named rules for decay, context, and dimensional operations.

---

## 9. Summary

| Principle | Rule |
|---|---|
| Everything is bytes | All values resolve to fixed-width byte sequences |
| Types give meaning | A Decorator interprets bytes with domain semantics |
| Spine chains | Types refine linearly: `Root ← D₁ ← D₂` |
| Implicit decay | Within a chain, specific decays to general automatically |
| Explicit coalescing | Across categories, the programmer names the transition |
| Additive closure | `D + D → D` (dimension preserved) |
| Scalar scaling | `D × Root → D` (dimension preserved) |
| Cross-dimensional products | `D₁ × D₂ → D₃` (must be declared) |
| Base vs. derived dimensions | A derived decorator self-documents its dimensional origin (§5.8) |
| Opt-in arithmetic | Decorators support no operations by default |
| Three contexts | Scalar, Product, Aggregate — each with distinct valid operations |
| No silent semantic loss | Every loss of type information is either automatic-and-defined or explicit |
