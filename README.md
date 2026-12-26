# Arpeggio: piano study

A local, frontend-only piano study environment. The home page is a library of the pieces available. Each piece opens in a studio with engraved sheet music, falling notes over a virtual keyboard, and (where curated) harmonic analysis, all driven by one musical transport. There is no backend and no MIDI.

The library currently holds one piece: J. S. Bach's Prelude in C major, BWV 846 (V1 "Listen & Read").

To add a piece, put its MusicXML in `public/score/` and add an entry to `LIBRARY` in `src/data/library.ts`. A curated harmony JSON is optional; without one, the piece opens with the harmony views off.

## Setup

Requires Node.js ≥ 20.19.

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run build      # type-check + production build (dist/), works offline via `npm run preview`
```

The committed assets can be regenerated:

```sh
npm run prepare-score   # downloads the music21 file, patches it, writes public/score/bwv846.musicxml
npm run fetch-samples   # downloads the Salamander subset into public/samples/salamander/
```

## Using it

- **Space**: play or pause. **Home**: restart (from the loop start when looping). **← / →**: previous or next measure. **Esc**: clear the loop.
- Click a measure in the score to jump to it. **Shift-click** two measures to loop that range, or use the *Loop m.* fields.
- **LH / Both / RH** applies to the audio, the falling notes, the key highlights and the score (the inactive staff is dimmed). The harmony lanes always show the full texture.
- **Tempo** sets the opening tempo. **rit.** applies the edition's closing tempo marks (66 → 48 → 30 in m. 34) relative to it. The readout shows the tempo currently in effect.
- **Piano roll** and **Harmony** toggle independently. The score always stays visible.
- Click a chord block in the harmony lane to jump to it.

## Sources and attribution

### Score

- Source: [`music21/corpus/bach/bwv846.mxl`](https://github.com/cuthbertLab/music21/blob/master/music21/corpus/bach/bwv846.mxl) (SHA-256 `286535df…0018`). music21 is BSD-3-licensed. The file itself is a MuseScore 1.3 export from 2013 of [musescore.com/score/117279](http://musescore.com/score/117279). The license of that original upload is not stated in the file. The composition is in the public domain.
- **Patch:** the source has 34 measures. It omits the dominant-pedal measure G2–D3–G3–C4–F4, which is m. 26 in the Bach-Gesellschaft edition (35 measures, without the spurious "Schwencke" measure). `scripts/prepare-score.mjs` inserts it by cloning m. 25 (E3→D3, E4→F4) and renumbering mm. 26–34 to 27–35. The patch is also recorded in the file's `<miscellaneous>` metadata. The missing measure was identified by comparing each measure's pitch content with the standard text. The patched file has **not** yet been checked note by note against a scan of the Bach-Gesellschaft edition (IMSLP).
- The tempo marks (*Adagio* ♩=72; 66/48/30 near the end) are the MuseScore editor's additions, not Bach's.

- **Clair de lune** (`public/score/clair-de-lune.musicxml`): Noctave edition, CC0 1.0, encoded from the Mutopia Project edition by Keith OHara (after E. Fromont, 1905). Composition by Claude Debussy (1862–1918), public domain. Unmodified. It has no curated harmony yet, so the harmony views are off for it.

### Audio

[Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, **CC-BY 3.0**. 17 unmodified samples (C2–C6, every minor third) come from the Tone.js audio repository. See `public/samples/salamander/LICENSE.txt`.

### Images

`public/images/composers/debussy.png`: watercolor-style portrait of Debussy supplied by the project owner; its origin and license are not recorded.

`public/images/composers/bach.png`: portrait of J. S. Bach after Elias Gottlob Haussmann (1746), public domain.

### Libraries

React, Vite, OpenSheetMusicDisplay 3.0 (BSD-3, includes VexFlow), Tone.js 15.1, Zustand, Vitest.

## Architecture

```
src/model/     parseMusicXml.ts  MusicXML → Score (notes, measures, tempo marks, warnings). Independent of OSMD.
               timeline.ts       PPQ=480, TempoMap (tick ↔ seconds), measure/beat ↔ tick, loop ranges
src/harmony/   loadHarmony.ts    curated JSON → tick intervals + validation against the score
               query.ts, keys.ts lookups; key spelling, diatonic field, degree detection
