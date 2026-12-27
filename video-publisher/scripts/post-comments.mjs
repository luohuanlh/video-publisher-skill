#!/usr/bin/env node
/**
 * Multi-platform first-comment poster with verified platform limits and
 * paragraph-safe auto-splitting.
 *
 * Usage:
 *   node scripts/post-comments.mjs --text-file <abs.txt> --targets x,youtube,bilibili,douyin,xiaohongshu,wechat_channels --dry-run
 *   node scripts/post-comments.mjs --text-file <abs.txt> --targets bilibili,douyin --bili-url <url> --douyin-url <url> --confirm-post
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const PLATFORM_COMMENT_LIMITS = Object.freeze({
  x: Object.freeze({ maxChars: 25_000, safeChars: 24_500 }),
  youtube: Object.freeze({ maxChars: 10_000, safeChars: 9_800 }),
  wechat_channels: Object.freeze({ maxChars: 2_000, safeChars: 1_900 }),
  bilibili: Object.freeze({ maxChars: 1_000, safeChars: 940 }),
  douyin: Object.freeze({ maxChars: 500, safeChars: 450 }),
  xiaohongshu: Object.freeze({ maxChars: 300, safeChars: 270 }),
});

const SUPPORTED_PLATFORMS = Object.keys(PLATFORM_COMMENT_LIMITS);
const RESULT_PREFIX = "VP_COMMENT_RESULT:";

function normalizeLineEndings(text) {
  return String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

function splitLongPiece(piece, maxLen) {
  if (piece.length <= maxLen) return [piece];
  const out = [];
  let remaining = piece;
  while (remaining.length > maxLen) {
    const window = remaining.slice(0, maxLen);
    let cut = Math.max(
      window.lastIndexOf("\n"),
      window.lastIndexOf("。"),
      window.lastIndexOf("！"),
      window.lastIndexOf("？"),
      window.lastIndexOf("；"),
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? "),
    );
    if (cut < Math.floor(maxLen * 0.45)) cut = maxLen;
    else cut += 1;
    const chunk = remaining.slice(0, cut).trim();
    if (chunk) out.push(chunk);
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining.trim()) out.push(remaining.trim());
  return out;
}

function formatChunkLabel(index, total) {
  if (index === 0) return { prefix: "", suffix: `\n（1/${total}，接下条）` };
  if (index === total - 1) return { prefix: `（${total}/${total}，接上条）\n`, suffix: "" };
  return { prefix: `（${index + 1}/${total}，接上条）\n`, suffix: "\n（接下条）" };
}

/**
 * Split comment text to fit strictly within the platform's verified character cap.
 * If text already fits, returns [text] verbatim with no numbering markers.
 */
export function splitCommentForPlatform(rawText, platform, override = {}) {
  const spec = PLATFORM_COMMENT_LIMITS[platform];
  if (!spec) throw new Error(`Unsupported comment platform: ${platform}`);
  const maxChars = override.maxChars ?? spec.maxChars;
  const safeChars = Math.min(override.safeChars ?? spec.safeChars, maxChars);
  const text = normalizeLineEndings(rawText);
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  // Reserve room for continuation labels so labeled chunks never cross maxChars.
  const labelReserve = 18;
  const bodyLimit = Math.max(20, Math.min(safeChars, maxChars - labelReserve));
  const rawParas = text.split(/\n{2,}/).map(part => part.trim()).filter(Boolean);
  const atoms = [];
  for (const para of rawParas) {
    if (para.length <= bodyLimit) {
      atoms.push(para);
    } else {
      const lines = para.split(/\n/).map(line => line.trim()).filter(Boolean);
      for (const line of lines) {
        atoms.push(...splitLongPiece(line, bodyLimit));
      }
    }
  }

  const rawChunks = [];
  let current = "";
  for (const atom of atoms) {
    const candidate = current ? `${current}\n\n${atom}` : atom;
    if (candidate.length > bodyLimit && current) {
      rawChunks.push(current);
      current = atom;
    } else {
      current = candidate;
    }
  }
  if (current) rawChunks.push(current);
  if (rawChunks.length === 1) return rawChunks;

  const total = rawChunks.length;
  return rawChunks.map((body, idx) => {
    const { prefix, suffix } = formatChunkLabel(idx, total);
    const labeled = `${prefix}${body}${suffix}`;
    if (labeled.length <= maxChars) return labeled;
    const trimmed = body.slice(0, Math.max(1, maxChars - prefix.length - suffix.length));
    return `${prefix}${trimmed}${suffix}`;
  });
}

