// Loads the committed JSON feeds from public/data/ on first paint.
import { useEffect, useState } from 'react';
import type { AppData, History, Fundamentals, Metadata, Deals, Results, Events, Brokers, Vix, BigMoves, Sectors } from '../types';

const base = import.meta.env.BASE_URL || '/';
const url = (f: string) => `${base}data/${f}`.replace(/([^:]\/)\/+/g, '$1');

export type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; data: AppData };

async function fetchJson<T>(f: string): Promise<T> {
  const res = await fetch(url(f), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${f} (${res.status})`);
  return (await res.json()) as T;
}

async function fetchOptional<T>(f: string): Promise<T | null> {
  try {
    const res = await fetch(url(f), { cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function useAppData(): LoadState {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [history, fundamentals, metadata, deals, results, events, brokers, vix, bigMoves, sectors] = await Promise.all([
          fetchJson<History>('history.json'),
          fetchOptional<Fundamentals>('fundamentals.json'),
          fetchOptional<Metadata>('metadata.json'),
          fetchOptional<Deals>('deals.json'),
          fetchOptional<Results>('results.json'),
          fetchOptional<Events>('events.json'),
          fetchOptional<Brokers>('brokers.json'),
          fetchOptional<Vix>('vix.json'),
          fetchOptional<BigMoves>('big-moves.json'),
          fetchOptional<Sectors>('sectors.json'),
        ]);
        if (!alive) return;
        setState({ status: 'ready', data: { history, fundamentals, metadata, deals, results, events, brokers, vix, bigMoves, sectors } });
      } catch (e) {
        if (!alive) return;
        setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return state;
}
