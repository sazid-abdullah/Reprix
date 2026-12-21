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

function formatAIResponse(text) {
  // Convert markdown-style formatting to HTML
  let html = escapeHtml(text);
  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // Links (http/https only)
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">$1</a>');
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code style="background:var(--card2);padding:1px 5px;border-radius:3px;font-size:12px">$1</code>');
  // Tables: detect lines with | separators
  const lines = html.split('\n');
  let inTable = false;
  let tableHtml = '';
  const processed = [];
  for(let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if(line.startsWith('|') && line.endsWith('|')) {
      if(!inTable) { inTable = true; tableHtml = '<table>'; }
      const isSep = /^\|[\s\-:|]+\|$/.test(line);
      if(isSep) continue;
      const cells = line.split('|').filter(c => c.trim() !== '');
      const tag = !tableHtml.includes('<tr>') ? 'th' : 'td';
      tableHtml += '<tr>' + cells.map(c => `<${tag}>${c.trim()}</${tag}>`).join('') + '</tr>';
    } else {
      if(inTable) { tableHtml += '</table>'; processed.push(tableHtml); tableHtml = ''; inTable = false; }
      processed.push(line);
    }
  }
  if(inTable) { tableHtml += '</table>'; processed.push(tableHtml); }
  html = processed.join('<br>');
  // Bullet points
  html = html.replace(/^- (.*)/gm, '• $1');
  return html;
}

