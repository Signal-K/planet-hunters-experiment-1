"""Build-time import of the game-pinned TakeOn native authoring module.
Use a checkout of the exact module revision in project.takeon.json. The
validator deliberately does not run a server or deploy anything.
"""
import argparse,hashlib,json,os,subprocess,tempfile
from pathlib import Path
root=Path(__file__).resolve().parent.parent
pin=json.loads((root/'project.takeon.json').read_text())['module']
def validate(source,go):
    subprocess.run(['node',str(root/'arcade-release/sync-ssjson-levels.mjs'),'--check'],check=True)
    source=source.resolve(); g=source/'go'
    digest=hashlib.sha256()
    for f in sorted([*g.glob('authoring/*.go'),*g.glob('editor/*.go'),g/'system_manifest.go',g/'shared_contract.go']):
        digest.update(str(f.relative_to(g)).encode()+b'\0'+f.read_bytes()+b'\n')
    if digest.hexdigest()!=pin['integrity']:raise ValueError('TakeOn contract integrity mismatch')
    with tempfile.TemporaryDirectory() as d:
        binary=Path(d)/'editor'
        subprocess.run([go,'build','-tags','engine_minimal','-o',str(binary),'./cmd/editor'],cwd=g,check=True)
        subprocess.run([str(binary),str(root),pin['revision'],pin['integrity'],'scan'],check=True,stdout=subprocess.DEVNULL)
    print('Pinned TakeOn module validates the game-owned level and scene files.')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('checkout',type=Path);p.add_argument('--go',default='go');a=p.parse_args();validate(a.checkout,a.go)
