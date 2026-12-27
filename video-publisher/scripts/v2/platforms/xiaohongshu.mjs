const xhsTitle = pkg.platformTitle.xiaohongshu;
const xhsDescription = String(pkg.xhsDescription || '').trim();
const xhsTopics = pkg.xhsTopics;
const xhsVideoName = videoPath.split('/').pop();
const xhsCustomCover = pkg.cover?.uploadCustomCover === true;
const xhsCoverPath = String(pkg.cover?.vertical3x4Path || '');

async function inspectXiaohongshu() {
  const state = await js(String.raw`((expectedName, expectedTitle, requestedTopics) => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const text = compact(document.body.innerText || '')
    const titleInput = [...document.querySelectorAll('input')]
      .find(el => (el.placeholder || '').includes('填写标题'))
    const title = String(titleInput?.value || '').trim()
    const editors = [...document.querySelectorAll('[contenteditable="true"], [contenteditable=""]')]
    const editor = editors.find(el => el.querySelector('a') || /话题|creator-editor/i.test(String(el.className || ''))) || editors[0]
    const editorText = compact(editor?.innerText || editor?.textContent || '')
    const anchorNames = [...(editor?.querySelectorAll('a') || [])].map(el => {
      try { return String(JSON.parse(el.getAttribute('data-topic') || '{}').name || '').trim() }
      catch { return compact(el.innerText || el.textContent || '').replace(/^#|\[话题\]#.*$/g, '') }
    }).filter(Boolean)
    const plainClone = editor?.cloneNode(true)
    plainClone?.querySelectorAll('a').forEach(el => el.remove())
    const plainText = compact(plainClone?.innerText || plainClone?.textContent || '')
    const topicCounts = Object.fromEntries(requestedTopics.map(tag => {
      const normalized = String(tag).replace(/\s+/g, '').toLowerCase()
      const count = anchorNames.filter(value => String(value).replace(/\s+/g, '').toLowerCase() === normalized).length
      return [tag, count]
    }))
    const selected = requestedTopics.filter(tag => topicCounts[tag] === 1)
    const plainCompact = plainText.replace(/\s+/g, '').toLowerCase()
    const plainResidue = requestedTopics.filter(tag => plainCompact.includes('#' + String(tag).replace(/\s+/g, '').toLowerCase()))
    const duplicate = requestedTopics.filter(tag => topicCounts[tag] > 1)
    const originalLabels = [...document.querySelectorAll('div,section,label,span')]
      .filter(el => compact(el.innerText || el.textContent || '') === '原创声明')
      .sort((a,b) => { const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect(); return ar.width*ar.height-br.width*br.height })
    const originalLabel = originalLabels[0] || null
    const originalAncestors = []; for(let el=originalLabel;el&&originalAncestors.length<8;el=el.parentElement)originalAncestors.push(el)
    const originalSelectors = '.custom-switch-switch, .d-switch, [role="switch"], input[type="checkbox"]'
    const originalRow = originalAncestors.find(el => el.matches?.(originalSelectors) || el.querySelector?.(originalSelectors))
      || originalAncestors.find(el => { const s=getComputedStyle(el); return compact(el.innerText||el.textContent||'')==='原创声明' && (parseFloat(s.borderRadius)>0 || s.backgroundColor!=='rgba(0, 0, 0, 0)') })
      || originalLabel?.parentElement
    const originalSwitch = (originalRow?.matches?.(originalSelectors) ? originalRow : originalRow?.querySelector(originalSelectors))
      || [...document.querySelectorAll('.custom-switch-switch, .d-switch, [role="switch"]')]
        .find(el => /原创声明/.test(el.parentElement?.parentElement?.innerText || ''))
    const simulator = originalSwitch?.querySelector?.('.d-switch-simulator') || originalSwitch?.parentElement?.querySelector?.('.d-switch-simulator')
    const originalEnabled = Boolean(originalSwitch && (
      originalSwitch.checked === true
      || originalSwitch.getAttribute?.('aria-checked') === 'true'
      || originalSwitch.getAttribute?.('data-state') === 'checked'
      || /checked|active|open|enabled/.test(String(originalSwitch.className || ''))
      || /checked|active|open|enabled/.test(String(simulator?.className || ''))
    ))
    const activeDialogs = [...document.querySelectorAll('.d-modal-mask, [role="dialog"], [class*="modal-mask"]')]
      .map(el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return { text: compact(el.innerText || el.textContent || ''), cls: String(el.className || ''), width: r.width, height: r.height, opacity: s.opacity, display: s.display, visibility: s.visibility } })
      .filter(item => item.width > 20 && item.height > 20 && item.display !== 'none' && item.visibility !== 'hidden')
      .filter(item => !(/leave-active/.test(item.cls) && Number(item.opacity) === 0))
    const cover = document.querySelector('.cover-plugin-preview .default.row, .cover-plugin-preview .default.column')
    const coverBg = cover ? getComputedStyle(cover).backgroundImage : ''
    const filenameVisible = text.includes(expectedName) || text.includes(expectedName.replace(/\.[^.]+$/, ''))
    const uploaded = filenameVisible && /重新上传|上传完成|检测为高清视频/.test(text)
    const uploading = /封面上传中|视频上传中|取消上传|剩余时间|当前速度|处理中/.test(text)
    const failed = /上传失败|网络错误|重新上传失败/.test(text)
    const loginRequired = /扫码登录|请登录|登录后|安全验证|验证码/.test(text) && !/发布笔记|内容设置/.test(text)
    return { text: text.slice(0, 2600), title, editorText, plainText, selected, topicCounts, plainResidue, duplicate, originalEnabled, activeDialogs, coverBg, filenameVisible, uploaded, uploading, failed, loginRequired }
  })(${JSON.stringify(xhsVideoName)}, ${JSON.stringify(xhsTitle)}, ${JSON.stringify(xhsTopics)})`);
  const buttons = await inspectFinalButtons(/^(发布|发布笔记)$/);
  const shadowPublishBtn = await js(String.raw`(() => {
    const host = document.querySelector('xhs-publish-btn');
    if (!host) return null;
    const r = host.getBoundingClientRect();
    const s = getComputedStyle(host);
    if (r.width < 120 || r.height < 30 || s.display === 'none' || s.visibility === 'hidden') return null;
    return {
      text: '发布',
      disabled: false,
      buttonish: true,
      shadowHost: 'xhs-publish-btn',
      width: Math.round(r.width),
      height: Math.round(r.height),
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      saveRatioX: 0.43,
      publishRatioX: 0.61,
      display: s.display,
      visibility: s.visibility,
    };
  })()`);
  const identityOk = !state.uploaded || state.filenameVisible || state.title === xhsTitle;
  const expectedDescription = compactText(xhsDescription);
  const actualDescription = compactText(state.plainText || '');
  const descriptionOk = !expectedDescription || actualDescription === expectedDescription;
  const receipt = expectedReceipts.cover || null;
  const receiptMatches = Boolean(receipt
    && receipt.assetPath === xhsCoverPath
    && receipt.ratio === '3:4'
    && receipt.afterUrl
    && state.coverBg.includes(receipt.afterUrl));
  const coverOk = xhsCustomCover
    ? receiptMatches && !state.uploading
    : Boolean(state.coverBg) && !state.uploading;
  const finalButton = buttons.find(button => button.buttonish) || buttons[0] || shadowPublishBtn || null;
  return {
    gates: {
      authenticated: state.loginRequired ? failedGate({ loginRequired: true }) : okGate({ url: PLATFORM_URLS.xiaohongshu }),
      draftIdentity: identityOk ? okGate({ expectedName: xhsVideoName, filenameVisible: state.filenameVisible }) : failedGate({ foreign: true, expectedName: xhsVideoName, actualTitle: state.title }),
      video: state.uploaded && !state.failed && !state.uploading
        ? okGate({ filename: xhsVideoName, stable: true })
        : failedGate({ filename: xhsVideoName, uploaded: state.uploaded, uploading: state.uploading, failed: state.failed }),
      title: state.title === xhsTitle ? okGate({ expected: xhsTitle, actual: state.title }) : failedGate({ expected: xhsTitle, actual: state.title }),
      tags: state.selected.length === xhsTopics.length && !state.plainResidue.length && !state.duplicate.length && descriptionOk
        ? okGate({ requested: xhsTopics, selected: state.selected, topicCounts: state.topicCounts, ...(expectedDescription ? { description: actualDescription } : {}) })
        : failedGate({ requested: xhsTopics, selected: state.selected, plainResidue: state.plainResidue, duplicate: state.duplicate, topicCounts: state.topicCounts, ...(expectedDescription ? { expectedDescription, actualDescription } : {}) }),
      original: state.originalEnabled ? okGate({ enabled: true }) : failedGate({ enabled: false }),
      cover: coverOk
        ? okGate({ custom: xhsCustomCover, background: state.coverBg, receipt })
        : failedGate({ custom: xhsCustomCover, background: state.coverBg, receipt, reason: xhsCustomCover && !receipt ? 'custom cover receipt missing' : 'cover not verified' }),
      noBlockingDialog: state.activeDialogs.length === 0 ? okGate({ active: [] }) : failedGate({ active: state.activeDialogs }),
      finalButton: finalButton && !finalButton.disabled ? okGate(finalButton) : failedGate({ buttons }),
    },
    evidence: { pageSample: state.text },
  };
}

