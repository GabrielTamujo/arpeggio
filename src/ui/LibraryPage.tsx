import { LIBRARY, type Piece } from '../data/library';
import { AppHeader } from './AppHeader';
import { pieceHref } from './router';

function PieceCard({ piece }: { piece: Piece }) {
  const tags = ['Score', 'Piano roll', ...(piece.harmony ? ['Harmony analysis'] : [])];
  return (
    <a className="piece-card" href={pieceHref(piece.id)}>
      <div className="piece-cover">
        {piece.image && <img src={piece.image} alt={`Portrait of ${piece.composer}`} loading="lazy" />}
        <span className={`level level-${piece.level.toLowerCase()}`}>{piece.level}</span>
      </div>
      <div className="piece-body">
        <span className="eyebrow">{piece.composer}</span>
        <h2>{piece.title}</h2>
        <p className="piece-meta">
          {piece.catalog} · {piece.key} · {piece.measures} measures
        </p>
        {piece.collection && <p className="piece-collection">{piece.collection}</p>}
        <p className="piece-description">{piece.description}</p>
        <div className="piece-foot">
          <ul className="tags">
            {tags.map((t) => (
              <li key={t} className="tag">
                {t}
              </li>
            ))}
          </ul>
          <span className="piece-open">Open →</span>
        </div>
      </div>
    </a>
  );
}

export function LibraryPage() {
  return (
    <div className="library-page">
      <AppHeader />
      <main className="library">
        <div className="library-intro">
          <h1>Library</h1>
          <p className="muted">
            {LIBRARY.length} {LIBRARY.length === 1 ? 'piece' : 'pieces'} to listen to, read and study.
          </p>
        </div>
        <div className="piece-grid">
          {LIBRARY.map((p) => (
            <PieceCard key={p.id} piece={p} />
          ))}
        </div>
      </main>
    </div>
  );
}
