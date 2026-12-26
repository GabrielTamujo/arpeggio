# Piano Studio — Proof of Concept

## 1. Project vision

Build a desktop-first web application for studying and understanding piano compositions through synchronized sheet music, falling notes, audio playback, and contextual harmonic analysis.

This is a personal learning and engineering project, not a commercial product. The initial goal is to create a useful, visually clear environment for listening to a piece, reading its score, studying individual hands, and understanding its harmonic structure.

## 2. V1 scope — Listen & Read

V1 implements only automatic playback of the composition. The user does not need to play a physical instrument or provide any input beyond the playback controls.

Use one composition: J. S. Bach's Prelude in C major, BWV 846. Start with the first four measures as a working vertical slice, then support the complete piece. Use a properly licensed MusicXML edition and document its source and license.

### Playback and study controls

- Play, pause, stop, and restart the composition.
- Adjust tempo without changing pitch; display the current BPM.
- Enable or disable a synchronized metronome.
- Select left hand, right hand, or both hands for playback and visualization.
- Navigate to a specific measure or musical position.
- Select and continuously repeat a range of measures.
- Show current measure and playback progress.
- Allow the user to toggle the piano roll and harmonic details independently. Sheet music must always remain visible.

Hand selection should affect audible notes, falling notes, and keyboard highlights consistently. The full score may remain visible with inactive notes visually muted, or offer an isolated staff view where practical. Preserve the full composition's harmonic context even when only one hand is selected.

## 3. Core visual experience

Present three synchronized representations of the same musical timeline:

### Sheet music

- Render actual notation from MusicXML, not a manually drawn approximation.
- Keep the score visible throughout playback.
- Highlight the current musical position and follow it as playback progresses.
- Support navigation by clicking a measure or another clearly defined score position.

### Piano roll and virtual keyboard

- Display falling notes in the style of Synthesia/Guitar Hero.
- Align each note with the corresponding physical pitch on a virtual keyboard, including black keys.
- Use distinct colors for left and right hands.
- Represent duration through note-block length; highlight sounding keys.
- Future notes appear above the keyboard and descend toward a fixed playback line.

### Integrated harmonic analysis

- Display chord annotations in a dedicated lane immediately to the left of the piano roll.
- Chord blocks move with the notes and share the same vertical time scale.
- Each block spans the musical interval it describes, rather than necessarily one measure. Arpeggiated notes may belong to the same harmonic segment.
- Show chord symbol and Roman numeral by default; allow expanded details.
- Represent local tonal regions in an adjacent lane or equivalent synchronized visual treatment, including tonal transitions where supported by the analysis.

## 4. Harmonic analysis

For each harmonic segment, support:

- Chord symbol (e.g., Dm7/C).
- Roman numeral relative to the local key (e.g., ii4/2).
- Chord tones and inversion.
- Harmonic function, when appropriate (tonic, predominant, dominant, or other).
- Local key and optional annotations for secondary dominants, cadences, pivot chords, tonicizations and modulations.

Display the current local key and its diatonic harmonic field, highlighting the current degree when applicable. Chromatic chords need not belong to the diatonic field. Distinguish a temporary tonicization from an established modulation; harmonic interpretations may be ambiguous.

For V1, use curated, reviewed harmonic annotations in JSON with explicit start/end musical positions. Validate them against the chosen score. Do not implement automatic harmonic inference yet. Future analysis may use Python/music21, with the curated data as a reference for evaluation.

## 5. Suggested architecture

Keep V1 local-first and frontend-only. Prefer a small modular TypeScript application, with no backend, authentication, database server, cloud infrastructure or MIDI integration.

```mermaid
flowchart TD
    XML[MusicXML] --> Score[Score model and parser]
    JSON[Curated harmony JSON] --> Harmony[Harmony model]
    Score --> Playback[Playback controller]
    Controls[Study controls] --> Playback
    Clock[Musical transport] <--> Playback
    Playback --> Audio[Audio and metronome]
    Playback --> Views[Sheet music / piano roll / keyboard]
    Harmony --> Views
```

| Module | Responsibility |
|---|---|
| Score | Parse the source, expose notes, measures, voices, staff assignments and stable musical positions. |
| Transport | Own the musical playhead, tempo conversion, scheduling, pause, seek and looping. |
| Playback controller | Coordinate playback state, hand selection and study controls. |
| Audio | Schedule score notes and metronome ticks; stop or cancel stale audio on transport changes. |
| Harmony | Load and query curated chord and tonal intervals. |
| UI | Render synchronized score, piano roll, keyboard, harmony and controls. |

These boundaries are suggestions, not a requirement to create separate services or elaborate frameworks. Keep musical logic independent from rendering where practical. Future MIDI input and evaluation should be able to reuse the score and transport without requiring a rewrite, but do not implement speculative adapters or evaluation engines in V1.

### Suggested stack

- React + TypeScript + Vite.
- OpenSheetMusicDisplay for MusicXML engraving and cursor integration.
- Canvas or SVG for falling notes, keyboard and harmonic lanes.
- Web Audio API or Tone.js for scheduled audio and metronome; use a simple synthesizer or appropriately licensed piano samples.
- React state or Zustand for shared controls and session state.
- Vitest for deterministic tests of timeline, parsing, playback and harmony queries.

