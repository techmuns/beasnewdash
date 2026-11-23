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
  marketCap: number | null; // ₹ crore
  revenueGrowthPct: number | null;
  profitGrowthPct: number | null;
  netMarginPct: number | null;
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

export interface AppData {
  history: History;
  fundamentals: Fundamentals | null;
  metadata: Metadata | null;
}
