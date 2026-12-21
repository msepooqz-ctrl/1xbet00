import React from 'react';
import { GameArtworkId } from '../types';
import { GAMES_CATALOG } from '../data/games';

interface GameArtworkProps {
  id: GameArtworkId;
  alt?: string;
  loading?: 'eager' | 'lazy';
  className?: string;
}

const COVER_MAP: Record<GameArtworkId, { src: string; title: string }> = GAMES_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = { src: item.coverImage, title: item.title };
    return acc;
  },
  {} as Record<GameArtworkId, { src: string; title: string }>
);

export const GameArtwork: React.FC<GameArtworkProps> = ({
  id,
  alt,
  loading = 'eager',
  className = ''
}) => {
  const entry = COVER_MAP[id];
  return (
    <img
      src={entry.src}
      alt={alt ?? entry.title}
      loading={loading}
      decoding="async"
      draggable={false}
      width={600}
      height={400}
      className={`absolute inset-0 h-full w-full object-cover ${className}`}
    />
  );
};