async function waitXiaohongshuUploadCompletion(mode) {
  let stableSince = 0;
  for (let index = 0; index < 180; index += 1) {
    const current = await inspectXiaohongshu();
    const uploaded = current.gates.video.evidence?.uploaded || current.gates.video.ok;
    const uploading = current.gates.video.evidence?.uploading === true;
    if (uploaded && !uploading) {
      if (!stableSince) stableSince = Date.now();
      if (Date.now() - stableSince >= 10000) return { ...current, actions: { upload: { mode } } };
    } else {
      stableSince = 0;
    }
    await wait(5);
  }
  const after = await inspectXiaohongshu();
  return { ...after, actions: { upload: { mode } }, blocker: typedBlocker('UPLOAD_STALLED', '小红书视频没有在等待窗口内稳定完成', { retryable: true, evidence: after.gates.video.evidence }) };
}

async function uploadXiaohongshu() {
  const before = await inspectXiaohongshu();
  if (before.gates.video.ok) return { ...before, actions: { upload: { mode: 'already_ready' } } };
  if (!before.gates.draftIdentity.ok) {
    return { ...before, blocker: typedBlocker('FOREIGN_DRAFT', '小红书当前编辑器属于其他视频草稿', { evidence: before.gates.draftIdentity.evidence }) };
  }
  if (before.gates.video.evidence?.uploading === true) {
    return await waitXiaohongshuUploadCompletion('resume_existing');
  }
  const exposed = await js(String.raw`(() => {
    const videoLike = value => /video|\.(mp4|mov|flv|f4v|mkv|rmvb?|m4v|mpg|mpeg|ts)\b/i.test(value || '')
    const input = [...document.querySelectorAll('input[type=file]')].find(el => videoLike(el.accept))
    if (!input) return { ok: false, reason: 'xiaohongshu video input missing' }
    input.id = 'vp2-xhs-video'
    return { ok: true, selector: '#vp2-xhs-video', accept: input.accept || '' }
  })()`);
  if (!exposed.ok) return { ...before, blocker: typedBlocker('SELECTOR_DRIFT', exposed.reason) };
  try {
    await uploadFile(exposed.selector, videoPath);
  } catch (error) {
    return { ...before, blocker: typedBlocker('UPLOAD_NOT_STARTED', `小红书文件注入失败: ${String(error?.message || error)}`, { retryable: true }) };
  }
  return await waitXiaohongshuUploadCompletion('injected');
}

