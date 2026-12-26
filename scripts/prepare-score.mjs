// Builds public/score/bwv846.musicxml from the music21 corpus file.
//
// Source: music21/corpus/bach/bwv846.mxl (a MuseScore 1.3 export of
// musescore.com/score/117279). That encoding has 34 measures: it omits the
// dominant-pedal measure G2–D3–G3–C4–F4 (m. 26 in the Bach-Gesellschaft
// edition). This script inserts it by cloning measure 25 (G2–E3–G3–C4–E4),
// moving E3→D3 and E4→F4, and renumbers the following measures.
//
// Usage: node scripts/prepare-score.mjs [path-to-local-bwv846.mxl]
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';

const SOURCE_URL =
  'https://raw.githubusercontent.com/cuthbertLab/music21/master/music21/corpus/bach/bwv846.mxl';
const EXPECTED_SHA256 = '286535dfb99cf841bfa9848e4cd71ddb2339c476a123971cb326b3d85e410018';
const OUT = new URL('../public/score/bwv846.musicxml', import.meta.url);

async function loadSource() {
  const local = process.argv[2];
  if (local) return new Uint8Array(await readFile(local));
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${SOURCE_URL}`);
  return new Uint8Array(await res.arrayBuffer());
}

function extractScore(mxl) {
  const files = unzipSync(mxl);
  const container = strFromU8(files['META-INF/container.xml']);
  const rootPath = container.match(/full-path="([^"]+)"/)?.[1];
  if (!rootPath || !files[rootPath]) throw new Error('MXL container has no root score file');
  return strFromU8(files[rootPath]);
}

function replaceOnce(text, pattern, replacement, label) {
  const matches = text.match(new RegExp(pattern.source, 'g')) ?? [];
  if (matches.length === 0) throw new Error(`Patch failed: no match for ${label}`);
  return text.replace(new RegExp(pattern.source, 'g'), replacement);
}

function patch(xml) {
  const measureRe = /<measure number="(\d+)"[\s\S]*?<\/measure>/g;
  const measures = [...xml.matchAll(measureRe)];
  if (measures.length !== 34) throw new Error(`Expected 34 source measures, found ${measures.length}`);

  const m25 = measures.find((m) => m[1] === '25');
  let clone = m25[0]
    .replace(/<print[\s\S]*?<\/print>\s*/, '')
    .replace('<measure number="25"', '<measure number="26"');
  // RH: E4 → F4; LH upper voice: E3 → D3. Measure 25 has no accidentals.
  if (/<alter>/.test(clone)) throw new Error('Measure 25 unexpectedly contains alterations');
  clone = replaceOnce(clone, /<step>E<\/step>(\s*)<octave>4<\/octave>/, '<step>F</step>$1<octave>4</octave>', 'E4');
  clone = replaceOnce(clone, /<step>E<\/step>(\s*)<octave>3<\/octave>/, '<step>D</step>$1<octave>3</octave>', 'E3');

  let out = '';
  let last = 0;
  for (const m of measures) {
    const n = Number(m[1]);
    out += xml.slice(last, m.index);
    out += n > 25 ? m[0].replace(`<measure number="${n}"`, `<measure number="${n + 1}"`) : m[0];
    if (n === 25) out += '\n    ' + clone;
    last = m.index + m[0].length;
  }
  out += xml.slice(last);

  const note =
    'Patched by scripts/prepare-score.mjs: inserted measure 26 (G2-D3-G3-C4-F4), ' +
    'omitted in the source encoding; measures 26-34 renumbered 27-35.';
  // <miscellaneous> is the last child of <identification>.
  out = out.replace('</identification>', `  <miscellaneous><miscellaneous-field name="piano-studio-patch">${note}</miscellaneous-field></miscellaneous>\n    </identification>`);
  return out;
}

const mxl = await loadSource();
const sha = createHash('sha256').update(mxl).digest('hex');
if (sha !== EXPECTED_SHA256) {
  console.warn(`Warning: source SHA-256 ${sha} differs from the reviewed file ${EXPECTED_SHA256}`);
}
const xml = patch(extractScore(mxl));
const count = (xml.match(/<measure number=/g) ?? []).length;
await writeFile(OUT, xml);
console.log(`Wrote ${OUT.pathname} (${count} measures)`);
