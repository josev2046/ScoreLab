# Voltage & Wave — 88-Key MIDI & Piano Pentagram Engraver

A browser-native, zero-build music transcription and engraving workstation built for **Voltage & Wave Studio** (`voltageandwave.co.uk`).

## Folder Structure

```text
voltage-and-wave-engraver/
├── index.html               # Semantic HTML shell, V&W emblem header, transport & 88-key mount points
├── README.md                # Setup, local HTTP server instructions & repository integration guide
├── css/
│   └── studio.css           # V&W design tokens (--bg #0f0e0d, --accent #d93848, --paper #f7f2e7) & @media print
└── js/
    ├── main.js              # Application entry point, state store, metronome loop & DOM event wiring
    ├── theory.js            # MIDI/pitch math, all 24 major/minor key signatures & tonic inference
    ├── audio.js             # Web Audio dual-oscillator synth monitor, click & score playback scheduler
    ├── quantizer.js         # Grid snapping (1/4, 1/8, 1/16), barline splitting & 2-voice polyphony separation
    ├── engraver.js          # VexFlow 4.2.2 SVG engraver (automatic accidentals, StaveTies, Grand Stave)
    ├── midi-keybed.js       # Web MIDI API hardware listener + full 88-key (A0–C8) piano & QWERTY controller
    └── exporters.js         # MusicXML 3.1 exporter (with <type>, <dot/>, <alter>, <tie>) & SVG download
```

## Running Locally & Deploying to GitHub Pages

Because this project uses native ES Modules (`<script type="module" src="./js/main.js">`), browsers require an HTTP/HTTPS server rather than opening `index.html` over `file://`:

- **GitHub Pages:** Push the `voltage-and-wave-engraver/` folder (or its contents) directly to your repository—no build step or bundler is required.
- **Local Development:** Run `python3 -m http.server 8080` inside the folder and open `http://localhost:8080`.

---
© Voltage & Wave & José Velázquez. All rights reserved.

