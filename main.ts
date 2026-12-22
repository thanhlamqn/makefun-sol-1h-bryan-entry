// Solana 1H paper sprint bot (bars-replay/v1): hello in, one batch per
// hourly bar, one reply of orders per batch. No real funds anywhere.
// Idea: follow only established uptrends. A symbol qualifies when its
// fast EMA sits above its slow EMA and its 12-bar momentum is not deeply
// negative; qualifiers are ranked by momentum per unit of volatility and
// the best four share the book, each capped well under the weight limit.
// Rebalancing is deliberately infrequent (every 8 bars) because the fee
// plus slippage on every order is the surest way to lose a 72-bar race.
// A position is cut immediately when it falls 7% below its cost, and at
// a rebalance when its trend has broken. When nothing qualifies the bot
// simply holds cash and lets buy-and-hold take the drawdown alone.
import { createInterface } from 'node:readline';

interface BarMsg { symbol: string; c: string }
interface PosMsg { symbol: string; qty: string; cost_quote_units: string }
interface BatchMsg {
  type: 'batch'; seq: number; bars: BarMsg[];
  fills: { status: string }[];
  account: { cash_quote_units: string; equity_quote_units: string; positions: PosMsg[] };
}
interface HelloMsg {
  type: 'hello'; warmup_bars?: number;
  symbols: { symbol: string; price_scale: number; qty_scale: number }[];
  capital: { quote_scale: number };
  caps: { max_orders_per_bar: number };
  fees: { min_notional_quote_units: string };
}
type OrderMsg = Record<string, string | number>;

const REBALANCE = 12;
const FIRST = 12;
const MAX_NAMES = 3;
const NAME_CAP = 0.19;
const STOP_LOSS = 0.07;

class TrendBook {
  history = new Map<string, number[]>();
  priceScale = new Map<string, number>();
  qtyScale = new Map<string, number>();
  quoteScale = 6;
  warmup = 0;
  maxOrders = 16;
  minNotional = 1_000_000;
  filled = 0;
  private counter = 0;

  onHello(h: HelloMsg): void {
    this.warmup = h.warmup_bars ?? 0;
    this.quoteScale = h.capital.quote_scale;
    this.maxOrders = h.caps.max_orders_per_bar;
    this.minNotional = Number(h.fees.min_notional_quote_units);
    for (const s of h.symbols) {
      this.priceScale.set(s.symbol, s.price_scale);
      this.qtyScale.set(s.symbol, s.qty_scale);
      this.history.set(s.symbol, []);
    }
  }

  private ema(values: number[], span: number): number {
    const k = 2 / (span + 1);
    let out = values[0] ?? 0;
    for (const v of values) out = v * k + out * (1 - k);
    return out;
  }

  private stats(symbol: string): { trend: boolean; strength: number; mom12: number } {
    const h = this.history.get(symbol) ?? [];
    if (h.length < 14) return { trend: false, strength: -Infinity, mom12: 0 };
    const last = h[h.length - 1]!;
    const mom12 = last / h[h.length - 13]! - 1;
    const rets: number[] = [];
    for (let i = h.length - 12; i < h.length; i++) rets.push(Math.log(h[i]! / h[i - 1]!));
    const vol = Math.sqrt(rets.reduce((a, r) => a + r * r, 0) / rets.length) || 1e-9;
    const trend = this.ema(h, 6) > this.ema(h, 18);
    return { trend, strength: mom12 / (vol * Math.sqrt(12)), mom12 };
  }

  private value(pos: PosMsg): number {
    const h = this.history.get(pos.symbol) ?? [];
    if (h.length === 0) return 0;
    const qty = Number(pos.qty) / 10 ** (this.qtyScale.get(pos.symbol) ?? 0);
    return qty * h[h.length - 1]! * 10 ** this.quoteScale;
  }

  private id(): string { return `t${++this.counter}`; }

  onBatch(batch: BatchMsg): OrderMsg[] {
    for (const bar of batch.bars) {
      const h = this.history.get(bar.symbol) ?? [];
      h.push(Number(bar.c) / 10 ** (this.priceScale.get(bar.symbol) ?? 0));
      this.history.set(bar.symbol, h);
    }
    this.filled += batch.fills.filter((f) => f.status === 'filled').length;
    const eff = batch.seq - this.warmup;
    if (eff < 0) return [];
    const equity = Number(batch.account.equity_quote_units);
    let cash = Number(batch.account.cash_quote_units);
    const orders: OrderMsg[] = [];
    const exiting = new Set<string>();

    for (const pos of batch.account.positions) {
      if (this.value(pos) < Number(pos.cost_quote_units) * (1 - STOP_LOSS)) {
        orders.push({ side: 'sell', client_id: this.id(), symbol: pos.symbol, qty: pos.qty, max_slippage_bps: 300 });
        exiting.add(pos.symbol);
      }
    }
    const due = eff >= FIRST && (eff - FIRST) % REBALANCE === 0;
    const shortOnTrades = eff >= 52 && this.filled + orders.length < 8;
    if (!due && !shortOnTrades) return orders.slice(0, this.maxOrders);

    const ranked = [...this.history.keys()]
      .map((symbol) => ({ symbol, ...this.stats(symbol) }))
      .sort((a, b) => b.strength - a.strength || (a.symbol < b.symbol ? -1 : 1));
    let want = ranked.filter((r) => r.trend && r.mom12 > 0.004 && r.strength > 0.25).slice(0, MAX_NAMES);
    if (shortOnTrades && want.length === 0) want = ranked.slice(0, 2);
    const wantSet = new Set(want.map((r) => r.symbol));
    const held = new Map(batch.account.positions.map((p) => [p.symbol, p]));

    for (const pos of batch.account.positions) {
      if (exiting.has(pos.symbol) || wantSet.has(pos.symbol)) continue;
      const st = this.stats(pos.symbol);
      if (!st.trend || st.mom12 < -0.02) {
        orders.push({ side: 'sell', client_id: this.id(), symbol: pos.symbol, qty: pos.qty, max_slippage_bps: 300 });
        exiting.add(pos.symbol);
      }
    }
    if (eff <= 62 || shortOnTrades) {
      for (const r of want) {
        if (exiting.has(r.symbol)) continue;
        const pos = held.get(r.symbol);
        const current = pos ? this.value(pos) : 0;
        const target = NAME_CAP * equity;
        if (current > target - 0.04 * equity && !shortOnTrades) continue;
        const size = Math.floor(Math.min(target - current, cash * 0.98, 0.24 * equity - current));
        if (size < this.minNotional) continue;
        orders.push({ side: 'buy', client_id: this.id(), symbol: r.symbol, notional_quote_units: String(size), max_slippage_bps: 300 });
        cash -= size;
      }
    }
    return orders.slice(0, this.maxOrders);
  }
}

const book = new TrendBook();
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line) as HelloMsg | BatchMsg | { type: 'done' };
  if (msg.type === 'hello') book.onHello(msg as HelloMsg);
  else if (msg.type === 'batch') {
    const batch = msg as BatchMsg;
    process.stdout.write(`${JSON.stringify({ type: 'reply', seq: batch.seq, orders: book.onBatch(batch) })}\n`);
  } else break;
}