function usage() {
  return [
    "Usage:",
    "  node scripts/post-comments.mjs --text-file <abs.txt> --targets <csv> --dry-run",
    "  node scripts/post-comments.mjs --text-file <abs.txt> --targets <csv> --confirm-post [options]",
    "",
    "Options:",
    "  --text-file <path>              UTF-8 file with exact comment body",
    "  --text <string>                 Inline comment body",
    "  --targets <csv>                 x,youtube,bilibili,douyin,xiaohongshu,wechat_channels",
    "  --platform <name>               Repeatable platform selector",
    "  --title-needle <str>            Fallback needle to locate post in profile/comment manager",
    "  --x-url <url>                   X post URL",
    "  --x-handle <handle>             X handle without @ (default: lishaoyao)",
    "  --yt-video-id <id>              YouTube 11-char video ID (or full URL)",
    "  --pin                           Attempt to pin YouTube comment",
    "  --bili-url <url>                Bilibili video URL (e.g. https://www.bilibili.com/video/BV.../)",
    "  --douyin-url <url>              Douyin video URL (or leave empty to open /user/self + --title-needle)",
    "  --xhs-url <url>                 Xiaohongshu URL (must include xsec_token, or provide --xhs-profile-url)",
    "  --xhs-profile-url <url>         Xiaohongshu profile URL to click note matching --title-needle",
    "  --wechat-title-needle <str>     WeChat Channels video title needle in 评论管理",
    "  --space-id <num>                Reuse a single Ego task space id (single-target runs)",
    "  --space-map <json>              JSON map of platform -> numeric Ego task space id",
    "  --keep-space                    Do not close newly created Ego task spaces",
    "  --dry-run                       Print exact split chunks without opening Ego Lite",
    "  --confirm-post                  Required to actually post comments",
  ].join("\n");
}

