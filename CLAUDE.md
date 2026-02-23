# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a research project implementing the **Spine Type System** — a novel type system design in Lean 4 focused on memory predictability and deterministic byte-level layout. The project consists of formal specifications (markdown) and prototype implementations (Lean 4).

## Working with Lean 4

This project has no Lake package configuration. Files are standalone Lean 4 modules.

- **Type-check a file:** `lean SpineTypes.lean`
- **Evaluate expressions:** Use `#eval` and `#check` commands inline in `.lean` files; run with `lean <file>`
- **Interactive development:** Use VS Code with the Lean 4 extension (lean4) for real-time elaboration feedback

## Architecture

### Specifications
- `spine_type_system_v1.md` — formal spec v0.1: Vertebra/Scalar/Decorator/Aggregate model with context rules
- `spine_type_system_v2.md` — spec v0.2: unified "everything is an Aggregate" model with Coalescing

### Implementations
- `SpineTypes.lean` — v1 prototype: `Spine`, `RootScalar`, `Decorator`, `Aggregate`, `SpineFunctor` typeclasses; uses Lean 4 `Coe` instances for automatic context decay
- `SpineV2.lean` — v2 prototype: `Coalescable` typeclass driving the `~` operator; shows Person/Population examples with default and alternative Coalescers
- `SpineDslExample.lean` — macro-based DSL using `spine` and `view` commands to demonstrate ergonomic syntax

### Core Concepts
- **Vertebra (𝔹):** Single byte, the atomic physical unit
- **Scalar Context (𝒞_S):** Operations on fixed-width atomic values; Decorators decay to their Root Scalar via `Coe`
- **Aggregate Context (𝒞_A):** Structural operations using Functor patterns (map/fold)
- **Coalescing (`~`):** The mechanism by which an Aggregate reduces to a Scalar representation; defined per-type via `Coalescable`
- **Decorator:** Semantic subtype that refines a Scalar without adding fields — only logic, never data

### Key Invariants
- Operators (`+`, `-`, `*`) are methods on Root Scalars only — no operator overloading across Decorator boundaries
- Inheritance adds logic, never data (no hidden state)
- All types resolve to fixed-width byte sequences at the physical layer
