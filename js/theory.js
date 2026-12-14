// Pitch, Key Signatures & Scale Inference Utilities

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLATS  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const BLACKS = new Set([1, 3, 6, 8, 10]);

// All 24 Major and Minor Key Signatures supported by VexFlow + MusicXML fifths
export const KEY_SIGNATURES = {
  'C Major':   { vex: 'C',   flats: false, fifths: 0  },
  'A Minor':   { vex: 'Am',  flats: false, fifths: 0  },
  'G Major':   { vex: 'G',   flats: false, fifths: 1  },
  'E Minor':   { vex: 'Em',  flats: false, fifths: 1  },
  'D Major':   { vex: 'D',   flats: false, fifths: 2  },
  'B Minor':   { vex: 'Bm',  flats: false, fifths: 2  },
  'A Major':   { vex: 'A',   flats: false, fifths: 3  },
  'F# Minor':  { vex: 'F#m', flats: false, fifths: 3  },
  'E Major':   { vex: 'E',   flats: false, fifths: 4  },
  'C# Minor':  { vex: 'C#m', flats: false, fifths: 4  },
  'B Major':   { vex: 'B',   flats: false, fifths: 5  },
  'G# Minor':  { vex: 'G#m', flats: false, fifths: 5  },
  'F# Major':  { vex: 'F#',  flats: false, fifths: 6  },
  'D# Minor':  { vex: 'D#m', flats: false, fifths: 6  },
  'F Major':   { vex: 'F',   flats: true,  fifths: -1 },
  'D Minor':   { vex: 'Dm',  flats: true,  fifths: -1 },
  'Bb Major':  { vex: 'Bb',  flats: true,  fifths: -2 },
  'G Minor':   { vex: 'Gm',  flats: true,  fifths: -2 },
  'Eb Major':  { vex: 'Eb',  flats: true,  fifths: -3 },
  'C Minor':   { vex: 'Cm',  flats: true,  fifths: -3 },
  'Ab Major':  { vex: 'Ab',  flats: true,  fifths: -4 },
  'F Minor':   { vex: 'Fm',  flats: true,  fifths: -4 },
  'Db Major':  { vex: 'Db',  flats: true,  fifths: -5 },
  'Bb Minor':  { vex: 'Bbm', flats: true,  fifths: -5 }
};

export const isBlack = (midi) => BLACKS.has(((midi % 12) + 12) % 12);

export const midiToHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export function midiLabel(midi, flats = false) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${(flats ? FLATS : SHARPS)[pc]}${oct}`;
}

export function midiVex(midi, flats = false) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${(flats ? FLATS : SHARPS)[pc].toLowerCase()}/${oct}`;
}

export function detectKey(events) {
  const midis = events.flatMap((e) => e.midis);
  if (!midis.length) return { name: 'C Major', vex: 'C', flats: false, fifths: 0 };

  const counts = new Array(12).fill(0);
  midis.forEach((m) => {
    counts[((m % 12) + 12) % 12] += 1;
  });
  // Weight opening note slightly as tonic anchor
  counts[((midis[0] % 12) + 12) % 12] += 1.5;

  const scales = [
    { type: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
    { type: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] }
  ];

  let best = { score: -999, name: 'C Major' };
  for (let r = 0; r < 12; r++) {
    for (const s of scales) {
      const set = new Set(s.steps.map((x) => (r + x) % 12));
      let score = counts[r] * 1.4;
      for (let pc = 0; pc < 12; pc++) {
        score += set.has(pc) ? counts[pc] : -counts[pc];
      }
      const flatRoots = new Set([1, 3, 5, 8, 10]);
      const rootName = flatRoots.has(r) ? FLATS[r] : SHARPS[r];
      const label = `${rootName} ${s.type}`;
      if (KEY_SIGNATURES[label] && score > best.score) {
        best = { score, name: label };
      }
    }
  }

  const info = KEY_SIGNATURES[best.name] || { vex: 'C', flats: false, fifths: 0 };
  return { name: best.name, vex: info.vex, flats: info.flats, fifths: info.fifths };
}
