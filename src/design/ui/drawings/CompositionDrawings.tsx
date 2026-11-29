// The printable set for a whole composition: how it stands, from the front and
// from above, what it is made of, and then each box's own sheets.
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import { planOf, resolve, type Composition } from '../../core/composition';
import { buildBox } from '../../core/box';
import type { Board } from '../../core/cabinet';
import { paint } from '../../core/finish';
import { extent } from '../../core/frame';
import { legsOf } from '../../core/legs';
import { outfitted } from '../../core/panels';
import { plinthBoards, plinthFinish, tuckLegs } from '../../core/plinth';
import { toParts } from '../../core/toParts';
import { surfacesOf } from '../batch';
import { seenFromFront } from '../Elevation';
import { namesFor } from '../names';
import { frontCuts, hardwareRows, withStock } from '../hardware';
import { HardwareTable } from '../HardwareTable';
import type { BoxDrawing, Drill } from './BoxSheets';
import { Across, PORTRAIT, Sheet, TEXT, THICK, THIN, TitleBlock, Up } from './dimensions';
import { PrintSet, type Project } from './PrintSet';

interface Props {
  locale: Locale;
  compositions: { composition: Composition; title: string }[];
  onClose: () => void;
}

/** Room round a view for its dimensions and the title. */
const LEFT = 26;
const TOP = 14;
const WIDE = 144;
const TALL = 215;

const balloon = (x: number, y: number, label: number) => (
  <g key={label}>
    <circle cx={x} cy={y} r={4} fill="#fff" stroke="#000" strokeWidth={0.4} />
    <text x={x} y={y + TEXT * 0.36} textAnchor="middle" fontWeight="bold">
      {label}
    </text>
  </g>
);

/** The values from the least up, each once. */
const marks = (values: number[]) =>
  [...values].sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1]! > 0.5);

