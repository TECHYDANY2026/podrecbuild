const $ = id => document.getElementById(id);
const T = window.__TAURI__ || {};
const invoke = (cmd, args) => (T.core ? T.core.invoke(cmd, args) : Promise.resolve());
const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
const canScreen = !isMobile && !!navigator.mediaDevices?.getDisplayMedia;
const NATIVE = canScreen && !!T.core;                 // desktop: capture natively, no system picker
const isLinux = !isMobile && /Linux/i.test(navigator.platform);
let nativeBroken = false;                             // if native capture fails once, fall back to the system picker
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- icons (inline SVG so nothing needs downloading) ----
const ICONS = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  cam: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10l5-3v10l-5-3"/>',
  taps: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0 0V8.5a1.5 1.5 0 0 1 3 0V11m0 0v-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.7-2.3L4 15.5a1.6 1.6 0 0 1 2.4-2L9 15"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  window: '<path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16"/><rect x="8" y="8" width="8" height="8" rx="1.5" stroke-dasharray="2.5 2.5"/>',
  region: '<rect x="3" y="3" width="14" height="14" rx="2" stroke-dasharray="3 3"/><path d="M12 12l8 3.2-3.4 1.2-1.2 3.4z" fill="currentColor"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H8l1.2-2h5.6L16 6h1.5A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
  play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5M12 2.5v3"/>',
  sCircle: '<circle cx="12" cy="12" r="6.5"/>', sSquare: '<rect x="5.5" y="5.5" width="13" height="13"/>', sRound: '<rect x="5.5" y="5.5" width="13" height="13" rx="4.5"/>'
};
document.querySelectorAll('[data-i]').forEach(e => e.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[e.dataset.i]}</svg>`);

// ---- settings (remembered between launches) ----
const st = { target: 'screen', mic: true, cam: false, taps: false, sys: false, shape: 'circle', timer: 0, fmt: 'mp4', preview: true };
try { Object.assign(st, JSON.parse(localStorage.getItem('podrec') || '{}')); } catch {}
st.cam = false; // the camera has to be switched on again each launch
const save = () => { try { localStorage.setItem('podrec', JSON.stringify(st)); } catch {} };

let camStream, micStream, screenStream, recorder, chunks = [], drawTimer, tick, startT, pausedAcc = 0, pauseT, last = null;
let ripples = [], monInfo = null, unTap = null;
const status = t => $('status').textContent = t;
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const setMode = m => { if (!isMobile) invoke('set_mode', { mode: m }); };
const fail = msg => { status(msg); setMode('full'); };
const cancelled = e => e && (e.name === 'NotAllowedError' || e.name === 'AbortError');
const isRec = () => recorder && recorder.state !== 'inactive';

T.event?.listen('mode', e => document.body.classList.toggle('bar', e.payload === 'bar'));
T.event?.listen('stop-recording', () => stopRec());

// ---- paint the controls from state ----
function paint() {
  for (const [row, sw, key] of [['rMic', 'swMic', 'mic'], ['rCam', 'swCam', 'cam'], ['rTaps', 'swTaps', 'taps'], ['rSys', 'swSys', 'sys']]) {
    $(sw).checked = st[key]; $(row).classList.toggle('on', st[key]);
  }
  $('tWindow').classList.toggle('on', st.target === 'window'); $('tRegion').classList.toggle('on', st.target === 'region');
  document.querySelectorAll('[data-shape]').forEach(b => b.classList.toggle('on', b.dataset.shape === st.shape));
  $('cam').className = st.shape;
  $('tbadge').textContent = st.timer ? st.timer + 's' : '';
  $('fmt').value = st.fmt; $('swPrev').checked = st.preview; $('tsel').value = String(st.timer);
  if (!isRec()) $('recLbl').textContent = !canScreen ? 'RECORD CAMERA' : st.target === 'window' ? 'CAPTURE WINDOW' : st.target === 'region' ? 'CAPTURE REGION' : 'CAPTURE SCREEN';
}
for (const [sw, key] of [['swMic', 'mic'], ['swTaps', 'taps'], ['swSys', 'sys']]) $(sw).onchange = e => { st[key] = e.target.checked; paint(); save(); };
$('swCam').onchange = async e => {
  if (e.target.checked) {
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      $('cam').srcObject = camStream; $('cam').style.display = 'block'; st.cam = true; }
    catch { st.cam = false; status('Camera unavailable / permission denied.'); }
  } else { camStream?.getTracks().forEach(t => t.stop()); camStream = null; $('cam').style.display = 'none'; st.cam = false; }
  paint();
};
$('tWindow').onclick = () => { st.target = st.target === 'window' ? 'screen' : 'window'; paint(); save(); };
$('tRegion').onclick = () => { st.target = st.target === 'region' ? 'screen' : 'region'; paint(); save(); };
document.querySelectorAll('[data-shape]').forEach(b => b.onclick = () => { st.shape = b.dataset.shape; paint(); save(); });
$('timerBtn').onclick = () => { const o = [0, 3, 5, 10]; st.timer = o[(o.indexOf(st.timer) + 1) % o.length]; paint(); save(); };
$('gear').onclick = () => $('settings').style.display = 'flex';
$('done').onclick = () => $('settings').style.display = 'none';
$('fmt').onchange = e => { st.fmt = e.target.value; save(); };
$('swPrev').onchange = e => { st.preview = e.target.checked; save(); };
$('tsel').onchange = e => { st.timer = +e.target.value; paint(); save(); };
$('eye').onclick = () => setMode('full');

if (!canScreen) for (const id of ['rTaps', 'rSys', 'tWindow', 'tRegion']) $(id).classList.add('na');
if (!canScreen) { $('shot').disabled = true; $('shot').classList.add('na'); $('empty').textContent = 'Screen capture isn\'t available on this device — camera + mic recording only.'; }
if (isMobile) { $('desk').style.display = 'none'; $('keyHint').style.display = 'none'; $('bClose').style.visibility = 'hidden'; }
$('hide').onclick = () => invoke('hide_window');
$('bClose').onclick = () => invoke('hide_window');
$('quit').onclick = () => invoke('quit');
$('pin').onchange = e => invoke('set_pin', { v: e.target.checked });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !isMobile && !isRec()) invoke('hide_window'); });
paint();

// ---- native capture (no system picker) ----
const useNative = () => NATIVE && !nativeBroken && !st.sys;
const grab = (src, o = {}) => invoke('capture_frame', { kind: src.kind, id: src.id, crop: src.crop || null, format: o.format || 'jpeg', quality: o.quality || 85, maxW: o.maxW || null, cursor: !!o.cursor });
const blobUrl = (buf, type) => URL.createObjectURL(new Blob([buf], { type }));

function pickWindow(wins) { // our own window chooser (replaces the system picker)
  return new Promise(resolve => {
    const p = $('picker'), grid = $('pGrid'); grid.innerHTML = ''; p.style.display = 'flex';
    let done = false; const finish = v => { if (done) return; done = true; p.style.display = 'none'; document.removeEventListener('keydown', esc); resolve(v); };
    const esc = e => { if (e.key === 'Escape') finish(null); };
    document.addEventListener('keydown', esc); $('pCancel').onclick = () => finish(null);
    if (!wins.length) { grid.innerHTML = '<p class="hint">No windows found (minimized windows aren\'t listed).</p>'; return; }
    wins.forEach(w => {
      const b = document.createElement('button'); b.className = 'tile'; b.innerHTML = '<img alt=""><span class="t"></span><span class="hint"></span>';
      b.querySelector('.t').textContent = w.name; b.querySelector('.hint').textContent = w.app; b.onclick = () => finish(w); grid.appendChild(b);
    });
    (async () => { for (let i = 0; i < wins.length && !done; i++) { try {
      grid.children[i].querySelector('img').src = blobUrl(await grab({ kind: 'window', id: wins[i].id }, { quality: 60, maxW: 240 }), 'image/jpeg'); } catch {} } })();
  });
}
// Decides what to capture: a screen, a window or a region. Returns { kind, id, crop } or null if cancelled.
async function resolveSource() {
  const list = await invoke('list_sources');
  const mons = list.filter(s => s.kind === 'monitor'); if (!mons.length) throw new Error('No screen found.');
  const mi = await invoke('monitor_info'); // the screen the bar is on
  let mon = mons.find(m => m.primary) || mons[0];
  if (mi) mon = mons.reduce((a, b) => (Math.abs(a.x - mi[0]) + Math.abs(a.y - mi[1])) <= (Math.abs(b.x - mi[0]) + Math.abs(b.y - mi[1])) ? a : b);
  if (st.target === 'window') { const w = await pickWindow(list.filter(s => s.kind === 'window')); return w ? { kind: 'window', id: w.id, crop: null } : null; }
  let crop = null;
  if (st.target === 'region') { crop = await pickRegion(); if (!crop) return null; await sleep(250); }
  return { kind: 'monitor', id: mon.id, crop };
}

// ---- capture helpers ----
function pickRegion() { // transparent full-screen window where the user drags a box -> [fx,fy,fw,fh] or null
  return new Promise(async resolve => {
    const un = []; const done = v => { un.forEach(f => f()); resolve(v); };
    un.push(await T.event.listen('region-selected', e => done(e.payload)));
    un.push(await T.event.listen('region-cancelled', () => done(null)));
    try { await invoke('open_region_selector'); } catch (e) { status('Could not open selector: ' + e); done(null); }
  });
}
async function acquire() {
  let crop = null;
  if (st.target === 'region') { crop = await pickRegion(); if (!crop) return null; await sleep(250); }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, displaySurface: st.target === 'window' ? 'window' : 'monitor' }, audio: st.sys });
    return { stream, crop };
  } catch (e) { if (cancelled(e)) return null; throw e; }
}
const makeVideo = async stream => {
  const v = document.createElement('video'); v.srcObject = stream; v.muted = true;
  await v.play(); if (!v.videoWidth) await new Promise(r => v.onloadedmetadata = r); return v;
};
function cropRect(v, crop) {
  const W = v.videoWidth, H = v.videoHeight;
  if (!crop) return { sx: 0, sy: 0, sw: W, sh: H };
  const [fx, fy, fw, fh] = crop;
  const sx = Math.max(0, Math.round(fx * W)), sy = Math.max(0, Math.round(fy * H));
  return { sx, sy, sw: Math.max(2, Math.min(W - sx, Math.round(fw * W))), sh: Math.max(2, Math.min(H - sy, Math.round(fh * H))) };
}
async function countdown() {
  for (let n = st.timer; n > 0; n--) { $('count').textContent = n; $('count').style.display = 'flex'; await sleep(1000); }
  $('count').style.display = 'none';
}
function show(blob, type, name) {
  last = { blob, name };
  const url = URL.createObjectURL(blob), stage = $('stage');
  stage.querySelectorAll('img,video.play,#empty').forEach(n => n.remove());
  const el = document.createElement(type === 'image' ? 'img' : 'video');
  if (type === 'video') { el.controls = true; el.className = 'play'; }
  el.src = url; stage.prepend(el);
  $('dl').disabled = false; $('copy').disabled = type !== 'image'; $('eye').disabled = false;
  if (type === 'image') thumb(url);
}
function thumb(url) { $('eye').style.backgroundImage = `url(${url})`; $('eye').classList.add('thumb'); }
function clipShape(g, x, y, d) {
  g.beginPath();
  if (st.shape === 'circle') g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  else if (st.shape === 'rounded' && g.roundRect) g.roundRect(x, y, d, d, d * 0.22);
  else g.rect(x, y, d, d);
  g.clip();
}

// ---- screenshot ----
async function screenshotNative() {
  const src = await resolveSource(); if (!src) return;
  await countdown();
  const wasBar = document.body.classList.contains('bar');
  if (isLinux) { await invoke('hide_window'); await sleep(300); } // Linux can't hide our window from captures
  let buf;
  try { buf = await grab(src, { format: 'png' }); } finally { if (isLinux) setMode(wasBar ? 'bar' : 'full'); }
  show(new Blob([buf], { type: 'image/png' }), 'image', `podrec-screenshot-${stamp()}.png`);
  status('Screenshot captured.'); if (st.preview) setMode('full');
}
async function screenshotLegacy() {
  const a = await acquire(); if (!a) return;
  const v = await makeVideo(a.stream); await countdown(); await sleep(200);
  const r = cropRect(v, a.crop);
  const c = document.createElement('canvas'); c.width = r.sw; c.height = r.sh;
  c.getContext('2d').drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);
  a.stream.getTracks().forEach(t => t.stop());
  c.toBlob(b => { show(b, 'image', `podrec-screenshot-${stamp()}.png`); status('Screenshot captured.'); if (st.preview) setMode('full'); }, 'image/png');
}
$('shot').onclick = async () => {
  try {
    if (useNative()) {
      try { return await screenshotNative(); }
      catch (e) { nativeBroken = true; status('Native capture unavailable here (' + (e.message || e) + ') — using the system picker.'); }
    }
    await screenshotLegacy();
  } catch (e) { $('count').style.display = 'none'; fail('Screenshot failed: ' + (e.message || e)); }
};

// ---- recording ----
const MP4 = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
const WEBM = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const supported = m => MediaRecorder.isTypeSupported(m);
function pickMime() {
  if (st.fmt === 'mp4') { const m = MP4.find(supported); if (m) return m; status('MP4 recording isn\'t supported by this system webview — using WebM.'); }
  return WEBM.find(supported);
}
function ui() {
  const rec = isRec(), paused = rec && recorder.state === 'paused';
  document.body.classList.toggle('recording', !!rec);
  $('pause').disabled = !rec || paused; $('resume').disabled = !paused; $('stop').disabled = !rec; $('rec').disabled = !!rec;
}
async function startTaps() {
  if (!(st.taps && canScreen && st.target !== 'window')) return;
  monInfo = await invoke('monitor_info');
  unTap = await T.event.listen('tap', e => { const [x, y, b] = e.payload; ripples.push({ x, y, b, t: performance.now() }); });
  await invoke('set_taps', { v: true });
}
async function stopTaps() { await invoke('set_taps', { v: false }); unTap?.(); unTap = null; ripples = []; }

let pumping = false, latest = null;
async function pump(src) { // keeps fetching the newest frame from the native side while recording
  pumping = true;
  while (pumping) {
    try { const bmp = await createImageBitmap(new Blob([await grab(src, { quality: 82, cursor: true })], { type: 'image/jpeg' })); latest?.close?.(); latest = bmp; }
    catch (e) { pumping = false; status('Capture stopped: ' + (e.message || e)); stopRec(); }
  }
}
$('rec').onclick = async () => {
  try {
    let v, crop = null, native = false, src = null, first = null;
    if (canScreen) {
      if (useNative()) {
        try {
          src = await resolveSource(); if (!src) return;
          first = await createImageBitmap(new Blob([await grab(src, { quality: 85, cursor: true })], { type: 'image/jpeg' })); native = true;
        } catch (e) { nativeBroken = true; status('Native capture unavailable here (' + (e.message || e) + ') — using the system picker.'); }
      }
      if (!native) { const a = await acquire(); if (!a) return; screenStream = a.stream; crop = a.crop; v = await makeVideo(screenStream); }
    } else {
      if (!camStream) { $('swCam').checked = true; await $('swCam').onchange({ target: $('swCam') }); if (!camStream) return; }
      v = $('cam'); if (!v.videoWidth) await new Promise(r => v.onloadedmetadata = r);
    }
    await countdown();
    const r = native ? null : cropRect(v, crop);
    const cw = (native ? first.width : r.sw) & ~1, ch = (native ? first.height : r.sh) & ~1;
    const cf = (native ? src.crop : crop) || [0, 0, 1, 1], tapsOk = st.taps && canScreen && st.target !== 'window';
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d'), cv = $('cam'), d = Math.round(ch * 0.22), m = Math.round(ch * 0.03);
    drawTimer = setInterval(() => {
      if (native) { if (latest) g.drawImage(latest, 0, 0, cw, ch); } else g.drawImage(v, r.sx, r.sy, cw, ch, 0, 0, cw, ch);
      if (tapsOk && ripples.length && monInfo) { // "show taps": ripple where the mouse was clicked
        const now = performance.now(); ripples = ripples.filter(p => now - p.t < 650);
        const [mx, my, mw, mh] = monInfo;
        for (const p of ripples) {
          const a = (now - p.t) / 650, vx = ((p.x - mx) / mw - cf[0]) / cf[2] * cw, vy = ((p.y - my) / mh - cf[1]) / cf[3] * ch;
          g.beginPath(); g.arc(vx, vy, 12 + 34 * a, 0, Math.PI * 2);
          g.fillStyle = `rgba(255,196,40,${0.35 * (1 - a)})`; g.fill(); g.lineWidth = 3; g.strokeStyle = `rgba(255,150,0,${1 - a})`; g.stroke();
        }
      }
      if (canScreen && camStream && cv.videoWidth) { // webcam bubble, bottom-left, in the chosen shape
        const s = Math.min(cv.videoWidth, cv.videoHeight), x = m, y = ch - d - m;
        g.save(); clipShape(g, x, y, d); g.translate(x + d, y); g.scale(-1, 1);
        g.drawImage(cv, (cv.videoWidth - s) / 2, (cv.videoHeight - s) / 2, s, s, 0, 0, d, d); g.restore();
      }
    }, 33);
    if (native) { latest = first; pump(src); }
    setTimeout(() => { if (isRec() && !last) { try { thumb(c.toDataURL('image/jpeg', 0.5)); } catch {} } }, 900);

    const ac = new AudioContext(), dest = ac.createMediaStreamDestination(); let hasAudio = false;
    if (st.mic) {
      try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        ac.createMediaStreamSource(micStream).connect(dest); hasAudio = true; } catch { status('Mic unavailable.'); }
    }
    if (screenStream?.getAudioTracks().length) { ac.createMediaStreamSource(new MediaStream(screenStream.getAudioTracks())).connect(dest); hasAudio = true; }

    const out = c.captureStream(30);
    if (hasAudio) dest.stream.getAudioTracks().forEach(t => out.addTrack(t));
    const mime = pickMime();
    recorder = new MediaRecorder(out, { mimeType: mime, videoBitsPerSecond: 8_000_000 }); chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      pumping = false; clearInterval(drawTimer); clearInterval(tick); ac.close(); await stopTaps();
      screenStream?.getTracks().forEach(t => t.stop()); micStream?.getTracks().forEach(t => t.stop());
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      show(new Blob(chunks, { type: mime.split(';')[0] }), 'video', `podrec-${stamp()}.${ext}`);
      ui(); paint(); invoke('set_recording', { v: false });
      status(`Recording ready (${ext.toUpperCase()}) — play it, then download.`);
      if (st.preview) setMode('full');
    };
    screenStream?.getVideoTracks()[0].addEventListener('ended', stopRec);
    recorder.start(1000); startT = Date.now(); pausedAcc = 0;
    tick = setInterval(() => {
      const s = Math.floor(((recorder.state === 'paused' ? pauseT : Date.now()) - startT - pausedAcc) / 1000);
      $('recLbl').textContent = (recorder.state === 'paused' ? 'PAUSED ' : 'RECORDING ') + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    }, 250);
    await startTaps(); ui(); invoke('set_recording', { v: true });
    status('Recording… press Shift+Ctrl+X or Stop to finish.');
  } catch (e) { pumping = false; clearInterval(drawTimer); $('count').style.display = 'none'; screenStream?.getTracks().forEach(t => t.stop()); ui(); fail('Could not start: ' + (e.message || e)); }
};
$('pause').onclick = () => { recorder.pause(); pauseT = Date.now(); ui(); };
$('resume').onclick = () => { recorder.resume(); pausedAcc += Date.now() - pauseT; ui(); };
$('stop').onclick = () => stopRec();
function stopRec() { if (isRec()) recorder.stop(); }

// ---- save / copy ----
$('dl').onclick = async () => {
  if (!last) return;
  const { blob, name } = last;
  try {
    if (T.dialog && T.fs && !isMobile) { // native "Save as" on desktop
      const ext = name.split('.').pop();
      const path = await T.dialog.save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!path) return;
      await T.fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
      return status('Saved to ' + path);
    }
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { status('Save failed: ' + (e.message || e)); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': last.blob })]); status('Copied to clipboard.'); }
  catch { status('Copy failed — use Download.'); }
};
