// Voltage & Wave — Main Application Controller
import { detectKey, midiLabel, midiToHz } from './theory.js';
import { SoundEngine } from './audio.js';
import { snapBeat } from './quantizer.js';
import { renderScore } from './engraver.js';
import { ConcertKeybed88, setupWebMIDI } from './midi-keybed.js';
import { downloadMusicXML, downloadSVG } from './exporters.js';

document.getElementById('year').textContent = new Date().getFullYear();

const sound = new SoundEngine();

const state = {
  recording: false,
  recStartMs: 0,
  metroTimer: null,
  openNotes: new Map(), // midi -> startMs
  events: []            // { startBeat, durBeats, midis }
};

function getMetre() {
  const val = document.getElementById('sel-metre').value;
  const [n, d] = val.split('/').map(Number);
  return { label: val, num: n, den: d, barBeats: n * (4 / d) };
}

function updateLiveReadout() {
  const box = document.getElementById('live-box');
  const lbl = document.getElementById('live-note');
  const sub = document.getElementById('live-sub');
  const held = Array.from(sound.voices.keys()).sort((a, b) => a - b);

  if (held.length === 0) {
    box.className = 'min-w-[108px] h-13 py-1.5 px-3 bg-[#0f0e0d] border border-[#3d3732] flex flex-col items-center justify-center';
    lbl.textContent = '--';
    lbl.className = 'font-mono text-base font-bold text-[#9e9589] leading-none';
    sub.textContent = state.recording ? 'RECORDING' : 'READY';
  } else {
    box.className = 'min-w-[108px] h-13 py-1.5 px-3 bg-[#0f0e0d] border border-[#d93848] shadow-[0_0_16px_rgba(217,56,72,0.3)] flex flex-col items-center justify-center';
    lbl.textContent = held.map((m) => midiLabel(m)).join(' + ');
    lbl.className = 'font-mono text-base font-bold text-[#d93848] leading-none';
    sub.textContent = held.length > 1 ? `${held.length}-NOTE CHORD` : `${Math.round(midiToHz(held[0]))} Hz`;
  }
}

function refreshUI() {
  const key = detectKey(state.events);
  document.getElementById('badge-key').textContent = key.name;

  const totalNotes = state.events.reduce((s, e) => s + e.midis.length, 0);
  document.getElementById('badge-stats').textContent = `${totalNotes} Note${totalNotes !== 1 ? 's' : ''}`;

  const strip = document.getElementById('note-strip');
  if (state.events.length === 0) {
    strip.innerHTML = `<span class="text-[#9e9589] italic text-[11px]">Recorded notes and chords will appear here as you play...</span>`;
  } else {
    strip.innerHTML = state.events
      .map((ev, i) => {
        const lbl = ev.midis.map((m) => midiLabel(m, key.flats)).join('+');
        return `<span class="px-2 py-0.5 bg-[rgba(217,56,72,0.14)] border border-[rgba(217,56,72,0.52)] text-[#f7f2e7] font-bold shrink-0">${i + 1}. ${lbl}</span>`;
      })
      .join('');
  }

  renderScore({
    container: document.getElementById('score-canvas'),
    events: state.events,
    metre: getMetre(),
    clefSel: document.getElementById('sel-clef').value,
    key
  });
}

let keybed = null;

function onNoteStart(midi, vel = 0.85) {
  sound.noteOn(midi, vel);
  if (keybed) keybed.setKeyState(midi, 'live', true);
  updateLiveReadout();

  if (state.recording && !state.openNotes.has(midi)) {
    state.openNotes.set(midi, performance.now());
  }
}

function onNoteEnd(midi) {
  sound.noteOff(midi);
  if (keybed) keybed.setKeyState(midi, 'live', false);
  updateLiveReadout();

  if (state.recording && state.openNotes.has(midi)) {
    const startMs = state.openNotes.get(midi);
    state.openNotes.delete(midi);

    const bpm = parseFloat(document.getElementById('inp-bpm').value) || 120;
    const grid = parseFloat(document.getElementById('sel-grid').value) || 0.5;
    const msPerBeat = 60000 / bpm;

    const rawStart = Math.max(0, (startMs - state.recStartMs) / msPerBeat);
    const rawDur = Math.max(grid, (performance.now() - startMs) / msPerBeat);

    const qStart = snapBeat(rawStart, grid);
    const qDur = Math.max(grid, snapBeat(rawDur, grid));

    // Group simultaneous notes on same quantised beat into chords,
    // while keeping different durations as separate contrapuntal voice events
    const sameBeatSameDur = state.events.find(
      (e) => Math.abs(e.startBeat - qStart) < 1e-4 && Math.abs(e.durBeats - qDur) < 1e-4
    );
    if (sameBeatSameDur) {
      if (!sameBeatSameDur.midis.includes(midi)) sameBeatSameDur.midis.push(midi);
    } else {
      state.events.push({ startBeat: qStart, durBeats: qDur, midis: [midi] });
      state.events.sort((a, b) => a.startBeat - b.startBeat);
    }

    refreshUI();
  }
}

