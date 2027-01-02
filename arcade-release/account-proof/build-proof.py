"""Build and instrument exact canonical guest source solely for localhost proof.
Never modify the canonical guest build or any ordinary frontend."""
import sys, re, shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from build import build
base,dst=map(Path,sys.argv[1:])
build(base,dst)
def replace(path,old,new):
 s=path.read_text();assert s.count(old)==1,(path,old);path.write_text(s.replace(old,new))
for name in ['index.html','onboarding/index.html','game/arcade-review/index.html','game/arcade-review/world/index.html','game/arcade-review/mining/index.html']:
 p=dst/name;s=p.read_text();assert '<head' in s or '<meta' in s
 # Synchronous bridge before original model/entry logic.
 if '<head>' in s:s=s.replace('<head>','<head><script src="/account-proof/bridge.js"></script>',1)
 else:s=s.replace('<meta','<script src="/account-proof/bridge.js"></script><meta',1)
 p.write_text(s)
shutil.copytree(Path(__file__).parent,dst/'account-proof',ignore=shutil.ignore_patterns('*.py','__pycache__'))
runtime=dst/'sector-mining/runtime.js'
replace(runtime,'  function fire() {','  globalThis.LandnamAccountProof.beginTrace();\n  function fire() {')
replace(runtime,'    const hit = targets[0];','    const hit = targets[0];\n    globalThis.LandnamAccountProof.recordShot(hit?.id ?? null);')
model=dst/'arcade-core/campaign-model.js'
replace(model,"    return saved?.receipts.some(receipt=>receipt.attempt===attempt)?saved:null;","    const receipt=saved?.receipts.find(receipt=>receipt.attempt===attempt);if(receipt)globalThis.LandnamAccountProof.queueReceipt(receipt);return receipt?saved:null;")
# Exclude proof instrument from any ordinary published bundle: this marker
# makes it recognizable, and our bridge rejects non-loopback origins.
(dst/'ACCOUNT-PROOF-ONLY.txt').write_text('Disposable backend migration proof; never deploy.\n')
