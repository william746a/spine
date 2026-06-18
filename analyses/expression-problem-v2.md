# Spine v4 and the Expression Problem

## The Problem

The expression problem (Wadler, 1998) asks: can you add both **new data types** and **new operations** over those types without modifying existing code, while preserving type safety?

Traditional approaches fail on one axis:

- **OOP** (classes + virtual methods): easy to add new types (subclass), hard to add new operations (must edit every existing class).
- **FP** (algebraic data types + pattern matching): easy to add new operations (new function), hard to add new types (must edit the sum type and every existing function).

## How Spine v4 Addresses Both Axes

Spine v4 (the "Design Discipline" version) reframes types around three principles that make both axes extensible:

1. **Three-category taxonomy** (Scalar, Product, Aggregate) — each with distinct, non-overlapping operation sets.
2. **Open spine chains** — new Decorators slot into existing chains without modifying them.
3. **Opt-in arithmetic** — Decorators support no operations by default; dimensional rules are declared, not inherited.

### Axis 1: Adding New Types

Spine chains are open by construction. Given an existing chain:

```
Bytes(4) ← Float32 ← Temperature ← Celsius
                                  ← Fahrenheit
```

Adding `Kelvin` requires no changes to existing code:

```
Bytes(4) ← Float32 ← Temperature ← Celsius
                                  ← Fahrenheit
                                  ← Kelvin       // NEW
```

`Kelvin` automatically participates in all existing generic behavior:

- **Implicit decay** (P3): `Kelvin` decays to `Float32` wherever a Root is expected.
- **Coalescing** (`~`): `~kelvin_val` strips the semantic tag, yielding `Float32`.
- **Dimensional arithmetic**: you opt in to `Kelvin + Kelvin → Kelvin` and `Kelvin × Float64 → Kelvin` — but only if you declare it.

Similarly, new Products and Aggregates are independent additions. A new `Sensor { id: Int64, reading: Float64 }` record doesn't touch `Person` or any existing type. You declare its coalescing projection and it's done.

### Axis 2: Adding New Operations

Operations extend in three orthogonal ways, none requiring modification of existing types:

**New Decorator (new view/lens).** A Decorator adds a new way to project a Product into scalar context. `PersonAsHeight` and `PersonAsTaxPayer` are new operations on `Person` — new `~` behaviors — without touching `Person` itself.

**New dimensional product rule.** Declaring `Force × Distance → Energy` adds a cross-dimensional operation without modifying `Force` or `Distance`. If no rule is declared, the operation is a type error — the operation set is open but safe.

**New aggregate reduction.** Adding `MedianView` or `VarianceView` as named reductions over an `Aggregate` gives new ways to coalesce collections. Per v4 section 6.4, aggregates never have default coalescing — every reduction is an explicitly named extension point.

### Why Opt-In Arithmetic Is the Key Mechanism

The expression problem's deepest trap is that adding a new type accidentally inherits operations that don't make sense, or adding a new operation accidentally applies to types it shouldn't.

Spine v4's section 5.7 closes this trap: **Decorators support no arithmetic by default.** You must explicitly grant each operation. This means:

- A new type (`UserID`) can't accidentally support `UserID + UserID` just because `Int64` does.
- A new dimensional rule (`Meters × Meters → SquareMeters`) can't accidentally apply to `Celsius × Celsius`.

The operation-to-type relationship is an explicit, extensible registry — not an implicit inheritance hierarchy.

### Summary Table

| Expression problem axis | Spine v4 mechanism | Guardrail |
|---|---|---|
| New type | Add Decorator to spine chain, or new Product/Aggregate | Implicit decay automatic within chains (P3); no cross-chain implicit conversion |
| New operation (view) | Add Decorator with `~` projection | Semantic loss must be visible (P4) |
| New operation (arithmetic) | Declare dimensional product rule | Opt-in only (§5.7) — no operation exists unless explicitly granted |
| New operation (reduction) | Add named Aggregate reduction | Aggregates never have default coalescing (§6.4) |

---

## In Practice

### Rust: Physics Domain

Spine chains map directly to Rust's newtype pattern. Decorators are single-field tuple structs. Opt-in arithmetic uses trait implementations — if you don't implement `Add`, it doesn't exist.