function parseCli(argv) {
  const options = {
    text: "",
    textFile: "",
    targets: [],
    titleNeedle: "",
    xUrl: "",
    xHandle: "lishaoyao",
    ytVideoId: "",
    pin: false,
    biliUrl: "",
    douyinUrl: "",
    xhsUrl: "",
    xhsProfileUrl: "",
    wechatTitleNeedle: "",
    spaceId: "",
    spaceMap: {},
    keepSpace: false,
    dryRun: false,
    confirmPost: false,
    timeoutMs: 8 * 60 * 1000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--help" || flag === "-h") { options.help = true; continue; }
    if (flag === "--dry-run") { options.dryRun = true; continue; }
    if (flag === "--confirm-post") { options.confirmPost = true; continue; }
    if (flag === "--pin") { options.pin = true; continue; }
    if (flag === "--keep-space") { options.keepSpace = true; continue; }
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${flag} requires a value`);
      return argv[++i];
    };
    if (flag === "--text") options.text = val();
    else if (flag === "--text-file") options.textFile = val();
    else if (flag === "--targets") options.targets.push(...val().split(",").map(s => s.trim()).filter(Boolean));
    else if (flag === "--platform") options.targets.push(val().trim());
    else if (flag === "--title-needle") options.titleNeedle = val();
    else if (flag === "--x-url") options.xUrl = val();
    else if (flag === "--x-handle") options.xHandle = val().replace(/^@+/, "");
    else if (flag === "--yt-video-id") {
      const raw = val();
      const match = raw.match(/(?:shorts\/|youtu\.be\/|v=)([A-Za-z0-9_-]{11})/);
      options.ytVideoId = match ? match[1] : raw;
    } else if (flag === "--bili-url") options.biliUrl = val();
    else if (flag === "--douyin-url") options.douyinUrl = val();
    else if (flag === "--xhs-url") options.xhsUrl = val();
    else if (flag === "--xhs-profile-url") options.xhsProfileUrl = val();
    else if (flag === "--wechat-title-needle") options.wechatTitleNeedle = val();
    else if (flag === "--space-id") options.spaceId = val();
    else if (flag === "--space-map") options.spaceMap = JSON.parse(val());
    else if (flag === "--timeout-ms") options.timeoutMs = Number(val());
    else throw new Error(`Unknown option: ${flag}`);
  }
  options.targets = [...new Set(options.targets.map(item => item.toLowerCase()))];
  return options;
}

export function buildEgoScript(config) {
  return `
const CONFIG = ${JSON.stringify(config)};
const results = {};

async function openSpace(platform) {
  const mapped = CONFIG.spaceMap?.[platform] ?? (CONFIG.targets.length === 1 && CONFIG.spaceId ? CONFIG.spaceId : undefined);
  if (mapped !== undefined && mapped !== "") {
    return { task: await taskSpace(Number(mapped)), created: false };
  }
  return { task: await createTaskSpace("vp comment " + platform), created: true };
}

async function pickPage(task, hostRegex) {
  const pages = await task.pages();
  for (const item of pages) {
    const label = typeof item === "string" ? item : item?.label;
    if (!label) continue;
    const p = task.page(label);
    const url = await p.url().catch(() => "");
    if (hostRegex.test(url)) return p;
  }
  return pages.length ? task.page(typeof pages[0] === "string" ? pages[0] : pages[0].label) : await task.newPage();
}

async function postX(page, chunks) {
  if (!CONFIG.xUrl) return { ok: false, status: "MISSING_URL", error: "Missing --x-url" };
  const handle = CONFIG.xHandle || "lishaoyao";
  const replyUrls = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const text = chunks[i];
    await page.goto(CONFIG.xUrl, { timeout: 30000 });
    await page.waitForTimeout(3500);
    let mode = await page.evaluate(() => {
      const legacy = [...document.querySelectorAll('div[data-testid="tweetTextarea_0"]')].find(el => el.offsetParent !== null);
      if (legacy) { legacy.setAttribute("data-vp-x-ta", "1"); return "legacy"; }
      const ta = [...document.querySelectorAll("textarea")].find(el => el.offsetParent !== null);
      if (ta) { ta.setAttribute("data-vp-x-ta", "1"); return "textarea"; }
      return "";
    });
    if (!mode) {
      const clicked = await page.evaluate(() => {
        const trigger = document.querySelector('[data-testid="reply"]')
          || [...document.querySelectorAll("button")].find(b => /回复|Reply/i.test(b.getAttribute("aria-label") || "") && b.offsetParent !== null);
        if (trigger) { trigger.click(); return true; }
        return false;
      });
      if (!clicked) return { ok: false, status: "SELECTOR_DRIFT", error: "X reply trigger not found" };
      await page.waitForTimeout(1500);
      mode = await page.evaluate(() => {
        const legacy = document.querySelector('[role="dialog"] div[data-testid="tweetTextarea_0"]');
        if (legacy) { legacy.setAttribute("data-vp-x-ta", "1"); return "legacy"; }
        const ta = document.querySelector('[role="dialog"] textarea');
        if (ta) { ta.setAttribute("data-vp-x-ta", "1"); return "textarea"; }
        return "";
      });
    }
    if (!mode) return { ok: false, status: "SELECTOR_DRIFT", error: "X reply editor not found" };
    await page.click('loc=css:[data-vp-x-ta="1"]', { label: "focus X reply box" });
    await page.waitForTimeout(300);
    if (mode === "textarea") await page.fill('loc=css:[data-vp-x-ta="1"]', text);
    else await page.keyboard.paste(text);
    await page.waitForTimeout(500);
    const submit = await page.evaluate(() => {
      const ta = document.querySelector('[data-vp-x-ta="1"]');
      const scope = ta?.closest('[role="dialog"]') || document;
      const btn = scope.querySelector('button[data-testid="tweetButtonInline"], button[data-testid="tweetButton"]')
        || [...scope.querySelectorAll("button")].filter(b => /^(回复|Reply|发帖|Post)$/i.test((b.innerText || "").trim()) && b.offsetParent !== null).pop();
      if (!btn) return { found: false };
      btn.setAttribute("data-vp-x-submit", "1");
      return { found: true, disabled: Boolean(btn.disabled || btn.getAttribute("aria-disabled") === "true" || btn.hasAttribute("disabled")) };
    });
    if (!submit.found || submit.disabled) return { ok: false, status: "ACTION_FAILED", error: "X reply button unavailable", submit };
    await page.click('loc=css:button[data-vp-x-submit="1"]', { label: "submit X reply" });
    await page.waitForTimeout(4500);
    await page.goto(CONFIG.xUrl, { timeout: 30000 });
    await page.waitForTimeout(3500);
    const needle = text.slice(0, 12);
    const url = await page.evaluate(({ h, postUrl, needle }) => {
      const re = new RegExp("/" + h + "/status/\\\\d+$", "i");
      for (const a of document.querySelectorAll('a[href*="/' + h + '/status/"]')) {
        if (re.test(a.href) && a.href !== postUrl) {
          const box = a.closest("article") || a.parentElement?.parentElement?.parentElement?.parentElement;
          if (box && (box.innerText || "").includes(needle)) return a.href;
        }
      }
      return "";
    }, { h: handle, postUrl: CONFIG.xUrl, needle });
    if (url) replyUrls.push(url);
  }
  return { ok: replyUrls.length === chunks.length, posted: replyUrls.length, total: chunks.length, replyUrls };
}

async function postYouTube(page, chunks) {
  if (!CONFIG.ytVideoId) return { ok: false, status: "MISSING_VIDEO_ID", error: "Missing --yt-video-id" };
  await page.goto("https://www.youtube.com/watch?v=" + CONFIG.ytVideoId, { timeout: 30000 });
  await page.waitForTimeout(3500);
  await page.evaluate(() => { document.querySelector("video")?.pause(); window.scrollTo(0, 700); });
  let posted = 0;
  let pinStatus = "not_requested";
  for (let i = 0; i < chunks.length; i += 1) {
    const text = chunks[i];
    await page.waitForSelector("#placeholder-area", { state: "visible", timeout: 20000 });
    await page.click("#placeholder-area", { label: "focus YouTube comment box" });
    await page.waitForSelector("#contenteditable-root", { state: "visible", timeout: 10000 });
    await page.waitForTimeout(250);
    await page.keyboard.paste(text);
    await page.waitForTimeout(500);
    await page.click("#submit-button button", { label: "submit YouTube comment" });
    await page.waitForTimeout(3500);
    posted += 1;
  }
  const needle = chunks[0].slice(0, 12);
  const foundIdx = await page.evaluate((n) => {
    const threads = [...document.querySelectorAll("ytd-comment-thread-renderer")];
    return threads.findIndex(t => (t.innerText || "").includes(n));
  }, needle);
  if (CONFIG.pin && foundIdx >= 0) {
    try {
      await page.evaluate((idx) => {
        const btn = document.querySelectorAll("ytd-comment-thread-renderer")[idx]?.querySelector("#action-menu button");
        if (btn) { btn.scrollIntoView({ block: "center" }); btn.setAttribute("data-vp-yt-menu", "1"); }
      }, foundIdx);
      await page.waitForTimeout(400);
      await page.click('loc=css:button[data-vp-yt-menu="1"]', { label: "open YT comment menu" });
      await page.waitForTimeout(800);
      const hasPin = await page.evaluate(() => {
        const items = [...document.querySelectorAll("ytd-menu-service-item-renderer, tp-yt-paper-item")].filter(el => el.offsetParent !== null);
        const hit = items.find(el => /^(置顶|Pin|固定)$/.test((el.innerText || "").trim()));
        if (hit) { hit.setAttribute("data-vp-yt-pin", "1"); return true; }
        return false;
      });
      if (hasPin) {
        await page.click('loc=css:[data-vp-yt-pin="1"]', { label: "click YT pin" });
        await page.waitForTimeout(1200);
        const dlg = await page.evaluate(() => {
          const d = document.querySelector("yt-confirm-dialog-renderer, tp-yt-paper-dialog");
          return d && d.offsetParent !== null ? d.innerText.replace(/\\n+/g, " | ") : "";
        });
        if (/高级功能|advanced features|上級機能/i.test(dlg)) pinStatus = "blocked_advanced_features_verification";
        else if (dlg) {
          await page.click("yt-confirm-dialog-renderer #confirm-button button", { label: "confirm YT pin" });
          await page.waitForTimeout(2000);
          const badge = await page.evaluate((n) => {
            const threads = [...document.querySelectorAll("ytd-comment-thread-renderer")];
            const target = threads.find(t => (t.innerText || "").includes(n)) || threads[0];
            return target?.querySelector("#pinned-comment-badge")?.innerText?.trim() || "";
          }, needle);
          pinStatus = badge ? "pinned (" + badge + ")" : "pin_clicked";
        }
      } else {
        pinStatus = "pin_menu_not_found";
      }
    } catch (error) {
      pinStatus = "pin_error: " + String(error?.message || error);
    }
  }
  return { ok: foundIdx >= 0, posted, total: chunks.length, pinStatus };
}

async function postBilibili(page, chunks) {
  if (!CONFIG.biliUrl) return { ok: false, status: "MISSING_URL", error: "Missing --bili-url" };
  await page.goto(CONFIG.biliUrl, { timeout: 30000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => { document.querySelector("video")?.pause(); window.scrollTo(0, 750); });
  await page.waitForTimeout(2500);

  async function pasteAndSubmitEditor(text, pickLastEditor) {
    const edRect = await page.evaluate((useLast) => {
      const eds = [];
      function walk(root, d) {
        if (!root || d > 12) return;
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) walk(el.shadowRoot, d + 1);
          if (el.matches && el.matches(".brt-editor")) {
            const r = el.getBoundingClientRect();
            if (r.width > 40 && r.height > 10) eds.push(el);
          }
        }
      }
      walk(document, 0);
      const target = useLast ? eds[eds.length - 1] : eds[0];
      if (!target) return null;
      target.scrollIntoView({ block: "center" });
      const r = target.getBoundingClientRect();
      return { x: r.x + 30, y: r.y + Math.min(20, r.height / 2) };
    }, pickLastEditor);
    if (!edRect) return { ok: false, error: "bili .brt-editor not found" };
    await page.mouse.click(edRect.x, edRect.y);
    await page.waitForTimeout(400);
    await page.keyboard.paste(text);
    await page.waitForTimeout(700);
    const clicked = await page.evaluate(() => {
      const btns = [];
      function walk(root, d) {
        if (!root || d > 12) return;
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) walk(el.shadowRoot, d + 1);
          if (el.tagName === "BUTTON" && (el.innerText || "").trim() === "发布") btns.push(el);
        }
      }
      walk(document, 0);
      const btn = btns[btns.length - 1];
      if (!btn || btn.disabled) return false;
      btn.scrollIntoView({ block: "center" });
      btn.click();
      return true;
    });
    if (!clicked) return { ok: false, error: "bili publish button missing or disabled" };
    await page.waitForTimeout(3500);
    return { ok: true };
  }

  let posted = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    if (i > 0) {
      // Reply to the first posted comment so multi-part prompts remain attached.
      const needle = chunks[0].slice(0, 10);
    const replyPos = await page.evaluate((n) => {
      let fallback = null;
      let matched = null;
      function walk(root, d) {
        if (!root || d > 12 || matched) return;
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) walk(el.shadowRoot, d + 1);
          if (el.id === "reply" || (el.tagName === "BUTTON" && (el.innerText || "").trim() === "回复")) {
            const r = el.getBoundingClientRect();
            if (r.width <= 10 || r.height <= 10) continue;
            const pos = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            if (!fallback) fallback = pos;
            let node = el;
            for (let up = 0; up < 5 && node; up += 1) {
              const txt = String(node.innerText || node.textContent || "");
              if (n && txt.includes(n)) { matched = pos; break; }
              node = node.parentNode || node.getRootNode?.()?.host || null;
            }
          }
        }
      }
      walk(document, 0);
      return matched || fallback;
    }, needle);
      if (replyPos) {
        await page.mouse.click(replyPos.x, replyPos.y);
        await page.waitForTimeout(900);
      }
    }
    const res = await pasteAndSubmitEditor(chunks[i], i > 0);
    if (!res.ok) return { ok: false, posted, total: chunks.length, error: res.error };
    posted += 1;
  }

  await page.goto(CONFIG.biliUrl, { timeout: 30000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollTo(0, 750));
  await page.waitForTimeout(2000);
  const needle = chunks[0].slice(0, 12);
  const count = await page.evaluate((n) => {
    let hits = 0;
    function walk(root, d) {
      if (!root || d > 12) return;
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) walk(el.shadowRoot, d + 1);
        if (el.tagName === "BILI-RICH-TEXT") {
          const t = String(el.innerText || el.textContent || "");
          if (t.includes(n) || t.includes("接上条")) hits += 1;
        }
      }
    }
    walk(document, 0);
    return hits;
  }, needle);
  return { ok: count >= 1 && posted === chunks.length, posted, total: chunks.length, verifiedHits: count };
}

