import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM_DIR = path.join(DIR, "..", "platforms");

test("Xiaohongshu topics start through the native editor command", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "xiaohongshu.mjs"), "utf8");
  const start = source.indexOf("async function rebuildXhsTopics");
  const end = source.indexOf("async function ensureXhsOriginal", start);
  assert.ok(start >= 0 && end > start, "topic rebuild function must remain discoverable");
  const topicFlow = source.slice(start, end);
  const lifecycle = topicFlow.indexOf("activateXhsTopicLifecycle()");
  const nativeStart = topicFlow.indexOf("topicButton.click()");
  const explicitFocus = topicFlow.indexOf("editor.focus()", nativeStart);
  const bareQuery = topicFlow.indexOf("await cdp('Input.insertText', { text: queryTag })", explicitFocus);
  assert.ok(lifecycle >= 0 && lifecycle < nativeStart, "the hidden post-crash page must be activated before topic input");
  assert.match(source, /Page\.setWebLifecycleState', \{ state: 'active' \}/);
  assert.ok(nativeStart >= 0, "the platform topic command must insert the leading hash");
  assert.ok(explicitFocus > nativeStart, "the editor must be refocused after the native command");
  assert.ok(bareQuery > explicitFocus, "only the bare topic query may be inserted after refocus");
  assert.doesNotMatch(topicFlow, /Input\.insertText', \{ text: `#\$\{queryTag\}` \}/);
  assert.match(topicFlow, /rebuildAttempt<=3/, "candidate failures must retry the whole exact topic set with a finite bound");
  assert.match(topicFlow, /attempt < 12/, "each native suggestion request must get a bounded high-load wait window");
});

test("Xiaohongshu cover confirmation uses a trusted browser click", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "xiaohongshu.mjs"), "utf8");
  const start = source.indexOf("async function uploadXhsCover");
  const end = source.indexOf("async function mutateXiaohongshu", start);
  assert.ok(start >= 0 && end > start, "cover upload function must remain discoverable");
  const flow = source.slice(start, end);
  assert.match(flow, /\.upload-btn/, "the current cover editor's visible upload-image control must be recognized");
  assert.match(flow, /mode:'direct'/, "the current editor must allow direct use of its real image input");
  assert.match(flow, /skipped:true/, "the 3:4 chip is optional when the current editor does not expose crop ratios");
  assert.match(flow, /button\.id='vp2-xhs-cover-confirm'/, "the exact enabled dialog button must be exposed");
  assert.match(flow, /await click\(confirmed\.selector/, "cover confirmation must use Ego's trusted pointer click");
  assert.doesNotMatch(flow, /button\.click\(\); return \{ok:true\}/, "a framework-swallowed DOM click must not be treated as confirmation");
});

test("Douyin preserves committed topic entities while retrying a failed tail query", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "douyin.mjs"), "utf8");
  const cleanupStart = source.indexOf("async function removeDouyinTrailingTopicQuery");
  const cleanupEnd = source.indexOf("async function addDouyinTopic", cleanupStart);
  const addEnd = source.indexOf("async function recoverDouyinTopicPrefix", cleanupEnd);
  assert.ok(cleanupStart >= 0 && cleanupEnd > cleanupStart && addEnd > cleanupEnd);
  const cleanup = source.slice(cleanupStart, cleanupEnd);
  const add = source.slice(cleanupEnd, addEnd);
  assert.match(cleanup, /expected\.startsWith\(initial\)/, "cleanup must prove the visible tail belongs to the missing topic");
  assert.match(cleanup, /entitiesUnchanged/, "cleanup must verify existing topic entities were preserved");
  assert.match(source, /value\.startsWith\(expectedDescription\)/, "the first topic query must be isolated from a shared description text node");
  assert.match(add, /attempt<=3/, "suggestion lookup must use a finite retry bound");
  assert.match(add, /removeDouyinTrailingTopicQuery\(queryTag,committedBefore\)/, "a failed lookup must remove only its own plain query");
});

test("Ego task-space selection rejects a recycled id with another name", () => {
  const source = fs.readFileSync(path.join(DIR, "..", "ego", "core.mjs"), "utf8");
  const start = source.indexOf("async function selectTaskSpace");
  const end = source.indexOf("async function selectPlatformTab", start);
  assert.ok(start >= 0 && end > start, "task-space selector must remain discoverable");
  const selection = source.slice(start, end);
  assert.match(selection, /activeTaskSpace\.name !== taskName/);
  assert.match(selection, /reason: 'task_space_identity_mismatch'/);
  assert.match(selection, /activeTaskSpace = await useOrCreateTaskSpace\(taskName\)/);
});

