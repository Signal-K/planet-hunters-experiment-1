"""Deduplicate only byte-identical approved mesh payloads in the guest export.
The scene JSON, names/materials, cameras, renderers and raw fallback remain.
Frozen source ZIP stays immutable/recoverable, all removal paths explicit.
"""
from pathlib import Path
import hashlib,gzip
PACKETS='/art/scenes/arcade/world-navigation/packets/'
SHARED={'mars-surface':'moon-surface','moon-underground':'earth-underground','mars-underground':'earth-underground'}
def patch(dst,replace_once):
    folder=dst/PACKETS.lstrip('/')
    for alias,canonical in SHARED.items():
        for extension in ('.f32','.f32.gz'):
            a,b=folder/(alias+extension),folder/(canonical+extension)
            assert a.read_bytes()==b.read_bytes(),f'Unsafe non-identical mesh {a.name}'
            a.unlink()
        assert (folder/(alias+'.json')).is_file()
    for canonical in set(SHARED.values()):
        assert gzip.decompress((folder/(canonical+'.f32.gz')).read_bytes())==(folder/(canonical+'.f32')).read_bytes()
    renderers=[dst/'onboarding/renderer.js',dst/'_next/static/chunks/0w6kru3ocxsdq.js']
    # Shared path mapping applies ONLY to vertex payload; a() still fetches
    # the original per-world JSON and caches each logical scene separately.
    prefix=PACKETS
    lookup='{'+','.join('"'+prefix+a+'":"'+prefix+b+'"' for a,b in SHARED.items())+'}'
    for renderer in renderers:
        s=renderer.read_text()
        s=replace_once(s,'async function r(e){if("u">typeof DecompressionStream)','async function r(e){e=('+lookup+')[e]||e;if("u">typeof DecompressionStream)')
        renderer.write_text(s)
    # TS declaration files are compile-time declarations, not JS modules;
    # no declaration referenced in runtime constructs nor any source removed.
    for name in ('construction.d.ts','fuel-visual.d.ts','placement.d.ts'):
        path=dst/'onboarding'/name
        assert path.is_file()
        path.unlink()
