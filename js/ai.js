// ══ AI COACH CHAT & INDEXEDDB HISTORY ══════════════════════════
const FITDASH_AI_CHAT_DB = 'fitdash_ai_chats_v1';
const FITDASH_AI_CHAT_DB_VERSION = 1;
const MAX_AI_CHAT_IMPORT_BYTES = 5 * 1024 * 1024;
const AI_CHAT_EXPORT_APP = 'fitdash-ai-chats';
const AI_CHAT_EXPORT_VERSION = 1;
const AI_CHAT_ACTIVE_META_ID = 'active_thread';

let chatHistory = safeLoad('fitdash_chat', []);
if(!Array.isArray(chatHistory)) chatHistory = [];
let chatStreaming = false;
let activeChatId = null;
let activeChatCreatedAt = null;
let activeChatTitle = '';
let chatHistoryOpen = false;
let aiContextEnabled = safeLoad('fitdash_ai_context', true) !== false;
let _chatHistoryConfirmClear = false;
let _chatHistoryPasteOpen = false;
let _aiChatDbPromise = null;
let _aiChatIdbUnavailable = false;

function openAIChatDb() {
  if(_aiChatIdbUnavailable || typeof indexedDB === 'undefined') return Promise.resolve(null);
  if(_aiChatDbPromise) return _aiChatDbPromise;
  _aiChatDbPromise = new Promise(resolve => {
    try {
      const req = indexedDB.open(FITDASH_AI_CHAT_DB, FITDASH_AI_CHAT_DB_VERSION);
      req.onupgradeneeded = event => {
        try {
          const db = event.target.result;
          if(!db.objectStoreNames.contains('chats')) db.createObjectStore('chats', { keyPath: 'id' });
          if(!db.objectStoreNames.contains('chat_meta')) db.createObjectStore('chat_meta', { keyPath: 'id' });
        } catch(_) {}
      };
      req.onblocked = () => {
        _aiChatDbPromise = null;
        resolve(null);
      };
      req.onsuccess = event => {
        const db = event.target.result;
        db.onversionchange = () => {
          try { db.close(); } catch(_) {}
          _aiChatDbPromise = null;
        };
        db.onclose = () => {
          _aiChatDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        _aiChatIdbUnavailable = true;
        _aiChatDbPromise = null;
        resolve(null);
      };
    } catch(_) {
      _aiChatIdbUnavailable = true;
      _aiChatDbPromise = null;
      resolve(null);
    }
  });
  return _aiChatDbPromise;
}

async function idbRun(storeName, mode, op) {
  const db = await openAIChatDb();
  if(!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = op(store);
      let result;
      req.onsuccess = () => { result = req.result; };
      tx.oncomplete = () => resolve(result === undefined ? (mode === 'readonly' ? null : true) : result);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch(_) {
      resolve(null);
    }
  });
}

function idbGet(storeName, key) { return idbRun(storeName, 'readonly', s => s.get(key)); }
function idbPut(storeName, val) { return idbRun(storeName, 'readwrite', s => s.put(val)); }
function idbDelete(storeName, key) { return idbRun(storeName, 'readwrite', s => s.delete(key)); }
function idbGetAll(storeName) { return idbRun(storeName, 'readonly', s => s.getAll()).then(r => Array.isArray(r) ? r : []); }
function idbClear(storeName) { return idbRun(storeName, 'readwrite', s => s.clear()); }

function generateChatId() {
  if(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return 'chat_' + crypto.randomUUID();
  }
  return 'chat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
}

function deriveChatTitle(messages) {
  const firstUser = (messages || []).find(m => m && m.role === 'user' && typeof m.content === 'string' && m.content.trim());
  if(!firstUser) return 'New chat';
  const collapsed = firstUser.content.trim().replace(/\s+/g, ' ');
  return collapsed.length > 60 ? collapsed.slice(0, 60).trimEnd() + '…' : collapsed;
}

function getPersistableChatMessages(list) {
  if(!Array.isArray(list)) return [];
  return list
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && !m.isError && typeof m.content === 'string' && m.content.trim() && !isUIErrorMessage(m.content))
    .map(m => ({
      role: m.role,
      content: m.content,
      ts: Number.isFinite(Number(m.ts)) ? Number(m.ts) : Date.now()
    }));
}

async function saveChatThreadToDb() {
  const msgs = getPersistableChatMessages(chatHistory);
  if(!msgs.length) return null;
  const now = Date.now();
  if(!activeChatId) activeChatId = generateChatId();
  if(!activeChatCreatedAt) activeChatCreatedAt = msgs[0].ts || now;
  activeChatTitle = deriveChatTitle(msgs);
  const thread = {
    id: activeChatId,
    title: activeChatTitle,
    createdAt: activeChatCreatedAt,
    updatedAt: now,
    messages: msgs
  };
  await idbPut('chats', thread);
  await idbPut('chat_meta', { id: AI_CHAT_ACTIVE_META_ID, chatId: activeChatId, updatedAt: now });
  if(chatHistoryOpen) renderChatHistory();
  return thread;
}

async function initAIChatHistory() {
  const db = await openAIChatDb();
  if(!db) return;
  try {
    const meta = await idbGet('chat_meta', AI_CHAT_ACTIVE_META_ID);
    if(meta && meta.chatId) {
      const thread = await idbGet('chats', meta.chatId);
      if(thread && Array.isArray(thread.messages) && thread.messages.length) {
        activeChatId = thread.id;
        activeChatCreatedAt = thread.createdAt || Date.now();
        activeChatTitle = thread.title || deriveChatTitle(thread.messages);
        chatHistory = thread.messages.slice();
        save('fitdash_chat', chatHistory.slice(-20));
        renderChatMessages();
        return;
      }
    }
    const seed = getPersistableChatMessages(chatHistory);
    if(seed.length) {
      await saveChatThreadToDb();
    }
  } catch(_) {}
}

function setChatHistoryView(open) {
  chatHistoryOpen = !!open;
  const histPanel = document.getElementById('chat-history-panel');
  const ctxBar = document.getElementById('chat-context-bar');
  const msgEl = document.getElementById('chat-messages');
  const chipsEl = document.getElementById('chat-chips') || document.querySelector('#ai-chat-panel .chat-chips');
  const inputWrap = document.querySelector('#ai-chat-panel .chat-input-wrap');
  const histBtn = document.getElementById('chat-history-btn');
  if(histPanel) histPanel.hidden = !chatHistoryOpen;
  if(ctxBar) ctxBar.style.display = chatHistoryOpen ? 'none' : '';
  if(msgEl) msgEl.style.display = chatHistoryOpen ? 'none' : '';
  if(chipsEl) chipsEl.style.display = chatHistoryOpen ? 'none' : '';
  if(inputWrap) inputWrap.style.display = chatHistoryOpen ? 'none' : '';
  if(histBtn) {
    histBtn.classList.toggle('active', chatHistoryOpen);
    histBtn.setAttribute('aria-pressed', chatHistoryOpen ? 'true' : 'false');
  }
}

function toggleChatHistory() {
  if(chatHistoryOpen) {
    setChatHistoryView(false);
    return;
  }
  _chatHistoryConfirmClear = false;
  _chatHistoryPasteOpen = false;
  setChatHistoryView(true);
  renderChatHistory();
}

async function startNewChat() {
  if(chatStreaming) return;
  activeChatId = null;
  activeChatCreatedAt = null;
  activeChatTitle = '';
  chatHistory = [];
  save('fitdash_chat', []);
  await idbDelete('chat_meta', AI_CHAT_ACTIVE_META_ID).catch(() => {});
  setChatHistoryView(false);
  renderChatMessages();
  const input = document.getElementById('chat-input');
  if(input) input.focus();
}