async function activateXhsTopicLifecycle() {
  await cdp('Page.bringToFront', {}).catch(() => {});
  await cdp('Page.setWebLifecycleState', { state: 'active' }).catch(() => {});
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await wait(.35);
  const state=await js(String.raw`(() => ({visibility:document.visibilityState,hasFocus:document.hasFocus()}))()`);
  return state.visibility==='visible'&&state.hasFocus
    ? {ok:true,...state}
    : {ok:false,reason:'xiaohongshu topic page did not become visible and focused',...state};
}

async function rebuildXhsTopics() {
  const attempts=[];
  for(let rebuildAttempt=1;rebuildAttempt<=3;rebuildAttempt+=1){
    const lifecycle=await activateXhsTopicLifecycle();
    if(!lifecycle.ok)return {...lifecycle,attempts};
    const cleared = await js(String.raw`(() => {
      const editors = [...document.querySelectorAll('[contenteditable="true"], [contenteditable=""]')]
      const editor = editors.find(el => el.querySelector('a') || /话题|creator-editor/i.test(String(el.className || ''))) || editors[0]
      if (!editor) return { ok: false, reason: 'xiaohongshu topic editor missing' }
      editor.focus()
      const selection = window.getSelection(); const range = document.createRange()
      range.selectNodeContents(editor); selection.removeAllRanges(); selection.addRange(range)
      document.execCommand('delete', false)
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward' }))
      return { ok: String(editor.innerText || editor.textContent || '').replace(/[\s\u200b]/g, '') === '' }
    })()`);
    if (!cleared.ok) return {...cleared,attempts};
    if (xhsDescription) {
      const proseInserted = await js(String.raw`((value) => {
        const compact = v => String(v || '').replace(/\s+/g, ' ').trim()
        const editors = [...document.querySelectorAll('[contenteditable="true"], [contenteditable=""]')]
        const editor = editors.find(el => el.querySelector('a') || /话题|creator-editor/i.test(String(el.className || ''))) || editors[0]
        if (!editor) return { ok: false, reason: 'xiaohongshu prose editor missing' }
        editor.focus()
        const selection = window.getSelection(); const range = document.createRange()
        range.selectNodeContents(editor); range.collapse(false); selection.removeAllRanges(); selection.addRange(range)
        document.execCommand('insertText', false, value + '\n\n')
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }))
        const actual = compact(editor.innerText || editor.textContent || '')
        return { ok: actual === compact(value), actual }
      })(${JSON.stringify(xhsDescription)})`);
      if (!proseInserted.ok) {
        attempts.push({ rebuildAttempt, reason: 'xiaohongshu prose body did not persist', proseInserted });
        if (rebuildAttempt < 3) await wait(2 * rebuildAttempt);
        continue;
      }
      await wait(0.3);
    }
    if(rebuildAttempt>1)await wait(1.5*rebuildAttempt);
    let failure=null;
    for (const tag of xhsTopics) {
    const queryTag = String(tag).replace(/\s+/g, '');
    const started = await js(String.raw`(() => {
      const editors = [...document.querySelectorAll('[contenteditable="true"], [contenteditable=""]')]
      const editor = editors.find(el => /话题|creator-editor/i.test(String(el.className || ''))) || editors[0]
      if (!editor) return { ok: false, reason: 'xiaohongshu topic editor lost focus' }
      const topicButton = document.querySelector('button.contentBtn.topic-btn, #topicBtn')
      if (!topicButton) return { ok: false, reason: 'xiaohongshu native topic button missing' }
      // The sticky publish footer can visually cover this toolbar near the viewport
      // bottom, so a real pointer click may land on the footer. Calling the native
      // Vue click handler still uses the site's own editor command to begin a topic.
      topicButton.click()
      editor.focus(); const selection = window.getSelection(); const range = document.createRange()
      range.selectNodeContents(editor); range.collapse(false); selection.removeAllRanges(); selection.addRange(range)
      const text = String(editor.innerText || editor.textContent || '')
      return { ok: document.activeElement === editor && text.trimEnd().endsWith('#'), active: document.activeElement === editor, text }
    })()`);
    if (!started.ok) { failure={ ...started, reason: started.reason || 'xiaohongshu native topic entry did not start',tag }; break; }
    await cdp('Input.insertText', { text: queryTag });
    await wait(1.2);
    const typed=await js(String.raw`((tag) => {const editors=[...document.querySelectorAll('[contenteditable="true"],[contenteditable=""]')];const editor=editors.find(el=>/话题|creator-editor/i.test(String(el.className||'')))||editors[0];const text=String(editor?.innerText||editor?.textContent||'').replace(/\u200b/g,'').trimEnd();return {ok:text.replace(/\s+/g,'').toLowerCase().endsWith(('#'+String(tag)).toLowerCase()),text}})(${JSON.stringify(queryTag)})`);
    if(!typed.ok){failure={ok:false,reason:'xiaohongshu topic query did not persist exactly',tag,typed};break;}
    let clicked = null;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      clicked = await js(String.raw`((tag) => {
      const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
      const normalize = value => String(value || '').replace(/\s+/g, '').toLowerCase()
      const tagLower = normalize(tag)
      const scopes = [...document.querySelectorAll('#creator-editor-topic-container, [data-tippy-root], .tippy-box, .tippy-content')]
      const rows = scopes.flatMap(scope => [...scope.querySelectorAll('.item, [role="option"], div, li')])
        .map(el => ({ el, text: compact(el.querySelector('.name')?.innerText || el.innerText || el.textContent || ''), rect: el.getBoundingClientRect() }))
        .filter(item => item.rect.width > 20 && item.rect.height > 10 && item.rect.height < 100)
        .map(item => {const match=item.text.match(/(?:\[话题\]\s*)?#([^\s#]+)/)||item.text.match(/^([^\s#]+)/);return {...item,topic:normalize(match?.[1]||'')}})
        .filter(item => item.topic === tagLower)
        .sort((a, b) => (a.rect.width*a.rect.height)-(b.rect.width*b.rect.height) || a.text.length-b.text.length)
      const row = rows[0]
      if (!row) return { ok: false, reason: 'exact topic suggestion missing', tag, visible: scopes.flatMap(scope=>[...scope.querySelectorAll('.item,[role="option"],li')]).map(el=>compact(el.innerText||el.textContent||'')).filter(Boolean).slice(0,12) }
      row.el.click(); return { ok: true, text: row.text }
    })(${JSON.stringify(queryTag)})`);
      if (clicked.ok) break;
      await wait(0.75);
    }
    if (!clicked.ok) { failure={...clicked,tag}; break; }
    await wait(1.2);
    const committed = await js(String.raw`((tag) => [...document.querySelectorAll('[contenteditable] a')]
      .some(el => {let name='';try{name=JSON.parse(el.getAttribute('data-topic')||'{}').name||''}catch{};if(!name)name=String(el.innerText||el.textContent||'').replace(/^#|\[话题\]#.*$/g,'');return name.replace(/\s+/g,'').toLowerCase()===String(tag).replace(/\s+/g,'').toLowerCase()}))(${JSON.stringify(tag)})`);
    if (!committed) { failure={ ok: false, reason: 'topic entity did not commit', tag }; break; }
    await cdp('Input.insertText', { text: ' ' });
    }
    if(!failure){
      const verified=await inspectXiaohongshu();
      if(verified.gates.tags.ok)return {ok:true,rebuildAttempt,attempts:[...attempts,{rebuildAttempt,result:'committed'}]};
      failure={ok:false,reason:'xiaohongshu topic entities did not pass exact post-build verification',evidence:verified.gates.tags.evidence};
    }
    attempts.push({rebuildAttempt,...failure});
    if(rebuildAttempt<3)await wait(2*rebuildAttempt);
  }
  const last=attempts.at(-1)||{};
  return {ok:false,reason:'xiaohongshu exact topics did not commit after bounded whole-set rebuilds',lastFailure:last,attempts};
}

