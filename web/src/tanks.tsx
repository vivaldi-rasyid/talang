import type { CSSProperties } from 'react';
import type { Split } from '../../shared/money.ts';
import { Money } from './ui.tsx';

export const tankWords = {
  tax: { name: 'Tax', line: 'collected so far' },
  wages: { name: 'Wages', line: 'earned by the crew' },
  free: { name: 'Yours', line: '' },
} as const;
const order = ['tax', 'wages', 'free'] as const;

/**
 * One main pipe with a branch for each tank. A branch is as long as the money in it, all three on the same scale.
 * Where a tank should hold more than it does, the missing length is dashed. Where it holds enough, a tick shows how much is spoken for.
 */
export function Tanks({ levels, marks = {}, full }: { levels: Split; marks?: Partial<Split>; full?: number }) {
  const top = full ?? Math.max(...order.flatMap((k) => [levels[k], marks[k] ?? 0]), 1);
  const part = (n: number) => Math.min(1, Math.max(0, n / top));
  const long = (n: number) => `${part(n) * 100}%`;
  return (
    <ul className="tanks">
      {order.map((k) => {
        const mark = marks[k] ?? 0;
        const short = mark > levels[k];
        return (
          <li key={k} className={k} style={{ '--end': part(Math.max(levels[k], mark)) } as CSSProperties}>
            <div className="run" aria-hidden="true">
              <i className="full" style={{ width: long(levels[k]) }} />
              {short && <i className="missing" style={{ width: long(mark - levels[k]) }} />}
              {!short && mark > 0 && <i className="tick-at" style={{ left: long(mark) }} />}
            </div>
            <div className="tank-label">
              <h3>{tankWords[k].name}</h3>
              <p className="amount"><Money cents={levels[k]} /></p>
              {marks[k] !== undefined && <p className={short ? 'need short' : 'need'}><Money cents={mark} /> {tankWords[k].line}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The same split as one length of pipe, for places where the branches would be too much. */
export function SplitBar({ split, label }: { split: Split; label: string }) {
  const total = split.tax + split.wages + split.free;
  return (
    <div className="split">
      <p>{label}</p>
      <div className="split-bar" aria-hidden="true">{order.map((k) => <i key={k} className={k} style={{ flexGrow: total ? split[k] : 1 }} />)}</div>
      <dl>{order.map((k) => <div key={k} className={k}><dt>{tankWords[k].name}</dt><dd><Money cents={split[k]} /></dd></div>)}</dl>
    </div>
  );
}
