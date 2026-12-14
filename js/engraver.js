// VexFlow 4.2.2 Engraving Engine (Accidentals, Cross-Bar Ties, Two-Voice Polyphony, Dynamic Bar Widths)
import { separateVoices, splitSpan } from './quantizer.js';

export function renderScore({ container, events, metre, clefSel, key }) {
  container.innerHTML = '';
  if (typeof Vex === 'undefined' || !Vex.Flow) {
    container.innerHTML = `<div class="p-4 font-mono text-xs text-[#d93848]">VexFlow CDN offline — check internet connection.</div>`;
    return;
  }

  const VF = Vex.Flow;
  const barLen = metre.barBeats;
  const allMidis = events.flatMap((e) => e.midis);

  let clef = clefSel;
  if (clef === 'auto') {
    const minM = allMidis.length ? Math.min(...allMidis) : 60;
    const maxM = allMidis.length ? Math.max(...allMidis) : 72;
    if (minM < 55 && maxM >= 60) clef = 'grand';
    else if (allMidis.length && allMidis.reduce((a, b) => a + b, 0) / allMidis.length < 58) clef = 'bass';
    else clef = 'treble';
  }

  const maxBeat = events.reduce((m, e) => Math.max(m, e.startBeat + e.durBeats), 0);
  const numBars = Math.max(4, Math.ceil(maxBeat / barLen));

  // Slice events into per-bar clips with cross-barline tie metadata
  const bars = [];
  for (let b = 0; b < numBars; b++) {
    const s0 = b * barLen;
    const s1 = s0 + barLen;
    const evs = [];
    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const a = Math.max(s0, ev.startBeat);
      const z = Math.min(s1, ev.startBeat + ev.durBeats);
      if (z - a >= 0.25 - 1e-6) {
        evs.push({
          eventId: idx,
          rel: Math.round((a - s0) * 4) / 4,
          dur: Math.round((z - a) * 4) / 4,
          midis: ev.midis.slice(),
          tiedFromPrev: ev.startBeat < s0 - 1e-6,
          tiedToNext: ev.startBeat + ev.durBeats > s1 + 1e-6
        });
      }
    }
    evs.sort((a, b) => a.rel - b.rel);
    bars.push(evs);
  }

  // Responsive system wrapping: 2 bars per system on standard screens, dynamic width scaling
  const containerWidth = Math.max(680, container.parentElement ? container.parentElement.clientWidth - 40 : 820);
  const perLine = containerWidth >= 1040 ? 3 : 2;
  const padX = 18;
  const staveW = Math.floor((containerWidth - padX * 2) / perLine);
  const lines = Math.ceil(numBars / perLine);
  const sysH = clef === 'grand' ? 215 : 130;

  const renderer = new VF.Renderer(container, VF.Renderer.Backends.SVG);
  renderer.resize(padX * 2 + staveW * perLine, 32 + lines * sysH);
  const ctx = renderer.getContext();

  // Track rendered StaveNotes across bars to draw curved StaveTies
  const tiePairs = [];
  const openTieByKey = new Map(); // "clef:eventId" -> StaveNote

  for (let b = 0; b < numBars; b++) {
    const row = Math.floor(b / perLine);
    const col = b % perLine;
    const x = padX + col * staveW;
    const y = 22 + row * sysH;

    if (clef === 'grand') {
      const topS = new VF.Stave(x, y, staveW);
      const botS = new VF.Stave(x, y + 88, staveW);
      if (col === 0) {
        topS.addClef('treble').addKeySignature(key.vex);
        botS.addClef('bass').addKeySignature(key.vex);
      }
      if (b === 0) {
        topS.addTimeSignature(metre.label);
        botS.addTimeSignature(metre.label);
      }
      if (b === numBars - 1) {
        topS.setEndBarType(VF.Barline.type.END);
        botS.setEndBarType(VF.Barline.type.END);
      }
      topS.setContext(ctx).draw();
      botS.setContext(ctx).draw();

      if (col === 0) {
        new VF.StaveConnector(topS, botS).setType(VF.StaveConnector.type.BRACE).setContext(ctx).draw();
        new VF.StaveConnector(topS, botS).setType(VF.StaveConnector.type.SINGLE_LEFT).setContext(ctx).draw();
      }
      new VF.StaveConnector(topS, botS)
        .setType(b === numBars - 1 ? VF.StaveConnector.type.BOLD_DOUBLE_RIGHT : VF.StaveConnector.type.SINGLE_RIGHT)
        .setContext(ctx)
        .draw();

      const topEvs = bars[b].map((e) => ({ ...e, midis: e.midis.filter((m) => m >= 60) })).filter((e) => e.midis.length);
      const botEvs = bars[b].map((e) => ({ ...e, midis: e.midis.filter((m) => m < 60) })).filter((e) => e.midis.length);

      paintStave(VF, ctx, topS, topEvs, barLen, key, 'treble', openTieByKey, tiePairs);
      paintStave(VF, ctx, botS, botEvs, barLen, key, 'bass', openTieByKey, tiePairs);
    } else {
      const stave = new VF.Stave(x, y, staveW);
      if (col === 0) stave.addClef(clef).addKeySignature(key.vex);
      if (b === 0) stave.addTimeSignature(metre.label);
      if (b === numBars - 1) stave.setEndBarType(VF.Barline.type.END);
      stave.setContext(ctx).draw();

      paintStave(VF, ctx, stave, bars[b], barLen, key, clef, openTieByKey, tiePairs);
    }
  }

  // Draw all cross-bar and subdivided StaveTies
  for (const pair of tiePairs) {
    try {
      const indices = pair.first.getKeys().map((_, i) => i);
      new VF.StaveTie({
        first_note: pair.first,
        last_note: pair.last,
        first_indices: indices,
        last_indices: indices
      })
        .setContext(ctx)
        .draw();
    } catch (e) {}
  }
}