async function postDouyin(page, chunks) {
  if (CONFIG.douyinUrl) {
    await page.goto(CONFIG.douyinUrl, { timeout: 30000 });
  } else {
    await page.goto("https://www.douyin.com/user/self", { timeout: 30000 });
    await page.waitForTimeout(3500);
    const needle = CONFIG.titleNeedle || "";
    const opened = await page.evaluate((n) => {
      const links = [...document.querySelectorAll('a[href*="/video/"]')];
      const hit = n ? links.find(a => (a.innerText || "").includes(n)) : links[0];
      if (!hit) return false;
      hit.click();
      return true;
    }, needle);
    if (!opened) return { ok: false, status: "TARGET_NOT_FOUND", error: "Douyin video not found on /user/self" };
  }
  await page.waitForTimeout(3500);
  await page.evaluate(() => document.querySelector("video")?.pause());

  // Open comment drawer if collapsed (抢首评 / comment button)
  await page.evaluate(() => {
    const hasEditor = [...document.querySelectorAll('[contenteditable="true"]')].some(e => e.getBoundingClientRect().width > 100);
    const hasPlaceholder = [...document.querySelectorAll("span, div")].some(e => (e.innerText || "").includes("留下你的精彩评论吧") && e.getBoundingClientRect().width > 60);
    if (hasEditor || hasPlaceholder) return;
    const trigger = [...document.querySelectorAll("div, span, button")].find(e => /抢首评/.test((e.innerText || "").trim()) && e.getBoundingClientRect().width > 16);
    if (trigger) trigger.click();
  });
  await page.waitForTimeout(1200);

  let posted = 0;
  for (const chunk of chunks) {
    const pos = await page.evaluate(() => {
      const ce = [...document.querySelectorAll('[contenteditable="true"]')].find(e => e.getBoundingClientRect().width > 100);
      if (ce) { ce.scrollIntoView({ block: "center" }); const r = ce.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 15 }; }
      const ph = [...document.querySelectorAll("span, div")].find(e => (e.innerText || "").includes("留下你的精彩评论吧") && e.getBoundingClientRect().width > 60);
      if (ph) { ph.scrollIntoView({ block: "center" }); const r = ph.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 15 }; }
      return null;
    });
    if (!pos) return { ok: false, posted, total: chunks.length, status: "SELECTOR_DRIFT", error: "Douyin comment editor not found" };
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(350);
    await page.keyboard.paste(chunk);
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => {
      const ce = [...document.querySelectorAll('[contenteditable="true"]')].find(e => e.getBoundingClientRect().width > 100);
      const scope = ce?.closest('form, [class*="comment"], [class*="input"]') || ce?.parentElement?.parentElement;
      const scopeText = String(scope?.innerText || "");
      const m = scopeText.match(/(?:^|\\s)(-\\d{2,})(?:\\s|$)/);
      return m ? m[1] : "";
    });
    if (overflow) return { ok: false, posted, total: chunks.length, status: "LENGTH_EXCEEDED", error: "Douyin counter overflow: " + overflow };
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2500);
    posted += 1;
  }
  const commentLabel = await page.evaluate(() => ((document.body?.innerText || "").match(/全部评论\\(\\d+\\)|共\\s*\\d+\\s*条评论/) || [])[0] || "");
  return { ok: posted === chunks.length, posted, total: chunks.length, commentLabel };
}

