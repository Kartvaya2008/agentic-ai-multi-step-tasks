/* ═══════════════════════════════════════════
   Agentic AI System — script.js
   Frontend ↔ Backend via /api/chat
═══════════════════════════════════════════ */

// ── Config ─────────────────────────────────
const STORAGE_KEY = 'agenticsys_sessions';
const ACTIVE_KEY  = 'agenticsys_active';
const BASE_URL    = 'http://127.0.0.1:8000';
const CHAT_URL    = `${BASE_URL}/api/chat`;

// ── State ──────────────────────────────────
let currentChatId       = null;
let conversationHistory = [];
let isRunning           = false;

// ── Agents definition ──────────────────────
const AGENTS = [
  { id: 'planner',   label: 'Planner',   icon: '', color: '#B5611A', description: 'Breaking task into steps...'         },
  { id: 'retriever', label: 'Retriever', icon: '', color: '#2563eb', description: 'Fetching relevant data & sources...' },
  { id: 'analyzer',  label: 'Analyzer',  icon: '', color: '#7c3aed', description: 'Processing & extracting insights...' },
  { id: 'writer',    label: 'Writer',    icon: '', color: '#059669', description: 'Generating final response...'         },
];

// ── DOM refs ───────────────────────────────
const pageHome       = document.getElementById('pageHome');
const pageChat       = document.getElementById('pageChat');
const chatBox        = document.getElementById('chat-box');
const userInput      = document.getElementById('user-input');
const sendBtn        = document.getElementById('send-btn');
const typingEl       = document.getElementById('typing-indicator');
const typingLabel    = document.getElementById('typingLabel');
const inputCard      = document.getElementById('inputCard');
const sidebar        = document.getElementById('sidebar');
const toggleBtn      = document.getElementById('toggleBtn');
const historyPanel   = document.getElementById('historyPanel');
const historyList    = document.getElementById('historyList');
const csToast        = document.getElementById('csToast');
const landingInput   = document.getElementById('landing-input');
const landingCard    = document.getElementById('landingInputCard');
const chatStatusDot  = document.getElementById('chatStatusDot');
const chatStatusText = document.getElementById('chatStatusText');

// ══════════════════════════════════════
// PAGE NAVIGATION
// ══════════════════════════════════════
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function goHome() {
  showPage('pageHome');
  if (landingInput) { landingInput.value = ''; landingInput.focus(); }
  setStatus('idle', 'Agents Ready');
}

function goChat() {
  showPage('pageChat');
  setTimeout(() => { if (userInput) userInput.focus(); }, 100);
}

// ══════════════════════════════════════
// SIDEBAR
// ══════════════════════════════════════
function toggleSidebar() {
  document.body.classList.toggle('sidebar-collapsed');
}

if (toggleBtn) toggleBtn.addEventListener('click', toggleSidebar);

function toggleHistory() {
  if (historyPanel) historyPanel.classList.toggle('visible');
}

// ══════════════════════════════════════
// STATUS INDICATOR
// ══════════════════════════════════════
function setStatus(state, text) {
  // state: 'idle' | 'running' | 'done' | 'error'
  if (chatStatusDot)  chatStatusDot.className  = `agent-status-dot ${state}`;
  if (chatStatusText) chatStatusText.textContent = text;
}

// ══════════════════════════════════════
// COMING SOON TOAST
// ══════════════════════════════════════
let toastTimer = null;
function showComingSoon() {
  if (!csToast) return;
  csToast.classList.remove('hidden');
  csToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => csToast.classList.remove('show'), 2200);
}

// ══════════════════════════════════════
// CHAT HISTORY (localStorage)
// ══════════════════════════════════════
function getSessions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); }
  catch { return {}; }
}