async function ensureXhsOriginal() {
  await removeExactStaleMask(/笔记完成原创声明后|原创声明须知|声明原创/);
  let inspected = await inspectXiaohongshu();
  if (inspected.gates.original.ok) return { ok: true, already: true };
  const control = await js(String.raw`(() => {
    const compact = value => String(value || '').replace(/\s+/g, ' ').trim()
    const labels = [...document.querySelectorAll('div,section,label,span')].filter(el => compact(el.innerText || el.textContent || '') === '原创声明').sort((a,b)=>{const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();return ar.width*ar.height-br.width*br.height})
    const label=labels[0]||null;const ancestors=[];for(let el=label;el&&ancestors.length<8;el=el.parentElement)ancestors.push(el)
    const selectors='.custom-switch-switch, .d-switch, [role="switch"], input[type="checkbox"]'
    const row=ancestors.find(el=>el.matches?.(selectors)||el.querySelector?.(selectors))||ancestors.find(el=>{const s=getComputedStyle(el);return compact(el.innerText||el.textContent||'')==='原创声明'&&(parseFloat(s.borderRadius)>0||s.backgroundColor!=='rgba(0, 0, 0, 0)')})||label?.parentElement
    const target=(row?.matches?.(selectors)?row:row?.querySelector(selectors))||row
    if (!target) return { ok: false, reason: 'xiaohongshu original switch missing' }
    target.id='vp2-xhs-original-control';target.scrollIntoView({block:'center',inline:'center'});return {ok:true,selector:'#vp2-xhs-original-control',className:String(target.className||''),tag:target.tagName,role:target.getAttribute?.('role')||''}
  })()`);
  if (!control.ok) return control;
  await click(control.selector,{label:'enable xhs original declaration'}).catch(()=>{});
  await wait(1.5);
  const modalResult = await js(String.raw`(() => {
    const modal = [...document.querySelectorAll('.d-modal')].find(el => /笔记完成原创声明后|原创声明须知/.test(el.innerText || el.textContent || ''))
    if (!modal) return { ok: true, modal: false }
    const checkbox = modal.querySelector('.d-checkbox, input[type="checkbox"]')
    const input = modal.querySelector('input[type="checkbox"]')
    if (input && !input.checked) (checkbox || input).click()
    const button = [...modal.querySelectorAll('button')].find(el => String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() === '声明原创')
    if (!button || button.disabled) return { ok: false, reason: 'xiaohongshu original confirm disabled' }
    button.click(); return { ok: true, modal: true }
  })()`);
  await wait(2);
  await removeExactStaleMask(/笔记完成原创声明后|原创声明须知|声明原创/);
  inspected = await inspectXiaohongshu();
  return inspected.gates.original.ok ? { ok: true, control, modalResult } : { ok: false, reason: 'xiaohongshu original declaration did not persist', control, modalResult };
}

