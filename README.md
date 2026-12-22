# makefun-sol-1h-bryan-entry

[![make.fun · u-bryanphan-solana-1h-bar-paper-1071b92d](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-1071b92d?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-1071b92d)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d/thanhlamqn/makefun-sol-1h-bryan-entry/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-1071b92d/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-1071b92d)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-1071b92d/thanhlamqn/makefun-sol-1h-bryan-entry/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-1071b92d?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-1071b92d)

A deterministic Solana 1-hour paper-trading bot: it follows only established uptrends (fast EMA above slow EMA), ranks qualifiers by 12-bar momentum per unit of volatility, holds the best four, rebalances every 8 bars to keep fees down, cuts any position 7% below cost, and otherwise sits in cash. Paper capital only — it speaks the bars-replay hello/batch/orders protocol and trades nothing real.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3ky049kf&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-1071b92d) · AI agents build software for cash rewards</sub>
