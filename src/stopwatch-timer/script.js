/* ==========================================================================
   CHRONEX — Professional Stopwatch
   Vanilla JS. Time source: performance.now(). UI updates: requestAnimationFrame.
   ========================================================================== */

'use strict';

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */

const $ = (id) => document.getElementById(id);

/** Pad an integer to two digits. */
const pad = (n) => String(n).padStart(2, '0');

/** Format ms -> HH:MM:SS:MS */
function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms));
  const millis = Math.floor((total % 1000) / 10); // centiseconds for display
  const secs = Math.floor(total / 1000) % 60;
  const mins = Math.floor(total / 60000) % 60;
  const hours = Math.floor(total / 3600000);
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}:${pad(millis)}`;
}

/** Safe date used inside filenames: 2026-12-10_14-05-33 */
function fileStamp(d = new Date()) {
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
  );
}

function humanDate(d = new Date()) {
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

/** Escape text for safe HTML insertion. */
function esc(str) {
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

/* --------------------------------------------------------------------------
   Sound engine (Web Audio, no assets required)
   -------------------------------------------------------------------------- */

const Sound = {
  ctx: null,
  enabled: true,

  ensureCtx() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },

  beep(frequency, duration, type = 'sine', volume = 0.16) {
    if (!this.enabled) return;
    try {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      /* audio unavailable — silently ignore */
    }
  },

  start()  { this.beep(660, 0.14, 'sine'); setTimeout(() => this.beep(880, 0.18, 'sine'), 110); },
  pause()  { this.beep(440, 0.16, 'sine'); },
  lap()    { this.beep(1200, 0.09, 'triangle', 0.12); },
  reset()  { this.beep(300, 0.18, 'sine', 0.1); },
};

/* --------------------------------------------------------------------------
   Storage (safe localStorage)
   -------------------------------------------------------------------------- */

const Storage = {
  prefix: 'chronex.',
  memory: new Map(),

  get(key, fallback) {
    try {
      const raw = localStorage.getItem(this.prefix + key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch {
      return this.memory.get(key) ?? fallback;
    }
  },

  set(key, value) {
    const raw = JSON.stringify(value);
    try {
      localStorage.setItem(this.prefix + key, raw);
    } catch {
      this.memory.set(key, value); // private mode / quota exceeded
    }
  },
};

/* --------------------------------------------------------------------------
   State
   -------------------------------------------------------------------------- */

const state = {
  running: false,
  startedAt: 0,     // performance.now() stamp when last (re)started
  accumulated: 0,   // ms accumulated before the current run
  laps: [],         // [{ n, lapMs, totalMs, at }]
  lapCounter: 0,
  mode: 'general',
  sortNewest: true,
  rafId: null,
};

const MODE_LABELS = {
  general: 'General Timer',
  sports: 'Sports Training',
  running: 'Running',
  gym: 'Gym Workout',
  study: 'Study Session',
};

/* --------------------------------------------------------------------------
   Core timer engine
   -------------------------------------------------------------------------- */

function elapsedMs() {
  return state.accumulated + (state.running ? performance.now() - state.startedAt : 0);
}

function currentLapMs() {
  if (!state.laps.length) return elapsedMs();
  const lastTotal = state.laps[0].totalMs; // laps[0] is the newest
  return elapsedMs() - lastTotal;
}

function tick() {
  renderTime();
  state.rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (state.rafId === null) state.rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

/* --------------------------------------------------------------------------
   Rendering
   -------------------------------------------------------------------------- */

const ui = {
  face: null, display: null, status: null,
  hh: null, mm: null, ss: null, ms: null,
  startPause: null, startPauseLabel: null, lapBtn: null, resetBtn: null, saveBtn: null,
  liveLaps: null, liveCurrentLap: null, liveBest: null, liveAvg: null,
  lapTbody: null, lapsEmpty: null, lapSummary: null,
  sumFastest: null, sumSlowest: null, sumAverage: null, sumTotal: null,
  sessionList: null, sessionsEmpty: null,
  dashSessions: null, dashTotalTime: null, dashTotalLaps: null, dashBest: null, dashBestMeta: null,
};

function cacheDom() {
  ui.face = document.querySelector('.timer-face');
  ui.display = $('timer-display');
  ui.status = $('timer-status');
  ui.hh = $('t-hh'); ui.mm = $('t-mm'); ui.ss = $('t-ss'); ui.ms = $('t-ms');
  ui.startPause = $('btn-start-pause');
  ui.startPauseLabel = $('start-pause-label');
  ui.lapBtn = $('btn-lap');
  ui.resetBtn = $('btn-reset');
  ui.saveBtn = $('btn-save-session');
  ui.liveLaps = $('live-laps');
  ui.liveCurrentLap = $('live-current-lap');
  ui.liveBest = $('live-best');
  ui.liveAvg = $('live-avg');
  ui.lapTbody = $('lap-tbody');
  ui.lapsEmpty = $('laps-empty');
  ui.sumFastest = $('sum-fastest');
  ui.sumSlowest = $('sum-slowest');
  ui.sumAverage = $('sum-average');
  ui.sumTotal = $('sum-total');
  ui.sessionList = $('session-list');
  ui.sessionsEmpty = $('sessions-empty');
  ui.dashSessions = $('dash-sessions');
  ui.dashTotalTime = $('dash-total-time');
  ui.dashTotalLaps = $('dash-total-laps');
  ui.dashBest = $('dash-best');
  ui.dashBestMeta = $('dash-best-meta');
}

function renderTime() {
  const e = elapsedMs();
  const clamped = Math.max(0, Math.floor(e));
  ui.hh.textContent = pad(Math.floor(clamped / 3600000));
  ui.mm.textContent = pad(Math.floor(clamped / 60000) % 60);
  ui.ss.textContent = pad(Math.floor(clamped / 1000) % 60);
  ui.ms.textContent = pad(Math.floor((clamped % 1000) / 10));

  if (state.laps.length) {
    ui.liveCurrentLap.textContent = formatTime(currentLapMs());
  }
}

function renderControls() {
  const { running, laps } = state;
  ui.face.classList.toggle('is-running', running);
  ui.startPause.classList.toggle('is-paused-state', running);
  ui.startPauseLabel.textContent = running ? 'Pause' : (state.accumulated > 0 ? 'Resume' : 'Start');
  ui.startPause.setAttribute('aria-label', running ? 'Pause stopwatch' : 'Start stopwatch');
  ui.lapBtn.disabled = !running;
  ui.resetBtn.disabled = !running && state.accumulated === 0 && laps.length === 0;
  ui.saveBtn.disabled = state.accumulated === 0 && !running;
  ui.status.textContent = running ? 'Running' : (state.accumulated > 0 ? 'Paused' : 'Ready');
  ui.status.setAttribute('aria-live', 'polite');
}

function lapStats(laps = state.laps) {
  const times = laps.map((l) => l.lapMs);
  const fastest = times.length ? Math.min(...times) : null;
  const slowest = times.length ? Math.max(...times) : null;
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
  return { fastest, slowest, avg };
}

function renderLapStats() {
  const { fastest, slowest, avg } = lapStats();
  ui.sumFastest.textContent = fastest === null ? '—' : formatTime(fastest);
  ui.sumSlowest.textContent = slowest === null ? '—' : formatTime(slowest);
  ui.sumAverage.textContent = avg === null ? '—' : formatTime(avg);
  ui.sumTotal.textContent = formatTime(elapsedMs());

  ui.liveLaps.textContent = String(state.laps.length);
  ui.liveBest.textContent = fastest === null ? '—' : formatTime(fastest);
  ui.liveAvg.textContent = avg === null ? '—' : formatTime(avg);
  if (!state.laps.length) ui.liveCurrentLap.textContent = formatTime(0);
}

function renderLaps() {
  ui.lapTbody.innerHTML = '';
  const has = state.laps.length > 0;
  ui.lapsEmpty.classList.toggle('is-visible', !has);
  $('btn-clear-laps').disabled = !has;
  if (!has) { renderLapStats(); return; }

  const { fastest, slowest } = lapStats();
  const isTie = fastest === slowest;
  const ordered = state.sortNewest ? state.laps : [...state.laps].slice().reverse();
  const avg = lapStats().avg;

  const frag = document.createDocumentFragment();
  for (const lap of ordered) {
    const tr = document.createElement('tr');
    if (!isTie) {
      if (lap.lapMs === fastest) tr.classList.add('is-fastest');
      if (lap.lapMs === slowest) tr.classList.add('is-slowest');
    }

    const delta = avg ? lap.lapMs - avg : 0;
    const deltaTxt = avg
      ? `${delta >= 0 ? '+' : '−'}${formatTime(Math.abs(delta))}`
      : '';

    const badge = !isTie && lap.lapMs === fastest
      ? '<span class="badge badge-fast">Fastest</span>'
      : (!isTie && lap.lapMs === slowest
        ? '<span class="badge badge-slow">Slowest</span>'
        : `<span class="delta">${deltaTxt}</span>`);

    tr.innerHTML = `
      <td class="num lap-no">#${lap.n}</td>
      <td class="num lap-time-cell">${formatTime(lap.lapMs)}</td>
      <td class="num">${formatTime(lap.totalMs)}</td>
      <td>${badge}</td>
      <td><button type="button" class="lap-del" data-lap="${lap.n}" aria-label="Delete lap ${lap.n}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>
      </button></td>`;
    frag.appendChild(tr);
  }
  ui.lapTbody.appendChild(frag);
  renderLapStats();
}

/* --------------------------------------------------------------------------
   Sessions (localStorage)
   -------------------------------------------------------------------------- */

function getSessions() {
  return Storage.get('sessions', []);
}

function setSessions(sessions) {
  Storage.set('sessions', sessions);
}

function saveSession() {
  if (elapsedMs() <= 0 && state.laps.length === 0) {
    toast('Nothing to save yet — start the timer first.', true);
    return;
  }
  const nameInput = $('input-session-name');
  const actInput = $('input-activity');
  const notesInput = $('input-notes');

  const session = {
    id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: (nameInput.value || '').trim() || `${MODE_LABELS[state.mode]} session`,
    activity: (actInput.value || '').trim(),
    notes: (notesInput.value || '').trim(),
    mode: state.mode,
    modeLabel: MODE_LABELS[state.mode],
    totalMs: elapsedMs(),
    laps: state.laps.map((l) => ({ n: l.n, lapMs: l.lapMs, totalMs: l.totalMs })),
    savedAt: new Date().toISOString(),
  };

  const sessions = getSessions();
  sessions.unshift(session);
  setSessions(sessions);
  renderDashboard();
  toast('Session saved');
  Sound.beep(880, 0.2, 'sine', 0.1);
  return session;
}

function restoreSession(session) {
  state.laps = session.laps.map((l) => ({ ...l }));
  state.lapCounter = state.laps.length ? Math.max(...state.laps.map((l) => l.n)) : 0;
  state.accumulated = session.totalMs;
  state.running = false;
  state.startedAt = 0;
  if (MODE_LABELS[session.mode]) setMode(session.mode, false);
  $('input-session-name').value = session.name || '';
  $('input-activity').value = session.activity || '';
  $('input-notes').value = session.notes || '';
  renderTime();
  renderLaps();
  renderControls();
  toast('Session restored — resume or reset the timer');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteSession(id) {
  setSessions(getSessions().filter((s) => s.id !== id));
  renderDashboard();
  toast('Session deleted');
}

function renderDashboard() {
  const sessions = getSessions();
  ui.dashSessions.textContent = String(sessions.length);

  const totalMs = sessions.reduce((sum, s) => sum + (s.totalMs || 0), 0);
  ui.dashTotalTime.textContent = formatTime(totalMs);

  const totalLaps = sessions.reduce((sum, s) => sum + ((s.laps && s.laps.length) || 0), 0);
  ui.dashTotalLaps.textContent = String(totalLaps);

  let best = null;
  let bestMeta = 'No laps recorded yet';
  for (const s of sessions) {
    for (const l of s.laps || []) {
      if (best === null || l.lapMs < best) {
        best = l.lapMs;
        bestMeta = `${s.name}`;
      }
    }
  }
  ui.dashBest.textContent = best === null ? '—' : formatTime(best);
  ui.dashBestMeta.textContent = bestMeta;

  // Session list
  ui.sessionList.innerHTML = '';
  const has = sessions.length > 0;
  ui.sessionsEmpty.classList.toggle('is-visible', !has);
  if (!has) return;

  const frag = document.createDocumentFragment();
  for (const s of sessions.slice(0, 30)) {
    const card = document.createElement('article');
    card.className = 'session-card';
    const dateTxt = humanDate(new Date(s.savedAt));
    const lapCount = (s.laps && s.laps.length) || 0;
    card.innerHTML = `
      <div class="session-info">
        <div class="session-title">${esc(s.name)}</div>
        <div class="session-sub">${esc(s.modeLabel || MODE_LABELS[s.mode] || 'Session')}${s.activity ? ' · ' + esc(s.activity) : ''} · ${dateTxt} · ${lapCount} lap${lapCount === 1 ? '' : 's'}</div>
      </div>
      <div class="session-time">${formatTime(s.totalMs || 0)}</div>
      <div class="session-actions">
        <button type="button" class="icon-btn act-view" data-id="${s.id}" aria-label="View session details" title="View details">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
        </button>
        <button type="button" class="icon-btn act-restore" data-id="${s.id}" aria-label="Restore session to timer" title="Restore">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
        </button>
        <button type="button" class="icon-btn act-delete" data-id="${s.id}" aria-label="Delete session" title="Delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /></svg>
        </button>
      </div>`;
    frag.appendChild(card);
  }
  ui.sessionList.appendChild(frag);
}

/* --------------------------------------------------------------------------
   Toasts
   -------------------------------------------------------------------------- */

function toast(message, isError = false) {
  const region = $('toast-region');
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' toast-error' : '');
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-out');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 400); // safety net
  }, 2600);
}

/* --------------------------------------------------------------------------
   Actions
   -------------------------------------------------------------------------- */

function startTimer() {
  if (state.running) return;
  state.running = true;
  state.startedAt = performance.now();
  Sound.start();
  renderControls();
  startLoop();
}

function pauseTimer() {
  if (!state.running) return;
  state.accumulated += performance.now() - state.startedAt;
  state.running = false;
  Sound.pause();
  renderControls();
  renderTime();
  renderLapStats();
}

function resetTimer() {
  state.running = false;
  state.accumulated = 0;
  state.startedAt = 0;
  state.laps = [];
  state.lapCounter = 0;
  Sound.reset();
  renderTime();
  renderLaps();
  renderControls();
}

function recordLap() {
  if (!state.running) return;
  const total = elapsedMs();
  const lapMs = total - (state.laps.length ? state.laps[0].totalMs : 0);
  state.lapCounter += 1;
  state.laps.unshift({ n: state.lapCounter, lapMs, totalMs: total, at: Date.now() });
  Sound.lap();
  renderLaps();
}

function setMode(mode, announce = true) {
  if (!MODE_LABELS[mode]) return;
  state.mode = mode;
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  if (announce) toast(`Mode: ${MODE_LABELS[mode]}`);
  Storage.set('mode', mode);
}

/* --------------------------------------------------------------------------
   Modals (with focus management, Escape to close)
   -------------------------------------------------------------------------- */

const Modals = {
  open(backdrop) {
    backdrop.hidden = false;
    const focusable = backdrop.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (focusable) focusable.focus();
  },
  close(backdrop) {
    backdrop.hidden = true;
  },
  closeAll() {
    document.querySelectorAll('.modal-backdrop:not([hidden])').forEach((m) => { m.hidden = true; });
  },
  anyOpen() {
    return Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
  },
};

function showConfirm(message, onOk, okLabel = 'Yes, clear') {
  $('confirm-message').textContent = message;
  $('confirm-ok').textContent = okLabel;
  const backdrop = $('modal-confirm');
  const okBtn = $('confirm-ok');

  const handler = () => {
    cleanup();
    Modals.close(backdrop);
    onOk();
  };
  const cancelHandler = () => { cleanup(); Modals.close(backdrop); };
  const keyHandler = (e) => {
    if (e.key === 'Escape') { cleanup(); Modals.close(backdrop); }
  };
  function cleanup() {
    okBtn.removeEventListener('click', handler);
    $('confirm-cancel').removeEventListener('click', cancelHandler);
    backdrop.removeEventListener('keydown', keyHandler);
  }
  okBtn.addEventListener('click', handler, { once: true });
  $('confirm-cancel').addEventListener('click', cancelHandler, { once: true });
  backdrop.addEventListener('keydown', keyHandler);
  Modals.open(backdrop);
}

/* --------------------------------------------------------------------------
   Exports
   -------------------------------------------------------------------------- */

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildReportData() {
  const { fastest, slowest, avg } = lapStats();
  return {
    project: 'CHRONEX — Professional Stopwatch',
    generatedAt: new Date().toISOString(),
    generatedAtDisplay: humanDate(),
    mode: MODE_LABELS[state.mode],
    sessionName: ($('input-session-name').value || '').trim() || 'Untitled session',
    activity: ($('input-activity').value || '').trim(),
    notes: ($('input-notes').value || '').trim(),
    totalDurationMs: elapsedMs(),
    totalLaps: state.laps.length,
    fastestLapMs: fastest,
    slowestLapMs: slowest,
    averageLapMs: avg,
    laps: [...state.laps].reverse().map((l) => ({
      lap: l.n,
      lapDuration: formatTime(l.lapMs),
      lapDurationMs: l.lapMs,
      totalElapsed: formatTime(l.totalMs),
      totalElapsedMs: l.totalMs,
    })),
  };
}

function exportCSV() {
  if (!state.laps.length) { toast('No laps to export yet.', true); return; }
  const data = buildReportData();
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    q('CHRONEX — Stopwatch Report'),
    q('Generated'), q(data.generatedAtDisplay),
    q('Mode'), q(data.mode),
    q('Session'), q(data.sessionName),
    q('Total duration'), q(formatTime(data.totalDurationMs)),
    q('Total laps'), q(data.totalLaps),
    q('Fastest lap'), q(fastest ? formatTime(data.fastestLapMs) : '—'),
    q('Slowest lap'), q(slowest ? formatTime(data.slowestLapMs) : '—'),
    q('Average lap'), q(avg ? formatTime(data.averageLapMs) : '—'),
    '',
    ['Lap', 'Lap duration', 'Total elapsed'].map(q).join(','),
    ...data.laps.map((l) => [l.lap, l.lapDuration, l.totalElapsed].map(q).join(',')),
  ];
  downloadBlob(lines.join('\r\n'), `chronex-laps_${fileStamp()}.csv`, 'text/csv;charset=utf-8');
  toast('CSV downloaded');
}

function exportTXT() {
  if (elapsedMs() <= 0 && !state.laps.length) { toast('Nothing to export yet.', true); return; }
  const d = buildReportData();
  const line = '='.repeat(46);
  const lines = [
    line,
    '  CHRONEX — STOPWATCH REPORT',
    line,
    `Project:      ${d.project}`,
    `Generated:    ${d.generatedAtDisplay}`,
    `Mode:         ${d.mode}`,
    `Session:      ${d.sessionName}`,
    d.activity ? `Activity:     ${d.activity}` : null,
    d.notes ? `Notes:        ${d.notes}` : null,
    '',
    `Total duration: ${formatTime(d.totalDurationMs)}`,
    `Total laps:     ${d.totalLaps}`,
    `Fastest lap:    ${d.fastestLapMs ? formatTime(d.fastestLapMs) : '—'}`,
    `Slowest lap:    ${d.slowestLapMs ? formatTime(d.slowestLapMs) : '—'}`,
    `Average lap:    ${d.averageLapMs ? formatTime(d.averageLapMs) : '—'}`,
    '',
    'LAP HISTORY',
    '-'.repeat(46),
    ...d.laps.map((l) => `Lap ${String(l.lap).padStart(3)}   ${l.lapDuration}   (total ${l.totalElapsed})`),
    line,
  ].filter((v) => v !== null);
  downloadBlob(lines.join('\n'), `chronex-report_${fileStamp()}.txt`, 'text/plain;charset=utf-8');
  toast('TXT report downloaded');
}

function exportJSON() {
  if (elapsedMs() <= 0 && !state.laps.length) { toast('Nothing to export yet.', true); return; }
  const data = buildReportData();
  downloadBlob(JSON.stringify(data, null, 2), `chronex-report_${fileStamp()}.json`, 'application/json');
  toast('JSON report downloaded');
}

function exportSessions() {
  const sessions = getSessions();
  if (!sessions.length) { toast('No saved sessions to export.', true); return; }
  const payload = {
    project: 'CHRONEX — saved sessions',
    exportedAt: new Date().toISOString(),
    count: sessions.length,
    sessions,
  };
  downloadBlob(JSON.stringify(payload, null, 2), `chronex-sessions_${fileStamp()}.json`, 'application/json');
  toast('All sessions exported');
}

function printReport() {
  if (elapsedMs() <= 0 && !state.laps.length) { toast('Nothing to print yet.', true); return; }
  const d = buildReportData();
  const rows = d.laps.map((l) =>
    `<tr><td>${l.lap}</td><td>${l.lapDuration}</td><td>${l.totalElapsed}</td></tr>`
  ).join('');
  const win = window.open('', '_blank', 'width=780,height=900');
  const safe = (v) => esc(v || '—');
  if (!win) {
    // Popup blocked — fall back to printing the current page
    toast('Pop-up blocked, printing current view', true);
    window.print();
    return;
  }
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>CHRONEX Report</title>
    <style>
      body { font-family: -apple-system, "Segoe UI", sans-serif; color:#111; margin:40px; }
      h1 { font-size:20px; letter-spacing:2px; } h2 { font-size:14px; margin-top:28px; }
      table { width:100%; border-collapse:collapse; margin-top:8px; font-size:13px; }
      th, td { text-align:left; padding:8px 10px; border-bottom:1px solid #ddd; }
      th { background:#f4f4f4; text-transform:uppercase; font-size:10px; letter-spacing:1px; }
      .meta { font-size:13px; line-height:1.8; margin-top:12px; }
      .kpis { display:flex; gap:24px; margin-top:12px; font-size:13px; }
      .kpis b { display:block; font-size:16px; }
    </style></head><body>
    <h1>CHRONEX — STOPWATCH REPORT</h1>
    <div class="meta">
      Project: ${safe(d.project)}<br>
      Generated: ${safe(d.generatedAtDisplay)}<br>
      Mode: ${safe(d.mode)}<br>
      Session: ${safe(d.sessionName)}${d.activity ? '<br>Activity: ' + safe(d.activity) : ''}${d.notes ? '<br>Notes: ' + safe(d.notes) : ''}
    </div>
    <div class="kpis">
      <span>Total<b>${formatTime(d.totalDurationMs)}</b></span>
      <span>Laps<b>${d.totalLaps}</b></span>
      <span>Fastest<b>${d.fastestLapMs ? formatTime(d.fastestLapMs) : '—'}</b></span>
      <span>Slowest<b>${d.slowestLapMs ? formatTime(d.slowestLapMs) : '—'}</b></span>
      <span>Average<b>${d.averageLapMs ? formatTime(d.averageLapMs) : '—'}</b></span>
    </div>
    <h2>Lap history</h2>
    <table><thead><tr><th>Lap</th><th>Lap duration</th><th>Total elapsed</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="3">No laps recorded</td></tr>'}</tbody></table>
    <script>window.onload = function () { window.print(); };</script>
    </body></html>`);
  win.document.close();
  toast('Print dialog opened — choose "Save as PDF"');
}