test("Bilibili upload waits for a real input and performs one bounded route recovery", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  const start = source.indexOf("async function waitForBilibiliUploadEntry");
  const end = source.indexOf("async function waitBilibiliUploadCompletion", start);
  assert.ok(start >= 0 && end > start, "upload-entry recovery must remain discoverable");
  const recovery = source.slice(start, end);
  assert.match(recovery, /attempt<=24/, "entry discovery needs a finite wait bound");
  assert.match(recovery, /attempt===6&&navigationAttempts===0/, "only one delayed route recovery may be attempted");
  assert.match(recovery, /videoEvidence\.anyUploaded!==true/, "route recovery must not navigate away from an uploaded draft");
  assert.match(recovery, /gotoAndWait\(PLATFORM_URLS\.bilibili/, "the recovery must use the exact maintained upload URL");
  assert.match(recovery, /const guard=await armFinalPublishGuard\(\)/, "route recovery must re-arm the final-publish guard after navigation");
  assert.match(recovery, /B站定向恢复后无法重新挂载最终发布保护/, "a missing post-navigation guard must fail closed");
  assert.match(recovery, /await activateBilibiliUploadLifecycle\(\);\s*await wait\(2\)/, "the newly navigated upload page must be activated before its input is accepted");
  assert.match(recovery, /resumeBilibiliLocalDraftIfPresent/, "a restore banner must be resolved inside the same readiness loop");
  assert.match(recovery, /exposeBilibiliVideoInput/, "success still requires the platform's real file input");
  assert.doesNotMatch(recovery, /createElement\(['"]input['"]\)/, "the adapter must never create a fake upload input");
  assert.match(source, /\.bcc-upload-wrapper input\[type=file\]/, "the active uploader input must be scoped away from Bilibili's detached file inputs");
  assert.match(source, /async function waitForBilibiliUploadStart/, "file injection must have a bounded upload-start verifier");
  assert.match(source, /attempt<=20/, "a silent injection failure must stop quickly instead of consuming the full upload window");
});

test("Bilibili recognizes an exact saved-draft editor after the local filename disappears", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  assert.match(source, /savedDraftEdit/);
  assert.match(source, /searchParams\.get\('draftId'\)/);
  assert.match(source, /title===expectedTitle/);
  assert.match(source, /anyUploaded&&\(filenameVisible\|\|savedDraftEdit\)/);
});

test("Bilibili cover repair continues after a rejected tag and preserves the blocker", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  const start = source.indexOf("async function mutateBilibili");
  const end = source.indexOf("async function quarantineBilibili", start);
  assert.ok(start >= 0 && end > start, "Bilibili mutation function must remain discoverable");
  const mutation = source.slice(start, end);
  const tagFailure = mutation.indexOf("mutationBlockers.push(typedBlocker('PLATFORM_REJECTED_METADATA'");
  const coverRepair = mutation.indexOf("actions.cover=await uploadBilibiliCoverV2()");
  const finalReturn = mutation.indexOf("blocker:mutationBlockers[0]||null");
  assert.ok(tagFailure >= 0 && coverRepair > tagFailure, "cover repair must run after recording a tag rejection");
  assert.ok(finalReturn > coverRepair, "the original typed blocker must survive after independent cover repair");
  assert.doesNotMatch(mutation.slice(tagFailure, coverRepair), /return /, "tag rejection must not return before cover repair");
});

test("Bilibili cover strategy uploads a supplied cover or idempotently applies platform AI", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  assert.match(source, /bilibiliCoverStrategy/);
  assert.match(source, /async function ensureBilibiliPlatformAiCoverV2/);
  assert.match(source, /handleGenerateAiCover/);
  assert.match(source, /handleSelectAiCover/);
  assert.match(source, /aiCover\.list/);
  assert.match(source, /pic43/);
  assert.match(source, /coverComponent/);
  assert.match(source, /coverList/);
  assert.match(source, /hdslb\\\.com\\\/bfs\\\/archive/);
  assert.match(source, /requiresFreshUpload/);
  assert.doesNotMatch(source.slice(source.indexOf("async function ensureBilibiliPlatformAiCoverV2"), source.indexOf("async function mutateBilibili")), /template-list/, "saved-draft templates are not AI cover generation");
  assert.match(source, /source:'platform-ai'/);
  assert.match(source, /expectedReceipts\.cover/);

  const start = source.indexOf("async function mutateBilibili");
  const end = source.indexOf("async function quarantineBilibili", start);
  const mutation = source.slice(start, end);
  assert.match(mutation, /bilibiliCoverStrategy==='custom'/);
  assert.match(mutation, /uploadBilibiliCoverV2\(\)/);
  assert.match(mutation, /bilibiliCoverStrategy==='platform-ai'/);
  assert.match(mutation, /ensureBilibiliPlatformAiCoverV2\(\)/);
});

