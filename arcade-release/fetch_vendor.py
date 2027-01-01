"""Fetch the exact previously approved isolated guest review bytes, not an active
or production URL. An offline copy of the frozen ZIP remains the recovery point.
The full per-file manifest is committed; no current user/account data is fetched.
"""
import argparse, concurrent.futures, hashlib, shutil, urllib.parse, urllib.request
from pathlib import Path
HERE = Path(__file__).resolve().parent
ORIGIN = 'https://b63fbfa2-landnam-arcade-review.liam-55d.workers.dev'
MANIFEST_SHA = '0f3b968bde41b497ef5eefc74f3e6515788d2bb17724885830b52b84b2dde977'
def digest(data):return hashlib.sha256(data).hexdigest()
def expected():
    raw=(HERE/'vendor-manifest.txt').read_bytes();assert digest(raw)==MANIFEST_SHA
    records={}
    for line in raw.decode().splitlines():
        checksum, rel = line.split('  ',1);rel=rel.removeprefix('./')
        assert not Path(rel).is_absolute() and '..' not in Path(rel).parts
        records[rel]=checksum
    return records
def verify(path):
    records=expected();actual={p.relative_to(path).as_posix() for p in path.rglob('*') if p.is_file()}
    assert actual==set(records),f'Missing={set(records)-actual} extra={actual-set(records)}'
    for rel,checksum in records.items():assert digest((path/rel).read_bytes())==checksum,rel
    return len(records)
def fetch(dest):
    assert not dest.exists()
    dest.mkdir(parents=True)
    def one(record):
        rel,checksum=record
        if rel=='_headers':data=(HERE/'src/vendor-headers.txt').read_bytes()
        else:
            # CF hides _headers, canonicalizes HTML URLs and treats favicon's
            # suffix as a query; each response still must match the frozen SHA.
            url=ORIGIN+'/'+urllib.parse.quote(rel,safe='/?')
            req=urllib.request.Request(url,headers={'Accept-Encoding':'identity','User-Agent':'Landnam-review-source-recovery/1'})
            for retry in range(3):
                try:
                    with urllib.request.urlopen(req,timeout=25) as response:data=response.read()
                    if digest(data)==checksum:break
                    raise ValueError('byte checksum mismatch')
                except Exception as e:
                    if retry==2:raise RuntimeError(f'{rel}: {e}') from e
        assert digest(data)==checksum,rel
        path=dest/rel;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            for _ in pool.map(one,expected().items()):pass
        print('Fetched and independently verified',verify(dest),'frozen files')
    except BaseException:
        # Failed reconstruction is not a usable build. Preserve caller's
        # existing folders (only the new download folder is removed).
        shutil.rmtree(dest)
        raise
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('directory',type=Path);a=p.parse_args();fetch(a.directory)
