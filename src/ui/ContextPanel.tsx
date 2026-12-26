import { useMemo, useState } from 'react';
import { diatonicDegree, harmonicField, parseKey } from '../harmony/keys';
import { regionsAt, segmentAt } from '../harmony/query';
import type { Harmony, HarmonySegment } from '../harmony/types';
import { measureAtTick } from '../model/timeline';
import type { Score } from '../model/types';
import { usePlayhead, type PlayheadClock } from './playhead';

const INVERSIONS = ['root position', 'first inversion', 'second inversion', 'third inversion'];
const FUNCTION_LABEL: Record<string, string> = {
  tonic: 'Tonic',
  predominant: 'Predominant',
  dominant: 'Dominant',
  other: 'Other',
};

interface Props {
  score: Score;
  harmony: Harmony;
  clock: PlayheadClock;
}

/** Current key, its diatonic harmonic field and the details of the sounding chord. */
export function ContextPanel({ score, harmony, clock }: Props) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(true);

  usePlayhead(clock, (tick) => {
    const seg = segmentAt(harmony.segments, tick);
    const i = seg ? harmony.segments.indexOf(seg) : -1;
    if (i !== index) setIndex(i);
  });

  const segment: HarmonySegment | undefined = harmony.segments[index];
  const next = harmony.segments[index + 1];
  const regions = segment ? regionsAt(harmony.regions, segment.startTick) : null;
  const key = useMemo(() => (segment ? parseKey(segment.localKey) : null), [segment]);
  const field = useMemo(() => (key ? harmonicField(key) : []), [key]);
  const degree = segment && key ? diatonicDegree(segment.romanNumeral, segment.chordTones, key) : null;

  if (!segment || !key) {
    return (
      <aside className="context-panel">
        <p className="muted">No harmonic annotation at this position.</p>
      </aside>
    );
  }

  const measure = measureAtTick(score.measures, segment.startTick);
  const endMeasure = measureAtTick(score.measures, segment.endTick - 1);

  return (
    <aside className="context-panel" aria-label="Harmonic context">
      <header className="key-header">
        <span className="eyebrow">Local key</span>
        <h2>{segment.localKey}</h2>
        {regions?.tonicization && (
          <span className="badge" title={regions.tonicization.annotation}>
            tonicizing {regions.tonicization.key}
          </span>
        )}
        {regions?.established?.annotation && <p className="region-note">{regions.established.annotation}</p>}
      </header>

      <section>
        <span className="eyebrow">Harmonic field</span>
        <ol className="field">
          {field.map((c) => (
            <li key={c.degree} className={c.degree === degree ? 'current' : ''} title={c.tones.join(' – ')}>
              <span className="roman">{c.roman}</span>
              <span className="symbol">{c.symbol}</span>
            </li>
          ))}
        </ol>
        {degree === null && (
          <p className="outside">
            <strong>{segment.romanNumeral}</strong> lies outside the diatonic field of {segment.localKey}.
          </p>
        )}
      </section>

      <section className={`chord-card fn-${segment.function ?? 'other'}`}>
        <div className="chord-head">
          <div>
            <div className="chord-symbol">{segment.chordSymbol}</div>
            <div className="chord-roman">{segment.romanNumeral}</div>
          </div>
          <button className="link" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? 'Less' : 'More'}
          </button>
        </div>
        {expanded && (
          <dl>
            {segment.function && (
              <>
                <dt>Function</dt>
                <dd>{FUNCTION_LABEL[segment.function]}</dd>
              </>
            )}
            {segment.inversion !== undefined && (
              <>
                <dt>Position</dt>
                <dd>{INVERSIONS[segment.inversion]}</dd>
              </>
            )}
            <dt>Chord tones</dt>
            <dd>{segment.chordTones.map(pretty).join(' · ')}</dd>
            {segment.nonChordTones?.length ? (
              <>
                <dt>Non-chord tones</dt>
                <dd>{segment.nonChordTones.map(pretty).join(' · ')}</dd>
              </>
            ) : null}
            <dt>Span</dt>
            <dd>{measure === endMeasure ? `m. ${measure.number}` : `mm. ${measure.number}–${endMeasure.number}`}</dd>
            {segment.annotation && (
              <>
                <dt>Note</dt>
                <dd>{segment.annotation}</dd>
              </>
            )}
          </dl>
        )}
      </section>

      {next && (
        <p className="next-chord">
          Next: <strong>{next.chordSymbol}</strong> <span className="muted">{next.romanNumeral}</span>
        </p>
      )}

      <footer className="analysis-status">
        {harmony.reviewStatus === 'draft' ? 'Draft analysis, not yet independently reviewed.' : 'Reviewed analysis.'}
      </footer>
    </aside>
  );
}

const pretty = (note: string) => note.replace('#', '♯').replace(/b$/, '♭');