```rust
// --- Existing code (never modified) ---

/// Root Scalar
struct Float64(f64);

/// Decorator: Meters
struct Meters(Float64);

/// Decorator: Seconds
struct Seconds(Float64);

/// Additive closure: Meters + Meters → Meters (§5.1)
impl Add for Meters {
    type Output = Meters;
    fn add(self, rhs: Meters) -> Meters {
        Meters(Float64(self.0.0 + rhs.0.0))
    }
}

/// Scalar scaling: Meters * Float64 → Meters (§5.2)
impl Mul<Float64> for Meters {
    type Output = Meters;
    fn mul(self, rhs: Float64) -> Meters {
        Meters(Float64(self.0.0 * rhs.0.0))
    }
}

/// Implicit decay via From/Into
impl From<Meters> for Float64 {
    fn from(m: Meters) -> Float64 { m.0 }
}

// --- Axis 1: Add a new type (no existing code changes) ---

/// New Decorator on the Float64 chain
struct Newtons(Float64);

impl Add for Newtons {
    type Output = Newtons;
    fn add(self, rhs: Newtons) -> Newtons {
        Newtons(Float64(self.0.0 + rhs.0.0))
    }
}

impl From<Newtons> for Float64 {
    fn from(n: Newtons) -> Float64 { n.0 }
}

// --- Axis 2: Add a new operation (no existing code changes) ---

/// Cross-dimensional product: Newtons × Meters → Joules (§5.3)
struct Joules(Float64);

impl Mul<Meters> for Newtons {
    type Output = Joules;
    fn mul(self, rhs: Meters) -> Joules {
        Joules(Float64(self.0.0 * rhs.0.0))
    }
}

// What does NOT compile (and shouldn't):
// Newtons + Meters       — no impl, type error (§5.1: dimensions must match)
// Meters * Meters        — no impl until you declare SquareMeters (§5.4)
// Newtons * Newtons      — meaningless, no impl
```

Each extension is a new `impl` block in a new file. No existing struct or trait impl is edited. The compiler enforces that undeclared operations are errors.

### Haskell: Financial Domain

Haskell's `newtype` gives zero-cost Decorators. The discipline is enforced by *not* deriving `Num` — you define only the operations that are semantically valid.

```haskell
-- --- Existing code (never modified) ---

-- Root Scalar
newtype Float64 = Float64 Double
  deriving (Show, Eq, Ord, Num)

-- Decorator: USD
newtype USD = USD Float64
  deriving (Show, Eq, Ord)
  -- NOTE: no Num instance. Opt-in only.

-- Additive closure: USD + USD → USD (§5.1)
addUSD :: USD -> USD -> USD
addUSD (USD (Float64 a)) (USD (Float64 b)) = USD (Float64 (a + b))

-- Scalar scaling: USD * Float64 → USD (§5.2)
scaleUSD :: USD -> Float64 -> USD
scaleUSD (USD (Float64 a)) (Float64 s) = USD (Float64 (a * s))

-- Implicit decay via Coercible (GHC knows USD and Float64 share representation)
decayUSD :: USD -> Float64
decayUSD (USD f) = f

-- --- Axis 1: Add a new type (no existing code changes) ---

-- New Decorator: EUR
newtype EUR = EUR Float64
  deriving (Show, Eq, Ord)

addEUR :: EUR -> EUR -> EUR
addEUR (EUR (Float64 a)) (EUR (Float64 b)) = EUR (Float64 (a + b))

-- EUR + USD does not compile — no function exists. Dimensions don't match.
-- To convert, the programmer must be explicit (P4: semantic loss is visible):
--   addUSD (convertToUSD myEUR) myUSD

-- --- Axis 2: Add a new operation (no existing code changes) ---

-- Product type with a new coalescing view
data Invoice = Invoice { invoiceId :: Int, total :: USD, tax :: USD }

-- Default coalescing: Invoice → its total
coalInvoiceTotal :: Invoice -> USD
coalInvoiceTotal = total

-- New view: Invoice as tax burden
coalInvoiceTax :: Invoice -> USD
coalInvoiceTax = tax

-- New aggregate reduction over [USD]
sumView :: [USD] -> USD
sumView = foldl addUSD (USD (Float64 0))

-- Another reduction, added later, no changes to USD or [USD]
averageView :: [USD] -> USD
averageView xs = scaleUSD (sumView xs) (Float64 (1.0 / fromIntegral (length xs)))
```

The pattern is the same as Rust: new types are new `newtype` declarations with their own operation set; new operations are new functions or typeclass instances. Existing modules are never reopened.

### Java: Geometry Domain

