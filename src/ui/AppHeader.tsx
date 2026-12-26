import type { ReactNode } from 'react';
import { LIBRARY_HREF } from './router';

/** Three rising note-heads: a broken chord, drawn in the accent color. */
function Mark() {
  return (
    <svg className="brand-mark" viewBox="0 0 28 24" aria-hidden="true">
      <ellipse cx="5" cy="19" rx="4" ry="3" transform="rotate(-20 5 19)" />
      <ellipse cx="14" cy="13" rx="4" ry="3" transform="rotate(-20 14 13)" />
      <ellipse cx="23" cy="7" rx="4" ry="3" transform="rotate(-20 23 7)" />
    </svg>
  );
}

export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="app-header">
      <a className="brand" href={LIBRARY_HREF} aria-label="Arpeggio library">
        <Mark />
        <span className="brand-name">Arpeggio</span>
      </a>
      {children && <div className="app-header-trail">{children}</div>}
    </header>
  );
}