async function postXiaohongshu(page, chunks) {
  let targetUrl = CONFIG.xhsUrl || "";
  if (targetUrl && !targetUrl.includes("xsec_token=") && !CONFIG.xhsProfileUrl) {
    return {
      ok: false,
      status: "XHS_XSEC_TOKEN_REQUIRED",
      error: "Xiaohongshu /explore/<id> requires xsec_token (else 300031). Provide a tokenized --xhs-url or --xhs-profile-url + --title-needle.",
    };
  }
  if ((!targetUrl || !targetUrl.includes("xsec_token=")) && CONFIG.xhsProfileUrl) {
    await page.goto(CONFIG.xhsProfileUrl, { timeout: 30000 });
    await page.waitForTimeout(3500);
    const needle = CONFIG.titleNeedle || "";
    const clicked = await page.evaluate((n) => {
      const cards = [...document.querySelectorAll('section.note-item, a[href*="/explore/"]')];
      const hit = n ? cards.find(c => (c.innerText || "").includes(n)) : cards[0];
      if (!hit) return false;
      hit.click();
      return true;
    }, needle);
    if (!clicked) return { ok: false, status: "TARGET_NOT_FOUND", error: "Xiaohongshu note not found on profile page" };
    await page.waitForTimeout(3500);
  } else if (targetUrl) {
    await page.goto(targetUrl, { timeout: 30000 });
    await page.waitForTimeout(3500);
  } else {
    return { ok: false, status: "MISSING_URL", error: "Provide --xhs-url (with xsec_token) or --xhs-profile-url" };
  }

  let posted = 0;
  for (const chunk of chunks) {
    // Re-expand collapsed comment bar before each chunk.
    const pos = await page.evaluate(() => {
      const ta = document.querySelector("#content-textarea");
      if (ta) {
        const r = ta.getBoundingClientRect();
        if (r.width > 40 && r.height > 10) return { x: r.x + 30, y: r.y + Math.min(18, r.height / 2) };
      }
      const ph = [...document.querySelectorAll("div, span, p")].find(e => /说点什么|评论/.test((e.innerText || "").trim()) && e.getBoundingClientRect().width > 50 && e.getBoundingClientRect().y > 400);
      if (ph) { const r = ph.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; }
      return null;
    });
    if (!pos) return { ok: false, posted, total: chunks.length, status: "SELECTOR_DRIFT", error: "Xiaohongshu comment input not found" };
    await page.mouse.click(pos.x, pos.y);
    await page.waitForTimeout(500);
    await page.keyboard.paste(chunk);
    await page.waitForTimeout(600);
    const sendBtn = await page.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find(b => (b.innerText || "").trim() === "发送" && b.getBoundingClientRect().width > 20 && !b.disabled);
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    if (!sendBtn) return { ok: false, posted, total: chunks.length, status: "ACTION_FAILED", error: "Xiaohongshu 发送 button missing or disabled" };
    await page.mouse.click(sendBtn.x, sendBtn.y);
    await page.waitForTimeout(2500);
    const limitToast = await page.evaluate(() => ((document.body?.innerText || "").match(/评论不能超过\\d+字[^\\n]*/) || [])[0] || "");
    if (limitToast) return { ok: false, posted, total: chunks.length, status: "LENGTH_EXCEEDED", error: limitToast };
    posted += 1;
  }
  const commentLabel = await page.evaluate(() => ((document.body?.innerText || "").match(/共\\s*\\d+\\s*条评论/) || [])[0] || "");
  return { ok: posted === chunks.length, posted, total: chunks.length, commentLabel };
}