function saveSession(id, data) {
  const sessions = getSessions();
  sessions[id] = data;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

function deleteSession(id) {
  const sessions = getSessions();
  delete sessions[id];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  if (currentChatId === id) newChat();
  renderHistory();
}

function renderHistory() {
  if (!historyList) return;
  const sessions = getSessions();
  const keys = Object.keys(sessions).sort((a, b) => b - a);

  if (keys.length === 0) {
    historyList.innerHTML = '<div class="history-empty">No tasks yet</div>';
    return;
  }

  historyList.innerHTML = keys.map(id => {
    const s        = sessions[id];
    const isActive = id === currentChatId ? 'active-chat' : '';
    const title    = (s.title || 'Untitled').slice(0, 32);
    return `
      <div class="history-item ${isActive}" data-id="${id}" onclick="loadSession('${id}')">
        <span class="history-item-text">${escHtml(title)}</span>
        <button class="history-del" onclick="event.stopPropagation(); deleteSession('${id}')" title="Delete">×</button>
      </div>`;
  }).join('');
}

function loadSession(id) {
  const sessions = getSessions();
  const s = sessions[id];
  if (!s) return;

  currentChatId       = id;
  conversationHistory = s.history || [];

  if (chatBox) chatBox.innerHTML = '';

  (s.messages || []).forEach(m => {
    if (m.role === 'user')      appendMessage('user', m.text);
    else if (m.role === 'assistant') appendMessage('assistant', m.text);
    else if (m.role === 'error')     appendErrorMessage(m.text);
  });

  goChat();
  renderHistory();
}

function newChat() {
  currentChatId       = null;
  conversationHistory = [];
  if (chatBox) chatBox.innerHTML = '';
  hideTyping();
  setStatus('idle', 'Ready');
  renderHistory();
  goChat();
}

// ══════════════════════════════════════
// LANDING → CHAT
// ══════════════════════════════════════
function landingSend() {
  const text = landingInput ? landingInput.value.trim() : '';
  if (!text) {
    if (landingCard) {
      landingCard.classList.add('shake');
      setTimeout(() => landingCard.classList.remove('shake'), 400);
    }
    return;
  }
  newChat();
  goChat();
  setTimeout(() => sendMessage(text), 80);
}

if (landingInput) {
  landingInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); landingSend(); }
  });
  landingInput.addEventListener('focus', () => { if (landingCard) landingCard.classList.add('focused'); });
  landingInput.addEventListener('blur',  () => { if (landingCard) landingCard.classList.remove('focused'); });
}

// ══════════════════════════════════════
// TEXTAREA AUTO-RESIZE
// ══════════════════════════════════════
if (userInput) {
  userInput.addEventListener('input', autoResize);
  userInput.addEventListener('focus', () => { if (inputCard) inputCard.classList.add('focused'); });
  userInput.addEventListener('blur',  () => { if (inputCard) inputCard.classList.remove('focused'); });
  userInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
}

function autoResize() {
  if (!userInput) return;
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 180) + 'px';
}

// ══════════════════════════════════════
// SEND MESSAGE — MAIN ENTRY POINT
// ══════════════════════════════════════
async function sendMessage(overrideText) {
  if (isRunning) return;

  const text = overrideText || (userInput ? userInput.value.trim() : '');
  if (!text) {
    if (inputCard) {
      inputCard.classList.add('shake');
      setTimeout(() => inputCard.classList.remove('shake'), 400);
    }
    return;
  }

  if (userInput) { userInput.value = ''; autoResize(); }

  appendMessage('user', text);
  conversationHistory.push({ role: 'user', content: text });

  if (!currentChatId) currentChatId = Date.now().toString();

  setRunning(true);
  setStatus('running', 'Thinking...');
  showTyping('Generating response…');

  try {
    await callChatAPI(text);
    setStatus('done', 'Completed ✓');
  } catch (err) {
    console.error('Chat error:', err);
    hideTyping();
    appendErrorMessage(` Failed: ${err.message || 'Unknown error'}`);
    setStatus('error', 'Error');
  }

  setRunning(false);
  renderHistory();
}

// ══════════════════════════════════════
// CALL /api/chat — WITH RETRY
// ══════════════════════════════════════
async function callChatAPI(text, retryCount = 0) {
  const MAX_RETRIES = 2;

  let response;
  try {
    response = await fetch(CHAT_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        message: text,
        history: conversationHistory,   // send full history for context
      }),
    });
  } catch (networkErr) {
    if (retryCount < MAX_RETRIES) {
      appendErrorMessage(` Network error. Retrying… (${retryCount + 2}/${MAX_RETRIES + 1})`);
      await delay(1200 * (retryCount + 1));
      return callChatAPI(text, retryCount + 1);
    }
    throw new Error('Cannot reach server. Is FastAPI running on port 8000?');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    if (retryCount < MAX_RETRIES) {
      appendErrorMessage(`Server error (${response.status}). Retrying…`);
      await delay(1200 * (retryCount + 1));
      return callChatAPI(text, retryCount + 1);
    }
    throw new Error(errData.detail || `HTTP ${response.status}`);
  }

  // ── Parse response ─────────────────────
  // Supported backend shapes:
  //   { reply: string, task_id?: string, timestamp?: string }
  //   { response: string }
  //   { message: string }
  //   { content: string }
  const data      = await response.json();
  const replyText = data.reply
    || data.response
    || data.message
    || data.content
    || data.result
    || 'No reply from server.';

  hideTyping();
  appendMessage('assistant', replyText);
  conversationHistory.push({ role: 'assistant', content: replyText });

  persistSession(text, replyText);
}