function formatChatThreadDate(ts) {
  const d = new Date(Number(ts) || Date.now());
  if(Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

async function renderChatHistory(statusMsg = '', statusKind = 'info') {
  const panel = document.getElementById('chat-history-panel');
  if(!panel) return;
  const threads = (await idbGetAll('chats')).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  const idbNotice = _aiChatIdbUnavailable ? 'IndexedDB is unavailable in this browser — history is kept for the current session only.' : '';
  const finalMsg = statusMsg || idbNotice;
  const finalKind = statusMsg ? statusKind : (idbNotice ? 'error' : 'info');

  let html = `
    <div class="chat-history-toolbar">
      <div class="chat-history-heading">Saved Chats (${threads.length})</div>
      <div class="chat-history-actions">
        <button type="button" class="chat-history-btn" onclick="exportChatHistoryJson()">⬇ Export JSON</button>
        <button type="button" class="chat-history-btn" onclick="document.getElementById('chat-history-import-file').click()">⬆ Import File</button>
        <input type="file" id="chat-history-import-file" accept=".json,application/json" hidden onchange="importChatHistoryFile(event)">
        <button type="button" class="chat-history-btn" onclick="_chatHistoryPasteOpen=!_chatHistoryPasteOpen;renderChatHistory()">📋 Paste JSON</button>
        ${threads.length ? '<button type="button" class="chat-history-btn danger" onclick="confirmClearAllChatHistory()">🗑 Clear All</button>' : ''}
      </div>
    </div>`;

  if(_chatHistoryConfirmClear) {
    html += `
      <div class="chat-history-confirm">
        <span>Delete all saved AI chat threads? This cannot be undone.</span>
        <div class="chat-history-actions">
          <button type="button" class="chat-history-btn danger" onclick="confirmClearAllChatHistory(true)">Yes, Clear All</button>
          <button type="button" class="chat-history-btn" onclick="confirmClearAllChatHistory(false)">Cancel</button>
        </div>
      </div>`;
  }

  if(_chatHistoryPasteOpen) {
    html += `
      <div class="chat-history-paste">
        <textarea id="chat-history-paste-input" placeholder='Paste exported Reprix AI chat JSON here...'></textarea>
        <div class="chat-history-actions">
          <button type="button" class="chat-history-btn" onclick="importChatHistoryPaste()">Import Pasted JSON</button>
          <button type="button" class="chat-history-btn" onclick="_chatHistoryPasteOpen=false;renderChatHistory()">Cancel</button>
        </div>
      </div>`;
  }

  html += `<div id="chat-history-status" class="chat-history-status${finalKind === 'error' ? ' error' : (finalKind === 'success' ? ' success' : '')}"${finalMsg ? '' : ' hidden'}>${escapeHtml(finalMsg)}</div>`;

  if(!threads.length) {
    html += '<div class="chat-history-empty">No saved chat threads yet. Send a message to start a thread.</div>';
  } else {
    html += '<div class="chat-history-list">' + threads.map(t => {
      const idEsc = escapeHtml(t.id);
      const count = Array.isArray(t.messages) ? t.messages.length : 0;
      const isActive = t.id === activeChatId;
      return `
        <div class="chat-history-item" data-active="${isActive ? 'true' : 'false'}">
          <button type="button" class="chat-history-item-main" data-chat-id="${idEsc}" onclick="openChatFromHistory(this.dataset.chatId)">
            <div class="chat-history-item-title">${escapeHtml(t.title || deriveChatTitle(t.messages))}</div>
            <div class="chat-history-item-meta">${escapeHtml(formatChatThreadDate(t.updatedAt || t.createdAt))} · ${count} msg${count === 1 ? '' : 's'}</div>
          </button>
          <button type="button" class="del-btn del-btn-sm" data-chat-id="${idEsc}" onclick="deleteChatFromHistory(this.dataset.chatId)" title="Delete chat" aria-label="Delete chat">×</button>
        </div>`;
    }).join('') + '</div>';
  }

  panel.innerHTML = html;
}

function setChatHistoryStatus(msg, kind = 'info') {
  const el = document.getElementById('chat-history-status');
  if(!el) return;
  el.textContent = msg;
  el.className = 'chat-history-status' + (kind === 'error' ? ' error' : (kind === 'success' ? ' success' : ''));
  el.hidden = !msg;
}

async function openChatFromHistory(id) {
  if(!id || chatStreaming) return;
  const thread = await idbGet('chats', id);
  if(!thread || !Array.isArray(thread.messages)) {
    setChatHistoryStatus('Could not load that chat thread.', 'error');
    return;
  }
  activeChatId = thread.id;
  activeChatCreatedAt = thread.createdAt || Date.now();
  activeChatTitle = thread.title || deriveChatTitle(thread.messages);
  chatHistory = thread.messages.slice();
  save('fitdash_chat', chatHistory.slice(-20));
  await idbPut('chat_meta', { id: AI_CHAT_ACTIVE_META_ID, chatId: activeChatId, updatedAt: Date.now() }).catch(() => {});
  setChatHistoryView(false);
  renderChatMessages();
}

async function deleteChatFromHistory(id) {
  if(chatStreaming || !id) return;
  await idbDelete('chats', id);
  if(activeChatId === id) {
    activeChatId = null;
    activeChatCreatedAt = null;
    activeChatTitle = '';
    chatHistory = [];
    save('fitdash_chat', []);
    await idbDelete('chat_meta', AI_CHAT_ACTIVE_META_ID).catch(() => {});
    renderChatMessages();
  }
  await renderChatHistory('Deleted chat thread.', 'success');
}

async function confirmClearAllChatHistory(confirmed) {
  if(chatStreaming) return;
  if(confirmed === undefined) {
    _chatHistoryConfirmClear = true;
    await renderChatHistory();
    return;
  }
  _chatHistoryConfirmClear = false;
  if(!confirmed) {
    await renderChatHistory();
    return;
  }
  await idbClear('chats');
  await idbClear('chat_meta');
  activeChatId = null;
  activeChatCreatedAt = null;
  activeChatTitle = '';
  chatHistory = [];
  save('fitdash_chat', []);
  renderChatMessages();
  await renderChatHistory('Cleared all chat history.', 'success');
}

async function exportChatHistoryJson() {
  const threads = (await idbGetAll('chats')).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  const payload = {
    app: AI_CHAT_EXPORT_APP,
    version: AI_CHAT_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    threads: threads.map(t => ({
      id: String(t.id),
      title: String(t.title || deriveChatTitle(t.messages)),
      createdAt: Number(t.createdAt) || Date.now(),
      updatedAt: Number(t.updatedAt) || Number(t.createdAt) || Date.now(),
      messages: getPersistableChatMessages(t.messages)
    }))
  };
  const json = JSON.stringify(payload, null, 2);
  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reprix-ai-chats-${getLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setChatHistoryStatus(`Exported ${payload.threads.length} chat thread(s) as JSON.`, 'success');
  } catch(_) {
    try {
      await navigator.clipboard.writeText(json);
      setChatHistoryStatus(`Copied ${payload.threads.length} chat thread(s) to clipboard.`, 'success');
    } catch(err) {
      setChatHistoryStatus('Export failed: could not download or copy JSON.', 'error');
    }
  }
}

async function mergeImportedChatThreads(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch(_) {
    setChatHistoryStatus('Invalid JSON file or text.', 'error');
    return;
  }
  if(!data || typeof data !== 'object' || Array.isArray(data) || data.app !== AI_CHAT_EXPORT_APP || data.version !== AI_CHAT_EXPORT_VERSION || !Array.isArray(data.threads)) {
    setChatHistoryStatus('Invalid chat backup format (expected fitdash-ai-chats v1).', 'error');
    return;
  }

  const existingList = await idbGetAll('chats');
  const byId = new Map(existingList.map(t => [t.id, t]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for(const rawThread of data.threads) {
    if(!rawThread || typeof rawThread !== 'object' || typeof rawThread.id !== 'string' || !rawThread.id.trim()) {
      skipped++;
      continue;
    }
    const cleanMsgs = Array.isArray(rawThread.messages)
      ? rawThread.messages
          .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim() && !isUIErrorMessage(m.content))
          .map(m => ({ role: m.role, content: m.content, ts: Number.isFinite(Number(m.ts)) ? Number(m.ts) : Date.now() }))
      : [];
    if(!cleanMsgs.length) {
      skipped++;
      continue;
    }
    const id = rawThread.id.trim();
    const createdAt = Number.isFinite(Number(rawThread.createdAt)) ? Number(rawThread.createdAt) : (cleanMsgs[0].ts || Date.now());
    const updatedAt = Number.isFinite(Number(rawThread.updatedAt)) ? Number(rawThread.updatedAt) : createdAt;
    const title = (typeof rawThread.title === 'string' && rawThread.title.trim()) ? rawThread.title.trim().slice(0, 80) : deriveChatTitle(cleanMsgs);
    const incoming = { id, title, createdAt, updatedAt, messages: cleanMsgs };

    const existing = byId.get(id);
    if(!existing) {
      await idbPut('chats', incoming);
      byId.set(id, incoming);
      added++;
    } else if(updatedAt > (Number(existing.updatedAt) || 0)) {
      await idbPut('chats', incoming);
      byId.set(id, incoming);
      updated++;
      if(activeChatId === id) {
        activeChatTitle = incoming.title;
        activeChatCreatedAt = incoming.createdAt;
        chatHistory = incoming.messages.slice();
        save('fitdash_chat', chatHistory.slice(-20));
        renderChatMessages();
      }
    } else {
      skipped++;
    }
  }

  _chatHistoryPasteOpen = false;
  await renderChatHistory(`Import complete: ${added} added, ${updated} updated, ${skipped} skipped.`, 'success');
}

function importChatHistoryFile(event) {
  const file = event && event.target && event.target.files && event.target.files[0];
  if(!file) return;
  if(file.size > MAX_AI_CHAT_IMPORT_BYTES) {
    setChatHistoryStatus(`File too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed is 5 MB.`, 'error');
    event.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = e => { mergeImportedChatThreads(String(e.target.result || '')); };
  reader.onerror = () => { setChatHistoryStatus('Failed to read the selected file.', 'error'); };
  reader.readAsText(file);
  event.target.value = '';
}

async function importChatHistoryPaste() {
  const textarea = document.getElementById('chat-history-paste-input');
  const raw = textarea ? textarea.value.trim() : '';
  if(!raw) {
    setChatHistoryStatus('Paste exported JSON first.', 'error');
    return;
  }
  const byteLen = typeof Blob !== 'undefined' ? new Blob([raw]).size : raw.length;
  if(byteLen > MAX_AI_CHAT_IMPORT_BYTES) {
    setChatHistoryStatus('Pasted JSON exceeds the 5 MB size limit.', 'error');
    return;
  }
  await mergeImportedChatThreads(raw);
}

function toggleAIContext() {
  aiContextEnabled = !aiContextEnabled;
  save('fitdash_ai_context', aiContextEnabled);
  updateAIChatContextBar();
  return aiContextEnabled;
}

function renderContextQuickChips(ctxOverride) {
  const chipsEl = document.getElementById('chat-chips')
    || (typeof document.querySelector === 'function' ? document.querySelector('#ai-chat-panel .chat-chips') : null);
  if(!chipsEl) return;
  const ctx = ctxOverride !== undefined
    ? ctxOverride
    : (typeof getActiveAppContext === 'function' ? getActiveAppContext() : null);
  const prompts = (ctx && Array.isArray(ctx.quickPrompts) && ctx.quickPrompts.length)
    ? ctx.quickPrompts.slice(0, 6)
    : null;
  if(!prompts) {
    chipsEl.innerHTML = `
      <button type="button" class="chat-chip" onclick="handleQuickChip('count')">🍽️ Count calories</button>
      <button type="button" class="chat-chip" onclick="handleQuickChip('plan')">📋 Create meal plan</button>
      <button type="button" class="chat-chip" onclick="handleQuickChip('progress')">📊 Analyze progress</button>
      <button type="button" class="chat-chip" onclick="handleQuickChip('calories')">🎯 Adjust calories</button>`;
    return;
  }
  chipsEl.innerHTML = prompts.map(item => {
    const label = typeof item === 'string' ? item : String((item && (item.label || item.text || item.prompt)) || '');
    const promptText = typeof item === 'string' ? item : String((item && (item.prompt || item.label || item.text)) || '');
    if(!label.trim() || !promptText.trim()) return '';
    return `<button type="button" class="chat-chip" data-prompt="${escapeHtml(promptText)}" onclick="sendContextPrompt(this.dataset.prompt)">${escapeHtml(label)}</button>`;
  }).filter(Boolean).join('');
}

function updateAIChatContextBar() {
  const bar = document.getElementById('chat-context-bar');
  const ctx = typeof getActiveAppContext === 'function' ? getActiveAppContext() : null;
  if(bar) {
    if(!ctx) {
      bar.innerHTML = '';
      if(bar.style) bar.style.display = 'none';
    } else {
      if(bar.style) bar.style.display = chatHistoryOpen ? 'none' : '';
      const titleText = String(ctx.title || ctx.module || 'Reprix');
      const label = aiContextEnabled
        ? `📍 Looking at: ${titleText}`
        : `📍 Context paused: ${titleText}`;
      bar.innerHTML = `
        <span class="chat-context-pill${aiContextEnabled ? '' : ' is-off'}">${escapeHtml(label)}</span>
        <button type="button" class="chat-context-toggle${aiContextEnabled ? ' active' : ''}" onclick="toggleAIContext()" aria-pressed="${aiContextEnabled ? 'true' : 'false'}">${aiContextEnabled ? 'ON' : 'OFF'}</button>`;
    }
  }
  renderContextQuickChips(ctx);
  return ctx;
}

function sendContextPrompt(promptText) {
  const text = String(promptText || '').trim();
  if(!text) return;
  const panel = document.getElementById('ai-chat-panel');
  if(panel && !panel.classList.contains('open')) toggleChat();
  if(typeof setChatHistoryView === 'function') setChatHistoryView(false);
  const input = document.getElementById('chat-input');
  if(!input) return;
  input.value = text;
  sendChatMessage();
}

function openAIWithContext(opts = {}) {
  const panel = document.getElementById('ai-chat-panel');
  if(panel && !panel.classList.contains('open')) {
    toggleChat();
  } else {
    if(typeof setChatHistoryView === 'function') setChatHistoryView(false);
    updateAIChatContextBar();
  }
  const input = document.getElementById('chat-input');
  if(opts && typeof opts.prompt === 'string' && opts.prompt.trim()) {
    const cleanPrompt = opts.prompt.trim();
    if(input) input.value = cleanPrompt;
    if(opts.autoSend || opts.send) {
      sendChatMessage(opts.webSearch ? { webSearch: true } : {});
      return;
    }
  } else if(opts && typeof opts.prefill === 'string' && input) {
    input.value = opts.prefill;
  }
  if(input && typeof input.focus === 'function') {
    try { input.focus(); } catch(_) {}
  }
}

function toggleChat() {
  const panel = document.getElementById('ai-chat-panel');
  const bubble = document.getElementById('ai-chat-bubble');
  if(!panel) return;
  const isOpen = panel.classList.toggle('open');
  if(bubble) bubble.classList.toggle('hidden', isOpen);
  if(typeof _syncAIBubbleVisibility === 'function') _syncAIBubbleVisibility();
  if (!isOpen) {
    setChatHistoryView(false);
  }
  // hide mobile action bar when chat is open to avoid overlap on small screens
  const mobileBar = document.getElementById('mobile-action-bar');
  if(mobileBar) mobileBar.style.display = isOpen ? 'none' : '';
  if(isOpen) {
    renderChatMessages();
    updateChatModelLabel();
    updateAIChatContextBar();
    refreshProviderModels(aiConfig.provider).then(list => { if(list) updateChatModelLabel(); }).catch(() => {});
    setTimeout(() => { const inp = document.getElementById('chat-input'); if(inp) inp.focus(); }, 300);
  }
}

function updateChatModelLabel() {
  if(typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();
  const el = document.getElementById('chat-model-label');
  if(!el) return;
  const models = getModelsForProvider(aiConfig.provider);
  let html = modelOptionsHtml(models, aiConfig.model);
  if(aiConfig.model && !models.some(m => m.id === aiConfig.model)) {
    html = `<option value="${escapeHtml(aiConfig.model)}" selected>${escapeHtml(aiConfig.model)}</option>` + html;
  }
  if(!html) html = '<option value="">No model</option>';
  el.innerHTML = html;
  el.value = aiConfig.model || '';
  el.title = 'Model: ' + (aiConfig.model || 'none');
}

function onChatModelChange(model) {
  if(model) setActiveModel(model);
  if(typeof renderNutritionAIStatus === 'function') renderNutritionAIStatus();
}

function renderChatMessages() {
  const el = document.getElementById('chat-messages');
  if(!el) return;
  if(!chatHistory.length) {
    el.innerHTML = `<div class="chat-msg system">👋 Hi! I'm your AI fitness coach. Ask me anything about nutrition, training, or your progress. Set up your API key in Settings first!</div>`;
    return;
  }
  const frag = document.createDocumentFragment();
  chatHistory.forEach(m => {
    const cls = m.role === 'user' ? 'user' : 'assistant';
    const msgEl = document.createElement('div');
    msgEl.className = `chat-msg ${cls}`;
    msgEl.innerHTML = m.role === 'user' ? escapeHtml(m.content) : formatAIResponse(m.content);
    if(cls === 'assistant' && !m.isError && !isUIErrorMessage(m.content)) {
      attachAIActions(msgEl, m.content);
    }
    frag.appendChild(msgEl);
  });
  el.innerHTML = '';
  el.appendChild(frag);
  el.scrollTop = el.scrollHeight;
}

function _stripAIMarkersForDisplay(text) {
  const str = String(text || '');
  let hadMarker = false;
  const markerRe = /\|\|\|FITDASH_(PLAN|CAL|FOOD|GOALS|EXERCISE|GROCERY|TEMPLATE)(?:\|\|\||\s+)([\s\S]*?)(?:\|\|\|)?END_\1\|\|\|/g;
  let cleaned = str.replace(markerRe, (_full, kind, inner) => {
    hadMarker = true;
    const trimmedInner = String(inner || '').trim();
    if((kind === 'FOOD' || kind === 'PLAN') && trimmedInner) {
      const fenced = trimmedInner.match(/^```(?:json)?\s*([\s\S]*?)```$/);
      const jsonCandidate = fenced ? fenced[1].trim() : trimmedInner;
      let isJson = false;
      try {
        JSON.parse(jsonCandidate);
        isJson = true;
      } catch(_) {}
      if(!isJson && parseMealPlanFromTextBlock(trimmedInner)) {
        return '\n' + trimmedInner + '\n';
      }
    }
    return '';
  });
  if(hadMarker) {
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
  }
  return cleaned;
}

function formatAIResponse(text) {
  // Convert markdown-style formatting to HTML strictly AFTER escaping raw text (XSS-safe)
  const escaped = escapeHtml(_stripAIMarkersForDisplay(text));

  const formatEmphasis = str => {
    let s = str;
    // Bold + italic (***text***)
    s = s.replace(/\*\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>');
    // Bold (**text**)
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Italic (*text*), avoiding ** and mid-word/spaced asterisks (e.g. 2*3*4, foo*bar*baz, 2 * 3)
    s = s.replace(/(^|[^\w*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?![\w*])/g, '$1<em>$2</em>');
    return s;
  };

  const formatInline = str => {
    const codeTokens = [];
    const linkTokens = [];
    // Protect inline code spans first so markdown syntax inside code is untouched
    let out = str.replace(/`([^`]+)`/g, (_m, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code style="background:var(--card2);padding:1px 5px;border-radius:3px;font-size:12px">${code}</code>`);
      return `<CODE_TOK_${idx}>`;
    });
    // Protect links (http/https only) so URLs are never altered by emphasis formatting
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
      const idx = linkTokens.length;
      linkTokens.push({ label, url });
      return `<LINK_TOK_${idx}>`;
    });
    out = formatEmphasis(out);
    out = out.replace(/<LINK_TOK_(\d+)>/g, (_m, idx) => {
      const item = linkTokens[Number(idx)];
      return `<a href="${item.url}" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">${formatEmphasis(item.label)}</a>`;
    });
    out = out.replace(/<CODE_TOK_(\d+)>/g, (_m, idx) => codeTokens[Number(idx)]);
    return out;
  };

  const lines = escaped.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let inTable = false;
  let tableHtml = '';
  let listType = null;
  let listItems = [];
  let quoteLines = [];

  const flushTable = () => {
    if(!inTable) return;
    if(tableHtml !== '<table>') {
      blocks.push({ isBlock: true, html: tableHtml + '</table>' });
    }
    inTable = false;
    tableHtml = '';
  };
  const flushList = () => {
    if(!listType) return;
    blocks.push({ isBlock: true, html: `<${listType} class="chat-md-list">${listItems.join('')}</${listType}>` });
    listType = null;
    listItems = [];
  };
  const flushQuote = () => {
    if(!quoteLines.length) return;
    blocks.push({ isBlock: true, html: `<blockquote class="chat-md-quote">${quoteLines.join('<br>')}</blockquote>` });
    quoteLines = [];
  };
  const flushAll = () => {
    flushTable();
    flushList();
    flushQuote();
  };

  for(let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Pipe tables
    if(line.length > 1 && line.startsWith('|') && line.endsWith('|')) {
      flushList();
      flushQuote();
      if(!inTable) { inTable = true; tableHtml = '<table>'; }
      const isSep = /^\|[\s\-:|]+\|$/.test(line);
      if(isSep) continue;
      const cells = line.split('|').filter(c => c.trim() !== '');
      const tag = !tableHtml.includes('<tr>') ? 'th' : 'td';
      tableHtml += '<tr>' + cells.map(c => `<${tag}>${formatInline(c.trim())}</${tag}>`).join('') + '</tr>';
      continue;
    }
    flushTable();

    // Horizontal rules (--- or *** alone on a line)
    if(/^(?:-\s*){3,}$/.test(line) || /^(?:\*\s*){3,}$/.test(line)) {
      flushList();
      flushQuote();
      blocks.push({ isBlock: true, html: '<hr class="chat-md-hr">' });
      continue;
    }

    // Headings (#, ##, ### ...)
    const headingMatch = line.match(/^#{1,6}\s+(.+)$/);
    if(headingMatch) {
      flushList();
      flushQuote();
      blocks.push({ isBlock: true, html: `<div class="chat-md-h">${formatInline(headingMatch[1].trim())}</div>` });
      continue;
    }

    // Blockquotes (&gt; ...)
    const quoteMatch = line.match(/^&gt;\s+(.+)$/);
    if(quoteMatch) {
      flushList();
      quoteLines.push(formatInline(quoteMatch[1].trim()));
      continue;
    }
    if(quoteLines.length && line === '&gt;') {
      quoteLines.push('');
      continue;
    }
    flushQuote();

    // Unordered lists (- , * , • )
    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if(ulMatch) {
      if(listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(`<li>${formatInline(ulMatch[1].trim())}</li>`);
      continue;
    }

    // Ordered lists (1. )
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if(olMatch) {
      if(listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(`<li>${formatInline(olMatch[1].trim())}</li>`);
      continue;
    }
    flushList();

    // Regular text / empty line
    blocks.push({ isBlock: false, html: line ? formatInline(line) : '' });
  }
  flushAll();

  const outParts = [];
  for(let i = 0; i < blocks.length; i++) {
    const cur = blocks[i];
    if(!cur.isBlock && cur.html === '') {
      let prevNonEmpty = null;
      for(let p = i - 1; p >= 0; p--) {
        if(blocks[p].isBlock || blocks[p].html !== '') { prevNonEmpty = blocks[p]; break; }
      }
      let nextNonEmpty = null;
      for(let n = i + 1; n < blocks.length; n++) {
        if(blocks[n].isBlock || blocks[n].html !== '') { nextNonEmpty = blocks[n]; break; }
      }
      if(!prevNonEmpty || !nextNonEmpty || prevNonEmpty.isBlock || nextNonEmpty.isBlock) continue;
    }
    if(outParts.length > 0 && !outParts[outParts.length - 1].isBlock && !cur.isBlock) {
      outParts.push({ isBlock: false, html: '<br>' });
    }
    outParts.push(cur);
  }
  return outParts.map(p => p.html).join('');
}

// ══ SWARM AI COACH ORCHESTRATOR ══════════════════════════════
const SWARM_SPECIALISTS = ['nutrition', 'training', 'biometrics'];
let _lastSwarmRoute = null;

const _SWARM_MICRO_LABELS = {
  fiber_g: 'Fiber',
  sodium_mg: 'Sodium',
  potassium_mg: 'Potassium',
  calcium_mg: 'Calcium',
  iron_mg: 'Iron',
  magnesium_mg: 'Magnesium',
  zinc_mg: 'Zinc',
  phosphorus_mg: 'Phosphorus',
  folate_mcg: 'Folate',
  vitamin_a_mcg: 'Vitamin A',
  vitamin_c_mg: 'Vitamin C',
  vitamin_d_mcg: 'Vitamin D',
  vitamin_e_mg: 'Vitamin E',
  vitamin_k_mcg: 'Vitamin K',
  vitamin_b12_mcg: 'Vitamin B12',
};

const _SWARM_DEFAULT_UI_PREFS = Object.freeze({
  calorieDisplay: 'remaining',
  density: 'comfortable',
  pinnedMicros: Object.freeze(['fiber_g', 'sodium_mg', 'potassium_mg', 'iron_mg', 'vitamin_d_mcg']),
});

const _SWARM_KEYWORD_RULES = {
  nutrition: [
    { label: 'calories', re: /\bcalor(?:ie|ies)\b/i },
    { label: 'kcal', re: /\bkcals?\b/i },
    { label: 'cal', re: /\bcals?\b/i },
    { label: 'macro', re: /\bmacros?\b/i },
    { label: 'protein', re: /\bproteins?\b/i },
    { label: 'carb', re: /\bcarbs?\b|\bcarbohydrates?\b/i },
    { label: 'fat', re: /\bfats?\b/i, scrubBodyFat: true },
    { label: 'meal', re: /\bmeals?\b|\bbreakfast\b|\blunch\b|\bdinner\b/i },
    { label: 'food', re: /\bfoods?\b/i },
    { label: 'eat', re: /\b(?:eat|eating|eaten|ate)\b/i },
    { label: 'diet', re: /\bdiet(?:s|ing|ary)?\b/i },
    { label: 'recipe', re: /\brecipes?\b/i },
    { label: 'micro', re: /\bmicro(?:s|nutrients?)?\b/i },
    { label: 'fiber', re: /\bfib(?:er|re)\b/i },
    { label: 'sodium', re: /\bsodium\b/i },
    { label: 'iron', re: /\biron\b/i },
    { label: 'vitamin', re: /\bvitamins?\b/i },
    { label: 'deficit', re: /\bdeficits?\b/i },
    { label: 'surplus', re: /\bsurplus(?:es)?\b/i },
    { label: 'satiety', re: /\bsatiet(?:y|ing)\b|\bsatiating\b/i },
    { label: 'hunger', re: /\bhung(?:er|ry)\b/i },
    { label: 'grocery', re: /\bgrocer(?:y|ies)\b/i },
    { label: 'dish', re: /\bdish(?:es)?\b/i },
    { label: 'snack', re: /\bsnack(?:s|ing)?\b/i },
    { label: 'nutrition', re: /\bnutrition(?:al)?\b/i },
  ],
  training: [
    { label: 'workout', re: /\bworkouts?\b/i },
    { label: 'exercise', re: /\bexercises?\b/i },
    { label: 'lift', re: /\blift(?:s|ing|ed)?\b/i },
    { label: 'set', re: /\bsets?\b/i },
    { label: 'rep', re: /\breps?\b/i },
    { label: 'pr', re: /\bprs?\b/i },
    { label: 'bench', re: /\bbench(?:ing|ed)?\b/i },
    { label: 'squat', re: /\bsquat(?:s|ting|ted)?\b/i },
    { label: 'deadlift', re: /\bdeadlift(?:s|ing|ed)?\b/i },
    { label: 'press', re: /\bpress(?:es|ing|ed)?\b/i },
    { label: 'row', re: /\brows?\b|\browing\b/i },
    { label: 'cardio', re: /\bcardio\b/i },
    { label: 'routine', re: /\broutines?\b/i },
    { label: 'volume', re: /\bvolume\b/i, scrubHighVolume: true },
    { label: 'overload', re: /\boverload(?:ing)?\b/i },
    { label: 'split', re: /\bsplits?\b/i },
    { label: 'gym', re: /\bgym\b/i },
    { label: 'muscle', re: /\bmuscles?\b/i },
    { label: 'deload', re: /\bdeload(?:s|ing)?\b/i },
    { label: 'form', re: /\bform\b/i },
    { label: 'warmup', re: /\bwarm[\s-]?ups?\b/i },
    { label: 'training', re: /\btrain(?:ing|ed|s)?\b/i },
  ],
  biometrics: [
    { label: 'sleep', re: /\bsleep(?:ing|y)?\b|\bslept\b/i },
    { label: 'recovery', re: /\brecover(?:y|ing|ed)?\b/i },
    { label: 'fatigue', re: /\bfatigu(?:e|ed|ing)\b/i },
    { label: 'tired', re: /\btired(?:ness)?\b/i },
    { label: 'sore', re: /\bsore(?:ness)?\b/i },
    { label: 'water', re: /\bwater\b/i },
    { label: 'hydration', re: /\b(?:re|de)?hydrat\w*\b/i },
    { label: 'stress', re: /\bstress(?:ed|ful)?\b/i },
    { label: 'rest', re: /\brest(?:ing|ed|s)?\b/i },
    { label: 'weight', re: /\bweight(?:s)?\b|\bweigh(?:ing|ed|-in)?\b/i },
    { label: 'body fat', re: /\bbody\s*fat\b/i },
    { label: 'bf%', re: /\bbf\s*%/i },
    { label: 'recomp', re: /\brecomp(?:osition)?\b/i },
    { label: 'energy', re: /\benergy\b/i },
    { label: 'steps', re: /\bsteps\b/i, scrubCookingSteps: true },
    { label: 'readiness', re: /\breadiness\b/i },
    { label: 'biometrics', re: /\bbiometrics?\b/i },
  ],
};

function getLastSwarmRoute() {
  if(!_lastSwarmRoute) return null;
  return {
    primary: _lastSwarmRoute.primary,
    agents: _lastSwarmRoute.agents.slice(),
    reasons: _lastSwarmRoute.reasons.slice(),
  };
}

function _swarmCanShareHealth() {
  return typeof aiConfig === 'undefined' || !aiConfig || aiConfig.shareHealthData !== false;
}

function _swarmTodayKey() {
  if(typeof getLocalDateStr === 'function') return getLocalDateStr();
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function _swarmReadUIPrefs() {
  let raw = null;
  if(typeof getUIPrefs === 'function') {
    try { raw = getUIPrefs(); } catch(_) { raw = null; }
  } else if(typeof safeLoad === 'function') {
    try { raw = safeLoad('fitdash_ui_prefs', null); } catch(_) { raw = null; }
  }
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const calorieDisplay = ['remaining', 'consumed', 'percent'].includes(src.calorieDisplay)
    ? src.calorieDisplay
    : _SWARM_DEFAULT_UI_PREFS.calorieDisplay;
  const density = ['comfortable', 'compact'].includes(src.density)
    ? src.density
    : _SWARM_DEFAULT_UI_PREFS.density;
  const pinnedMicros = Array.isArray(src.pinnedMicros)
    ? src.pinnedMicros.filter(k => typeof k === 'string' && k.trim())
    : [..._SWARM_DEFAULT_UI_PREFS.pinnedMicros];
  return { calorieDisplay, density, pinnedMicros };
}

function _swarmFormatPinnedMicros(keys) {
  if(!Array.isArray(keys) || !keys.length) return 'none';
  const uiMap = new Map();
  if(typeof UI_PREF_MICRO_OPTIONS !== 'undefined' && Array.isArray(UI_PREF_MICRO_OPTIONS)) {
    for(const opt of UI_PREF_MICRO_OPTIONS) {
      if(opt && opt.key && opt.label) uiMap.set(opt.key, opt.label);
    }
  }
  return keys.map(k => {
    const label = uiMap.get(k) || _SWARM_MICRO_LABELS[k];
    return label ? `${label} (${k})` : k;
  }).join(', ');
}

function _swarmAgentFromContext(activeCtx) {
  if(!activeCtx) return null;
  const tokens = [];
  if(typeof activeCtx === 'string') {
    const trimmed = activeCtx.trim().toLowerCase();
    if(trimmed) tokens.push(trimmed);
  } else if(typeof activeCtx === 'object') {
    for(const field of ['view', 'module', 'page', 'activePage']) {
      if(typeof activeCtx[field] === 'string' && activeCtx[field].trim()) {
        tokens.push(activeCtx[field].trim().toLowerCase());
      }
    }
  }
  for(const t of tokens) {
    if(['nutrition', 'food-search', 'recipe-detail', 'recipe-explorer', 'meal-plan', 'builder'].includes(t)) {
      return { agent: 'nutrition', source: t };
    }
    if(['training', 'workout', 'active-workout', 'exercise-library', 'form-guide'].includes(t)) {
      return { agent: 'training', source: t };
    }
    if(['progress', 'biometrics', 'recovery', 'body-comp'].includes(t)) {
      return { agent: 'biometrics', source: t };
    }
  }
  return null;
}

function _swarmCollectLiveSignals() {
  const todayKey = _swarmTodayKey();
  const profile = (typeof userProfile !== 'undefined' && userProfile && typeof userProfile === 'object') ? userProfile : {};
  const goals = (typeof userGoals !== 'undefined' && userGoals && typeof userGoals === 'object') ? userGoals : {};
  const weightList = (typeof weights !== 'undefined' && Array.isArray(weights))
    ? weights.filter(w => w && Number.isFinite(Number(w.val)))
    : [];
  const sortedWeights = [...weightList].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const latestWeight = sortedWeights.length ? sortedWeights[sortedWeights.length - 1] : null;
  const prevWeight = sortedWeights.length >= 2 ? sortedWeights[sortedWeights.length - 2] : null;

  const bcList = (typeof bodyComp !== 'undefined' && Array.isArray(bodyComp))
    ? bodyComp.filter(b => b && b.bf != null && Number.isFinite(Number(b.bf)))
    : [];
  const sortedBC = [...bcList].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const latestBC = sortedBC.length ? sortedBC[sortedBC.length - 1] : null;
  const prevBC = sortedBC.length >= 2 ? sortedBC[sortedBC.length - 2] : null;

  let tdee = null;
  const weightVal = latestWeight
    ? Number(latestWeight.val)
    : (Number.isFinite(Number(profile.weight)) && Number(profile.weight) > 0 ? Number(profile.weight) : null);
  if(Number(profile.height) > 0 && Number(profile.age) > 0 && weightVal) {
    const bmr = (10 * weightVal) + (6.25 * Number(profile.height)) - (5 * Number(profile.age)) + (profile.gender === 'male' ? 5 : -161);
    const actMap = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, veryActive: 1.9 };
    tdee = Math.round(bmr * (actMap[profile.activity] || 1.55));
  }

  const calMap = (typeof calorieLog !== 'undefined' && calorieLog && typeof calorieLog === 'object') ? calorieLog : {};
  const todayFoods = Array.isArray(calMap[todayKey]) ? calMap[todayKey] : [];
  const eatenKcal = Math.round(todayFoods.reduce((sum, f) => sum + (Number(f && (f.calories ?? f.kcal)) || 0), 0));
  const eatenProtein = Math.round(todayFoods.reduce((sum, f) => sum + (Number(f && f.protein) || 0), 0));

  let calTarget = 2000;
  if(typeof getTodayCalorieTarget === 'function') {
    try {
      const t = Number(getTodayCalorieTarget());
      if(Number.isFinite(t) && t > 0) calTarget = Math.round(t);
    } catch(_) {}
  } else if(Number.isFinite(Number(goals.calTarget)) && Number(goals.calTarget) > 0) {
    calTarget = Math.round(Number(goals.calTarget));
  } else if(tdee && tdee > 0) {
    calTarget = tdee;
  }

  const calDelta = Math.round(calTarget - eatenKcal);
  const remainingKcal = Math.max(0, calDelta);
  const overKcal = Math.max(0, -calDelta);
  const calPct = calTarget > 0 ? Math.round((eatenKcal / calTarget) * 100) : 0;

  const explicitProtein = Number(goals.proteinTarget);
  const proteinTarget = (Number.isFinite(explicitProtein) && explicitProtein > 0)
    ? Math.round(explicitProtein)
    : (weightVal ? Math.round(weightVal * 1.6) : 120);
  const proteinGap = Math.max(0, Math.round(proteinTarget - eatenProtein));
  const goalType = String(goals.goalType || 'recomp').toLowerCase();

  const sessionList = (typeof sessions !== 'undefined' && Array.isArray(sessions))
    ? sessions.filter(s => s && typeof s === 'object')
    : [];
  const sortedSessions = [...sessionList].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const latestSession = sortedSessions.length ? sortedSessions[sortedSessions.length - 1] : null;
  const workedOutToday = sessionList.some(s => s && s.date === todayKey);

  let streak = 0;
  if(typeof calcStreak === 'function') {
    try {
      const sVal = Number(calcStreak());
      if(Number.isFinite(sVal) && sVal >= 0) streak = sVal;
    } catch(_) {}
  }

  const wLog = (typeof waterLog !== 'undefined' && waterLog && typeof waterLog === 'object') ? waterLog : null;
  const todayWaterMl = (wLog && wLog.date === todayKey) ? Math.max(0, Math.round(Number(wLog.ml) || 0)) : 0;
  const waterTarget = (Number.isFinite(Number(goals.waterTarget)) && Number(goals.waterTarget) > 0)
    ? Math.round(Number(goals.waterTarget))
    : 3000;
  const waterPct = waterTarget > 0 ? Math.round((todayWaterMl / waterTarget) * 100) : 0;

  const sHist = (typeof sleepHistory !== 'undefined' && Array.isArray(sleepHistory))
    ? sleepHistory.filter(s => s && Number.isFinite(Number(s.hours)) && Number(s.hours) > 0)
    : [];
  const sortedSleep = [...sHist].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const recentSleep = sortedSleep.slice(-3);
  const latestSleep = recentSleep.length ? recentSleep[recentSleep.length - 1] : null;
  const avgSleepHours = recentSleep.length
    ? Math.round((recentSleep.reduce((sum, s) => sum + Number(s.hours), 0) / recentSleep.length) * 10) / 10
    : null;

  const parseSleepDate = raw => {
    if(typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    if(typeof parseLocalDate === 'function') {
      const d = parseLocalDate(trimmed);
      return (d instanceof Date && !Number.isNaN(d.getTime())) ? d : null;
    }
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  };
  const todayDateObj = parseSleepDate(todayKey);
  const latestSleepDate = latestSleep ? parseSleepDate(latestSleep.date) : null;
  const latestSleepAgeDays = (todayDateObj && latestSleepDate)
    ? Math.round((todayDateObj.getTime() - latestSleepDate.getTime()) / 86400000)
    : null;
  const latestSleepIsRecent = latestSleepAgeDays !== null && latestSleepAgeDays >= 0 && latestSleepAgeDays <= 2;

  const workoutProteinSynergy = workedOutToday && proteinGap >= 10;
  const lowSleep = latestSleep !== null && latestSleepIsRecent && Number(latestSleep.hours) < 6.5;
  const isCalorieDeficit = (
    ['cut', 'lose', 'deficit', 'fat_loss'].includes(goalType)
    || (tdee !== null && calTarget < tdee - 50)
  );
  const sleepDeficitSynergy = lowSleep && isCalorieDeficit;
  const lowHydrationSynergy = todayWaterMl > 0 && waterTarget > 0 && (todayWaterMl / waterTarget) < 0.5;

  const synergyAlerts = [];
  if(workoutProteinSynergy) {
    synergyAlerts.push({
      id: 'workout-protein-gap',
      agents: ['nutrition', 'training'],
      reason: 'live trigger: workout logged today with protein gap',
      text: `Workout logged today with ${proteinGap}g protein gap (${eatenProtein}/${proteinTarget}g) - prioritize lean protein and glycogen replenishment.`,
    });
  }
  if(sleepDeficitSynergy) {
    synergyAlerts.push({
      id: 'low-sleep-deficit',
      agents: ['biometrics', 'nutrition'],
      reason: 'live trigger: low sleep (<6.5h) during calorie deficit',
      text: `Low sleep (${latestSleep.hours}h${latestSleep.quality ? `, ${latestSleep.quality}` : ''}) during calorie deficit - prioritize high-volume satiety, lean protein, and recovery.`,
    });
  }
  if(lowHydrationSynergy) {
    synergyAlerts.push({
      id: 'low-hydration',
      agents: ['biometrics'],
      reason: 'live trigger: low hydration (<50% of target)',
      text: `Low hydration (${todayWaterMl}/${waterTarget}ml, ${waterPct}% of target) - prioritize fluids and electrolytes around meals and training.`,
    });
  }

  return {
    todayKey,
    profile,
    goals,
    goalType,
    tdee,
    latestWeight,
    prevWeight,
    latestBC,
    prevBC,
    todayEntryCount: todayFoods.length,
    eatenKcal,
    eatenProtein,
    calTarget,
    calDelta,
    remainingKcal,
    overKcal,
    calPct,
    proteinTarget,
    proteinGap,
    totalSessions: sessionList.length,
    streak,
    latestSession,
    workedOutToday,
    todayWaterMl,
    waterTarget,
    waterPct,
    recentSleep,
    latestSleep,
    avgSleepHours,
    synergyAlerts,
  };
}

function classifySwarmIntent(userText, activeCtx) {
  const rawText = typeof userText === 'string' ? userText.trim() : '';
  const scores = { nutrition: 0, training: 0, biometrics: 0 };
  const firstPos = { nutrition: Infinity, training: Infinity, biometrics: Infinity };
  const orderAdded = [];
  const reasons = [];

  const touchAgent = (agent, delta, pos = Infinity) => {
    if(!SWARM_SPECIALISTS.includes(agent)) return;
    if(scores[agent] === 0) orderAdded.push(agent);
    scores[agent] += delta;
    if(pos < firstPos[agent]) firstPos[agent] = pos;
  };

  if(rawText) {
    const textNoBodyFat = rawText.replace(/\bbody\s*fat\b/gi, ' ');
    const textNoHighVol = rawText.replace(/\bhigh[\s-]+volume\b/gi, ' ');
    const textNoCookSteps = rawText.replace(/\bcooking\s+steps\b/gi, ' ');

    for(const agent of SWARM_SPECIALISTS) {
      const matchedLabels = [];
      for(const rule of _SWARM_KEYWORD_RULES[agent]) {
        const target = rule.scrubBodyFat
          ? textNoBodyFat
          : (rule.scrubHighVolume ? textNoHighVol : (rule.scrubCookingSteps ? textNoCookSteps : rawText));
        const m = rule.re.exec(target);
        if(m) {
          matchedLabels.push(rule.label);
          touchAgent(agent, 2, m.index);
        }
      }
      if(matchedLabels.length) {
        reasons.push(`${agent} keywords (${matchedLabels.slice(0, 4).join(', ')})`);
      }
    }
  }

  const ctxHit = _swarmAgentFromContext(activeCtx);
  if(ctxHit) {
    touchAgent(ctxHit.agent, 1.5);
    reasons.push(`active view: ${ctxHit.source}`);
  }

  if(_swarmCanShareHealth()) {
    const signals = _swarmCollectLiveSignals();
    for(const alert of signals.synergyAlerts) {
      for(const agent of alert.agents) {
        touchAgent(agent, 1);
      }
      reasons.push(alert.reason);
    }
  }

  const agents = SWARM_SPECIALISTS
    .filter(agent => scores[agent] > 0)
    .sort((a, b) => {
      if(scores[b] !== scores[a]) return scores[b] - scores[a];
      if(firstPos[a] !== firstPos[b]) return firstPos[a] - firstPos[b];
      return orderAdded.indexOf(a) - orderAdded.indexOf(b);
    });

  if(!agents.length) {
    agents.push('nutrition');
    reasons.push('default general coaching fallback');
  }

  return {
    primary: agents[0],
    agents,
    reasons,
  };
}

function buildNutritionAgentBrief() {
  const prefs = _swarmReadUIPrefs();
  const pinnedLabel = _swarmFormatPinnedMicros(prefs.pinnedMicros);
  if(!_swarmCanShareHealth()) {
    return `Nutrition: Privacy Mode active (personal calorie/macro logs withheld); UI prefs(calorieDisplay=${prefs.calorieDisplay}, pinnedMicros=${pinnedLabel}).`;
  }
  const s = _swarmCollectLiveSignals();
  const calText = s.overKcal > 0
    ? `${s.eatenKcal}/${s.calTarget} kcal (${s.overKcal} kcal over target, ${s.calPct}%)`
    : `${s.eatenKcal}/${s.calTarget} kcal (${s.remainingKcal} kcal remaining, ${s.calPct}%)`;
  const proteinText = s.proteinGap > 0
    ? `${s.eatenProtein}/${s.proteinTarget}g (${s.proteinGap}g gap)`
    : `${s.eatenProtein}/${s.proteinTarget}g (target met)`;
  const entryText = `${s.todayEntryCount} ${s.todayEntryCount === 1 ? 'entry' : 'entries'} logged today`;
  return `Nutrition: Today ${calText}; protein ${proteinText}; ${entryText}; goal=${s.goalType}; prefs(calorieDisplay=${prefs.calorieDisplay}, pinnedMicros=${pinnedLabel}).`;
}

function buildTrainingAgentBrief() {
  if(!_swarmCanShareHealth()) {
    return 'Training: Privacy Mode active (personal training history, equipment, and limitations withheld); provide general form and programming guidance.';
  }
  const s = _swarmCollectLiveSignals();
  let latestText = 'none logged yet';
  if(s.latestSession) {
    const ls = s.latestSession;
    const dateStr = ls.date || 'unknown date';
    const parts = [];
    if(Number(ls.durationSecs) > 0) parts.push(`${Math.floor(Number(ls.durationSecs) / 60)}min`);
    if(Number(ls.setsCompleted) > 0) parts.push(`${Math.round(Number(ls.setsCompleted))} sets`);
    if(Number(ls.volumeKg) > 0) parts.push(`${Math.round(Number(ls.volumeKg))}kg vol`);
    if(Number(ls.caloriesBurned) > 0) parts.push(`${Math.round(Number(ls.caloriesBurned))} kcal`);
    latestText = parts.length ? `${dateStr} (${parts.join(', ')})` : `${dateStr} (logged)`;
  }
  let routine = null;
  if(typeof getActiveRoutine === 'function') {
    try { routine = getActiveRoutine(); } catch(_) { routine = null; }
  }
  const cat = (typeof trainingCategory !== 'undefined' && trainingCategory)
    ? String(trainingCategory)
    : (routine && routine.category ? String(routine.category) : 'home');
  const routineName = (routine && routine.name) ? String(routine.name) : (cat === 'gym' ? 'Gym' : 'Home');
  const level = (typeof trainingLevel !== 'undefined' && trainingLevel) ? String(trainingLevel) : 'amateur';
  const equip = (Array.isArray(s.profile.equipment) && s.profile.equipment.length)
    ? s.profile.equipment.filter(Boolean).join(', ')
    : 'none specified';
  const limitations = (typeof s.profile.limitations === 'string' && s.profile.limitations.trim())
    ? s.profile.limitations.trim()
    : 'none';
  return `Training: ${s.totalSessions} session(s), streak ${s.streak}d; latest=${latestText}; routine=${routineName} (${cat}, level=${level}); equipment=${equip}; limitations=${limitations}.`;
}

function buildBiometricsAgentBrief() {
  if(!_swarmCanShareHealth()) {
    return 'Biometrics: Privacy Mode active (personal sleep, hydration, weight, body fat, and synergy alerts withheld); provide general recovery guidance.';
  }
  const s = _swarmCollectLiveSignals();
  let sleepText = 'no sleep logged';
  if(s.latestSleep) {
    const latestStr = `${s.latestSleep.hours}h${s.latestSleep.quality ? ` (${s.latestSleep.quality})` : ''}`;
    sleepText = (s.recentSleep.length > 1 && s.avgSleepHours !== null)
      ? `${latestStr}, ${s.recentSleep.length}d avg ${s.avgSleepHours}h`
      : latestStr;
  }
  const waterText = `${s.todayWaterMl}/${s.waterTarget}ml (${s.waterPct}%)`;
  let weightText = 'no weight logged';
  if(s.latestWeight) {
    if(s.prevWeight) {
      const diff = Math.round((Number(s.latestWeight.val) - Number(s.prevWeight.val)) * 10) / 10;
      const sign = diff > 0 ? '+' : '';
      weightText = `${s.latestWeight.val}kg (${sign}${diff}kg vs ${s.prevWeight.date || 'prev'})`;
    } else {
      weightText = `${s.latestWeight.val}kg (${s.latestWeight.date || 'latest'})`;
    }
  }
  let bfText = 'BF% n/a';
  if(s.latestBC) {
    if(s.prevBC) {
      const bfDiff = Math.round((Number(s.latestBC.bf) - Number(s.prevBC.bf)) * 10) / 10;
      const bfSign = bfDiff > 0 ? '+' : '';
      bfText = `BF% ${s.latestBC.bf}% (${bfSign}${bfDiff}%)`;
    } else {
      bfText = `BF% ${s.latestBC.bf}%`;
    }
  }
  const alertsText = s.synergyAlerts.length
    ? s.synergyAlerts.map(a => a.text).join(' | ')
    : 'none';
  return `Biometrics: Sleep ${sleepText}; water ${waterText}; weight ${weightText}; ${bfText}; synergy alerts: ${alertsText}.`;
}

function buildSwarmBrief(userText = '', activeCtx) {
  let resolvedCtx = activeCtx;
  if(resolvedCtx === undefined) {
    if(aiContextEnabled && typeof getActiveAppContext === 'function') {
      try { resolvedCtx = getActiveAppContext(); } catch(_) { resolvedCtx = null; }
    } else {
      resolvedCtx = null;
    }
  }

  const route = classifySwarmIntent(userText, resolvedCtx);
  _lastSwarmRoute = {
    primary: route.primary,
    agents: route.agents.slice(),
    reasons: route.reasons.slice(),
  };

  const prefs = _swarmReadUIPrefs();
  const pinnedLabel = _swarmFormatPinnedMicros(prefs.pinnedMicros);
  const calPrefGuide = prefs.calorieDisplay === 'consumed'
    ? 'calorieDisplay=consumed (lead with consumed kcal)'
    : (prefs.calorieDisplay === 'percent'
      ? 'calorieDisplay=percent (lead with % of daily calorie target)'
      : 'calorieDisplay=remaining (lead with remaining kcal)');
  const densityGuide = prefs.density === 'compact'
    ? 'density=compact (keep replies extra-brief and scannable)'
    : 'density=comfortable (clear, concise structure)';

  const lines = [
    '[SWARM BRIEF]',
    `- Route: primary=${route.primary} | active=${route.agents.join(', ')}${route.reasons.length ? ` | reasons=${route.reasons.join('; ')}` : ''}`,
  ];

  if(!_swarmCanShareHealth()) {
    lines.push('- Privacy: Privacy Mode active (personal health, nutrition, training, equipment, limitations, and biometric metrics omitted).');
    lines.push(`- UI Preferences: ${calPrefGuide}; ${densityGuide}; pinnedMicros=${pinnedLabel}.`);
    return lines.join('\n');
  }

  for(const agent of route.agents) {
    if(agent === 'nutrition') lines.push(`- ${buildNutritionAgentBrief()}`);
    else if(agent === 'training') lines.push(`- ${buildTrainingAgentBrief()}`);
    else if(agent === 'biometrics') lines.push(`- ${buildBiometricsAgentBrief()}`);
  }

  const signals = _swarmCollectLiveSignals();
  if(signals.synergyAlerts.length) {
    lines.push(`- Cross-Domain Synthesis: ${signals.synergyAlerts.map(a => a.text).join(' | ')}`);
  } else if(route.agents.length > 1) {
    lines.push(`- Cross-Domain Synthesis: Coordinate ${route.agents.join(' + ')} advice around primary focus (${route.primary}).`);
  }

  lines.push(`- UI Preferences: ${calPrefGuide}; ${densityGuide}; pinnedMicros=${pinnedLabel}.`);
  return lines.join('\n');
}

function buildSystemPrompt(opts = {}) {
  const safeOpts = (opts && typeof opts === 'object') ? opts : {};
  const userText = typeof safeOpts.userText === 'string' ? safeOpts.userText : '';
  const p = userProfile;
  const g = userGoals;
  const latestW = weights.length ? weights.reduce((b,w) => (!b||w.date>b.date)?w:b, null) : null;
  const latestBC = bodyComp.length ? bodyComp[bodyComp.length-1] : null;
  const last7w = [...weights].sort((a,b) => a.date.localeCompare(b.date)).slice(-7);
  const streak = calcStreak();
  const totalSes = sessions.length;
  const last3 = sessions.slice(-3).reverse();

  // Calculate TDEE
  let tdee = 'unknown';
  if(p.height && p.age && (latestW || p.weight)) {
    const w = latestW ? latestW.val : p.weight;
    let bmr = (10*w) + (6.25*p.height) - (5*p.age) + (p.gender==='male' ? 5 : -161);
    const actMap = {sedentary:1.2,light:1.375,moderate:1.55,active:1.725,veryActive:1.9};
    tdee = Math.round(bmr * (actMap[p.activity]||1.55));
  }

  const labelCountry = document.getElementById('label-country')?.value || 'INT';
  const prList = Object.entries(prs).map(([k,v]) => `${k}: ${v.weight}kg`).join(', ') || 'None yet';
  const weightTrend = last7w.map(w => `${w.date}: ${w.val}kg`).join(', ') || 'No data';
  const todayFoodEntries = (calorieLog[getLocalDateStr()] || []).filter(f => f.source === 'label');
  const labelSummary = todayFoodEntries.length
    ? todayFoodEntries.map(f => `${f.name}${f.country ? ' ('+f.country+')' : ''}: ${f.calories} cal`).join(', ')
    : 'No branded product labels logged today';
  const sessionSummary = last3.map(s => {
    const dur = s.durationSecs ? `${Math.floor(s.durationSecs/60)}min` : '?';
    return `${s.date}: ${dur}, ${s.caloriesBurned||'?'} cal, ${s.volumeKg||'?'}kg vol`;
  }).join('\n  ') || 'No sessions yet';
  const bodyCompInfo = latestBC
    ? `Body fat: ${latestBC.bf}% (${latestBC.method}) | Lean: ${latestBC.leanMass}kg | Fat: ${latestBC.fatMass}kg | Logged: ${latestBC.date}`
    : 'No body composition data logged yet';

  // Today's calorie log
  const todayKey = getLocalDateStr();
  const todayFoods = (calorieLog[todayKey] || []);
  const todayCals = todayFoods.reduce((s,f) => s + (f.calories||0), 0);
  const todayFoodSummary = todayFoods.length
    ? todayFoods.map(f => `${f.name}: ${f.calories}cal`).join(', ') + ` (Total: ${todayCals} cal)`
    : 'Nothing logged yet today';
    
  // Water & Sleep
  const todayWater = waterLog.date === todayKey ? waterLog.ml : 0;
  const recentSleep = [...sleepHistory].sort((a,b) => a.date.localeCompare(b.date)).slice(-3)
    .map(s => `${s.date}: ${s.hours}h (${s.quality})`).join(', ') || 'No sleep data';

  let activeCtx = null;
  let screenContextBlock = '';
  if(aiContextEnabled && typeof getActiveAppContext === 'function') {
    try {
      activeCtx = getActiveAppContext();
      if(activeCtx && typeof activeCtx === 'object') {
        const lines = [];
        if(activeCtx.module) lines.push(`- Module: ${String(activeCtx.module)}`);
        if(activeCtx.view) lines.push(`- View: ${String(activeCtx.view)}`);
        if(activeCtx.title) lines.push(`- Looking at: ${String(activeCtx.title)}`);
        const viewKey = String(activeCtx.view || '').toLowerCase();
        const isPersonalPageView = ['dashboard', 'progress', 'nutrition', 'training', 'settings'].includes(viewKey)
          || viewKey.startsWith('page-');
        if(aiConfig.shareHealthData !== false || !isPersonalPageView) {
          if(activeCtx.summary) lines.push(`- Summary: ${String(activeCtx.summary)}`);
          if(activeCtx.details) {
            const detailText = Array.isArray(activeCtx.details)
              ? activeCtx.details.filter(Boolean).join('; ')
              : String(activeCtx.details);
            if(detailText.trim()) lines.push(`- Visible details: ${detailText.trim()}`);
          }
        }
        if(lines.length) {
          screenContextBlock = `\n=== CURRENT SCREEN / ACTIVE VIEW ===\n${lines.join('\n')}\n`;
        }
      }
    } catch(_) {}
  }

  const swarmCtx = safeOpts.activeCtx !== undefined ? safeOpts.activeCtx : activeCtx;
  const swarmBriefBlock = buildSwarmBrief(userText, swarmCtx);
  const equipAndLimitsBlock = aiConfig.shareHealthData === false
    ? ''
    : `\n- Equipment available: ${(p.equipment || []).join(', ') || 'not specified'}\n- Movement limitations: ${p.limitations || 'none specified'}`;

  return `You are Reprix Coach, a concise fitness and nutrition advisor embedded in a tracking app.

SELECTED TRAINING CATEGORY:
- ${trainingCategory === 'gym' ? 'Gym: use the supplied full-body gym plan. Prefer machines, use the Legs & Calves superset, Back-Chest-Back giant set, and Finishing Circuit. Beginners should start with 2 sessions weekly; experienced users can use 2–3 sessions with at least one rest day between sessions. Aim for 150–300 weekly minutes of moderate steady-state cardio, and progress by training harder than last time without treating example weights as prescriptions.' : 'Home: use the existing Reprix home workout plan and its available-equipment exercise substitutions.'}${equipAndLimitsBlock}

${aiConfig.shareHealthData === false ? `PRIVACY MODE:
- Personal health, body, nutrition, sleep, and progress data are not shared with the AI provider.
- Give general fitness guidance only and ask the user for details when needed.` : `USER PROFILE:
- Height: ${p.height||'?'}cm | Weight: ${latestW?latestW.val:(p.weight||'?')}kg | Age: ${p.age||'?'} | Gender: ${p.gender||'?'}
- Activity: ${p.activity||'moderate'} | Goal: ${g.goalType||'recomp'}
- Daily calorie target: ${g.calTarget||tdee||'?'} cal
- Cuisine preference: ${g.cuisinePref||'both'}
- Nutrition filters: ${JSON.stringify(typeof getNutritionPrefs === 'function' ? getNutritionPrefs() : {})}
- Latest body fat: ${latestBC ? latestBC.bf + '%' : 'n/a'}

TODAY:
- Food log: ${todayFoodSummary}
- Water: ${todayWater}ml / ${g.waterTarget||3000}ml
- Sleep: ${recentSleep}

PROGRESS & HISTORY:
- Workouts logged: ${totalSes} | Current streak: ${streak} day(s)
- Recent weight trend (last 7): ${weightTrend}
- Body composition: ${bodyCompInfo}
- Personal records: ${prList}
- Recent sessions:
  ${sessionSummary}
- Branded labels logged today (${labelCountry}): ${labelSummary}`}
${screenContextBlock}
${swarmBriefBlock}

INSTRUCTIONS:
- Use evidence-based nutrition and training guidance.
- Keep answers short, clear, and practical.
- Prefer Bangladeshi foods and brands when the user requests them.
- Avoid rich festive dishes unless the calorie target allows them.
- When counting food calories, break down macros by weight and include totals.
- Include ingredients and concise numbered cooking steps for every generated meal or recipe.
- Output special Reprix markers as instructed (FITDASH_PLAN, FITDASH_CAL, FITDASH_FOOD).
- When the user asks to personalize app data, propose changes using approval markers only. Never claim a change was applied until the user presses Apply.
- For goal edits, output |||FITDASH_GOALS|||JSON|||END_GOALS||| with only requested fields: calTarget, proteinTarget, carbTarget, fatTarget, waterTarget, goalType.
- Nutrition follows Reprix's High-Volume Satiety Principle: lean protein, lots of low-calorie vegetables, measured starch, minimal oil.
- For a daily meal plan (breakfast, lunch, dinner, snacks), output |||FITDASH_PLAN|||{"dailyCal":2000,"meals":{"breakfast":[{"name":"...","emoji":"🍳","kcal":500,"protein":35,"carbs":55,"fat":14,"desc":"High-protein start","ingredients":[{"name":"Eggs","measure":"3","grams":150}],"steps":["Step 1","Step 2"],"volumeSwap":"Swap 1 tsp oil for cooking spray and add 100g spinach"}],"lunch":[...],"dinner":[...],"snacks":[...]}}|||END_PLAN||| as strict valid JSON. Include protein, carbs, fat, ingredients ([{name, measure, grams}]), numbered steps, and volumeSwap on every breakfast, lunch, dinner, and snack item. Never put meal plans inside FITDASH_FOOD.
- Use |||FITDASH_FOOD|||JSON|||END_FOOD||| only for logging already-eaten food entries as a JSON array of {"name","grams","calories","protein","carbs","fat"} objects.
- For a single recipe, output |||FITDASH_PLAN|||{"kind":"recipe",name,kcal,protein,carbs,fat,costEstimate,ingredients:[{item,grams}],steps,volumeSwap}|||END_PLAN|||. For a one-off workout, output |||FITDASH_PLAN|||{"kind":"workout",name,blocks:[{name,type,exercises:[{name,muscle,reps,tips}]}]}|||END_PLAN||| with at most 3 blocks of 2, 3 and 6 exercises.
- For a custom exercise, output |||FITDASH_EXERCISE|||JSON|||END_EXERCISE||| with name, muscle, tips, and block.
- For a grocery list, output |||FITDASH_GROCERY|||JSON array|||END_GROCERY|||. For a workout template, output |||FITDASH_TEMPLATE|||JSON|||END_TEMPLATE|||.
`;
}

const UI_NOTICE_PREFIXES = ['⚠️', '❌', '🔑', '⏳', '⏱', '🌐', '📴'];

function isUIErrorMessage(content) {
  if(!content || typeof content !== 'string') return false;
  const trimmed = content.trim();
  if(!trimmed) return false;
  return UI_NOTICE_PREFIXES.some(prefix => trimmed.startsWith(prefix));
}

function sanitizeChatMessages(rawMessages) {
  if(!Array.isArray(rawMessages)) return [];
  return rawMessages.filter(m => {
    if(!m || m.isError) return false;
    const content = typeof m.content === 'string' ? m.content.trim() : '';
    if(!content) return false;
    return !UI_NOTICE_PREFIXES.some(p => content.startsWith(p));
  });
}

async function sendChatMessage(opts = {}) {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if(!text || chatStreaming) return;

  if(providerRequiresApiKey(aiConfig.provider) && !getProviderApiKey(aiConfig.provider)) {
    chatHistory.push({ role:'assistant', content:'⚠️ ' + missingApiKeyMessage(), isError: true });
    save('fitdash_chat', chatHistory);
    renderChatMessages();
    return;
  }

  // Ollama runs on localhost, so it still works without internet.
  if(aiOfflineBlocked()) {
    chatHistory.push({ role:'assistant', content: AI_OFFLINE_MESSAGE, isError: true });
    save('fitdash_chat', chatHistory);
    renderChatMessages();
    return;
  }

  chatHistory.push({ role:'user', content: text, ts: Date.now() });
  save('fitdash_chat', chatHistory.slice(-20));
  saveChatThreadToDb().catch(() => {});
  input.value = '';
  input.style.height = '';
  renderChatMessages();

  // Show typing indicator
  const msgArea = document.getElementById('chat-messages');
  const typing = document.createElement('div');
  typing.className = 'chat-typing';
  typing.id = 'chat-typing';
  typing.innerHTML = '<div class="dots"><span></span><span></span><span></span></div> Thinking...';
  msgArea.appendChild(typing);
  msgArea.scrollTop = msgArea.scrollHeight;

  chatStreaming = true;
  document.getElementById('chat-send-btn').disabled = true;

  try {
    const sysPrompt = buildSystemPrompt({ userText: text });
    const cleanHistory = chatHistory
      .filter(m => !m.isError && !isUIErrorMessage(m.content))
      .slice(-18);
    const messages = [
      { role: 'system', content: sysPrompt },
      ...cleanHistory.map(m => ({ role: m.role, content: m.content }))
    ];

    let response;
    if(opts.webSearch) {
      const result = await callAIWithWebSearch(messages, { temperature:0.3 });
      response = result.text + formatSourcesMarkdown(result.sources);
    } else {
      response = await callAI(messages);
    }
    // Remove typing
    const typingEl = document.getElementById('chat-typing');
    if(typingEl) typingEl.remove();

    chatHistory.push({ role: 'assistant', content: response, ts: Date.now() });
    save('fitdash_chat', chatHistory.slice(-20));
    saveChatThreadToDb().catch(() => {});

    renderChatMessages();
  } catch(err) {
    const typingEl = document.getElementById('chat-typing');
    if(typingEl) typingEl.remove();
    const errMsg = friendlyAIError(err);
    chatHistory.push({ role: 'assistant', content: errMsg, isError: true });
    save('fitdash_chat', chatHistory.slice(-20));
    renderChatMessages();
  } finally {
    chatStreaming = false;
    document.getElementById('chat-send-btn').disabled = false;
  }
}

async function callAI(messages, opts = {}) {
  const baseConfig = { ...(opts.config || aiConfig) };
  try {
    return await callAIRequest(messages, { ...opts, config: baseConfig });
  } catch(primaryError) {
    const statusMatch = String(primaryError.message || '').match(/^(\d+):/);
    const statusCode = statusMatch ? Number(statusMatch[1]) : 0;
    const canFallback = [400, 404, 408, 409, 429].includes(statusCode) || statusCode >= 500;
    let fallbackModels = canFallback
      ? (typeof getRecommendedModels === 'function' ? getRecommendedModels(baseConfig.provider) : []).map(model => model.id).filter(model => model !== baseConfig.model)
      : [];
    if(canFallback && !fallbackModels.length) {
      const live = (typeof getLiveModels === 'function' ? getLiveModels(baseConfig.provider) : null) || [];
      const seen = new Set([baseConfig.model]);
      const alternateLive = [];
      for(const m of live) {
        if(m && m.id && !seen.has(m.id)) {
          seen.add(m.id);
          alternateLive.push(m);
        }
      }
      if(baseConfig.provider === 'openrouter') {
        const isFree = m => !!(m.free || (typeof m.id === 'string' && (m.id.endsWith(':free') || m.id.includes(':free'))));
        const freeModels = alternateLive.filter(isFree);
        const paidModels = alternateLive.filter(m => !isFree(m));
        fallbackModels = [...freeModels, ...paidModels].slice(0, 2).map(m => m.id);
      } else {
        fallbackModels = alternateLive.slice(0, 2).map(m => m.id);
      }
    }
    if(!fallbackModels.length) throw primaryError;

    for(const fallbackModel of fallbackModels) {
      try {
        return await callAIRequest(messages, { ...opts, config: { ...baseConfig, model: fallbackModel } });
      } catch(fallbackError) {
        primaryError = fallbackError;
      }
    }
    throw primaryError;
  }
}

const GROQ_WEB_SEARCH_MODEL = 'groq/compound-mini';

function webSearchAvailable(cfg = aiConfig) {
  const c = cfg || aiConfig;
  return c.webSearch !== false && ['groq', 'gemini', 'openrouter'].includes(c.provider);
}

async function callAIWithWebSearch(messages, opts = {}) {
  const cfg = opts.config || aiConfig;
  if(webSearchAvailable(cfg)) {
    try {
      const result = await callAIRequestDetailed(messages, { ...opts, config: cfg, webSearch: true });
      return { ...result, webSearch: true };
    } catch(err) {
      console.warn('Web search lookup failed, falling back to model knowledge:', err.message);
    }
  }
  return { text: await callAI(messages, { ...opts, config: cfg }), sources: [], webSearch: false };
}

function dedupeSources(sources) {
  const seen = new Set();
  return sources.filter(src => {
    if(!src || !/^https?:\/\//i.test(src.url || '') || seen.has(src.url)) return false;
    seen.add(src.url);
    return true;
  }).slice(0, 5);
}

// ── Offline & timeout handling ───────────────────────────────
const AI_REQUEST_TIMEOUT_MS = 60000;
const AI_OFFLINE_MESSAGE = '📴 You\'re offline. The AI Coach needs an internet connection, but everything else in Reprix keeps working and saves on this device. Your **📚 Saved AI Plans** (Nutrition and Training tabs) are available offline.';

function aiOfflineBlocked(cfg = aiConfig) {
  const c = cfg || aiConfig;
  return navigator.onLine === false && c.provider !== 'ollama';
}

async function fetchAIWithTimeout(url, opts = {}, cfg = aiConfig) {
  if(aiOfflineBlocked(cfg)) { const e = new Error('offline'); e.name = 'OfflineError'; throw e; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } catch(err) {
    if(err && err.name === 'AbortError') { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
    if(navigator.onLine === false) { const e = new Error('offline'); e.name = 'OfflineError'; throw e; }
    const e = new Error('network: ' + (err && err.message || err)); e.name = 'NetworkError'; throw e;
  } finally {
    clearTimeout(timer);
  }
}

function friendlyAIError(err, cfg = aiConfig) {
  const c = cfg || aiConfig;
  const msg = String((err && err.message) || err || '');
  if(err && err.name === 'OfflineError') return AI_OFFLINE_MESSAGE;
  if(err && err.name === 'TimeoutError') return `⏱ The AI provider didn't respond within ${AI_REQUEST_TIMEOUT_MS / 1000}s. Your connection may be slow — try again, or pick a faster model in Settings.`;
  if(msg.startsWith('401') || msg.startsWith('403')) return '🔑 Invalid API key. Check your key in Settings.';
  if(msg.startsWith('429')) return '⏳ Rate limited. Wait a moment and try again.';
  if((err && err.name === 'NetworkError') || /Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    return c.provider === 'ollama'
      ? '🌐 Could not reach Ollama at localhost:11434. Make sure it is running.'
      : '🌐 Network error reaching the AI provider. Check your connection and try again.';
  }
  return `❌ Error: ${msg.slice(0, 240)}`;
}

async function throwIfNotOk(res) {
  if(res.ok) return;
  const errText = await res.text().catch(() => '');
  throw new Error(`${res.status}: ${errText.slice(0,200)}`);
}

async function callAIRequest(messages, opts = {}) {
  return (await callAIRequestDetailed(messages, opts)).text;
}

async function callAIRequestDetailed(rawMessages, opts = {}) {
  const cfg = opts.config || aiConfig;
  const provider = cfg.provider;
  const model = cfg.model;
  const apiKey = opts.apiKey !== undefined
    ? opts.apiKey
    : ((cfg !== aiConfig && ((cfg.apiKeys && cfg.apiKeys[provider]) || cfg.apiKey)) || getProviderApiKey(provider));
  const temperature = opts.temperature ?? 0.7;
  const messages = sanitizeChatMessages(rawMessages);
  if(provider === 'ollama') {
    const res = await fetchAIWithTimeout('http://localhost:11434/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature, max_tokens:2048, stream:false })
    }, cfg);
    await throwIfNotOk(res);
    const data = await res.json();
    return { text: data.choices?.[0]?.message?.content || 'No response received.', sources: [] };
  }

  if(provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemMessage = messages.find(message => message.role === 'system');

    // Strict user/model alternation starting with user turn:
    const nonSystem = messages.filter(message => message.role !== 'system');
    const mergedTurns = [];
    for(const msg of nonSystem) {
      const role = (msg.role === 'assistant' || msg.role === 'model') ? 'model' : 'user';
      const text = typeof msg.content === 'string' ? msg.content.trim() : '';
      if(!text) continue;
      if(!mergedTurns.length) {
        if(role === 'user') {
          mergedTurns.push({ role, text });
        }
        // Drop any leading model turns
      } else {
        const last = mergedTurns[mergedTurns.length - 1];
        if(last.role === role) {
          last.text += '\n\n' + text;
        } else {
          mergedTurns.push({ role, text });
        }
      }
    }

    const contents = mergedTurns.map(turn => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    }));

    if(!contents.length) {
      throw new Error('Gemini chat contents cannot be empty.');
    }

    const body = {
      contents,
      generationConfig: { temperature, maxOutputTokens: 2048 },
    };
    if(systemMessage) body.systemInstruction = { parts: [{ text: systemMessage.content }] };
    if(opts.webSearch) body.tools = [{ google_search: {} }];

    const res = await fetchAIWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, cfg);
    await throwIfNotOk(res);
    const data = await res.json();
    const candidate = data.candidates?.[0];
    const sources = (candidate?.groundingMetadata?.groundingChunks || [])
      .map(chunk => chunk.web && { url: chunk.web.uri, title: chunk.web.title });
    return {
      text: candidate?.content?.parts?.map(part => part.text || '').join('') || 'No response received.',
      sources: dedupeSources(sources),
    };
  }

  const isGroq = provider === 'groq';
  const url = isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  };
  if(!isGroq) {
    headers['HTTP-Referer'] = 'https://sazid-abdullah.github.io/Reprix/';
    headers['X-Title'] = 'Reprix Coach';
  }

  const body = {
    model: opts.webSearch && isGroq ? GROQ_WEB_SEARCH_MODEL : model,
    messages,
    temperature,
    max_tokens: 2048,
    stream: false,
  };
  if(opts.webSearch && !isGroq) body.plugins = [{ id:'web', max_results:3 }];

  const res = await fetchAIWithTimeout(url, { method:'POST', headers, body:JSON.stringify(body) }, cfg);
  await throwIfNotOk(res);

  const data = await res.json();
  const message = data.choices?.[0]?.message || {};
  const sources = [
    ...(message.annotations || []).map(a => a.url_citation && { url: a.url_citation.url, title: a.url_citation.title }),
    ...(message.executed_tools || []).flatMap(tool => (tool.search_results?.results || []).map(r => ({ url: r.url, title: r.title }))),
  ];
  return { text: message.content || 'No response received.', sources: dedupeSources(sources) };
}

function formatSourcesMarkdown(sources) {
  if(!sources || !sources.length) return '';
  return '\n\nSources:\n' + sources.map(src => `- [${(src.title || src.url).replace(/[\[\]]/g, '')}](${src.url})`).join('\n');
}

const AI_MEAL_SLOT_EMOJIS = {
  breakfast: '🍳',
  lunch: '🍛',
  dinner: '🍽️',
  snacks: '🍎',
};

function _parseMealKcal(val) {
  if(val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  if(typeof val === 'number') return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  const trimmed = String(val).trim();
  if(!trimmed || trimmed.startsWith('-')) return null;
  const m = trimmed.match(/(\d[\d,]*(?:\.\d+)?)/);
  if(!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function _parseMealNum(val, dp = 1) {
  if(val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  let n;
  if(typeof val === 'number') {
    n = val;
  } else {
    const trimmed = String(val).trim();
    if(!trimmed || trimmed.startsWith('-')) return null;
    const m = trimmed.match(/(\d[\d,]*(?:\.\d+)?)/);
    if(!m) return null;
    n = Number(m[1].replace(/,/g, ''));
  }
  if(!Number.isFinite(n) || n < 0) return null;
  const f = Math.pow(10, dp);
  const r = Math.round((n + Number.EPSILON) * f) / f;
  return r === 0 ? 0 : r;
}

function _parseMacrosFromText(text) {
  const out = { protein: null, carbs: null, fat: null };
  if(!text || typeof text !== 'string') return out;
  const extract = (afterRe, beforeRe) => {
    const m = afterRe.exec(text) || beforeRe.exec(text);
    return m ? _parseMealNum(m[1], 1) : null;
  };
  out.protein = extract(
    /(?:^|[\s,;|·/•(])(\d+(?:\.\d+)?)\s*g?\s*(?:protein|prot|p)(?=$|[\s,;|·/•)])/i,
    /(?:^|[\s,;|·/•(])(?:protein|prot|p)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*g?(?=$|[\s,;|·/•)])/i
  );
  out.carbs = extract(
    /(?:^|[\s,;|·/•(])(\d+(?:\.\d+)?)\s*g?\s*(?:carbs?|carbohydrates?|c)(?=$|[\s,;|·/•)])/i,
    /(?:^|[\s,;|·/•(])(?:carbs?|carbohydrates?|c)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*g?(?=$|[\s,;|·/•)])/i
  );
  out.fat = extract(
    /(?:^|[\s,;|·/•(])(\d+(?:\.\d+)?)\s*g?\s*(?:fats?|f)(?=$|[\s,;|·/•)])/i,
    /(?:^|[\s,;|·/•(])(?:fats?|f)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*g?(?=$|[\s,;|·/•)])/i
  );
  return out;
}

function _isBareMacroDesc(desc) {
  if(!desc || typeof desc !== 'string') return true;
  const stripped = desc
    .replace(/\b\d+(?:\.\d+)?\s*g?\s*(?:protein|prot|carbs?|carbohydrates?|fats?|p|c|f)\b/gi, '')
    .replace(/\b(?:protein|prot|carbs?|carbohydrates?|fats?|p|c|f)\s*[:=]?\s*\d+(?:\.\d+)?\s*g?\b/gi, '')
    .replace(/\b\d[\d,]*(?:\.\d+)?\s*(?:k?cal|calories)\b/gi, '')
    .replace(/[\s,;|·•/\-–—():]+/g, '')
    .trim();
  return stripped.length === 0;
}

function _splitOutsideParens(str, sepChar) {
  const parts = [];
  let depth = 0;
  let buf = '';
  for(let i = 0; i < str.length; i++) {
    const ch = str[i];
    if(ch === '(') depth++;
    else if(ch === ')' && depth > 0) depth--;
    if(depth === 0 && ch === sepChar) {
      if(buf.trim()) parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if(buf.trim()) parts.push(buf.trim());
  return parts;
}

function _parseSingleIngredientToken(rawToken) {
  if(typeof rawToken !== 'string') return null;
  let token = rawToken
    .trim()
    .replace(/^(?:[-*•]+\s+|and\s+|with\s+)/i, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if(!token || token.length < 2) return null;
  if(/^\d[\d,]*(?:\.\d+)?\s*(?:k?cal|calories|g?\s*(?:p|c|f|protein|carbs?|fat))$/i.test(token)) return null;

  // Pattern 1: Leading metric/weight unit (e.g., "30g onion", "180g chicken", "270g cooked rice")
  let m = /^(?:~|approx\.?\s*)?(\d+(?:\.\d+)?)\s*(g|grams?|gm|kg|ml|oz|lbs?)\b\s*(?:of\s+)?(.+)$/i.exec(token);
  if(m) {
    const qty = Number(m[1]);
    const unit = m[2].toLowerCase();
    const name = m[3].trim().replace(/^[\-:,\s]+|[\-:,\s]+$/g, '');
    if(name && Number.isFinite(qty) && qty > 0) {
      const entry = { name: name.slice(0, 140), measure: `${m[1]}${unit.startsWith('g') ? 'g' : ' ' + unit}`.trim() };
      if(unit === 'g' || unit === 'gm' || unit === 'gram' || unit === 'grams') {
        entry.grams = Math.round(qty * 10) / 10;
        entry.measure = `${entry.grams}g`;
      } else if(unit === 'kg') {
        entry.grams = Math.round(qty * 1000 * 10) / 10;
      }
      return entry;
    }
  }

  // Pattern 2: Leading culinary unit or count (e.g., "2 tsp oil", "3 eggs", "2 Rotis", "1/2 cup oats")
  m = /^(?:~|approx\.?\s*)?(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)\s*(tsps?|teaspoons?|tbsps?|tablespoons?|cups?|slices?|pieces?|pcs?|bowls?|scoops?|cans?|cloves?|stalks?|bunches?|handfuls?|medium|large|small|whole)?\b\s*(?:of\s+)?(.+)$/i.exec(token);
  if(m) {
    const qtyStr = m[1].trim();
    const unit = m[2] ? m[2].trim() : '';
    const name = m[3].trim().replace(/^[\-:,\s]+|[\-:,\s]+$/g, '');
    if(name) {
      return {
        name: name.slice(0, 140),
        measure: unit ? `${qtyStr} ${unit}` : qtyStr,
      };
    }
  }

  // Pattern 3: Trailing quantity/measure (e.g., "Chicken breast 180g", "Oil: 2 tsp")
  m = /^(.+?)(?:\s*[:\-–—]\s*|\s+)(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*(g|grams?|gm|kg|ml|oz|tsps?|teaspoons?|tbsps?|tablespoons?|cups?|slices?|pieces?|pcs?)$/i.exec(token);
  if(m) {
    const name = m[1].trim().replace(/^[\-:,\s]+|[\-:,\s]+$/g, '');
    const qtyStr = m[2].trim();
    const unit = m[3].toLowerCase();
    const qty = Number(qtyStr);
    if(name) {
      const entry = { name: name.slice(0, 140), measure: `${qtyStr} ${unit}` };
      if((unit === 'g' || unit === 'gm' || unit === 'gram' || unit === 'grams') && Number.isFinite(qty) && qty > 0) {
        entry.grams = Math.round(qty * 10) / 10;
        entry.measure = `${entry.grams}g`;
      } else if(unit === 'kg' && Number.isFinite(qty) && qty > 0) {
        entry.grams = Math.round(qty * 1000 * 10) / 10;
      }
      return entry;
    }
  }

  return { name: token.slice(0, 140), measure: '' };
}

function _parseCompactMealString(rawStr) {
  if(!rawStr || typeof rawStr !== 'string') return [];
  const cleanStr = rawStr.replace(/\r?\n/g, ', ').trim();
  if(!cleanStr) return [];

  const results = [];
  const plusSegments = _splitOutsideParens(cleanStr, '+');

  for(const seg of plusSegments) {
    const trimmedSeg = seg.trim();
    if(!trimmedSeg) continue;

    // Check for parenthetical ingredient breakdown (e.g., "Dim Vaja (3 eggs, 30g onion, 2 tsp oil)")
    const parenMatch = /^([^()]+?)\s*\(([^()]+)\)\s*(.*)$/.exec(trimmedSeg);
    if(parenMatch) {
      const before = parenMatch[1].trim();
      const inner = parenMatch[2].trim();
      const after = parenMatch[3].trim();
      const innerIsCalMacro = /\b(?:k?cal|calories)\b/i.test(inner) || _isBareMacroDesc(inner);
      const innerIsPureQty = /^(?:~|approx\.?\s*)?\d+(?:\.\d+)?(?:\s+\d+\/\d+)?\s*(?:g|grams?|gm|kg|ml|oz|lbs?|tsps?|teaspoons?|tbsps?|tablespoons?|cups?|slices?|pieces?|pcs?)?$/i.test(inner);
      const innerHasIngredientList = !innerIsCalMacro && !innerIsPureQty && (
        /[,;+]/.test(inner) || /\d/.test(inner)
      );

      if(innerHasIngredientList) {
        const innerPieces = inner.split(/[,;+]+/).map(s => s.trim()).filter(Boolean);
        for(const p of innerPieces) {
          const parsed = _parseSingleIngredientToken(p);
          if(parsed) results.push(parsed);
        }
        if(after) {
          for(const p of after.split(/[,;+]+/).map(s => s.trim()).filter(Boolean)) {
            const parsed = _parseSingleIngredientToken(p);
            if(parsed) results.push(parsed);
          }
        }
        continue;
      }

      if(innerIsPureQty && before) {
        const parsed = _parseSingleIngredientToken(`${inner} ${before}`);
        if(parsed) results.push(parsed);
        continue;
      }

      const fallbackText = innerIsCalMacro ? [before, after].filter(Boolean).join(' ') : `${before} ${after}`.trim();
      const parsed = _parseSingleIngredientToken(fallbackText || trimmedSeg);
      if(parsed) results.push(parsed);
      continue;
    }

    // No parenthetical list: split on commas/semicolons, or " with " / " & "
    const subParts = /[,;]/.test(trimmedSeg)
      ? trimmedSeg.split(/[,;]+/)
      : trimmedSeg.split(/\s+(?:with|&)\s+/i);
    for(const part of subParts) {
      const parsed = _parseSingleIngredientToken(part);
      if(parsed) results.push(parsed);
    }
  }

  return results;
}

function _normalizeMealIngredientsArray(raw) {
  if(!raw) return [];
  if(typeof raw === 'string') return _parseCompactMealString(raw);
  if(!Array.isArray(raw)) return [];
  const out = [];
  for(const item of raw) {
    if(typeof item === 'string') {
      const parsed = _parseSingleIngredientToken(item);
      if(parsed) out.push(parsed);
    } else if(Array.isArray(item)) {
      const ingName = typeof item[0] === 'string' ? item[0].trim() : '';
      if(!ingName) continue;
      const amt = item[1];
      const g = _parseMealNum(amt, 1);
      const entry = { name: ingName.slice(0, 140), measure: '' };
      if(typeof amt === 'number' && g !== null && g > 0) {
        entry.grams = g;
        entry.measure = `${g}g`;
      } else if(typeof amt === 'string' && amt.trim()) {
        entry.measure = amt.trim().slice(0, 100);
        if(/^\d+(?:\.\d+)?\s*(?:g|grams?|gm)?$/i.test(amt.trim()) && g !== null && g > 0) {
          entry.grams = g;
        }
      }
      out.push(entry);
    } else if(item && typeof item === 'object') {
      const rawName = item.name ?? item.item ?? item.ingredient ?? '';
      const ingName = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim() : '';
      if(!ingName) continue;
      const measure = item.measure != null ? String(item.measure).replace(/\s+/g, ' ').trim().slice(0, 100) : '';
      const g = _parseMealNum(item.grams, 1);
      const entry = { name: ingName.slice(0, 140), measure };
      if(g !== null && g > 0) {
        entry.grams = g;
        if(!entry.measure) entry.measure = `${g}g`;
      }
      out.push(entry);
    }
  }
  return out;
}

function _normalizeMealStepsArray(raw) {
  if(!raw) return [];
  let list = [];
  if(Array.isArray(raw)) {
    list = raw.map(s => (typeof s === 'string' ? s : (s != null ? String(s) : '')));
  } else if(typeof raw === 'string') {
    const byLine = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if(byLine.length > 1) {
      list = byLine;
    } else if(byLine.length === 1) {
      list = byLine[0].split(/(?:\s*;\s*|\s+)(?=\d+[.)]\s+)/).map(s => s.trim()).filter(Boolean);
    }
  }
  return list
    .map(s => s.replace(/^(?:\d+[.)]|[-*•]+)\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 400))
    .filter(Boolean)
    .slice(0, 12);
}

function _normalizeMealMicros(raw) {
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
    ? NUTRITION_MICRO_KEYS
    : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
  const clean = {};
  let hasPositive = false;
  for(const k of keys) {
    const v = _parseMealNum(raw[k], 2);
    clean[k] = v !== null ? v : 0;
    if(clean[k] > 0) hasPositive = true;
  }
  return hasPositive ? clean : null;
}

function _normalizeMealSwaps(entry) {
  if(!entry || typeof entry !== 'object') return [];
  const rawList = [];
  const pushVal = v => {
    if(typeof v === 'string' && v.trim()) rawList.push(v.trim());
    else if(Array.isArray(v)) {
      for(const x of v) {
        if(typeof x === 'string' && x.trim()) rawList.push(x.trim());
      }
    }
  };
  pushVal(entry.volumeSwap);
  pushVal(entry.swap);
  pushVal(entry.swaps);
  pushVal(entry.swapHighlights);

  const seen = new Set();
  const out = [];
  for(const s of rawList) {
    const cleaned = s.replace(/\s+/g, ' ').trim().slice(0, 240);
    const key = cleaned.toLowerCase();
    if(cleaned && !seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function _extractInlineIngredientsFromMeal(meal) {
  if(!meal || typeof meal !== 'object') return [];
  if(Array.isArray(meal.ingredients) && meal.ingredients.length) {
    const norm = _normalizeMealIngredientsArray(meal.ingredients);
    if(norm.length) return norm;
  }
  if(meal.recipe) {
    const fromRecipe = _normalizeMealIngredientsArray(meal.recipe);
    if(fromRecipe.length) return fromRecipe;
  }
  if(typeof meal.name === 'string' && meal.name.trim()) {
    return _parseCompactMealString(meal.name);
  }
  return [];
}

function _resolveOfflineFoodIdForAI(name) {
  if(typeof findOfflineFood !== 'function' || !name) return '';
  const direct = findOfflineFood(name);
  if(direct) return direct.id;
  const trimmed = String(name).trim();
  const candidates = [];
  if(/ies$/i.test(trimmed) && trimmed.length > 4) candidates.push(trimmed.slice(0, -3) + 'y');
  if(/es$/i.test(trimmed) && trimmed.length > 3) candidates.push(trimmed.slice(0, -2));
  if(/s$/i.test(trimmed) && trimmed.length > 2) candidates.push(trimmed.slice(0, -1));
  for(const c of candidates) {
    const f = findOfflineFood(c);
    if(f) return f.id;
  }
  return '';
}

function enrichAIMealDetails(meal) {
  const safeMeal = (meal && typeof meal === 'object') ? meal : {};
  const desc = typeof safeMeal.desc === 'string' ? safeMeal.desc.trim() : '';
  const parsedFromDesc = _parseMacrosFromText(desc);

  const expKcal = _parseMealKcal(safeMeal.kcal ?? safeMeal.calories ?? safeMeal.cal);
  const expProtein = _parseMealNum(safeMeal.protein ?? safeMeal.P, 1) ?? parsedFromDesc.protein;
  const expCarbs = _parseMealNum(safeMeal.carbs ?? safeMeal.C, 1) ?? parsedFromDesc.carbs;
  const expFat = _parseMealNum(safeMeal.fat ?? safeMeal.F, 1) ?? parsedFromDesc.fat;

  const parsedIngredients = _extractInlineIngredientsFromMeal(safeMeal);
  const evalIngredients = parsedIngredients.map(ing => {
    const foodId = _resolveOfflineFoodIdForAI(ing.name);
    return foodId ? { ...ing, foodId } : ing;
  });

  const steps = _normalizeMealStepsArray(safeMeal.steps ?? safeMeal.cookingSteps ?? safeMeal.instructions);
  const offlineEval = (typeof evaluateIngredientsOffline === 'function' && evalIngredients.length)
    ? evaluateIngredientsOffline(evalIngredients, { servings: 1, recipeContext: { name: safeMeal.name || '', steps } })
    : null;
  const ps = (offlineEval && offlineEval.matchedCount > 0 && offlineEval.perServing) ? offlineEval.perServing : null;

  let macrosEstimated = false;
  const mergeMacro = (explicitVal, offlineKey) => {
    if(explicitVal !== null && Number.isFinite(explicitVal)) return explicitVal;
    if(ps && Number.isFinite(ps[offlineKey])) {
      macrosEstimated = true;
      return Math.round(ps[offlineKey]);
    }
    return null;
  };

  const kcal = mergeMacro(expKcal, 'kcal');
  const protein = mergeMacro(expProtein, 'protein');
  const carbs = mergeMacro(expCarbs, 'carbs');
  const fat = mergeMacro(expFat, 'fat');

  const explicitMicros = _normalizeMealMicros(safeMeal.micros);
  let micros = null;
  let microsSource = null;
  if(explicitMicros) {
    micros = explicitMicros;
    microsSource = 'ai';
  } else if(ps && ps.micros) {
    const normOfflineMicros = _normalizeMealMicros(ps.micros);
    if(normOfflineMicros) {
      micros = normOfflineMicros;
      microsSource = 'offline';
    }
  }

  // Enrich display ingredients with matched offline grams when explicit grams were omitted
  const matchedByIdx = new Map();
  if(offlineEval && Array.isArray(offlineEval.matchedItems)) {
    for(const mi of offlineEval.matchedItems) {
      if(mi && Number.isInteger(mi.ingredientIndex)) matchedByIdx.set(mi.ingredientIndex, mi);
    }
  }
  const displayIngredients = parsedIngredients.map((ing, idx) => {
    const matched = matchedByIdx.get(idx);
    const resolvedGrams = (Number.isFinite(ing.grams) && ing.grams > 0)
      ? ing.grams
      : (matched && Number.isFinite(matched.grams) && matched.grams > 0 ? matched.grams : null);
    let amountLabel = '';
    if(Number.isFinite(ing.grams) && ing.grams > 0) {
      amountLabel = `${Math.round(ing.grams)} g`;
    } else if(ing.measure && resolvedGrams) {
      amountLabel = `${ing.measure} (${Math.round(resolvedGrams)}g)`;
    } else if(resolvedGrams) {
      amountLabel = `${Math.round(resolvedGrams)} g`;
    } else if(ing.measure) {
      amountLabel = ing.measure;
    }
    return { ...ing, grams: resolvedGrams, amountLabel };
  });

  // Combine explicit swaps with offline healthier swap suggestions
  const swaps = _normalizeMealSwaps(safeMeal);
  const swapSeen = new Set(swaps.map(s => s.toLowerCase()));
  const addSwap = text => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if(clean && !swapSeen.has(key)) {
      swapSeen.add(key);
      swaps.push(clean);
    }
  };
  const capLabel = s => {
    const t = String(s || '').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  };

  if(typeof assessRecipeHealth === 'function' && evalIngredients.length) {
    const health = assessRecipeHealth({
      name: safeMeal.name || '',
      servings: 1,
      ingredients: evalIngredients,
      evaluation: offlineEval,
    });
    const sugMap = (health && health.swapSuggestions && typeof health.swapSuggestions === 'object')
      ? health.swapSuggestions
      : {};
    for(const [idxStr, opts] of Object.entries(sugMap)) {
      if(!Array.isArray(opts) || !opts.length) continue;
      const ingObj = evalIngredients[Number(idxStr)] || matchedByIdx.get(Number(idxStr));
      const ingLabel = capLabel(ingObj && ingObj.name ? ingObj.name : 'Ingredient');
      const opt = opts[0];
      if(opt && opt.name) {
        addSwap(`${ingLabel} → ${opt.name}${opt.measure ? ` (${opt.measure})` : ''}${opt.reason ? ` — ${opt.reason}` : ''}`);
      }
    }
  }

  // High-volume satiety oil-reduction suggestion when cooking oil is present (>= 5g) and not already flagged
  const hasOilSwap = swaps.some(s => /\b(?:oil|ghee|butter|spray)\b/i.test(s));
  if(!hasOilSwap && offlineEval && Array.isArray(offlineEval.matchedItems)) {
    const oilIds = new Set(['soybean-oil', 'olive-oil', 'mustard-oil', 'vegetable-oil', 'sunflower-oil', 'canola-oil', 'coconut-oil', 'ghee', 'butter']);
    const matchedOil = offlineEval.matchedItems.find(item =>
      item && (oilIds.has(item.foodId) || /\b(?:oil|ghee|butter)\b/i.test(item.name || '')) && Number(item.grams) >= 5
    );
    if(matchedOil) {
      addSwap(`${capLabel(matchedOil.name)} → Olive Oil (Light Spray) (1/2 tbsp) — Minimal oil mist or non-stick spray trims ~45–70 kcal of cooking oil`);
    }
  }

  const totalGrams = (ps && Number.isFinite(ps.grams) && ps.grams > 0)
    ? Math.round(ps.grams)
    : Math.round(displayIngredients.reduce((s, ing) => s + (Number.isFinite(ing.grams) ? ing.grams : 0), 0));

  return {
    kcal,
    protein,
    carbs,
    fat,
    macrosEstimated,
    desc,
    showDesc: Boolean(desc && !_isBareMacroDesc(desc)),
    ingredients: displayIngredients,
    steps,
    micros,
    microsSource,
    swaps: swaps.slice(0, 5),
    totalGrams,
    offlineEval,
  };
}

function _parseMealLineText(rawLine, fallbackKcal = null, defaultEmoji = '🍽️') {
  if(typeof rawLine !== 'string') return null;
  const text = rawLine
    .trim()
    .replace(/^(?:[-*•]+\s+|\d+[.)]\s+)/, '')
    .replace(/\*\*|__|`/g, '')
    .trim();
  if(!text) return null;

  let name = text;
  let kcal = fallbackKcal;
  const descParts = [];

  const cleanSep = s => String(s || '')
    .replace(/^[\s,;:|\-–—·/]+|[\s,;:|\-–—·/]+$/g, '')
    .trim();

  const unwrapParens = s => {
    const t = cleanSep(s);
    if(t.startsWith('(') && t.endsWith(')') && !t.slice(1, -1).includes('(')) {
      return cleanSep(t.slice(1, -1));
    }
    return t;
  };

  const calParenMatch = /\(([^()]*\b\d[\d,]*(?:\.\d+)?\s*(?:k?cal|calories)\b[^()]*)\)/i.exec(text);
  if(calParenMatch) {
    const inner = calParenMatch[1];
    const tok = /(?:~|approx\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k?cal|calories)\b/i.exec(inner);
    if(tok) {
      const parsed = Number(tok[1].replace(/,/g, ''));
      if(Number.isFinite(parsed) && parsed >= 0) kcal = Math.round(parsed);
    }
    const innerRem = cleanSep(
      inner
        .replace(/(?:~|approx\.?\s*)?\d[\d,]*(?:\.\d+)?\s*(?:k?cal|calories)\b/i, '')
        .replace(/\s*[,;]\s*[,;]\s*/g, ', ')
    );
    if(innerRem) descParts.push(innerRem);

    const before = text.slice(0, calParenMatch.index).trim();
    const after = text.slice(calParenMatch.index + calParenMatch[0].length).trim();
    if(after && /^[\-–—:|,;/(]/.test(after) && !/\b(?:k?cal|calories)\b/i.test(after)) {
      const afterNote = unwrapParens(after);
      if(afterNote) descParts.push(afterNote);
      name = before;
    } else {
      name = [before, after].filter(Boolean).join(' ').trim();
    }
  } else {
    const bareCalMatch = /(?:[\s\-–—:|•·,]+)?(?:~|approx\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k?cal|calories)\b(.*)$/i.exec(text);
    if(bareCalMatch) {
      const parsed = Number(bareCalMatch[1].replace(/,/g, ''));
      if(Number.isFinite(parsed) && parsed >= 0) kcal = Math.round(parsed);
      const before = text.slice(0, bareCalMatch.index).trim();
      const after = bareCalMatch[2] || '';
      if(before) {
        name = before;
        const afterNote = unwrapParens(after);
        if(afterNote) descParts.push(afterNote);
      } else {
        name = cleanSep(after);
      }
    } else {
      const macroParen = /\(([^()]*\b\d+\s*g?\s*(?:p|protein|c|carbs?|f|fat)\b[^()]*)\)\s*$/i.exec(text);
      if(macroParen) {
        const note = cleanSep(macroParen[1]);
        if(note) descParts.push(note);
        name = text.slice(0, macroParen.index).trim();
      }
    }
  }

  name = name.replace(/[\s\-–—:|,]+$/, '').replace(/\s+/g, ' ').trim();
  if(!name || name.length < 2) return null;
  if(/^(?:total|daily\s+total|calories|macros|note|tip)\s*[:\-–—]?$/i.test(name)) return null;

  const item = {
    name: name.slice(0, 140),
    emoji: defaultEmoji || '🍽️',
    desc: descParts.filter(Boolean).join(' · '),
  };
  if(kcal !== null && Number.isFinite(kcal)) item.kcal = kcal;
  return item;
}

function normalizeAIMealPlan(raw) {
  if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind = typeof raw.kind === 'string' ? raw.kind.trim().toLowerCase() : '';
  if(kind === 'recipe' || kind === 'workout') return null;

  let slotSource = raw;
  for(const key of Object.keys(raw)) {
    if(key.toLowerCase() === 'meals' && raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) {
      slotSource = raw[key];
      break;
    }
  }

  const rawSlots = { breakfast: [], lunch: [], dinner: [], snacks: [] };
  const slotAliasMap = {
    breakfast: 'breakfast',
    lunch: 'lunch',
    dinner: 'dinner',
    snack: 'snacks',
    snacks: 'snacks',
  };
  for(const key of Object.keys(slotSource)) {
    const canonical = slotAliasMap[key.trim().toLowerCase()];
    if(!canonical) continue;
    const val = slotSource[key];
    if(Array.isArray(val)) rawSlots[canonical].push(...val);
    else if(val !== null && val !== undefined && val !== false) rawSlots[canonical].push(val);
  }

  const normalizeItem = (entry, slotKey) => {
    const defaultEmoji = AI_MEAL_SLOT_EMOJIS[slotKey] || '🍽️';
    if(typeof entry === 'string') {
      const parsedLine = _parseMealLineText(entry, null, defaultEmoji);
      if(!parsedLine) return null;
      const lineMacros = _parseMacrosFromText(parsedLine.desc);
      if(lineMacros.protein !== null) parsedLine.protein = lineMacros.protein;
      if(lineMacros.carbs !== null) parsedLine.carbs = lineMacros.carbs;
      if(lineMacros.fat !== null) parsedLine.fat = lineMacros.fat;
      return parsedLine;
    }
    if(!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;

    const rawName = entry.name ?? entry.title ?? entry.meal ?? entry.dish ?? entry.Name ?? '';
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if(!name) return null;

    const kcal = _parseMealKcal(
      entry.kcal ?? entry.calories ?? entry.cal ?? entry.Kcal ?? entry.Calories ?? entry.Cal
    );
    const emoji = (typeof entry.emoji === 'string' && entry.emoji.trim())
      ? entry.emoji.trim()
      : defaultEmoji;

    let desc = '';
    if(typeof entry.desc === 'string' && entry.desc.trim()) desc = entry.desc.trim();
    else if(typeof entry.description === 'string' && entry.description.trim()) desc = entry.description.trim();
    else if(typeof entry.macros === 'string' && entry.macros.trim()) desc = entry.macros.trim();

    const parsedDescMacros = _parseMacrosFromText(desc);
    const protein = _parseMealNum(entry.protein ?? entry.P, 1) ?? parsedDescMacros.protein;
    const carbs = _parseMealNum(entry.carbs ?? entry.C, 1) ?? parsedDescMacros.carbs;
    const fat = _parseMealNum(entry.fat ?? entry.F, 1) ?? parsedDescMacros.fat;

    if(!desc) {
      const macroBits = [];
      if(protein !== null) macroBits.push(`${protein}g P`);
      if(carbs !== null) macroBits.push(`${carbs}g C`);
      if(fat !== null) macroBits.push(`${fat}g F`);
      if(macroBits.length) desc = macroBits.join(' · ');
    }

    const out = { name: name.slice(0, 140), emoji, desc };
    if(kcal !== null) out.kcal = kcal;
    if(protein !== null) out.protein = protein;
    if(carbs !== null) out.carbs = carbs;
    if(fat !== null) out.fat = fat;

    const ingredients = _normalizeMealIngredientsArray(entry.ingredients);
    if(ingredients.length) out.ingredients = ingredients;
    if(entry.recipe !== undefined && entry.recipe !== null && entry.recipe !== '') out.recipe = entry.recipe;

    const steps = _normalizeMealStepsArray(entry.steps ?? entry.cookingSteps ?? entry.instructions);
    if(steps.length) out.steps = steps;

    const micros = _normalizeMealMicros(entry.micros);
    if(micros) out.micros = micros;

    const swaps = _normalizeMealSwaps(entry);
    if(swaps.length) out.swaps = swaps;
    if(typeof entry.volumeSwap === 'string' && entry.volumeSwap.trim()) {
      out.volumeSwap = entry.volumeSwap.trim().slice(0, 240);
    }
    return out;
  };

  const meals = {
    breakfast: rawSlots.breakfast.map(x => normalizeItem(x, 'breakfast')).filter(Boolean),
    lunch: rawSlots.lunch.map(x => normalizeItem(x, 'lunch')).filter(Boolean),
    dinner: rawSlots.dinner.map(x => normalizeItem(x, 'dinner')).filter(Boolean),
    snacks: rawSlots.snacks.map(x => normalizeItem(x, 'snacks')).filter(Boolean),
  };

  const allMeals = [...meals.breakfast, ...meals.lunch, ...meals.dinner, ...meals.snacks];
  if(allMeals.length === 0) return null;

  const rawDaily = _parseMealKcal(
    raw.dailyCal ?? raw.dailyCalories ?? raw.totalCalories ?? raw.totalCal ?? raw.calories ?? raw.cal ?? raw.DailyCal ?? raw.Calories
  );
  const summedKcal = allMeals.reduce((sum, item) => sum + (Number.isFinite(item.kcal) ? item.kcal : 0), 0);
  const dailyCal = (rawDaily !== null && rawDaily > 0)
    ? rawDaily
    : (summedKcal > 0 ? Math.round(summedKcal) : null);

  const plan = { dailyCal, meals };
  if(typeof raw.name === 'string' && raw.name.trim()) plan.name = raw.name.trim().slice(0, 80);
  return plan;
}

function parseMealPlanFromTextBlock(text) {
  if(!text || typeof text !== 'string') return null;
  const lines = text.split(/\r?\n/);
  const slots = { breakfast: [], lunch: [], dinner: [], snacks: [] };
  let currentSlot = null;
  let currentSlotKcal = null;
  let dailyCal = null;

  for(const rawLine of lines) {
    const trimmed = rawLine.trim();
    if(!trimmed) {
      if(currentSlot && slots[currentSlot].length > 0) {
        currentSlot = null;
        currentSlotKcal = null;
      }
      continue;
    }
    if(/^\|\|\|FITDASH_/i.test(trimmed) || /^END_[A-Z]+\|\|\|$/i.test(trimmed) || /^```/.test(trimmed)) {
      continue;
    }

    const isBullet = /^(?:[-*•]+|\d+[.)])\s+/.test(trimmed);
    const stripped = trimmed
      .replace(/^(?:[-*•]+\s+|#+\s*|>\s*|\d+[.)]\s+)/, '')
      .replace(/\*\*|__|`/g, '')
      .replace(/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F\s]+/u, '')
      .trim();
    if(!stripped) continue;

    const calLineMatch = /^(?:daily\s+)?(?:total\s+)?(?:target\s+)?(?:calories|kcal|cal(?:\s+total)?)\s*[:\-–—]\s*(?:~|approx\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k?cal|calories)?\b/i.exec(stripped)
      || /^(?:daily\s+)?(?:total|target)\s*[:\-–—]\s*(?:~|approx\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:k?cal|calories)\b/i.exec(stripped);
    if(calLineMatch) {
      const n = Number(calLineMatch[1].replace(/,/g, ''));
      if(Number.isFinite(n) && n >= 200 && n <= 20000) {
        dailyCal = Math.round(n);
      }
      currentSlot = null;
      currentSlotKcal = null;
      continue;
    }

    const slotMatch = /^(breakfast|lunch|dinner|snacks?)\b(?:\s*\(([^)]*)\))?\s*(?::|[-–—](?=\s)|$)(.*)$/i.exec(stripped);
    if(slotMatch) {
      const rawSlot = slotMatch[1].toLowerCase();
      const slotKey = rawSlot.startsWith('snack') ? 'snacks' : rawSlot;
      const headerParen = slotMatch[2] || '';
      const headerKcal = /\b(?:k?cal|calories)\b/i.test(headerParen) ? _parseMealKcal(headerParen) : null;
      const rest = (slotMatch[3] || '').trim();
      if(rest) {
        const meal = _parseMealLineText(rest, headerKcal, AI_MEAL_SLOT_EMOJIS[slotKey]);
        if(meal) slots[slotKey].push(meal);
        currentSlot = slotKey;
        currentSlotKcal = null;
      } else {
        currentSlot = slotKey;
        currentSlotKcal = headerKcal;
      }
      continue;
    }

    if(!currentSlot) continue;

    const detailMatch = /^(ingredients?|recipe|steps?|cooking\s+steps?|instructions?|macros?)\s*[:\-–—]\s*(.+)$/i.exec(stripped);
    if(detailMatch && slots[currentSlot].length > 0) {
      const lastMeal = slots[currentSlot][slots[currentSlot].length - 1];
      const kindKey = detailMatch[1].toLowerCase();
      const val = detailMatch[2].trim();
      if(kindKey.startsWith('ingredient') || kindKey === 'recipe') {
        lastMeal.recipe = lastMeal.recipe ? `${lastMeal.recipe}; ${val}` : val;
      } else if(kindKey.startsWith('step') || kindKey.startsWith('cooking') || kindKey.startsWith('instruction')) {
        if(Array.isArray(lastMeal.steps)) lastMeal.steps.push(val);
        else lastMeal.steps = [val];
      } else if(kindKey.startsWith('macro')) {
        lastMeal.desc = lastMeal.desc ? `${lastMeal.desc} · ${val}` : val;
      }
      continue;
    }

    if(isBullet) {
      const hasCalToken = /\b\d[\d,]*(?:\.\d+)?\s*(?:k?cal|calories)\b/i.test(stripped);
      if(slots[currentSlot].length === 0 || hasCalToken) {
        const meal = _parseMealLineText(stripped, currentSlotKcal, AI_MEAL_SLOT_EMOJIS[currentSlot]);
        if(meal) {
          slots[currentSlot].push(meal);
          currentSlotKcal = null;
        }
      }
    } else if(slots[currentSlot].length === 0) {
      const meal = _parseMealLineText(stripped, currentSlotKcal, AI_MEAL_SLOT_EMOJIS[currentSlot]);
      if(meal) {
        slots[currentSlot].push(meal);
        currentSlotKcal = null;
      }
    } else {
      currentSlot = null;
      currentSlotKcal = null;
    }
  }

  const distinctSlots = ['breakfast', 'lunch', 'dinner', 'snacks'].filter(k => slots[k].length > 0).length;
  if(distinctSlots < 2) return null;
  return normalizeAIMealPlan({ dailyCal, meals: slots });
}

// Pulls the JSON payload out of an AI reply: FITDASH_PLAN markers first, then a ```json fence, then the first {...}.
function extractFitdashPlanJSON(text) {
  const str = String(text || '');
  const candidates = [];
  const marker = str.match(/\|\|\|FITDASH_PLAN(?:\|\|\||\s+)([\s\S]*?)(?:(?:\|\|\|)?END_PLAN\|\|\||$)/);
  if(marker) {
    const inner = marker[1].trim();
    candidates.push(inner);
    const innerFence = inner.match(/```(?:json)?\s*([\s\S]*?)```/);
    if(innerFence) candidates.push(innerFence[1]);
    const innerFirst = inner.indexOf('{'), innerLast = inner.lastIndexOf('}');
    if(innerFirst !== -1 && innerLast > innerFirst) candidates.push(inner.slice(innerFirst, innerLast + 1));
  }
  const fence = str.match(/```(?:json)?\s*([\s\S]*?)```/);
  if(fence) candidates.push(fence[1]);
  const first = str.indexOf('{'), last = str.lastIndexOf('}');
  if(first !== -1 && last > first) candidates.push(str.slice(first, last + 1));
  for(const c of candidates) {
    try { return JSON.parse(c.trim()); } catch(_) {}
  }
  return null;
}

function attachAIActionButton(msgEl, label, action, actionKey) {
  if(!msgEl || msgEl.querySelector(`[data-ai-action="${actionKey}"]`)) return;
  const btn = document.createElement('button');
  btn.className = 'apply-btn';
  btn.dataset.aiAction = actionKey;
  btn.textContent = label;
  btn.onclick = () => { action(btn); };
  msgEl.appendChild(btn);
}

function _attachMealPlanButtons(msgEl, planData) {
  if(!msgEl || !planData) return false;
  attachAIActionButton(msgEl, '✅ Apply this meal plan', () => applyAIPlan(planData), 'meal-plan');
  if(!msgEl.querySelector('[data-ai-action="meal-library"]')) {
    msgEl.appendChild(createSavePlanButton('meal', planData));
  }
  return true;
}

function _parseAIGoalNumber(raw) {
  if(raw === null || raw === undefined || typeof raw === 'boolean') return null;
  if(typeof parseGoalNumeric === 'function') {
    const parsed = parseGoalNumeric(raw);
    if(typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0) return parsed;
    if(typeof raw !== 'string') return null;
  }
  if(typeof raw === 'number') return (Number.isFinite(raw) && raw > 0) ? raw : null;
  if(typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/,/g, '');
  if(!cleaned || cleaned.startsWith('-')) return null;
  const m = cleaned.match(/^(?:[~≈]\s*)?(\d+(?:\.\d+)?)(?:\s*(?:k?cal|calories?|grams?|g|ml|kg|kgs?|lbs?|lb|%)(?:\s*\/\s*day|\s+per\s+day|\s+(?:protein|carbs?|fat|fats|water))?\.?)?$/i);
  if(!m) return null;
  const n = Number(m[1]);
  return (Number.isFinite(n) && n > 0) ? n : null;
}

function _parseAIWaterNumber(raw) {
  if(typeof raw === 'string') {
    const cleaned = raw.trim().replace(/,/g, '');
    if(!cleaned || cleaned.startsWith('-')) return null;
    const literMatch = cleaned.match(/^(?:[~≈]\s*)?(\d+(?:\.\d+)?)\s*(?:l|liters?|litres?)(?:\s*\/\s*day|\s+per\s+day)?\.?$/i);
    if(literMatch) {
      const liters = Number(literMatch[1]);
      return (Number.isFinite(liters) && liters > 0) ? liters * 1000 : null;
    }
  }
  return _parseAIGoalNumber(raw);
}

function _parseFitdashMarkerJSON(rawBlock) {
  if(typeof rawBlock !== 'string') return null;
  const trimmed = rawBlock.trim();
  if(!trimmed) return null;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch(_) {
    if(typeof parseAIFormGuideJSON === 'function') {
      return parseAIFormGuideJSON(candidate);
    }
    return null;
  }
}

const _AI_GOAL_NUMERIC_SPECS = [
  { key: 'calTarget',         aliases: ['calTarget', 'calories', 'kcal', 'dailyCalories', 'dailyCal'], min: 800,  max: 6000, decimals: 0 },
  { key: 'proteinTarget',     aliases: ['proteinTarget', 'protein', 'proteinG'],                       min: 20,   max: 400,  decimals: 0 },
  { key: 'carbTarget',        aliases: ['carbTarget', 'carbs', 'carbohydrates', 'carbsG'],             min: 20,   max: 900,  decimals: 0 },
  { key: 'fatTarget',         aliases: ['fatTarget', 'fat', 'fats', 'fatG'],                           min: 15,   max: 300,  decimals: 0 },
  { key: 'waterTarget',       aliases: ['waterTarget', 'water', 'waterMl', 'water_ml'],                min: 500,  max: 8000, decimals: 0, isWater: true },
  { key: 'targetWeight',      aliases: ['targetWeight', 'goalWeight'],                                 min: 30,   max: 300,  decimals: 1 },
  { key: 'targetBF',          aliases: ['targetBF', 'targetBodyFat', 'goalBF'],                        min: 3,    max: 50,   decimals: 1 },
  { key: 'trainingCalTarget', aliases: ['trainingCalTarget', 'trainingCalories', 'trainingDayCalories'], min: 800, max: 6000, decimals: 0 },
  { key: 'restCalTarget',     aliases: ['restCalTarget', 'restCalories', 'restDayCalories'],           min: 800,  max: 6000, decimals: 0 },
];

function _normalizeAIGoalPatch(requested) {
  const patch = {};
  if(!requested || typeof requested !== 'object' || Array.isArray(requested)) return patch;

  for(const spec of _AI_GOAL_NUMERIC_SPECS) {
    let rawVal;
    for(const alias of spec.aliases) {
      if(Object.prototype.hasOwnProperty.call(requested, alias) && requested[alias] !== undefined && requested[alias] !== null && requested[alias] !== '') {
        rawVal = requested[alias];
        break;
      }
    }
    if(rawVal === undefined) continue;
    const parsed = spec.isWater ? _parseAIWaterNumber(rawVal) : _parseAIGoalNumber(rawVal);
    if(parsed === null) continue;
    const clamped = Math.min(spec.max, Math.max(spec.min, parsed));
    patch[spec.key] = spec.decimals > 0
      ? Math.round(clamped * Math.pow(10, spec.decimals)) / Math.pow(10, spec.decimals)
      : Math.round(clamped);
  }

  const rawGoal = requested.goalType !== undefined ? requested.goalType : requested.goal;
  if(typeof rawGoal === 'string') {
    const cleanGoal = rawGoal.trim().toLowerCase();
    if(['cut', 'recomp', 'bulk'].includes(cleanGoal)) {
      patch.goalType = cleanGoal;
    }
  }

  return patch;
}

function _applyAIGoalPatch(patch, opts = {}) {
  const normalized = _normalizeAIGoalPatch(patch);
  const keys = Object.keys(normalized);
  if(!keys.length) {
    return { ok: false, updatedFields: [], goals: (typeof userGoals === 'object' && userGoals) ? userGoals : {} };
  }

  if(typeof applyGoalUpdates === 'function') {
    const res = applyGoalUpdates(normalized, opts);
    if(res && typeof res === 'object') return res;
    return { ok: false, updatedFields: [], goals: (typeof userGoals === 'object' && userGoals) ? userGoals : {} };
  }

  if(typeof userGoals !== 'object' || !userGoals) userGoals = {};
  const updatedFields = [];
  for(const key of keys) {
    userGoals[key] = normalized[key];
    updatedFields.push(key);
  }
  if(normalized.goalType) userGoals._selectedGoal = normalized.goalType;

  if(typeof save === 'function') save('fitdash_goals', userGoals);

  const inputMap = {
    calTarget: 's-cal-target',
    proteinTarget: 's-protein-target',
    carbTarget: 's-carb-target',
    fatTarget: 's-fat-target',
    waterTarget: 's-water-target',
    targetWeight: 's-target-weight',
    targetBF: 's-target-bf',
  };
  for(const [field, elId] of Object.entries(inputMap)) {
    if(Object.prototype.hasOwnProperty.call(normalized, field)) {
      const el = document.getElementById(elId);
      if(el) el.value = normalized[field];
    }
  }

  if(typeof renderSettings === 'function') renderSettings();
  if(typeof selectGoal === 'function' && userGoals.goalType) selectGoal(userGoals.goalType);
  if(typeof renderCalorieTracker === 'function') renderCalorieTracker();
  if(typeof renderNutritionSummary === 'function') renderNutritionSummary();
  if(typeof renderDashboardNutritionSummary === 'function') renderDashboardNutritionSummary();
  if(typeof renderWater === 'function') renderWater();
  if(typeof renderDashboard === 'function') renderDashboard();
  if(typeof notifyAppContextChange === 'function') notifyAppContextChange();

  return { ok: updatedFields.length > 0, updatedFields, goals: userGoals };
}

function attachAIActions(msgEl, content) {
  if(!msgEl || !content || typeof content !== 'string') return;

  let attachedMealPlan = false;
  let attachedRecipeOrWorkout = false;
  let attachedFoodLog = false;

  // Check for meal plan, recipe, or workout
  const planMatch = content.match(/\|\|\|FITDASH_PLAN(?:\|\|\||\s+)([\s\S]*?)(?:\|\|\|)?END_PLAN\|\|\|/);
  if(planMatch) {
    const parsedPlan = extractFitdashPlanJSON(planMatch[0]);
    const planKind = parsedPlan && typeof parsedPlan === 'object' ? parsedPlan.kind : null;
    if(planKind === 'recipe') {
      const recipe = normalizeAIRecipe(parsedPlan);
      if(recipe) {
        attachAIActionButton(msgEl, "➕ Log to Today's Calories", btn => logAIRecipe(recipe, btn), 'recipe-log');
        attachedRecipeOrWorkout = true;
      }
    } else if(planKind === 'workout') {
      const workout = typeof normalizeAIWorkout === 'function' ? normalizeAIWorkout(parsedPlan) : null;
      if(workout) {
        attachAIActionButton(msgEl, '▶ Start This Workout Now', () => { toggleChat(); startGeneratedWorkout(workout); }, 'workout-start');
        attachAIActionButton(msgEl, '💾 Save to My Routines', btn => saveGeneratedWorkoutAsRoutine(workout, btn), 'workout-save');
        attachedRecipeOrWorkout = true;
      }
    } else {
      const planData = normalizeAIMealPlan(parsedPlan) || parseMealPlanFromTextBlock(planMatch[1]);
      if(planData) {
        attachedMealPlan = _attachMealPlanButtons(msgEl, planData);
      } else if(FITDASH_DEBUG) {
        console.warn('Failed to parse AI plan block');
      }
    }
  }

  // Check for calorie target
  const calMatch = content.match(/\|\|\|FITDASH_CAL(?:\|\|\||\s+)([\s\S]*?)(?:\|\|\|)?END_CAL\|\|\|/);
  if(calMatch) {
    try {
      const calData = _parseFitdashMarkerJSON(calMatch[1]);
      const rawCal = (calData && typeof calData === 'object' && !Array.isArray(calData))
        ? (calData.value ?? calData.calTarget ?? calData.calories ?? calData.kcal)
        : null;
      const calVal = _parseAIGoalNumber(rawCal);
      if(calVal !== null && calVal >= 800 && calVal <= 6000) {
        const cleanCal = Math.round(calVal);
        attachAIActionButton(msgEl, `✅ Set target to ${cleanCal} cal`, btn => {
          const res = _applyAIGoalPatch({ calTarget: cleanCal }, { source: 'ai-chat' });
          if(res && Array.isArray(res.updatedFields) && res.updatedFields.length > 0) {
            btn.textContent = '✓ Applied!';
            btn.disabled = true;
          } else {
            btn.textContent = '⚠ Could not apply target';
          }
        }, 'cal-target');
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse calorie data:', e); }
  }

  // Check for food logging (with resilient meal-plan fallback for malformed FITDASH_FOOD text blocks)
  const foodMatch = content.match(/\|\|\|FITDASH_FOOD(?:\|\|\||\s+)([\s\S]*?)(?:\|\|\|)?END_FOOD\|\|\|/);
  if(foodMatch) {
    let handledAsFood = false;
    const rawFoodBlock = foodMatch[1].trim();
    const foodFence = rawFoodBlock.match(/```(?:json)?\s*([\s\S]*?)```/);
    const foodJsonCandidate = foodFence ? foodFence[1].trim() : rawFoodBlock;
    try {
      const foods = JSON.parse(foodJsonCandidate);
      if(Array.isArray(foods)) {
        const validFoods = foods.filter(f => f && typeof f === 'object' && typeof f.name === 'string' && f.name.trim());
        if(validFoods.length) {
          attachAIActionButton(msgEl, `✅ Log ${validFoods.length} item(s) to today`, btn => {
            validFoods.forEach(f => {
              addFoodEntry(f.name.trim(), f.grams, f.calories, f.protein || 0, f.carbs || 0, f.fat || 0, 'ai', f.country || 'INT');
            });
            btn.textContent = '✓ Logged!';
            btn.disabled = true;
            renderCalorieTracker();
          }, 'food-log');
          handledAsFood = true;
          attachedFoodLog = true;
        }
      } else if(!attachedMealPlan) {
        const mealFromFoodJson = normalizeAIMealPlan(foods);
        if(mealFromFoodJson) {
          attachedMealPlan = _attachMealPlanButtons(msgEl, mealFromFoodJson);
          handledAsFood = true;
        }
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse food data:', e); }

    if(!handledAsFood && !attachedMealPlan) {
      const mealFromFoodText = parseMealPlanFromTextBlock(foodMatch[1]);
      if(mealFromFoodText) {
        attachedMealPlan = _attachMealPlanButtons(msgEl, mealFromFoodText);
      }
    }
  }

  const goalsMatch = content.match(/\|\|\|FITDASH_GOALS(?:\|\|\||\s+)([\s\S]*?)(?:\|\|\|)?END_GOALS\|\|\|/);
  if(goalsMatch) {
    try {
      const requested = _parseFitdashMarkerJSON(goalsMatch[1]);
      if(requested && typeof requested === 'object' && !Array.isArray(requested)) {
        const normalizedGoals = _normalizeAIGoalPatch(requested);
        if(Object.keys(normalizedGoals).length > 0) {
          attachAIActionButton(msgEl, '✅ Apply goal changes', btn => {
            const res = _applyAIGoalPatch(normalizedGoals, { source: 'ai-chat' });
            if(res && Array.isArray(res.updatedFields) && res.updatedFields.length > 0) {
              btn.textContent = '✓ Goals applied';
              btn.disabled = true;
            } else {
              btn.textContent = '⚠ No valid goal values';
            }
          }, 'goals');
        }
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse goal data:', e); }
  }

  const exerciseMatch = content.match(/\|\|\|FITDASH_EXERCISE\|\|\|([\s\S]*?)\|\|\|END_EXERCISE\|\|\|/);
  if(exerciseMatch) {
    try {
      const exercise = JSON.parse(exerciseMatch[1]);
      if(exercise && typeof exercise === 'object' && exercise.name && exercise.muscle && exercise.tips) attachAIActionButton(msgEl, `✅ Add ${exercise.name}`, btn => {
        const block = ['A','B','C'].includes(exercise.block) ? exercise.block : 'C';
        let targetBlock = block;
        let exCode = '';
        if(typeof _allocateCustomExerciseCode === 'function') {
          const allocated = _allocateCustomExerciseCode(block);
          targetBlock = allocated.targetBlock;
          exCode = allocated.exCode;
        } else {
          const existing = customExercises.filter(cx => cx.block === block);
          const baseCount = block === 'A' ? 2 : block === 'B' ? 3 : 6;
          const suffixes = existing.map(cx => { const m = String(cx.code || '').match(/(\d+)$/); return m ? parseInt(m[1], 10) : 0; }).filter(Number.isFinite);
          exCode = `${block}${Math.max(baseCount, ...suffixes) + 1}`;
        }
        let newId = Date.now();
        if(customExercises.some(cx => cx.id === newId)) {
          newId = Math.max(...customExercises.map(cx => Number(cx.id) || 0), newId) + 1;
        }
        const item = { id: newId, code: exCode, name: String(exercise.name).slice(0,80), muscle: String(exercise.muscle).slice(0,100), tips: String(exercise.tips).slice(0,240), block: targetBlock };
        customExercises.push(item); save('fitdash_custom_ex', customExercises);
        if(typeof _cachedFullPlanDeps !== 'undefined') _cachedFullPlanDeps = '';
        renderCustomExercises();
        if(typeof renderTrainingBlocks === 'function' && typeof LEVEL_CONFIG !== 'undefined' && typeof trainingLevel !== 'undefined' && document.getElementById('training-blocks-container')) {
          renderTrainingBlocks(LEVEL_CONFIG[trainingLevel]);
        }
        btn.textContent = '✓ Exercise added'; btn.disabled = true;
      }, 'exercise');
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse exercise data:', e); }
  }

  const groceryMatch = content.match(/\|\|\|FITDASH_GROCERY\|\|\|([\s\S]*?)\|\|\|END_GROCERY\|\|\|/);
  if(groceryMatch) {
    try {
      const grocery = JSON.parse(groceryMatch[1]);
      if(Array.isArray(grocery)) attachAIActionButton(msgEl, '✅ Save grocery list', btn => { save('fitdash_grocery_list', grocery.map(item => typeof item === 'string' ? item : `${item.name || 'Item'}${item.quantity ? ` — ${item.quantity}` : ''}`)); renderSavedGroceryList(); btn.textContent = '✓ Grocery list saved'; btn.disabled = true; }, 'grocery');
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse grocery data:', e); }
  }

  const templateMatch = content.match(/\|\|\|FITDASH_TEMPLATE\|\|\|([\s\S]*?)\|\|\|END_TEMPLATE\|\|\|/);
  if(templateMatch) {
    try {
      const template = JSON.parse(templateMatch[1]);
      if(template && template.name && Array.isArray(template.plan)) {
        attachAIActionButton(msgEl, '✅ Save as routine', btn => { const r = saveTemplateAsRoutine(template); if(!r) return; btn.textContent=`✓ Saved routine "${r.name}" — pick it on Training`; btn.disabled=true; }, 'template');
        attachAIActionButton(msgEl, '💾 Save to AI Plans library', btn => saveAIPlanToLibrary('workout', template, btn), 'template-library');
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse template data:', e); }
  }

  // Fallback: detect full-reply plain-text meal plans with >= 2 slots carrying explicit kcal/cal values
  if(!attachedMealPlan && !attachedRecipeOrWorkout && !attachedFoodLog) {
    const inferredPlan = parseMealPlanFromTextBlock(content);
    if(inferredPlan && inferredPlan.meals) {
      const slotsWithKcal = ['breakfast', 'lunch', 'dinner', 'snacks'].filter(slot =>
        Array.isArray(inferredPlan.meals[slot]) && inferredPlan.meals[slot].some(m => Number.isFinite(m.kcal) && m.kcal > 0)
      ).length;
      if(slotsWithKcal >= 2) {
        _attachMealPlanButtons(msgEl, inferredPlan);
      }
    }
  }
}

function handleQuickChip(action) {
  const input = document.getElementById('chat-input');
  const prompts = {
    'count':    'I want to log what I ate. I\'ll describe the food and amounts — please count the calories and macros for each item and give me a table breakdown.',
    'plan':     'Create a personalized daily meal plan for me based on my profile, goals, and calorie target. Include breakfast, lunch, dinner, and snacks. Include ingredients and concise numbered cooking steps for every meal.',
    'progress': 'Analyze my recent workout history, weight trend, and body composition. What\'s going well? What should I adjust?',
    'calories': 'Based on my current weight trend and goals, should I adjust my daily calorie target? Analyze my data and recommend a specific number.',
  };
  input.value = prompts[action] || '';
  input.focus();
}

function _isAICoachReady() {
  if(typeof isNutritionAIReady === 'function') return isNutritionAIReady();
  if(typeof aiConfig === 'undefined' || !aiConfig) return false;
  const provider = aiConfig.provider || 'groq';
  if(provider === 'ollama' || (typeof providerRequiresApiKey === 'function' && !providerRequiresApiKey(provider))) {
    return true;
  }
  if(typeof getProviderApiKey === 'function') {
    return Boolean(String(getProviderApiKey(provider) || '').trim());
  }
  const perProviderKey = aiConfig.apiKeys && aiConfig.apiKeys[provider];
  return Boolean(String(perProviderKey || aiConfig.apiKey || '').trim());
}

function suggestFoodSubstitution() {
  if(!_isAICoachReady()) {
    const hintEl = document.getElementById('nut-log-ai-hint');
    const msg = 'AI food swaps need an AI key. Offline food search, barcode & quick logging work without one — add a free AI key in Settings to unlock swaps.';
    if(typeof renderNutritionMissingKeyNotice === 'function' && renderNutritionMissingKeyNotice(hintEl, 'AI food swaps', msg)) {
      if(hintEl && typeof hintEl.scrollIntoView === 'function') {
        hintEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }
    if(hintEl) {
      hintEl.innerHTML = `<span>${escapeHtml(msg)}</span> <button type="button" class="btn-ghost nut-inline-setup-btn" onclick="if(typeof openAISettings==='function')openAISettings()" style="font-size:11px;padding:3px 8px;margin-left:4px">Set up AI →</button>`;
      if(hintEl.style) hintEl.style.color = 'var(--orange)';
      return;
    }
    alert(msg);
    return;
  }
  const today = getLocalDateStr();
  const entries = calorieLog[today] || [];
  const input = document.getElementById('chat-input');
  if(!input) return;
  if(!entries.length) {
    input.value = 'Suggest a high-protein, lower-calorie food substitution for a meal I am planning. Prefer foods from my selected cuisine.';
  } else {
    const foods = entries.map(entry => `${entry.name} (${entry.grams || '?'}g, ${Math.round(entry.calories || 0)} cal)`).join('; ');
    input.value = `Suggest practical substitutions for these foods while preserving similar protein and improving my calorie or micronutrient balance: ${foods}. Give 3 alternatives with approximate calories and macros.`;
  }
  const panel = document.getElementById('ai-chat-panel');
  if(!panel || !panel.classList.contains('open')) toggleChat();
  if(typeof setChatHistoryView === 'function') setChatHistoryView(false);
  input.focus();
}

// ══ AI PLAN MANAGEMENT ═══════════════════════════════════
let aiPlan = safeLoad('fitdash_ai_plan', null);
let customDishes = safeLoad('fitdash_custom_dishes', []);
if(!Array.isArray(customDishes)) customDishes = [];
if (activePlan === 'ai' && !aiPlan) activePlan = 'hv';

function renderSavedCustomDishes() {
  const el = document.getElementById('saved-custom-dishes');
  if(!el) return;
  el.innerHTML = customDishes.length ? `<div style="font-size:12px;font-weight:700;margin-bottom:8px">Saved custom dishes</div>${customDishes.slice(0,8).map((dish, index) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);font-size:12px"><span><strong>${escapeHtml(dish.name)}</strong> · ${escapeHtml(dish.calories != null && dish.calories !== '' ? String(dish.calories) : '?')} cal · ${escapeHtml(String(dish.servings || 1))} serving(s)</span><button class="btn-ghost" onclick="loadCustomDish(${index})" style="font-size:11px;padding:4px 8px">Edit with AI</button></div>`).join('')}` : '';
}

function loadCustomDish(index) {
  const dish = customDishes[index];
  if(!dish) return;
  document.getElementById('custom-dish-name').value = dish.name || '';
  document.getElementById('custom-dish-servings').value = dish.servings || 1;
  document.getElementById('custom-dish-info').value = (dish.ingredients || []).join(', ');
  document.getElementById('custom-dish-result').scrollIntoView({behavior:'smooth', block:'center'});
}

function toggleDishExample() {
  const example = document.getElementById('custom-dish-example');
  const button = document.querySelector('[aria-controls="custom-dish-example"]');
  if(!example || !button) return;
  example.hidden = !example.hidden;
  button.setAttribute('aria-expanded', String(!example.hidden));
}

let _customDishBusy = false;

async function generateCustomDish() {
  if(_customDishBusy) return;
  const name = document.getElementById('custom-dish-name').value.trim() || 'Custom dish';
  const info = document.getElementById('custom-dish-info').value.trim();
  const rawServings = Number(document.getElementById('custom-dish-servings').value);
  const servings = (Number.isFinite(rawServings) && rawServings > 0) ? Math.min(20, rawServings) : 1;
  const status = document.getElementById('custom-dish-status');
  const result = document.getElementById('custom-dish-result');
  if(!_isAICoachReady()) {
    const msg = 'AI recipe generation needs an AI key. You can still build & log dishes offline by ingredients above — or add a free AI key in Settings.';
    if(typeof renderNutritionMissingKeyNotice === 'function') {
      renderNutritionMissingKeyNotice(status, 'AI recipe generation', msg);
    } else if(status) {
      status.innerHTML = `<span>${escapeHtml(msg)}</span> <button type="button" class="btn-ghost nut-inline-setup-btn" onclick="if(typeof openAISettings==='function')openAISettings()" style="font-size:11px;padding:3px 8px;margin-left:4px">Set up AI →</button>`;
      if(status.style) status.style.color = 'var(--orange)';
    }
    return;
  }
  if(!info) { if(status) { status.textContent = 'Describe the ingredients or dish first.'; if(status.style) status.style.color = 'var(--orange)'; } return; }
  if(aiConfig.shareHealthData === false) { if(status) { status.textContent = 'Enable health-data sharing for personalized nutrition generation.'; if(status.style) status.style.color = 'var(--orange)'; } return; }
  _customDishBusy = true;
  status.textContent = 'Creating recipe...'; status.style.color = 'var(--muted)';
  try {
    const response = await callAI([
      {role:'system',content:'You are a practical nutrition recipe assistant. Return only valid JSON with name, servings, ingredients (array of strings), steps (array of concise cooking steps), calories, protein, carbs, and fat. Respect the user ingredients, cuisine, budget, and cooking preferences. Never invent medical claims.'},
      {role:'user',content:`Create or edit this custom dish. Name: ${name}. Servings: ${servings}. User information: ${info}. Return JSON only.`}
    ]);
    const match = response.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || response.match(/(\{[\s\S]*\})/);
    if(!match) throw new Error('AI response did not contain recipe JSON.');
    const dish = JSON.parse(match[1].trim());
    if(!dish.name || !Array.isArray(dish.ingredients) || !Array.isArray(dish.steps)) throw new Error('Recipe is missing ingredients or cooking steps.');
    result.innerHTML = `<div style="background:var(--card2);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px"><strong>${escapeHtml(dish.name)}</strong><div style="font-size:12px;color:var(--muted);margin-top:5px">${escapeHtml(dish.calories != null && dish.calories !== '' ? String(dish.calories) : '?')} cal · P ${escapeHtml(dish.protein != null && dish.protein !== '' ? String(dish.protein) : '?')}g · C ${escapeHtml(dish.carbs != null && dish.carbs !== '' ? String(dish.carbs) : '?')}g · F ${escapeHtml(dish.fat != null && dish.fat !== '' ? String(dish.fat) : '?')}g</div><div style="font-size:12px;margin-top:8px"><strong>Ingredients:</strong> ${escapeHtml(dish.ingredients.join(', '))}</div><div style="font-size:12px;margin-top:8px"><strong>Cooking steps:</strong><br>${dish.steps.map((step,index)=>`${index+1}. ${escapeHtml(step)}`).join('<br>')}</div><button class="apply-btn" id="apply-custom-dish">✅ Save custom dish</button></div>`;
    document.getElementById('apply-custom-dish').onclick = event => { customDishes.unshift({...dish, servings}); customDishes=customDishes.slice(0,20); save('fitdash_custom_dishes',customDishes); renderSavedCustomDishes(); event.target.textContent='✓ Dish saved'; event.target.disabled=true; };
    status.textContent = 'Recipe ready. Review it before saving.'; status.style.color = 'var(--green)';
  } catch(err) { status.textContent = `Recipe failed: ${err.message.slice(0,120)}`; status.style.color = 'var(--red)'; }
  finally { _customDishBusy = false; }
}

const _AI_FG_FALLBACK_MUSCLES = [
  'chest', 'front_delts', 'side_delts', 'rear_delts', 'traps',
  'lats', 'mid_back', 'lower_back', 'biceps', 'triceps',
  'forearms', 'abs', 'obliques', 'quads', 'hamstrings',
  'glutes', 'adductors', 'abductors', 'calves', 'serratus',
  'neck', 'tibialis',
];
const _AI_FG_FALLBACK_PATTERNS = [
  'squat', 'lunge', 'hinge', 'bridge', 'calf',
  'hpush', 'vpush', 'hpull', 'vpull', 'pullover',
  'lateral', 'reardelt', 'curl', 'triceps', 'dip',
  'core', 'adduction', 'abduction', 'legmachine', 'general',
];
const _AI_FG_FALLBACK_MOTIONS = [
  'pushup', 'bench', 'incline', 'ohp', 'row',
  'pullup', 'squat', 'hinge', 'lunge', 'curl',
  'overhead', 'pushdown', 'dip', 'plank', 'crunch',
  'deadbug', 'hollow', 'bridge', 'calf', 'raise',
  'legext', 'legcurl',
];

function parseAIFormGuideJSON(rawText) {
  if(typeof rawText !== 'string' || !rawText.trim()) return null;
  const isPlainObj = v => Boolean(v && typeof v === 'object' && !Array.isArray(v));
  const trimmed = rawText.trim();

  // If the full reply is already valid JSON, accept only a plain object (reject top-level arrays/primitives).
  try {
    const direct = JSON.parse(trimmed);
    return isPlainObj(direct) ? direct : null;
  } catch(_) {}

  // Check fenced ```json blocks first; if a fence contains a valid non-object JSON value (e.g. array), skip digging inside it.
  let sawFencedJson = false;
  for(const match of trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const body = match[1] ? match[1].trim() : '';
    if(!body) continue;
    try {
      const parsed = JSON.parse(body);
      sawFencedJson = true;
      if(isPlainObj(parsed)) return parsed;
    } catch(_) {}
  }
  if(sawFencedJson) return null;

  if(typeof extractFitdashPlanJSON === 'function') {
    const viaPlan = extractFitdashPlanJSON(trimmed);
    if(isPlainObj(viaPlan)) return viaPlan;
  }

  // Fallback balanced-brace scan when prose contains extra braces around the JSON object
  for(let start = trimmed.indexOf('{'); start !== -1; start = trimmed.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for(let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if(inStr) {
        if(escaped) { escaped = false; }
        else if(ch === '\\') { escaped = true; }
        else if(ch === '"') { inStr = false; }
      } else if(ch === '"') {
        inStr = true;
      } else if(ch === '{') {
        depth++;
      } else if(ch === '}') {
        depth--;
        if(depth === 0) {
          try {
            const parsed = JSON.parse(trimmed.slice(start, i + 1));
            if(isPlainObj(parsed)) return parsed;
          } catch(_) {}
          break;
        }
      }
    }
  }
  return null;
}

async function generateAIFormGuide(name, opts = {}) {
  const cleanName = String(name || '').trim();
  if(!cleanName) throw new Error('Enter an exercise name before generating a form guide.');

  const { muscle = '', tips = '', callAIImpl } = opts || {};
  const usingCustomCall = typeof callAIImpl === 'function';

  if(!usingCustomCall) {
    if(aiOfflineBlocked()) {
      const err = new Error('You are offline. Connect to the internet to generate an AI form guide.');
      err.name = 'OfflineError';
      throw err;
    }
    const cfg = (typeof aiConfig === 'object' && aiConfig) ? aiConfig : { provider: 'groq', apiKeys: {} };
    const provider = cfg.provider || 'groq';
    const hasKey = typeof getProviderApiKey === 'function'
      ? Boolean(getProviderApiKey(provider))
      : Boolean((cfg.apiKeys && cfg.apiKeys[provider]) || cfg.apiKey);
    if(provider !== 'ollama' && !hasKey) {
      throw new Error('Configure an AI API key in Settings -> AI Coach to generate AI form guides.');
    }
  }

  const muscleIds = (typeof MUSCLE_NAMES === 'object' && MUSCLE_NAMES) ? Object.keys(MUSCLE_NAMES) : _AI_FG_FALLBACK_MUSCLES;
  const patternIds = (typeof FORM_PATTERNS === 'object' && FORM_PATTERNS) ? Object.keys(FORM_PATTERNS) : _AI_FG_FALLBACK_PATTERNS;
  const motionIds = (typeof MOTION_SPECS === 'object' && MOTION_SPECS) ? Object.keys(MOTION_SPECS) : _AI_FG_FALLBACK_MOTIONS;

  const systemPrompt = [
    'You are a strength and biomechanics coach. Return ONLY one valid JSON object with no surrounding prose and no image URLs.',
    `Valid muscle IDs (${muscleIds.length}): ${muscleIds.join(', ')}.`,
    `Valid pattern IDs (${patternIds.length}): ${patternIds.join(', ')}.`,
    `Valid motionKey IDs (${motionIds.length}): ${motionIds.join(', ')}.`,
    'JSON schema: { "primary": [1-4 muscle IDs], "secondary": [0-4 muscle IDs disjoint from primary], "pattern": "<pattern ID>", "motionKey": "<motionKey ID>", "equipment": "bodyweight|dumbbell|barbell|machine|cable|kettlebell|bands|ez-bar|pullup_bar|bench|other", "force": "push|pull|static", "mechanic": "compound|isolation", "level": "beginner|intermediate|expert", "setup": "<setup cue>", "eccentric": "<lowering cue>", "concentric": "<lifting cue>", "mistakes": [["<mistake>","<fix>"]], "instructions": ["<step 1>","<step 2>","<step 3>"], "tips": "<1 concise coaching cue>" }.',
  ].join('\n');

  const userLines = [`Generate the form guide JSON for exercise: "${cleanName}".`];
  if(String(muscle || '').trim()) userLines.push(`Target muscles hint: ${String(muscle).trim()}.`);
  if(String(tips || '').trim()) userLines.push(`Coaching notes hint: ${String(tips).trim()}.`);
  userLines.push('Return strict JSON only.');

  const aiCaller = usingCustomCall ? callAIImpl : callAI;
  const rawReply = await aiCaller([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userLines.join(' ') },
  ], { temperature: 0.25 });

  const parsed = parseAIFormGuideJSON(rawReply);
  if(!parsed) throw new Error('AI response did not contain a valid form guide JSON object.');

  const hasExpectedField = ['primary', 'primaryMuscles', 'pattern', 'motionKey', 'setup', 'eccentric', 'concentric', 'instructions', 'tips']
    .some(k => parsed[k] !== undefined && parsed[k] !== null && parsed[k] !== '');
  if(!hasExpectedField) throw new Error('AI response was missing form guide fields.');

  if(typeof sanitizeFormGuideData !== 'function') {
    throw new Error('Exercise database sanitizer is unavailable.');
  }

  const sanitized = sanitizeFormGuideData({ ...parsed, source: 'ai' }, cleanName, String(muscle || '').trim());
  if(!sanitized || !Array.isArray(sanitized.primary) || !sanitized.primary.length) {
    throw new Error('AI form guide could not be validated.');
  }
  return sanitized;
}

const _AI_NUTRITION_FALLBACK_MICRO_KEYS = [
  'fiber_g', 'sodium_mg', 'potassium_mg', 'calcium_mg', 'iron_mg',
  'magnesium_mg', 'zinc_mg', 'phosphorus_mg', 'folate_mcg', 'vitamin_a_mcg',
  'vitamin_c_mg', 'vitamin_d_mcg', 'vitamin_e_mg', 'vitamin_k_mcg', 'vitamin_b12_mcg',
];

function _aiSanitizeNutritionFallback(raw) {
  const keys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
    ? NUTRITION_MICRO_KEYS
    : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
  const cleanNum = (v, dp) => {
    if(v === null || v === undefined || v === '' || typeof v === 'boolean') return 0;
    const n = Number(v);
    if(!Number.isFinite(n) || n < 0) return 0;
    const f = Math.pow(10, dp);
    const r = Math.round((n + Number.EPSILON) * f) / f;
    return r === 0 ? 0 : r;
  };
  const micros = {};
  const srcM = (raw && raw.micros && typeof raw.micros === 'object' && !Array.isArray(raw.micros)) ? raw.micros : null;
  for(const k of keys) micros[k] = cleanNum(srcM ? srcM[k] : (raw ? raw[k] : 0), 2);
  const kcalRaw = raw && raw.kcal !== undefined ? raw.kcal : (raw ? raw.calories : 0);
  return {
    grams: cleanNum(raw && raw.grams, 1),
    kcal: cleanNum(kcalRaw, 1),
    protein: cleanNum(raw && raw.protein, 1),
    carbs: cleanNum(raw && raw.carbs, 1),
    fat: cleanNum(raw && raw.fat, 1),
    micros,
  };
}

async function evaluateNutritionWithAI(name, ingredients, opts = {}) {
  const list = Array.isArray(ingredients) ? ingredients : [];
  const formattedLines = [];
  for(const item of list) {
    if(typeof item === 'string') {
      const s = item.trim();
      if(s) formattedLines.push(s);
    } else if(Array.isArray(item)) {
      const ingName = String(item[0] || '').trim();
      if(!ingName) continue;
      const amt = item[1];
      if(typeof amt === 'number' && Number.isFinite(amt) && amt > 0) {
        formattedLines.push(`${ingName}: ${Math.round(amt * 10) / 10}g`);
      } else if(amt != null && String(amt).trim()) {
        formattedLines.push(`${String(amt).trim()} ${ingName}`);
      } else {
        formattedLines.push(ingName);
      }
    } else if(item && typeof item === 'object') {
      const ingName = String(item.name || item.ingredient || '').trim();
      if(!ingName) continue;
      const g = Number(item.grams);
      const measure = item.measure != null ? String(item.measure).trim() : '';
      if(item.grams !== undefined && item.grams !== null && item.grams !== '' && typeof item.grams !== 'boolean' && Number.isFinite(g) && g > 0) {
        formattedLines.push(`${ingName}: ${Math.round(g * 10) / 10}g${measure ? ` (${measure})` : ''}`);
      } else if(measure) {
        formattedLines.push(`${measure} ${ingName}`);
      } else {
        formattedLines.push(ingName);
      }
    }
  }
  if(!formattedLines.length) {
    throw new Error('Provide at least one ingredient to evaluate with AI.');
  }

  const { servings = 1, callAIImpl } = opts || {};
  const rawServings = Number(servings);
  const cleanServings = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;
  const usingCustomCall = typeof callAIImpl === 'function';

  if(!usingCustomCall) {
    if(aiOfflineBlocked()) {
      const err = new Error('You are offline. Connect to the internet to run AI live nutrition evaluation.');
      err.name = 'OfflineError';
      throw err;
    }
    const cfg = (typeof aiConfig === 'object' && aiConfig) ? aiConfig : { provider: 'groq', apiKeys: {} };
    const provider = cfg.provider || 'groq';
    const hasKey = typeof getProviderApiKey === 'function'
      ? Boolean(getProviderApiKey(provider))
      : Boolean((cfg.apiKeys && cfg.apiKeys[provider]) || cfg.apiKey);
    if(provider !== 'ollama' && !hasKey) {
      throw new Error('Configure an AI API key in Settings -> AI Coach to run AI nutrition evaluation.');
    }
  }

  const microKeys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
    ? NUTRITION_MICRO_KEYS
    : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
  const microSchema = microKeys.map(k => `"${k}": number`).join(', ');
  const cleanName = String(name || 'Recipe').trim() || 'Recipe';

  const systemPrompt = [
    'You are a registered dietitian and food composition analyst. Return ONLY one strict JSON object with no markdown or extra prose.',
    'Estimate TOTAL recipe nutrition summed across all listed ingredients (not per-serving).',
    `Required JSON schema: { "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number, "micros": { ${microSchema} }, "note": "short 1-line nutrition note" }.`,
    'All numeric values must be non-negative numbers in the exact units implied by each key (g, mg, mcg).',
  ].join('\n');

  const userPrompt = [
    `Recipe / Dish: "${cleanName}" (yields ${cleanServings} serving${cleanServings === 1 ? '' : 's'}).`,
    'Ingredients:',
    ...formattedLines.map(line => `- ${line}`),
    'Return strict JSON only.',
  ].join('\n');

  const aiCaller = usingCustomCall ? callAIImpl : callAI;
  const rawReply = await aiCaller([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ], { temperature: 0.2 });

  const parsed = parseAIFormGuideJSON(rawReply);
  if(!parsed) throw new Error('AI response did not contain a valid nutrition JSON object.');

  const hasMacro = ['kcal', 'calories', 'protein', 'carbs', 'fat'].some(k => {
    const v = parsed[k];
    return v !== undefined && v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
  });
  if(!hasMacro) throw new Error('AI response was missing macro nutrition fields.');

  const sanitizer = typeof sanitizeNutritionTotals === 'function' ? sanitizeNutritionTotals : _aiSanitizeNutritionFallback;
  const mappedTotalInput = {
    ...parsed,
    kcal: parsed.kcal !== undefined ? parsed.kcal : parsed.calories,
  };
  const total = sanitizer(mappedTotalInput);

  const perServingMicros = {};
  for(const k of microKeys) {
    perServingMicros[k] = (total.micros[k] || 0) / cleanServings;
  }
  const perServing = sanitizer({
    grams: total.grams / cleanServings,
    kcal: total.kcal / cleanServings,
    protein: total.protein / cleanServings,
    carbs: total.carbs / cleanServings,
    fat: total.fat / cleanServings,
    micros: perServingMicros,
  });

  const note = typeof parsed.note === 'string'
    ? parsed.note.replace(/\s+/g, ' ').trim().slice(0, 200)
    : '';

  return {
    total,
    perServing,
    servings: cleanServings,
    matchedCount: formattedLines.length,
    totalCount: formattedLines.length,
    coveragePct: 100,
    matchedItems: [],
    unmatchedItems: [],
    needsAIEvaluation: false,
    note,
    source: 'ai',
  };
}

async function generateHealthierRecipeWithAI(recipe, opts = {}) {
  if(!recipe || typeof recipe !== 'object') {
    throw new Error('Provide a recipe to make healthier with AI.');
  }
  const origIngredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
  const formattedIngs = [];
  for(const item of origIngredients) {
    if(typeof item === 'string' && item.trim()) {
      formattedIngs.push(item.trim());
    } else if(item && typeof item === 'object') {
      const ingName = String(item.name || item.ingredient || '').trim();
      if(!ingName) continue;
      const measure = item.measure != null ? String(item.measure).trim() : '';
      const g = Number(item.grams);
      if(Number.isFinite(g) && g > 0) {
        formattedIngs.push(`${ingName}: ${Math.round(g * 10) / 10}g${measure ? ` (${measure})` : ''}`);
      } else if(measure) {
        formattedIngs.push(`${measure} ${ingName}`);
      } else {
        formattedIngs.push(ingName);
      }
    }
  }
  if(!formattedIngs.length) {
    throw new Error('Provide at least one recipe ingredient to make healthier.');
  }

  const { callAIImpl, config, apiKey, activeEvaluation } = opts || {};
  const usingCustomCall = typeof callAIImpl === 'function';
  const effectiveConfig = (config && typeof config === 'object')
    ? config
    : ((typeof aiConfig === 'object' && aiConfig) ? aiConfig : { provider: 'groq', apiKeys: {} });

  if(!usingCustomCall) {
    if(aiOfflineBlocked()) {
      const err = new Error('You are offline. Connect to the internet to generate a healthier recipe with AI.');
      err.name = 'OfflineError';
      throw err;
    }
    const provider = effectiveConfig.provider || 'groq';
    const hasKey = Boolean(apiKey)
      || (typeof getProviderApiKey === 'function' && !config
        ? Boolean(getProviderApiKey(provider))
        : Boolean((effectiveConfig.apiKeys && effectiveConfig.apiKeys[provider]) || effectiveConfig.apiKey));
    if(provider !== 'ollama' && !hasKey) {
      throw new Error('Configure an AI API key in Settings -> AI Coach to make recipes healthier with AI.');
    }
  }

  const rawServings = Number(recipe.servings);
  const cleanServings = (Number.isFinite(rawServings) && rawServings > 0) ? rawServings : 1;
  const microKeys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
    ? NUTRITION_MICRO_KEYS
    : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
  const microSchema = microKeys.map(k => `"${k}": number`).join(', ');

  const currentEv = activeEvaluation || recipe.evaluation || null;
  const curPs = currentEv && currentEv.perServing ? currentEv.perServing : null;
  const goals = (typeof userGoals === 'object' && userGoals) ? userGoals : {};
  const shareHealth = effectiveConfig.shareHealthData !== false;
  const goalHint = shareHealth
    ? `User fitness goal: ${goals.goalType || 'recomp'}, daily calorie target: ${goals.calTarget || 'balanced'}, protein target: ${goals.proteinTarget || 'high-protein'}, cuisine preference: ${goals.cuisinePref || 'both'}.`
    : 'Optimize for high-volume satiety, lean protein, lower oil, and moderate sodium.';
  const halalHint = recipe.halal !== false ? 'Keep all ingredients strictly Halal (no pork or alcohol).' : '';
  const curMacroHint = curPs
    ? `Current per-serving estimate: ${Math.round(curPs.kcal || 0)} kcal, P ${curPs.protein || 0}g, C ${curPs.carbs || 0}g, F ${curPs.fat || 0}g, Sodium ${Math.round((curPs.micros && curPs.micros.sodium_mg) || 0)}mg.`
    : '';

  const systemPrompt = [
    'You are a registered dietitian and high-volume culinary coach. Return ONLY one strict JSON object with no surrounding markdown or prose.',
    'Rewrite the given recipe into a healthier, lower-oil, lower-sodium, higher-protein, high-volume satiety version while preserving its core flavor.',
    'Prefer air-frying, oven-baking, grilling, or light pan-searing over deep-frying; swap refined flours/fats/heavy salts for whole grains, lean cuts, herbs, and spices.',
    `Required JSON schema: { "name": "Healthier title", "summary": "1-2 sentence makeover summary", "swapHighlights": ["swap 1", "swap 2"], "ingredients": [{ "name": "ingredient name", "measure": "measure", "grams": number }], "steps": ["step 1", "step 2"], "nutrition": { "grams": number, "kcal": number, "protein": number, "carbs": number, "fat": number, "micros": { ${microSchema} } } }.`,
    'In "nutrition", report TOTAL recipe nutrition summed across all healthier ingredients (not per-serving). All numeric values must be non-negative.',
  ].join('\n');

  const userPrompt = [
    `Original Recipe: "${String(recipe.name || 'Recipe').trim()}" (${cleanServings} serving${cleanServings === 1 ? '' : 's'}).`,
    curMacroHint,
    goalHint,
    halalHint,
    'Original Ingredients:',
    ...formattedIngs.map(line => `- ${line}`),
    'Return strict JSON only.',
  ].filter(Boolean).join('\n');

  const callOpts = { temperature: 0.25 };
  if(config) callOpts.config = config;
  if(apiKey) callOpts.apiKey = apiKey;

  const aiCaller = usingCustomCall ? callAIImpl : callAI;
  const rawReply = await aiCaller([
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ], callOpts);

  const parsed = parseAIFormGuideJSON(rawReply);
  if(!parsed) throw new Error('AI response did not contain a valid healthier recipe JSON object.');

  const rawList = Array.isArray(parsed.ingredients) ? parsed.ingredients : [];
  const normIngredients = [];
  for(const item of rawList) {
    if(typeof item === 'string' && item.trim()) {
      normIngredients.push({ name: item.trim().slice(0, 140), measure: '' });
    } else if(item && typeof item === 'object') {
      const ingName = String(item.name || item.item || item.ingredient || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      if(!ingName) continue;
      const measure = item.measure != null ? String(item.measure).replace(/\s+/g, ' ').trim().slice(0, 100) : '';
      const g = Number(item.grams);
      const entry = { name: ingName, measure };
      if(item.grams !== undefined && item.grams !== null && item.grams !== '' && typeof item.grams !== 'boolean' && Number.isFinite(g) && g > 0) {
        entry.grams = Math.round(g * 10) / 10;
      }
      normIngredients.push(entry);
    }
  }
  if(!normIngredients.length) {
    throw new Error('AI healthier recipe response was missing ingredients.');
  }

  const newName = String(parsed.name || `Healthier ${recipe.name || 'Recipe'}`).replace(/\s+/g, ' ').trim().slice(0, 160);
  const summary = String(parsed.summary || parsed.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const rawHighlights = Array.isArray(parsed.swapHighlights)
    ? parsed.swapHighlights
    : (Array.isArray(parsed.swaps) ? parsed.swaps : []);
  const swapHighlights = rawHighlights
    .map(h => String(h || '').replace(/\s+/g, ' ').trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 8);
  const rawSteps = Array.isArray(parsed.steps)
    ? parsed.steps
    : (Array.isArray(parsed.instructions) ? parsed.instructions : []);
  const normSteps = rawSteps
    .map(s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, 12);

  const sanitizer = typeof sanitizeNutritionTotals === 'function' ? sanitizeNutritionTotals : _aiSanitizeNutritionFallback;
  const offlineEval = typeof evaluateIngredientsOffline === 'function'
    ? evaluateIngredientsOffline(normIngredients, { servings: cleanServings, recipeContext: { name: newName, steps: normSteps } })
    : null;

  const aiNutrRaw = (parsed.nutrition && typeof parsed.nutrition === 'object' && !Array.isArray(parsed.nutrition))
    ? parsed.nutrition
    : parsed;
  const hasAiMacros = ['kcal', 'calories', 'protein', 'carbs', 'fat'].some(k => {
    const v = aiNutrRaw[k];
    return v !== undefined && v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v)) && Number(v) > 0;
  });

  let evaluation;
  if(offlineEval && offlineEval.matchedCount > 0 && (offlineEval.coveragePct === 100 || !hasAiMacros)) {
    const total = sanitizer(offlineEval.total);
    const perServing = sanitizer(offlineEval.perServing);
    evaluation = {
      ...offlineEval,
      total,
      perServing,
      note: summary,
      source: 'ai-healthier',
    };
  } else if(hasAiMacros) {
    const total = sanitizer({
      ...aiNutrRaw,
      kcal: aiNutrRaw.kcal !== undefined ? aiNutrRaw.kcal : aiNutrRaw.calories,
    });
    const perServingMicros = {};
    for(const k of microKeys) {
      perServingMicros[k] = (total.micros[k] || 0) / cleanServings;
    }
    const perServing = sanitizer({
      grams: total.grams / cleanServings,
      kcal: total.kcal / cleanServings,
      protein: total.protein / cleanServings,
      carbs: total.carbs / cleanServings,
      fat: total.fat / cleanServings,
      micros: perServingMicros,
    });
    evaluation = {
      total,
      perServing,
      servings: cleanServings,
      matchedCount: normIngredients.length,
      totalCount: normIngredients.length,
      coveragePct: 100,
      matchedItems: (offlineEval && Array.isArray(offlineEval.matchedItems)) ? offlineEval.matchedItems : [],
      unmatchedItems: [],
      needsAIEvaluation: false,
      oilAbsorptionApplied: false,
      note: summary,
      source: 'ai-healthier',
    };
  } else {
    const empty = sanitizer({});
    evaluation = {
      total: empty,
      perServing: empty,
      servings: cleanServings,
      matchedCount: 0,
      totalCount: normIngredients.length,
      coveragePct: 0,
      matchedItems: [],
      unmatchedItems: normIngredients.map((i, idx) => ({ ingredientIndex: idx, name: i.name, measure: i.measure, grams: i.grams || 0, estimated: true, unit: 'g' })),
      needsAIEvaluation: true,
      oilAbsorptionApplied: false,
      note: summary,
      source: 'ai-healthier',
    };
  }

  return {
    name: newName,
    summary,
    swapHighlights,
    ingredients: normIngredients,
    steps: normSteps,
    evaluation,
    source: 'ai-healthier',
  };
}

let _aiPlanRevision = 0;
const _aiMealSlotRevisions = new Map();
const _aiMealPendingOps = new Set();

function _recalcAIPlanDailyCal(plan) {
  if(!plan || !plan.meals) return plan ? plan.dailyCal : null;
  let sum = 0;
  let counted = 0;
  for(const slot of ['breakfast', 'lunch', 'dinner', 'snacks']) {
    const arr = plan.meals[slot];
    if(!Array.isArray(arr)) continue;
    for(const item of arr) {
      if(!item || typeof item !== 'object') continue;
      const k = _parseMealKcal(item.kcal ?? item.calories ?? item.cal);
      if(k !== null) { sum += k; counted++; }
    }
  }
  return counted > 0 ? Math.round(sum) : (plan.dailyCal || null);
}

function _reopenAIMealCard(slotKey, idx) {
  const card = document.getElementById(`mc-ai-${slotKey}-${idx}`);
  if(card && card.classList) card.classList.add('open');
}

function _renderAIMealMissingKey(statusEl, featureLabel, detail) {
  if(typeof renderNutritionMissingKeyNotice === 'function' && renderNutritionMissingKeyNotice(statusEl, featureLabel, detail)) {
    return true;
  }
  if(statusEl) {
    statusEl.innerHTML = `<span>${escapeHtml(detail)}</span> <button type="button" class="btn-ghost nut-inline-setup-btn" onclick="if(typeof openAISettings==='function')openAISettings()" style="font-size:11px;padding:3px 8px;margin-left:4px">Set up AI →</button>`;
    if(statusEl.style) statusEl.style.color = 'var(--orange)';
    return true;
  }
  return false;
}

function applyAIPlan(planData) {
  const normalized = normalizeAIMealPlan(planData) || planData;
  if(!normalized || typeof normalized !== 'object') return;
  _aiPlanRevision++;
  _aiMealSlotRevisions.clear();
  aiPlan = { ...normalized, createdAt: getLocalDateStr() };
  save('fitdash_ai_plan', aiPlan);
  renderAIPlan();
  if(typeof switchPlan === 'function') switchPlan('ai');
  // Notify in chat
  chatHistory.push({ role:'assistant', content:'✅ Your personalized meal plan has been applied! Check **Nutrition → Recipes & Plans → 🤖 My AI Meal Plan** to see it.', ts: Date.now() });
  save('fitdash_chat', chatHistory.slice(-20));
  saveChatThreadToDb().catch(() => {});
  renderChatMessages();
}

function renderAIPlan() {
  const el = document.getElementById('plan-ai-content');
  if(!el) return;

  if(!aiPlan || !aiPlan.meals) {
    el.innerHTML = `<div class="card" style="padding:20px;border:1px solid var(--card-border);border-radius:var(--radius);background:var(--card);text-align:center;">
      <div style="font-size:15px;font-weight:700;margin-bottom:8px">No AI meal plan generated yet</div>
      <div style="color:var(--muted);margin-bottom:16px">Use the AI Coach to create a plan tailored to your goals, cuisine preference, and food budget.</div>
      <button class="btn-red" onclick="openAIPlanChat()" style="max-width:240px;margin:0 auto">Generate AI Meal Plan</button>
      <div id="plan-ai-status" aria-live="polite" style="font-size:12px;color:var(--muted);margin-top:10px"></div>
    </div>`;
    return;
  }

  const m = aiPlan.meals;
  let html = `<div style="margin-bottom:16px">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--muted);background:var(--card);border:1px solid var(--card-border);border-radius:var(--radius-sm);padding:10px 14px">
      <div>🤖 <strong style="color:var(--text)">AI-Generated · ${escapeHtml(aiPlan.dailyCal != null && aiPlan.dailyCal !== '' ? String(aiPlan.dailyCal) : '?')} cal/day</strong>&nbsp;·&nbsp;Created ${escapeHtml(aiPlan.createdAt || '')}</div>
      <button type="button" class="btn-ghost" onclick="saveAIPlanToLibrary('meal', aiPlan, this)" style="font-size:11px;padding:5px 10px">💾 Save to AI Plans library</button>
    </div>
  </div>`;

  const renderSlot = (slotKey, title, icon, meals) => {
    if(!Array.isArray(meals) || !meals.length) return '';
    const entries = meals
      .map((item, origIdx) => ({ item, origIdx }))
      .filter(e => e.item && typeof e.item === 'object');
    if(!entries.length) return '';

    let out = `<div class="meal-section"><div class="meal-header"><div class="meal-title">${icon} ${title}</div></div>`;
    out += entries.map(({ item, origIdx }) => {
      const cardId = `mc-ai-${slotKey}-${origIdx}`;
      const enriched = enrichAIMealDetails(item);
      const subBits = [];
      if(enriched.protein != null) subBits.push(`P ${enriched.protein}g`);
      if(enriched.carbs != null) subBits.push(`C ${enriched.carbs}g`);
      if(enriched.fat != null) subBits.push(`F ${enriched.fat}g`);
      const macroSubHtml = subBits.length
        ? `<div class="ai-meal-sub">${escapeHtml(subBits.join(' · '))}</div>`
        : '';

      const hasAnyMacro = enriched.protein != null || enriched.carbs != null || enriched.fat != null;
      const macroPillsHtml = hasAnyMacro
        ? `<div class="hv-macros" style="margin-top:12px">
            <span class="cal-macro-pill p">P ${escapeHtml(enriched.protein != null ? String(enriched.protein) : '?')}g</span>
            <span class="cal-macro-pill c">C ${escapeHtml(enriched.carbs != null ? String(enriched.carbs) : '?')}g</span>
            <span class="cal-macro-pill f">F ${escapeHtml(enriched.fat != null ? String(enriched.fat) : '?')}g</span>
            ${enriched.macrosEstimated ? '<span class="ai-meal-est-badge">Est. offline</span>' : ''}
          </div>`
        : '';

      const descHtml = enriched.showDesc
        ? `<div class="meal-desc">${escapeHtml(enriched.desc)}</div>`
        : '';

      const ingredientsHtml = enriched.ingredients.length
        ? `<div class="hv-section-title">Ingredients</div>
           <ul class="hv-ingredients">${enriched.ingredients.map(ing => `<li><span>${escapeHtml(ing.name)}</span><strong>${escapeHtml(ing.amountLabel || '')}</strong></li>`).join('')}</ul>`
        : '';

      const stepsHtml = `<div class="hv-section-title">Cooking Steps</div>` + (enriched.steps.length
        ? `<ol class="hv-steps">${enriched.steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol>`
        : `<div class="ai-meal-empty-note">No cooking steps included yet — tap ✨ Fill Steps &amp; Micros (AI) below.</div>`);

      const microsHtml = (enriched.micros && typeof renderMicronutrientValues === 'function')
        ? `<details class="nut-collapse ai-meal-micros">
            <summary>🧪 Micronutrients (15)${enriched.microsSource === 'offline' ? ' · Est. offline' : ''}</summary>
            <div class="nut-collapse-body">
              <div class="ndb-micro-grid">${renderMicronutrientValues(enriched.micros)}</div>
            </div>
          </details>`
        : '';

      const swapsHtml = enriched.swaps.length
        ? `<div class="hv-swap ai-meal-swaps">
            <div class="ai-meal-swaps-title">🔁 <strong>Possible Swaps</strong></div>
            <ul class="ai-meal-swaps-list">${enriched.swaps.map(sw => `<li>${escapeHtml(sw)}</li>`).join('')}</ul>
          </div>`
        : `<div class="hv-swap ai-meal-swaps">
            🔁 <strong>Possible Swaps:</strong> Balanced pick as-is — tap <strong>🔄 Swap Meal (AI)</strong> below for a fresh alternative.
          </div>`;

      return `
      <div class="meal-card" id="${cardId}">
        <div class="meal-card-header" onclick="toggleMeal('${cardId}')">
          <div class="meal-icon">${escapeHtml(item.emoji || AI_MEAL_SLOT_EMOJIS[slotKey] || '🍽️')}</div>
          <div class="meal-name">${escapeHtml(item.name || 'Meal')}${macroSubHtml}</div>
          <div class="meal-cals">${escapeHtml(enriched.kcal != null ? String(enriched.kcal) : '?')} cal</div>
          <div class="meal-chevron">▼</div>
        </div>
        <div class="meal-card-body">
          ${macroPillsHtml}
          ${descHtml}
          ${ingredientsHtml}
          ${stepsHtml}
          ${microsHtml}
          ${swapsHtml}
          <div class="ai-meal-actions">
            <button type="button" class="btn-red" onclick="logAIMealPlanItem('${slotKey}', ${origIdx}, this)">➕ Log Meal</button>
            <button type="button" class="btn-ghost" onclick="enrichAIMealWithAI('${slotKey}', ${origIdx}, this)">✨ Fill Steps &amp; Micros (AI)</button>
            <button type="button" class="btn-ghost" onclick="swapAIMealWithAI('${slotKey}', ${origIdx}, this)">🔄 Swap Meal (AI)</button>
          </div>
          <div class="ai-meal-status" id="ai-meal-status-${slotKey}-${origIdx}" aria-live="polite"></div>
        </div>
      </div>`;
    }).join('');
    out += '</div>';
    return out;
  };

  html += renderSlot('breakfast', 'Breakfast', '🌅', m.breakfast);
  html += renderSlot('lunch', 'Lunch', '☀️', m.lunch);
  html += renderSlot('dinner', 'Dinner', '🌙', m.dinner);
  html += renderSlot('snacks', 'Snacks', '🍬', m.snacks);

  html += `<div style="margin-top:16px;display:flex;gap:8px">
    <button class="btn-ghost" onclick="clearAIPlan()" style="color:var(--muted)">🗑 Clear Plan</button>
  </div>`;

  el.innerHTML = html;
}

function logAIMealPlanItem(slotKey, idx, btn) {
  if(!aiPlan || !aiPlan.meals || !Array.isArray(aiPlan.meals[slotKey])) return null;
  const meal = aiPlan.meals[slotKey][idx];
  if(!meal || typeof meal !== 'object') return null;
  if(typeof addFoodEntry !== 'function') return null;

  const enriched = enrichAIMealDetails(meal);
  const extra = enriched.micros ? { micros: enriched.micros } : undefined;
  const logged = addFoodEntry(
    String(meal.name || 'AI Meal').trim(),
    Math.round(enriched.totalGrams || 0),
    Math.round(enriched.kcal || 0),
    Math.round(enriched.protein || 0),
    Math.round(enriched.carbs || 0),
    Math.round(enriched.fat || 0),
    'ai-plan',
    '',
    extra
  );
  if(btn) {
    btn.textContent = '✓ Logged';
    btn.disabled = true;
  }
  const statusEl = document.getElementById(`ai-meal-status-${slotKey}-${idx}`);
  if(statusEl) {
    statusEl.textContent = `✓ Logged ${Math.round(enriched.kcal || 0)} kcal to Today's Calories.`;
    if(statusEl.style) statusEl.style.color = 'var(--green)';
  }
  return logged;
}

async function enrichAIMealWithAI(slotKey, idx, btn) {
  if(!aiPlan || !aiPlan.meals || !Array.isArray(aiPlan.meals[slotKey])) return null;
  const meal = aiPlan.meals[slotKey][idx];
  if(!meal || typeof meal !== 'object') return null;

  const opKey = `${slotKey}:${idx}`;
  if(_aiMealPendingOps.has(opKey)) return null;

  const statusEl = document.getElementById(`ai-meal-status-${slotKey}-${idx}`);
  const aiReady = typeof isNutritionAIReady === 'function' ? isNutritionAIReady() : _isAICoachReady();
  if(!aiReady) {
    const msg = 'Offline macros, ingredients & 15 micros already work. Add a free AI key in Settings to generate cooking steps and AI-refined micros.';
    if(!_renderAIMealMissingKey(statusEl, 'AI meal details', msg)) alert(msg);
    return null;
  }
  if(typeof aiOfflineBlocked === 'function' && aiOfflineBlocked()) {
    const msg = 'You are offline. Connect to the internet to fill cooking steps and micros with AI.';
    if(statusEl) {
      statusEl.textContent = msg;
      if(statusEl.style) statusEl.style.color = 'var(--orange)';
    } else {
      alert(msg);
    }
    return null;
  }

  const reqPlanRev = _aiPlanRevision;
  const reqSlotRev = _aiMealSlotRevisions.get(opKey) || 0;
  const planRef = aiPlan;
  const mealRef = meal;
  const isStale = () => (
    !aiPlan
    || aiPlan !== planRef
    || _aiPlanRevision !== reqPlanRev
    || (_aiMealSlotRevisions.get(opKey) || 0) !== reqSlotRev
    || !aiPlan.meals
    || !Array.isArray(aiPlan.meals[slotKey])
    || aiPlan.meals[slotKey][idx] !== mealRef
  );
  const origBtnText = btn ? btn.textContent : '';
  _aiMealPendingOps.add(opKey);
  if(btn) { btn.disabled = true; btn.textContent = '✨ Filling…'; }
  if(statusEl) {
    statusEl.textContent = '✨ Generating cooking steps, macros & 15 micronutrients…';
    if(statusEl.style) statusEl.style.color = 'var(--muted)';
  }

  try {
    const enriched = enrichAIMealDetails(meal);
    const microKeys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
      ? NUTRITION_MICRO_KEYS
      : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
    const microSchema = microKeys.map(k => `"${k}": number`).join(', ');
    const ingLines = enriched.ingredients.length
      ? enriched.ingredients.map(i => `- ${i.name}${i.amountLabel ? ': ' + i.amountLabel : ''}`).join('\n')
      : '- Infer practical measured ingredients from the meal title.';

    const systemPrompt = [
      'You are a registered dietitian and high-volume cooking coach. Return ONLY one strict JSON object with no surrounding markdown or prose.',
      'Fill in complete ingredients with gram weights, concise numbered cooking steps, accurate macros, all 15 micronutrients, and 1–2 practical low-oil / high-volume swaps for the given meal.',
      'Keep all ingredients strictly Halal (no pork or alcohol).',
      `Required JSON schema: { "kcal": number, "protein": number, "carbs": number, "fat": number, "desc": "short 1-line description", "ingredients": [{ "name": string, "measure": string, "grams": number }], "steps": ["step 1", "step 2"], "volumeSwap": string, "swaps": [string], "micros": { ${microSchema} } }.`,
    ].join('\n');

    const userPrompt = [
      `Meal slot: ${slotKey}`,
      `Meal: "${String(meal.name || 'Meal').trim()}"`,
      `Current estimate: ${enriched.kcal != null ? enriched.kcal + ' kcal' : 'unknown kcal'}${enriched.protein != null ? `, P ${enriched.protein}g` : ''}${enriched.carbs != null ? `, C ${enriched.carbs}g` : ''}${enriched.fat != null ? `, F ${enriched.fat}g` : ''}`,
      'Ingredients:',
      ingLines,
      'Return strict JSON only.',
    ].join('\n');

    const rawReply = await callAI([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ], { temperature: 0.25 });

    const parsed = parseAIFormGuideJSON(rawReply);
    if(!parsed) throw new Error('AI response did not contain valid meal details JSON.');

    // Ignore stale completion if plan was cleared/replaced or this meal slot changed mid-request
    if(isStale()) {
      return null;
    }

    const sanitizer = typeof sanitizeNutritionTotals === 'function' ? sanitizeNutritionTotals : _aiSanitizeNutritionFallback;
    const nutrInput = {
      ...parsed,
      kcal: parsed.kcal !== undefined ? parsed.kcal : parsed.calories,
    };
    const sanitized = sanitizer(nutrInput);
    const parsedAiKcal = _parseMealKcal(parsed.kcal ?? parsed.calories);
    const parsedAiP = _parseMealNum(parsed.protein, 1);
    const parsedAiC = _parseMealNum(parsed.carbs, 1);
    const parsedAiF = _parseMealNum(parsed.fat, 1);
    const hasAiKcal = Number.isFinite(parsedAiKcal) && parsedAiKcal >= 0;
    const hasAiP = Number.isFinite(parsedAiP) && parsedAiP >= 0;
    const hasAiC = Number.isFinite(parsedAiC) && parsedAiC >= 0;
    const hasAiF = Number.isFinite(parsedAiF) && parsedAiF >= 0;

    const normIngredients = _normalizeMealIngredientsArray(parsed.ingredients);
    const normSteps = _normalizeMealStepsArray(parsed.steps ?? parsed.cookingSteps ?? parsed.instructions);
    const normSwaps = _normalizeMealSwaps(parsed);
    const normMicros = _normalizeMealMicros(sanitized.micros);
    const desc = (typeof parsed.desc === 'string' && parsed.desc.trim())
      ? parsed.desc.trim().slice(0, 200)
      : (typeof meal.desc === 'string' ? meal.desc : '');

    if(!normSteps.length && !normIngredients.length && !normMicros && !hasAiKcal && !hasAiP) {
      throw new Error('AI response did not include meal details.');
    }

    const updated = {
      ...meal,
      desc,
      kcal: hasAiKcal ? parsedAiKcal : (enriched.kcal != null ? enriched.kcal : meal.kcal),
      protein: hasAiP ? parsedAiP : (enriched.protein != null ? enriched.protein : meal.protein),
      carbs: hasAiC ? parsedAiC : (enriched.carbs != null ? enriched.carbs : meal.carbs),
      fat: hasAiF ? parsedAiF : (enriched.fat != null ? enriched.fat : meal.fat),
    };
    if(normIngredients.length) updated.ingredients = normIngredients;
    if(normSteps.length) updated.steps = normSteps;
    if(normMicros) updated.micros = normMicros;
    if(normSwaps.length) updated.swaps = normSwaps;
    if(typeof parsed.volumeSwap === 'string' && parsed.volumeSwap.trim()) {
      updated.volumeSwap = parsed.volumeSwap.trim().slice(0, 240);
    }

    const prevKcal = _parseMealKcal(meal.kcal);
    aiPlan.meals[slotKey][idx] = updated;
    if(prevKcal !== _parseMealKcal(updated.kcal)) {
      aiPlan.dailyCal = _recalcAIPlanDailyCal(aiPlan);
    }
    _aiMealSlotRevisions.set(opKey, reqSlotRev + 1);
    save('fitdash_ai_plan', aiPlan);
    renderAIPlan();
    _reopenAIMealCard(slotKey, idx);

    const liveStatus = document.getElementById(`ai-meal-status-${slotKey}-${idx}`);
    if(liveStatus) {
      liveStatus.textContent = '✓ Cooking steps, macros & 15 micronutrients updated.';
      if(liveStatus.style) liveStatus.style.color = 'var(--green)';
    }
    return updated;
  } catch(err) {
    if(!isStale()) {
      const msg = typeof friendlyAIError === 'function'
        ? friendlyAIError(err)
        : (err && err.message ? String(err.message) : 'Failed to fill meal details');
      const liveStatus = document.getElementById(`ai-meal-status-${slotKey}-${idx}`) || statusEl;
      if(liveStatus) {
        liveStatus.textContent = `Could not update meal (${msg}).`;
        if(liveStatus.style) liveStatus.style.color = 'var(--red)';
      }
    }
    return null;
  } finally {
    _aiMealPendingOps.delete(opKey);
    if(btn) { btn.disabled = false; btn.textContent = origBtnText || '✨ Fill Steps & Micros (AI)'; }
  }
}

async function swapAIMealWithAI(slotKey, idx, btn) {
  if(!aiPlan || !aiPlan.meals || !Array.isArray(aiPlan.meals[slotKey])) return null;
  const meal = aiPlan.meals[slotKey][idx];
  if(!meal || typeof meal !== 'object') return null;

  const opKey = `${slotKey}:${idx}`;
  if(_aiMealPendingOps.has(opKey)) return null;

  const statusEl = document.getElementById(`ai-meal-status-${slotKey}-${idx}`);
  const aiReady = typeof isNutritionAIReady === 'function' ? isNutritionAIReady() : _isAICoachReady();
  if(!aiReady) {
    const msg = 'AI meal swaps need an AI key. Offline swap hints & built-in high-volume recipes work without one — add a free AI key in Settings to generate a fresh swap.';
    if(!_renderAIMealMissingKey(statusEl, 'AI meal swap', msg)) alert(msg);
    return null;
  }
  if(typeof aiOfflineBlocked === 'function' && aiOfflineBlocked()) {
    const msg = 'You are offline. Connect to the internet to swap this meal with AI.';
    if(statusEl) {
      statusEl.textContent = msg;
      if(statusEl.style) statusEl.style.color = 'var(--orange)';
    } else {
      alert(msg);
    }
    return null;
  }

  const reqPlanRev = _aiPlanRevision;
  const reqSlotRev = _aiMealSlotRevisions.get(opKey) || 0;
  const planRef = aiPlan;
  const mealRef = meal;
  const isStale = () => (
    !aiPlan
    || aiPlan !== planRef
    || _aiPlanRevision !== reqPlanRev
    || (_aiMealSlotRevisions.get(opKey) || 0) !== reqSlotRev
    || !aiPlan.meals
    || !Array.isArray(aiPlan.meals[slotKey])
    || aiPlan.meals[slotKey][idx] !== mealRef
  );
  const origBtnText = btn ? btn.textContent : '';
  _aiMealPendingOps.add(opKey);
  if(btn) { btn.disabled = true; btn.textContent = '🔄 Swapping…'; }
  if(statusEl) {
    statusEl.textContent = '🔄 Finding a fresh high-satiety swap…';
    if(statusEl.style) statusEl.style.color = 'var(--muted)';
  }

  try {
    const enriched = enrichAIMealDetails(meal);
    const microKeys = (typeof NUTRITION_MICRO_KEYS !== 'undefined' && Array.isArray(NUTRITION_MICRO_KEYS))
      ? NUTRITION_MICRO_KEYS
      : _AI_NUTRITION_FALLBACK_MICRO_KEYS;
    const microSchema = microKeys.map(k => `"${k}": number`).join(', ');
    const shareHealth = (typeof aiConfig === 'object' && aiConfig) ? aiConfig.shareHealthData !== false : true;
    const goals = (typeof userGoals === 'object' && userGoals) ? userGoals : {};
    const goalHint = shareHealth
      ? `Goal: ${goals.goalType || 'recomp'}, daily calorie target: ${goals.calTarget || aiPlan.dailyCal || 2000} kcal, protein target: ${goals.proteinTarget || 'high'}g, cuisine preference: ${goals.cuisinePref || 'both'}.`
      : 'Optimize for high-volume satiety, lean protein, low oil, and practical everyday ingredients.';

    const systemPrompt = [
      'You are Reprix Coach, a registered dietitian specializing in high-volume, high-protein, low-oil satiety meals. Return ONLY one strict JSON object with no surrounding markdown or prose.',
      'Propose a DIFFERENT, fresh alternative meal for the requested meal slot with similar calories and equal or higher protein/satiety.',
      'All ingredients must be strictly Halal (no pork or alcohol).',
      `Required JSON schema: { "name": string, "emoji": string, "kcal": number, "protein": number, "carbs": number, "fat": number, "desc": string, "ingredients": [{ "name": string, "measure": string, "grams": number }], "steps": ["step 1", "step 2"], "volumeSwap": string, "swaps": [string], "micros": { ${microSchema} } }.`,
    ].join('\n');

    const userPrompt = [
      `Slot to replace: ${slotKey}`,
      `Current meal (replace with something different): "${String(meal.name || 'Meal').trim()}" (~${enriched.kcal != null ? enriched.kcal : 450} kcal${enriched.protein != null ? `, ${enriched.protein}g P` : ''})`,
      goalHint,
      'Return strict JSON only.',
    ].join('\n');

    const rawReply = await callAI([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ], { temperature: 0.4 });

    const parsed = parseAIFormGuideJSON(rawReply);
    if(!parsed || typeof parsed.name !== 'string' || !parsed.name.trim()) {
      throw new Error('AI response did not contain a valid replacement meal JSON object.');
    }

    // Ignore stale completion if plan was cleared/replaced or this meal slot changed mid-request
    if(isStale()) {
      return null;
    }

    const sanitizer = typeof sanitizeNutritionTotals === 'function' ? sanitizeNutritionTotals : _aiSanitizeNutritionFallback;
    const sanitized = sanitizer({
      ...parsed,
      kcal: parsed.kcal !== undefined ? parsed.kcal : parsed.calories,
    });
    const normIngredients = _normalizeMealIngredientsArray(parsed.ingredients);
    const normSteps = _normalizeMealStepsArray(parsed.steps ?? parsed.cookingSteps ?? parsed.instructions);
    const normSwaps = _normalizeMealSwaps(parsed);
    const normMicros = _normalizeMealMicros(sanitized.micros);

    const parsedKcal = _parseMealKcal(parsed.kcal ?? parsed.calories);
    const parsedProtein = _parseMealNum(parsed.protein, 1);
    const parsedCarbs = _parseMealNum(parsed.carbs, 1);
    const parsedFat = _parseMealNum(parsed.fat, 1);
    const pickNonNeg = (val, fallback) => (Number.isFinite(val) && val >= 0) ? val : fallback;
    const sanitizedKcal = (Number.isFinite(sanitized.kcal) && sanitized.kcal >= 0) ? Math.round(sanitized.kcal) : 0;
    const sanitizedProtein = (Number.isFinite(sanitized.protein) && sanitized.protein >= 0) ? Math.round(sanitized.protein * 10) / 10 : 0;
    const sanitizedCarbs = (Number.isFinite(sanitized.carbs) && sanitized.carbs >= 0) ? Math.round(sanitized.carbs * 10) / 10 : 0;
    const sanitizedFat = (Number.isFinite(sanitized.fat) && sanitized.fat >= 0) ? Math.round(sanitized.fat * 10) / 10 : 0;

    const swapped = {
      name: parsed.name.replace(/\s+/g, ' ').trim().slice(0, 140),
      emoji: (typeof parsed.emoji === 'string' && parsed.emoji.trim())
        ? parsed.emoji.trim()
        : (AI_MEAL_SLOT_EMOJIS[slotKey] || '🍽️'),
      desc: (typeof parsed.desc === 'string' && parsed.desc.trim()) ? parsed.desc.trim().slice(0, 200) : '',
      kcal: pickNonNeg(parsedKcal, sanitizedKcal),
      protein: pickNonNeg(parsedProtein, sanitizedProtein),
      carbs: pickNonNeg(parsedCarbs, sanitizedCarbs),
      fat: pickNonNeg(parsedFat, sanitizedFat),
    };
    if(normIngredients.length) swapped.ingredients = normIngredients;
    if(normSteps.length) swapped.steps = normSteps;
    if(normMicros) swapped.micros = normMicros;
    if(normSwaps.length) swapped.swaps = normSwaps;
    if(typeof parsed.volumeSwap === 'string' && parsed.volumeSwap.trim()) {
      swapped.volumeSwap = parsed.volumeSwap.trim().slice(0, 240);
    }

    aiPlan.meals[slotKey][idx] = swapped;
    aiPlan.dailyCal = _recalcAIPlanDailyCal(aiPlan);
    _aiMealSlotRevisions.set(opKey, reqSlotRev + 1);
    save('fitdash_ai_plan', aiPlan);
    renderAIPlan();
    _reopenAIMealCard(slotKey, idx);

    const liveStatus = document.getElementById(`ai-meal-status-${slotKey}-${idx}`);
    if(liveStatus) {
      liveStatus.textContent = `✓ Swapped to "${swapped.name}".`;
      if(liveStatus.style) liveStatus.style.color = 'var(--green)';
    }
    return swapped;
  } catch(err) {
    if(!isStale()) {
      const msg = typeof friendlyAIError === 'function'
        ? friendlyAIError(err)
        : (err && err.message ? String(err.message) : 'Failed to swap meal');
      const liveStatus = document.getElementById(`ai-meal-status-${slotKey}-${idx}`) || statusEl;
      if(liveStatus) {
        liveStatus.textContent = `Swap failed (${msg}).`;
        if(liveStatus.style) liveStatus.style.color = 'var(--red)';
      }
    }
    return null;
  } finally {
    _aiMealPendingOps.delete(opKey);
    if(btn) { btn.disabled = false; btn.textContent = origBtnText || '🔄 Swap Meal (AI)'; }
  }
}

function clearAIPlan() {
  if(!confirm('Clear your AI-generated meal plan?')) return;
  _aiPlanRevision++;
  _aiMealSlotRevisions.clear();
  aiPlan = null;
  save('fitdash_ai_plan', null);
  switchPlan('hv');
  renderAIPlan();
}

// ══ AI BODY RECOMPOSITION STRATEGIST ══════════════════════════
let _aiRecompBusy = false;

function _navigateToAISettings() {
  if(typeof openAISettings === 'function') {
    openAISettings();
    return;
  }
  if(typeof showSettingsTab === 'function') {
    showSettingsTab('ai');
    return;
  }
  if(typeof openSettingsTab === 'function') {
    openSettingsTab('integrations', { anchor: 's-ai' });
    return;
  }
  if(typeof showPage === 'function') showPage('settings');
  const aiSection = document.getElementById('s-ai') || document.getElementById('s-ai-provider');
  if(aiSection && typeof aiSection.scrollIntoView === 'function') {
    aiSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function _formatRecompGoalLabel(goalType) {
  const map = { cut: '🔥 Cut', recomp: '⚖️ Recomp', bulk: '💪 Bulk' };
  const key = String(goalType || '').trim().toLowerCase();
  return map[key] || '⚖️ Recomp';
}

function _collectAIRecompContext() {
  const todayStr = (typeof getLocalDateStr === 'function')
    ? getLocalDateStr()
    : (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })();

  const parseDate = s => {
    if(!s || typeof s !== 'string') return null;
    if(typeof parseLocalDate === 'function') {
      const d = parseLocalDate(s);
      return (d instanceof Date && !Number.isNaN(d.getTime())) ? d : null;
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if(!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const todayDate = parseDate(todayStr) || new Date();

  let signals = null;
  if(typeof _swarmCollectLiveSignals === 'function') {
    try { signals = _swarmCollectLiveSignals(); } catch(_) { signals = null; }
  }

  const profile = (signals && signals.profile)
    || ((typeof userProfile !== 'undefined' && userProfile && typeof userProfile === 'object') ? userProfile : {});
  const goals = (signals && signals.goals)
    || ((typeof userGoals !== 'undefined' && userGoals && typeof userGoals === 'object') ? userGoals : {});

  const rawWeights = (typeof weights !== 'undefined' && Array.isArray(weights))
    ? weights.filter(w => w && Number.isFinite(Number(w.val)) && Number(w.val) > 0)
    : [];
  const sortedWeights = [...rawWeights].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const latestWeightEntry = sortedWeights.length ? sortedWeights[sortedWeights.length - 1] : (signals && signals.latestWeight) || null;
  const latestWeightKg = latestWeightEntry
    ? Number(latestWeightEntry.val)
    : (Number.isFinite(Number(profile.weight)) && Number(profile.weight) > 0 ? Number(profile.weight) : null);

  const weights14d = sortedWeights.filter(w => {
    const d = parseDate(String(w.date || ''));
    if(!d) return false;
    const diffDays = Math.round((todayDate.getTime() - d.getTime()) / 86400000);
    return diffDays >= 0 && diffDays <= 14;
  });
  let weightDelta14d = null;
  if(weights14d.length >= 2) {
    weightDelta14d = Math.round((Number(weights14d[weights14d.length - 1].val) - Number(weights14d[0].val)) * 100) / 100;
  }

  const rawBC = (typeof bodyComp !== 'undefined' && Array.isArray(bodyComp))
    ? bodyComp.filter(b => b && b.bf != null && Number.isFinite(Number(b.bf)) && Number(b.bf) > 0)
    : [];
  const sortedBC = [...rawBC].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const latestBC = sortedBC.length ? sortedBC[sortedBC.length - 1] : (signals && signals.latestBC) || null;

  const sessionList = (typeof sessions !== 'undefined' && Array.isArray(sessions))
    ? sessions.filter(s => s && typeof s === 'object')
    : [];
  const sessionsLast7d = sessionList.filter(s => {
    const d = parseDate(String(s.date || ''));
    if(!d) return false;
    const diffDays = Math.round((todayDate.getTime() - d.getTime()) / 86400000);
    return diffDays >= 0 && diffDays < 7;
  }).length;

  let streak = (signals && Number.isFinite(signals.streak)) ? signals.streak : 0;
  if(!signals && typeof calcStreak === 'function') {
    try {
      const sVal = Number(calcStreak());
      if(Number.isFinite(sVal) && sVal >= 0) streak = sVal;
    } catch(_) {}
  }

  const todayWaterMl = (signals && Number.isFinite(signals.todayWaterMl))
    ? signals.todayWaterMl
    : ((typeof waterLog !== 'undefined' && waterLog && waterLog.date === todayStr) ? Math.max(0, Math.round(Number(waterLog.ml) || 0)) : 0);
  const waterTarget = (signals && Number.isFinite(signals.waterTarget))
    ? signals.waterTarget
    : (_parseAIGoalNumber(goals.waterTarget) || 3000);

  let avgSleepHours = (signals && signals.avgSleepHours != null) ? signals.avgSleepHours : null;
  if(avgSleepHours === null && typeof sleepHistory !== 'undefined' && Array.isArray(sleepHistory)) {
    const validSleep = sleepHistory
      .filter(s => s && Number.isFinite(Number(s.hours)) && Number(s.hours) > 0)
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
      .slice(-3);
    if(validSleep.length) {
      avgSleepHours = Math.round((validSleep.reduce((sum, s) => sum + Number(s.hours), 0) / validSleep.length) * 10) / 10;
    }
  }

  let plannedTrainingDays = null;
  const planSource = (typeof weekPlan !== 'undefined' && Array.isArray(weekPlan) && weekPlan.length)
    ? weekPlan
    : (typeof safeLoad === 'function' ? safeLoad('fitdash_week_plan', null) : null);
  if(Array.isArray(planSource) && planSource.length) {
    let validEntries = 0;
    let trainingCount = 0;
    for(let day = 0; day < 7; day++) {
      const entry = planSource[day];
      if(typeof entry === 'string') {
        validEntries++;
        if(entry.trim().toLowerCase() !== 'rest') trainingCount++;
      } else if(entry && typeof entry === 'object' && typeof entry.routine === 'string') {
        validEntries++;
        if(entry.routine.trim().toLowerCase() !== 'rest') trainingCount++;
      }
    }
    if(validEntries > 0) plannedTrainingDays = trainingCount;
  }
  if(plannedTrainingDays === null && Array.isArray(profile.schedule)) {
    plannedTrainingDays = profile.schedule.length;
  }

  return {
    todayStr,
    profile,
    goals,
    latestWeightKg,
    latestWeightDate: latestWeightEntry ? String(latestWeightEntry.date || '') : '',
    weights14d,
    weightDelta14d,
    latestBC,
    sessionsLast7d,
    totalSessions: sessionList.length,
    streak,
    todayWaterMl,
    waterTarget,
    avgSleepHours,
    plannedTrainingDays,
  };
}

async function generateAIRecompStrategy(opts = {}) {
  const safeOpts = (opts && typeof opts === 'object') ? opts : {};
  const { callAIImpl, config, apiKey } = safeOpts;
  const usingCustomCall = typeof callAIImpl === 'function';
  const effectiveConfig = (config && typeof config === 'object')
    ? config
    : ((typeof aiConfig === 'object' && aiConfig) ? aiConfig : { provider: 'groq', apiKeys: {} });

  // Respect Privacy Mode before touching or transmitting any personal metrics
  if(effectiveConfig.shareHealthData === false) {
    return {
      ok: false,
      privacyBlocked: true,
      error: 'Privacy Mode is enabled. Turn off Privacy Mode in AI Settings to let AI analyze your personal metrics.',
    };
  }

  let baseline = null;
  if(typeof calculateAutoRecompTargets === 'function') {
    try {
      const calc = calculateAutoRecompTargets(safeOpts);
      if(calc && typeof calc === 'object') baseline = calc;
    } catch(_) { baseline = null; }
  }
  const validBaseline = (baseline && baseline.ok) ? baseline : null;

  if(!usingCustomCall) {
    const provider = effectiveConfig.provider || 'groq';
    const requiresKey = provider !== 'ollama'
      && (typeof providerRequiresApiKey !== 'function' || providerRequiresApiKey(provider));
    const resolvedKey = apiKey !== undefined
      ? String(apiKey || '').trim()
      : (typeof getProviderApiKey === 'function' && !config
          ? String(getProviderApiKey(provider) || '').trim()
          : String((effectiveConfig.apiKeys && effectiveConfig.apiKeys[provider]) || effectiveConfig.apiKey || '').trim());
    const hasKey = !requiresKey || Boolean(resolvedKey);
    const isOffline = (typeof aiOfflineBlocked === 'function')
      ? aiOfflineBlocked(effectiveConfig)
      : (typeof navigator !== 'undefined' && navigator.onLine === false && provider !== 'ollama');

    if(!hasKey) {
      return {
        ok: false,
        needsSetup: true,
        offline: isOffline,
        baseline,
        error: 'AI Coach needs an API key to generate an AI recomp strategy. Add a free key in AI Settings or use Offline Auto-Calculate.',
      };
    }
    if(isOffline) {
      return {
        ok: false,
        needsSetup: false,
        offline: true,
        baseline,
        error: 'You are offline. Reconnect to run the AI Recomp Strategist, or use Offline Auto-Calculate.',
      };
    }
    if(typeof callAI !== 'function') {
      return {
        ok: false,
        needsSetup: false,
        offline: false,
        baseline,
        error: 'AI service is unavailable.',
      };
    }
  }

  const ctx = _collectAIRecompContext();
  const p = ctx.profile;
  const g = ctx.goals;
  const requestedGoal = typeof safeOpts.goalType === 'string' && ['cut', 'recomp', 'bulk'].includes(safeOpts.goalType.trim().toLowerCase())
    ? safeOpts.goalType.trim().toLowerCase()
    : '';

  const weightTrendText = ctx.weights14d.length >= 2
    ? `${ctx.weightDelta14d > 0 ? '+' : ''}${ctx.weightDelta14d}kg over ${ctx.weights14d.length} weigh-ins (${ctx.weights14d.slice(-5).map(w => `${w.date}:${w.val}kg`).join(', ')})`
    : (ctx.latestWeightKg ? `Single weight ${ctx.latestWeightKg}kg (no 14-day trend yet)` : 'No weight entries yet');

  const bodyCompText = ctx.latestBC
    ? `BF ${ctx.latestBC.bf}%${ctx.latestBC.leanMass ? `, lean mass ${ctx.latestBC.leanMass}kg` : ''}${ctx.latestBC.fatMass ? `, fat mass ${ctx.latestBC.fatMass}kg` : ''}${ctx.latestBC.date ? ` (${ctx.latestBC.date})` : ''}`
    : 'Not logged';

  const baselineText = validBaseline
    ? `Method: ${validBaseline.method || 'formula'}, BMR: ${validBaseline.bmr || '?'}, TDEE: ${validBaseline.tdee || '?'}, calTarget: ${validBaseline.calTarget}, proteinTarget: ${validBaseline.proteinTarget}g, carbTarget: ${validBaseline.carbTarget}g, fatTarget: ${validBaseline.fatTarget}g, waterTarget: ${validBaseline.waterTarget}ml, trainingCalTarget: ${validBaseline.trainingCalTarget || '?'}, restCalTarget: ${validBaseline.restCalTarget || '?'}`
    : 'Unavailable (profile metrics incomplete)';

  const systemPrompt = [
    'You are Reprix Sports Nutrition & Body Recomposition Strategist. Return ONLY one strict valid JSON object with no markdown fences and no surrounding prose.',
    'Required JSON schema: { "goalType": "cut"|"recomp"|"bulk", "calTarget": number, "proteinTarget": number, "carbTarget": number, "fatTarget": number, "waterTarget": number, "trainingCalTarget": number, "restCalTarget": number, "summary": "concise 1-2 sentence strategy rationale", "timelineWeeks": number|null, "adjustments": ["short actionable bullet 1", "short actionable bullet 2"] }.',
    'All numeric targets must be plain positive integers without units or commas.',
    'Safe physiological bounds: calTarget 1000-5500 kcal, proteinTarget 40-350g, carbTarget 30-800g, fatTarget 25-250g, waterTarget 1500-6000 ml, trainingCalTarget 1000-5500 kcal, restCalTarget 1000-5500 kcal, timelineWeeks 1-104 or null.',
    'Set trainingCalTarget slightly above calTarget (+5-10%) and restCalTarget slightly below (-5-10%) for nutrient partitioning.',
    'Base adjustments on the actual weight trend, body fat %, training frequency, sleep, and hydration signals. Provide 2-5 concise adjustment bullets. No medical claims.',
  ].join('\n');

  const userLines = [
    `Profile: height ${p.height || '?'}cm, current weight ${ctx.latestWeightKg ?? '?'}kg, age ${p.age || '?'}, gender ${p.gender || '?'}, activity ${p.activity || 'moderate'}${ctx.plannedTrainingDays ? `, planned training ${ctx.plannedTrainingDays}d/wk` : ''}.`,
    `14-day weight trend: ${weightTrendText}.`,
    `Body composition: ${bodyCompText}.`,
    `Current goals: goalType=${requestedGoal || g.goalType || 'recomp'}, targetWeight=${g.targetWeight || 'unset'}kg, targetBF=${g.targetBF || 'unset'}%, cuisine=${g.cuisinePref || 'both'}, calTarget=${g.calTarget || 'auto'}, P=${g.proteinTarget || 'auto'}g, C=${g.carbTarget || 'auto'}g, F=${g.fatTarget || 'auto'}g, water=${g.waterTarget || 3000}ml.`,
    `Training & recovery: ${ctx.sessionsLast7d} workout(s) in last 7 days (${ctx.totalSessions} total, ${ctx.streak}-day streak), avg recent sleep=${ctx.avgSleepHours != null ? ctx.avgSleepHours + 'h' : 'unknown'}, hydration today=${ctx.todayWaterMl}/${ctx.waterTarget}ml.`,
    `Offline baseline reference: ${baselineText}.`,
    'Return strict JSON only.',
  ];

  const callOpts = { temperature: 0.25 };
  if(config) callOpts.config = config;
  if(apiKey !== undefined) callOpts.apiKey = apiKey;

  const aiFn = usingCustomCall ? callAIImpl : callAI;
  let rawReply;
  try {
    rawReply = await aiFn([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userLines.join('\n') },
    ], callOpts);
  } catch(err) {
    const isOff = Boolean((err && err.name === 'OfflineError') || (!usingCustomCall && typeof aiOfflineBlocked === 'function' && aiOfflineBlocked(effectiveConfig)));
    const friendly = typeof friendlyAIError === 'function'
      ? friendlyAIError(err, effectiveConfig)
      : (err && err.message ? String(err.message) : 'AI strategy request failed.');
    return {
      ok: false,
      offline: isOff,
      needsSetup: false,
      baseline,
      error: friendly,
    };
  }

  const parsed = (typeof rawReply === 'string' && rawReply.trim()) ? parseAIFormGuideJSON(rawReply) : null;
  if(!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      baseline,
      error: 'AI response did not contain a valid JSON strategy. Try again or use Offline Auto-Calculate.',
    };
  }

  const clampInt = (val, min, max) => Math.round(Math.min(max, Math.max(min, val)));

  const calParsed = _parseAIGoalNumber(parsed.calTarget ?? parsed.calories ?? parsed.kcal ?? parsed.dailyCalories ?? parsed.dailyCal);
  const proteinParsed = _parseAIGoalNumber(parsed.proteinTarget ?? parsed.protein ?? parsed.proteinG);
  const carbParsed = _parseAIGoalNumber(parsed.carbTarget ?? parsed.carbs ?? parsed.carbohydrates ?? parsed.carbsG);
  const fatParsed = _parseAIGoalNumber(parsed.fatTarget ?? parsed.fat ?? parsed.fats ?? parsed.fatG);
  const waterParsed = _parseAIWaterNumber(parsed.waterTarget ?? parsed.water ?? parsed.waterMl ?? parsed.water_ml);
  const trainCalParsed = _parseAIGoalNumber(parsed.trainingCalTarget ?? parsed.trainingCalories ?? parsed.trainingDayCalories);
  const restCalParsed = _parseAIGoalNumber(parsed.restCalTarget ?? parsed.restCalories ?? parsed.restDayCalories);

  if(calParsed === null || proteinParsed === null) {
    return {
      ok: false,
      baseline,
      error: 'AI strategy response was missing valid calorie or protein targets.',
    };
  }

  const resolvedCarb = carbParsed !== null
    ? carbParsed
    : (validBaseline ? _parseAIGoalNumber(validBaseline.carbTarget) : null);
  const resolvedFat = fatParsed !== null
    ? fatParsed
    : (validBaseline ? _parseAIGoalNumber(validBaseline.fatTarget) : null);

  if(resolvedCarb === null || resolvedFat === null) {
    return {
      ok: false,
      baseline,
      error: 'AI strategy response was missing valid carbohydrate or fat targets.',
    };
  }

  const calTarget = clampInt(calParsed, 1000, 5500);
  const proteinTarget = clampInt(proteinParsed, 40, 350);
  const carbTarget = clampInt(resolvedCarb, 30, 800);
  const fatTarget = clampInt(resolvedFat, 25, 250);

  const resolvedWater = waterParsed !== null
    ? waterParsed
    : ((validBaseline ? _parseAIGoalNumber(validBaseline.waterTarget) : null) ?? _parseAIGoalNumber(g.waterTarget) ?? 3000);
  const waterTarget = clampInt(resolvedWater, 1500, 6000);

  const trainingCalTarget = trainCalParsed !== null
    ? clampInt(trainCalParsed, 1000, 5500)
    : clampInt(Math.round((calTarget * 1.08) / 10) * 10, 1000, 5500);
  const restCalTarget = restCalParsed !== null
    ? clampInt(restCalParsed, 1000, 5500)
    : clampInt(Math.round((calTarget * 0.92) / 10) * 10, 1000, 5500);

  const rawGoal = typeof (parsed.goalType ?? parsed.goal) === 'string'
    ? String(parsed.goalType ?? parsed.goal).trim().toLowerCase()
    : '';
  const fallbackGoal = (validBaseline && ['cut', 'recomp', 'bulk'].includes(validBaseline.goalType))
    ? validBaseline.goalType
    : (['cut', 'recomp', 'bulk'].includes(String(requestedGoal || g.goalType || '').toLowerCase())
        ? String(requestedGoal || g.goalType).toLowerCase()
        : 'recomp');
  const goalType = ['cut', 'recomp', 'bulk'].includes(rawGoal) ? rawGoal : fallbackGoal;

  const rawSummary = typeof parsed.summary === 'string'
    ? parsed.summary
    : (typeof parsed.rationale === 'string' ? parsed.rationale : (typeof parsed.note === 'string' ? parsed.note : ''));
  const summary = rawSummary.replace(/\s+/g, ' ').trim().slice(0, 400);

  let timelineWeeks = null;
  const rawTimeline = parsed.timelineWeeks ?? parsed.timeline_weeks;
  if(rawTimeline !== null && rawTimeline !== undefined && rawTimeline !== '' && typeof rawTimeline !== 'boolean') {
    let tw = _parseAIGoalNumber(rawTimeline);
    if(tw === null && typeof rawTimeline === 'string') {
      const wm = rawTimeline.trim().replace(/,/g, '').match(/^(?:[~≈]\s*)?(\d+(?:\.\d+)?)\s*(?:weeks?|wks?)\.?$/i);
      if(wm) {
        const parsedW = Number(wm[1]);
        if(Number.isFinite(parsedW) && parsedW > 0) tw = parsedW;
      }
    }
    if(tw !== null) {
      timelineWeeks = Math.round(Math.min(104, Math.max(1, tw)));
    }
  }

  const rawAdjustments = Array.isArray(parsed.adjustments)
    ? parsed.adjustments
    : (Array.isArray(parsed.recommendations) ? parsed.recommendations : []);
  const adjustments = rawAdjustments
    .map(item => (typeof item === 'string' ? item : (item && typeof item === 'object' && typeof item.text === 'string' ? item.text : '')))
    .map(s => s.replace(/\s+/g, ' ').trim().slice(0, 220))
    .filter(Boolean)
    .slice(0, 6);

  return {
    ok: true,
    source: 'ai',
    baseline,
    strategy: {
      goalType,
      calTarget,
      proteinTarget,
      carbTarget,
      fatTarget,
      waterTarget,
      trainingCalTarget,
      restCalTarget,
      summary,
      timelineWeeks,
      adjustments,
    },
  };
}

function _renderAIRecompFallbackNotice(previewEl, statusEl, res) {
  if(!previewEl) return;
  const errMsg = (res && res.error) ? String(res.error) : 'AI Recomp Strategist is unavailable right now.';
  const showSetup = Boolean(res && (res.needsSetup || res.privacyBlocked));
  const setupLabel = (res && res.privacyBlocked) ? 'AI Settings →' : 'Set up AI →';

  previewEl.hidden = false;
  previewEl.innerHTML = `<div style="font-size:12px;color:var(--text);line-height:1.5;margin-bottom:10px">${escapeHtml(errMsg)}</div>`
    + `<div class="recomp-ai-actions">`
    + (showSetup ? `<button type="button" id="btn-ai-recomp-setup" class="btn-ghost" data-recomp-action="setup-ai">${escapeHtml(setupLabel)}</button>` : '')
    + `<button type="button" id="btn-ai-recomp-offline" class="btn-red" data-recomp-action="offline-calc">⚡ Use Offline Auto-Calculate</button>`
    + `<button type="button" id="btn-ai-recomp-dismiss" class="btn-ghost" data-recomp-action="dismiss">Dismiss</button>`
    + `</div>`;

  const findBtn = (action, id) => (typeof previewEl.querySelector === 'function' && previewEl.querySelector(`[data-recomp-action="${action}"]`))
    || document.getElementById(id);

  if(showSetup) {
    const setupBtn = findBtn('setup-ai', 'btn-ai-recomp-setup');
    if(setupBtn && typeof setupBtn.addEventListener === 'function') {
      setupBtn.addEventListener('click', () => _navigateToAISettings());
    }
  }

  const offlineBtn = findBtn('offline-calc', 'btn-ai-recomp-offline');
  if(offlineBtn && typeof offlineBtn.addEventListener === 'function') {
    offlineBtn.addEventListener('click', () => {
      if(typeof runAutoRecompCalculation === 'function') {
        const calcRes = runAutoRecompCalculation({ apply: true });
        if(calcRes && calcRes.ok === false) {
          if(statusEl) {
            statusEl.textContent = calcRes.error || 'Fill in Height, Weight, and Age in Profile first to auto-calculate.';
            if(statusEl.style) statusEl.style.color = 'var(--orange)';
          }
          return;
        }
      } else if(res && res.baseline && res.baseline.ok) {
        _applyAIGoalPatch(res.baseline, { source: 'auto-recomp' });
      }
      previewEl.hidden = true;
      previewEl.innerHTML = '';
      if(statusEl) {
        statusEl.textContent = '⚡ Calculated offline recomp targets.';
        if(statusEl.style) statusEl.style.color = 'var(--green)';
      }
    });
  }

  const dismissBtn = findBtn('dismiss', 'btn-ai-recomp-dismiss');
  if(dismissBtn && typeof dismissBtn.addEventListener === 'function') {
    dismissBtn.addEventListener('click', () => {
      previewEl.hidden = true;
      previewEl.innerHTML = '';
      if(statusEl) {
        statusEl.textContent = '';
        if(statusEl.style) statusEl.style.color = '';
      }
    });
  }
}

function _renderAIRecompPreview(previewEl, statusEl, strategy) {
  if(!previewEl || !strategy) return;
  const cur = (typeof userGoals === 'object' && userGoals) ? userGoals : {};
  const fmtCur = (val, unit, fallback = 'Auto') => {
    const n = _parseAIGoalNumber(val);
    return n !== null ? `${Math.round(n)}${unit}` : fallback;
  };

  const rows = [
    { label: 'Goal Type',      from: _formatRecompGoalLabel(cur.goalType),              to: _formatRecompGoalLabel(strategy.goalType) },
    { label: 'Daily Calories', from: fmtCur(cur.calTarget, ' kcal'),                    to: `${strategy.calTarget} kcal` },
    { label: 'Protein',        from: fmtCur(cur.proteinTarget, 'g'),                    to: `${strategy.proteinTarget}g` },
    { label: 'Carbs',          from: fmtCur(cur.carbTarget, 'g'),                       to: `${strategy.carbTarget}g` },
    { label: 'Fat',            from: fmtCur(cur.fatTarget, 'g'),                        to: `${strategy.fatTarget}g` },
    { label: 'Water',          from: fmtCur(cur.waterTarget, ' ml', '3000 ml'),         to: `${strategy.waterTarget} ml` },
    { label: 'Training Day',   from: fmtCur(cur.trainingCalTarget, ' kcal', '—'),       to: `${strategy.trainingCalTarget} kcal` },
    { label: 'Rest Day',       from: fmtCur(cur.restCalTarget, ' kcal', '—'),           to: `${strategy.restCalTarget} kcal` },
  ];

  const timelineHtml = strategy.timelineWeeks != null
    ? `<span style="font-size:11px;color:var(--muted);margin-left:8px">Est. ${escapeHtml(String(strategy.timelineWeeks))} wk timeline</span>`
    : '';
  const summaryHtml = strategy.summary
    ? `<div style="font-size:12px;color:var(--text);line-height:1.5;margin:6px 0 10px">${escapeHtml(strategy.summary)}</div>`
    : '';
  const diffHtml = `<div class="recomp-diff-grid">${rows.map(r => `<div class="recomp-diff-item">`
    + `<div style="font-size:11px;color:var(--muted)">${escapeHtml(r.label)}</div>`
    + `<div style="font-size:12px;margin-top:2px"><span style="color:var(--muted)">${escapeHtml(String(r.from))}</span> → <strong>${escapeHtml(String(r.to))}</strong></div>`
    + `</div>`).join('')}</div>`;
  const adjHtml = Array.isArray(strategy.adjustments) && strategy.adjustments.length
    ? `<ul class="recomp-adjustments">${strategy.adjustments.map(item => `<li>${escapeHtml(String(item))}</li>`).join('')}</ul>`
    : '';

  previewEl.hidden = false;
  previewEl.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">`
    + `<strong style="font-size:13px">✨ AI Recomp Strategy</strong>${timelineHtml}`
    + `</div>`
    + summaryHtml
    + diffHtml
    + adjHtml
    + `<div class="recomp-ai-actions">`
    + `<button type="button" id="btn-ai-recomp-apply" class="btn-red" data-recomp-action="apply">✅ Apply AI Targets</button>`
    + `<button type="button" id="btn-ai-recomp-dismiss" class="btn-ghost" data-recomp-action="dismiss">Dismiss</button>`
    + `</div>`;

  const applyBtn = (typeof previewEl.querySelector === 'function' && previewEl.querySelector('[data-recomp-action="apply"]'))
    || document.getElementById('btn-ai-recomp-apply');
  if(applyBtn && typeof applyBtn.addEventListener === 'function') {
    applyBtn.addEventListener('click', () => {
      const patch = {
        goalType: strategy.goalType,
        calTarget: strategy.calTarget,
        proteinTarget: strategy.proteinTarget,
        carbTarget: strategy.carbTarget,
        fatTarget: strategy.fatTarget,
        waterTarget: strategy.waterTarget,
        trainingCalTarget: strategy.trainingCalTarget,
        restCalTarget: strategy.restCalTarget,
      };
      const applyRes = _applyAIGoalPatch(patch, { source: 'ai-recomp' });
      if(applyRes && Array.isArray(applyRes.updatedFields) && applyRes.updatedFields.length > 0) {
        applyBtn.textContent = '✓ Applied';
        applyBtn.disabled = true;
        const goalsStatus = document.getElementById('goals-status');
        if(goalsStatus) {
          goalsStatus.textContent = `✓ Applied AI targets (${strategy.calTarget} kcal · P ${strategy.proteinTarget}g / C ${strategy.carbTarget}g / F ${strategy.fatTarget}g).`;
          if(goalsStatus.style) goalsStatus.style.color = 'var(--green)';
        }
        if(statusEl) {
          statusEl.textContent = '✓ AI Recomp targets applied across Settings, Nutrition, and Dashboard.';
          if(statusEl.style) statusEl.style.color = 'var(--green)';
        }
      } else {
        applyBtn.textContent = '⚠ Could not apply';
        if(statusEl) {
          statusEl.textContent = 'Could not apply AI targets — please try again.';
          if(statusEl.style) statusEl.style.color = 'var(--red)';
        }
      }
    });
  }

  const dismissBtn = (typeof previewEl.querySelector === 'function' && previewEl.querySelector('[data-recomp-action="dismiss"]'))
    || document.getElementById('btn-ai-recomp-dismiss');
  if(dismissBtn && typeof dismissBtn.addEventListener === 'function') {
    dismissBtn.addEventListener('click', () => {
      previewEl.hidden = true;
      previewEl.innerHTML = '';
      if(statusEl) {
        statusEl.textContent = '';
        if(statusEl.style) statusEl.style.color = '';
      }
    });
  }
}

async function runAIRecompOptimizer(opts = {}) {
  if(_aiRecompBusy) {
    return { ok: false, busy: true, error: 'AI Recomp analysis is already running.' };
  }
  const btn = document.getElementById('btn-ai-recomp');
  const statusEl = document.getElementById('recomp-ai-status');
  const previewEl = document.getElementById('ai-recomp-preview');
  const origBtnText = btn ? btn.textContent : '';

  _aiRecompBusy = true;
  if(btn) {
    btn.disabled = true;
    btn.textContent = '✨ Analyzing metrics…';
  }
  if(statusEl) {
    statusEl.textContent = '✨ Analyzing your weight trend, body composition, and training signals…';
    if(statusEl.style) statusEl.style.color = 'var(--muted)';
  }

  try {
    const res = await generateAIRecompStrategy(opts);
    if(!res || !res.ok || !res.strategy) {
      const errMsg = (res && res.error) ? String(res.error) : 'Could not generate AI recomposition strategy.';
      if(statusEl) {
        statusEl.textContent = errMsg;
        if(statusEl.style) {
          statusEl.style.color = (res && (res.needsSetup || res.offline || res.privacyBlocked)) ? 'var(--orange)' : 'var(--red)';
        }
      }
      if(res && (res.needsSetup || res.offline || res.privacyBlocked)) {
        _renderAIRecompFallbackNotice(previewEl, statusEl, res);
      } else if(previewEl) {
        previewEl.hidden = true;
        previewEl.innerHTML = '';
      }
      return res || { ok: false, error: errMsg };
    }

    _renderAIRecompPreview(previewEl, statusEl, res.strategy);
    if(statusEl) {
      statusEl.textContent = '✨ Strategy ready — review Current → Proposed targets below before applying.';
      if(statusEl.style) statusEl.style.color = 'var(--green)';
    }
    return res;
  } catch(err) {
    const msg = (err && err.message) ? String(err.message) : 'Unexpected error generating AI recomp strategy.';
    if(statusEl) {
      statusEl.textContent = msg;
      if(statusEl.style) statusEl.style.color = 'var(--red)';
    }
    if(previewEl) {
      previewEl.hidden = true;
      previewEl.innerHTML = '';
    }
    return { ok: false, error: msg };
  } finally {
    _aiRecompBusy = false;
    if(btn) {
      btn.disabled = false;
      btn.textContent = origBtnText || '✨ AI Recomp Strategist';
    }
  }
}

// ══ SAVED AI PLANS LIBRARY ════════════════════════════════════
// fitdash_saved_ai_plans: [{ id, type:'meal'|'workout', name, data, favorite, savedAt }]
let savedAIPlans = safeLoad('fitdash_saved_ai_plans', []);
if(!Array.isArray(savedAIPlans)) savedAIPlans = [];
const SAVED_AI_PLANS_LIMIT = 50;

function aiPlanDefaultName(type, data) {
  if(data && typeof data.name === 'string' && data.name.trim()) return data.name.trim().slice(0, 80);
  if(type === 'meal') return `${data && data.dailyCal ? data.dailyCal + ' cal ' : ''}meal plan`;
  return 'AI workout plan';
}

function createSavePlanButton(type, data) {
  const btn = document.createElement('button');
  btn.className = 'apply-btn apply-btn-secondary';
  btn.dataset.aiAction = type + '-library';
  btn.textContent = '💾 Save to AI Plans library';
  btn.onclick = () => saveAIPlanToLibrary(type, data, btn);
  return btn;
}

function _savedPlanSignature(type, data) {
  if(type === 'meal' && data && typeof data === 'object') {
    const norm = normalizeAIMealPlan(data);
    if(norm) return JSON.stringify(norm);
  }
  return JSON.stringify(data);
}

function saveAIPlanToLibrary(type, data, btn) {
  const cleanData = (type === 'meal') ? (normalizeAIMealPlan(data) || data) : data;
  const sig = _savedPlanSignature(type, cleanData);
  if(savedAIPlans.some(p => p.type === type && _savedPlanSignature(type, p.data) === sig)) {
    if(btn) { btn.textContent = '✓ Already in your library'; btn.disabled = true; }
    return null;
  }
  let newId = Date.now();
  if(savedAIPlans.some(p => p.id === newId)) {
    newId = Math.max(...savedAIPlans.map(p => Number(p.id) || 0), newId) + 1;
  }
  const entry = { id: newId, type, name: aiPlanDefaultName(type, cleanData), data: cleanData, favorite: false, savedAt: getLocalDateStr() };
  // Favorites are never evicted by the size cap.
  const favs = savedAIPlans.filter(p => p.favorite);
  const rest = [entry, ...savedAIPlans.filter(p => !p.favorite)].slice(0, Math.max(0, SAVED_AI_PLANS_LIMIT - favs.length));
  savedAIPlans = [...favs, ...rest];
  save('fitdash_saved_ai_plans', savedAIPlans);
  renderSavedAIPlans();
  if(btn) { btn.textContent = `✓ Saved — find it in ${type === 'meal' ? 'Nutrition' : 'Training'} → Saved AI Plans`; btn.disabled = true; }
  return entry;
}

function loadSavedAIPlan(id) {
  const p = savedAIPlans.find(x => x.id === id);
  if(!p) return;
  if(p.type === 'meal') {
    applyAIPlan(p.data);
    if(typeof openNutritionTab === 'function') openNutritionTab('recipes');
    else if(typeof showPage === 'function') showPage('nutrition');
    if(typeof switchPlan === 'function') switchPlan('ai');
    const el = document.getElementById('plan-ai');
    if(el && typeof el.scrollIntoView === 'function') setTimeout(() => el.scrollIntoView({ block:'start', behavior:'smooth' }), 60);
    return;
  }
  const r = saveTemplateAsRoutine(p.data);
  if(r) showUndoToast(`✓ Added routine "${r.name}" — pick it below`, () => {
    if(typeof routines !== 'undefined') { routines = routines.filter(x => x !== r); saveRoutines(); renderRoutinePickers(); }
  });
  else alert('This saved plan could not be turned into a routine.');
}

function toggleFavoriteAIPlan(id) {
  const p = savedAIPlans.find(x => x.id === id);
  if(!p) return;
  p.favorite = !p.favorite;
  save('fitdash_saved_ai_plans', savedAIPlans);
  renderSavedAIPlans();
}

function renameSavedAIPlan(id) {
  const p = savedAIPlans.find(x => x.id === id);
  if(!p) return;
  const name = prompt('Rename plan', p.name);
  if(name === null || !name.trim()) return;
  p.name = name.trim().slice(0, 80);
  save('fitdash_saved_ai_plans', savedAIPlans);
  renderSavedAIPlans();
}

function deleteSavedAIPlan(id) {
  const p = savedAIPlans.find(x => x.id === id);
  if(!p || !confirm(`Delete saved plan "${p.name}"?`)) return;
  savedAIPlans = savedAIPlans.filter(x => x.id !== id);
  save('fitdash_saved_ai_plans', savedAIPlans);
  renderSavedAIPlans();
}

function savedAIPlanDetail(p) {
  const d = p.data || {};
  if(p.type === 'meal') {
    const meals = d.meals ? Object.values(d.meals).reduce((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0) : 0;
    return [d.dailyCal ? `${d.dailyCal} cal/day` : '', meals ? `${meals} meals` : ''].filter(Boolean).join(' · ');
  }
  const exCount = Array.isArray(d.plan) ? d.plan.reduce((n, b) => n + (Array.isArray(b.exercises) ? b.exercises.length : 1), 0) : 0;
  return [d.category ? (d.category === 'gym' ? 'Gym' : 'Home') : '', exCount ? `${exCount} exercises` : ''].filter(Boolean).join(' · ');
}

function renderSavedAIPlans() {
  document.querySelectorAll('.saved-ai-plans').forEach(el => {
    const type = el.dataset.planType;
    const list = savedAIPlans.filter(p => p.type === type)
      .sort((a, b) => (b.favorite - a.favorite) || (b.id - a.id));
    if(!list.length) {
      el.innerHTML = `<div class="saved-plans-empty">No saved ${type === 'meal' ? 'meal' : 'workout'} plans yet. Ask the AI Coach for one, then tap <strong>💾 Save to AI Plans library</strong>.</div>`;
      return;
    }
    el.innerHTML = list.map(p => {
      const detail = savedAIPlanDetail(p);
      const safeId = Number(p.id);
      return `<div class="saved-plan-row${p.favorite ? ' is-fav' : ''}">
        <button class="saved-plan-fav" onclick="toggleFavoriteAIPlan(${safeId})" title="${p.favorite ? 'Unfavorite' : 'Favorite'}" aria-label="${p.favorite ? 'Unfavorite' : 'Favorite'} plan" aria-pressed="${p.favorite}">${p.favorite ? '★' : '☆'}</button>
        <div class="saved-plan-main">
          <div class="saved-plan-name" ondblclick="renameSavedAIPlan(${safeId})">${escapeHtml(p.name)}</div>
          <div class="saved-plan-meta">${escapeHtml([detail, 'saved ' + (p.savedAt || '')].filter(Boolean).join(' · '))}</div>
        </div>
        <div class="saved-plan-actions">
          <button class="btn-ghost" onclick="loadSavedAIPlan(${safeId})">${p.type === 'meal' ? 'Apply' : 'Load'}</button>
          <button class="btn-ghost" onclick="renameSavedAIPlan(${safeId})" title="Rename" aria-label="Rename plan">✎</button>
          <button class="del-btn del-btn-md" onclick="deleteSavedAIPlan(${safeId})" title="Delete" aria-label="Delete plan">×</button>
        </div>
      </div>`;
    }).join('');
  });
}

renderSavedAIPlans();
initAIChatHistory();
