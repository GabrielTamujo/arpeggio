import type { HarmonyFile } from '../harmony/types';
import bwv846Harmony from './bwv846.harmony.json';

export type Level = 'Beginner' | 'Intermediate' | 'Advanced';

export interface Piece {
  /** URL-safe identifier, used in `#/piece/<id>`. */
  id: string;
  title: string;
  composer: string;
  catalog: string;
  key: string;
  /** Collection or larger work the piece belongs to. */
  collection?: string;
  measures: number;
  level: Level;
  description: string;
  /** Card image, e.g. a portrait of the composer. */
  image?: string;
  scoreUrl: string;
  /** Curated analysis; pieces without one open with the harmony views off. */
  harmony?: HarmonyFile;
}

const score = (file: string) => `${import.meta.env.BASE_URL}score/${file}`;
const composerImage = (file: string) => `${import.meta.env.BASE_URL}images/composers/${file}`;

export const LIBRARY: Piece[] = [
  {
    id: 'bwv846',
    title: 'Prelude in C major',
    composer: 'J. S. Bach',
    catalog: 'BWV 846',
    key: 'C major',
    collection: 'The Well-Tempered Clavier, Book I',
    measures: 35,
    level: 'Intermediate',
    description:
      'A continuous broken-chord texture over a slowly moving bass. An ideal first study of harmonic rhythm, voice leading and pedal points.',
    image: composerImage('bach.png'),
    scoreUrl: score('bwv846.musicxml'),
    harmony: bwv846Harmony as HarmonyFile,
  },
  {
    id: 'clair-de-lune',
    title: 'Clair de lune',
    composer: 'Claude Debussy',
    catalog: 'L. 75',
    key: 'D♭ major',
    collection: 'Suite bergamasque',
    measures: 72,
    level: 'Advanced',
    description:
      'A nocturne of floating melody and rich, non-functional harmony in 9/8. A study in voicing, rubato and pedal color.',
    image: composerImage('debussy.png'),
    scoreUrl: score('clair-de-lune.musicxml'),
  },
];

export const findPiece = (id: string) => LIBRARY.find((p) => p.id === id);
