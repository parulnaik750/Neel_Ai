import { NextResponse } from 'next/server';
import { fetchStockQuote } from '@/lib/services/stocks';
import { generateAIResponse } from '@/lib/ai/providers';
import { logActivity } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = url.searchParams.get('symbol') ?? 'NVDA';
  const analyze = url.searchParams.get('analyze') === 'true';

  try {
    const quote = await fetchStockQuote(symbol);
    let analysis: string | null = null;

    if (analyze && process.env.GEMINI_API_KEY?.trim()) {
      const recentCloses = quote.history
        .slice(-10)
        .map((h) => `${h.date}: ${h.close}`)
        .join(', ');

      const aiRes = await generateAIResponse({
        provider: 'gemini',
        systemPrompt:
          'You are NOVA StockAgent, a disciplined market analyst. Provide concise, objective technical & risk analysis based strictly on the provided market data. Remind the user this is informational analysis, not financial advice.',
        messages: [
          {
            role: 'user',
            content: `Analyze ${quote.symbol} (${quote.name}). Current price: ${quote.price} ${quote.currency}, change: ${quote.change} (${quote.changePercent}%), day range: ${quote.dayLow ?? 'N/A'} - ${quote.dayHigh ?? 'N/A'}, recent closes: ${recentCloses}`,
          },
        ],
        temperature: 0.4,
      });
      analysis = aiRes.text;
    }

    await logActivity({
      agent: 'StockAgent',
      action: `Fetched ${quote.symbol} (${quote.price} ${quote.currency})`,
      status: 'success',
    });

    return NextResponse.json({ quote, analysis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Stock lookup failed' },
      { status: 502 }
    );
  }
}
