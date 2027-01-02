"""Remove only proven duplicate output payloads from the frozen guest projection.
No original art/reference/archive files are deleted. Exact binary equivalence
and source rewrite counts are checked before removing each shipped copy."""
from pathlib import Path
import hashlib,gzip,json,shutil,zlib
HERE=Path(__file__).resolve().parent
PACKETS='/art/scenes/arcade/world-navigation/packets/'
ART='art/scenes/arcade/vehicles/'
SECTOR='sector-mining/assets/'
DIGEST='5def59f7edecbb9658fe77887fd5da4e8dcaa6bd6c1ab0aa6127934f06816eca'
def sha(data):return hashlib.sha256(data).hexdigest()
def patch(dst,replace_once):
    aliases={
        'onboarding/assets/starter-launcher-up.png':ART+'01-starter-launcher-up.png',
        'onboarding/assets/starter-launcher-right.png':ART+'01-starter-launcher-right.png',
        'onboarding/assets/light-upper-right.png':ART+'parts/light-upper-right.png',
        SECTOR+'ship.png':ART+'parts/light-upper-right.png',
        SECTOR+'aluminium.png':SECTOR+'silicon.png',
        'game/assets/mining/deposit_nickel.png':SECTOR+'silicon.png',
        'game/assets/mining/deposit_iron.png':SECTOR+'iron.png',
        'game/assets/mining/deposit_cobalt.png':SECTOR+'cobalt.png',
        'favicon.ico?favicon.17mcuqa5xfvkq.ico':'favicon.ico',
        **{SECTOR+f'exhaust/plume-{i:02}.png':ART+f'exhaust/plume-{i:02}.png' for i in range(12)},
    }
    # The active sector runtime now references the canonical sprite paths.
    # The frozen compiled legacy Pixi helper and transit image must also
    # resolve the same aliases (even though normal gameplay is sector-based).
    chunk=dst/'_next/static/chunks/40984_beu6_8z.js';s=chunk.read_text()
    s=replace_once(s,'src:"/'+SECTOR+'ship.png"','src:"/'+ART+'parts/light-upper-right.png"')
    s=replace_once(s,'eV.load(`/game/assets/mining/${e}.png`)','eV.load(({deposit_iron:"/'+SECTOR+'iron.png",deposit_cobalt:"/'+SECTOR+'cobalt.png",deposit_nickel:"/'+SECTOR+'silicon.png"})[e]||`/game/assets/mining/${e}.png`)')
    chunk.write_text(s)
    removed={}
    for alias,canonical in aliases.items():
        a,b=dst/alias,dst/canonical
        data=a.read_bytes()
        assert data==b.read_bytes(),f'Unsafe asset alias {alias}'
        removed[alias]={'canonical':canonical,'bytes':len(data),'sha256':sha(data)}
        a.unlink()
    # All route entry HTML files remain: they intentionally preserve URLs.
    # The favicon query is not a filename at runtime; it resolves favicon.ico.
    # Verify no generated text references one of the retired absolute aliases.
    for f in dst.rglob('*'):
        if f.is_file() and f.suffix in {'.js','.html','.css','.json','.webmanifest','.txt'}:
            text=f.read_text()
            for alias in aliases:
                if '?' not in alias and '/'+alias in text:
                    raise AssertionError(f'Removed asset reference {alias} in {f.relative_to(dst)}')
    # Retire raw copies only after every gzip is proven byte-for-byte equal.
    contract={}
    for f in sorted(dst.rglob('*.f32')):
        raw=f.read_bytes();compressed=f.with_suffix('.f32.gz').read_bytes()
        assert gzip.decompress(compressed)==raw,f'Non-identical gzip {f}'
        key='/'+f.relative_to(dst).as_posix().removesuffix('.f32')
        contract[key]={'bytes':len(raw),'gzipBytes':len(compressed),'sha256':sha(raw),'crc32':zlib.crc32(raw)}
        removed[f.relative_to(dst).as_posix()]={'canonical':key.lstrip('/')+'.f32.gz','bytes':len(raw),'decodedSha256':sha(raw)}
        f.unlink()
    assert len(contract)==7
    mesh_aliases={PACKETS+a:PACKETS+b for a,b in {'mars-surface':'moon-surface','moon-underground':'earth-underground','mars-underground':'earth-underground'}.items()}
    assert all(v in contract for v in mesh_aliases.values())
    core=dst/'arcade-core';vendor=core/'vendor';vendor.mkdir()
    (core/'mesh-contract.js').write_text('export const meshContract=Object.freeze('+json.dumps(contract,separators=(',',':'),sort_keys=True)+');\nexport const meshAliases=Object.freeze('+json.dumps(mesh_aliases,separators=(',',':'),sort_keys=True)+');\n')
    shutil.copyfile(HERE/'src/mesh-loader.js',core/'mesh-loader.js')
    for name in ('fflate-gunzip-0.8.4.js','fflate-LICENSE.txt'):
        shutil.copyfile(HERE/'src/vendor'/name,vendor/name)
    assert sha((vendor/'fflate-gunzip-0.8.4.js').read_bytes())==DIGEST
    # Exact frozen loader sequence, including prior aliases; shared module
    # replaces only vertex fetching/decompression and leaves JSON unchanged.
    for p in (dst/'onboarding/renderer.js',dst/'_next/static/chunks/0w6kru3ocxsdq.js'):
        source=p.read_text()
        start=source.index('async function r(e){e=({"/art/scenes/arcade/world-navigation/packets/mars-surface"')
        end=source.index('return t.arrayBuffer()}',start)+len('return t.arrayBuffer()}')
        old=source[start:end]
        assert old.count('DecompressionStream')==2 and old.count('fetch(')==2
        source=replace_once(source,old,'async function r(e){return (await import("/arcade-core/mesh-loader.js")).loadSceneMesh(e)}')
        p.write_text(source)
    return {'removed':removed,'meshContract':contract,'meshAliases':mesh_aliases}
