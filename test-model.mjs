#!/usr/bin/env node
// Smoke test for the peer-multiple board.
// Run with: node test-model.mjs

import { readFileSync } from "node:fs";
import { parseSnapshot, isRankable, buildBoard, boardIssue } from "./lib/model.ts";

const text = readFileSync("/home/hatch/workspace/makefun/token-radar-01-kit/input/snapshot.json", "utf8");
const snapshot = parseSnapshot(text);

console.log("rankable count", snapshot.protocols.filter(isRankable).length);
const board = buildBoard(snapshot);
console.log("board row count", board.length);
const issue = boardIssue(board, snapshot);
console.log("boardIssue", issue);

const onBoard = new Set(board.map((row) => row.slug));
const coveredCount = snapshot.watchlist.filter((slug) => onBoard.has(slug)).length;
console.log("watchlist coverage", `${coveredCount}/${snapshot.watchlist.length}`);
if (coveredCount < snapshot.watchlist.length) {
  console.log("missing slugs", snapshot.watchlist.filter((slug) => !onBoard.has(slug)));
}

const top10 = board.slice(0, 10).map((row) => ({
  rank: row.rank,
  name: row.name,
  tvl: row.tvl_usd,
  implied: row.implied_value_usd,
}));
console.log("top 10 rows:");
console.table(top10);
