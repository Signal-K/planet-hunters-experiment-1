"""Exactly one existing mining keyboard effect, now using an authored binding."""
from pathlib import Path
import shutil
def patch(dst,replace_once):
    shutil.copyfile(Path(__file__).resolve().parent/'src/mining-keys.js',dst/'arcade-core/mining-keys.js')
    page=dst/'game/arcade-review/mining/index.html'
    s=page.read_text();s=replace_once(s,'<script src="/arcade-core/campaign-model.js"></script>','<script src="/arcade-core/campaign-model.js"></script><script src="/arcade-core/mining-keys.js"></script>');page.write_text(s)
    p=dst/'_next/static/chunks/40984_beu6_8z.js';s=p.read_text()
    a=s.index('(0,p.useEffect)(()=>{if(T)return;let e=e=>{["ArrowLeft"')
    b=s.index('},[h,T])',a)+len('},[h,T])')
    old=s[a:b]
    assert 'window.removeEventListener("keydown",e)' in old
    s=replace_once(s,old,'(0,p.useEffect)(()=>{if(T||G||h!=="ready")return;return LandnamMiningKeys.bind({horizontal:v=>R.current?.(v),vertical:v=>O.current?.(v),fire:V,releaseFire:releaseCharge,cancelFire:z})},[h,T,G])')
    p.write_text(s)
