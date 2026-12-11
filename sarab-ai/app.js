/* سَراب AI — renderer */
const API = 'http://127.0.0.1:8765';
const $ = (s) => document.querySelector(s);
const orb = $('#orb'), statusEl = $('#status'), heardEl = $('#heard'), logEl = $('#log');

let WAKE = /(سراب)/;
function buildWake(words, mode) {
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const list = (words && words.length ? words : ['سراب']).map(esc);
  const alt = '(' + list.join('|') + ')';
  // «يا سَراب» أدقّ: يلزم سبق الاسم بـ«يا». «سَراب» وحدها: تنبيه أسرع.
  WAKE = (mode === 'phrase') ? new RegExp('(?:^|\\s)يا\\s+' + alt) : new RegExp(alt);
}
const CHIPS = ['افتح الحاسبة', 'شغّل الفصل الأول من رواية وادي السراج', 'ابحث في رواياتي عن الأمل',
               'ذكّرني بعد عشر دقائق', 'اقرأ صفحة ١ من القرآن'];

let settings = {};
let stream = null, audioCtx = null, analyser = null, freqData = null;
let recorder = null, chunks = [], recording = false, forced = false;
let silenceSince = 0, recStart = 0, listening = false;
let currentAudio = null, speakingNow = false;

/* ---------- helpers ---------- */
function normAr(s) {
  return (s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
}
function setStatus(t) { statusEl.textContent = t; }
function setOrb(cls) {
  orb.classList.remove('listening', 'thinking', 'speaking');
  if (cls) orb.classList.add(cls);
}
function toast(t) {
  const el = $('#toast');
  el.textContent = t; el.hidden = false;
  clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 3200);
}
async function api(path, opts = {}) {
  const r = await fetch(API + path, opts);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.blob();
}
function timeNow() {
  return new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

/* ---------- log ---------- */
function addLog(who, text, display) {
  const el = document.createElement('div');
  el.className = 'msg ' + (who === 'user' ? 'user' : 'bot');
  const label = who === 'user' ? 'حمدي' : 'سَراب';
  el.innerHTML = `<span class="who">${label} · ${timeNow()}</span><div class="body"></div>`;
  el.querySelector('.body').textContent = text;
  if (display) {
    const d = document.createElement('div');
    d.className = 'display';
    d.innerHTML = display;
    el.appendChild(d);
  }
  logEl.appendChild(el);
  logEl.scrollTop = logEl.scrollHeight;
  return el;
}

/* ---------- speaking ---------- */
function stopAudio() {
  if (currentAudio) { try { currentAudio.pause(); } catch (e) {} currentAudio = null; }
  speakingNow = false; setOrb(null); setStatus('جاهز');
}
async function speak(text, voice) {
  if (!text) return;
  speakingNow = true; setOrb('speaking'); setStatus('يتحدث');
  try {
    const r = await fetch(API + '/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: voice || settings.voice || 'kareem',
        speed: settings.speed, pitch: settings.pitch }),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (r.headers.get('X-TTS-Fallback')) {
      setStatus('تعذّر الصوت السحابي · يكمل بصوت كريم');
      toast('تعذّر الاتصال بالصوت السحابي، فأكمل سَراب بصوت «كريم» من نفس الموضع.');
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    currentAudio = new Audio(url);
    await new Promise((res) => {
      currentAudio.onended = res; currentAudio.onerror = res;
      currentAudio.play().catch(res);
    });
    URL.revokeObjectURL(url);
  } catch (e) {
    toast('الصوت غير متاح الآن، والرد مكتوب في السجل.');
  } finally {
    speakingNow = false; currentAudio = null; setOrb(null); setStatus('جاهز');
  }
}

/* ---------- commands ---------- */
async function send(text, manual) {
  text = (text || '').trim();
  if (!text) return;
  addLog('user', text);
  setStatus('يفكر'); setOrb('thinking');
  let res;
  try {
    res = await api('/api/command', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch (e) {
    addLog('bot', 'الخدمة الداخلية غير متاحة. أغلق التطبيق ثم أعد فتحه.');
    setStatus('جاهز'); setOrb(null); return;
  }
  const display = await renderDisplay(res);
  addLog('bot', res.reply || '', display);
  setOrb(null); setStatus('جاهز');
  await handleAction(res.action);
  if (res.speak) await speak(res.speak);
}

async function renderDisplay(res) {
  const a = res.action || {};
  if (a.type === 'quran') {
    try {
      const q = await api('/api/quran?page=' + a.page);
      const toAr = (n) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
      return `<div class="ayah">${q.ayahs.map((x) => `${x.t} <span class="num">﴿${toAr(x.a)}﴾</span>`).join(' ')}</div>`;
    } catch (e) { return ''; }
  }
  if (a.type === 'search' && a.hits) {
    return a.hits.slice(0, 4).map((h) =>
      `<div class="hit"><b>${h.novel}</b> — ${h.chapter}<br>…${h.snippet}…</div>`).join('');
  }
  if (res.display) {
    const esc = String(res.display).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    return esc.split('\n\n').map((p) => `<div class="hit">${p}</div>`).join('');
  }
  return '';
}

async function handleAction(a) {
  if (!a) return;
  switch (a.type) {
    case 'open': {
      const r = await window.sarab.openTargets(a.targets);
      if (!r || !r.ok) toast('لم أجد هذا البرنامج على الجهاز.');
      break;
    }
    case 'open_named': {
      const r = await window.sarab.openNamed(a.name);
      if (!r || !r.ok) {
        addLog('bot', `لم أجد برنامجًا باسم «${a.name}» في قائمة البرامج.`);
      }
      break;
    }
    case 'play_audio': {
      currentAudio = new Audio(API + '/api/audio?path=' + encodeURIComponent(a.path));
      setOrb('speaking'); setStatus('يشغّل الصوت');
      speakingNow = true;   // لا يستمع إلى صوته هو
      currentAudio.onended = () => { speakingNow = false; setOrb(null); setStatus('جاهز'); };
      currentAudio.play().catch(() => toast('تعذّر تشغيل هذا الملف الصوتي.'));
      break;
    }
    case 'reminder': {
      window.sarab.notify('تذكير من سَراب', a.text);
      break;
    }
    case 'open_settings': openSettings(a.focus); break;
    case 'stop_audio': stopAudio(); break;
    case 'quit': setTimeout(() => window.sarab.close(), 700); break;
    default: break;
  }
}

/* ---------- microphone + VAD ---------- */
const THRESH = 0.020;
async function ensureStream() {
  if (stream) return;
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const src = audioCtx.createMediaStreamSource(stream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  freqData = new Uint8Array(analyser.fftSize);
  listening = true;
  loop();
}

function rms() {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(freqData);
  let sum = 0;
  for (let i = 0; i < freqData.length; i++) {
    const v = (freqData[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / freqData.length);
}

function startRec() {
  if (recording || !stream) return;
  chunks = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
  recorder = new MediaRecorder(stream, { mimeType: mime });
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = async () => {
    recording = false;
    const blob = new Blob(chunks, { type: mime });
    if (blob.size < 1200) return;
    setStatus('يستمع…');
    try {
      const r = await fetch(API + '/api/stt', { method: 'POST', body: blob });
      const data = await r.json();
      if (data.notready) {
        toast('السمع قيد التحميل، انتظر لحظة.');
        setStatus('جاهز'); setOrb(null); return;
      }
      handleTranscript(data.text || '', forced);
    } catch (e) {
      setStatus('جاهز');
    }
    forced = false;
    $('#micBtn').classList.remove('rec');
  };
  recorder.start();
  recording = true; recStart = performance.now(); silenceSince = 0;
  setStatus('يستمع…'); setOrb('listening');
  $('#micBtn').classList.add('rec');
}

function stopRec() {
  if (recorder && recording) { try { recorder.stop(); } catch (e) {} }
}

async function handleTranscript(text, manual) {
  heardEl.textContent = text ? '«' + text + '»' : 'لم أسمع شيئًا… حاول مرة أخرى.';
  if (!text) { setStatus('جاهز'); setOrb(null); return; }
  const hasWake = WAKE.test(normAr(text));
  if (!hasWake && !manual) { setStatus('جاهز'); setOrb(null); return; }
  await send(text, manual);
}

function loop() {
  requestAnimationFrame(loop);
  const level = rms();
  drawWave(level);
  if (speakingNow) return;
  if (!settings.continuous && !forced) return;
  if (!recording) {
    if (level > THRESH) startRec();
  } else {
    if (performance.now() - recStart > 12000) { stopRec(); return; }
    if (level < THRESH * 0.75) {
      if (!silenceSince) silenceSince = performance.now();
      if (performance.now() - silenceSince > 850) stopRec();
    } else silenceSince = 0;
  }
}

/* ---------- waveform ---------- */
const cv = $('#wave'), cx2 = cv.getContext('2d');
function drawWave(level) {
  const w = cv.width, h = cv.height, c = w / 2;
  cx2.clearRect(0, 0, w, h);
  const active = recording || speakingNow;
  const t = performance.now() / 1000;
  const bars = 64;
  for (let i = 0; i < bars; i++) {
    const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
    let amp;
    if (speakingNow) amp = 16 + Math.abs(Math.sin(t * 5.2 + i * 0.55)) * 26;
    else if (active) amp = level * 260 + Math.abs(Math.sin(t * 3 + i * 0.4)) * 14;
    else amp = 5 + Math.sin(t * 1.4 + i * 0.35) * 2.5;
    amp = Math.max(2, Math.min(58, amp));
    const r1 = 118, r2 = 118 + amp;
    const x1 = c + Math.cos(a) * r1, y1 = c + Math.sin(a) * r1;
    const x2 = c + Math.cos(a) * r2, y2 = c + Math.sin(a) * r2;
    const g = cx2.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, 'rgba(212,175,55,.55)');
    g.addColorStop(1, 'rgba(246,231,174,.95)');
    cx2.strokeStyle = g;
    cx2.lineWidth = 2;
    cx2.beginPath(); cx2.moveTo(x1, y1); cx2.lineTo(x2, y2); cx2.stroke();
  }
}
drawWave(0);

/* ---------- settings ---------- */
async function loadSettings() {
  settings = await api('/api/settings');
  $('#libPath').value = settings.library_dir || '';
  buildWake(settings.wake_variants, settings.wake_mode);
  $('#nameInput').value = settings.assistant_name || 'سَراب';
  nameHint();
  document.querySelectorAll('[data-wake]').forEach((b) => b.classList.toggle('on', b.dataset.wake === (settings.wake_mode || 'word')));
  if (settings.assistant_name) {
    const b = document.querySelector('.brand-ar');
    if (b) b.textContent = settings.assistant_name;
    document.title = settings.assistant_name + ' AI';
  }
  if (settings.speed !== undefined) $('#speed').value = settings.speed;
  if (settings.pitch !== undefined) $('#pitch').value = settings.pitch;
  updateTuneLabels();
  $('#continuous').checked = !!settings.continuous;
  if ($('#tashkeel')) $('#tashkeel').checked = !!settings.tashkeel;
  if ($('#keyHint') && settings.gemini_key_set) {
    $('#keyHint').textContent = 'المفتاح محفوظ داخل جهازك. اختر «شارون» ثم «اسمع عيّنة» للتجربة.';
  }
  $('#verLine').textContent = 'v' + (settings.version || '0.2.0') + ' · يعمل دون إنترنت · ' + (settings.novels || 11) + ' رواية';
  document.querySelectorAll('.voice').forEach((b) =>
    b.classList.toggle('on', b.dataset.voice === (settings.voice || 'kareem')));
  updateModelUI(settings.stt);
  return settings;
}

function updateModelUI(stt) {
  const pct = Math.round((stt.progress || 0) * 100);
  const ready = stt.state === 'ready';
  $('#modelBar').style.width = (ready ? 100 : pct) + '%';
  $('#onbBar').style.width = (ready ? 100 : pct) + '%';
  $('#modelPct').textContent = ready ? 'جاهز' : (stt.state === 'error' ? 'خطأ' : 'بيحمّل');
  $('#modelHint').textContent = ready
    ? 'السمع يعمل على الجهاز دون إنترنت.'
    : (stt.state === 'error' ? 'حدثت مشكلة: ' + (stt.error || '') : 'جارٍ تحميل النموذج من داخل البرنامج…');
  const onb = $('#onbModel');
  if (onb) { onb.textContent = ready ? 'السمع جاهز ✓' : 'جارٍ التحميل…'; onb.disabled = true; }
}

const PITCH_NAMES = { '-6': 'منخفضة جدًا', '-5': 'منخفضة جدًا', '-4': 'منخفضة', '-3': 'منخفضة',
  '-2': 'أخفض قليلًا', '-1': 'أخفض قليلًا', '0': 'معتدلة', '1': 'أعلى قليلًا', '2': 'أعلى قليلًا',
  '3': 'مرتفعة', '4': 'مرتفعة', '5': 'مرتفعة جدًا', '6': 'مرتفعة جدًا' };

function nameHint() {
  const v = ($('#nameInput').value || '').trim();
  const short = v.length <= 4;
  $('#nameHint').textContent = short
    ? 'تنبيه: اسم قصير أو شائع قد ينشّط البرنامج بالخطأ. استخدم «يا» قبله من الخيار أدناه.'
    : 'يُستخدم في الواجهة وفي كلمة التنبيه.';
}

function updateTuneLabels() {
  const sp = parseFloat($('#speed').value || '1');
  const pt = String(parseInt($('#pitch').value || '0', 10));
  const arDigits = (t) => String(t).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
  $('#speedVal').textContent = arDigits(sp.toFixed(2).replace('.', '٫')) + '×';
  $('#pitchVal').textContent = PITCH_NAMES[pt] || pt;
}

let tuneTimer = null;
function saveTuning() {
  updateTuneLabels();
  clearTimeout(tuneTimer);
  tuneTimer = setTimeout(async () => {
    try {
      settings = await api('/api/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speed: parseFloat($('#speed').value), pitch: parseInt($('#pitch').value, 10) }),
      });
    } catch (e) { toast('تعذّر حفظ إعدادات الصوت.'); }
  }, 350);
}

async function playSample() {
  const btn = $('#btnSample');
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'جارٍ التسجيل…';
  try {
    const blob = await api('/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'هذه عيّنة من صوت سَراب. أهلًا بك يا حمدي.',
        voice: settings.voice, speed: parseFloat($('#speed').value), pitch: parseInt($('#pitch').value, 10) }),
    });
    const url = URL.createObjectURL(blob);
    currentAudio = new Audio(url);
    setOrb('speaking');
    await new Promise((res) => { currentAudio.onended = res; currentAudio.onerror = res; currentAudio.play().catch(res); });
    URL.revokeObjectURL(url);
  } catch (e) {
    toast('تعذّر تشغيل العيّنة.');
  } finally {
    setOrb(null); btn.disabled = false; btn.textContent = old;
  }
}

function openSettings(focus) {
  $('#settingsModal').hidden = false;
  if (focus === 'library') setTimeout(() => $('#btnPickFolder').focus(), 120);
}
function closeModals() { $('#settingsModal').hidden = true; $('#onboardModal').hidden = true; }

async function pickFolder(onb) {
  const dir = await window.sarab.chooseFolder();
  if (!dir) return;
  $('#libPath').value = dir;
  $('#onbPath').textContent = dir;
  settings = await api('/api/settings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ library_dir: dir }),
  });
  toast('تم حفظ مسار المكتبة.');
}