src/audio/     engine.ts         the only Tone.js module: sampler, note/metronome Parts, tempo, loop, seek
src/state/     store.ts          Zustand: study controls and view toggles
src/data/      library.ts        pieces shown on the home page: score URL, metadata, optional curated harmony
src/ui/        router.ts         hash routes: #/ (library) and #/piece/<id>
               LibraryPage.tsx   home page; AppHeader.tsx is the Arpeggio header on every page
               playhead.ts       one rAF loop sampling the audible transport position for all views
               ScorePanel.tsx    OSMD rendering, cursor sync, measure hit-testing, staff dimming
               RollCanvas.tsx    harmony lanes + falling notes + keyboard on one canvas, one tick→y mapping
               ContextPanel.tsx  local key, harmonic field, chord details
               TransportBar.tsx  controls
```

Key decisions:

- **One clock.** Tone's Transport (PPQ 480) is the authoritative musical clock. Notes and metronome clicks are scheduled on it ahead of time by the audio clock. Each animation frame reads `Transport.getTicksAtTime(currentTime − outputLatency)`, which is the position that is audible right now, and every view renders that same tick. No UI timers drive musical timing.
- **Own parser.** Timing comes only from `<duration>`, `<backup>`, `<forward>` and `<chord/>`. Tie chains merge into one sounding note, and rests remain as gaps. After rendering, every onset from the parser is checked against OSMD's cursor positions, and a console warning lists any mismatch (there are none for this score).
- **Hands** come from staves (staff 1 → RH, staff 2 → LH) through an overridable map. Hand changes are applied when notes trigger, so nothing is rescheduled. Sounding notes of a newly muted hand are released.
- **No stale audio.** Seek, stop, pause and every loop wrap release all sampler voices. Tempo marks are transport events, and the tempo is reset explicitly on seek and on loop wrap.
- **Harmony** is curated JSON with `{measure, beat}` start/end positions, converted to ticks at load time. Chord blocks and key regions are drawn with the same tick → y mapping as the notes. Nothing uses hard-coded screen coordinates.

## Harmonic analysis status

`src/data/bwv846.harmony.json` is an **author draft** (`reviewStatus: "draft"`). It has one segment per measure and follows common textbook readings. Key regions are C major (mm. 1–5), G major (mm. 6–11), and C major (mm. 12–35), with tonicizations of D minor (mm. 12–13) and F major (mm. 20–21). The G-major passage is labeled a brief modulation but could be read as an extended tonicization.

What has been verified: an automated check (`validateHarmony`, run in tests and at startup) confirms that segments cover the whole piece without gaps or overlaps, and that every sounding pitch class appears among the listed chord tones or non-chord tones, and vice versa. That check caught a real omission (the D in m. 33).

What has **not** been verified: no second person has reviewed the musical interpretation. Ambiguous spots are flagged in the annotations, notably m. 23 (diminished seventh over A♭ with a retained C).

## Tests

`npm test` runs 29 deterministic tests:

- Parsing: measures 1–4 fixture and the full score, simultaneous voices, rest gaps, ties within and across barlines, staff→hand mapping, unsupported-feature warnings.
- Timeline: tick ↔ seconds under tempo changes, user tempo scaling, measure/beat positions, loop ranges and wrapping.
- Harmony: scale spelling, harmonic field, diatonic-degree detection, lookups at boundaries, key regions, validation of the curated file and of deliberately broken data.

Manual check in Chrome (1512×805, macOS) of the visual behavior:

- The cursor, falling notes, key highlights, chord lane and context panel advance together.
- Hand isolation, looping mm. 5–6, 33–35 and 2–4 (by shift-click), go-to-measure, a tempo change mid-loop with the ritardando applied, end-of-piece stop, and the view toggles.

Not done: careful listening for audio/visual offset across devices, and automated tests of the Tone.js adapter or the UI.

## Limitations

- MusicXML features that are not represented are reported as warnings rather than silently dropped: grace notes, repeats/endings (not expanded), pedal, and dynamics (constant velocity). BWV 846 uses none of them.
- Seeking does not re-strike notes that began before the seek point and would still be sounding.
- The audio/visual alignment relies on the browser's reported `outputLatency`. Bluetooth output may still lag.
- The layout targets desktop landscape screens (≥ 1100 px wide).
- The edition's tempo marks are editorial. The *rit.* toggle turns them off.