Java's `record` types are natural Decorators — they enforce the no-added-state rule structurally (records are transparent, final data carriers). Sealed interfaces constrain spine chains. Opt-in arithmetic is the default posture in Java since classes only have the methods you define; the discipline is simply to *not* add methods that are dimensionally meaningless.

Furthermore, Java's type system allows us to encode dimensional rules (§5.3) as relational proofs at compile time. By defining type-level operators (like `DimensionMul`), the compiler strictly enforces that multiplying `Meters` by `Meters` yields exactly `SquareMeters`.

```java
// --- Existing code (never modified) ---

// Root Scalar
record Float64(double value) {}

// Type-level operator for dimensional proofs
interface DimensionMul<Right, Out> {
    Out multiply(Right right);
}

// Spine chain: sealed interface constrains which types belong
sealed interface Length permits Meters, Centimeters {}

// Decorator: Meters
// Notice the derivation proof: Meters * Meters = SquareMeters
record Meters(Float64 root) implements Length, DimensionMul<Meters, SquareMeters> {
    // Implicit decay (§4.2)
    public Float64 decay() { return root; }

    // Additive closure: Meters + Meters → Meters (§5.1)
    public Meters add(Meters other) {
        return new Meters(new Float64(root.value() + other.root().value()));
    }

    // Scalar scaling: Meters * Float64 → Meters (§5.2)
    public Meters scale(Float64 factor) {
        return new Meters(new Float64(root.value() * factor.value()));
    }
    
    // Cross-dimensional product proof: implemented to satisfy the interface
    public SquareMeters multiply(Meters other) {
        return new SquareMeters(new Float64(root.value() * other.root().value()));
    }

    // No Meters.add(Seconds) — it doesn't exist, so it's a compile error.
}

// Decorator: Centimeters (sibling on the same chain)
record Centimeters(Float64 root) implements Length {
    public Float64 decay() { return root; }

    public Centimeters add(Centimeters other) {
        return new Centimeters(new Float64(root.value() + other.root().value()));
    }
}

// The derived dimension
record SquareMeters(Float64 root) {}

// Product type
record Rectangle(Meters width, Meters height) {
    // Default coalescing: Rectangle → its area as Float64 (§6.4)
    public Float64 coalesce() {
        return new Float64(width.root().value() * height.root().value());
    }
}

// --- Axis 1: Add a new type (no existing code changes) ---

// New spine chain for time — completely independent, new file
sealed interface Duration permits Seconds, Milliseconds {}

record Seconds(Float64 root) implements Duration {
    public Float64 decay() { return root; }

    public Seconds add(Seconds other) {
        return new Seconds(new Float64(root.value() + other.root().value()));
    }

    public Seconds scale(Float64 factor) {
        return new Seconds(new Float64(root.value() * factor.value()));
    }
}

record Milliseconds(Float64 root) implements Duration {
    public Float64 decay() { return root; }

    public Milliseconds add(Milliseconds other) {
        return new Milliseconds(new Float64(root.value() + other.root().value()));
    }
}

// Meters + Seconds does not compile — no method exists.
// Meters.decay() + Seconds.decay() works — explicit decay to common Root (P4).

// --- Axis 2: Add a new operation (no existing code changes) ---

// Type-level operator for division
interface DimensionDiv<Right, Out> {
    Out divide(Right right);
}

// Cross-dimensional product: Meters × Seconds → new type (§5.3)
// We add a new proof without editing Meters or Seconds directly, using a wrapper or extending the type.
// (In a real system, the codegen would emit the interface on Meters directly based on the schema).
record MetersPerSecond(Float64 root) {
    public Float64 decay() { return root; }

    // Factory: the dimensional rule lives here if we don't own Meters
    public static MetersPerSecond from(Meters distance, Seconds time) {
        return new MetersPerSecond(
            new Float64(distance.root().value() / time.root().value())
        );
    }
}

// New coalescing view on Rectangle — no changes to Rectangle
class RectangleAsPerimeter {
    private final Rectangle inner;

    RectangleAsPerimeter(Rectangle r) { this.inner = r; }

    // Coalesce as perimeter instead of area
    public Meters coalesce() {
        var two = new Float64(2.0);
        return inner.width().scale(two).add(inner.height().scale(two));
    }
}

// New aggregate reduction — no changes to List or Meters
class MaxView {
    public static Meters coalesce(List<Meters> values) {
        return values.stream()
            .max(Comparator.comparingDouble(m -> m.root().value()))
            .orElse(new Meters(new Float64(0)));
    }
}

// What does NOT compile (and shouldn't):
// new Meters(...).add(new Seconds(...))    — no such method
// new Meters(...).add(new Centimeters(...)) — siblings don't implicitly convert
```