Validate current library APIs and compatibility before committing. Reuse existing notation and audio libraries instead of implementing engraving or sound synthesis from scratch.

## 6. Data model and synchronization

Use MusicXML as the canonical score source and normalize it into a shared internal model. The score renderer and playback timeline must share a reliable mapping between musical positions and notation.

Illustrative types:

```ts
type Hand = 'left' | 'right';

interface ScoreNote {
  id: string;
  midiPitch: number;
  startTick: number;
  durationTicks: number;
  measureId: string;
  staff: number;
  voice: string;
  hand: Hand;
}

interface HarmonicSegment {
  startTick: number;
  endTick: number;
  chordSymbol: string;
  romanNumeral: string;
  localKey: string;
  inversion?: number;
  harmonicFunction?: string;
  chordTones?: string[];
  annotation?: string;
}
```

Here, `midiPitch` is simply a standard numeric representation of pitch; it does not require MIDI hardware or MIDI input.

- Use documented ticks per quarter note or rational musical positions that accurately represent the chosen score.
- Preserve rests, durations, simultaneous notes, voices, ties and measure boundaries.
- Derive hand assignments from staff for the chosen piece, with manual overrides if necessary. Staff and hand are not universally equivalent.
- Separate musical time from elapsed real time. Use one authoritative transport for all visualizations and audio.
- Use the audio clock for scheduling and `requestAnimationFrame` for rendering; do not rely on independent UI timers for musical timing.
- Handle tempo changes, pause, seek, hand changes and loop restarts without duplicated notes, stale audio or visual drift.
- Document unsupported MusicXML features rather than silently misplaying them.

## 7. Desktop UX and visual design

Design an original interface optimized for desktop web and landscape screens (e.g., 1440 × 900). No HTML mockup or prescribed visual design is provided. The implementation agent should propose its own layout, visual identity, colors and component design.

The key UX requirements are an always-visible, readable score; accessible playback and study controls; and a piano roll with a time-aligned harmonic lane on its left and a keyboard aligned with note columns at the bottom.

Prioritize musical readability, efficient use of screen space, clear hand differentiation, and intuitive navigation. Avoid unnecessary dashboards, marketing pages or decorative complexity. Propose a layout before investing in visual polish.

## 8. Implementation milestones

1. **Foundation:** scaffold the app, acquire and attribute the reference MusicXML, render the score, and normalize the first four measures.
2. **Playback:** implement the transport, audio, metronome, tempo control, and synchronized score cursor.
3. **Visualization:** implement the falling notes and keyboard using the shared timeline.
4. **Study controls:** add hand isolation, seeking, measure selection and looping; verify synchronization through all state changes.
5. **Harmony:** add curated harmonic segments, chord/degree lane, tonal regions and contextual harmonic field.
6. **Completion:** extend to the full reference composition, test core behavior and refine desktop UX.

## 9. V1 acceptance criteria

- The app runs locally with documented commands and no backend or MIDI device.
- The reference composition is rendered from real musical data and plays audibly.
- Score cursor, sounding notes, keyboard highlights, piano roll and harmonic annotations remain synchronized.
- Tempo changes affect playback speed without changing pitch.
- Left, right and both-hand selections work consistently.
- Measure seeking and looping work without duplicate or hanging notes.
- The optional metronome follows musical beats and tempo.
- Chord and tonal labels are aligned to annotated musical intervals, not hardcoded screen coordinates.
- The current key, degree and harmonic field are understandable during playback.
- The complete reference composition has reviewed harmonic annotations, or any remaining gaps are explicitly identified rather than fabricated.
- Core tests cover parsing, simultaneous notes, rests/ties, tempo conversion, seek, looping and harmony lookup.

## 10. V2 — MIDI and interactive practice (out of scope for V1)

After V1 is working, integrate physical piano input through Web MIDI and add two study modes alongside Listen & Read:

- **Guided Practice:** pause at expected note onsets until the user plays the correct notes; support chords, repeated notes and hand isolation.
- **Performance:** advance at the selected tempo regardless of mistakes; match played notes to expected notes by pitch and timing; report missed, extra, early and late notes, accuracy and difficult measures; recommend passages for repeated study.

V2 can introduce input adapters, note matching, evaluation metrics and session history. Do not implement MIDI permissions, simulated MIDI input, mode selectors for unavailable modes, evaluation reports or placeholder performance statistics in V1.

Further exploration: automatic harmonic analysis, microphone-based polyphonic recognition, score following, expressive timing, dynamics and pedal evaluation, adaptive practice, and importing additional compositions.

## 11. Instructions for the implementation agent

Read this document and inspect the repository. Propose a concise implementation plan, library choices, and original desktop UI concept before coding. Identify technical risks, assumptions, and any changes recommended to this specification.

Build an incremental working vertical slice with real musical data. Prefer simple, testable modules and actual behavior over placeholders. Avoid unnecessary infrastructure and premature abstractions. Do not expand V1 into MIDI or performance evaluation.

Document setup, score/audio attribution, architectural decisions, testing, and limitations in the README. Do not claim hardware tests or musical analysis validation that did not occur.