function buildVoiceNotes(VF, evs, barLen, flats, clef, stemDir, openTieByKey, tiePairs) {
  const items = [];
  let cur = 0;

  for (const ev of evs) {
    if (ev.rel > cur + 1e-6) {
      items.push(...splitSpan(ev.rel - cur, [], true, flats, clef));
      cur = ev.rel;
    }
    const chunks = splitSpan(ev.dur, ev.midis, false, flats, clef, {
      tiedFromPrev: ev.tiedFromPrev,
      tiedToNext: ev.tiedToNext
    });
    chunks.forEach((c) => {
      c.eventId = ev.eventId;
    });
    items.push(...chunks);
    cur = Math.round((cur + ev.dur) * 4) / 4;
  }

  if (cur < barLen - 1e-6) {
    items.push(...splitSpan(barLen - cur, [], true, flats, clef));
  }

  const vfNotes = items.map((it) => {
    const opts = {
      clef,
      keys: it.keys,
      duration: it.duration
    };
    if (stemDir) opts.stem_direction = stemDir;
    else opts.auto_stem = true;

    const note = new VF.StaveNote(opts);
    if (it.dot) VF.Dot.buildAndAttach([note], { all: true });

    if (!it.isRest && it.eventId !== undefined) {
      const tieKey = `${clef}:${it.eventId}`;
      if (it.tieFromPrev && openTieByKey.has(tieKey)) {
        tiePairs.push({ first: openTieByKey.get(tieKey), last: note });
        openTieByKey.delete(tieKey);
      }
      if (it.tieToNext) {
        openTieByKey.set(tieKey, note);
      }
    }
    return note;
  });

  return vfNotes;
}

function paintStave(VF, ctx, stave, evs, barLen, key, clef, openTieByKey, tiePairs) {
  try {
    const { voice1, voice2 } = separateVoices(evs);
    const hasTwoVoices = voice2.length > 0;

    const notes1 = buildVoiceNotes(
      VF,
      voice1,
      barLen,
      key.flats,
      clef,
      hasTwoVoices ? VF.Stem.UP : null,
      openTieByKey,
      tiePairs
    );

    const v1 = new VF.Voice({ num_beats: Math.round(barLen * 4), beat_value: 16 }).setStrict(false);
    v1.addTickables(notes1);

    const voices = [v1];
    const beamsList = [VF.Beam.generateBeams(notes1, { beam_rests: false })];

    if (hasTwoVoices) {
      const notes2 = buildVoiceNotes(
        VF,
        voice2,
        barLen,
        key.flats,
        clef,
        VF.Stem.DOWN,
        openTieByKey,
        tiePairs
      );
      const v2 = new VF.Voice({ num_beats: Math.round(barLen * 4), beat_value: 16 }).setStrict(false);
      v2.addTickables(notes2);
      voices.push(v2);
      beamsList.push(VF.Beam.generateBeams(notes2, { beam_rests: false }));
    }

    // Apply automatic bar-level accidentals & key-signature cancellation glyphs
    VF.Accidental.applyAccidentals(voices, key.vex);

    const w = Math.max(110, stave.getNoteEndX() - stave.getNoteStartX() - 16);
    new VF.Formatter().joinVoices(voices).format(voices, w);

    voices.forEach((v) => v.draw(ctx, stave));
    beamsList.forEach((beams) => beams.forEach((b) => b.setContext(ctx).draw()));
  } catch (err) {
    console.warn('Stave render skipped:', err);
  }
}
