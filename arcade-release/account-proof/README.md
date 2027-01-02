# Local-only authenticated migration proof
This does not replace the production player or mutate its backend. It instruments
the exact canonical guest artifact for a bounded, disposable account journey:
real shared PocketBase password auth, legacy read/adoption with unknown fields
intact, guest storage isolation, first normal lunar haul through actual UI, failed
attempt and retry, server-derived practice receipt, pending/offline reload and
retry, duplicate attempt rejection/isolation, account switch.
Backend must run the dedicated private shared-PocketBase test fixture on
127.0.0.1:8192; the static page must be local port 8757. It will refuse a
non-loopback page and has no production fallback, tokens or live writes.
```sh
python arcade-release/fetch_vendor.py /tmp/landnam-vendor
python arcade-release/account-proof/build-proof.py /tmp/landnam-vendor /tmp/landnam-proof
python -m http.server 8757 --bind 127.0.0.1 --directory /tmp/landnam-proof
# after fixture and UI server ready (Node24, Python Pillow + Playwright):
python arcade-release/account-proof/browser-proof.py
```
The offline frozen vendor ZIP from canonical recovery is also accepted by the
builder. The ordinary canonical `build.py` remains unchanged. Only the dedicated
proof builder inserts bridge/instrumentation; all authored levels, actual guest
economy and gameplay remain unchanged. The scoped guest local wallet is practice
only. Server receipt derives minerals from actual canonical deposit IDs and
charge count; it validates ownership, attempt, unique deposits and goal. It does
NOT simulate frame-by-frame movement and does NOT grant account money/XP.
This proof cannot be promoted into a live authoritative game or be merged into
the existing full authenticated runtime as-is; separate shared-server replay
implementation and production migration gates remain.
