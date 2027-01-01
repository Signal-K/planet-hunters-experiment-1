# Non-mergeable Landnám guest release projection

This branch is an isolated reduction experiment, NOT a production replacement
or merge candidate. The sole runnable game is `arcade-release/` (pinned review
vendor plus auditable patches). It has two interactive documents and six mining
missions. No Next.js server or account-writing client is shipped here.

**Shared engine, PocketBase and migration history remain untouched.** Native has been retired by explicit owner choice (Godot for future full native builds). Swift/SwiftUI native files and their assets are kept only at the archived main ref, not in this branch.
The original Next.js runtime and all retired mechanics are recoverable from
canonical main commit 521b31ba775586a176caa7553fb7315511f63bce, cycle/12 commit
9f325775f76dabd01fcb68b9779c5bcd11fbe4a2, pre-simplification-cycle11 and original
review branch. This is intentionally not a PR against main. The source closure
under web/ retains account and migration reference code (unmodified Git blobs).
It is not a complete build, and must not be deployed or mistaken for an account
migration. The original production and retired native tooling still live on main. Native and obsolete integrated native/web synchronizers are removed from this projection; existing native player/account saves and shared schema are not changed.

The web cut uses static local imports (including type imports, re-exports,
literal dynamic import and require) from migration/auth/save/run-recovery roots.
It is a conservative reference closure, not a proof of dynamic Next.js reachability.
See arcade-release/projection-closure.json for every removed/retained file and
resolved edge, and projection-scan.py for the scanner. The guest artifact is
identical to PR #265 and does not import this retained closure; old account data
is never read. No live schema, users or saves change.

No deploy workflows are present here, including old manual production and
PocketBase workflows. **Do not restore or execute deployment workflows on this
branch.** Use the documented local/static guest build from arcade-release only.
Original workflows are recoverable from the canonical archive refs.

Source counts before (main web/): 1,464 files / 88,519,393 bytes / 102,675
physical TS/TSX/JS/MJS/CSS lines, including tests. Retained closure: 136 files /
832,285 bytes / 17,444 lines. Removed: 1,328 files / 87,687,108 bytes /
85,231 lines. These are exact tracked Git blob byte counts before the addition of
this README and audit records. The active standalone source/asset build is
measured separately; source-reference bytes aren't deployed bytes.

## Native and styles revision

Retires all 713 native files (54,544,611 bytes) and six old scripts with direct or composite native coupling. Guest style source is now authored in arcade-release/src/styles: one exact shared C/D palette (20 tokens), two screen layout stylesheets and two construction state sheets. Existing generated vendor chunk CSS remains frozen; all four are linked by the actual mining document. Build emits the same cascade order. No redesign or recolor.
