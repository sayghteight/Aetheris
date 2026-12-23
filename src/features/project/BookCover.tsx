import React from 'react';
import { Layers } from 'lucide-react';
import './library.css';

/** Paletas de las cubiertas: dos tonos y la tinta del texto. */
const COVER_PALETTES = [
  { from: '#3a2c8f', to: '#16103d', ink: '#f1e9d6' },
  { from: '#a8502f', to: '#4a1d12', ink: '#f6e6d2' },
  { from: '#1f6b61', to: '#0b2e2b', ink: '#e4f1e8' },
  { from: '#59606f', to: '#262a35', ink: '#e9e9ee' },
  { from: '#7a2f52', to: '#33101f', ink: '#f6e0e8' },
  { from: '#2f5d7a', to: '#122a3a', ink: '#dfeaf2' },
  { from: '#6b5a1f', to: '#2e2610', ink: '#f3ecd2' },
  { from: '#3f6b2e', to: '#1a2e12', ink: '#e6f2de' },
];

/** Cubierta estable: la misma novela siempre tiene la misma paleta. */
export const coverPalette = (seed: string) => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return COVER_PALETTES[Math.abs(hash) % COVER_PALETTES.length];
};

/** La cubierta de una novela. */
export const BookCover: React.FC<{ title: string; author?: string | null }> = ({ title, author }) => {
  const palette = coverPalette(title);

  return (
    <div
      className="lib-book"
      style={{ background: `linear-gradient(160deg, ${palette.from}, ${palette.to} 70%)` }}
    >
      <div
        className="flex h-full flex-col justify-end p-5 pl-8"
        style={{ color: palette.ink }}
      >
        <p className="lib-serif text-xl font-semibold leading-tight line-clamp-3">{title}</p>
        {author && <p className="mt-1 text-xs opacity-70">{author}</p>}
      </div>
    </div>
  );
};

/**
 * La cubierta de una saga.
 *
 * No es un libro: son varios. Por eso lleva el emblema de la saga y el lomo
 * de las novelas que la forman, para que se distinga de una novela de un
 * vistazo.
 */
export const SagaCover: React.FC<{
  title: string;
  author?: string | null;
  label: string;
  count?: number;
}> = ({ title, author, label, count }) => {
  const palette = coverPalette(`saga:${title}`);

  return (
    <div
      className="lib-book"
      style={{ background: `linear-gradient(160deg, ${palette.from}, ${palette.to} 70%)` }}
    >
      <div className="flex h-full flex-col justify-between p-5 pl-8" style={{ color: palette.ink }}>
        <div className="flex items-start justify-between gap-2">
          <span className="rounded-full border border-white/30 bg-black/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em]">
            {label}
          </span>
          {typeof count === 'number' && (
            <span className="rounded-full border border-white/20 bg-black/20 px-2 py-0.5 text-[10px] font-semibold tabular-nums">
              {count}
            </span>
          )}
        </div>

        <div>
          <Layers className="mb-2 h-5 w-5 opacity-70" />
          <p className="lib-serif text-xl font-semibold leading-tight line-clamp-3">{title}</p>
          {author && <p className="mt-1 text-xs opacity-70">{author}</p>}
        </div>
      </div>
    </div>
  );
};
