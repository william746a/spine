# Type-Level Encoding of Dimensional Derivations in Spine

## The Goal
In Spine v4, decorators represent domain semantics (e.g., `Meters`, `SquareMeters`, `Seconds`). The JSON schema currently captures identity metadata via `derivedFrom` (e.g., `SquareMeters` is derived from `Meters * Meters`). 

The objective is to encode this `derivedFrom` metadata directly into the type systems of target languages (Rust, Java, TypeScript, Haskell, etc.) so that the compiler can natively validate dimensional derivations and generic constraints, rather than relying solely on external schema validation or code-generation checks.

Here are four strategies for encoding this metadata at the type level, ordered by their alignment with Spine's current nominal-typing philosophy.

---

## Approach 1: Phantom Origin Tags (Broadest Applicability)

**Concept:** Embed the derivation AST directly into the type signature using generic parameters, phantom types, or interface implementations. This treats the derivation as a compile-time "tag" that can be matched against.

**How it works:**
We define type-level representations of our operations (`Mul`, `Div`). When a decorator is derived, it implements an interface or carries a phantom generic parameter signifying its origin.

**Java Example (Interfaces):**
```java
// Type-level operation markers
public interface Mul<L, R> {}
public interface Div<L, R> {}

// The derivation trait
public interface DerivedFrom<Origin> {}

// Base dimensions have no origin (or are self-derived)
record Meters(Float64 root) implements Length {}

// Derived dimensions declare their origin
record SquareMeters(Float64 root) implements DerivedFrom<Mul<Meters, Meters>> {}
record MetersPerSecond(Float64 root) implements DerivedFrom<Div<Meters, Seconds>> {}
```

**Rust Example (PhantomData or Marker Traits):**
```rust
trait DerivedFrom<Origin> {}

struct Mul<L, R>(PhantomData<(L, R)>);
struct Div<L, R>(PhantomData<(L, R)>);

struct SquareMeters(Float64);
impl DerivedFrom<Mul<Meters, Meters>> for SquareMeters {}
```

**Validation Benefit:**
You can now write generic functions that *require* a structurally correct derivation. For example, a generic `AreaFactory` could demand an output type `T` that implements `DerivedFrom<Mul<L, L>>`.

---

## Approach 2: Associated Types / Type Families (Relational Proofs)

**Concept:** Instead of just "tagging" a type, use the type system's ability to map types to other types. This proves that if `C` claims to be derived from `A * B`, the type system actually computes `A * B = C`.

**How it works:**
Define a type-level operator that computes derivations. A derived type is valid if and only if it matches the output of that operator.

**Rust Example (Traits with Associated Types):**
```rust
// The type-level registry of dimensional rules
trait DimensionMul<RHS> {
    type Output;
}

impl DimensionMul<Meters> for Meters {
    type Output = SquareMeters;
}

// A generic function that validates derivation at compile time
fn compute_area<L, R, Out>(length: L, width: R) -> Out 
where 
    L: DimensionMul<R, Output = Out>, // Type-level validation!
    Out: From<Float64>
{
    // ...
}
```

**Haskell Example (Type Families):**
```haskell
type family DimMul a b :: Type
type instance DimMul Meters Meters = SquareMeters
type instance DimMul Newtons Meters = Joules

-- Validation is implicit: if you ask for DimMul Meters Meters, GHC strictly requires SquareMeters.
```



```java
// 1. The root scalar substrate
 record Float64(double value) {}

 // 2. The relational proof interface (The "Type-Level Operator")
 // This proves that Left * Right = Out
 interface DimensionMul<Right, Out> {
     Out multiply(Right right);
 }

interface DimensionDiv<Right, Out> {
    Out divide(Right right);
}

// 3. The nominal decorators
record SquareMeters(Float64 root) {}
record Seconds(Float64 root) {}
record MetersPerSecond(Float64 root) {}

// 4. Meters implements the proofs
// Here, the compiler strictly enforces that Meters * Meters MUST yield SquareMeters
record Meters(Float64 root) implements
    DimensionMul<Meters, SquareMeters>,
    DimensionDiv<Seconds, MetersPerSecond>
{
    @Override
    public SquareMeters multiply(Meters right) {
        return new SquareMeters(new Float64(this.root().value() * right.root().value()));
    }

    @Override
    public MetersPerSecond divide(Seconds right) {
        return new MetersPerSecond(new Float64(this.root().value() / right.root().value()));
    }
}

// 5. A generic consumer that relies on the type-level proof
class PhysicsEngine {

    // The type signature demands:
    // "Give me any L and R, as long as L mathematically produces Out when multiplied by R"
    public static <L extends DimensionMul<R, Out>, R, Out> Out computeCompound(L left, R right) {
        // The compiler knows this is dimensionally safe and returns the exact 'Out' type
        return left.multiply(right);
    }

    public static void main(String[] args) {
        var length = new Meters(new Float64(5.0));
        var width = new Meters(new Float64(10.0));
        var time = new Seconds(new Float64(2.0));

        // Validation Benefit:
        // Java's type inference computes that 'Out' is exactly 'SquareMeters'
        SquareMeters area = computeCompound(length, width);

        // Validation Benefit:
        // Java's type inference computes that 'Out' is exactly 'MetersPerSecond'
        // (Assuming we had a matching generic divide method)
        MetersPerSecond velocity = length.divide(time);

        // COMPILE ERROR: 
        // computeCompound(length, time); 
        // Reason: 'Meters' does not implement 'DimensionMul<Seconds, ?>'
    }
}
```

