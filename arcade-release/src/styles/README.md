The approved instrument UI now has a single scoped theme plus two authored
layout stylesheets (guide and campaign), and two authored construction state
stylesheets. The build ships identical cascade order to the reviewed artifact:
theme, first-guide/sequence, then vendor-specific legacy CSS as applicable.
Construction CSS is inlined by the build (not authored inside the page).
No recolor or new art. Generated vendor CSS chunks are frozen until a future
source-level renderer migration; they are still referenced by the actual route.