Java's nominal typing makes opt-in arithmetic especially natural: a `record` only has the methods you write. There is no `Num` to accidentally derive, no `Add` trait to reflexively implement. The sealed interface gives you a compiler-checked spine chain — if you later add `Kilometers permits` to the `Length` interface, the compiler ensures exhaustive handling in any `switch` over `Length`. But each new record and each new method is a pure addition.

Furthermore, by utilizing generic interfaces like `DimensionMul`, Spine systems can write completely generalized algorithms (like an abstract physics engine) that accept *any* arguments, so long as the type system can statically prove their derivation results in the expected domain semantics.

### The Common Shape

Across all three examples, the structure is identical:

1. **New type** → define the wrapper, declare its chain membership (via `From`/`Coercible`/`sealed interface`), opt in to specific operations. Existing code untouched.
2. **New operation** → define a function, trait impl, or new class relating existing types in a new way. Existing types untouched.
3. **Safety** → undeclared operations are compile errors, not runtime surprises. The opt-in default (§5.7) means silence is denial.

This is the expression problem solved not by a clever encoding, but by a discipline: data is inert (P1), context is sovereign (P2), and the set of valid operations is an explicit, open registry that grows without disturbing what's already there.

---

## Comparison: Spine vs. the Visitor Pattern

The Visitor pattern is the traditional OOP answer to the expression problem's "add new operations" axis. It deserves a direct comparison because it solves a similar problem through very different means — and the differences reveal what Spine's discipline buys you.

### How Visitor Works

Visitor separates operations from data by introducing double dispatch. Each data type accepts a visitor, and each visitor implements one method per data type:

```java
// The data hierarchy
interface Shape {
    <R> R accept(ShapeVisitor<R> visitor);
}

record Circle(double radius) implements Shape {
    public <R> R accept(ShapeVisitor<R> visitor) { return visitor.visitCircle(this); }
}

record Rectangle(double width, double height) implements Shape {
    public <R> R accept(ShapeVisitor<R> visitor) { return visitor.visitRectangle(this); }
}

// The operation interface
interface ShapeVisitor<R> {
    R visitCircle(Circle c);
    R visitRectangle(Rectangle r);
}

// Adding a new operation: no changes to Circle or Rectangle
class AreaVisitor implements ShapeVisitor<Double> {
    public Double visitCircle(Circle c) { return Math.PI * c.radius() * c.radius(); }
    public Double visitRectangle(Rectangle r) { return r.width() * r.height(); }
}

class PerimeterVisitor implements ShapeVisitor<Double> {
    public Double visitCircle(Circle c) { return 2 * Math.PI * c.radius(); }
    public Double visitRectangle(Rectangle r) { return 2 * (r.width() + r.height()); }
}
```

New operations (visitors) are easy. But adding a new type (`Triangle`) requires editing `ShapeVisitor` to add `visitTriangle`, which breaks every existing visitor implementation. The pattern trades one axis for the other — the exact same tradeoff as FP pattern matching, just wearing OOP clothing.

### Where Visitor Breaks Down

| Problem | Explanation |
|---|---|
| **New types require editing the visitor interface** | Adding `Triangle` forces a change to `ShapeVisitor` and every class that implements it. This is the expression problem unsolved — you've just moved the pain from the data side to the visitor interface. |
| **Combinatorial explosion** | If you have `N` types and `M` operations, you write `N × M` visit methods. Every new type adds `M` methods across all visitors; every new visitor adds `N` methods. |
| **Operations are untyped grab-bags** | A `ShapeVisitor<Double>` might compute area, perimeter, or bounding box diagonal — the interface can't distinguish them. The return type `Double` carries no semantic meaning. Is it meters? Square meters? Radians? |
| **No dimensional safety** | `visitCircle` returns `Double`. Nothing prevents you from adding a circle's area to a rectangle's perimeter. The visitor dispatches correctly but the *values* it produces are semantically unguarded. |
| **Viral accept boilerplate** | Every data type must implement `accept`. This is pure ceremony — it exists only to enable the double dispatch trick, not to express domain logic. |

### How Spine Avoids These Problems

Consider the same geometry domain under Spine discipline:

