#!/usr/bin/env python3
"""
Slice Aira's 2x2 2D character asset sheet into transparent PNG sprites.

Default backend uses Pillow + NumPy + SciPy with border-seeded flood fill,
enclosed off-white pocket cleanup, soft alpha matting, and halo decontamination.
Optionally supports `--use-rembg` if `rembg` is installed in the environment.

Usage:
    python scripts/slice_aira_sheet.py path/to/aira_sheet.jpg --out public/aira
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
from PIL import Image
from scipy import ndimage


# Crop regions (x0, y0, x1, y1) calibrated for the 864x1152 Aira asset sheet.
# Stored as normalized ratios so the script also works on rescaled copies.
DEFAULT_REGIONS: Dict[str, Tuple[float, float, float, float]] = {
    "idle": (0.000, 0.058, 0.472, 0.528),
    "flying": (0.472, 0.058, 1.000, 0.528),
    "speaking": (0.000, 0.562, 0.500, 0.946),
    "pointing": (0.500, 0.562, 1.000, 0.946),
}


def estimate_background_color(arr: np.ndarray) -> np.ndarray:
    """Estimate sheet background RGB from the four outer corners."""
    h, w, _ = arr.shape
    pad = max(8, min(h, w) // 40)
    samples = np.vstack([
        arr[:pad, :pad].reshape(-1, 3),
        arr[:pad, -pad:].reshape(-1, 3),
        arr[-pad:, :pad].reshape(-1, 3),
        arr[-pad:, -pad:].reshape(-1, 3),
    ])
    return np.median(samples, axis=0).astype(np.float32)


def remove_background_floodfill(
    crop: Image.Image,
    bg_rgb: np.ndarray,
    hard_tol: float = 13.0,
    soft_tol: float = 30.0,
    hole_tol: float = 0.0,
    min_hole_area: int = 80,
) -> Image.Image:
    """
    Remove uniform off-white background while preserving Aira's white dress,
    apron, lace, socks, and translucent pink/lavender wings.
    """
    rgb = np.array(crop.convert("RGB"), dtype=np.float32)
    h, w, _ = rgb.shape

    # Per-pixel color distance to the warm off-white sheet background.
    # Weighted slightly toward B channel because the background is distinctly
    # warmer/yellower (~245, 244, 239) than her pure-white/cool-lavender outfit.
    diff = rgb - bg_rgb[None, None, :]
    weights = np.array([1.0, 1.0, 1.25], dtype=np.float32)
    dist = np.sqrt(np.sum((diff * weights) ** 2, axis=2))

    # Candidate background mask (outer flood-fill seeded from borders).
    bg_candidate = dist <= hard_tol
    structure = np.ones((3, 3), dtype=bool)
    labeled, _ = ndimage.label(bg_candidate, structure=structure)

    # Identify all components touching any border of the crop.
    border_labels = set()
    border_labels.update(np.unique(labeled[0, :]).tolist())
    border_labels.update(np.unique(labeled[-1, :]).tolist())
    border_labels.update(np.unique(labeled[:, 0]).tolist())
    border_labels.update(np.unique(labeled[:, -1]).tolist())
    border_labels.discard(0)

    is_bg = np.isin(labeled, list(border_labels))

    # Clean up enclosed pockets of pure sheet background (e.g., gaps between
    # hair strands, arms, torso, ribbons, and legs) while leaving white fabric intact.
    hole_candidate = (dist <= hole_tol) & (~is_bg)
    hole_labeled, num_holes = ndimage.label(hole_candidate, structure=structure)
    if num_holes > 0:
        counts = np.bincount(hole_labeled.ravel())
        for label_id in range(1, num_holes + 1):
            if counts[label_id] < min_hole_area:
                continue
            ys, xs = np.where(hole_labeled == label_id)
            patch = rgb[ys, xs]
            # Sheet background has near-zero std and warm tint (R >= G > B).
            if float(patch.std()) < 3.2:
                mean_rgb = patch.mean(axis=0)
                if mean_rgb[0] - mean_rgb[2] >= 3.0:
                    is_bg[ys, xs] = True

    # Soft alpha matte along the background boundary band.
    fg_mask = ~is_bg
    near_bg = ndimage.binary_dilation(is_bg, iterations=2) & fg_mask
    alpha = np.where(is_bg, 0.0, 255.0).astype(np.float32)

    # Smooth transition for pixels adjacent to removed background.
    t = np.clip((dist - hard_tol) / max(1.0, (soft_tol - hard_tol)), 0.0, 1.0)
    alpha[near_bg] = t[near_bg] * 255.0

    # Slight 1-pixel anti-alias smoothing only on the outer rim.
    rim = ndimage.binary_dilation(is_bg, iterations=1) & fg_mask
    alpha_blur = ndimage.gaussian_filter(alpha, sigma=0.6)
    alpha[rim] = np.minimum(alpha[rim], alpha_blur[rim] * 1.1)

    # Keep only the main character component so static sparkle blobs don't carry halos.
    # (Dynamic glowing sparkles are animated inside AiraCharacter.tsx.)
    keep_binary = alpha > 24.0
    comp_labeled, num_comp = ndimage.label(keep_binary, structure=structure)
    if num_comp > 1:
        comp_sizes = np.bincount(comp_labeled.ravel())
        comp_sizes[0] = 0
        main_id = int(np.argmax(comp_sizes))
        keep_mask = comp_labeled == main_id
        # Allow a 1px soft feather around the character silhouette.
        keep_mask_dilated = ndimage.binary_dilation(keep_mask, iterations=1)
        alpha[~keep_mask_dilated] = 0.0

    # Color decontamination on semi-transparent rim pixels to avoid off-white halo.
    semi = (alpha > 1.0) & (alpha < 245.0)
    out_rgb = rgb.copy()
    if np.any(semi):
        a_norm = np.clip(alpha[semi] / 255.0, 0.12, 1.0)[:, None]
        fg_est = (rgb[semi] - bg_rgb[None, :] * (1.0 - a_norm)) / a_norm
        out_rgb[semi] = np.clip(fg_est, 0.0, 255.0)

    rgba = np.dstack([out_rgb.astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def remove_background_rembg(crop: Image.Image) -> Image.Image:
    """Optional higher-end background removal using rembg when available."""
    from rembg import remove  # type: ignore

    return remove(crop.convert("RGBA"))


def trim_and_pad(img: Image.Image, pad: int = 16, alpha_thresh: int = 12) -> Image.Image:
    """Trim fully transparent margins and add clean uniform padding."""
    arr = np.array(img)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > alpha_thresh)
    if len(ys) == 0:
        return img
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(arr.shape[0], int(ys.max()) + 1 + pad)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(arr.shape[1], int(xs.max()) + 1 + pad)
    return img.crop((x0, y0, x1, y1))


def slice_sheet(input_path: Path, output_dir: Path, use_rembg: bool = False) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(input_path).convert("RGB")
    w, h = sheet.size
    bg_rgb = estimate_background_color(np.array(sheet))

    manifest = {
        "source": input_path.name,
        "sheetSize": {"width": w, "height": h},
        "backgroundRgb": [round(float(c), 1) for c in bg_rgb],
        "method": "rembg" if use_rembg else "floodfill_matting",
        "poses": {},
    }

    for pose, (rx0, ry0, rx1, ry1) in DEFAULT_REGIONS.items():
        box = (int(round(rx0 * w)), int(round(ry0 * h)), int(round(rx1 * w)), int(round(ry1 * h)))
        crop = sheet.crop(box)

        if use_rembg:
            cutout = remove_background_rembg(crop)
        else:
            cutout = remove_background_floodfill(crop, bg_rgb)

        trimmed = trim_and_pad(cutout, pad=14)
        out_file = output_dir / f"{pose}.png"
        trimmed.save(out_file, format="PNG", optimize=True)

        manifest["poses"][pose] = {
            "file": f"/aira/{pose}.png",
            "width": trimmed.width,
            "height": trimmed.height,
            "sourceBox": {"x0": box[0], "y0": box[1], "x1": box[2], "y1": box[3]},
        }
        print(f"Saved {out_file} ({trimmed.width}x{trimmed.height})")

    manifest_path = output_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Saved {manifest_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Slice Aira 2x2 character sheet into transparent PNGs.")
    parser.add_argument("input", type=Path, help="Path to the 2D character asset sheet image.")
    parser.add_argument("--out", type=Path, default=Path("public/aira"), help="Output directory.")
    parser.add_argument("--use-rembg", action="store_true", help="Use rembg instead of Pillow/SciPy matting.")
    args = parser.parse_args()
    slice_sheet(args.input, args.out, use_rembg=args.use_rembg)


if __name__ == "__main__":
    main()
