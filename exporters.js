// Spec-Compliant MusicXML 3.1 Generator & SVG Exporter
import { SHARPS, FLATS, detectKey } from './theory.js';
import { splitSpan } from './quantizer.js';

export function downloadSVG(svgElement, filename = 'voltage_and_wave_score.svg') {
  if (!svgElement) return;
  const serialized = new XMLSerializer().serializeToString(svgElement);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadMusicXML({ title, metre, events, filename = 'voltage_and_wave_score.musicxml' }) {
  const div = 4; // 4 divisions per quarter note (16th-note resolution)
  const barLen = metre.barBeats;
  const key = detectKey(events);
  const maxB = events.reduce((m, e) => Math.max(m, e.startBeat + e.durBeats), barLen);
  const numBars = Math.max(1, Math.ceil(maxB / barLen));

  let measuresXml = '';
  for (let b = 0; b < numBars; b++) {
    const s0 = b * barLen;
    const s1 = s0 + barLen;
    measuresXml += `    <measure number="${b + 1}">
`;

    if (b === 0) {
      measuresXml += `      <attributes>
`;
      measuresXml += `        <divisions>${div}</divisions>
`;
      measuresXml += `        <key><fifths>${key.fifths}</fifths></key>
`;
      measuresXml += `        <time><beats>${metre.num}</beats><beat-type>${metre.den}</beat-type></time>
`;
      measuresXml += `        <clef><sign>G</sign><line>2</line></clef>
`;
      measuresXml += `      </attributes>
`;
    }

    const local = [];
    for (const ev of events) {
      const a = Math.max(s0, ev.startBeat);
      const z = Math.min(s1, ev.startBeat + ev.durBeats);
      if (z - a >= 0.25 - 1e-6) {
        local.push({
          rel: Math.round((a - s0) * 4) / 4,
          dur: Math.round((z - a) * 4) / 4,
          midis: ev.midis,
          tiedFromPrev: ev.startBeat < s0 - 1e-6,
          tiedToNext: ev.startBeat + ev.durBeats > s1 + 1e-6
        });
      }
    }
    local.sort((a, b) => a.rel - b.rel);

    let cur = 0;
    for (const ev of local) {
      if (ev.rel > cur + 1e-6) {
        const restChunks = splitSpan(ev.rel - cur, [], true, key.flats, 'treble');
        for (const rc of restChunks) {
          const d = Math.max(1, Math.round(rc.beats * div));
          const dotXml = rc.dot ? '<dot/>' : '';
          measuresXml += `      <note><rest/><duration>${d}</duration><type>${rc.xmlType}</type>${dotXml}</note>
`;
        }
        cur = ev.rel;
      }

      const noteChunks = splitSpan(ev.dur, ev.midis, false, key.flats, 'treble', {
        tiedFromPrev: ev.tiedFromPrev,
        tiedToNext: ev.tiedToNext
      });

      for (const nc of noteChunks) {
        const d = Math.max(1, Math.round(nc.beats * div));
        const dotXml = nc.dot ? '<dot/>' : '';
        nc.midis.forEach((m, idx) => {
          const pc = ((m % 12) + 12) % 12;
          const oct = Math.floor(m / 12) - 1;
          const names = key.flats ? FLATS : SHARPS;
          const noteName = names[pc];
          const step = noteName[0];
          const alterVal = noteName.includes('#') ? 1 : noteName.includes('b') ? -1 : 0;
          const alterXml = alterVal !== 0 ? `<alter>${alterVal}</alter>` : '';
          const chordXml = idx > 0 ? '<chord/>' : '';

          let tieXml = '';
          let tiedNotationXml = '';
          if (nc.tieFromPrev) {
            tieXml += '<tie type="stop"/>';
            tiedNotationXml += '<tied type="stop"/>';
          }
          if (nc.tieToNext) {
            tieXml += '<tie type="start"/>';
            tiedNotationXml += '<tied type="start"/>';
          }
          const notationsBlock = tiedNotationXml ? `<notations>${tiedNotationXml}</notations>` : '';

          measuresXml += `      <note>${chordXml}<pitch><step>${step}</step>${alterXml}<octave>${oct}</octave></pitch><duration>${d}</duration>${tieXml}<type>${nc.xmlType}</type>${dotXml}${notationsBlock}</note>
`;
        });
      }
      cur = Math.round((cur + ev.dur) * 4) / 4;
    }

    if (cur < barLen - 1e-6) {
      const tailChunks = splitSpan(barLen - cur, [], true, key.flats, 'treble');
      for (const rc of tailChunks) {
        const d = Math.max(1, Math.round(rc.beats * div));
        const dotXml = rc.dot ? '<dot/>' : '';
        measuresXml += `      <note><rest/><duration>${d}</duration><type>${rc.xmlType}</type>${dotXml}</note>
`;
      }
    }

    measuresXml += `    </measure>
`;
  }

  const safeTitle = title.replace(/[<>&]/g, '');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${safeTitle}</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Voltage &amp; Wave Studio</part-name></score-part>
  </part-list>
  <part id="P1">
${measuresXml}  </part>
</score-partwise>`;

  const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