async function startModel() {
  await api('/api/model/start', { method: 'POST' });
  pollModel();
}
let pollTimer = null;
function pollModel() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const stt = await api('/api/model/status');
      updateModelUI(stt);
      if (stt.state === 'ready' || stt.state === 'error') clearInterval(pollTimer);
    } catch (e) { clearInterval(pollTimer); }
  }, 1200);
}

/* ---------- wire up ---------- */
function wire() {
  $('#btnMin').onclick = () => window.sarab.minimize();
  $('#btnMax').onclick = () => window.sarab.maximize();
  $('#btnClose').onclick = () => window.sarab.close();
  $('#btnSettings').onclick = () => openSettings();
  document.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeModals);
  $('#btnPickFolder').onclick = () => pickFolder();
  $('#onbPick').onclick = () => pickFolder(true);
  const onbModel = $('#onbModel');
  if (onbModel) onbModel.onclick = startModel;
  $('#onbDone').onclick = async () => {
    await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ first_run_done: true }) });
    closeModals();
  };
  const tk = $('#tashkeel');
  if (tk) tk.onchange = async () => {
    try {
      settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tashkeel: tk.checked }) });
      toast(tk.checked ? 'سيُنطق النص مشكولًا من الآن.' : 'سيُنطق النص كما هو مكتوب.');
    } catch (e) { toast('تعذّر حفظ الإعداد.'); }
  };
  const saveKey = $('#btnSaveKey');
  if (saveKey) saveKey.onclick = async () => {
    const v = ($('#geminiKey').value || '').trim();
    if (!v) { toast('ألصق المفتاح أولًا.'); return; }
    try {
      settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gemini_key: v }) });
      $('#geminiKey').value = '';
      $('#keyHint').textContent = 'المفتاح محفوظ داخل جهازك. اختر «شارون» ثم «اسمع عيّنة» للتجربة.';
      toast('حُفظ المفتاح.');
    } catch (e) { toast('تعذّر حفظ المفتاح.'); }
  };
  document.querySelectorAll('.voice').forEach((b) => {
    b.onclick = async () => {
      document.querySelectorAll('.voice').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voice: b.dataset.voice }) });
      speak('أهلًا يا حمدي. أنا سَراب.', b.dataset.voice);
    };
  });
  document.querySelectorAll('[data-wake]').forEach((b) => {
    b.onclick = async () => {
      document.querySelectorAll('[data-wake]').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wake_mode: b.dataset.wake }) });
      buildWake(settings.wake_variants, settings.wake_mode);
  $('#nameInput').value = settings.assistant_name || 'سَراب';
  nameHint();
      toast(b.dataset.wake === 'phrase' ? 'صارت كلمة التنبيه: «يا سَراب».' : 'صارت كلمة التنبيه: «سَراب».');
    };
  });
  $('#nameInput').oninput = nameHint;
  $('#btnSaveName').onclick = async () => {
    const name = ($('#nameInput').value || '').trim();
    if (!name) { toast('اكتب اسمًا أولًا.'); return; }
    settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assistant_name: name }) });
    buildWake(settings.wake_variants, settings.wake_mode);
    const b = document.querySelector('.brand-ar');
    if (b) b.textContent = settings.assistant_name;
    document.title = settings.assistant_name + ' AI';
    toast('تم تغيير الاسم إلى «' + settings.assistant_name + '».');
  };
  $('#speed').oninput = saveTuning;
  $('#pitch').oninput = saveTuning;
  $('#btnSample').onclick = playSample;
  $('#continuous').onchange = async (e) => {
    settings = await api('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ continuous: e.target.checked }) });
  };
  $('#composer').onsubmit = (e) => {
    e.preventDefault();
    const v = $('#input').value;
    $('#input').value = '';
    send(v, true);
  };
  $('#micBtn').onclick = async () => {
    await ensureStream();
    if (recording) { stopRec(); return; }
    forced = true;
    startRec();
  };
  const chips = $('#chips');
  CHIPS.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'chip'; b.textContent = c;
    b.onclick = () => send(c, true);
    chips.appendChild(b);
  });
  setInterval(async () => {
    try {
      const { due } = await api('/api/reminders/due');
      for (const r of due) {
        window.sarab.notify('تذكير من سَراب', r.text);
        addLog('bot', 'تذكير: ' + r.text);
        speak('تذكير: ' + r.text);
      }
    } catch (e) {}
  }, 15000);
}

