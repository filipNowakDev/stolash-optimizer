// Sheets and dimension lines. Everything is in millimetres of paper.
import type { ReactNode } from 'react';

/** A4 landscape inside its margins. */
export const SHEET = { width: 277, height: 190 };
/** The same paper stood up, for what is taller than wide. */
export const PORTRAIT = { width: 190, height: 275 };
export const TEXT = 3;

export const THIN = { stroke: '#000', strokeWidth: 0.18, fill: 'none' } as const;
export const THICK = { stroke: '#000', strokeWidth: 0.45, fill: 'none' } as const;

/** One printed page, drawn in paper millimetres. */
export function Sheet({
  label,
  portrait,
  children,
}: {
  label: string;
  portrait?: boolean;
  children: ReactNode;
}) {
  const paper = portrait ? PORTRAIT : SHEET;
  return (
    <section
      className={portrait ? 'sheet upright mx-auto w-full max-w-3xl print:max-w-none' : 'sheet'}
      aria-label={label}
    >
      <svg
        viewBox={`0 0 ${paper.width} ${paper.height}`}
        className="w-full bg-white"
        fontFamily="sans-serif"
        fontSize={TEXT}
      >
        <rect width={paper.width} height={paper.height} {...THIN} />
        {children}
      </svg>
    </section>
  );
}

/** The name of what is drawn, in the bottom right corner. */
export function TitleBlock({ lines, portrait }: { lines: string[]; portrait?: boolean }) {
  const paper = portrait ? PORTRAIT : SHEET;
  const height = lines.length * 4.4 + 2;
  // Across the whole foot of a standing sheet, where there is no room beside it.
  const wide = portrait ? paper.width : 130;
  return (
    <g>
      <rect x={paper.width - wide} y={paper.height - height} width={wide} height={height} {...THIN} />
      {lines.map((line, i) => (
        <text
          key={i}
          x={paper.width - wide + 2}
          y={paper.height - height + 4.6 + i * 4.4}
          fontWeight={i === 0 ? 'bold' : undefined}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

const tick = (x: number, y: number) => (
  <line x1={x - 0.9} y1={y + 0.9} x2={x + 0.9} y2={y - 0.9} {...THICK} />
);

/** A dimension from `x1` to `x2` drawn at height `at`, with lines down to `from`. */
export function Across(props: { x1: number; x2: number; at: number; from: number; text: string }) {
  const { x1, x2, at, from, text } = props;
  const narrow = Math.abs(x2 - x1) < text.length * 1.9;
  return (
    <g>
      <line x1={x1} y1={from} x2={x1} y2={at + 1.5} {...THIN} />
      <line x1={x2} y1={from} x2={x2} y2={at + 1.5} {...THIN} />
      <line x1={x1} y1={at} x2={x2} y2={at} {...THIN} />
      {tick(x1, at)}
      {tick(x2, at)}
      <text x={(x1 + x2) / 2} y={narrow ? at + TEXT + 0.6 : at - 0.8} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

/** A dimension from `y1` to `y2` drawn at `at`, with lines across to `from`. */
export function Up(props: { y1: number; y2: number; at: number; from: number; text: string }) {
  const { y1, y2, at, from, text } = props;
  const middle = (y1 + y2) / 2;
  return (
    <g>
      <line x1={from} y1={y1} x2={at - 1.5} y2={y1} {...THIN} />
      <line x1={from} y1={y2} x2={at - 1.5} y2={y2} {...THIN} />
      <line x1={at} y1={y1} x2={at} y2={y2} {...THIN} />
      {tick(at, y1)}
      {tick(at, y2)}
      <text transform={`translate(${at - 0.8} ${middle}) rotate(-90)`} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}
