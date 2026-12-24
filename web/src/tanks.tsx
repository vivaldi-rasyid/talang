import { useEffect, useRef, useState } from 'react';
import type { Split } from '../../shared/money.ts';
import { Money } from './ui.tsx';

export const tankWords = {
  tax: { name: 'Tax', line: 'collected so far' },
  wages: { name: 'Wages', line: 'earned by the crew' },
  free: { name: 'Yours', line: '' },
} as const;
const order = ['tax', 'wages', 'free'] as const;

/**
 * Three tanks under one gutter, all on the same dollar scale, so a tank that looks twice as full holds twice as much.
 * The mark on a tank is what it should hold.
 */
export function Tanks({ levels, marks = {}, full, inflow, big = false }: {
  levels: Split; marks?: Partial<Split>; full?: number; inflow?: string; big?: boolean;
}) {
  const top = full ?? Math.max(...order.flatMap((k) => [levels[k], marks[k] ?? 0]), 1) * 1.12;
  const height = (n: number) => `${Math.min(100, Math.max(0, (n / top) * 100))}%`;

  // Water runs through the pipes only while an amount is changing.
  const key = order.map((k) => levels[k]).join();
  const last = useRef(key);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    setRunning(true);
    const t = setTimeout(() => setRunning(false), 900);
    return () => clearTimeout(t);
  }, [key]);

  return (
    <div className={`tanks${big ? ' big' : ''}${running ? ' running' : ''}`}>
      <div className="gutter">{inflow && <span>{inflow}</span>}</div>
      <ul>
        {order.map((k) => {
          const mark = marks[k];
          const short = mark !== undefined && mark > levels[k];
          return (
            <li key={k} className={k}>
              <i className="pipe" aria-hidden="true" />
              <div className="tank" aria-hidden="true">
                <i className="water" style={{ height: height(levels[k]) }} />
                {mark !== undefined && mark > 0 && <i className="mark" style={{ bottom: height(mark) }} />}
              </div>
              <div className="tank-label">
                <h3>{tankWords[k].name}</h3>
                <p className="amount"><Money cents={levels[k]} /></p>
                {mark !== undefined && <p className={short ? 'need short' : 'need'}><Money cents={mark} /> {tankWords[k].line}</p>}
                {k === 'free' && !big && <p className="need">what’s left</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The same split as one bar, for places where the tanks would be too much. */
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
