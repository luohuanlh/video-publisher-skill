const kuaishouTitle = pkg.platformTitle.kuaishou;
const kuaishouDescription = pkg.kuaishouDescription;
const kuaishouTopics = pkg.kuaishouTopics;
const kuaishouCaption = pkg.kuaishouCaption;
const kuaishouFileName = path.basename(videoPath);
const kuaishouCustomCover = pkg.cover?.uploadCustomCover === true;
const kuaishouCoverAsset = {
  slot: 'landscape',
  ratio: '4:3',
  path: String(pkg.cover?.horizontal4x3Path || ''),
};
const KUAISHOU_SNAPSHOT_URL = 'https://cp.kuaishou.com/rest/cp/works/v2/video/pc/snapshot/info';

const normalizeKuaishouText = value => String(value || '')
  .replace(/\r\n/g, '\n')
  .replace(/\r/g, '\n')
  .replace(/\u200b/g, '')
  .trim();
const normalizeKuaishouTopic = value => String(value || '').replace(/^#+/, '').trim().toLowerCase();

function kuaishouSnapshotCaptionToText(value) {
  return normalizeKuaishouText(String(value || '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<div[^>]*>/gi, '\n')
    .replace(/<\/div>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&'));
}

async function fetchKuaishouSnapshot() {
  try {
    const raw = await browserFetch(KUAISHOU_SNAPSHOT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const data = parsed?.result === 1 && parsed?.data && typeof parsed.data === 'object'
      ? parsed.data
      : null;
    if (!data || !Number.isFinite(Number(data.fileId)) || Number(data.fileId) <= 0) {
      return { exists: false, result: parsed?.result ?? null, message: String(parsed?.message || '') };
    }
    return {
      exists: true,
      fileId: Number(data.fileId),
      fileName: String(data.fileName || ''),
      caption: kuaishouSnapshotCaptionToText(data.caption),
      captionHtml: String(data.caption || ''),
      mediaId: String(data.mediaId || ''),
      coverMediaId: String(data.coverMediaId || ''),
      coverKey: String(data.coverKey || ''),
      photoStatus: Number(data.photoStatus),
      coverType: Number(data.coverType),
      pkCoverType: Number(data.pkCoverType),
      coverCropped: data.coverCropped === true,
      videoDuration: Number(data.videoDuration || 0),
      videoSizeWidth: Number(data.videoSizeWidth || 0),
      videoSizeHeight: Number(data.videoSizeHeight || 0),
      publishTime: Number(data.publishTime || 0),
    };
  } catch (error) {
    return { exists: false, error: String(error?.message || error) };
  }
}

async function inspectKuaishou() {
  const snapshot = await fetchKuaishouSnapshot();
  const state = await js(String.raw`((expectedCaption, requestedTopics) => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const normalizeText = value => String(value || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\u200b/g, '').trim()
    const normalizeTopic = value => String(value || '').replace(/^#+/, '').trim().toLowerCase()
    const visible = element => {
      const rect = element.getBoundingClientRect(); const style = getComputedStyle(element)
      return rect.width > 4 && rect.height > 4 && style.display !== 'none' && style.visibility !== 'hidden'
    }
    const bodyText = compact(document.body?.innerText || '')
    const editor = document.querySelector('#work-description-edit, [contenteditable="true"][placeholder*="作品描述"]')
    const editorText = normalizeText(editor?.innerText || editor?.textContent || '')
    const hashtags = [...editorText.matchAll(/(?:^|\s)#([^\s#]+)/gu)].map(match => normalizeTopic(match[1])).filter(Boolean)
    const requested = requestedTopics.map(normalizeTopic)
    const duplicates = requested.filter(topic => hashtags.filter(value => value === topic).length > 1)
    const unexpected = hashtags.filter(topic => !requested.includes(topic))
    const selected = requestedTopics.filter(topic => hashtags.filter(value => value === normalizeTopic(topic)).length === 1)
    const uploadStatus = [...document.querySelectorAll('[class*="upload-status"], [class*="upload-progress"], [class*="uploading"], [class*="fail"]')]
      .filter(visible).map(element => ({ text: compact(element.innerText || element.textContent || ''), className: String(element.className || '') }))
    const uploading = uploadStatus.some(item => /上传中|正在上传|处理中|转码|%/.test(item.text) || /uploading|progress/.test(item.className))
    const uploadFailed = uploadStatus.some(item => /上传失败|格式错误|文件错误|网络错误/.test(item.text) || /(?:^|_)fail(?:_|$)/.test(item.className))
      || /上传失败|视频格式不支持|视频文件过大/.test(bodyText)
    const resumePrompt = /还有上次未发布的视频，是否继续编辑/.test(bodyText)
    const loginRequired = /立即登录|扫码登录|登录后/.test(bodyText) && !/发布作品|内容管理/.test(bodyText)
    const video = [...document.querySelectorAll('video')].find(element => {
      const source = String(element.currentSrc || element.src || '')
      return source && !element.closest('[role="dialog"], .ant-modal')
    })
    const videoEvidence = video ? {
      source: String(video.currentSrc || video.src || '').replace(/\?.*$/, ''),
      remote: /^https:\/\/v\d*-cp\./.test(String(video.currentSrc || video.src || '')),
      readyState: Number(video.readyState || 0),
      duration: Number(video.duration || 0),
    } : null
    const radio = label => {
      const wrapper = [...document.querySelectorAll('label, div, span')]
        .filter(element => visible(element) && compact(element.innerText || element.textContent || '') === label)
        .sort((left, right) => {
          const a = left.getBoundingClientRect(); const b = right.getBoundingClientRect()
          return a.width * a.height - b.width * b.height
        })[0]
      let root = wrapper
      while (root && !root.querySelector('input[type="radio"]')) root = root.parentElement
      const input = root?.querySelector('input[type="radio"]')
      return { found: Boolean(input), checked: Boolean(input?.checked), value: String(input?.value || '') }
    }
    const publicVisibility = radio('所有人可见')
    const immediatePublish = radio('立即发布')
    const coverCard = document.querySelector('[class*="default-cover"]')
    const coverUrls = [...(coverCard?.querySelectorAll('img') || [])].map(image => String(image.src || '')).filter(Boolean)
    const tour = document.querySelector('[role="alertdialog"]')
    const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], .ant-modal-wrap, .ant-select-dropdown')]
      .filter(visible)
      .map(element => ({ text: compact(element.innerText || element.textContent || '').slice(0, 600), className: String(element.className || '') }))
      .filter(item => item.text || /modal|dropdown/.test(item.className))
    return {
      url: location.href,
      bodySample: bodyText.slice(0, 4200),
      editorPresent: Boolean(editor), editorText,
      hashtags, selected, duplicates, unexpected,
      uploading, uploadFailed, uploadStatus,
      resumePrompt, loginRequired, videoEvidence,
      publicVisibility, immediatePublish,
      coverUrls,
      tour: tour ? compact(tour.innerText || tour.textContent || '') : '',
      dialogs,
      expectedCaptionMatches: editorText === expectedCaption,
    }
  })(${JSON.stringify(kuaishouCaption)}, ${JSON.stringify(kuaishouTopics)})`);
  const buttons = await inspectFinalButtons(/^发布$/);
  const finalButton = buttons.find(button => button.buttonish) || buttons[0] || null;
  const snapshotCaption = snapshot.exists ? snapshot.caption : '';
  const targetFile = snapshot.exists && snapshot.fileName === kuaishouFileName;
  const captionCompatible = !snapshotCaption || snapshotCaption === kuaishouCaption;
  const identityEmpty = !snapshot.exists && !state.editorPresent && !state.resumePrompt;
  const identityMatches = identityEmpty
    || (targetFile && captionCompatible)
    || (!snapshot.exists && state.editorPresent && (!state.editorText || state.editorText === kuaishouCaption));
  const foreign = (snapshot.exists && (!targetFile || !captionCompatible))
    || (!snapshot.exists && state.editorPresent && Boolean(state.editorText) && state.editorText !== kuaishouCaption);
  const videoStable = targetFile
    && snapshot.photoStatus === 1
    && snapshot.fileId > 0
    && Boolean(snapshot.mediaId)
    && snapshot.videoDuration > 0
    && !state.uploading
    && !state.uploadFailed;
  const receipt = expectedReceipts.cover || null;
  const customCoverOk = kuaishouCustomCover
    && receipt?.assetPath === kuaishouCoverAsset.path
    && receipt?.ratio === kuaishouCoverAsset.ratio
    && Boolean(receipt?.afterCoverKey)
    && receipt.afterCoverKey === snapshot.coverKey
    && (!receipt.afterCoverMediaId || receipt.afterCoverMediaId === snapshot.coverMediaId)
    && snapshot.coverCropped === true;
  const defaultCoverOk = !kuaishouCustomCover
    && snapshot.exists
    && Boolean(snapshot.coverKey || snapshot.coverMediaId)
    && state.coverUrls.length > 0;
  const actualCaption = state.editorPresent ? state.editorText : snapshotCaption;
  return {
    gates: {
      authenticated: state.loginRequired ? failedGate({ loginRequired: true, url: state.url }) : okGate({ url: state.url }),
      draftIdentity: identityMatches && !foreign
        ? okGate({ empty: identityEmpty, fileName: snapshot.fileName || '', fileId: snapshot.fileId || null, resumePrompt: state.resumePrompt })
        : failedGate({ foreign: true, expectedFileName: kuaishouFileName, fileName: snapshot.fileName || '', caption: snapshotCaption || state.editorText, resumePrompt: state.resumePrompt }),
      video: videoStable
        ? okGate({ stable: true, fileId: snapshot.fileId, fileName: snapshot.fileName, mediaId: snapshot.mediaId, duration: snapshot.videoDuration, pageVideo: state.videoEvidence })
        : failedGate({ uploaded: snapshot.exists, uploading: state.uploading, failed: state.uploadFailed, resumePrompt: state.resumePrompt, snapshot, pageVideo: state.videoEvidence, uploadStatus: state.uploadStatus }),
      description: actualCaption === kuaishouCaption
        ? okGate({ expected: kuaishouCaption, actual: actualCaption })
        : failedGate({ expected: kuaishouCaption, actual: actualCaption, snapshotCaption }),
      tags: state.selected.length === kuaishouTopics.length && !state.duplicates.length && !state.unexpected.length && actualCaption === kuaishouCaption
        ? okGate({ requested: kuaishouTopics, selected: state.selected, hashtags: state.hashtags })
        : failedGate({ requested: kuaishouTopics, selected: state.selected, hashtags: state.hashtags, duplicates: state.duplicates, unexpected: state.unexpected }),
      settings: state.publicVisibility.checked && state.immediatePublish.checked
        ? okGate({ visibility: 'public', publishTiming: 'immediate' })
        : failedGate({ publicVisibility: state.publicVisibility, immediatePublish: state.immediatePublish }),
      cover: customCoverOk || defaultCoverOk
        ? okGate({ custom: kuaishouCustomCover, urls: state.coverUrls, coverMediaId: snapshot.coverMediaId, receipt })
        : failedGate({ custom: kuaishouCustomCover, urls: state.coverUrls, coverMediaId: snapshot.coverMediaId, coverKeyPresent: Boolean(snapshot.coverKey), coverCropped: snapshot.coverCropped, receipt }),
      noBlockingDialog: state.dialogs.length === 0 ? okGate({ active: [] }) : failedGate({ active: state.dialogs, tour: state.tour }),
      finalButton: finalButton && !finalButton.disabled ? okGate(finalButton) : failedGate({ buttons }),
    },
    evidence: {
      pageSample: state.bodySample,
      snapshot: snapshot.exists ? {
        fileId: snapshot.fileId,
        fileName: snapshot.fileName,
        mediaId: snapshot.mediaId,
        coverMediaId: snapshot.coverMediaId,
        coverKey: snapshot.coverKey,
        photoStatus: snapshot.photoStatus,
        coverType: snapshot.coverType,
        pkCoverType: snapshot.pkCoverType,
        coverCropped: snapshot.coverCropped,
        videoDuration: snapshot.videoDuration,
        videoSizeWidth: snapshot.videoSizeWidth,
        videoSizeHeight: snapshot.videoSizeHeight,
      } : snapshot,
      resumePrompt: state.resumePrompt,
      editorPresent: state.editorPresent,
      tour: state.tour,
    },
  };
}

async function activateKuaishouUploadPage() {
  const current = await pageInfo();
  if (String(current?.url || '').includes('/article/publish/video')) return { ok: true, already: true };
  await gotoAndWait(PLATFORM_URLS.kuaishou, { timeout: 45, settle: 2 });
  const guard = await armFinalPublishGuard();
  return guard?.armed === true
    ? { ok: true, navigated: true }
    : { ok: false, reason: '快手定向恢复后无法重新挂载最终发布保护', evidence: guard };
}

async function dismissKuaishouTour() {
  const steps = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const target = await js(String.raw`(() => {
      const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
      const dialog = document.querySelector('[role="alertdialog"]')
      if (!dialog) return { ok: true, done: true }
      const controls = [...dialog.querySelectorAll('button, [role="button"], div, span')]
        .filter(element => /^(下一步|立刻体验|完成|知道了)$/.test(compact(element.innerText || element.textContent || '')))
        .sort((left, right) => {
          const primary = value => /button-primary/.test(String(value.className || ''))
          if (primary(left) !== primary(right)) return Number(primary(right)) - Number(primary(left))
          const a = left.getBoundingClientRect(); const b = right.getBoundingClientRect()
          return a.width * a.height - b.width * b.height
        })
      const control = controls[0]
      if (!control) return { ok: false, reason: 'kuaishou tutorial action missing', text: compact(dialog.innerText || dialog.textContent || '') }
      control.id = 'vp2-kuaishou-tour-action'
      return { ok: true, done: false, selector: '#vp2-kuaishou-tour-action', text: compact(control.innerText || control.textContent || '') }
    })()`);
    steps.push(target);
    if (!target.ok || target.done) return target.ok ? { ok: true, steps } : { ...target, steps };
    await click(target.selector, { label: `kuaishou tour ${target.text}` });
    await wait(.5);
  }
  const active = await js(String.raw`Boolean(document.querySelector('[role="alertdialog"]'))`);
  return active ? { ok: false, reason: 'kuaishou tutorial did not finish within bounded steps', steps } : { ok: true, steps };
}

async function resumeKuaishouDraftIfPresent(before) {
  if (!before.evidence?.resumePrompt) return { ok: true, alreadyInEditor: true };
  if (!before.gates.draftIdentity.ok) return { ok: false, reason: 'kuaishou resumable draft belongs to another package', evidence: before.gates.draftIdentity.evidence };
  const target = await js(String.raw`(() => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const visible = element => { const rect=element.getBoundingClientRect(),style=getComputedStyle(element); return rect.width>8&&rect.height>8&&style.display!=='none'&&style.visibility!=='hidden' }
    const button = [...document.querySelectorAll('button, [role="button"], div, span')]
      .filter(element => visible(element) && compact(element.innerText || element.textContent || '') === '继续编辑')
      .sort((left, right) => { const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(); return a.width*a.height-b.width*b.height })[0]
    if (!button) return { ok: false, reason: 'kuaishou resume button missing' }
    button.id = 'vp2-kuaishou-resume'
    return { ok: true, selector: '#vp2-kuaishou-resume' }
  })()`);
  if (!target.ok) return target;
  await click(target.selector, { label: 'resume kuaishou draft' });
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await wait(.5);
    const ready = await js(String.raw`Boolean(document.querySelector('#work-description-edit'))`);
    if (ready) return { ok: true, resumed: true };
  }
  return { ok: false, reason: 'kuaishou resumable draft did not reopen' };
}

async function waitForKuaishouUpload(mode) {
  for (let attempt = 0; attempt < 180; attempt += 1) {
    await wait(5);
    const current = await inspectKuaishou();
    if (current.gates.video.ok) return { ...current, actions: { upload: { mode } } };
    if (current.gates.video.evidence?.failed === true) {
      return {
        ...current,
        actions: { upload: { mode, result: 'explicit_failure' } },
        blocker: typedBlocker('PLATFORM_REJECTED_ASSET', '快手明确显示视频上传失败', { retryable: true, evidence: current.gates.video.evidence }),
      };
    }
  }
  const after = await inspectKuaishou();
  return {
    ...after,
    actions: { upload: { mode } },
    blocker: typedBlocker('UPLOAD_STALLED', '快手视频没有在等待窗口内稳定完成', { retryable: true, evidence: after.gates.video.evidence }),
  };
}

async function uploadKuaishou() {
  const route = await activateKuaishouUploadPage();
  if (!route.ok) return { ...(await inspectKuaishou()), blocker: typedBlocker('INPUT_CHANNEL_BROKEN', route.reason, { retryable: true, evidence: route.evidence }) };
  let before = await inspectKuaishou();
  if (!before.gates.draftIdentity.ok) return { ...before, blocker: typedBlocker('FOREIGN_DRAFT', '快手当前未发布草稿属于其他视频', { evidence: before.gates.draftIdentity.evidence }) };
  if (before.evidence?.resumePrompt) {
    const resumed = await resumeKuaishouDraftIfPresent(before);
    if (!resumed.ok) return { ...before, blocker: typedBlocker('SELECTOR_DRIFT', resumed.reason, { evidence: resumed }) };
    before = await inspectKuaishou();
  }
  if (before.gates.video.ok) return { ...before, actions: { upload: { mode: 'already_ready' } } };
  if (before.gates.video.evidence?.uploading === true || before.gates.video.evidence?.uploaded === true) {
    return await waitForKuaishouUpload('resume_existing');
  }
  const exposed = await js(String.raw`(() => {
    const input = [...document.querySelectorAll('input[type="file"]')].find(element => /video|\.mp4|\.mov/i.test(element.accept || ''))
    if (!input) return { ok: false, reason: 'kuaishou video input missing' }
    input.id = 'vp2-kuaishou-video'
    return { ok: true, selector: '#vp2-kuaishou-video', accept: input.accept }
  })()`);
  if (!exposed.ok) return { ...before, blocker: typedBlocker('SELECTOR_DRIFT', exposed.reason) };
  try {
    await uploadFile(exposed.selector, videoPath);
  } catch (error) {
    return { ...before, blocker: typedBlocker('UPLOAD_NOT_STARTED', String(error?.message || error), { retryable: true }) };
  }
  return await waitForKuaishouUpload('injected');
}

async function ensureKuaishouCaption() {
  const before = await inspectKuaishou();
  if (before.gates.description.ok && before.gates.tags.ok) return { ok: true, already: true };
  const target = await js(String.raw`(() => {
    const editor = document.querySelector('#work-description-edit')
    if (!editor) return { ok: false, reason: 'kuaishou description editor missing' }
    editor.id = 'vp2-kuaishou-caption'
    editor.scrollIntoView({ block: 'center', inline: 'center' })
    return { ok: true, selector: '#vp2-kuaishou-caption' }
  })()`);
  if (!target.ok) return target;
  try {
    await click(target.selector, { label: 'focus kuaishou caption' });
  } catch (error) {
    return { ok: false, reason: String(error?.message || error) };
  }
  const selected = await js(String.raw`(() => {
    const editor = document.querySelector('#vp2-kuaishou-caption')
    if (!editor) return { ok: false }
    editor.focus(); const range=document.createRange(); range.selectNodeContents(editor)
    const selection=getSelection(); selection.removeAllRanges(); selection.addRange(range)
    return { ok: document.activeElement===editor || editor.contains(document.activeElement) }
  })()`);
  if (!selected.ok) return { ok: false, reason: 'kuaishou caption editor did not retain selection focus' };
  await pressKey('Backspace');
  await wait(.3);
  const empty = await js(String.raw`(() => !String(document.querySelector('#vp2-kuaishou-caption')?.innerText || '').replace(/[\s\u200b]/g, ''))()`);
  if (!empty) return { ok: false, reason: 'kuaishou caption editor did not clear' };
  await cdp('Input.insertText', { text: kuaishouCaption });
  await wait(.8);
  await js(String.raw`(() => { document.querySelector('#vp2-kuaishou-caption')?.blur(); return true })()`);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const after = await inspectKuaishou();
    if (after.gates.description.ok && after.gates.tags.ok) return { ok: true, changed: true, snapshot: after.evidence.snapshot };
    await wait(1);
  }
  const after = await inspectKuaishou();
  return { ok: false, reason: 'kuaishou caption did not persist to the remote snapshot', evidence: { description: after.gates.description.evidence, tags: after.gates.tags.evidence } };
}

async function ensureKuaishouRadio(label) {
  const located = await js(String.raw`((label) => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const visible = element => { const rect=element.getBoundingClientRect(),style=getComputedStyle(element); return rect.width>8&&rect.height>8&&style.display!=='none'&&style.visibility!=='hidden' }
    const text = [...document.querySelectorAll('label, div, span')]
      .filter(element => visible(element) && compact(element.innerText || element.textContent || '') === label)
      .sort((left, right) => { const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(); return a.width*a.height-b.width*b.height })[0]
    let root = text
    while (root && !root.querySelector('input[type="radio"]')) root = root.parentElement
    const input = root?.querySelector('input[type="radio"]')
    if (!input) return { ok: false, reason: 'kuaishou radio missing', label }
    const target = text.closest('label') || root
    target.id = 'vp2-kuaishou-radio'
    target.scrollIntoView({ block: 'center', inline: 'center' })
    return { ok: true, checked: Boolean(input.checked), selector: '#vp2-kuaishou-radio' }
  })(${JSON.stringify(label)})`);
  if (!located.ok || located.checked) return located;
  await click(located.selector, { label: `set kuaishou ${label}` });
  await wait(.5);
  const after = await inspectKuaishou();
  const ok = label === '所有人可见'
    ? after.gates.settings.evidence?.publicVisibility?.checked === true || after.gates.settings.ok
    : after.gates.settings.evidence?.immediatePublish?.checked === true || after.gates.settings.ok;
  return ok ? { ok: true, changed: true } : { ok: false, reason: `kuaishou ${label} did not persist`, evidence: after.gates.settings.evidence };
}

async function uploadKuaishouCover() {
  const before = await inspectKuaishou();
  const beforeSnapshot = before.evidence.snapshot || {};
  const trigger = await js(String.raw`(() => {
    const editor = document.querySelector('[class*="cover-full-editor"]')
    const card = editor?.closest('[class*="default-cover"]') || editor
    if (!card) return { ok: false, reason: 'kuaishou cover card missing' }
    card.id = 'vp2-kuaishou-cover-card'; card.scrollIntoView({ block: 'center', inline: 'center' })
    return { ok: true, selector: '#vp2-kuaishou-cover-card' }
  })()`);
  if (!trigger.ok) return trigger;
  await click(trigger.selector, { label: 'open kuaishou cover' });
  await wait(.7);
  const uploadTab = await js(String.raw`(() => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const modal = [...document.querySelectorAll('.ant-modal')].find(element => /封面截取|上传封面/.test(element.innerText || element.textContent || ''))
    const tab = [...(modal?.querySelectorAll('div, span, button, [role="button"]') || [])]
      .filter(element => compact(element.innerText || element.textContent || '') === '上传封面')
      .sort((left, right) => { const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(); return a.width*a.height-b.width*b.height })[0]
    if (!tab) return { ok: false, reason: 'kuaishou cover upload tab missing' }
    tab.id = 'vp2-kuaishou-cover-upload-tab'; return { ok: true, selector: '#vp2-kuaishou-cover-upload-tab' }
  })()`);
  if (!uploadTab.ok) return uploadTab;
  await click(uploadTab.selector, { label: 'choose kuaishou cover upload' });
  await wait(.5);
  const exposed = await js(String.raw`(() => {
    const input = [...document.querySelectorAll('input[type="file"]')].find(element => /image/.test(element.accept || ''))
    if (!input) return { ok: false, reason: 'kuaishou cover input missing' }
    input.id = 'vp2-kuaishou-cover-input'; return { ok: true, selector: '#vp2-kuaishou-cover-input' }
  })()`);
  if (!exposed.ok) return exposed;
  try {
    await uploadFile(exposed.selector, kuaishouCoverAsset.path);
  } catch (error) {
    return { ok: false, reason: String(error?.message || error) };
  }
  await wait(2);
  const ratio = await js(String.raw`(() => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const modal = [...document.querySelectorAll('.ant-modal')].find(element => (element.innerText || element.textContent || '').includes('裁剪比例'))
    const label = [...(modal?.querySelectorAll('div, span, button, [role="button"]') || [])]
      .filter(element => compact(element.innerText || element.textContent || '') === '4:3')
      .sort((left, right) => { const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(); return a.width*a.height-b.width*b.height })[0]
    const item = label?.closest('[class*="ratio-item"]') || label
    if (!item) return { ok: false, reason: 'kuaishou 4:3 cover ratio missing' }
    item.id = 'vp2-kuaishou-cover-ratio'; return { ok: true, selector: '#vp2-kuaishou-cover-ratio', active: /active/.test(String(item.className || '')) }
  })()`);
  if (!ratio.ok) return ratio;
  if (!ratio.active) {
    await click(ratio.selector, { label: 'select kuaishou cover 4:3' });
    await wait(.5);
  }
  const confirm = await js(String.raw`(() => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const visible = element => { const rect=element.getBoundingClientRect(),style=getComputedStyle(element); return rect.width>8&&rect.height>8&&style.display!=='none'&&style.visibility!=='hidden' }
    const modal = [...document.querySelectorAll('.ant-modal')].filter(visible).find(element => (element.innerText || element.textContent || '').includes('确认'))
    const button = [...(modal?.querySelectorAll('button, [role="button"], div, span') || [])]
      .filter(element => visible(element) && compact(element.innerText || element.textContent || '') === '确认')
      .sort((left, right) => { const a=left.getBoundingClientRect(),b=right.getBoundingClientRect(); return a.width*a.height-b.width*b.height })[0]
    if (!button) return { ok: false, reason: 'kuaishou cover confirmation missing' }
    const disabled = Boolean(button.disabled) || button.getAttribute('aria-disabled') === 'true' || /disabled/.test(String(button.className || ''))
    button.id = 'vp2-kuaishou-cover-confirm'; return { ok: !disabled, selector: '#vp2-kuaishou-cover-confirm', reason: disabled ? 'kuaishou cover confirmation disabled' : '' }
  })()`);
  if (!confirm.ok) return confirm;
  await click(confirm.selector, { label: 'confirm kuaishou cover' });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await wait(.5);
    const open = await js(String.raw`(() => Boolean([...document.querySelectorAll('.ant-modal')].find(element => {
      const rect=element.getBoundingClientRect(),style=getComputedStyle(element)
      return rect.width>8&&rect.height>8&&style.display!=='none'&&style.visibility!=='hidden'&&/封面截取|上传封面/.test(element.innerText||element.textContent||'')
    })))()`);
    if (!open) break;
    if (attempt === 39) return { ok: false, reason: 'kuaishou cover dialog did not close' };
  }
  let stableCoverKey = '';
  let stableReads = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const snapshot = await fetchKuaishouSnapshot();
    const coverIdentityChanged = snapshot.exists
      && snapshot.coverCropped
      && snapshot.coverKey
      && snapshot.coverKey !== beforeSnapshot.coverKey;
    if (coverIdentityChanged) {
      if (snapshot.coverKey === stableCoverKey) stableReads += 1;
      else { stableCoverKey = snapshot.coverKey; stableReads = 1; }
      if (stableReads < 3) { await wait(1); continue; }
      const page = await inspectKuaishou();
      return {
        ok: true,
        receipt: {
          assetPath: kuaishouCoverAsset.path,
          ratio: kuaishouCoverAsset.ratio,
          beforeCoverMediaId: beforeSnapshot.coverMediaId || '',
          beforeCoverKey: beforeSnapshot.coverKey || '',
          afterCoverMediaId: snapshot.coverMediaId,
          afterCoverKey: snapshot.coverKey,
          acceptedPageUrl: page.gates.cover.evidence?.urls?.[0] || '',
        },
      };
    }
    await wait(1);
  }
  return { ok: false, reason: 'kuaishou custom cover did not produce a new remote cover identity' };
}

