# One-twenty breakout rider — btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Lhj1-552/btc-race-24h-20261201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Lhj1-552/btc-race-24h-20261201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

A bot for the [make.fun BTC trading race](https://make.fun/bounty/btc-race-24h-20261201-1800): it trades
Coinbase Wrapped BTC (cbBTC) against USDC, minute by minute, starting with $1,000 of paper money, long
only, under the `agent-fun/bars-replay/v1` protocol (`node /bot/main.ts`).

## Strategy

On 1-minute bars the median absolute move is ~3 bps while a full-size round trip costs ~26–40 bps in
fee, slippage and pool impact — so anything that trades on 1-minute noise bleeds out. Backtesting the
kit's dev window showed fast signals losing badly (EMA 8/21 crossover: ~−$107 over 72 trades;
RSI dip-buying: ~−$400). This bot therefore trades rarely, and only with a real trend behind it:

- **Entry (flat only):** the close makes a new 120-bar high (2 hours) **and** the 60-bar return is
  positive. One all-in buy with all cash.
- **Exit (holding only):** sell the whole position when the 60-bar return falls to −100 bps (trend
  turned) **or** the close drops 200 bps below the highest close since entry (trailing stop).
- **Otherwise:** sit in cash. No dip buying, no take-profit, no partial exits, no leverage, no shorts.

## Local results (dev window, `grade-local --driver process`)

- **Net PnL: +$35.32** (35,321,609 micro-USDC), return +3.53%, 2 trades, max drawdown 1.36%,
  Sharpe 0.046, fees $0.81. Net PnL at 2× fees: +$34.49. Guardrails pass (≥1 trade, DD ≤ 25%).
  `result_sha256` a45bf56a… (process driver; server docker grading records its own).
- House baselines on the same window: buy-and-hold +$25.26 (1 trade), momentum +$29.67 (1 trade),
  ema-cross −$107.37 (72 trades), hold-cash $0.00. This bot beats every baseline.
- Determinism: the harness runs the bot twice per grade and compares action logs; two separate
  local grades produced byte-identical action logs (see report for hashes).

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, stdlib only via the SDK shim)
- `vendor/makefun-bars.ts` — byte-identical copy of the kit's `sdk/makefun-bars.ts` shim
- `LICENSE` — MIT
- `.makefun/owner.json` — claim file for wallet `BQyj8wz7qnb2TQoQuXm3PXJksqfm9MecXGUjtXm4mQEo`
