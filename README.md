# Token Launch Radar

Token Launch Radar reads a sealed DefiLlama snapshot and ranks protocols that have no token yet. It keeps protocols that record neither a CoinGecko id nor a ticker, and it drops bridges, liquid staking and restaking, exchange products, wrapped or staked names, and versioned pools.

Value model (v1): implied value is the protocol's TVL scaled by a fixed base multiple, then adjusted for clamped 7-day TVL change and for how long the protocol has been listed. The same function scores every rankable protocol. Nothing in the snapshot is treated as a signal by itself.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```