async function uploadXhsCover() {
  if (!xhsCustomCover) return { ok: true, skipped: true };
  const before = await js(String.raw`(() => { const el=document.querySelector('.cover-plugin-preview .default.row, .cover-plugin-preview .default.column'); return el ? getComputedStyle(el).backgroundImage : '' })()`);
  let tab = { ok: false, reason: 'xiaohongshu upload-cover tab did not become visible' };
  for (let attempt = 0; attempt < 2 && !tab.ok; attempt += 1) {
    await removeExactStaleMask(/设置封面|编辑封面/);
    const trigger = await js(String.raw`(() => {
      const visible = el => { const r=el.getBoundingClientRect(), s=getComputedStyle(el); return r.width>8 && r.height>8 && s.display!=='none' && s.visibility!=='hidden' }
      const entry = [...document.querySelectorAll('.cover-edit-entry')].find(visible)
        || [...document.querySelectorAll('div, span, button')].find(el => {
          const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
          const r = el.getBoundingClientRect();
          return /^编辑封面/.test(text) && r.width > 20 && r.height > 12 && r.height < 80 && visible(el);
        })
        || [...document.querySelectorAll('.cover-plugin-preview .default.row, .cover-plugin-preview .default.column')].find(visible)
      if (!entry) return { ok: false, reason: 'xiaohongshu cover edit entry missing' }
      entry.id = 'vp2-xhs-cover-entry'
      entry.scrollIntoView({ block: 'center', inline: 'center' })
      return { ok: true, selector: '#vp2-xhs-cover-entry', className: String(entry.className || '') }
    })()`);
    if (!trigger.ok) {
      tab = trigger;
      continue;
    }
    try {
      await click(trigger.selector, { label: 'open xhs cover editor' });
    } catch (error) {
      tab = { ok: false, reason: `xiaohongshu cover preview click failed: ${String(error?.message || error)}` };
      continue;
    }
    for (let index = 0; index < 20; index += 1) {
      const exposed = await js(String.raw`(() => {
        const compact=value=>String(value||'').replace(/\s+/g,' ').trim()
        const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>10&&r.height>10&&s.display!=='none'&&s.visibility!=='hidden'}
        const item=[...document.querySelectorAll('.d-tabs-header')]
          .find(el=>compact(el.innerText||el.textContent||'')==='上传封面'&&visible(el))
        if(item){item.id='vp2-xhs-upload-cover-tab';item.scrollIntoView({block:'center',inline:'center'});return {ok:true,mode:'tab',selector:'#vp2-xhs-upload-cover-tab'}}
        const modal=[...document.querySelectorAll('.d-modal,[role="dialog"],[class*="modal"]')].find(el=>visible(el)&&/设置封面|编辑封面|封面/.test(compact(el.innerText||el.textContent||'')))
        const uploadButton=[...(modal?.querySelectorAll('.upload-btn,button,div')||[])].find(el=>/^(上传图片|上传封面)$/.test(compact(el.innerText||el.textContent||''))&&visible(el))
        const modalInput=[...(modal?.querySelectorAll('input[type=file]')||[])].find(el=>/image|png|jpe?g/i.test(el.accept||''))
        if(uploadButton&&modalInput)return {ok:true,mode:'direct'}
        const pageImageInput=[...document.querySelectorAll('input[type=file]')].find(el=>/image|png|jpe?g/i.test(el.accept||''))
        const confirmBtn=[...document.querySelectorAll('button,[role="button"]')].find(el=>visible(el)&&/^(确定|确认|完成)$/.test(compact(el.innerText||el.textContent||'')))
        return pageImageInput&&(modal||confirmBtn)?{ok:true,mode:'direct'}:{ok:false}
      })()`);
      if (exposed.ok) {
        if (exposed.mode === 'tab') {
          try {
            await click(exposed.selector, { label: 'activate xhs upload-cover tab' });
          } catch (error) {
            tab = { ok: false, reason: `xiaohongshu upload-cover tab click failed: ${String(error?.message || error)}` };
            break;
          }
        }
        tab = { ok: true, mode: exposed.mode, attempt: attempt + 1, waited: index * 0.5 };
        break;
      }
      await wait(0.5);
    }
  }
  if (!tab.ok) return tab;
  await wait(1);
  const exposed = await js(String.raw`(() => {
    const modal=[...document.querySelectorAll('.d-modal,[role="dialog"],[class*="modal"]')].find(el=>/设置封面|编辑封面|封面/.test(el.innerText||el.textContent||''))
    const input=[...(modal?.querySelectorAll('input[type=file]')||[])].find(el=>/image|png|jpe?g/i.test(el.accept||''))
      || [...document.querySelectorAll('input[type=file]')].find(el=>/image|png|jpe?g/i.test(el.accept||''))
    if(!input)return {ok:false,reason:'xiaohongshu cover input missing'}
    input.id='vp2-xhs-cover'; return {ok:true,selector:'#vp2-xhs-cover',accept:input.accept||''}
  })()`);
  if (!exposed.ok) return exposed;
  try { await uploadFile(exposed.selector, xhsCoverPath); } catch (error) { return { ok: false, reason: String(error?.message || error) }; }
  await wait(2);
  const ratio = await js(String.raw`(() => {
    const items=[...document.querySelectorAll('.crop-ratio-item')]
    if(!items.length)return {ok:true,skipped:true}
    const item=items.find(el=>String(el.innerText||el.textContent||'').replace(/\s+/g,' ').trim()==='3:4')
    if(!item)return {ok:false,reason:'xiaohongshu crop ratios are visible but 3:4 is missing'}
    item.click(); return {ok:true,className:String(item.className||'')}
  })()`);
  if (!ratio.ok) return ratio;
  await wait(1);
  let confirmedAny = false;
  for (let step = 0; step < 2; step += 1) {
    const confirmed = await js(String.raw`(() => {
      const compact=value=>String(value||'').replace(/\s+/g,' ').trim()
      const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>10&&r.height>10&&s.display!=='none'&&s.visibility!=='hidden'}
      const modals=[...document.querySelectorAll('.d-modal,[role="dialog"],[class*="modal"]')].filter(visible)
      const modal=modals.find(el=>/设置封面|编辑封面|封面/.test(compact(el.innerText||el.textContent||'')))||modals.at(-1)
      const scope=modal||document
      const button=[...scope.querySelectorAll('button,[role="button"]')]
        .filter(el=>visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&/^(确定|确认|完成)$/.test(compact(el.innerText||el.textContent||'')))
        .pop()
      if(!button)return {ok:false,hasModal:Boolean(modal),reason:'xiaohongshu cover confirm missing or disabled'}
      button.id='vp2-xhs-cover-confirm';button.scrollIntoView({block:'center',inline:'center'});return {ok:true,selector:'#vp2-xhs-cover-confirm',text:compact(button.innerText||button.textContent||'')}
    })()`);
    if (!confirmed.ok) {
      if (confirmedAny && !confirmed.hasModal) break;
      return confirmed;
    }
    try {
      await click(confirmed.selector, { label: 'confirm xhs cover' });
      confirmedAny = true;
    } catch (error) {
      return { ok: false, reason: `xiaohongshu cover confirm click failed: ${String(error?.message || error)}` };
    }
    await wait(1.5);
  }
  let after = '';
  for (let index = 0; index < 60; index += 1) {
    const current = await js(String.raw`(() => { const el=document.querySelector('.cover-plugin-preview .default.row, .cover-plugin-preview .default.column'); const text=document.body.innerText||''; return {bg:el?getComputedStyle(el).backgroundImage:'',uploading:/封面上传中|正在上传|处理中/.test(text)} })()`);
    after = current.bg;
    if (after && after !== before && !current.uploading) break;
    await wait(2);
  }
  await removeExactStaleMask(/设置封面|编辑封面/);
  if (!after || after === before) return { ok: false, reason: 'xiaohongshu cover preview did not change', before, after };
  const url = (after.match(/url\(["']?([^"')]+)/) || [])[1] || after;
  return { ok: true, receipt: { assetPath: xhsCoverPath, ratio: '3:4', beforeUrl: before, afterUrl: url } };
}

async function mutateXiaohongshu() {
  const before = await inspectXiaohongshu();
  if (!before.gates.video.ok) return { ...before, blocker: typedBlocker('STATE_AMBIGUOUS', '小红书没有可修复的已上传视频') };
  const actions = {};
  if (!before.gates.title.ok) actions.title = await setNativeInputValue('input[placeholder*="填写标题"]', xhsTitle);
  const afterTitle = await inspectXiaohongshu();
  if (!afterTitle.gates.tags.ok) actions.tags = await rebuildXhsTopics();
  if (actions.tags && !actions.tags.ok) return { ...(await inspectXiaohongshu()), blocker: typedBlocker('ACTION_FAILED', actions.tags.reason, { evidence: actions.tags }) };
  actions.original = await ensureXhsOriginal();
  if (!actions.original.ok) return { ...(await inspectXiaohongshu()), blocker: typedBlocker('ACTION_FAILED', actions.original.reason, { evidence: actions.original }) };
  actions.cover = await uploadXhsCover();
  if (!actions.cover.ok) return { ...(await inspectXiaohongshu()), blocker: typedBlocker('PLATFORM_REJECTED_ASSET', actions.cover.reason, { retryable: true, evidence: actions.cover }) };
  const receipts = actions.cover.receipt ? { cover: actions.cover.receipt } : {};
  actions.receiptCheckpoint = checkpointReceipts(receipts);
  const previousReceipts = expectedReceipts;
  expectedReceipts.cover = receipts.cover || expectedReceipts.cover;
  const after = await inspectXiaohongshu();
  Object.assign(expectedReceipts, previousReceipts, receipts);
  return { ...after, actions, receipts };
}

async function publishPlatform() {
  const pre = await inspectXiaohongshu();
  if (!pre.gates.title.ok || !pre.gates.video.ok) {
    return { published: false, finalPublishClicked: false, blocker: typedBlocker('STATE_AMBIGUOUS', '小红书发布前标题或视频未就绪', { evidence: { title: pre.gates.title, video: pre.gates.video } }) };
  }
  const clickPublishBar = async (ratioX, label) => {
    const hostRect = await js(String.raw`(() => {
      const el = document.querySelector('xhs-publish-btn');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    })()`);
    if (hostRect && hostRect.w > 120 && hostRect.h > 30) {
      await click([hostRect.x + hostRect.w * ratioX, hostRect.y + hostRect.h * 0.5], { label });
      return { ok: true, mode: 'xhs-publish-btn', hostRect };
    }
    const sel = label.includes('save') ? /^(暂存离开|存草稿)$/ : /^(发布|发布笔记)$/;
    const btn = await js(String.raw`((src) => {
      const re = new RegExp(src);
      const hit = [...document.querySelectorAll('button,[role="button"]')].find(el => re.test(String(el.innerText || '').trim()) && !el.disabled && el.getBoundingClientRect().width > 20);
      if (!hit) return null;
      hit.id = 'vp2-xhs-pub-action';
      return '#vp2-xhs-pub-action';
    })(${JSON.stringify(sel.source)})`);
    if (!btn) return { ok: false, reason: `xhs control missing: ${label}` };
    await click(btn, { label });
    return { ok: true, mode: 'dom-button' };
  };

  // Save draft -> full-page reload unguarded editor -> verify -> real publish click.
  const guardBefore = await inspectFinalPublishGuard();
  if (guardBefore.armed) {
    const saved = await clickPublishBar(0.43, 'save xhs draft before clean publish');
    if (!saved.ok) return { published: false, finalPublishClicked: false, blocker: typedBlocker('ACTION_FAILED', saved.reason, { evidence: saved }) };
    await wait(4);
    await gotoAndWait(PLATFORM_URLS.xiaohongshu, { timeout: 45, settle: 3 });
    const guardAfter = await inspectFinalPublishGuard();
    if (guardAfter.armed) {
      return { published: false, finalPublishClicked: false, blocker: typedBlocker('STATE_AMBIGUOUS', '小红书重加载后发布保护仍未卸载', { evidence: guardAfter }) };
    }
    const openedBox = await js(String.raw`(() => {
      const el = [...document.querySelectorAll('div,span,button')].find(e => /草稿箱\s*\(\d+\)/.test(String(e.innerText || '').trim()) && e.getBoundingClientRect().width > 20 && e.getBoundingClientRect().height < 60);
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!openedBox) return { published: false, finalPublishClicked: false, blocker: typedBlocker('SELECTOR_DRIFT', '小红书草稿箱入口未找到') };
    await wait(2);
    const openedDraft = await js(String.raw`((title) => {
      const cards = [...document.querySelectorAll('div')].filter(e => String(e.innerText || '').includes(title) && e.getBoundingClientRect().width > 80 && e.getBoundingClientRect().height > 40 && e.getBoundingClientRect().height < 400);
      const card = cards[cards.length - 1];
      if (!card) return false;
      const edit = [...card.querySelectorAll('button,span,a,div')].find(e => String(e.innerText || '').trim() === '编辑' && e.getBoundingClientRect().width > 10);
      if (edit) { edit.click(); return true; }
      card.click();
      return true;
    })(${JSON.stringify(xhsTitle)})`);
    if (!openedDraft) return { published: false, finalPublishClicked: false, blocker: typedBlocker('STATE_AMBIGUOUS', '小红书草稿箱未找到匹配稿件') };
    await wait(4);
  }
  const cleanState = await inspectXiaohongshu();
  if (!cleanState.gates.title.ok) {
    return { published: false, finalPublishClicked: false, blocker: typedBlocker('STATE_AMBIGUOUS', '小红书干净草稿标题不一致', { evidence: cleanState.gates.title }) };
  }
  const clicked = await clickPublishBar(0.61, 'authorized publish xhs note');
  if (!clicked.ok) return { published: false, finalPublishClicked: false, blocker: typedBlocker('ACTION_FAILED', clicked.reason, { evidence: clicked }) };
  await wait(6);
  const doneText = await js(String.raw`(() => String(document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 600))()`);
  const published = /发布成功|审核中|笔记管理/.test(doneText) || !/publish\/publish/.test(await js(String.raw`(() => location.href)()`));
  return {
    published,
    finalPublishClicked: true,
    liveUrl: null,
    evidence: { clicked, doneSample: doneText.slice(0, 260) },
    ...(published ? {} : { blocker: typedBlocker('STATE_AMBIGUOUS', '已点击小红书发布，但未回读到成功状态', { evidence: { doneText } }) }),
  };
}

async function runPlatformPhase() {
  if (phase === 'inspect' || phase === 'verify') return await inspectXiaohongshu();
  if (phase === 'upload') return await uploadXiaohongshu();
  if (phase === 'mutate') return await mutateXiaohongshu();
  return { ...(await inspectXiaohongshu()), blocker: typedBlocker('ACTION_FAILED', `unsupported Xiaohongshu phase: ${phase}`) };
}
