# Kuaishou Adapter Contract

Read `platform-common.md` and `ego-browser-workflow.md` first.

## Package And Limits

Kuaishou has one `作品描述` editor rather than separate title and body fields. Build the exact caption as:

```text
kuaishouTitle
kuaishouDescription
#topic1 #topic2
```

Use `kuaishouTopics` in package order. The verified limits are 500 caption characters and at most four topics. The creator-page configuration reports a maximum duration of 3600 seconds, maximum size of 13,958,643,711 bytes (displayed as 12GB), and a 15MB cover limit.

## Remote Draft Identity

The upload page auto-saves an account-wide unpublished snapshot. Read it without publishing:

```text
POST /rest/cp/works/v2/video/pc/snapshot/info
```

Require all of the following before treating video upload as complete:

```text
result = 1
positive fileId
fileName equals the local source basename
photoStatus = 1
non-empty mediaId
positive videoDuration
```

The snapshot caption encodes line breaks with `<div>` elements. Convert those elements back to newlines before exact comparison. Never persist or expose `fileToken`, signed URLs, cookies, or request signatures in evidence.

The landing page may show `还有上次未发布的视频，是否继续编辑？`. `继续编辑` is safe only when snapshot `fileName` matches and its caption is empty or exactly the package caption. A different filename or non-empty caption is a foreign draft; do not click `放弃` automatically.

## Upload And Editor Recovery

Use the page's existing video input accepting `video/*` and common extensions. File injection is only an action receipt. Poll the remote snapshot until the target filename and complete upload fields are stable. Preserve the shared `already_ready`, `resume_existing`, and `injected` action modes.

The first real upload may open a four-step React Joyride tutorial. Complete only its bounded `下一步` and final `立刻体验` controls, then verify the alert dialog is gone. Treat any missing step control as selector drift.

Fill the visible description contenteditable through real focus, full selection, Backspace, and one CDP `Input.insertText` call. Verify both the visible editor and the independently re-read server caption. Topics remain plain hashtag text; they are not Douyin-style mention entities.

## Settings And Declarations

Require `所有人可见` and `立即发布`. Use idempotent radio ensures and verify the checked inputs afterward.

The tested `作者声明` options are disclosure labels such as `内容为AI生成`, `演绎情节，仅供娱乐`, `个人观点，仅供参考`, and `素材来源于网络`. There is no generic original declaration in this editor. Leave the field unset unless a future explicit package option defines a truthful disclosure; do not route Kuaishou through the shared original-rights mutation gate.

## Custom Cover

When enabled, map one horizontal 4:3 asset:

1. Open the main `封面设置` card.
2. Select `上传封面`.
3. Upload through the existing image input.
4. Select 4:3 and click the scoped `确认` control.
5. Wait for the cover modal to close.
6. Re-read `snapshot/info` until a changed `coverKey` remains identical for three consecutive reads.
7. Persist `assetPath`, ratio, before/after `coverKey`, supporting `coverMediaId`, and the accepted main-card URL.

`coverMediaId` may remain unchanged across a real custom upload, while `coverKey` can advance once more after the modal closes. A delayed receipt may update to the newer key only when the exact asset and ratio still match, the new key differs from both recorded before/after keys, `coverCropped` is true, and the accepted `coverMediaId` is unchanged. Otherwise upload the explicit asset again or block.

## Required Gates

```text
authenticated
remote snapshot belongs to the target filename
video upload is server-complete
exact combined caption
the exact requested plain hashtags, without extras or duplicates
public visibility and immediate timing
platform-default cover or exact custom-cover receipt
no tutorial, modal, dropdown, or other blocking dialog
visible enabled 发布 control
final publish not clicked
```

## Live-Test Boundary

On 2026-08-22, a logged-in account uploaded a fresh 1.22MB, 3-second MP4 with two topics and a supplied 1200×900 cover. Cancel plus `继续编辑` restored the same server `fileId`, filename, caption, media, duration, and custom cover. After repairing the two-stage cover-key timing, a second cold-start production job reached `READY` on its first run. Three consecutive reruns contained only `inspect` and `verify`, with no upload or UI mutation. The page guard was version 2, armed with zero attempts; no final `发布` control was clicked. The companion DSH saver independently returned the same remote `fileId` after verifying page and snapshot evidence.