function renderBeatDots() {
  const m = getMetre();
  const box = document.getElementById('beat-dots');
  box.innerHTML = Array.from(
    { length: m.num },
    (_, i) => `<span data-dot="${i}" class="w-2.5 h-2.5 bg-[#0f0e0d] border border-[#3d3732] inline-block"></span>`
  ).join('');
}

function flashDot(idx) {
  document.querySelectorAll('[data-dot]').forEach((el) => {
    const i = Number(el.getAttribute('data-dot'));
    el.className =
      i === idx
        ? i === 0
          ? 'w-2.5 h-2.5 bg-[#d93848] inline-block'
          : 'w-2.5 h-2.5 bg-[#e8b838] inline-block'
        : 'w-2.5 h-2.5 bg-[#0f0e0d] border border-[#3d3732] inline-block';
  });
}

function stopPlaybackCleanup() {
  if (keybed) keybed.clearPlaybackHighlights();
  document.getElementById('play-icon').innerHTML = '&#9654;';
  document.getElementById('play-text').textContent = 'PLAY';
}

async function toggleRecord() {
  const btn = document.getElementById('btn-record');
  const led = document.getElementById('rec-led');
  const txt = document.getElementById('rec-text');
  const msg = document.getElementById('status-msg');

  if (state.recording) {
    state.recording = false;
    if (state.metroTimer) clearInterval(state.metroTimer);
    Array.from(state.openNotes.keys()).forEach((m) => onNoteEnd(m));
    renderBeatDots();
    updateLiveReadout();

    btn.className =
      'px-5 py-2.5 bg-[#d93848] hover:bg-[#b82837] text-[#f7f2e7] font-mono text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-2 shadow-[0_4px_18px_rgba(217,56,72,0.35)] transition cursor-pointer';
    led.className = 'w-2.5 h-2.5 rounded-full bg-[#f7f2e7]';
    txt.textContent = 'RECORD TO SCORE';
    msg.textContent = 'Recording stopped — press PLAY to listen, Print / PDF, or Download MusicXML.';
    refreshUI();
    return;
  }

  sound.stopPlayback(stopPlaybackCleanup);
  await sound.boot();

  state.recording = true;
  state.events = [];
  state.openNotes.clear();
  state.recStartMs = performance.now();
  updateLiveReadout();
  refreshUI();

  btn.className =
    'px-5 py-2.5 bg-[#e8b838] hover:bg-[#f4d26b] text-[#1c1917] font-mono text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-2 shadow-[0_4px_18px_rgba(232,184,56,0.4)] transition cursor-pointer';
  led.className = 'w-2.5 h-2.5 rounded-full bg-[#d93848] animate-ping';
  txt.textContent = 'STOP RECORDING';
  msg.textContent = 'RECORDING LIVE — play your MIDI controller or the 88-key concert piano below...';

  const bpm = parseFloat(document.getElementById('inp-bpm').value) || 120;
  const metre = getMetre();
  const beatMs = (60000 / bpm) * (4 / metre.den);
  let beat = 0;

  const step = () => {
    const b = beat % metre.num;
    flashDot(b);
    sound.click(b === 0, document.getElementById('chk-click').checked);
    beat++;
  };
  step();
  state.metroTimer = setInterval(step, beatMs);
}

async function playScore() {
  if (sound.playing) {
    sound.stopPlayback(stopPlaybackCleanup);
    return;
  }
  if (!state.events.length) return;

  await sound.boot();
  sound.playing = true;
  document.getElementById('play-icon').innerHTML = '&#9632;';
  document.getElementById('play-text').textContent = 'STOP';

  const bpm = parseFloat(document.getElementById('inp-bpm').value) || 120;
  const msPerBeat = 60000 / bpm;
  let endMs = 0;

  state.events.forEach((ev) => {
    const t0 = ev.startBeat * msPerBeat;
    const dur = ev.durBeats * msPerBeat * 0.9;
    endMs = Math.max(endMs, t0 + ev.durBeats * msPerBeat);

    sound.timers.push(
      setTimeout(() => {
        if (!sound.playing) return;
        ev.midis.forEach((m) => {
          sound.noteOn(m, 0.75);
          if (keybed) keybed.setKeyState(m, 'play', true);
        });
      }, t0)
    );

    sound.timers.push(
      setTimeout(() => {
        ev.midis.forEach((m) => {
          sound.noteOff(m);
          if (keybed) keybed.setKeyState(m, 'play', false);
        });
      }, t0 + dur)
    );
  });

  sound.timers.push(setTimeout(() => sound.stopPlayback(stopPlaybackCleanup), endMs + 150));
}