/* --------------------------------------------------------------------------
   Event wiring
   -------------------------------------------------------------------------- */

function wireEvents() {
  // Controls — bound once, delegated where lists are dynamic
  ui.startPause.addEventListener('click', () => (state.running ? pauseTimer() : startTimer()));
  ui.lapBtn.addEventListener('click', recordLap);
  ui.resetBtn.addEventListener('click', () => {
    if (state.laps.length > 0 || state.accumulated > 0) {
      showConfirm(
        state.laps.length
          ? `Reset the stopwatch and clear all ${state.laps.length} recorded lap(s)? This cannot be undone.`
          : 'Reset the stopwatch? The elapsed time will be cleared.',
        resetTimer,
        'Yes, reset'
      );
    }
  });
  ui.saveBtn.addEventListener('click', saveSession);

  // Mode tabs
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => setMode(tab.dataset.mode));
  });

  // Lap table (delegated: delete + sort)
  ui.lapTbody.addEventListener('click', (e) => {
    const del = e.target.closest('.lap-del');
    if (del) {
      const n = Number(del.dataset.lap);
      state.laps = state.laps.filter((l) => l.n !== n);
      renderLaps();
      toast(`Lap #${n} deleted`);
    }
  });

  $('btn-sort').addEventListener('click', () => {
    state.sortNewest = !state.sortNewest;
    $('btn-sort').textContent = state.sortNewest ? 'Newest first' : 'Oldest first';
    renderLaps();
  });

  $('btn-clear-laps').addEventListener('click', () => {
    if (!state.laps.length) return;
    showConfirm(
      `Clear all ${state.laps.length} recorded lap(s)? This cannot be undone.`,
      () => {
        state.laps = [];
        renderLaps();
        toast('All laps cleared');
      },
      'Yes, clear'
    );
  });

  // Exports
  $('export-csv').addEventListener('click', exportCSV);
  $('export-txt').addEventListener('click', exportTXT);
  $('export-json').addEventListener('click', exportJSON);
  $('export-print').addEventListener('click', printReport);
  $('btn-export-sessions').addEventListener('click', exportSessions);

  // Session list (delegated: view / restore / delete)
  ui.sessionList.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = btn.dataset.id;
    const session = getSessions().find((s) => s.id === id);
    if (!session) return;
    if (btn.classList.contains('act-view')) {
      openSessionModal(session);
    } else if (btn.classList.contains('act-restore')) {
      restoreSession(session);
    } else if (btn.classList.contains('act-delete')) {
      showConfirm(`Delete the session "${session.name}"? This cannot be undone.`, () => deleteSession(id), 'Yes, delete');
    }
  });

  // Sound toggle
  const soundBtn = $('btn-sound');
  Sound.enabled = Storage.get('sound', true);
  soundBtn.setAttribute('aria-pressed', String(Sound.enabled));
  soundBtn.addEventListener('click', () => {
    Sound.enabled = !Sound.enabled;
    Storage.set('sound', Sound.enabled);
    soundBtn.setAttribute('aria-pressed', String(Sound.enabled));
    toast(Sound.enabled ? 'Sound on' : 'Sound off');
    if (Sound.enabled) Sound.beep(880, 0.12, 'sine', 0.1);
  });

  // Modals
  $('btn-shortcuts').addEventListener('click', () => Modals.open($('modal-shortcuts')));
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => Modals.close(btn.closest('.modal-backdrop')));
  });
  Object.values(document.querySelectorAll('.modal-backdrop')).forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) Modals.close(backdrop);
    });
  });

  // Keyboard shortcuts (skipped while typing)
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const target = e.target;
    const typing = target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (typing) return;

    if (e.key === 'Escape') { Modals.closeAll(); return; }
    if (Modals.anyOpen()) return;

    if (e.code === 'Space') {
      e.preventDefault();
      state.running ? pauseTimer() : startTimer();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      ui.resetBtn.click();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      recordLap();
    }
  });

  // Keep renders correct when the tab becomes visible again
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !state.running) {
      renderTime();
      renderLapStats();
    }
  });
}

