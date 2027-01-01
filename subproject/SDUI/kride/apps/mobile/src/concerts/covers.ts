import { coverOf, type Cover } from './concerts';

/** 표지 8색. 웹 app/styles/tokens.css 의 --cover-* 와 같은 값이다(webParity 시험이 맞춰 본다). */
export const COVER_COLORS: Record<Cover, { bg: string; on: '#FFFFFF' | '#111111' }> = {
  cobalt: { bg: '#2340FF', on: '#FFFFFF' },
  violet: { bg: '#6B2FE3', on: '#FFFFFF' },
  magenta: { bg: '#D6157F', on: '#FFFFFF' },
  forest: { bg: '#0B6B52', on: '#FFFFFF' },
  tangerine: { bg: '#FF7A1A', on: '#111111' },
  butter: { bg: '#FFCB2E', on: '#111111' },
  mint: { bg: '#5FE0B0', on: '#111111' },
  sky: { bg: '#7CC4FF', on: '#111111' },
};
export const coverColors = (artist?: string | null) => COVER_COLORS[coverOf(artist)];