test("Kuaishou binds readiness to the remote snapshot and never invokes the submit endpoint", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "kuaishou.mjs"), "utf8");
  assert.match(source, /snapshot\/info/);
  assert.match(source, /snapshot\.fileName === kuaishouFileName/);
  assert.match(source, /snapshot\.photoStatus === 1/);
  assert.match(source, /snapshot\.fileId > 0/);
  assert.match(source, /snapshot\.mediaId/);
  assert.match(source, /resumeKuaishouDraftIfPresent/);
  assert.match(source, /继续编辑/);
  assert.match(source, /attempt < 180/, "upload completion must use a finite wait");
  assert.match(source, /CAPTION|kuaishouCaption/);
  assert.match(source, /所有人可见/);
  assert.match(source, /立即发布/);
  assert.doesNotMatch(source, /video\/pc\/submit/, "the adapter must not call Kuaishou's final submit API");
});

test("Kuaishou custom cover is verified by a stable remote cover identity", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "kuaishou.mjs"), "utf8");
  const start = source.indexOf("async function uploadKuaishouCover");
  const end = source.indexOf("async function mutateKuaishou", start);
  assert.ok(start >= 0 && end > start);
  const flow = source.slice(start, end);
  assert.match(flow, /上传封面/);
  assert.match(flow, /4:3/);
  assert.match(flow, /snapshot\.coverKey !== beforeSnapshot\.coverKey/);
  assert.match(flow, /afterCoverMediaId/);
  assert.match(flow, /afterCoverKey/);
  assert.match(flow, /stableReads < 3/, "the receipt must wait for the asynchronously changing cover key to stabilize");
  assert.match(source, /receipt\.afterCoverKey === snapshot\.coverKey/);
  assert.match(source, /repairDelayedKuaishouCoverReceipt/);
  assert.match(source, /snapshot\.coverMediaId === receipt\.afterCoverMediaId/);
  assert.match(source, /checkpointReceipts\(receipts\)/);
});

test("Kuaishou first-upload tutorial is completed through bounded real controls", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "kuaishou.mjs"), "utf8");
  const start = source.indexOf("async function dismissKuaishouTour");
  const end = source.indexOf("async function resumeKuaishouDraftIfPresent", start);
  assert.ok(start >= 0 && end > start);
  const flow = source.slice(start, end);
  assert.match(flow, /attempt < 6/);
  assert.match(flow, /下一步\|立刻体验\|完成\|知道了/);
  assert.match(flow, /await click\(target\.selector/);
});