async function repairDelayedKuaishouCoverReceipt() {
  const receipt = expectedReceipts.cover;
  if (!receipt
    || receipt.assetPath !== kuaishouCoverAsset.path
    || receipt.ratio !== kuaishouCoverAsset.ratio
    || !receipt.afterCoverKey
    || !receipt.afterCoverMediaId) {
    return { ok: false, skipped: true };
  }
  const snapshot = await fetchKuaishouSnapshot();
  const delayedKey = snapshot.exists
    && snapshot.coverCropped
    && snapshot.coverKey
    && snapshot.coverKey !== receipt.afterCoverKey
    && snapshot.coverKey !== receipt.beforeCoverKey
    && snapshot.coverMediaId === receipt.afterCoverMediaId;
  if (!delayedKey) return { ok: false, skipped: true };
  return {
    ok: true,
    receipt: { ...receipt, afterCoverKey: snapshot.coverKey },
    reason: 'repaired delayed Kuaishou cover key after the accepted upload',
  };
}

async function mutateKuaishou() {
  let before = await inspectKuaishou();
  if (!before.gates.video.ok) return { ...before, blocker: typedBlocker('STATE_AMBIGUOUS', '快手没有可修复的已上传视频') };
  const actions = {};
  actions.resume = await resumeKuaishouDraftIfPresent(before);
  if (!actions.resume.ok) return { ...before, actions, blocker: typedBlocker('SELECTOR_DRIFT', actions.resume.reason, { evidence: actions.resume }) };
  actions.tour = await dismissKuaishouTour();
  if (!actions.tour.ok) return { ...(await inspectKuaishou()), actions, blocker: typedBlocker('SELECTOR_DRIFT', actions.tour.reason, { evidence: actions.tour }) };
  before = await inspectKuaishou();
  if (!before.gates.draftIdentity.ok) return { ...before, actions, blocker: typedBlocker('FOREIGN_DRAFT', '快手当前未发布草稿属于其他视频', { evidence: before.gates.draftIdentity.evidence }) };
  actions.caption = await ensureKuaishouCaption();
  if (!actions.caption.ok) return { ...(await inspectKuaishou()), actions, blocker: typedBlocker('ACTION_FAILED', actions.caption.reason, { evidence: actions.caption }) };
  actions.visibility = await ensureKuaishouRadio('所有人可见');
  if (!actions.visibility.ok) return { ...(await inspectKuaishou()), actions, blocker: typedBlocker('SELECTOR_DRIFT', actions.visibility.reason, { evidence: actions.visibility }) };
  actions.publishTiming = await ensureKuaishouRadio('立即发布');
  if (!actions.publishTiming.ok) return { ...(await inspectKuaishou()), actions, blocker: typedBlocker('SELECTOR_DRIFT', actions.publishTiming.reason, { evidence: actions.publishTiming }) };
  const receipts = {};
  const current = await inspectKuaishou();
  if (kuaishouCustomCover && !current.gates.cover.ok) {
    const repaired = await repairDelayedKuaishouCoverReceipt();
    if (repaired.ok) {
      actions.coverReceiptRepair = { ok: true, reason: repaired.reason };
      receipts.cover = repaired.receipt;
    } else {
      actions.cover = await uploadKuaishouCover();
      if (!actions.cover.ok) return { ...(await inspectKuaishou()), actions, blocker: typedBlocker('PLATFORM_REJECTED_ASSET', actions.cover.reason, { retryable: true, evidence: actions.cover }) };
      receipts.cover = actions.cover.receipt;
    }
    expectedReceipts.cover = receipts.cover;
  }
  actions.receiptCheckpoint = checkpointReceipts(receipts);
  const after = await inspectKuaishou();
  return { ...after, actions, receipts };
}

async function runPlatformPhase() {
  if (phase === 'inspect' || phase === 'verify') return await inspectKuaishou();
  if (phase === 'upload') return await uploadKuaishou();
  if (phase === 'mutate') return await mutateKuaishou();
  return { ...(await inspectKuaishou()), blocker: typedBlocker('ACTION_FAILED', `unsupported Kuaishou phase: ${phase}`) };
}
