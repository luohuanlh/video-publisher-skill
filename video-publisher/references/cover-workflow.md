# Existing Cover Upload Contract

Use this file only when the user explicitly asks to upload cover files that already exist. This Skill does not create, generate, redesign, or edit cover artwork.

## Package Fields

Only include the ratios required by the selected platforms. Recommended dimensions are 1080 × 1440 for 3:4 and 1440 × 1080 for 4:3.

```json
{
  "cover": {
    "uploadCustomCover": true,
    "vertical3x4Path": "/absolute/path/cover-3x4.png",
    "horizontal4x3Path": "/absolute/path/cover-4x3.png"
  }
}
```

`uploadCustomCover` must be explicitly true. Merely providing paths does not authorize upload.

Mapping:

```text
Xiaohongshu: vertical 3:4
Douyin: vertical 3:4 and horizontal 4:3
Bilibili: horizontal 4:3
WeChat Channels: vertical 3:4 and horizontal 4:3
Kuaishou: horizontal 4:3
```

Run `scripts/check-package.mjs` for every selected platform before opening creator pages.

## Receipt State Machine

For each mapped slot:

1. Record main-page cover URL(s) before opening the editor.
2. Open the platform’s real cover editor.
3. Upload the mapped asset through the editor’s existing image input.
4. Complete the platform-specific crop/save flow.
5. Wait for processing text to end and the editor to close.
6. Read the accepted main-page cover URL/card.
7. Persist `assetPath`, ratio, before URLs, and accepted URL.
8. Require the independent verify phase to find that receipt again.

Never treat `uploadFile` success, a modal canvas, or an intermediate preview as acceptance.

## Platform Evidence

```text
Xiaohongshu: 3:4 asset; accepted main preview commonly uses ros-preview.xhscdn.com.
Douyin: both main cover cards must have distinct accepted URLs.
Bilibili: editor must close; accepted main `.cover-img` uses archive.biliimg.com or biliimg.com.
WeChat Channels: both the personal-profile 3:4 and share-card 4:3 URLs must change, each editor must close, and both accepted URLs must survive an independent verify process. Ignore data-URL crop previews and phone-preview mirrors.
Kuaishou: select `上传封面`, choose 4:3, and confirm. The main page may expose only a new blob URL, so persist the server snapshot's changed `coverKey` as the primary receipt and `coverMediaId` as supporting evidence. Wait for three stable `coverKey` reads because it may advance again after the dialog closes.
```

Existing-cover upload operations remain in the single UI queue.

## Bilibili Platform AI Fallback

This is separate from existing-file upload. Use it only when the package explicitly sets:

```json
{
  "bilibiliCoverStrategy": "platform-ai",
  "cover": { "uploadCustomCover": false }
}
```

The Bilibili adapter invokes the exact `.cover` component's native `handleGenerateAiCover` method while the freshly uploaded local `File` still exists. Wait for `aiCover.list` to contain a result with both 4:3 and 16:9 URLs, apply it through the same component's `handleSelectAiCover`, and require the exact generated URL in the live cover store/main card. Native AI results currently use `i0.hdslb.com/bfs/archive/`; existing-file receipts may use `biliimg.com` / `archive.biliimg.com`. Persist that URL as a receipt with `source: "platform-ai"`; a later verify must find the same URL before the cover gate passes. Do not treat the trigger, synthetic progress, an empty `task_id=0`, or a modal preview as success.

A saved-draft editor has no local `File`, so Bilibili's native `manualStartAiCover` cannot create a task there. Return an explicit fresh-upload requirement; do not substitute the cover-studio template because that is not AI generation.

When a local cover is supplied, require `bilibiliCoverStrategy: "custom"` and the existing 4:3 receipt flow. An invalid supplied file is a typed asset blocker, never permission to switch to platform AI.
