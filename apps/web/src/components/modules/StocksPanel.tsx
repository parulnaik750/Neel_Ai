'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, TrendingDown, TrendingUp } from 'lucide-react';
import type { StockQuote } from '@nova/shared';

const WATCHLIST = ['NVDA', 'AAPL', 'MSFT', 'GOOGL', 'RELIANCE.NS', '^NSEI'];

export function StocksPanel() {
  const [symbol, setSymbol] = useState('NVDA');
  const [quote, setQuote] = useState<StockQuote | null>(null);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStock = useCallback(async (targetSymbol: string, withAnalysis = true) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/stocks?symbol=${encodeURIComponent(targetSymbol)}&analyze=${withAnalysis}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        quote?: StockQuote;
        analysis?: string | null;
        error?: string;
      };
      if (!res.ok || !data.quote) {
        throw new Error(data.error ?? 'Failed to fetch stock data');
      }
      setQuote(data.quote);
      setAnalysis(data.analysis ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock request failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadStock('NVDA', true);
    }, 0);
    return () => clearTimeout(t);
  }, [loadStock]);

  const renderSvgChart = (history: Array<{ date: string; close: number }>) => {
    if (history.length < 2) return null;
    const width = 560;
    const height = 130;
    const values = history.map((h) => h.close);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;

    const points = history
      .map((h, i) => {
        const x = (i / (history.length - 1)) * width;
        const y = height - ((h.close - min) / span) * (height - 20) - 10;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const isPositive = values[values.length - 1] >= values[0];
    const stroke = isPositive ? '#00ff9d' : '#f87171';

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full">
        <polyline fill="none" stroke={stroke} strokeWidth="2.5" points={points} />
      </svg>
    );
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
            STOCK MARKET INTELLIGENCE
          </h2>
          <p className="text-xs text-zinc-400">
            Real-time market quotes &amp; 30-day trend analysis powered by Gemini StockAgent
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadStock(symbol, true);
          }}
          className="flex items-center gap-2"
        >
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="Ticker (e.g. NVDA)"
            className="w-36 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
          >
            <Search className="h-3.5 w-3.5" /> Analyze
          </button>
        </form>
      </div>

      {/* Watchlist Pills */}
      <div className="flex flex-wrap gap-1.5">
        {WATCHLIST.map((sym) => (
          <button
            key={sym}
            onClick={() => {
              setSymbol(sym);
              void loadStock(sym, true);
            }}
            className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition ${
              quote?.symbol === sym
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600'
            }`}
          >
            {sym}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-cyan-300">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          Fetching live market feed &amp; computing Gemini analysis...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {quote && (
        <div className="space-y-3">
          <div className="rounded-xl border border-zinc-800 bg-black/60 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-lg font-bold text-white">
                  {quote.symbol}{' '}
                  <span className="text-xs font-normal text-zinc-400">• {quote.name}</span>
                </div>
                <div className="font-mono text-[10px] text-zinc-500">
                  STATE: {quote.marketState} • SOURCE: {quote.source.toUpperCase()}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-2xl font-bold text-cyan-300">
                  {quote.price} <span className="text-xs">{quote.currency}</span>
                </div>
                <div
                  className={`flex items-center justify-end gap-1 font-mono text-xs ${
                    quote.change >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {quote.change >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5" />
                  )}
                  {quote.change >= 0 ? '+' : ''}
                  {quote.change} ({quote.changePercent}%)
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-zinc-900 bg-zinc-950/80 p-2">
              {renderSvgChart(quote.history)}
            </div>
          </div>

          {analysis && (
            <div className="rounded-xl border border-cyan-500/20 bg-zinc-950/90 p-3.5">
              <div className="mb-1.5 font-mono text-[11px] font-semibold text-cyan-300">
                GEMINI STOCKAGENT COMMENTARY
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200">
                {analysis}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