test("Douyin upload performs one bounded route recovery from non-upload creator pages and re-arms the guard", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "douyin.mjs"), "utf8");
  const start = source.indexOf("async function waitForDouyinUploadEntry");
  const end = source.indexOf("async function uploadDouyin", start);
  assert.ok(start >= 0 && end > start, "Douyin upload-entry recovery must remain discoverable");
  const recovery = source.slice(start, end);
  assert.match(recovery, /attempt<=16/, "Douyin entry discovery needs a finite wait bound");
  assert.match(recovery, /navigationAttempts===0/, "only one bounded route recovery may be attempted");
  assert.match(recovery, /videoEvidence\.onEditorRoute!==true/, "route recovery must not navigate away from an active video editor");
  assert.match(recovery, /gotoAndWait\(PLATFORM_URLS\.douyin/, "route recovery must navigate to the maintained upload URL");
  assert.match(recovery, /const guard=await armFinalPublishGuard\(\)/, "route recovery must re-arm the final-publish guard");
  assert.match(recovery, /抖音定向恢复后无法重新挂载最终发布保护/, "a missing post-navigation guard must fail closed");
  assert.match(recovery, /exposeDouyinVideoInput/, "upload must use the platform's real file input");
  assert.doesNotMatch(recovery, /createElement\(['"]input['"]\)/, "Douyin adapter must never create a fake upload input");

  const coverStart = source.indexOf("async function uploadDouyinCoverSlot");
  const coverEnd = source.indexOf("async function repairDelayedDouyinCoverReceipt", coverStart);
  assert.ok(coverStart >= 0 && coverEnd > coverStart);
  const coverFlow = source.slice(coverStart, coverEnd);
  assert.match(coverFlow, /openedAfterClick/, "cover trigger must verify the cover dialog opened and support DOM fallback");
  assert.match(coverFlow, /==='上传封面'/, "cover dialog must activate the upload-cover tab when present");
});

test("Bilibili custom cover handles empty-slot entry and dual-ratio 16:9 sync confirmation", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  const start = source.indexOf("async function uploadBilibiliCoverV2");
  const end = source.indexOf("async function ensureBilibiliPlatformAiCoverV2", start);
  assert.ok(start >= 0 && end > start);
  const flow = source.slice(start, end);
  assert.match(flow, /添加封面\|更改封面\|更换封面\|封面设置\|上传封面/, "empty cover slots use 添加封面");
  assert.match(flow, /\.cover-empty-pill,\.cover-empty/, "fallback must cover the empty cover slot container");
  assert.match(flow, /scrollIntoView\(\{block:'center',inline:'center'\}\)/, "cover entry must scroll clear of the fixed top bar");
  assert.match(flow, /==='确认同步'/, "dual-ratio sync prompt must be confirmed when shown");
  assert.match(flow, /syncConfirmedCount/, "sync confirmation must be recorded in telemetry");
  assert.match(flow, /hdslb\\\.com\\\/bfs\\\/archive/, "CDN receipt check must accept hdslb archive URLs");
});

test("Xiaohongshu supports optional explicit prose body and new 编辑封面 / 完成 cover flow", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "xiaohongshu.mjs"), "utf8");
  assert.match(source, /const xhsDescription = String\(pkg\.xhsDescription \|\| ''\)\.trim\(\)/);
  assert.match(source, /if \(xhsDescription\)/, "explicit prose body must be inserted before topic entities");
  assert.match(source, /descriptionOk/, "explicit prose body must be verified in inspect");

  const coverStart = source.indexOf("async function uploadXhsCover");
  const coverEnd = source.indexOf("async function mutateXiaohongshu", coverStart);
  assert.ok(coverStart >= 0 && coverEnd > coverStart);
  const coverFlow = source.slice(coverStart, coverEnd);
  assert.match(coverFlow, /\.cover-edit-entry/, "the current 编辑封面 trigger must be preferred");
  assert.match(coverFlow, /\^\(确定\|确认\|完成\)\$/, "cover confirmation must support 确定, 确认, and 完成");
  assert.match(source, /xhs-publish-btn/, "closed Shadow DOM footer host must be recognized");
  assert.match(source, /async function publishPlatform/, "opt-in clean-reload publish flow must remain discoverable");
});

test("WeChat Channels supports unified 3:4 cover card and 编辑封面 dialog", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "wechat-channels.mjs"), "utf8");
  assert.match(source, /unifiedCover=/, "must detect unified single 3:4 cover layout");
  assert.match(source, /个人主页和分享卡片/, "must recognize unified cover card label");
  assert.match(source, /编辑封面/, "must match unified cover modal title");
  assert.match(source, /async function publishPlatform/, "opt-in clean-reload publish flow must remain discoverable");
});

test("Bilibili continues adding remaining tags when one tag fails and supports opt-in partial warning", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "bilibili.mjs"), "utf8");
  assert.match(source, /const rejectedTags=\[\]/, "must collect rejected tags without aborting remaining tags");
  assert.match(source, /if\(!committed\)rejectedTags\.push\(tag\)/, "must continue loop after a failed tag");
  assert.match(source, /bilibiliAllowPartialTags/, "must support explicit opt-in warning-only mode");
  assert.match(source, /async function publishPlatform/, "opt-in clean-reload publish flow must remain discoverable");
});

test("WeChat Channels treats an absent original checkbox on uploaded short videos as unavailable instead of blocking covers", () => {
  const source = fs.readFileSync(path.join(PLATFORM_DIR, "wechat-channels.mjs"), "utf8");
  assert.match(source, /originalUnavailable=Boolean\(uploaded&&!originalInput&&!\/声明原创\/\.test\(text\)\)/);
  assert.match(source, /unavailableOnPage:true/);
  assert.match(source, /if\(!result\.ok\|\|result\.skipped\)return result/);
  assert.match(source, /if\(!before\.gates\.original\.ok\)\{actions\.original=await ensureWechatOriginal\(\)/);
});

test("Ego platform tab selector prefers active upload or publish routes over generic home tabs", () => {
  const source = fs.readFileSync(path.join(DIR, "..", "ego", "core.mjs"), "utf8");
  const start = source.indexOf("async function selectPlatformTab");
  const end = source.indexOf("async function armFinalPublishGuard", start);
  assert.ok(start >= 0 && end > start);
  const flow = source.slice(start, end);
  assert.match(flow, /upload\|publish\|post\|create/);
});
