# Token Launch Radar

Token Launch Radar reads a sealed DefiLlama snapshot and ranks protocols that have no token yet. It keeps protocols that record neither a CoinGecko id nor a ticker, and it drops bridges, liquid staking and restaking, exchange products, wrapped or staked names, and versioned pools.

Value model (v1): each row's base multiple is its category's peer-median mcap/TVL, winsorized at 5x and shrunk k=8 toward the global median, clamped to [0.02, 2.0]. Growth and maturity factors then adjust it. The same function scores every rankable protocol. Nothing in the snapshot is treated as a signal by itself.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```