// ══════════════════════════════════════
// APPEND MESSAGES
// ══════════════════════════════════════
function appendMessage(role, text) {
  if (!chatBox) return;

  const row = document.createElement('div');
  // Flex direction hint: user rows push right, assistant rows push left
  row.className = `message-row message-row-${role}`;

  const msg = document.createElement('div');
  msg.className = `message ${role}`;

  // Basic markdown: **bold**, *italic*, newlines
  msg.innerHTML = escHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g,     '<em>$1</em>')
    .replace(/\n/g,            '<br>');

  row.appendChild(msg);
  chatBox.appendChild(row);

  // Fade-in animation
  row.style.opacity   = '0';
  row.style.transform = 'translateY(6px)';
  requestAnimationFrame(() => {
    row.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
    row.style.opacity    = '1';
    row.style.transform  = 'translateY(0)';
  });

  scrollToBottom();
}

function appendErrorMessage(text) {
  if (!chatBox) return;

  const row = document.createElement('div');
  row.className = 'message-row';

  const msg = document.createElement('div');
  msg.className   = 'message bot error';
  msg.textContent = text;

  row.appendChild(msg);
  chatBox.appendChild(row);
  scrollToBottom();
}

// ══════════════════════════════════════
// TYPING INDICATOR
// ══════════════════════════════════════
function showTyping(label = 'Thinking…') {
  if (!typingEl) return;
  if (typingLabel) typingLabel.textContent = label;
  typingEl.classList.remove('hidden');
  scrollToBottom();
}

function hideTyping() {
  if (typingEl) typingEl.classList.add('hidden');
}

function updateTypingLabel(label) {
  if (typingLabel) typingLabel.textContent = label;
  if (typingEl)    typingEl.classList.remove('hidden');
  scrollToBottom();
}

// ══════════════════════════════════════
// INPUT LOCK DURING REQUEST
// ══════════════════════════════════════
function setRunning(state) {
  isRunning = state;
  if (sendBtn)   sendBtn.disabled   = state;
  if (userInput) userInput.disabled = state;
  if (inputCard) inputCard.classList.toggle('input-disabled', state);

  const lsBtn = document.getElementById('landing-send-btn');
  if (lsBtn) lsBtn.disabled = state;
}

// ══════════════════════════════════════
// PERSIST SESSION
// ══════════════════════════════════════
function persistSession(userText, assistantText) {
  const messages = [];

  if (chatBox) {
    chatBox.querySelectorAll('.message-row').forEach(row => {
      const userMsg      = row.querySelector('.message.user');
      const assistantMsg = row.querySelector('.message.assistant');
      const errMsg       = row.querySelector('.message.error');

      if (userMsg)      messages.push({ role: 'user',      text: userMsg.textContent });
      else if (assistantMsg) messages.push({ role: 'assistant', text: assistantMsg.textContent });
      else if (errMsg)       messages.push({ role: 'error',     text: errMsg.textContent });
    });
  }

  saveSession(currentChatId, {
    title:     userText.slice(0, 44),
    timestamp: Date.now(),
    history:   conversationHistory,
    messages,
  });

  renderHistory();
}

// ══════════════════════════════════════
// UTILITIES
// ══════════════════════════════════════
function scrollToBottom() {
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;');
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ══════════════════════════════════════
// HERO TYPEWRITER
// ══════════════════════════════════════
const heroHighlight = document.getElementById('heroHighlight');
if (heroHighlight) {
  const words = ['Step-by-Step', 'Intelligently', 'Autonomously', 'Together', 'At Scale'];
  let wi = 0, ci = 0, deleting = false;

  function typeHero() {
    const word = words[wi];
    heroHighlight.textContent = deleting ? word.slice(0, ci--) : word.slice(0, ci++);

    if (!deleting && ci > word.length) {
      deleting = true;
      setTimeout(typeHero, 1400);
      return;
    }
    if (deleting && ci < 0) {
      deleting = false;
      wi = (wi + 1) % words.length;
      ci = 0;
    }
    setTimeout(typeHero, deleting ? 60 : 90);
  }

  setTimeout(typeHero, 300);
}

// ══════════════════════════════════════
// INIT
// ══════════════════════════════════════
renderHistory();   