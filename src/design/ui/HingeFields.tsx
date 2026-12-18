// Where a door's hinges go: the heights worked out, or set by hand.
import { useEffect, useState } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { Board } from '../core/cabinet';
import type { CustomBoard } from '../core/custom';
import { drill } from '../core/drilling';

interface Props {
  locale: Locale;
  /** The door as the user stored it. */
  board: CustomBoard;
  /** The same door as built, and everything built round it. */
  built: Board[];
  width: number;
  change: (board: CustomBoard) => void;
}

const round = (value: number) => Math.round(value * 10) / 10;
const valid = (value: number) => Number.isFinite(value) && value >= 0;
const parse = (text: string) =>
  text
    .split(/[\s;]+/)
    .filter((part) => part !== '')
    .map((part) => Number(part.replace(',', '.')))
    .filter(valid);

export function HingeFields({ locale, board, built, width, change }: Props) {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const door = built.find((b) => b.id === board.id);
  const [text, setText] = useState((board.hingeAt ?? []).join(' '));
  // Another door chosen, or the heights changed from elsewhere.
  useEffect(() => setText((board.hingeAt ?? []).join(' ')), [board.id, board.hingeAt]);
  if (!door) return null;

  // What the automatic spread gives this door: shown to start from.
  const auto = drill(built.map((b) => (b.id === door.id ? { ...b, hingeAt: undefined } : b)), width, 'confirmat')
    .holes.filter((h) => h.board === door.id && h.kind === 'cup')
    .map((h) => round(h.at.y - door.position.y))
    .sort((a, b) => a - b);

  const commit = (value: string) => {
    const heights = parse(value)
      .filter((at) => at <= door.size.y)
      .map(round);
    const { hingeAt: _, ...plain } = board;
    change(heights.length > 0 ? { ...plain, hingeAt: heights } : plain);
  };

  return (
    <div className="field">
      <label className="field">
        {t(locale, 'panel.hinge.heights')}
        <input
          className="input w-full"
          value={text}
          placeholder={auto.map(mm).join(' ')}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => commit(text)}
          onKeyDown={(event) => event.key === 'Enter' && commit(text)}
        />
      </label>
      <p className="text-xs">{t(locale, 'panel.hinge.heightsNote', { height: mm(door.size.y) })}</p>
      {board.hingeAt && (
        <button type="button" className="btn" onClick={() => commit('')}>
          {t(locale, 'panel.hinge.spread')}
        </button>
      )}
    </div>
  );
}
