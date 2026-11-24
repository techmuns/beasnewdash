// Shapes of the committed JSON feeds in public/data/.

export interface TickerSeries {
  name: string;
  sector: string;
  dates: string[];
  close: (number | null)[];
  volume: (number | null)[];
  deliveryPct: (number | null)[];
  deliveryQty: (number | null)[];
}

export interface History {
  generatedAt: string;
  source: string;
  tickers: Record<string, TickerSeries>;
}

export interface FundamentalsRow {
  sector: string;
  sectorKind?: 'financial' | 'other';
  marketCap: number | null; // ₹ crore
  revenueGrowthPct: number | null;
  profitGrowthPct: number | null;
  netMarginPct: number | null;
  roePct?: number | null;
  // The headline profitability metric, sector-aware: ROE for banks/insurers,
  // net margin for everyone else.
  profitability?: { label: string; value: number | null; basis: string };
}

export interface Fundamentals {
  generatedAt: string;
  source: string;
  tickers: Record<string, FundamentalsRow>;
}

export interface Metadata {
  generatedAt: string;
  phase: number;
  tickers: { key: string; name: string; nse: string; sector: string }[];
  dateRange: { from: string | null; to: string | null };
  tradingDays: number;
  feeds: { history: string | null; fundamentals: string | null };
  sources: string[];
}

// ---- Phase 2 feeds ----
export interface Deal {
  date: string;
  clientName: string | null;
  side: 'BUY' | 'SELL' | null;
  quantity: number | null;
  price: number | null;
  dealType: 'bulk' | 'block';
  after5dPct: number | null;
}
export interface Deals {
  generatedAt: string;
  source: string;
  tickers: Record<string, Deal[]>;
}

export interface ResultReaction {
  priceMovePct: number | null;
  volumeSpikeX: number | null;
  deliveryPct: number | null;
  reactDate?: string | null;
}
export interface ResultRow {
  quarter: string;
  resultDate: string | null;
  revenue: number | null;
  netProfit: number | null;
  revenueYoYPct: number | null;
  profitYoYPct: number | null;
  tag: 'Strong' | 'Solid' | 'Mixed' | 'Weak';
  reaction: ResultReaction;
}
export interface Results {
  generatedAt: string;
  source: string;
  reactionConvention?: string;
  tickers: Record<string, ResultRow[]>;
}

export interface MarketEvent {
  date: string;
  label: string;
  kind: 'RBI' | 'FED' | 'GLOBAL';
}
export interface Events {
  generatedAt: string;
  source: string;
  events: MarketEvent[];
}

export interface BrokerCall {
  date: string | null;
  broker: string;
  ticker: string;
  rating: string | null;
  stance: 'bullish' | 'neutral' | 'bearish' | null;
  targetPrice: number | null;
  upsidePct: number | null;
  headline: string;
  oneLineThesis?: string | null;
  resultView?: 'beat' | 'inline' | 'miss' | null;
  url?: string;
  via?: 'text' | 'pdf';
  kind?: 'initiation' | 'view';
}
export interface Brokers {
  generatedAt: string;
  source: string;
  channel: string;
  latestId: number | null;
  windowDays: number;
  note: string | null;
  tickers: Record<string, BrokerCall[]>;
}

export interface Vix {
  generatedAt: string;
  source: string;
  dates: string[];
  close: number[];
}

// ---- Phase 3 feeds ----
export interface BigMoveWhy {
  status: 'reported' | 'possible' | 'unknown';
  reason: string | null;
  source: { label: string; url: string | null; kind?: string; date?: string; publisher?: string | null; at?: string | null } | null;
  note?: string;
  evidenceCount?: number;
}
export interface BigMove {
  ticker: string;
  date: string;
  movePct: number;
  direction: 'up' | 'down';
  volumeSpikeX: number | null;
  deliveryPct: number | null;
  close: number | null;
  why: BigMoveWhy;
}
export interface BigMoves {
  generatedAt: string;
  source: string;
  thresholdPct: number;
  aiConfigured: boolean;
  webSearch?: string;
  munsVerified: boolean;
  tickers: Record<string, BigMove[]>;
}

export interface SectorMemberSummary {
  ticker: string;
  name: string;
  core: boolean;
  earningsAvgAbsMovePct: number | null;
  earningsVolSpikeX: number | null;
  earningsN: number;
  rbiAvgAbsMovePct: number | null;
  rbiN: number;
  fedAvgAbsMovePct: number | null;
  fedN: number;
}
export interface Sector {
  color: string;
  members: { ticker: string; name: string; core: boolean }[];
  earnings: { avgAbsMovePct: number | null; avgVolumeSpikeX: number | null; quarters: number };
  events: { RBI: { avgAbsMovePct: number | null; n: number }; FED: { avgAbsMovePct: number | null; n: number } };
  perMember: SectorMemberSummary[];
  lowConfidence: boolean;
  skipped: { ticker: string; reason: string }[];
}
export interface Sectors {
  generatedAt: string;
  source: string;
  note?: string;
  sectors: Record<string, Sector>;
}

export interface AppData {
  history: History;
  fundamentals: Fundamentals | null;
  metadata: Metadata | null;
  deals: Deals | null;
  results: Results | null;
  events: Events | null;
  brokers: Brokers | null;
  vix: Vix | null;
  bigMoves: BigMoves | null;
  sectors: Sectors | null;
}
