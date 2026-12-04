"""Bake one distance-matched walk cycle from the shipped rear-view parka art.

Usage: python3 tools/pack-walk-sprites.py (requires Pillow).
Each 224 × 448 cell has an x anchor of 112. The contact rows are
400, 404, 408, 412, 416, 420, 424, 428 for each eight-pose stance.
"""
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

TRAVEL = Path(__file__).resolve().parents[1] / "assets/fishing/travel"
CELL = (224, 448)
SOURCE_X = 10
HIP_Y = 246
KNEE_Y = 332
CONTACT_ROWS = range(400, 432, 4)


def masked(source, polygon):
    shape = Image.new("L", source.size)
    ImageDraw.Draw(shape).polygon(polygon, fill=255)
    result = source.copy()
    result.putalpha(ImageChops.multiply(result.getchannel("A"), shape))
    return result


def leg_pose(leg, contact, foot, swing, direction):
    """Bend the trouser leg at the knee and lift the heel during swing."""
    change = foot - contact
    knee = round(KNEE_Y + change * .38 - swing * .42)
    ankle = foot - 34
    points = [(HIP_Y, HIP_Y, 0), (KNEE_Y, knee, direction * swing * .17),
              (contact - 34, ankle, direction * swing * .26), (contact, foot, direction * swing * .3)]
    result = Image.new("RGBA", CELL)
    for (src_top, dst_top, start_x), (src_bottom, dst_bottom, end_x) in zip(points, points[1:]):
        scale_y = (src_bottom - src_top) / (dst_bottom - dst_top)
        shear = (end_x - start_x) / (dst_bottom - dst_top)
        part = leg.transform(
            (CELL[0], dst_bottom - dst_top), Image.Transform.AFFINE,
            (1, -shear, -SOURCE_X - start_x, 0, scale_y, src_top),
            resample=Image.Resampling.BICUBIC,
        )
        result.alpha_composite(part, (0, dst_top))
    return result


def main():
    source = Image.open(TRAVEL / "walk.webp").convert("RGBA")
    # Trace the overlap in the painted trousers so both legs can pass each other.
    seam = [(108, 246), (102, 285), (106, 320), (106, 349), (102, 374), (98, 401)]
    left = masked(source, [(44, HIP_Y), *seam, (98, 404), (55, 404)])
    right = masked(source, [*seam, (92, 437), (160, 437), (166, HIP_Y)])
    parka = masked(source, [(0, 0), (203, 0), (203, 259), (159, 253), (55, 253), (45, 259), (0, 259)])
    atlas = Image.new("RGBA", (CELL[0] * 4, CELL[1] * 4))

    for frame in range(16):
        step = frame % 8
        left_plants = frame < 8
        stance = CONTACT_ROWS[step]
        swing = sin(pi * step / 8) * 27
        swinging = round(432 - step * 4 - swing)
        left_pose = leg_pose(left, 403, stance if left_plants else swinging, 0 if left_plants else swing, -1)
        right_pose = leg_pose(right, 435, swinging if left_plants else stance, swing if left_plants else 0, 1)
        pose = Image.new("RGBA", CELL)
        pose.alpha_composite(right_pose if left_plants else left_pose)
        pose.alpha_composite(left_pose if left_plants else right_pose)
        sway = round(2 * sin(frame * pi / 8))
        bob = round(2 * cos(frame * pi / 4)) + 2
        pose.alpha_composite(parka, (SOURCE_X + sway, bob))
        atlas.alpha_composite(pose, (frame % 4 * CELL[0], frame // 4 * CELL[1]))
    atlas.save(TRAVEL / "walk-cycle.webp", quality=89, method=6)


if __name__ == "__main__":
    main()
