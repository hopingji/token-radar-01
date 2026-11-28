# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/hopingji/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/hopingji/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar reads a sealed DefiLlama snapshot and ranks protocols that have no token yet. It keeps protocols that record neither a CoinGecko id nor a ticker, and it drops bridges, liquid staking and restaking, exchange products, wrapped or staked names, and versioned pools.

Value model (v1): each row's base multiple is its category's peer-median mcap/TVL, winsorized at 5x and shrunk k=8 toward the global median, clamped to [0.02, 2.0]. Growth and maturity factors then adjust it. The same function scores every rankable protocol. Nothing in the snapshot is treated as a signal by itself.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=dmg7zrrv&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
