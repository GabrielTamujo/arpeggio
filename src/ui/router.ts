import { useEffect, useState } from 'react';

export type Route = { page: 'library' } | { page: 'piece'; id: string };

export function parseHash(hash: string): Route {
  const match = hash.match(/^#\/piece\/([^/?#]+)/);
  return match ? { page: 'piece', id: decodeURIComponent(match[1]) } : { page: 'library' };
}

export const pieceHref = (id: string) => `#/piece/${encodeURIComponent(id)}`;
export const LIBRARY_HREF = '#/';

/** Hash-based routing: works with `vite preview` and offline builds without server rewrites. */
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
