#!/usr/bin/env node
/**
 * Non-destructive cover cropper for video-publisher.
 * Produces 3:4 (1080x1440), 4:3 (1440x1080), and a single labeled preview sheet.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ALLOWED_ALIGNS = new Set(["top", "center", "bottom"]);
const ALLOWED_FORMATS = new Set(["png", "jpg"]);

function usage() {
  return [
    "Usage:",
    "  node scripts/prepare-covers.mjs --input <image> --out-dir <dir> [--align top|center|bottom] [--prefix <name>] [--format png|jpg]",
    "",
    "Outputs (non-destructive; never modifies --input):",
    "  <prefix>_3x4.<ext>    1080x1440 (Xiaohongshu, Douyin portrait, WeChat Channels, YouTube thumbnail)",
    "  <prefix>_4x3.<ext>    1440x1080 (Bilibili, Douyin landscape, Kuaishou, legacy WeChat share card)",
    "  <prefix>_preview.jpg  Combined contact sheet (Original | 3:4 | 4:3) for single-image review",
  ].join("\n");
}

function parseCli(argv) {
  const options = {
    input: "",
    outDir: "",
    align: "top",
    prefix: "",
    format: "png",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--input" || arg === "-i") options.input = argv[++i] || "";
    else if (arg === "--out-dir" || arg === "-o") options.outDir = argv[++i] || "";
    else if (arg === "--align") options.align = String(argv[++i] || "").toLowerCase();
    else if (arg === "--prefix") options.prefix = argv[++i] || "";
    else if (arg === "--format") options.format = String(argv[++i] || "").toLowerCase();
    else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

const PY_CROPPER = String.raw`
import json
import os
import sys
from PIL import Image, ImageDraw, ImageOps

cfg = json.loads(sys.stdin.read())
src_path = cfg["input"]
out_dir = cfg["outDir"]
align = cfg["align"]
prefix = cfg["prefix"]
fmt = cfg["format"]
ext = "jpg" if fmt == "jpg" else "png"
anchor_y = {"top": 0.0, "center": 0.5, "bottom": 1.0}[align]

os.makedirs(out_dir, exist_ok=True)
img = ImageOps.exif_transpose(Image.open(src_path))
if img.mode not in ("RGB", "RGBA"):
    img = img.convert("RGB")
rgb = img.convert("RGB") if fmt == "jpg" else img
src_w, src_h = rgb.size

def crop_to(image, target_w, target_h, y_anchor):
    iw, ih = image.size
    target_ratio = target_w / target_h
    cur_ratio = iw / ih
    if cur_ratio > target_ratio:
        crop_h = ih
        crop_w = max(1, round(ih * target_ratio))
        left = (iw - crop_w) // 2
        top = 0
    else:
        crop_w = iw
        crop_h = max(1, round(iw / target_ratio))
        left = 0
        top = round((ih - crop_h) * y_anchor)
    box = (left, top, left + crop_w, top + crop_h)
    return image.crop(box).resize((target_w, target_h), Image.Resampling.LANCZOS), box

c34, box34 = crop_to(rgb, 1080, 1440, anchor_y)
c43, box43 = crop_to(rgb, 1440, 1080, anchor_y)

out_3x4 = os.path.abspath(os.path.join(out_dir, f"{prefix}_3x4.{ext}"))
out_4x3 = os.path.abspath(os.path.join(out_dir, f"{prefix}_4x3.{ext}"))
out_preview = os.path.abspath(os.path.join(out_dir, f"{prefix}_preview.jpg"))

for target in (out_3x4, out_4x3, out_preview):
    if os.path.abspath(target) == os.path.abspath(src_path):
        raise RuntimeError(f"Refusing to overwrite source image: {target}")

save_kwargs = {"quality": 95, "optimize": True} if fmt == "jpg" else {"optimize": True}
pil_fmt = "JPEG" if fmt == "jpg" else "PNG"
c34.save(out_3x4, format=pil_fmt, **save_kwargs)
c43.save(out_4x3, format=pil_fmt, **save_kwargs)

# Build a single labeled side-by-side preview sheet so visual QA only reads 1 image
panel_h = 540
pad = 28
header_h = 48
tiles = [
    ("Original " + f"{src_w}x{src_h}", img.convert("RGB")),
    (f"3:4 1080x1440 ({align})", c34.convert("RGB")),
    (f"4:3 1440x1080 ({align})", c43.convert("RGB")),
]
resized = []
for label, tile in tiles:
    tw, th = tile.size
    nw = max(1, round(tw * (panel_h / th)))
    resized.append((label, tile.resize((nw, panel_h), Image.Resampling.LANCZOS)))

sheet_w = pad + sum(t.size[0] + pad for _, t in resized)
sheet_h = header_h + panel_h + pad
sheet = Image.new("RGB", (sheet_w, sheet_h), (24, 24, 28))
draw = ImageDraw.Draw(sheet)
x = pad
for label, tile in resized:
    draw.text((x, 16), label, fill=(240, 240, 245))
    sheet.paste(tile, (x, header_h))
    x += tile.size[0] + pad
sheet.save(out_preview, format="JPEG", quality=88, optimize=True)

print(json.dumps({
    "ok": True,
    "input": os.path.abspath(src_path),
    "sourceDimensions": {"width": src_w, "height": src_h},
    "align": align,
    "vertical3x4Path": out_3x4,
    "horizontal4x3Path": out_4x3,
    "previewSheetPath": out_preview,
    "crops": {
        "3x4": {"width": 1080, "height": 1440, "box": list(box34), "bytes": os.path.getsize(out_3x4)},
        "4x3": {"width": 1440, "height": 1080, "box": list(box43), "bytes": os.path.getsize(out_4x3)},
        "preview": {"width": sheet_w, "height": sheet_h, "bytes": os.path.getsize(out_preview)},
    },
}, ensure_ascii=False))
`;

function main() {
  const cli = parseCli(process.argv.slice(2));
  if (cli.help || (!cli.input && !cli.outDir)) {
    console.log(usage());
    return;
  }
  if (!cli.input || !cli.outDir) {
    throw new Error("Both --input and --out-dir are required.\n" + usage());
  }
  if (!ALLOWED_ALIGNS.has(cli.align)) {
    throw new Error(`--align must be top, center, or bottom (got ${cli.align})`);
  }
  if (!ALLOWED_FORMATS.has(cli.format)) {
    throw new Error(`--format must be png or jpg (got ${cli.format})`);
  }
  const inputPath = path.resolve(cli.input);
  if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) {
    throw new Error(`Input image not found: ${inputPath}`);
  }
  const outDir = path.resolve(cli.outDir);
  const baseName = path.basename(inputPath, path.extname(inputPath));
  const prefix = (cli.prefix || baseName).replace(/[\\/\s]+/g, "_");

  const result = spawnSync("python3", ["-c", PY_CROPPER], {
    input: JSON.stringify({ input: inputPath, outDir, align: cli.align, prefix, format: cli.format }),
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || `python3 exited with code ${result.status}`);
  }
  console.log(JSON.stringify(JSON.parse(result.stdout.trim()), null, 2));
}

try {
  main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }, null, 2));
  process.exitCode = 1;
}
