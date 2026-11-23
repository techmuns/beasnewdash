#!/usr/bin/env node
// build-events.mjs -> public/data/events.json
//
// A small CURATED macro-event calendar used purely as overlay markers for
// context on the price lines: RBI monetary-policy (MPC) decision days, US Fed
// (FOMC) decision days, and a couple of big fixed India market events (Union
// Budget). These are scheduled, published dates — curated here rather than
// scraped so the overlay is stable and dependency-free. Dates beyond today are
// the published/announced schedule; a marker's job is context, not precision to
// the minute.

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/events.json');

// RBI MPC decision days (announcement/last day of each bi-monthly meeting).
const RBI = [
  '2024-02-08', '2024-04-05', '2024-06-07', '2024-08-08', '2024-10-09', '2024-12-06',
  '2025-02-07', '2025-04-09', '2025-06-06', '2025-08-06', '2025-10-01', '2025-12-05',
  '2026-02-06', '2026-04-08', '2026-06-05', '2026-08-05', '2026-10-07', '2026-12-04',
];

// US FOMC decision days (second day of each meeting).
const FED = [
  '2024-01-31', '2024-03-20', '2024-05-01', '2024-06-12', '2024-07-31', '2024-09-18', '2024-11-07', '2024-12-18',
  '2025-01-29', '2025-03-19', '2025-05-07', '2025-06-18', '2025-07-30', '2025-09-17', '2025-10-29', '2025-12-10',
  '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
];

// Big fixed India market events.
const GLOBAL = [
  { date: '2025-02-01', label: 'Union Budget 2025' },
  { date: '2026-02-01', label: 'Union Budget 2026' },
];

const events = [
  ...RBI.map((date) => ({ date, label: 'RBI rate decision', kind: 'RBI' })),
  ...FED.map((date) => ({ date, label: 'US Fed decision', kind: 'FED' })),
  ...GLOBAL.map((g) => ({ ...g, kind: 'GLOBAL' })),
].sort((a, b) => (a.date < b.date ? -1 : 1));

const payload = {
  generatedAt: new Date().toISOString(),
  source: 'Curated schedule — RBI MPC & US FOMC decision days, Union Budget. Overlay markers for context.',
  events,
};

mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, JSON.stringify(payload, null, 0) + '\n');
console.log(`events.json written: ${events.length} markers (RBI ${RBI.length}, FED ${FED.length}, GLOBAL ${GLOBAL.length})`);
console.log(`-> ${OUT_PATH}`);
