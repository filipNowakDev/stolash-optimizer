// Shared marks of the cutting schematics.

import type { Edges } from '../core/types';

const PERIOD = 24;
const DEPTH = 11;

/** The wavy line that marks a banded edge, drawn from (0, y) to (length, y). */
export function Banding({ length, y }: { length: number; y: number }) {
  const waves = Math.max(1, Math.round(length / PERIOD));
  const step = length / waves;
  const path = `M0 ${y}` + ` q${step / 4} ${-DEPTH} ${step / 2} 0 t${step / 2} 0`.repeat(waves);
  return <path d={path} fill="none" stroke="#111827" strokeWidth="3" />;
}

/**
 * The banding of an ordered strip: the wholesaler bands its whole length, what
 * is left over included. L1 is at the bottom, L2 at the top.
 */
export function StripBanding({
  strip,
  length,
  height,
}: {
  strip: { edgeL1?: unknown; edgeL2?: unknown };
  length: number;
  height: number;
}) {
  return (
    <>
      {strip.edgeL1 !== undefined && <Banding length={length} y={height - 14} />}
      {strip.edgeL2 !== undefined && <Banding length={length} y={14} />}
    </>
  );
}

/** A cut made in the shop. Dashed, so it survives black and white printing. */
export function OwnCut({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return (
    <line className="own-cut" x1={x1} y1={y1} x2={x2} y2={y2} stroke="#dc2626" strokeWidth="14" strokeDasharray="36 22" />
  );
}

/** The outline of what the wholesaler delivers. */
export function Ordered({ y = 0, length, height }: { y?: number; length: number; height: number }) {
  return <rect className="ordered" y={y} width={length} height={height} fill="none" stroke="#1d4ed8" strokeWidth="14" />;
}

/** Where the shop crosscuts a strip of the given order length. */
export function crossCuts(pieces: { length: number }[], kerf: number, orderLength: number) {
  let end = -kerf;
  return pieces.map((p) => (end += p.length + kerf)).filter((x) => x < orderLength - 1e-6);
}

export function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="30" height="30" fill="#fff" />
      <line className="hatch" y2="30" stroke="#9ca3af" strokeWidth="4" />
    </pattern>
  );
}

interface PieceProps {
  x: number;
  y?: number;
  /** Drawn size. The length runs along the strip. */
  length: number;
  height: number;
  name: string;
  /** Formatted dimensions. */
  lengthText: string;
  widthText: string;
  /** Number of banded long edges: L1 is drawn at the bottom, L2 at the top. */
  banded: 0 | 1 | 2;
  /** For an element cut to size, which of its four edges are banded. */
  edges?: Edges;
  /** The banding is the strip's, and is drawn along the whole of it. */
  carried?: boolean;
}

/** Narrower than this, mm of the board, a piece is lettered to suit. */
const THIN = 180;

/** A part: length on top with its edge mark, width on the left, name bottom right. */
export function Piece({ x, y = 0, length, height, name, lengthText, widthText, banded, edges, carried }: PieceProps) {
  // Seen with the grain running to the right, the left edge is the top one; the
  // bottom and top ends are those on the left and right.
  const [top, bottom] = edges ? [!!edges.left, !!edges.right] : [banded === 2, banded > 0];
  const [start, end] = [!!edges?.bottom, !!edges?.top];
  const marks = ['', '-', '='];
  const mark = marks[Number(top) + Number(bottom)];
  const endMark = marks[Number(start) + Number(end)];
  // A tall narrow piece is lettered bottom to top. `along` and `across` are the
  // room the letters have, and the top one names the size they run along.
  const upright = height > length && length < THIN;
  const [along, across] = upright ? [height, length] : [length, height];
  const [over, aside] = upright
    ? [`${widthText}${endMark}`, `${lengthText}${mark}`]
    : [`${lengthText}${mark}`, `${widthText}${endMark}`];
  // Where there is no height for rows, everything goes on one line.
  const line = across < THIN && along > 5 * across;
  const font = line
    ? Math.min(52, across * 0.5, along / 14)
    : Math.min(52, across / 3.4, along / 4.5);
  const inset = start || (upright && bottom) ? 32 : 14;
  const baseline = across / 2 + font * 0.35;
  // Long names shrink instead of running into the sizes.
  const room = line ? along / 2 - 3 * font - inset : along - 28;
  return (
    <svg x={x} y={y} width={length} height={height}>
      <title>{`${name} ${lengthText} × ${widthText}`.trim()}</title>
      <rect
        className="piece"
        width="100%"
        height="100%"
        fill={top || bottom || start || end ? '#d9ead3' : '#d6deef'}
        stroke="#111827"
        strokeWidth="5"
      />
      {bottom && !(carried && !edges) && <Banding length={length} y={height - 14} />}
      {top && !(carried && !edges) && <Banding length={length} y={14} />}
      {[start && 18, end && length - 18].map(
        (at) =>
          at !== false && (
            <g key={at} transform={`translate(${at} 0) rotate(90)`}>
              <Banding length={height} y={0} />
            </g>
          ),
      )}
      {/* Below this the text is unreadable; the title and piece list still have it. */}
      {font >= 22 && (
        <g
          fontSize={font}
          fill="#111827"
          transform={upright ? `translate(0 ${height}) rotate(-90)` : undefined}
        >
          <text x={along / 2} y={line ? baseline : font + 20} textAnchor="middle">
            {over}
          </text>
          <text x={inset} y={line ? baseline : across / 2 + font / 3}>
            {aside}
          </text>
          <text
            x={along - (end || (upright && top) ? 32 : 14)}
            y={line ? baseline : across - 26}
            textAnchor="end"
            fontSize={Math.max(0, Math.min(font, room / (name.length * 0.55)))}
          >
            {name}
          </text>
        </g>
      )}
    </svg>
  );
}
