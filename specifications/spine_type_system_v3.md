# The Spine Type System Specification (v3)

**Version:** 0.3 (Synthesis)
**Concept:** Three-Category Context System with Hybrid Decay

---

## 1. Introduction & Motivation

Version 1 distinguished **Scalars** (atomic, fixed-width values) from **Aggregates** (collections and product types), but lumped records like `Person` and collections like `List<Float>` into the same category. This was semantically imprecise: a `Person` is not a collection; you do not iterate over its fields the way you iterate over list elements.

Version 2 went the opposite direction, declaring that *everything* is an aggregate and that "scalar" is merely the output of a coalescing operation. This was elegant but erased a real distinction: a `Float32` genuinely *is* atomic in a way that a `List<Float32>` is not, and pretending otherwise obscures the programmer's intent.

Version 3 synthesizes both approaches:

- **From v1:** Restore the fundamental distinction between atomic values and structured data. Operators belong to scalars. Aggregates use functors.
- **From v2:** Retain the coalescing mechanism (`~`) as the bridge that lets structured data enter scalar context when explicitly requested.
- **New in v3:** Split the old "Aggregate" into two categories — **Products** (records) and **Aggregates** (collections) — because they support fundamentally different operations.

---

## 2. Core Axioms

1. **The Spine Mandate:** All values ultimately resolve to a fixed-width sequence of bytes (a *Spine*). Memory layout is deterministic and transparent.

2. **No Hidden State:** Subclassing (decoration) adds logic, never data. A `Celsius` occupies exactly the same bytes as the `Float32` it decorates.

3. **Three-Context Separation:** The type system enforces three distinct operational contexts — Scalar, Product, and Aggregate — each with its own valid operations. Crossing between contexts requires either implicit decay (within a spine chain) or explicit coalescing (`~`).

4. **The Spine Chain:** Types form linear refinement chains rooted at byte sequences. More specific types always accept operations intended for less specific types by decaying down the chain. This vertebral structure is the system's namesake.

---

## 3. Type Taxonomy

### 3.1. The Vertebra ($\mathbb{B}$)

The fundamental atomic unit. A single byte.

### 3.2. Scalar — The Atomic Value

A **Scalar** is a tagged interpretation of a fixed-width byte sequence.

$$S :: \mathbb{B}[n]$$

