import type { StockQuote } from '@nova/shared';
import { sanitizeTickerSymbol } from '@/lib/security/sanitize';

interface YahooChartResult {
  chart?: {
    result?: Array<{
      meta?: {
        symbol?: string;
        shortName?: string;
        longName?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        currency?: string;
        marketState?: string;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string };
  };
}

/**
 * Fetches real market quotes and 30-day history via Yahoo Finance chart API.
 * Falls back cleanly with an honest error if network or symbol lookup fails.
 */
export async function fetchStockQuote(rawSymbol: string): Promise<StockQuote> {
  const symbol = sanitizeTickerSymbol(rawSymbol);
  if (!symbol) {
    throw new Error('Invalid ticker symbol format. Use e.g. AAPL, NVDA, RELIANCE.NS, ^NSEI.');
  }

  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=1mo&interval=1d`;

  const response = await fetch(yahooUrl, {
    headers: {
      'User-Agent': 'NOVA-Assistant/1.0',
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Market data service returned HTTP ${response.status} for ${symbol}.`);
  }

  const payload = (await response.json()) as YahooChartResult;
  const result = payload.chart?.result?.[0];
  if (!result || !result.meta || typeof result.meta.regularMarketPrice !== 'number') {
    const errMsg = payload.chart?.error?.description ?? `No quote found for ${symbol}`;
    throw new Error(errMsg);
  }

  const meta = result.meta;
  const price = meta.regularMarketPrice ?? 0;
  const prevClose = meta.chartPreviousClose ?? price;
  const change = Number((price - prevClose).toFixed(2));
  const changePercent =
    prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

  const timestamps = result.timestamp ?? [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const history: Array<{ date: string; close: number }> = [];

  for (let i = 0; i < timestamps.length; i += 1) {
    const c = closes[i];
    if (typeof c === 'number' && Number.isFinite(c)) {
      history.push({
        date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
        close: Number(c.toFixed(2)),
      });
    }
  }

  return {
    symbol: meta.symbol ?? symbol,
    name: meta.shortName ?? meta.longName ?? symbol,
    price: Number(price.toFixed(2)),
    change,
    changePercent,
    currency: meta.currency ?? 'USD',
    marketState: meta.marketState ?? 'UNKNOWN',
    dayHigh: meta.regularMarketDayHigh ? Number(meta.regularMarketDayHigh.toFixed(2)) : undefined,
    dayLow: meta.regularMarketDayLow ? Number(meta.regularMarketDayLow.toFixed(2)) : undefined,
    volume: meta.regularMarketVolume,
    history,
    source: 'yahoo',
  };
}