**Validation Benefit:**
This approach perfectly mirrors Spine's §5.3 (Cross-Dimensional Multiplication). It enforces that a derivation is not just a loose tag, but a mathematically verified relation in the compiler's trait solver.

---

## Approach 3: Structural Dimensional Exponents (The F# Way)

**Concept:** Depart slightly from purely nominal decorators (where `SquareMeters` is a standalone name) and move to structural dimensional analysis using const generics.

**How it works:**
Decorators become a single generic type parameterized by their dimensional exponents (Length, Mass, Time, etc.).

**Rust Example (Const Generics):**
```rust
// Quantity<Length, Mass, Time>
struct Quantity<const L: i32, const M: i32, const T: i32>(Float64);

type Meters = Quantity<1, 0, 0>;
type Seconds = Quantity<0, 0, 1>;
type SquareMeters = Quantity<2, 0, 0>;
type MetersPerSecond = Quantity<1, 0, -1>;

// The compiler validates derivations natively via math!
impl<const L1: i32, const M1: i32, const T1: i32,
     const L2: i32, const M2: i32, const T2: i32> 
    std::ops::Mul<Quantity<L2, M2, T2>> for Quantity<L1, M1, T1> 
{
    type Output = Quantity<{L1 + L2}, {M1 + M2}, {T1 + T2}>;
    
    // Implementation...
}
```

**Validation Benefit:**
Absolute mathematical perfection. Derivations are validated by simple arithmetic in the compiler. `Meters * Meters` is guaranteed to be `SquareMeters` because `1+1 = 2`.

**Conflict with Spine v4:**
Spine v4 explicitly treats decorators as nominal, distinct wrappers in a "spine chain", partly because semantic meaning often transcends simple dimensional math (e.g., `Torque` and `Energy` have the same units ($kg \cdot m^2/s^2$) but different semantics). Structural exponents collapse `Torque` and `Joules` into the exact same type, violating P2 (Context is Sovereign).

---

## Approach 4: Reflection and Annotations (For RTTI Languages)

**Concept:** For languages with weak type-level computation but strong runtime reflection (Java, C#, Go), encode the derivation as metadata annotations.

**How it works:**
```java
@Retention(RetentionPolicy.RUNTIME)
public @interface DerivedFrom {
    Class<?> left();
    String op();
    Class<?> right();
}

@DerivedFrom(left = Meters.class, op = "mul", right = Meters.class)
record SquareMeters(Float64 root) {}
```

**Validation Benefit:**
While not validated at *compile time* by the language's native type checker, it allows framework-level validation (e.g., a startup check, a linter, or an annotation processor) to verify that the operations implemented on `SquareMeters` match its annotated derivation.

---

## Recommendation for Spine v4

To maintain Spine's design discipline (nominal wrappers, distinct contexts, language-agnosticism):

**Use a combination of Approach 1 and Approach 2.**

1. **For Identity (Approach 1):** Code generators should emit "Marker Interfaces" or "Marker Traits" representing the AST of the derivation. This allows developers to introspect the semantic origin of a type purely through the type system, without needing external schema files.
2. **For Operations (Approach 2):** Code generators should emit associated types/type families for the dimensional rules (§5.3). This binds the derivation identity to the actual arithmetic operations, ensuring the compiler enforces the rule "if you multiply A and B, the result must be C".

This keeps `SquareMeters` as a distinct, nominal Decorator (preserving Spine's architecture) while elevating the `derivedFrom` metadata from a JSON schema detail into a mathematically proven compiler constraint.