// "One-twenty breakout rider" — a slow-breakout bot for agent-fun/bars-replay/v1.
//
// Why slow: on 1-minute cbBTC bars the median absolute move is ~3 bps while a
// full-size round trip costs ~26-40 bps in fee, slippage and pool impact, so
// anything that trades on 1-minute noise bleeds out. Backtesting the kit's dev
// window (1,440 bars, BTC +287 bps overall) showed fast signals losing badly:
// EMA(8/21) crossover lost ~$107 over 72 trades, while buying only genuine
// strength and holding through the chop made money. So this bot trades rarely
// and only with the trend behind it:
//
//   - Entry (flat only): the close makes a new 120-bar high AND the 60-bar
//     return is positive. A new 2-hour high means the move is real, not a
//     1-minute flicker; the 60-bar check keeps it from buying the top of a
//     spike that is already rolling over. One all-in buy, all cash.
//   - Exit (holding only): the whole position is sold when the 60-bar return
//     falls to -100 bps (the trend has turned) or the close drops 200 bps
//     below the highest close since entry (trailing stop). Whichever fires
//     first. No partial exits, no re-entry on the same bar.
//   - Nothing else: no dip buying (mean reversion on 1-minute bars lost
//     ~$400 in backtesting), no take-profit (it cuts the uptrends that pay
//     for the round trips), no leverage, no shorts.
//
// On the dev window this makes 2 trades and about +$35 net in the offline
// simulator (the harness grade is authoritative). Max drawdown ~1.4% in
// simulation, far inside the 25% guardrail. In a flat or falling market it
// mostly sits in cash: the worst simulated regime (the dev window played
// backwards, a -287 bps day) loses ~$29 over 5 trades, against -$33 for
// buy-and-hold, because it refuses most entries while the trend points down.
//
// Everything is deterministic: float64 arithmetic on closes only, no clock,
// no environment, no randomness. Position state is read from the harness's
// own account each batch, so a rejected order is simply retried on the next
// bar while its signal still holds instead of stranding the bot's state.

import { runBars, type BarsState, type Batch, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

/** Entry needs a new high over this many bars (2 hours of 1-minute bars). */
const LOOKBACK_BARS = 120;
/** Trend window for the entry confirmation and the exit signal. */
const TREND_BARS = 60;
/** Exit when the 60-bar return falls to this, in bps. */
const EXIT_BPS = -100;
/** Exit when the close falls this far below the peak since entry, in bps. */
const TRAIL_BPS = 200;
/** Slippage cap on every order, 1% past the close it was decided on. */
const MAX_SLIPPAGE_BPS = 100;
/** Closes kept (need 120 back, plus a margin). */
const HIST_KEEP = 256;

/** Closes in order, latest last. */
const closes: number[] = [];
/** Highest close since the current position was opened (0 while flat). */
let peak = 0;

/** Return over the last `n` closes, in bps, or null without enough history. */
function retBars(n: number): number | null {
  if (closes.length <= n) return null;
  const now = closes[closes.length - 1];
  const then = closes[closes.length - 1 - n];
  return ((now - then) / then) * 10000;
}

/** Highest of the `n` closes before the latest one, or null without enough history. */
function prevHigh(n: number): number | null {
  if (closes.length <= n) return null;
  let m = -Infinity;
  for (let k = closes.length - 1 - n; k < closes.length - 1; k++) {
    if (closes[k] > m) m = closes[k];
  }
  return m;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): (BuyInput | SellInput)[] {
    const symbol = state.hello.symbols[0]!.symbol;
    const bar = batch.bars.find((b) => b.symbol === symbol);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    closes.push(close);
    if (closes.length > HIST_KEEP) closes.shift();
    if (state.warmingUp) return [];

    const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
    const held = state.positions.get(symbol);
    const qty = held?.qty ?? 0n;

    // Holding: update the peak, then check the two exits.
    if (qty > 0n) {
      if (close > peak) peak = close;
      const r60 = retBars(TREND_BARS);
      const trailBps = ((close - peak) / peak) * 10000;
      if ((r60 !== null && r60 <= EXIT_BPS) || trailBps <= -TRAIL_BPS) {
        peak = 0;
        return [{ side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat: a rejected buy leaves us flat, so the peak resets and the entry
    // signal is simply re-checked on the next bar.
    peak = 0;
    const high = prevHigh(LOOKBACK_BARS);
    const r60 = retBars(TREND_BARS);
    if (high !== null && r60 !== null && close >= high && r60 > 0) {
      // All cash, capped at the harness's per-position weight room so the
      // order can never trip the max-weight cap even if the caps change.
      const room = state.weightRoom(symbol);
      const notional = state.cash < room ? state.cash : room;
      if (notional >= minNotional) {
        peak = close;
        return [{ side: 'buy', symbol, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return [];
  },
});