/* ---------- reel (scripted demo run) ---------- */
async function reel() {
  const steps = [
    'يا سَراب',
    'افتح الحاسبة',
    'شغّل الفصل الأول من رواية وادي السراج',
    'ابحث في رواياتي عن الأمل',
    'ذكّرني بعد عشر دقائق أن أشرب الماء',
    'اقرأ صفحة ١ من القرآن',
  ];
  await new Promise((r) => setTimeout(r, 1200));
  for (const t of steps) {
    heardEl.textContent = '«' + t + '»';
    await new Promise((r) => setTimeout(r, 1000));
    await send(t, true);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/* ---------- demo (for screenshots) ---------- */
async function demo() {
  addLog('user', 'شغّل الفصل الأول من رواية وادي السراج');
  addLog('bot', 'أشغّل «وادي السراج» — الفصل الأول: المدينة التي لا تنام.');
  addLog('user', 'ابحث في رواياتي عن الأمل');
  addLog('bot', 'وجدت ٦ نتائج، أوّلها في «إثار والكتاب الذي غنّى» — الفصل ٢١.',
    '<div class="hit"><b>إثار والكتاب الذي غنّى</b> — فصل ٢١<br>…وكان الأمل آخر ما يبقى في صندوق مُغلق، يفتحه من لا يعرف الخوف…</div>');
  addLog('user', 'اقرأ صفحة ١ من القرآن');
  addLog('bot', 'صفحة ١ من المصحف، سورة الفاتحة.',
    '<div class="ayah">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ﴿١﴾ ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ ﴿٢﴾ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ﴿٣﴾ مَٰلِكِ يَوْمِ ٱلدِّينِ ﴿٤﴾</div>');
}

(async function boot() {
  wire();
  const params = new URLSearchParams(location.search);
  const state = params.get('state');
  console.log('BOOT state=' + state + ' search=' + location.search);
  try {
    await loadSettings();
    if (settings.stt && settings.stt.state !== 'ready') pollModel();
  } catch (e) {
    console.log('SETTINGS FAILED ' + e.message);
    addLog('bot', 'الخدمة الداخلية لسه بتفتح… استنى ثانية وحاول تاني.');
  }
  if (state === 'reel') { await reel(); return; }
  if (state === 'demo') { await demo(); return; }
  if (state === 'settings') { openSettings(); return; }
  if (state === 'onboard') { $('#onboardModal').hidden = false; return; }
  if (!settings.first_run_done) $('#onboardModal').hidden = false;
  addLog('bot', 'أهلًا يا حمدي. أنا سَراب — قل «يا سَراب» وأنا أسمعك، أو اكتب أمرك في الأسفل.');
  try { await ensureStream(); } catch (e) { toast('أحتاج إذن الميكروفون من ويندوز.'); }
})();
