"""Compare the exact prior canonical output with this asset-only projection."""
from pathlib import Path
import hashlib,gzip,json,re,sys
base,candidate=map(Path,sys.argv[1:])
def digest(data):return hashlib.sha256(data).hexdigest()
def inventory(root):return {p.relative_to(root).as_posix():(p.stat().st_size,digest(p.read_bytes())) for p in root.rglob('*') if p.is_file()}
a,b=inventory(base),inventory(candidate)
changed={k for k in a.keys()&b.keys() if a[k]!=b[k]}
assert changed=={'sector-mining/runtime.js','onboarding/renderer.js','_next/static/chunks/0w6kru3ocxsdq.js','_next/static/chunks/40984_beu6_8z.js'},changed
removed=set(a)-set(b);added=set(b)-set(a)
assert len(removed)==28 and len(added)==4,(removed,added)
assert all(k.endswith('.f32') or any(k2!=k and b[k2]==a[k] for k2 in b) for k in removed)
for name in removed:
    if name.endswith('.f32'):
        data=(base/name).read_bytes();z=(candidate/(name+'.gz')).read_bytes()
        assert gzip.decompress(z)==data
    if name.endswith('.json') or name.endswith('.html'):raise AssertionError(f'Lost scene or route {name}')
# All surviving visual bytes, metadata, routes, CSS, gameplay model unchanged.
for name in a.keys()&b.keys():
    if name.endswith(('.png','.jpg','.ico','.svg','.json','.html','.css','.webmanifest','.f32.gz')):assert a[name]==b[name],name
assert not list(candidate.rglob('*.f32'))
before=sum(x[0] for x in a.values());after=sum(x[0] for x in b.values())
print(json.dumps({'before_files':len(a),'after_files':len(b),'before_bytes':before,'after_bytes':after,'bytes_removed':before-after,'removed_exact_alias_payloads':sum(a[k][0] for k in removed if not k.endswith('.f32')),'removed_exact_raw_mesh_payloads':sum(a[k][0] for k in removed if k.endswith('.f32')),'added_files':sorted(added),'removed_files':sorted(removed),'changed_files':sorted(changed)},indent=2))