**Root Scalars** (e.g., `Float32`, `Int64`, `Char8`) interpret raw bytes via a known encoding (IEEE 754, two's complement, ASCII). They own arithmetic, bitwise, and comparison operators.

**Decorators** (e.g., `Celsius`, `UserID`, `PixelIntensity`) refine a Root Scalar without adding data fields. A Decorator occupies exactly the same bytes as its Root:

$$D \subset S \quad \text{where} \quad \text{sizeof}(D) \equiv \text{sizeof}(S)$$

Decorators may restrict the value range, define new methods, or provide domain semantics — but they never add storage.

### 3.3. Product — The Named Record

A **Product** is a structured, heterogeneous collection of named fields, each of which is a Scalar, another Product, or an Aggregate.

$$P :: f_1 : T_1 \times f_2 : T_2 \times \dots \times f_n : T_n$$

**Properties:**
- Fixed, deterministic layout (field order and widths known at compile time).
- Supports field access (`.field`), projection, and structural update (`with`-syntax).
- NOT iterable. NOT a collection. You cannot `map` over a Product's fields.

**Examples:** `Person { id: Int64, name: String, height: Float32 }`, `Vec3 { x: Float32, y: Float32, z: Float32 }`.

### 3.4. Aggregate — The Homogeneous Collection

An **Aggregate** is a collection of values of the same type.

$$A :: [T]$$

**Properties:**
- Variable length (or fixed length, but semantically "many of the same thing").
- Supports functor operations: `map`, `fold`, `filter`, iteration, indexing.
- The element type determines which inner context applies to mapped operations.

**Examples:** `List<Float32>`, `List<Person>`, `String` (as `List<Char>`).

### 3.5. Why Three Categories?

| | Scalar | Product | Aggregate |
|---|---|---|---|
| **Nature** | Atomic value | Named record | Homogeneous collection |
| **Width** | Fixed (known) | Fixed (sum of fields) | Variable |
| **Core Ops** | Arithmetic, comparison | Field access, projection | Map, fold, filter |
| **Iteration** | Not iterable | Not iterable | Iterable |
| **Example** | `Float32`, `Celsius` | `Person`, `Vec3` | `List<Float32>`, `String` |

A `Person` and a `List<Person>` are fundamentally different: one has named heterogeneous fields, the other is a homogeneous sequence. Conflating them (as v1 and v2 both did, in different ways) leads to imprecise semantics.

---

## 4. Spine Chains & Decay

### 4.1. The Chain

A **spine chain** is a linear refinement sequence of scalar types:

$$\mathbb{B}[n] \leftarrow S_{\text{root}} \leftarrow D_1 \leftarrow D_2 \leftarrow \dots$$

Where $\leftarrow$ means "is refined by." Reading right to left: $D_2$ IS-A $D_1$ IS-A $S_{\text{root}}$ IS-A $\mathbb{B}[n]$.

**Concrete example:**

```
Bytes(4) ← Float32 ← Temperature ← Celsius
                                  ← Fahrenheit
```

`Celsius` and `Fahrenheit` are sibling decorators on the same spine. Both decay to `Float32`. Neither can implicitly convert to the other.

### 4.2. Implicit Decay (Within a Chain)

When a function expects a Root Scalar and receives a Decorator from that chain, the Decorator **automatically decays** to its Root. No annotation required.

```
var c : Celsius = 100.0

// compute_energy expects Float32. Celsius decays automatically.
compute_energy(c, c)  // VALID — c decays to Float32
```

This is the covariance rule: a more specific type is always acceptable where a less specific type is expected, *within the same spine chain.*

### 4.3. Explicit Coalescing (`~`) — Across Categories

The `~` operator is required whenever the transition is not a simple spine decay:

- **Product → Scalar:** `~person` invokes the product's coalescing mechanism.
- **Aggregate → Scalar:** `~(AverageView(heights))` reduces a collection to a single value.
- **Cross-spine:** `(~celsius).add(~fahrenheit)` — both must explicitly decay to their common Root before combining, because they are sibling decorators, not parent-child.

**Rule:** If the compiler cannot resolve the transition via a single implicit decay step within one spine chain, `~` is required.

### 4.4. Multiple Spine Membership

A type belongs to exactly one spine chain. You cannot have `Celsius` simultaneously on the `Float32` spine and the `Int32` spine. Cross-spine operations always require explicit conversion functions (not just `~`).

---

## 5. Context Resolution Rules

### 5.1. Scalar Context ($\mathcal{C}_S$)

**Triggered by:** Arithmetic operators (`+`, `-`, `*`, `/`), comparison, bitwise operations.

**Valid inputs:** Root Scalars and Decorators (Decorators decay implicitly to Root).

**Invalid inputs:** Products and Aggregates — **TYPE ERROR** unless coalesced first with `~`.

**Result type:** The Root Scalar. Decorator information is intentionally lost.

```
var a : Celsius = 20.0
var b : Celsius = 5.0

a + b           // VALID: both decay to Float32, result is Float32
(~a) + (~b)     // VALID: explicit, same result
```

### 5.2. Product Context ($\mathcal{C}_P$)

**Triggered by:** Field access (`.field`), projection, structural update (`with`), pattern matching on fields.

**Valid inputs:** Products.

**Invalid inputs:** Scalars (no fields) and Aggregates (use `map` to access fields of elements).

```
var p : Person = ...

p.height        // VALID: returns Float32
p.height + 0.10 // VALID: .height returns Float32, which is in scalar context
{ p with height := 1.85 }  // VALID: structural update
```

### 5.3. Aggregate Context ($\mathcal{C}_A$)

**Triggered by:** `map`, `fold`, `filter`, iteration, indexing.

**Valid inputs:** Aggregates.

**Invalid inputs:** Scalars (not iterable) and Products (not collections).

```
var heights : List<Float32> = [1.70, 1.80, 1.90]

heights.map(fun h => h + 0.05)     // VALID: maps scalar op over aggregate
heights.fold(0.0, Float32.add)     // VALID: reduces to scalar
heights + 0.05                     // ERROR: aggregate is not a scalar
```

### 5.4. Context Interaction Matrix

| Operation | Scalar Input | Product Input | Aggregate Input |
|---|---|---|---|
| `+`, `-`, `*`, `/` | Direct (decay decorators) | ERROR: use `~` | ERROR: use `~` or `map` |
| `.field` | ERROR | Direct | ERROR: use `map(.field)` |
| `map`, `fold`, `filter` | ERROR | ERROR | Direct |
| `~` (coalesce) | Identity / decay | Projection | Reduction |

---

## 6. The Coalescing Mechanism (`~`)

The `~` operator from v2 is preserved but now has category-specific semantics.

### 6.1. Scalar Coalescing

- **On a Root Scalar:** Identity. `~myFloat` returns `myFloat`.
- **On a Decorator:** Decays to Root. `~myCelsius` returns the underlying `Float32`. Rarely needed explicitly since implicit decay handles most cases, but available for symmetry.

### 6.2. Product Coalescing

Requires a **Coalescable** instance that defines which scalar the product projects to.

- **Default coalescing:** Defined per-type. `Person` defaults to `id`.
- **View-based coalescing:** Decorator/View types swap the projection.

```
var p = Person(id=1, height=1.80, age=30)

~p                      // Returns 1 (Int64, via default: p.id)
~(PersonAsHeight(p))    // Returns 1.80 (Float32, via height view)
~(PersonAsAge(p))       // Returns 30 (Float32, via age view)
```

### 6.3. Aggregate Coalescing

Requires a **reduction mechanism** — always explicit, never defaulted. This prevents the ambiguity of "what does this list mean as a number?"

```
var heights : List<Float32> = [1.70, 1.80, 1.90]

~heights                    // ERROR: no default coalescing for aggregates
~(AverageView(heights))     // Returns 1.80
~(SumView(heights))         // Returns 5.40
```

### 6.4. Chained Coalescing

Products and Aggregates compose naturally:

```
var people : List<Person> = [...]

// Step 1: Project each person to their height (Product → Scalar via map)
var heights = people.map(fun p => ~(PersonAsHeight(p)))

// Step 2: Reduce heights to average (Aggregate → Scalar)
var avg = ~(AverageView(heights))
```

---

## 7. Operators & Method Rules

1. **Arithmetic operators** (`+`, `-`, `*`, `/`) are methods on Root Scalars only. They are not typeclass-polymorphic across decorator boundaries.

2. **Within a spine chain**, decorators decay implicitly. The result is always the Root Scalar type — decorator information is lost. This is intentional: `Celsius + Celsius = Float32`, not `Celsius`.

3. **Cross-spine operations** require explicit `~` on both operands: `(~celsius) + (~fahrenheit)` works because both decay to `Float32`.

4. **Products have no operators.** Field access and projection are the only structural operations. To perform arithmetic on a product's fields, access the field first: `p.height + 0.10`.

5. **Aggregates have functor operations** (`map`, `fold`, `filter`) but no element-wise operators by default. Element-wise arithmetic is achieved via `map`: `list.map(fun x => x + 5.0)`.

---

## 8. Edge Cases

### 8.1. Strings

Strings are **Aggregates of Character Scalars**.

- `Char` is a Scalar (1 or 4 bytes depending on encoding).
- `String` is `List<Char>`.
- String operations (concatenation, searching, slicing) are Aggregate Context operations.
- A String has no inherent scalar meaning. You cannot `~` a String without an explicit reduction (e.g., `~(LengthView(myString))` returns an `Int`).

### 8.2. Nested Products

A Product may contain other Products as fields:

```
product Address { street: String, zip: Int32 }
product Person  { id: Int64, home: Address }
```

Field access chains: `person.home.zip` returns `Int32` (a Scalar).

### 8.3. Aggregates of Products

`List<Person>` is an Aggregate whose elements are Products. Functor operations apply at the Aggregate level; Product operations apply within the mapped function:

```
people.map(fun p => p.height)  // List<Person> → List<Float32>
```

### 8.4. Vec3 and "Product as Pseudo-Aggregate"

`Vec3 { x: Float32, y: Float32, z: Float32 }` is a **Product**, not an Aggregate, even though all its fields share the same type. It has named fields with distinct semantic roles (`x`, `y`, `z`), not indexed positions.

However, a Product may define a custom `map`-like method:

```
def Vec3.mapComponents (v : Vec3) (f : Float32 → Float32) : Vec3 :=
  { x := f v.x, y := f v.y, z := f v.z }
```

This is a convenience method, not an Aggregate Context operation. The type system does not treat `Vec3` as iterable.

---

## 9. Summary

| Feature | v1 | v2 | v3 |
|---|---|---|---|
| **Categories** | 2 (Scalar, Aggregate) | 1 (Everything is Aggregate) | 3 (Scalar, Product, Aggregate) |
| **Scalars** | Atomic, own operators | "Just a coalesced view" | Atomic, own operators (restored) |
| **Products** | Lumped with Aggregates | Lumped with everything | Distinct category |
| **Aggregates** | Lumped with Products | Universal | Distinct category |
| **Decay** | Implicit (Coe) | Always explicit (~) | Hybrid: implicit within spine, explicit across categories |
| **Coalescing** | N/A | Universal ~ | ~ for Products (projection) and Aggregates (reduction) |
| **Operators** | Root Scalars only | N/A | Root Scalars only (restored) |
| **Strings** | Aggregate of Char | Aggregate of Byte | Aggregate of Char |
| **Memory** | Deterministic | Deterministic | Deterministic |
| **Null** | Impossible | Impossible | Impossible |