function buildSystemPrompt() {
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

  let screenContextBlock = '';
  if(aiContextEnabled && typeof getActiveAppContext === 'function') {
    try {
      const activeCtx = getActiveAppContext();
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

  return `You are Reprix Coach, a concise fitness and nutrition advisor embedded in a tracking app.

SELECTED TRAINING CATEGORY:
- ${trainingCategory === 'gym' ? 'Gym: use the supplied full-body gym plan. Prefer machines, use the Legs & Calves superset, Back-Chest-Back giant set, and Finishing Circuit. Beginners should start with 2 sessions weekly; experienced users can use 2–3 sessions with at least one rest day between sessions. Aim for 150–300 weekly minutes of moderate steady-state cardio, and progress by training harder than last time without treating example weights as prescriptions.' : 'Home: use the existing Reprix home workout plan and its available-equipment exercise substitutions.'}
- Equipment available: ${(p.equipment || []).join(', ') || 'not specified'}
- Movement limitations: ${p.limitations || 'none specified'}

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
    const sysPrompt = buildSystemPrompt();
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

// Pulls the JSON payload out of an AI reply: FITDASH_PLAN markers first, then a ```json fence, then the first {...}.
function extractFitdashPlanJSON(text) {
  const str = String(text || '');
  const candidates = [];
  const marker = str.match(/\|\|\|FITDASH_PLAN\|\|\|([\s\S]*?)(?:\|\|\|END_PLAN\|\|\||$)/);
  if(marker) candidates.push(marker[1]);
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

function attachAIActions(msgEl, content) {
  if(!msgEl || !content || typeof content !== 'string') return;

  // Check for meal plan, recipe, or workout
  const planMatch = content.match(/\|\|\|FITDASH_PLAN\|\|\|([\s\S]*?)\|\|\|END_PLAN\|\|\|/);
  let planKind = null;
  try { planKind = planMatch ? (JSON.parse(planMatch[1]) || {}).kind : null; } catch(_) {}
  if(planMatch && planKind === 'recipe') {
    const recipe = normalizeAIRecipe(extractFitdashPlanJSON(content));
    if(recipe) attachAIActionButton(msgEl, "➕ Log to Today's Calories", btn => logAIRecipe(recipe, btn), 'recipe-log');
  } else if(planMatch && planKind === 'workout') {
    const workout = typeof normalizeAIWorkout === 'function' ? normalizeAIWorkout(extractFitdashPlanJSON(content)) : null;
    if(workout) {
      attachAIActionButton(msgEl, '▶ Start This Workout Now', () => { toggleChat(); startGeneratedWorkout(workout); }, 'workout-start');
      attachAIActionButton(msgEl, '💾 Save to My Routines', btn => saveGeneratedWorkoutAsRoutine(workout, btn), 'workout-save');
    }
  } else if(planMatch) {
    try {
      const planData = JSON.parse(planMatch[1]);
      attachAIActionButton(msgEl, '✅ Apply this meal plan', () => applyAIPlan(planData), 'meal-plan');
      if(!msgEl.querySelector('[data-ai-action="meal-library"]')) {
        msgEl.appendChild(createSavePlanButton('meal', planData));
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse AI plan:', e); }
  }

  // Check for calorie target
  const calMatch = content.match(/\|\|\|FITDASH_CAL\|\|\|([\s\S]*?)\|\|\|END_CAL\|\|\|/);
  if(calMatch) {
    try {
      const calData = JSON.parse(calMatch[1]);
      const rawCal = calData && calData.value;
      const calVal = (rawCal !== null && rawCal !== undefined && rawCal !== '' && typeof rawCal !== 'boolean') ? Number(rawCal) : NaN;
      if(Number.isFinite(calVal) && calVal > 0 && calVal <= 20000) {
        const cleanCal = Math.round(calVal);
        attachAIActionButton(msgEl, `✅ Set target to ${cleanCal} cal`, btn => {
          userGoals.calTarget = cleanCal;
          save('fitdash_goals', userGoals);
          if(document.getElementById('s-cal-target')) document.getElementById('s-cal-target').value = cleanCal;
          btn.textContent = '✓ Applied!';
          btn.disabled = true;
          renderCalorieTracker();
        }, 'cal-target');
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse calorie data:', e); }
  }

  // Check for food logging
  const foodMatch = content.match(/\|\|\|FITDASH_FOOD\|\|\|([\s\S]*?)\|\|\|END_FOOD\|\|\|/);
  if(foodMatch) {
    try {
      const foods = JSON.parse(foodMatch[1]);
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
        }
      }
    } catch(e) { if(FITDASH_DEBUG) console.warn('Failed to parse food data:', e); }
  }

  const goalsMatch = content.match(/\|\|\|FITDASH_GOALS\|\|\|([\s\S]*?)\|\|\|END_GOALS\|\|\|/);
  if(goalsMatch) {
    try {
      const requested = JSON.parse(goalsMatch[1]);
      if(requested && typeof requested === 'object' && !Array.isArray(requested)) {
        attachAIActionButton(msgEl, '✅ Apply goal changes', btn => {
          ['calTarget','proteinTarget','carbTarget','fatTarget','waterTarget'].forEach(key => {
            const raw = requested[key];
            if(raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return;
            const n = Number(raw);
            if(Number.isFinite(n) && n > 0) userGoals[key] = n;
          });
          if(['cut','recomp','bulk'].includes(requested.goalType)) userGoals.goalType = requested.goalType;
          save('fitdash_goals', userGoals); btn.textContent = '✓ Goals applied'; btn.disabled = true; renderCalorieTracker();
        }, 'goals');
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

function applyAIPlan(planData) {
  aiPlan = { ...planData, createdAt: getLocalDateStr() };
  save('fitdash_ai_plan', aiPlan);
  renderAIPlan();
  switchPlan('ai');
  // Notify in chat
  chatHistory.push({ role:'assistant', content:'✅ Your personalized meal plan has been applied! Check the **Nutrition** tab → **🤖 My Plan** to see it.', ts: Date.now() });
  save('fitdash_chat', chatHistory.slice(-20));
  saveChatThreadToDb().catch(() => {});
  renderChatMessages();
}

function renderAIPlan() {
  const el = document.getElementById('plan-ai-content');
  if(!el) return;

  if(!aiPlan || !aiPlan.meals) {
    el.innerHTML = `<div style="padding:20px;border:1px solid var(--border);border-radius:var(--radius);background:var(--card2);text-align:center;">
      <div style="font-size:15px;font-weight:700;margin-bottom:8px">No AI meal plan generated yet</div>
      <div style="color:var(--muted);margin-bottom:16px">Use the AI Coach to create a plan tailored to your goals, cuisine preference, and food budget.</div>
      <button class="btn-red" onclick="openAIPlanChat()" style="max-width:240px;margin:0 auto">Generate AI Meal Plan</button>
    </div>`;
    return;
  }

  const m = aiPlan.meals;
  let html = `<div style="margin-bottom:16px">
    <div style="font-size:12px;color:var(--muted);background:var(--card2);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 14px">
      🤖 <strong style="color:var(--text)">AI-Generated · ${escapeHtml(aiPlan.dailyCal != null && aiPlan.dailyCal !== '' ? String(aiPlan.dailyCal) : '?')} cal/day</strong>&nbsp;·&nbsp;Created ${escapeHtml(aiPlan.createdAt || '')}
    </div>
  </div>`;

  const renderSlot = (title, icon, meals) => {
    if(!Array.isArray(meals) || !meals.length) return '';
    const validMeals = meals.filter(item => item && typeof item === 'object');
    if(!validMeals.length) return '';
    let out = `<div class="meal-section"><div class="meal-header"><div class="meal-title">${icon} ${title}</div></div>`;
    out += validMeals.map((m, i) => `
      <div class="meal-card" id="mc-ai-${title.toLowerCase()}-${i}">
        <div class="meal-card-header" onclick="toggleMeal('mc-ai-${title.toLowerCase()}-${i}')">
          <div class="meal-icon">${escapeHtml(m.emoji || '🍽️')}</div>
          <div class="meal-name">${escapeHtml(m.name)}</div>
          <div class="meal-cals">${escapeHtml(m.kcal != null && m.kcal !== '' ? String(m.kcal) : '?')} cal</div>
          <div class="meal-chevron">▼</div>
        </div>
        <div class="meal-card-body">
          <div class="meal-desc">${escapeHtml(m.desc||'')}</div>
          ${m.recipe ? `<div style="font-size:11px;color:var(--muted2);margin-top:8px;background:var(--bg);padding:8px;border-radius:var(--radius-sm)"><strong>Recipe & Macros:</strong><br>${escapeHtml(typeof m.recipe === 'string' ? m.recipe : (Array.isArray(m.recipe) ? m.recipe.map(x => (x && typeof x === 'object') ? Object.values(x).join(' ') : String(x ?? '')).join(', ') : JSON.stringify(m.recipe)))}</div>` : ''}
          ${m.steps || m.cookingSteps || m.instructions ? `<div style="font-size:11px;color:var(--muted2);margin-top:8px;background:var(--bg);padding:8px;border-radius:var(--radius-sm)"><strong>Cooking steps:</strong><br>${escapeHtml(Array.isArray(m.steps || m.cookingSteps || m.instructions) ? (m.steps || m.cookingSteps || m.instructions).map((step, index) => `${index + 1}. ${step}`).join('\n') : (m.steps || m.cookingSteps || m.instructions))}</div>` : ''}
        </div>
      </div>`).join('');
    out += '</div>';
    return out;
  };

  html += renderSlot('Breakfast', '🌅', m.breakfast);
  html += renderSlot('Lunch', '☀️', m.lunch);
  html += renderSlot('Dinner', '🌙', m.dinner);

  const validSnacks = Array.isArray(m.snacks) ? m.snacks.filter(s => s && typeof s === 'object') : [];
  if(validSnacks.length) {
    html += '<div class="meal-section"><div class="meal-header"><div class="meal-title">🍬 Snacks</div></div>';
    html += '<div class="snack-grid">' + validSnacks.map(s => `
      <div class="snack-item">
        <div class="snack-emoji">${escapeHtml(s.emoji || '🍎')}</div>
        <div><div class="snack-name">${escapeHtml(s.name)}</div><div class="snack-cal">${escapeHtml(s.kcal != null && s.kcal !== '' ? String(s.kcal) : '?')} cal</div></div>
      </div>`).join('') + '</div></div>';
  }

  html += `<div style="margin-top:16px;display:flex;gap:8px">
    <button class="btn-ghost" onclick="clearAIPlan()" style="color:var(--muted)">🗑 Clear Plan</button>
  </div>`;

  el.innerHTML = html;
}

function clearAIPlan() {
  if(!confirm('Clear your AI-generated meal plan?')) return;
  aiPlan = null;
  save('fitdash_ai_plan', null);
  switchPlan('hv');
  renderAIPlan();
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

function saveAIPlanToLibrary(type, data, btn) {
  const json = JSON.stringify(data);
  if(savedAIPlans.some(p => p.type === type && JSON.stringify(p.data) === json)) {
    if(btn) { btn.textContent = '✓ Already in your library'; btn.disabled = true; }
    return null;
  }
  let newId = Date.now();
  if(savedAIPlans.some(p => p.id === newId)) {
    newId = Math.max(...savedAIPlans.map(p => Number(p.id) || 0), newId) + 1;
  }
  const entry = { id: newId, type, name: aiPlanDefaultName(type, data), data, favorite: false, savedAt: getLocalDateStr() };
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
    showPage('nutrition');
    const el = document.getElementById('plan-ai');
    if(el) setTimeout(() => el.scrollIntoView({ block:'start', behavior:'smooth' }), 60);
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