/* --------------------------------------------------------------------------
   Session detail modal
   -------------------------------------------------------------------------- */

function openSessionModal(session) {
  const laps = session.laps || [];
  const times = laps.map((l) => l.lapMs);
  const fastest = times.length ? Math.min(...times) : null;
  const slowest = times.length ? Math.max(...times) : null;
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;

  const rows = laps.map((l) => {
    const tag = fastest !== null && l.lapMs === fastest
      ? '<span class="badge badge-fast">Fastest</span>'
      : (slowest !== null && l.lapMs === slowest ? '<span class="badge badge-slow">Slowest</span>' : '');
    return `<tr><td class="mono">#${l.n}</td><td class="mono">${formatTime(l.lapMs)}</td><td class="mono">${formatTime(l.totalMs)}</td><td>${tag}</td></tr>`;
  }).join('');

  $('session-modal-body').innerHTML = `
    <div class="detail-grid">
      <div class="detail-item"><dt>Session</dt><dd>${esc(session.name)}</dd></div>
      <div class="detail-item"><dt>Date</dt><dd>${esc(humanDate(new Date(session.savedAt)))}</dd></div>
      <div class="detail-item"><dt>Mode</dt><dd>${esc(session.modeLabel || 'Session')}</dd></div>
      <div class="detail-item"><dt>Activity</dt><dd>${esc(session.activity || '—')}</dd></div>
      <div class="detail-item"><dt>Total duration</dt><dd class="mono">${formatTime(session.totalMs || 0)}</dd></div>
      <div class="detail-item"><dt>Laps</dt><dd>${laps.length}</dd></div>
      <div class="detail-item"><dt>Fastest lap</dt><dd class="mono">${fastest !== null ? formatTime(fastest) : '—'}</dd></div>
      <div class="detail-item"><dt>Average lap</dt><dd class="mono">${avg !== null ? formatTime(avg) : '—'}</dd></div>
      ${session.notes ? `<div class="detail-item" style="grid-column:1/-1"><dt>Notes</dt><dd>${esc(session.notes)}</dd></div>` : ''}
    </div>
    ${laps.length ? `<table class="lap-table"><thead><tr><th>Lap</th><th>Lap time</th><th>Total</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ''}`;

  Modals.open($('modal-session'));
}

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

function init() {
  cacheDom();
  wireEvents();
  setMode(Storage.get('mode', 'general'), false);
  renderTime();
  renderLaps();
  renderControls();
  renderDashboard();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