/** One composition's sheets: how it stands, what it is made of, and its boxes. */
function projectOf(locale: Locale, composition: Composition, title: string): Project {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const resolved = resolve(composition);
  // A box without a name goes by its number.
  const names = new Map(
    resolved.map((r, i) => [r.placed.id, r.box.name.trim() || t(locale, 'compose.box', { n: i + 1 })]),
  );
  const plinth = plinthBoards(composition, resolved);
  const own = composition.plinth?.surface;
  const plinthWords = namesFor(locale, '', plinthFinish(resolved), own ? [own] : []);
  const plinthParts = toParts(paint(plinth, plinthFinish(resolved)), plinthWords);

  // Boxes of one design are drawn once, and say where each of them stands.
  const alike = new Map<string, number[]>();
  resolved.forEach((r, i) => {
    const key = JSON.stringify({ ...r.box, id: '' });
    alike.set(key, [...(alike.get(key) ?? []), i]);
  });
  const boxes: BoxDrawing[] = [...alike.values()].map((places) => {
    const r = resolved[places[0]!]!;
    const { box } = r;
    const built = buildBox(box).boards ?? [];
    const numbers = places.map((i) => i + 1).join(', ');
    return {
      key: r.placed.id,
      name: names.get(r.placed.id)!,
      note: `${t(locale, 'drawings.inComposition', { numbers })}${
        places.length > 1 ? `, ${t(locale, 'drawings.copies', { n: places.length })}` : ''
      }`,
      size: box.params,
      boards: paint([...outfitted(built, box), ...legsOf(box.params)], box.finish),
      names: namesFor(locale, box.name, box.finish, surfacesOf(box)),
    };
  });

  const west = Math.min(...resolved.map((r) => r.position.x));
  const east = Math.max(...resolved.map((r) => r.position.x + r.size.x));
  const low = Math.min(0, ...resolved.map((r) => r.position.y));
  const high = Math.max(...resolved.map((r) => r.position.y + r.size.y));
  const rear = Math.min(...resolved.map((r) => r.position.z));
  const front = Math.max(...resolved.map((r) => r.position.z + r.size.z));
  const across = east - west;

  /** Box by box, so that one's doors never meet another's drawers. */
  const bought = (how: Drill) => ({
    rows: resolved.flatMap((r) => hardwareRows(locale, r.boards, r.box.params.W, how.joint)),
    cuts: resolved.flatMap((r) => frontCuts(locale, r.boards, `${title}: ${names.get(r.placed.id)!}`)),
  });

  const lead = (project: string, sheet: (n: number) => string, how: Drill) => {
    const own = bought(how);
    const hardware = withStock(locale, own.rows, own.cuts).rows;
    const whose = `${t(locale, 'drawings.project')}: ${project.trim() || title}`;
    const block = (name: string, scale: number, n: number) => (
      <TitleBlock
        lines={[name, whose, `${t(locale, 'drawings.scale', { n: formatNumber(locale, 1 / scale, 1) })} · ${sheet(n)}`]}
      />
    );

    // From the front: every board, the nearer over the farther.
    const s = Math.min(WIDE / across, TALL / (high - low));
    const x = (value: number) => LEFT + (value - west) * s;
    const y = (value: number) => TOP + (high - value) * s;
    const seen = tuckLegs(composition, resolved)
      .flatMap((r) =>
        seenFromFront(r.boards, r.position, r.origin, r.frame)
          .filter((b) => b.material !== 'back' && (!b.hardware || b.role === 'leg'))
          .map((b) => ({ ...b, x: b.x + r.position.x, y: b.y + r.position.y, key: `${r.placed.id}:${b.id}` })),
      )
      .sort((a, b) => a.depth - b.depth);
    const upright = composition.plinth?.sides.includes('front') ? plinth.map((b) => extent(b)) : [];
    const columns = marks(
      resolved.filter((r) => Math.abs(r.position.y) < 0.5).flatMap((r) => [r.position.x, r.position.x + r.size.x]),
    );

    // Every level a box starts, stands on its plinth or ends at.
    const rows = marks(
      resolved.flatMap((r) => [r.position.y, r.position.y + r.legs, r.position.y + r.size.y]),
    );

    // From above, the wall at the top of the sheet.
    const p = Math.min(WIDE / across, TALL / (front - rear));
    const px = (value: number) => LEFT + (value - west) * p;
    const pz = (value: number) => TOP + (value - rear) * p;
    const outline = (points: { x: number; z: number }[]) => points.map((q) => `${px(q.x)},${pz(q.z)}`).join(' ');

    return (
      <>
        <Sheet label={t(locale, 'drawings.compositionFront')}>
          {seen.map((b) => (
            <rect
              key={b.key}
              x={x(b.x)}
              y={y(b.y + b.height)}
              width={b.width * s}
              height={b.height * s}
              {...THIN}
              fill="#fff"
            />
          ))}
          {upright
            .filter((e) => e.x[1] - e.x[0] > 50)
            .map((e, i) => (
              <rect
                key={`plinth-${i}`}
                x={x(e.x[0])}
                y={y(e.y[1])}
                width={(e.x[1] - e.x[0]) * s}
                height={(e.y[1] - e.y[0]) * s}
                {...THIN}
                fill="#fff"
              />
            ))}
          {resolved.map((r) => (
            <rect
              key={r.placed.id}
              x={x(r.position.x)}
              y={y(r.position.y + r.size.y)}
              width={r.size.x * s}
              height={r.size.y * s}
              {...THICK}
            />
          ))}
          {resolved.map((r, i) => balloon(x(r.position.x + r.size.x / 2), y(r.position.y + r.size.y / 2), i + 1))}
          {columns.slice(1).map((to, i) => (
            <Across key={to} x1={x(columns[i]!)} x2={x(to)} at={y(low) + 6} from={y(low)} text={mm(to - columns[i]!)} />
          ))}
          <Across x1={x(west)} x2={x(east)} at={y(low) + 14} from={y(low)} text={mm(across)} />
          <Up y1={y(high)} y2={y(low)} at={LEFT - 8} from={LEFT} text={mm(high - low)} />
          {rows.length > 2 &&
            rows
              .slice(1)
              .map((to, i) => (
                <Up key={to} y1={y(to)} y2={y(rows[i]!)} at={x(east) + 8} from={x(east)} text={mm(to - rows[i]!)} />
              ))}
          {block(t(locale, 'drawings.compositionFront'), s, 1)}
        </Sheet>

        <Sheet label={t(locale, 'drawings.compositionPlan')}>
          <line x1={px(west)} x2={px(east)} y1={pz(rear)} y2={pz(rear)} stroke="#000" strokeWidth={1.2} />
          {resolved.map((r) => (
            <polygon key={r.placed.id} points={outline(planOf(r))} {...THICK} />
          ))}
          {plinth.map((b: Board) => {
            const e = extent(b);
            return (
              <rect
                key={b.id}
                x={px(e.x[0])}
                y={pz(e.z[0])}
                width={(e.x[1] - e.x[0]) * p}
                height={(e.z[1] - e.z[0]) * p}
                {...THIN}
                strokeDasharray="2 1"
              />
            );
          })}
          {resolved.map((r, i) =>
            balloon(px(r.position.x + r.size.x / 2), pz(r.position.z + r.size.z / 2), i + 1),
          )}
          <Across x1={px(west)} x2={px(east)} at={pz(front) + 10} from={pz(front)} text={mm(across)} />
          <Up y1={pz(rear)} y2={pz(front)} at={LEFT - 8} from={LEFT} text={mm(front - rear)} />
          <text x={8} y={PORTRAIT.height - 22}>
            {t(locale, 'drawings.planNote')}
          </text>
          {block(t(locale, 'drawings.compositionPlan'), p, 2)}
        </Sheet>

        <section className="sheet mx-auto w-full max-w-3xl bg-white p-6 text-sm print:max-w-none" aria-label={t(locale, 'drawings.compositionList')}>
          <h2 className="mb-2 font-semibold">{t(locale, 'drawings.compositionList')}</h2>
          <p className="mb-2">
            {whose} · {sheet(3)}
          </p>
          <table className="data w-full">
            <thead>
              <tr>
                <th>{t(locale, 'drawings.col.number')}</th>
                <th>{t(locale, 'library.name')}</th>
                <th>{t(locale, 'design.W')}</th>
                <th>{t(locale, 'design.H')}</th>
                <th>{t(locale, 'design.D')}</th>
              </tr>
            </thead>
            <tbody>
              {resolved.map((r, i) => (
                <tr key={r.placed.id}>
                  <td>{i + 1}</td>
                  <td>{names.get(r.placed.id)}</td>
                  <td>{mm(r.box.params.W)}</td>
                  <td>{mm(r.box.params.H)}</td>
                  <td>{mm(r.box.params.D)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {plinthParts.length > 0 && (
            <>
              <h3 className="mt-3 font-semibold">{t(locale, 'plinth.title')}</h3>
              <table className="data w-full">
                <thead>
                  <tr>
                    {(['material', 'length', 'width', 'thickness', 'quantity'] as const).map((role) => (
                      <th key={role}>{t(locale, `role.${role}`)}</th>
                    ))}
                    <th>{t(locale, 'design.banded')}</th>
                  </tr>
                </thead>
                <tbody>
                  {plinthParts.map((part, i) => (
                    <tr key={i}>
                      <td>{part.material}</td>
                      <td>{mm(part.length)}</td>
                      <td>{mm(part.width)}</td>
                      <td>{mm(part.thickness!)}</td>
                      <td>{part.quantity}</td>
                      <td>
                        {Object.keys(part.edges)
                          .map((edge) => t(locale, `edge.${edge as 'left' | 'right' | 'top' | 'bottom'}`))
                          .join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {hardware.length > 0 && (
            <>
              <h3 className="mt-3 font-semibold">{t(locale, 'design.hardware')}</h3>
              <HardwareTable locale={locale} rows={hardware} />
            </>
          )}
        </section>
      </>
    );
  };

  return { key: composition.id, title, boxes, hardware: bought, lead: { pages: 3, render: lead } };
}

export default function CompositionDrawings({ locale, compositions, onClose }: Props) {
  const projects = compositions.map(({ composition, title }) => projectOf(locale, composition, title));
  return <PrintSet locale={locale} projects={projects} onClose={onClose} />;
}
