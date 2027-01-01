"""Verify the style source extraction did not recolor/re-layout approved screens."""
from pathlib import Path
import re,sys
base=Path(sys.argv[1]);style=Path(__file__).resolve().parent.parent/'src/styles'
theme=(style/'theme.css').read_text()
tokens=dict(re.findall(r'(--ln-arcade-[\w-]+): (#[0-9a-f]+);',theme))
assert len(tokens)==20
for file in ('sequence.css','first-guide.css'):
 old=(base/'mission-ui'/file).read_text()
 new=(style/file).read_text()
 for key,val in tokens.items():new=new.replace('var('+key+')',val)
 assert 'var(--ln-arcade-' not in new
 if file=='sequence.css':
  old=old.replace('stroke-width:.6;','').replace('.seq-slot-pin{left:65%;top:52%}\n','')
 assert old==new,file
html=(base/'onboarding/index.html').read_text()
blocks=re.findall(r'<style>(.*?)</style>',html,re.S)
assert len(blocks)==2
assert blocks==[(style/x).read_text() for x in ('onboarding-base.css','onboarding-state.css')]
print('PASS exact inverse theme token substitution, original construction CSS bytes, two truly overridden declarations removed.')