// =========================================================================
// INITIALISATION & EVENT WIRING
// =========================================================================
window.addEventListener('DOMContentLoaded', () => {
  renderBeatDots();

  keybed = new ConcertKeybed88({
    hostEl: document.getElementById('keyboard'),
    scrollerEl: document.getElementById('keyboard-scroll'),
    octLabelEl: document.getElementById('qwerty-oct-label'),
    onNoteStart,
    onNoteEnd
  });

  setupWebMIDI({
    pillEl: document.getElementById('midi-pill'),
    onNoteStart,
    onNoteEnd
  });

  document.querySelectorAll('.jump-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      keybed.scrollToMidi(Number(btn.getAttribute('data-jump')), true);
    });
  });

  document.getElementById('btn-oct-down').addEventListener('click', () => keybed.shiftOctave(-12));
  document.getElementById('btn-oct-up').addEventListener('click', () => keybed.shiftOctave(12));

  document.getElementById('btn-monitor').addEventListener('click', async () => {
    sound.enabled = !sound.enabled;
    const b = document.getElementById('btn-monitor');
    if (sound.enabled) {
      await sound.boot();
      b.textContent = 'SOUND: ON';
      b.className =
        'px-3 py-1.5 bg-[rgba(217,56,72,0.14)] border border-[rgba(217,56,72,0.52)] text-[#f7f2e7] font-mono text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#d93848] transition';
    } else {
      b.textContent = 'SOUND: OFF';
      b.className =
        'px-3 py-1.5 bg-[#0f0e0d] border border-[#3d3732] text-[#9e9589] font-mono text-xs font-bold uppercase tracking-wider cursor-pointer transition';
    }
  });

  document.getElementById('btn-record').addEventListener('click', toggleRecord);
  document.getElementById('btn-play').addEventListener('click', playScore);

  document.getElementById('btn-undo').addEventListener('click', () => {
    if (state.events.length) {
      state.events.pop();
      refreshUI();
    }
  });

  document.getElementById('btn-clear').addEventListener('click', () => {
    sound.stopPlayback(stopPlaybackCleanup);
    state.events = [];
    refreshUI();
    document.getElementById('status-msg').textContent = 'Score cleared.';
  });

  document.getElementById('btn-demo').addEventListener('click', () => {
    sound.stopPlayback(stopPlaybackCleanup);
    document.getElementById('inp-bpm').value = '144';
    document.getElementById('sel-metre').value = '3/4';
    document.getElementById('inp-title').value = 'Pris dans les flammes — Grand Stave Demo';
    renderBeatDots();
    // Includes 2-voice polyphony (held bass against moving treble) + G#4 chromatic accidental
    state.events = [
      { startBeat: 0, durBeats: 3, midis: [45, 52] },
      { startBeat: 0, durBeats: 2, midis: [69] },
      { startBeat: 2, durBeats: 1, midis: [72] },
      { startBeat: 3, durBeats: 3, midis: [50, 57] },
      { startBeat: 3, durBeats: 1.5, midis: [71] },
      { startBeat: 4.5, durBeats: 1.5, midis: [69] },
      { startBeat: 6, durBeats: 3, midis: [40, 52] },
      { startBeat: 6, durBeats: 2, midis: [68] },
      { startBeat: 8, durBeats: 1, midis: [69] },
      { startBeat: 9, durBeats: 3, midis: [45, 57, 64, 69] }
    ];
    refreshUI();
  });

  document.getElementById('sel-metre').addEventListener('change', () => {
    renderBeatDots();
    refreshUI();
  });

  document.getElementById('sel-clef').addEventListener('change', refreshUI);

  document.getElementById('btn-print').addEventListener('click', () => window.print());

  document.getElementById('btn-svg').addEventListener('click', () => {
    downloadSVG(document.querySelector('#score-canvas svg'));
  });

  document.getElementById('btn-xml').addEventListener('click', () => {
    downloadMusicXML({
      title: document.getElementById('inp-title').value || 'Voltage & Wave Score',
      metre: getMetre(),
      events: state.events
    });
  });

  window.addEventListener('resize', () => refreshUI());

  refreshUI();
  keybed.scrollToMidi(60, false);
});
