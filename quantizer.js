// Rhythmic Quantiser, Bar Splitter (with Tie Metadata) & Two-Voice Polyphony Separation
import { midiVex } from './theory.js';

export function snapBeat(raw, grid) {
  return Math.round(raw / grid) * grid;
}

export function beatsToDuration(b) {
  const map = [
    { b: 4.0,  d: 'w',  xml: 'whole',     dot: false },
    { b: 3.0,  d: 'h',  xml: 'half',      dot: true  },
    { b: 2.0,  d: 'h',  xml: 'half',      dot: false },
    { b: 1.5,  d: 'q',  xml: 'quarter',   dot: true  },
    { b: 1.0,  d: 'q',  xml: 'quarter',   dot: false },
    { b: 0.75, d: '8',  xml: 'eighth',    dot: true  },
    { b: 0.5,  d: '8',  xml: 'eighth',    dot: false },
    { b: 0.25, d: '16', xml: '16th',      dot: false }
  ];
  let best = map[map.length - 1];
  for (const item of map) {
    if (Math.abs(item.b - b) < Math.abs(best.b - b)) best = item;
  }
  return best;
}

/**
 * Splits a rhythmic span into valid VexFlow notation chunks and propagates
 * tieStart / tieEnd flags across barlines or subdivided syncopations.
 */
export function splitSpan(spanBeats, midis, isRest, flats, clef, tieMeta = {}) {
  const out = [];
  let rem = Math.round(spanBeats * 4) / 4;
  const sizes = [4.0, 3.0, 2.0, 1.5, 1.0, 0.75, 0.5, 0.25];

  while (rem >= 0.25 - 1e-6) {
    const chunk = sizes.find((s) => s <= rem + 1e-6) || 0.25;
    const spec = beatsToDuration(chunk);
    const dur = spec.d + (spec.dot ? 'd' : '') + (isRest ? 'r' : '');
    const sortedMidis = isRest ? [] : midis.slice().sort((a, b) => a - b);
    const keys = isRest
      ? [clef === 'bass' ? 'd/3' : 'b/4']
      : sortedMidis.map((m) => midiVex(m, flats));

    out.push({
      keys,
      duration: dur,
      xmlType: spec.xml,
      dot: spec.dot,
      isRest,
      midis: sortedMidis,
      beats: chunk,
      tieFromPrev: false,
      tieToNext: false
    });
    rem = Math.round((rem - chunk) * 4) / 4;
  }

  // Link multi-chunk internal subdivisions with ties
  for (let i = 0; i < out.length; i++) {
    if (!isRest && i > 0) out[i].tieFromPrev = true;
    if (!isRest && i < out.length - 1) out[i].tieToNext = true;
  }

  // Propagate cross-barline ties
  if (!isRest && out.length > 0) {
    if (tieMeta.tiedFromPrev) out[0].tieFromPrev = true;
    if (tieMeta.tiedToNext) out[out.length - 1].tieToNext = true;
  }

  return out;
}

/**
 * Partitions overlapping events inside a single bar into up to two non-overlapping
 * contrapuntal voices (Voice 1: upper/primary; Voice 2: sustained lower voice).
 */
export function separateVoices(barEvents) {
  const sorted = barEvents.slice().sort((a, b) => a.rel - b.rel || b.dur - a.dur);
  const voice1 = [];
  const voice2 = [];
  let v1End = 0;
  let v2End = 0;

  for (const ev of sorted) {
    if (ev.rel >= v1End - 1e-6) {
      voice1.push(ev);
      v1End = ev.rel + ev.dur;
    } else if (ev.rel >= v2End - 1e-6) {
      voice2.push(ev);
      v2End = ev.rel + ev.dur;
    } else {
      // Merge into voice 1 chord at same onset if both voices are busy
      const same = voice1.find((x) => Math.abs(x.rel - ev.rel) < 1e-4);
      if (same) {
        same.midis = Array.from(new Set([...same.midis, ...ev.midis])).sort((a, b) => a - b);
      }
    }
  }

  return { voice1, voice2 };
}
