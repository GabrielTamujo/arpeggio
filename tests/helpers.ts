import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Reads a file relative to the project root. */
export const readProjectFile = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
