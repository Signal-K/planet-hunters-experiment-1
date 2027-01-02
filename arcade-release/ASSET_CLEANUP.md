# Exact asset-only cleanup review — 2027-01-02

Base: canonical guest c25b75d / authenticated practice review 429d4404.
No authored mission, artwork, route, UI layout, physics, account or economy
changes. The original immutable frozen vendor ZIP and previous output manifests
are retained as the recovery baseline.

| Output | Files | Bytes |
| --- | ---: | ---: |
| Canonical guest before this patch | 200 | 29,115,124 |
| Clean guest candidate | 176 | 14,908,554 |
| Reduction | 24 net | 14,206,570 (48.8%) |

21 exact duplicate PNG/favicon payloads (529,470 bytes) were removed only after
verifying each byte-for-byte canonical counterpart. Sprite code now references
the kept art paths; the compatibility favicon query maps to favicon.ico.
The three duplicate entry HTML files deliberately remain to preserve URLs.

Seven raw mesh copies (13,686,336 bytes) were removed only after independently
decompressing every retained gzip and confirming exact original bytes. Each
scene still has distinct original JSON and the earlier shared-payload alias
mapping. Both existing renderers load the same bounded mesh contract. Native
DecompressionStream is preferred, with a lazy gzip-only fflate 0.8.4 fallback
if unavailable or failing. The fallback is MIT licensed, pinned and
reproducible from public package source (see src/vendor/README.md). It is not
a new runtime CDN. Every output checks size, CRC32, and SHA256 when Web Crypto
is available. A packet served already decompressed is also verified. Transport
failure retries the same immutable gzip once rather than shipping a duplicate
raw asset; if both fail, the existing scene-unavailable UI remains honest.

This changes only four existing exported JS files (two vertex loaders, sprite
path adapter, sector sprite paths); all HTML, CSS, artwork that remains, JSON,
compressed meshes and gameplay model are byte-identical. Other unique sprites,
PWA splash images and compiled definitions are retained because they are
referenced dynamically or not proven dead. Never remove based only on a
filename search.

Verification commands (two empty build dirs, exact original ZIP):
```sh
python arcade-release/build.py /path/to/frozen-vendor.zip /tmp/clean
python arcade-release/tests/asset-parity.py /path/to/previous-canonical-output /tmp/clean
node arcade-release/tests/mesh-loader.mjs /tmp/clean /path/to/previous-canonical-output
python arcade-release/tests/install-icons.py /tmp/clean
# In another terminal, serve actual built guest on loopback, then run ordinary UI:
python -m http.server 8757 --bind 127.0.0.1 --directory /tmp/clean
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium LANDNAM_PROOF_DPR=1 FORCE_JS_FALLBACK=landscape CHECK_WORLD_MESH=1 CHECK_MESH_COMPAT=1 MISSION_LIMIT=6 python arcade-release/tests/journey.py
```
The test uses native decoder in portrait, forcibly disabled native decoder in
landscape; both use ordinary controls and actual rendered scenes. The separate
account-proof build and browser script remain the normal synthetic-account
migration gate; the cleanup does not change bridge, CAS or practice receipt
behavior. Real physical-device/older-browser validation remains distinct from
forced JS compatibility in a modern Chromium test. No deployment.