async function postWechatChannels(page, chunks) {
  await page.goto("https://channels.weixin.qq.com/platform/interaction/comment", { timeout: 30000 });
  await page.waitForTimeout(3500);
  const needle = CONFIG.wechatTitleNeedle || CONFIG.titleNeedle || "";
  if (needle) {
    await page.evaluate((n) => {
      const roots = [document, ...[...document.querySelectorAll("*")].map(el => el.shadowRoot).filter(Boolean)];
      const candidates = roots.flatMap(r => [...r.querySelectorAll("div, li, span")]).filter(el => {
        const t = String(el.innerText || "");
        const rect = el.getBoundingClientRect();
        return t.includes(n) && rect.width > 100 && rect.height > 30 && rect.height < 160;
      });
      candidates[candidates.length - 1]?.click();
    }, needle);
    await page.waitForTimeout(2000);
  }
  let posted = 0;
  for (const chunk of chunks) {
    const writeBtn = await page.evaluate(() => {
      const roots = [document, ...[...document.querySelectorAll("*")].map(el => el.shadowRoot).filter(Boolean)];
      const btn = roots.flatMap(r => [...r.querySelectorAll("button, div, span")]).find(el => (el.innerText || "").trim() === "写评论" && el.getBoundingClientRect().width > 20);
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    if (writeBtn) {
      await page.mouse.click(writeBtn.x, writeBtn.y);
      await page.waitForTimeout(1000);
    }
    const taFound = await page.evaluate(() => {
      const roots = [document, ...[...document.querySelectorAll("*")].map(el => el.shadowRoot).filter(Boolean)];
      const ta = roots.flatMap(r => [...r.querySelectorAll('textarea[placeholder="发表评论"], textarea')]).find(el => el.getBoundingClientRect().width > 50);
      if (!ta) return null;
      ta.focus();
      const r = ta.getBoundingClientRect();
      return { x: r.x + 30, y: r.y + 20 };
    });
    if (!taFound) return { ok: false, posted, total: chunks.length, status: "SELECTOR_DRIFT", error: "WeChat comment textarea not found" };
    await page.mouse.click(taFound.x, taFound.y);
    await page.waitForTimeout(250);
    await page.keyboard.paste(chunk);
    await page.waitForTimeout(500);
    const submitRes = await page.evaluate(() => {
      const roots = [document, ...[...document.querySelectorAll("*")].map(el => el.shadowRoot).filter(Boolean)];
      const btn = roots.flatMap(r => [...r.querySelectorAll(".tag-wrap.primary, button")]).find(el => (el.innerText || "").trim() === "评论" && el.getBoundingClientRect().width > 20);
      if (!btn) return false;
      btn.scrollIntoView({ block: "center" });
      btn.click();
      return true;
    });
    if (!submitRes) return { ok: false, posted, total: chunks.length, status: "ACTION_FAILED", error: "WeChat 评论 submit button not found" };
    await page.waitForTimeout(2500);
    const phoneBlock = await page.evaluate(() => {
      const roots = [document, ...[...document.querySelectorAll("*")].map(el => el.shadowRoot).filter(Boolean)];
      const text = roots.map(r => r.body?.innerText || r.host?.innerText || "").join(" ");
      return /需要绑定手机号|绑定手机号/.test(text);
    });
    if (phoneBlock) {
      return {
        ok: false,
        posted,
        total: chunks.length,
        status: "PHONE_BINDING_REQUIRED",
        error: "微信视频号提示需要绑定手机号后才可发表评论，请前往移动端「我 > 设置 > 账号与安全 > 手机号」完成绑定",
      };
    }
    posted += 1;
  }
  return { ok: posted === chunks.length, posted, total: chunks.length };
}

const HOST_MAP = {
  x: /x\\.com|twitter\\.com/,
  youtube: /youtube\\.com/,
  bilibili: /bilibili\\.com/,
  douyin: /douyin\\.com/,
  xiaohongshu: /xiaohongshu\\.com/,
  wechat_channels: /channels\\.weixin\\.qq\\.com/,
};

const HANDLERS = {
  x: postX,
  youtube: postYouTube,
  bilibili: postBilibili,
  douyin: postDouyin,
  xiaohongshu: postXiaohongshu,
  wechat_channels: postWechatChannels,
};

for (const platform of CONFIG.targets) {
  let opened = null;
  try {
    opened = await openSpace(platform);
    const page = await pickPage(opened.task, HOST_MAP[platform]);
    results[platform] = await HANDLERS[platform](page, CONFIG.chunksByPlatform[platform]);
    if (opened.created && !CONFIG.keepSpace && results[platform]?.ok) {
      await opened.task.finish({ keep: [] });
    }
  } catch (error) {
    results[platform] = { ok: false, status: "FAILED", error: String(error?.message || error) };
  }
}

console.log("${RESULT_PREFIX}" + JSON.stringify({
  ok: Object.values(results).every(item => item?.ok === true),
  results,
}));
`;
}

function runEgoNode(scriptSource, timeoutMs) {
  return new Promise((resolveRun) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn("ego-browser", ["nodejs"], { stdio: ["pipe", "pipe", "pipe"], env });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs);
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.stdin.on("error", () => undefined);
    child.stdin.end(scriptSource);
    child.once("error", error => { clearTimeout(timer); resolveRun({ code: 1, stdout, stderr, timedOut, error }); });
    child.once("exit", code => { clearTimeout(timer); resolveRun({ code: code ?? 1, stdout, stderr, timedOut }); });
  });
}

function extractResult(raw) {
  const lines = String(raw || "").split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const idx = lines[i].indexOf(RESULT_PREFIX);
    if (idx !== -1) {
      try { return JSON.parse(lines[i].slice(idx + RESULT_PREFIX.length)); } catch {}
    }
  }
  return undefined;
}

async function main() {
  const cli = parseCli(process.argv.slice(2));
  if (cli.help) { console.log(usage()); return; }
  if (!cli.targets.length) throw new Error("At least one platform is required via --targets or --platform");
  const invalid = cli.targets.filter(target => !SUPPORTED_PLATFORMS.includes(target));
  if (invalid.length) throw new Error(`Unsupported platform(s): ${invalid.join(", ")}`);
  const text = cli.textFile
    ? fs.readFileSync(path.resolve(cli.textFile), "utf8")
    : cli.text;
  const normalized = normalizeLineEndings(text);
  if (!normalized) throw new Error("Comment text is empty; pass --text-file or --text");

  const chunksByPlatform = Object.fromEntries(
    cli.targets.map(platform => [platform, splitCommentForPlatform(normalized, platform)]),
  );

  if (cli.dryRun) {
    console.log(JSON.stringify({
      ok: true,
      dryRun: true,
      totalChars: normalized.length,
      plan: Object.fromEntries(cli.targets.map(platform => [platform, {
        maxChars: PLATFORM_COMMENT_LIMITS[platform].maxChars,
        chunkCount: chunksByPlatform[platform].length,
        chunkLengths: chunksByPlatform[platform].map(chunk => chunk.length),
        chunks: chunksByPlatform[platform],
      }])),
    }, null, 2));
    return;
  }

  if (!cli.confirmPost) {
    throw new Error("Refusing to post live comments without --confirm-post (use --dry-run to preview chunks).");
  }

  const script = buildEgoScript({ ...cli, chunksByPlatform });
  const run = await runEgoNode(script, cli.timeoutMs);
  const parsed = extractResult(`${run.stdout}\n${run.stderr}`);
  if (parsed) {
    console.log(JSON.stringify(parsed, null, 2));
    if (!parsed.ok) process.exitCode = 10;
    return;
  }
  console.error(JSON.stringify({
    ok: false,
    error: run.timedOut ? "ego-browser comment run timed out" : (run.error?.message || run.stderr || run.stdout || `exit ${run.code}`),
  }, null, 2));
  process.exitCode = run.code || 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch(error => {
    console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }, null, 2));
    process.exitCode = 1;
  });
}
