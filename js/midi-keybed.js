// Web MIDI API Hardware Controller + Full 88-Key Concert Piano (A0 = 21 to C8 = 108)
import { isBlack, midiLabel } from './theory.js';

export function setupWebMIDI({ pillEl, onNoteStart, onNoteEnd }) {
  if (!navigator.requestMIDIAccess) {
    pillEl.textContent = 'MIDI: NOT SUPPORTED';
    return;
  }

  navigator
    .requestMIDIAccess()
    .then((access) => {
      const refresh = () => {
        const ins = Array.from(access.inputs.values());
        if (!ins.length) {
          pillEl.textContent = 'MIDI: NO DEVICE';
          pillEl.className =
            'px-2.5 py-1 bg-[#0f0e0d] border border-[#3d3732] font-mono text-[11px] text-[#9e9589] uppercase tracking-wider';
        } else {
          pillEl.textContent = `MIDI: ${ins[0].name}`;
          pillEl.className =
            'px-2.5 py-1 bg-[rgba(217,56,72,0.14)] border border-[rgba(217,56,72,0.52)] font-mono text-[11px] text-[#f7f2e7] font-bold uppercase tracking-wider';
        }
        ins.forEach((inp) => {
          inp.onmidimessage = (e) => {
            const [st, d1, d2] = e.data;
            const cmd = st & 0xf0;
            if (cmd === 0x90 && d2 > 0) onNoteStart(d1, d2 / 127);
            else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) onNoteEnd(d1);
          };
        });
      };
      refresh();
      access.onstatechange = refresh;
    })
    .catch(() => {
      pillEl.textContent = 'MIDI: BLOCKED';
    });
}

export class ConcertKeybed88 {
  constructor({ hostEl, scrollerEl, octLabelEl, onNoteStart, onNoteEnd }) {
    this.hostEl = hostEl;
    this.scrollerEl = scrollerEl;
    this.octLabelEl = octLabelEl;
    this.onNoteStart = onNoteStart;
    this.onNoteEnd = onNoteEnd;
    this.qwertyBaseMidi = 60; // Middle C4
    this.downKeys = new Map();
    this.build();
    this.bindQwerty();
  }

  build() {
    const min = 21; // A0
    const max = 108; // C8
    const whites = [];
    for (let m = min; m <= max; m++) {
      if (!isBlack(m)) whites.push(m);
    }
    const wPct = 100 / whites.length;

    let html = `<div class="relative w-full h-full flex">`;
    whites.forEach((m) => {
      const isC = m % 12 === 0;
      const isA0 = m === 21;
      const tag =
        isC || isA0
          ? `<span class="font-mono text-[10px] font-bold ${m === 60 ? 'text-[#d93848]' : 'text-[#57534e]'}">${midiLabel(m)}</span>`
          : '';
      html += `<div data-midi="${m}" style="width:${wPct}%" class="w-key flex flex-col items-center justify-end pb-2">${tag}</div>`;
    });
    html += `</div>`;

    for (let m = min; m <= max; m++) {
      if (!isBlack(m)) continue;
      const leftW = whites.filter((w) => w < m).length;
      html += `<div data-midi="${m}" style="left:${(leftW - 0.31) * wPct}%;width:${wPct * 0.62}%" class="b-key"></div>`;
    }
    this.hostEl.innerHTML = html;

    this.hostEl.querySelectorAll('[data-midi]').forEach((el) => {
      const m = Number(el.getAttribute('data-midi'));
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onNoteStart(m, 0.85);
      });
      const up = () => this.onNoteEnd(m);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
    });

    this.highlightQwertyZone();
  }

  setKeyState(midi, className, active) {
    const el = this.hostEl.querySelector(`[data-midi="${midi}"]`);
    if (el) el.classList.toggle(className, active);
  }

  clearPlaybackHighlights() {
    this.hostEl.querySelectorAll('[data-midi]').forEach((el) => el.classList.remove('play'));
  }

  scrollToMidi(targetMidi, smooth = true) {
    const keyEl = this.hostEl.querySelector(`[data-midi="${targetMidi}"]`);
    if (!this.scrollerEl || !keyEl) return;
    const targetLeft = keyEl.offsetLeft - this.scrollerEl.clientWidth / 2 + keyEl.offsetWidth / 2;
    this.scrollerEl.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto'
    });
  }

  highlightQwertyZone() {
    this.hostEl.querySelectorAll('.w-key').forEach((el) => {
      const m = Number(el.getAttribute('data-midi'));
      el.classList.toggle('qwerty-zone', m >= this.qwertyBaseMidi && m <= this.qwertyBaseMidi + 12);
    });
    if (this.octLabelEl) {
      this.octLabelEl.textContent = `${midiLabel(this.qwertyBaseMidi)}–${midiLabel(this.qwertyBaseMidi + 12)}`;
    }
  }

  shiftOctave(delta) {
    this.qwertyBaseMidi = Math.max(24, Math.min(96, this.qwertyBaseMidi + delta));
    this.highlightQwertyZone();
    this.scrollToMidi(this.qwertyBaseMidi, true);
  }

  bindQwerty() {
    const OFFSETS = {
      KeyA: 0,
      KeyW: 1,
      KeyS: 2,
      KeyE: 3,
      KeyD: 4,
      KeyF: 5,
      KeyT: 6,
      KeyG: 7,
      KeyY: 8,
      KeyH: 9,
      KeyU: 10,
      KeyJ: 11,
      KeyK: 12
    };

    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) || e.repeat) return;
      if (e.code === 'KeyZ') {
        this.shiftOctave(-12);
        return;
      }
      if (e.code === 'KeyX') {
        this.shiftOctave(12);
        return;
      }
      if (OFFSETS[e.code] !== undefined && !this.downKeys.has(e.code)) {
        const midi = this.qwertyBaseMidi + OFFSETS[e.code];
        this.downKeys.set(e.code, midi);
        this.onNoteStart(midi, 0.85);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (this.downKeys.has(e.code)) {
        const midi = this.downKeys.get(e.code);
        this.downKeys.delete(e.code);
        this.onNoteEnd(midi);
      }
    });
  }
}
