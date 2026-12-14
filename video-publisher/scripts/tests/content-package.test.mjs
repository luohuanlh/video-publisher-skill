import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  coverAssetsForPlatform,
  readPackage,
  validateBilibiliPackage,
  validateDouyinPackage,
  validateXiaohongshuPackage,
  validateKuaishouPackage,
} from "../lib/content-package.mjs";
import { defaultConfig, normalizeConfig } from "../lib/config.mjs";
import {
  DOUYIN_DURATION_CONTAINER_TOLERANCE_SECONDS,
  DOUYIN_MAX_DURATION_SECONDS,
  inspectMediaFile,
  KUAISHOU_MAX_DURATION_SECONDS,
  KUAISHOU_MAX_SIZE_BYTES,
  readIsoBmffDuration,
  validateMediaForPlatform,
} from "../lib/media.mjs";

async function withTempDir(callback) {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "video-publisher-package-test-"));
  try {
    await callback(root);
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
}

function pngHeader(width, height) {
  const buffer = Buffer.alloc(24);
  buffer[0] = 0x89;
  buffer.write("PNG", 1, "ascii");
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function box(type, payload) {
  const buffer = Buffer.alloc(8 + payload.length);
  buffer.writeUInt32BE(buffer.length, 0);
  buffer.write(type, 4, "ascii");
  payload.copy(buffer, 8);
  return buffer;
}

function mp4WithDuration(durationSeconds, timescale = 1000) {
  const payload = Buffer.alloc(20);
  payload[0] = 0;
  payload.writeUInt32BE(timescale, 12);
  payload.writeUInt32BE(Math.round(durationSeconds * timescale), 16);
  return Buffer.concat([box("ftyp", Buffer.alloc(4)), box("moov", box("mvhd", payload))]);
}

test("Douyin topics come from the package instead of account-specific defaults", async () => {
  await withTempDir(async root => {
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Generic video",
      douyinTopics: ["Automation", "Tutorial"],
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.deepEqual(pkg.douyinTopics, ["Automation", "Tutorial"]);
    assert.deepEqual(validateDouyinPackage(pkg), []);
  });
});

test("Bilibili automatic-tag allowlist is empty unless the package supplies it", async () => {
  await withTempDir(async root => {
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Generic video",
      bilibiliTags: ["Automation"],
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.deepEqual(pkg.bilibiliAllowedAutoTags, []);
  });
});

test("Bilibili cover strategy distinguishes custom upload from platform AI", async () => {
  await withTempDir(async root => {
    const coverPath = path.join(root, "cover-4x3.png");
    const customPackagePath = path.join(root, "custom.json");
    const aiPackagePath = path.join(root, "ai.json");
    await fs.promises.writeFile(coverPath, pngHeader(1440, 1080));
    await fs.promises.writeFile(customPackagePath, JSON.stringify({
      title: "Custom cover",
      bilibiliDescription: "Description",
      bilibiliTags: ["Cover"],
      bilibiliCoverStrategy: "custom",
      cover: { uploadCustomCover: true, horizontal4x3Path: coverPath },
    }));
    await fs.promises.writeFile(aiPackagePath, JSON.stringify({
      title: "AI cover",
      bilibiliDescription: "Description",
      bilibiliTags: ["Cover"],
      bilibiliCoverStrategy: "platform-ai",
      cover: { uploadCustomCover: false },
    }));

    const custom = readPackage(customPackagePath, { config: defaultConfig() });
    const ai = readPackage(aiPackagePath, { config: defaultConfig() });
    assert.equal(custom.bilibiliCoverStrategy, "custom");
    assert.equal(ai.bilibiliCoverStrategy, "platform-ai");
    assert.deepEqual(validateBilibiliPackage(custom), []);
    assert.deepEqual(validateBilibiliPackage(ai), []);
  });
});

test("Bilibili rejects contradictory or unknown cover strategies", async () => {
  await withTempDir(async root => {
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Invalid cover strategy",
      bilibiliDescription: "Description",
      bilibiliTags: ["Cover"],
      bilibiliCoverStrategy: "custom",
      cover: { uploadCustomCover: false },
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.match(validateBilibiliPackage(pkg).join("\n"), /custom.*uploadCustomCover/i);
  });
});

test("an existing cover asset needs only its file path and ratio", async () => {
  await withTempDir(async root => {
    const coverPath = path.join(root, "cover-3x4.png");
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(coverPath, pngHeader(1080, 1440));
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Generic video",
      xhsTopics: ["Automation"],
      cover: {
        uploadCustomCover: true,
        vertical3x4Path: coverPath,
      },
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.deepEqual(validateXiaohongshuPackage(pkg), []);
    assert.deepEqual(coverAssetsForPlatform(pkg, "xiaohongshu"), [
      { slot: "portrait", ratio: "3:4", path: coverPath },
    ]);
  });
});

test("Kuaishou composes one exact caption and maps a single 4:3 cover", async () => {
  await withTempDir(async root => {
    const coverPath = path.join(root, "kuaishou-cover-4x3.png");
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(coverPath, pngHeader(1440, 1080));
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Generic title",
      kuaishouTitle: "快手标题",
      kuaishouDescription: "快手正文",
      kuaishouTopics: ["AI工具", "自动化测试"],
      cover: { uploadCustomCover: true, horizontal4x3Path: coverPath },
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.equal(pkg.kuaishouCaption, "快手标题\n快手正文\n#AI工具 #自动化测试");
    assert.deepEqual(pkg.kuaishouTopics, ["AI工具", "自动化测试"]);
    assert.deepEqual(coverAssetsForPlatform(pkg, "kuaishou"), [
      { slot: "landscape", ratio: "4:3", path: coverPath },
    ]);
    assert.deepEqual(validateKuaishouPackage(pkg), []);
  });
});

test("Kuaishou enforces the verified caption, topic, duration, and size limits", async () => {
  await withTempDir(async root => {
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "快手限制",
      kuaishouDescription: "正文",
      kuaishouTopics: ["一", "二", "三", "四", "五"],
    }));
    const pkg = readPackage(packagePath, { config: defaultConfig() });
    assert.match(validateKuaishouPackage(pkg).join("\n"), /at most 4 topics/);
    const media = {
      exists: true,
      path: "/tmp/example.mp4",
      sizeBytes: KUAISHOU_MAX_SIZE_BYTES + 1,
      durationSeconds: KUAISHOU_MAX_DURATION_SECONDS + 0.001,
    };
    const errors = validateMediaForPlatform({ videoPath: media.path }, "kuaishou", media);
    assert.match(errors.join("\n"), /KUAISHOU_DURATION_LIMIT/);
    assert.match(errors.join("\n"), /KUAISHOU_SIZE_LIMIT/);
  });
});

