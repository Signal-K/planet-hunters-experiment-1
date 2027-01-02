# Canonical guest-review source recovery — 2027-01-02
**Not a production release, not an authenticated save migration.** This review
branch preserves the prior lean projection and restores its exact later
approved guest artifact lineage for further design work. It does not replace
the live Next app, migrate accounts, or alter mission content.

## Pinned lineage
- Git parent: `b413eaf134040aba031e07cac091bb81486a7aef` (shared six-field
  TakeOn arcade review).
- Recovered WASD / Francs / motion source proof SHA256:
  `ca6a528c96ac2fea9fd75c42b365874bd00c9450a40a48e618b76e183dc87995`.
- Shared-mesh cleanup source proof SHA256:
  `8cce635e627c74e3d0f0c38a75557bf3cf678d4132d3dee5d2537c1493180a8c`.
- Maintainable source proof SHA256:
  `4290367c4c9750f3ae6db0f6763c470d9e4e895f2ddceea383242653ddc7ff9e`.
- SSL-1010 source patch proof SHA256:
  `af9ffc145f7533b4a912ec981392a7148d08064bd981a16d0d945460ce9782ad`.
- Current approved SSL-1010 guest ZIP SHA256:
  `e3c17138c21b8e01fc3a5a0be24abf22b3dbd8c3a29048e28c3f082072e76000`.

Original owner-authorized source archives remain in the companion offline
archive; no evidence screenshots, generated vendor bundles or ZIP snapshots
are duplicated in this source commit. All three recovered full source proofs
contain the exact same frozen input ZIP, SHA256
`25c9f9f04791f3addfd5f5c36ff332caf4e82eec8fa0846cd9668fb32755f5f4`.
Use that input offline or use the already pinned, per-file hash-verified
`fetch_vendor.py` on its original immutable guest origin. Never substitute
a mutable review or production URL.

## Reproduce the exact reviewed player bytes
From the repo root, with Python 3.10+, Pillow 10+, Node 18+ and the exact frozen
vendor input:

```sh
python arcade-release/build.py /path/to/frozen-vendor.zip /tmp/landnam-reconciled
(cd /tmp/landnam-reconciled && sha256sum -c "$OLDPWD/arcade-release/reconciled-manifest.txt")
node arcade-release/tests/model.mjs /path/to/frozen-vendor.zip
node arcade-release/tests/field-variants.mjs /tmp/landnam-reconciled
node arcade-release/tests/authoring.mjs
node arcade-release/tests/keyboard.mjs
python arcade-release/tests/install-icons.py /tmp/landnam-reconciled
```

The normal entry is `/game/arcade-review/`; serve only the built static guest
output on loopback. See `README.md` for the normal unseeded journey and legacy
save/economy tests. The recovered source generated **200 files, 29,115,124
bytes**, exactly matching every path and SHA256 in archived SSL-1010 guest ZIP.
A second independent build matched byte-for-byte. Current manifest file SHA256:
`2444f7f53e494734e11a5de6e1c34e11a0f65a1940a9af2b14c168ba9cc84349`.
The previous `after-manifest.txt` remains historical. Six mission JSONs and
three scene descriptors, world registry and TakeOn module contract are
byte-identical to the Git parent.

Current review tests preserve six authored mission IDs and 96 gameplay
variants, 12 actual fields, keyboard/touch clearing, Francs settlement and
idempotency/repair, old local receipt decoding, and all four real PWA icons.
Production/account and physical-device verification remain separate release gates.

## Keep the historical deployment boundary
Retain `main` at 521b31ba775586a176caa7553fb7315511f63bce (original production),
`cycle/12` at 9f325775f76dabd01fcb68b9779c5bcd11fbe4a2 (staging),
`review/cycle16-arcade-relay` at 9eca0d6e941def1fe39eaa0563250af6220b42e6,
and the deliberate main archive. This branch retains the reference closure from
the lean projection. No production/staging deploy workflows are introduced.
Do not directly merge this guest projection over authenticated production;
server-owned migration, save and route parity must pass before a rollout.
