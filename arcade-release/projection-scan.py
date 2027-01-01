import os, subprocess, json,re,posixpath, collections,argparse
from pathlib import Path
parser=argparse.ArgumentParser(description='Audit archived main web subtree and static migration-reference closure')
parser.add_argument('--repo',default='.')
parser.add_argument('--ref',default='521b31ba775586a176caa7553fb7315511f63bce')
parser.add_argument('--output',default='projection-closure.json')
args=parser.parse_args();repo=args.repo;ref=args.ref
rows={}
for line in subprocess.check_output(['git','-C',repo,'ls-tree','-rl',ref],text=True).splitlines():
 a,p=line.rstrip('\n').split('\t'); mode,typ,sha,n=a.split()
 if n.isdigit():rows[p]=dict(mode=mode,type=typ,sha=sha,size=int(n))
p=subprocess.Popen(['git','-C',repo,'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
data={}
for path,row in rows.items():
 if path.startswith('web/') and Path(path).suffix in ('.ts','.tsx','.js','.mjs','.css','.json','.jsonc','.md'):
  p.stdin.write((row['sha']+'\n').encode());p.stdin.flush()
  desc=p.stdout.readline().split()
  if len(desc)!=3: raise ValueError(desc)
  raw=p.stdout.read(int(desc[-1]));assert p.stdout.read(1)==b'\n'
  data[path]=raw.decode('utf8','replace')
p.stdin.close(); p.wait()
# Explicit imports, dynamic imports, require, export re-exports. Include type imports.
pat=re.compile(r'''(?:\b(?:from|import)\s*|\b(?:import|require)\s*\(\s*)["']([^"']+)["']''')
def imports(path):
 result=[]; unknown=[]
 for target in set(pat.findall(data.get(path,''))):
  if target.startswith('@/'): base='web/'+target[2:]
  elif target.startswith('.'):base=posixpath.normpath(posixpath.join(posixpath.dirname(path),target))
  else: continue
  candidates=[base,*[base+ext for ext in ('.ts','.tsx','.js','.mjs','.json','.css')],*[base+'/index'+ext for ext in ('.ts','.tsx','.js','.mjs','.json')]]
  if base.endswith('.js'):candidates.append(base[:-3]+'.ts')
  found=next((v for v in candidates if v in rows),None)
  if found:result.append(found)
  else:unknown.append(target)
 return sorted(result),unknown
roots=['web/lib/'+s for s in ['save-migrations.ts','legacy-progress.ts','game-state.ts','game-state-sync.ts','game-state-storage.ts','game-types.ts','game-screens.ts','auth-resilience.ts','clerk-auth.ts','systems/MissionRunLifecycle.ts','systems/RunRecovery.ts','systems/DeliverySystem.ts','systems/HomeDeliverySystem.ts','sync/casSave.ts','sync/ledger.ts']]
roots += [r[:-3]+'.test.ts' for r in roots if r[:-3]+'.test.ts' in rows]
seen=set(); q=roots[:]; edges={}; unresolved={}
while q:
 x=q.pop()
 if x in seen or x not in rows:continue
 seen.add(x); dep,un=imports(x);edges[x]=dep
 if un:unresolved[x]=un
 q.extend(dep)
# extend with tests of retained adapters when explicit tests exist, including source suffix variations
# no unrelated legacy runtime entry is retained, these references preserve compatibility code only
def stats(paths):
 return {'files':len(paths),'bytes':sum(rows[x]['size'] for x in paths),'source_lines':sum(len(data[x].splitlines()) for x in paths if x in data and Path(x).suffix in ('.ts','.tsx','.js','.mjs','.css'))}
web=set(x for x in rows if x.startswith('web/')); removed=web-seen
result={'sourceRef':ref,'roots':roots,'edges':edges,'unresolved':unresolved,'retained':sorted(seen),'removed':sorted(removed),'webBefore':stats(web),'migrationReferenceClosure':stats(seen),'removedWeb':stats(removed),'byRemovedFamily':{prefix:stats({x for x in removed if x.startswith(prefix+'/')}) for prefix in ['web/app','web/components','web/lib','web/public','web/vendor','web/scripts','web/cypress']}}
Path(args.output).write_text(json.dumps(result,indent=2))
print(json.dumps({k:v for k,v in result.items() if k not in {'edges','roots','retained','removed'}},indent=2))
print('Biggest web source LOC:')
for x in sorted((x for x in web if x in data and Path(x).suffix in ('.ts','.tsx','.js','.mjs','.css')),key=lambda x:-len(data[x].splitlines()))[:15]:print(len(data[x].splitlines()),x)
