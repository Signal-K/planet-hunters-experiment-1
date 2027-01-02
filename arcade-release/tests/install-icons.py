"""Exercise the actual exported web manifest and images over loopback HTTP."""
import functools
import io
import json
import math
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen
from PIL import Image, ImageColor

root = Path(sys.argv[1]).resolve()
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(SimpleHTTPRequestHandler, directory=str(root)))
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    base = f'http://127.0.0.1:{server.server_port}'
    with urlopen(base + '/manifest.webmanifest') as response:
        assert response.status == 200
        manifest = json.load(response)
    # The obsolete physical filename with a query was byte-identical to the
    # favicon. Ordinary HTTP resolves query variants to the retained file.
    with urlopen(base + '/favicon.ico') as canonical, urlopen(base + '/favicon.ico?favicon.17mcuqa5xfvkq.ico') as alias:
        assert canonical.status == alias.status == 200
        assert canonical.read() == alias.read()
    background = (*ImageColor.getrgb(manifest['background_color']), 255)
    maskable_sizes = set()
    for icon in manifest['icons']:
        with urlopen(base + icon['src']) as response:
            assert response.status == 200 and response.headers.get_content_type() == 'image/png'
            image = Image.open(io.BytesIO(response.read()))
            assert image.format == 'PNG' and icon['sizes'] == f'{image.width}x{image.height}'
            if 'maskable' in icon.get('purpose', '').split():
                image = image.convert('RGBA')
                assert image.getchannel('A').getextrema() == (255, 255)
                center = (image.width - 1) / 2
                pixels = image.load()
                count = 0
                for y in range(image.height):
                    for x in range(image.width):
                        if pixels[x, y] != background:
                            count += 1
                            assert math.hypot(x - center, y - center) <= image.width * 0.4
                assert count > 100, 'Missing artwork'
                maskable_sizes.add(image.width)
            print('PASS', icon['src'], icon['sizes'], icon['purpose'])
    assert maskable_sizes == {192, 512}
finally:
    server.shutdown()
    server.server_close()
