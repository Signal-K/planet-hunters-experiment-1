"""Build and validate the guest install icons from the existing shuttle artwork."""
import math
from pathlib import Path
from PIL import Image, ImageColor


def prepare_icons(root: Path, manifest: dict) -> None:
    artwork = Image.open(root / 'icons/icon-512.png').convert('RGBA')
    artwork = artwork.crop(artwork.getchannel('A').getbbox())
    background = ImageColor.getrgb(manifest['background_color'])
    for size in (192, 512):
        # The entire artwork fits inside a 0.38-radius circle, inside the
        # 0.40-radius maskable safe zone. The background is fully opaque.
        scale = size * 0.76 / math.hypot(*artwork.size)
        dimensions = tuple(max(1, int(axis * scale)) for axis in artwork.size)
        foreground = artwork.resize(dimensions, Image.Resampling.LANCZOS)
        canvas = Image.new('RGBA', (size, size), (*background, 255))
        canvas.alpha_composite(foreground, tuple((size - axis) // 2 for axis in dimensions))
        canvas.convert('RGB').save(root / f'icons/maskable-{size}.png')


def validate_icons(root: Path, manifest: dict) -> None:
    for icon in manifest['icons']:
        src = icon['src']
        assert src.startswith('/icons/') and '..' not in Path(src).parts, src
        path = root / src.removeprefix('/')
        assert path.is_file(), f'Missing manifest icon: {src}'
        with Image.open(path) as im:
            assert im.format == 'PNG', f'Not a PNG: {src}'
            assert icon['sizes'] == f'{im.width}x{im.height}', f'Incorrect icon dimensions: {src}'
            if 'maskable' in icon.get('purpose', '').split():
                assert im.convert('RGBA').getchannel('A').getextrema() == (255, 255), src
            im.load()
