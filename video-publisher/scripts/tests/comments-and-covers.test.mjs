import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PLATFORM_COMMENT_LIMITS, splitCommentForPlatform } from "../post-comments.mjs";
import { getImageDimensions, ratioOk } from "../lib/content-package.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS_DIR = path.dirname(DIR);

test("splitCommentForPlatform leaves short comments untouched", () => {
  const text = "这是一条短评论。";
  for (const platform of Object.keys(PLATFORM_COMMENT_LIMITS)) {
    assert.deepEqual(splitCommentForPlatform(text, platform), [text]);
  }
});

test("splitCommentForPlatform keeps every chunk strictly inside verified limits", () => {
  const paras = Array.from({ length: 12 }, (_, idx) => `第${idx + 1}段。` + "颜料层层堆叠构建角色形态，并随着动作不断延伸。".repeat(4));
  const fullText = paras.join("\n\n");
  assert.ok(fullText.length > 1000);

  for (const [platform, spec] of Object.entries(PLATFORM_COMMENT_LIMITS)) {
    const chunks = splitCommentForPlatform(fullText, platform);
    assert.ok(chunks.length >= 1);
    for (const chunk of chunks) {
      assert.ok(
        chunk.length <= spec.maxChars,
        `${platform} chunk length ${chunk.length} exceeded ${spec.maxChars}`,
      );
    }
    if (chunks.length > 1) {
      assert.match(chunks[0], /（1\/\d+，接下条）$/);
      assert.match(chunks.at(-1), /（\d+\/\d+，接上条）/);
    }
  }
});

test("post-comments CLI refuses live posting without --confirm-post", () => {
  const run = spawnSync(
    process.execPath,
    [path.join(SCRIPTS_DIR, "post-comments.mjs"), "--text", "hello", "--targets", "bilibili"],
    { encoding: "utf8" },
  );
  assert.equal(run.status, 1);
  assert.match(run.stderr, /--confirm-post/);
});

test("prepare-covers produces exact 3:4, 4:3, and preview sheet without altering source", async () => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "vp-cover-test-"));
  try {
    const src = path.join(root, "source.png");
    const outDir = path.join(root, "out");
    const py = spawnSync("python3", ["-c", `
from PIL import Image
Image.new("RGB", (1024, 1536), (40, 80, 140)).save(${JSON.stringify(src)})
`], { encoding: "utf8" });
    assert.equal(py.status, 0, py.stderr);
    const beforeBytes = await fs.promises.readFile(src);

    const run = spawnSync(
      process.execPath,
      [path.join(SCRIPTS_DIR, "prepare-covers.mjs"), "--input", src, "--out-dir", outDir, "--align", "top", "--prefix", "demo"],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    const payload = JSON.parse(run.stdout);
    assert.equal(payload.ok, true);
    assert.ok(ratioOk(getImageDimensions(payload.vertical3x4Path), "3:4"));
    assert.ok(ratioOk(getImageDimensions(payload.horizontal4x3Path), "4:3"));
    assert.equal(getImageDimensions(payload.vertical3x4Path).width, 1080);
    assert.equal(getImageDimensions(payload.horizontal4x3Path).width, 1440);
    assert.equal(fs.existsSync(payload.previewSheetPath), true);
    assert.deepEqual(await fs.promises.readFile(src), beforeBytes);
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});
