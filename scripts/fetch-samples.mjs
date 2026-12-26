// Downloads the subset of the Salamander Grand Piano samples used by the app
// (C2–C6, every minor third) into public/samples/salamander/.
// Salamander Grand Piano V3 by Alexander Holm, CC-BY 3.0, via the Tone.js audio repository.
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = 'https://tonejs.github.io/audio/salamander/';
const OUT = new URL('../public/samples/salamander/', import.meta.url);
const NAMES = ['C', 'Ds', 'Fs', 'A'];
const files = [];
for (let octave = 2; octave <= 5; octave++) for (const n of NAMES) files.push(`${n}${octave}.mp3`);
files.push('C6.mp3');

await mkdir(OUT, { recursive: true });
for (const file of files) {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${BASE + file}`);
  await writeFile(new URL(file, OUT), new Uint8Array(await res.arrayBuffer()));
  console.log(`  ${file}`);
}
console.log(`Downloaded ${files.length} samples to ${OUT.pathname}`);