test("account defaults fill only fields omitted from the package", async () => {
  await withTempDir(async root => {
    const packagePath = path.join(root, "package.json");
    await fs.promises.writeFile(packagePath, JSON.stringify({
      title: "Generic video",
      bilibiliTags: ["Tutorial"],
    }));
    const config = normalizeConfig({
      platforms: {
        douyin: { defaultTopics: ["Default topic"] },
        bilibili: { allowedAutoTags: ["Platform tag"] },
      },
    });
    const pkg = readPackage(packagePath, { config });
    assert.deepEqual(pkg.douyinTopics, ["Default topic"]);
    assert.deepEqual(pkg.bilibiliAllowedAutoTags, ["Platform tag"]);
  });
});

test("ISO BMFF duration parser reads mvhd without ffprobe", async () => {
  await withTempDir(async root => {
    const videoPath = path.join(root, "long.mp4");
    await fs.promises.writeFile(videoPath, mp4WithDuration(909.162));
    assert.equal(readIsoBmffDuration(videoPath), 909.162);
    const media = inspectMediaFile(videoPath);
    assert.equal(media.durationSource, "iso-bmff-mvhd");
    assert.equal(media.durationSeconds, 909.162);
  });
});

test("Douyin preflight accepts 15:00 container rounding and rejects longer media only for Douyin", async () => {
  await withTempDir(async root => {
    const acceptedPath = path.join(root, "accepted.mp4");
    const rejectedPath = path.join(root, "rejected.mp4");
    await fs.promises.writeFile(acceptedPath, mp4WithDuration(DOUYIN_MAX_DURATION_SECONDS + DOUYIN_DURATION_CONTAINER_TOLERANCE_SECONDS / 2));
    await fs.promises.writeFile(rejectedPath, mp4WithDuration(DOUYIN_MAX_DURATION_SECONDS + DOUYIN_DURATION_CONTAINER_TOLERANCE_SECONDS + 0.001));
    assert.deepEqual(validateMediaForPlatform({ videoPath: acceptedPath }, "douyin"), []);
    assert.match(validateMediaForPlatform({ videoPath: rejectedPath }, "douyin")[0], /DOUYIN_DURATION_LIMIT/);
    assert.deepEqual(validateMediaForPlatform({ videoPath: rejectedPath }, "xiaohongshu"), []);
  });
});

test("Xiaohongshu description stays empty by default unless xhsDescription is explicitly provided", async () => {
  await withTempDir(async root => {
    const defaultPkgPath = path.join(root, "default.json");
    const explicitPkgPath = path.join(root, "explicit.json");
    await fs.promises.writeFile(defaultPkgPath, JSON.stringify({
      title: "小红书短标题",
      description: "通用描述",
      xhsTopics: ["大理"],
    }));
    await fs.promises.writeFile(explicitPkgPath, JSON.stringify({
      title: "小红书短标题",
      description: "通用描述",
      xhsDescription: "小红书专属正文\n第二段",
      xhsTopics: ["大理"],
    }));
    const defaultPkg = readPackage(defaultPkgPath, { config: defaultConfig() });
    const explicitPkg = readPackage(explicitPkgPath, { config: defaultConfig() });
    assert.equal(defaultPkg.xhsDescription, "");
    assert.equal(explicitPkg.xhsDescription, "小红书专属正文\n第二段");
    assert.deepEqual(validateXiaohongshuPackage(defaultPkg), []);
    assert.deepEqual(validateXiaohongshuPackage(explicitPkg), []);
  });
});
