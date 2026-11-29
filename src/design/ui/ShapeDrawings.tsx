// What is needed to cut each shaped part from its enclosing rectangle.
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { DesignedPart, ShapePoint } from '../core/toParts';

/** An edge's length, and its angle to the length of the part when it is slanted. */
export function edgeInfo(a: ShapePoint, b: ShapePoint) {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const slanted = dx > 1e-6 && dy > 1e-6;
  return { length: Math.hypot(dx, dy), angle: slanted ? (Math.atan2(dy, dx) * 180) / Math.PI : null };
}

export function ShapeDrawings({ locale, parts }: { locale: Locale; parts: DesignedPart[] }) {
  const shaped = parts.filter((p) => p.shape);
  if (shaped.length === 0) return null;
  const n = (value: number) => formatNumber(locale, value, 1);

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t(locale, 'drawing.title')}</h2>
        <button type="button" className="btn print:hidden" onClick={() => window.print()}>
          {t(locale, 'drawing.print')}
        </button>
      </div>
      <p className="muted">{t(locale, 'drawing.hint')}</p>
      {shaped.map((part) => {
        const shape = part.shape!;
        const margin = Math.max(part.length, part.width) * 0.09;
        const size = Math.max(part.length, part.width) / 32;
        // y runs up on the drawing, from the lower left corner of the rectangle.
        const at = (p: ShapePoint) => ({ x: p.x, y: part.width - p.y });
        return (
          <figure key={part.boardIds[0]} className="flex break-inside-avoid flex-col gap-2">
            <figcaption className="text-sm font-semibold">
              {part.name}: {n(part.length)} × {n(part.width)} × {n(part.thickness!)},{' '}
              {part.quantity} ×, {part.material}
            </figcaption>
            <svg
              viewBox={`${-margin} ${-margin} ${part.length + 2 * margin} ${part.width + 2 * margin}`}
              className="max-h-96 w-full"
              role="img"
              aria-label={part.name}
            >
              <rect
                width={part.length}
                height={part.width}
                fill="none"
                stroke="#64748b"
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
              <polygon
                points={shape.map((p) => `${at(p).x},${at(p).y}`).join(' ')}
                fill="#f1f5f9"
                stroke="#0f172a"
                vectorEffect="non-scaling-stroke"
              />
              {shape.map((p, i) => {
                const a = at(p);
                const b = at(shape[(i + 1) % shape.length]!);
                return (
                  <g key={i}>
                    {p.band && (
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="#0f172a"
                        strokeWidth={5}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <circle cx={a.x} cy={a.y} r={size / 4} />
                    <text x={a.x + size / 3} y={a.y - size / 3} fontSize={size}>
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="overflow-x-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t(locale, 'drawing.point')}</th>
                    <th>{t(locale, 'drawing.along')}</th>
                    <th>{t(locale, 'drawing.across')}</th>
                    <th>{t(locale, 'drawing.edge')}</th>
                    <th>{t(locale, 'drawing.edgeLength')}</th>
                    <th>{t(locale, 'drawing.angle')}</th>
                    <th>{t(locale, 'drawing.banded')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shape.map((p, i) => {
                    const j = (i + 1) % shape.length;
                    const edge = edgeInfo(p, shape[j]!);
                    return (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        <td>{n(p.x)}</td>
                        <td>{n(p.y)}</td>
                        <td>
                          {i + 1}–{j + 1}
                        </td>
                        <td>{n(edge.length)}</td>
                        <td>{edge.angle === null ? '' : `${n(edge.angle)}°`}</td>
                        <td>{p.band ? t(locale, 'drawing.yes') : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </figure>
        );
      })}
    </section>
  );
}
