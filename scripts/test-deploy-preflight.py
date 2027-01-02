"""Execute the workflow's real fail-closed shell preflight steps locally.
Requires Python 3, PyYAML, jq, bash. No credentials, CI or deployment."""
from pathlib import Path
import os, json, subprocess, tempfile
import yaml
ROOT=Path(__file__).resolve().parents[1]
workflow=yaml.load((ROOT/'.github/workflows/deploy.yml').read_text(),Loader=yaml.BaseLoader)
steps=[workflow['jobs'][job]['steps'][0] for job in ['deploy','deploy-staging']]
assert all(s.get('working-directory')=='.' and s['name'].startswith('Verify exact ') for s in steps)
sha='1'*40
zero='0'*40
main='refs/heads/main'
stage='refs/heads/cycle/12'
old='refs/heads/cycle/8'
def push(ref,**kwargs): return dict(ref=ref,deleted=False,after=sha)|kwargs
cases=[
 ('main push','push',main,push(main),'cycle/12',(True,False)),
 ('stage push','push',stage,push(stage),'cycle/12',(False,True)),
 ('main manual','workflow_dispatch',main,{},'cycle/12',(True,False)),
 ('stage manual','workflow_dispatch',stage,{},'cycle/12',(False,False)),
 ('review manual','workflow_dispatch','refs/heads/review/test',{},'cycle/12',(False,False)),
 ('case variant main manual','workflow_dispatch','refs/heads/Main',{},'cycle/12',(False,False)),
 ('case variant cycle','push','refs/heads/Cycle/12',push('refs/heads/Cycle/12'),'cycle/12',(False,False)),
 ('deleted ref fallback main','push',main,push(old,deleted=True,after=zero),'cycle/12',(False,False)),
 ('deleted ref fallback stage','push',stage,push(old,deleted=True,after=zero),'cycle/12',(False,False)),
 ('mismatch sha','push',main,push(main,after='2'*40),'cycle/12',(False,False)),
 ('mismatch ref','push',main,push(old),'cycle/12',(False,False)),
 ('missing deletion field','push',main,{'ref':main,'after':sha},'cycle/12',(False,False)),
 ('old staging push','push',old,push(old),'cycle/12',(False,False)),
 ('rotation','push',old,push(old),'cycle/8',(False,True)),
 ('unrelated configured ref','push','refs/heads/review/test',push('refs/heads/review/test'),'review/test',(False,False)),
 ('pull request','pull_request',main,push(main),'cycle/12',(False,False)),
]
with tempfile.TemporaryDirectory() as tmp:
 path=Path(tmp)/'event.json'
 for label,event,ref,payload,owner,expected in cases:
  path.write_text(json.dumps(payload))
  env=os.environ|{'GITHUB_EVENT_NAME':event,'GITHUB_REF':ref,'GITHUB_SHA':sha,'GITHUB_EVENT_PATH':str(path),'LANDNAM_STAGING_BRANCH':owner}
  actual=tuple(subprocess.run(['bash','-e','-o','pipefail','-c',s['run']],env=env,cwd=tmp,capture_output=True).returncode==0 for s in steps)
  assert actual==expected,(label,actual,expected)
  print('PASS',label)
print(f'PASS {len(cases)} actual shell preflight cases, no deploy performed')
