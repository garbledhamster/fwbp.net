#!/usr/bin/env python3
"""Pack the approved 4-column, 3-row auger sheet and the painted ice lip."""

from argparse import ArgumentParser
from pathlib import Path
from statistics import median

from PIL import Image

AUGERS = ('hand-auger', 'cordless-auger', 'brushless-auger')
FRAME_WIDTH, FRAME_HEIGHT = 240, 350


def pack_augers(source, art):
    sheet = Image.open(source).convert('RGBA')
    cell_width, cell_height = sheet.width // 4, sheet.height // 3
    if cell_width * 4 != sheet.width or cell_height * 3 != sheet.height:
        raise ValueError('Use four equal rotation columns and three equal auger rows.')
    for row, auger in enumerate(AUGERS):
        strip = Image.new('RGBA', (4 * FRAME_WIDTH, FRAME_HEIGHT))
        for frame in range(4):
            cell = sheet.crop((frame * cell_width, row * cell_height,
                               (frame + 1) * cell_width, (row + 1) * cell_height))
            alpha = cell.getchannel('A')
            solid = alpha.point(lambda value: 255 if value > 225 else 0)
            rows = [y for y in range(cell_height)
                    if solid.crop((0, y, cell_width, y + 1)).histogram()[255] > 6]
            if not rows:
                raise ValueError(f'No auger silhouette in {auger}, frame {frame + 1}.')
            tip_y = rows[-1]
            tip = solid.crop((0, tip_y - 11, cell_width, tip_y - 5))
            shaft = [x for x in range(cell_width) for y in range(tip.height) if tip.getpixel((x, y))]
            if not shaft:
                raise ValueError(f'No cutter anchor in {auger}, frame {frame + 1}.')
            shaft_x = int(median(shaft))
            cell.putalpha(alpha.point(lambda value: max(0, min(255, int((value - 42) * 255 / 178)))))
            # Preserve one scale. Center on the cutter so the tool doesn't drift while it spins.
            left, top = shaft_x - FRAME_WIDTH // 2, tip_y + 12 - FRAME_HEIGHT
            sprite = cell.crop((left, top, left + FRAME_WIDTH, top + FRAME_HEIGHT))
            strip.paste(sprite, (frame * FRAME_WIDTH, 0))
            if frame == 0:
                thumbnail = sprite.crop(sprite.getbbox())
                thumbnail.thumbnail((106, 120), Image.Resampling.LANCZOS)
                thumbnail.save(art / 'tackle' / f'{auger}.webp', method=6, quality=88)
        strip.save(art / 'augers' / f'{auger}.webp', method=6, quality=88)


def pack_ice(source, art):
    ice = Image.open(source).convert('RGBA')
    # Trim the top of the approved transparent sheet and keep the painted lip in place.
    ice = ice.crop((4, round(ice.height * 355 / 724), ice.width - 4, round(ice.height * 701 / 724)))
    ice.thumbnail((1472, 1000), Image.Resampling.LANCZOS)
    ice.save(art / 'augers' / 'ice-lip.webp', method=6, quality=90)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('auger_sheet', type=Path)
    parser.add_argument('ice_sheet', type=Path)
    parser.add_argument('panel_sheet', type=Path)
    args = parser.parse_args()
    directory = Path(__file__).resolve().parents[1] / 'assets' / 'fishing'
    (directory / 'augers').mkdir(exist_ok=True)
    pack_augers(args.auger_sheet, directory)
    pack_ice(args.ice_sheet, directory)
    panels = Image.open(args.panel_sheet).convert('RGB')
    width = panels.width // 3
    for index, auger in enumerate(AUGERS):
        panel = panels.crop((index * width + 2, 0, (index + 1) * width - 2, panels.height))
        panel.thumbnail((560, 560), Image.Resampling.LANCZOS)
        panel.save(directory / 'ui' / f'face-{auger}.webp', method=6, quality=85)