```java
// Root Scalar — the physical substrate
record Float64(double value) {}

// Decorators — semantic wrappers, not dispatch targets
record Meters(Float64 root) {
    public Float64 decay() { return root; }
    public Meters add(Meters other) {
        return new Meters(new Float64(root.value() + other.root().value()));
    }
    public Meters scale(Float64 factor) {
        return new Meters(new Float64(root.value() * factor.value()));
    }
}

record SquareMeters(Float64 root) {
    public Float64 decay() { return root; }
}

// Product types — plain data, no accept() boilerplate
record Circle(Meters radius) {}
record Rectangle(Meters width, Meters height) {}

// "Operations" are coalescing views — standalone classes, not visitor methods

class CircleArea {
    public static SquareMeters coalesce(Circle c) {
        var r = c.radius().root().value();
        return new SquareMeters(new Float64(Math.PI * r * r));
    }
}

class RectangleArea {
    public static SquareMeters coalesce(Rectangle r) {
        return new SquareMeters(new Float64(
            r.width().root().value() * r.height().root().value()
        ));
    }
}

class CirclePerimeter {
    public static Meters coalesce(Circle c) {
        return new Meters(new Float64(2 * Math.PI * c.radius().root().value()));
    }
}

class RectanglePerimeter {
    public static Meters coalesce(Rectangle r) {
        var two = new Float64(2.0);
        return r.width().scale(two).add(r.height().scale(two));
    }
}
```

Now adding a new type (`Triangle`) and a new operation (`BoundingBoxDiagonal`) are both pure additions:

```java
// --- Axis 1: New type. No existing code changes. ---

record Triangle(Meters a, Meters b, Meters c) {}

class TrianglePerimeter {
    public static Meters coalesce(Triangle t) {
        return t.a().add(t.b()).add(t.c());
    }
}

// --- Axis 2: New operation. No existing code changes. ---

class RectangleDiagonal {
    public static Meters coalesce(Rectangle r) {
        var w = r.width().root().value();
        var h = r.height().root().value();
        return new Meters(new Float64(Math.sqrt(w * w + h * h)));
    }
}
```

No visitor interface was edited. No `accept` method was added. No existing class was touched.

### Side-by-Side Comparison

| Dimension | Visitor | Spine |
|---|---|---|
| **Add new type** | Must edit visitor interface + all existing visitors | Define new Product/Decorator; write coalescing views as needed |
| **Add new operation** | New visitor class (easy) | New coalescing view class (easy) |
| **Boilerplate** | Every type needs `accept()`; every visitor needs one method per type | None — views are standalone |
| **Return type safety** | Visitor returns a generic `R` — no semantic distinction between area and perimeter | Each view returns a specific Decorator (`SquareMeters`, `Meters`) — the type *says what it means* |
| **Dimensional correctness** | Not enforced — area (m²) and perimeter (m) are both `Double` | Enforced — `SquareMeters` and `Meters` are different types; adding them is a compile error |
| **Heterogeneous dispatch** | Visitor's strength — one interface dispatches over all types uniformly | Not a goal — Spine favors explicit, per-type views over uniform dispatch |
| **Polymorphic collections** | Visitor handles `List<Shape>` naturally via `accept` | Requires a shared trait or enum if you need to mix `Circle` and `Rectangle` in one collection |

### When Visitor Still Wins

Visitor has a genuine strength that Spine does not replicate: **uniform dispatch over a closed, heterogeneous collection**. If you have a `List<Shape>` and need to call "the area operation" on each element without knowing the concrete type, Visitor's double dispatch handles this cleanly. Spine's per-type coalescing views don't provide a single polymorphic entry point.

This is a deliberate trade. Spine's position (P2: Context Is Sovereign) says that the *caller* should know what kind of value it's operating on, or should make the coalescing strategy explicit. A `List<Shape>` where you silently dispatch "area" is, from Spine's perspective, a context where semantic information has been lost — and per P4, that loss should be visible.

If you genuinely need heterogeneous dispatch, you can layer it on top of Spine by defining a trait or sealed interface with a `coalesce` method — but Spine treats this as a design choice you make consciously, not a default pattern you reach for.

### The Deeper Difference

Visitor is a *mechanism* — a design pattern that rearranges method dispatch to favor one extension axis. It doesn't say anything about what the operations *mean* or whether the values they produce are semantically compatible.

Spine is a *discipline* — it doesn't provide a dispatch mechanism at all, but it constrains how types and operations relate to each other. The result is that Spine code is both extensible (both axes, via standalone views) and semantically safe (dimensional types prevent meaningless combinations), while Visitor code is extensible on one axis and semantically unguarded on all of them.
