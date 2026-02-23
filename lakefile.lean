import Lake
open Lake DSL

package «spine»

lean_lib «SpinePrelude»

lean_lib «SpineV3»

lean_lib «SpineV3Dsl»

lean_lib «Generated» where
  globs := #[.submodules `generated]
