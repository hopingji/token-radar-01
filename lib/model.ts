// Snapshot types, pre-token filters, and the v1 peer-multiple board.
// Deterministic: no clocks and no randomness.

/** One protocol row from the sealed snapshot. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Fixed knobs named the way the radar dossier describes a model. Scoring uses the peer formula. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

/**
 * Growth weight 0.5 is `1 + change_7d * 0.005`. Floors -60 and 80 are the
 * percents that hit growth multipliers 0.7 and 1.4. Maturity is a log curve
 * on a 30-day unit, bounded from 0.8 to 1.2; a missing age uses 0.9.
 */
export const MODEL: ModelConstants = {
  base_multiple: 1,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 80,
  maturity_floor: 0.8,
  maturity_range: 0.4,
  maturity_days: 30,
  unknown_age_days: 0,
};

/** Value model label stored on the radar payload. */
export const MODEL_VERSION = "v1";

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: "pre-token";
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    peer_n: number;
    peer_median: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** Compact board row for the dashboard payload. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  base_multiple: number;
  peer_n: number;
  peer_median: number;
}

/** A protocol that already has a token, shown apart from the ranked board. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard renders from one snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Categories the house treats as bridges, staking wrappers, or exchanges. */
const EXCLUDED_CATEGORIES: ReadonlySet<string> = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

/** Exchange names a product name may start with. */
const EXCHANGE_PREFIXES: readonly string[] = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

/** A name ending in a release marker such as " V2", " v3.1", or " 2.0". */
const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whole word "wrapped", "staked", or "staking", in any case. */
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;

/** Pseudo-observations of the global median mixed into a thin category. */
const SHRINK_PRIOR = 8;

const MULTIPLE_MIN = 0.02;
const MULTIPLE_MAX = 2;
/**
 * Cap on a peer multiple before any median. 5.0 sits just under the 95th
 * percentile (5.13) of the 144 tokenized peers. Rain's 400.20x Prediction
 * Market multiple is the tail this trims.
 */
const PEER_MULTIPLE_CAP = 5.0;
const DAY_MS = 86_400_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asFiniteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Parse snapshot JSON and check the fields the model relies on.
 * Throws Error when the text is not JSON or the shape is wrong.
 */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`snapshot is not valid JSON: ${detail}`);
  }
  if (!isRecord(raw)) {
    throw new Error("snapshot must be a JSON object");
  }
  if (typeof raw.as_of !== "string") {
    throw new Error("snapshot.as_of must be a string");
  }
  if (typeof raw.source !== "string") {
    throw new Error("snapshot.source must be a string");
  }
  if (typeof raw.floor_usd !== "number" || !Number.isFinite(raw.floor_usd)) {
    throw new Error("snapshot.floor_usd must be a number");
  }
  if (!Array.isArray(raw.protocols)) {
    throw new Error("snapshot.protocols must be an array");
  }
  if (!Array.isArray(raw.watchlist) || raw.watchlist.some((item) => typeof item !== "string")) {
    throw new Error("snapshot.watchlist must be an array of strings");
  }

  const protocols: SnapshotProtocol[] = raw.protocols.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`snapshot.protocols[${index}] must be an object`);
    }
    if (typeof item.slug !== "string") {
      throw new Error(`snapshot.protocols[${index}].slug must be a string`);
    }
    if (typeof item.name !== "string") {
      throw new Error(`snapshot.protocols[${index}].name must be a string`);
    }
    if (typeof item.tvl_usd !== "number" || !Number.isFinite(item.tvl_usd)) {
      throw new Error(`snapshot.protocols[${index}].tvl_usd must be a number`);
    }
    const chains = Array.isArray(item.chains)
      ? item.chains.filter((chain): chain is string => typeof chain === "string")
      : [];
    return {
      slug: item.slug,
      name: item.name,
      category: asStringOrNull(item.category),
      chains,
      tvl_usd: item.tvl_usd,
      change_7d: asFiniteOrNull(item.change_7d),
      mcap_usd: asFiniteOrNull(item.mcap_usd),
      listed_at: asStringOrNull(item.listed_at),
      gecko_id: asStringOrNull(item.gecko_id),
      symbol: asStringOrNull(item.symbol),
    };
  });

  return {
    as_of: raw.as_of,
    source: raw.source,
    floor_usd: raw.floor_usd,
    protocols,
    watchlist: raw.watchlist,
  };
}

/** True when the record has no CoinGecko id and no ticker. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/**
 * True when the protocol is a bridge, a staking or wrapped product,
 * an exchange-named product, or a versioned pool of another protocol.
 */
export function isDerivativeOrExcluded(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (DERIVATIVE_WORD.test(p.name)) return true;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) return true;
  if (VERSION_MARKER.test(p.name)) return true;
  return false;
}

/** True when the protocol is pre-token and not a derivative or excluded product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isDerivativeOrExcluded(p);
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Median of a non-empty list. Even counts use the mean of the two central values. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

interface CategoryPeers {
  n: number;
  median: number;
}

interface PeerTable {
  globalMedian: number;
  byCategory: Map<string, CategoryPeers>;
}

/** Market-cap / TVL for every protocol that already has a token and a positive TVL. */
function peerTable(protocols: readonly SnapshotProtocol[]): PeerTable {
  const all: number[] = [];
  const grouped = new Map<string, number[]>();
  for (const protocol of protocols) {
    if (protocol.mcap_usd === null || protocol.tvl_usd <= 0) continue;
    const rawMultiple = protocol.mcap_usd / protocol.tvl_usd;
    const multiple = rawMultiple > PEER_MULTIPLE_CAP ? PEER_MULTIPLE_CAP : rawMultiple;
    all.push(multiple);
    if (protocol.category === null) continue;
    const bucket = grouped.get(protocol.category);
    if (bucket === undefined) grouped.set(protocol.category, [multiple]);
    else bucket.push(multiple);
  }
  const globalMedian = all.length > 0 ? median(all) : 1;
  const byCategory = new Map<string, CategoryPeers>();
  for (const [category, multiples] of grouped) {
    byCategory.set(category, { n: multiples.length, median: median(multiples) });
  }
  return { globalMedian, byCategory };
}

/**
 * Per-category peer-median multiple, winsorized at 5x, shrunk k=8 toward
 * the global median, then clamped to [0.02, 2.0].
 * A null category, or a category with no peers, uses the global median.
 */
function baseMultiple(category: string | null, peers: PeerTable): number {
  let raw = peers.globalMedian;
  if (category !== null) {
    const bucket = peers.byCategory.get(category);
    if (bucket !== undefined && bucket.n > 0) {
      raw = (bucket.n * bucket.median + SHRINK_PRIOR * peers.globalMedian) / (bucket.n + SHRINK_PRIOR);
    }
  }
  return clamp(raw, MULTIPLE_MIN, MULTIPLE_MAX);
}

/** Peer count and the winsorized category median. No peers: count 0 and the global median. */
function peerEvidence(category: string | null, peers: PeerTable): { n: number; median: number } {
  if (category === null) return { n: 0, median: peers.globalMedian };
  const bucket = peers.byCategory.get(category);
  if (bucket === undefined || bucket.n === 0) return { n: 0, median: peers.globalMedian };
  return { n: bucket.n, median: bucket.median };
}

/** Whole days from listed_at to as_of. Null when the listing date is absent or not a date. */
function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  const listedMs = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(asOfMs) || !Number.isFinite(listedMs)) return null;
  return Math.floor((asOfMs - listedMs) / DAY_MS);
}

/** `clamp(1 + change_7d * 0.005, 0.7, 1.4)`, with a missing change treated as 0. */
function growthOf(change7d: number | null): { growthPct: number; growthMultiplier: number } {
  const growthPct = change7d === null || !Number.isFinite(change7d) ? 0 : change7d;
  return { growthPct, growthMultiplier: clamp(1 + growthPct * 0.005, 0.7, 1.4) };
}

/** 0.9 when age is unknown; otherwise a log curve of age, clamped to [0.8, 1.2]. */
function maturityMultiplier(age: number | null): number {
  if (age === null) return 0.9;
  const inner = 1 + age / 30;
  if (!(inner > 0)) return 0.8;
  return clamp(0.8 + 0.1 * Math.log10(inner), 0.8, 1.2);
}

function chainOf(protocol: SnapshotProtocol): string {
  return protocol.chains.length > 0 ? protocol.chains[0]! : "its main chain";
}

function capitalUsd(tvl: number): number {
  if (tvl >= 1_000_000_000) return 200;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

function holdDays(age: number | null): number {
  if (age === null || age < 0) return 21;
  if (age < 90) return 45;
  if (age < 365) return 30;
  return 21;
}

/** Keep a generated step inside the 40..400 character band. */
function fitStep(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length > 400) return `${trimmed.slice(0, 396).trimEnd()}...`;
  if (trimmed.length < 40) return `${trimmed} Follow the protocol's own page.`;
  return trimmed;
}

/** Two category-specific actions. Callers add the wallet, hold, and log steps. */
function coreSteps(protocol: SnapshotProtocol, chain: string, capital: number): string[] {
  const category = (protocol.category ?? "").toLowerCase();
  const name = protocol.name;
  if (category.includes("dex")) {
    return [
      `Swap a small amount of the native asset for the pool token on ${name} (${chain}), then keep both receipts in the same wallet. Rough gas: $2 to $8. Time: about 15 minutes.`,
      `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain} and leave the position open. The capital stays in the pool. Time: about 20 minutes to set up.`,
    ];
  }
  if (category.includes("lend") || category.includes("cdp") || category.includes("collateral")) {
    return [
      `Supply $${capital} of USDC to ${name} on ${chain} and keep the deposit receipt. Rough gas: $3 to $10. Time: about 15 minutes.`,
      `Borrow a small loop against that ${name} deposit on ${chain}, staying well under the liquidation line. Extra gas about $5. Time: about 20 minutes.`,
    ];
  }
  if (category.includes("yield") || category.includes("farm")) {
    return [
      `Deposit $${capital} into ${name}'s main yield vault on ${chain} and keep the share token. Rough gas: $3 to $10. Time: about 15 minutes.`,
      `Claim or compound once on ${name} after the first day so the position is more than a single deposit. Gas about $3. Time: about 10 minutes.`,
    ];
  }
  if (category.includes("perpetual") || category.includes("deriv")) {
    return [
      `Deposit $${capital} of USDC as margin on ${name} (${chain}) and open one small hedge. Rough gas: $3 to $12. Time: about 20 minutes.`,
      `Close or reduce that ${name} hedge once so the account shows more than a deposit. Extra gas about $4. Time: about 10 minutes.`,
    ];
  }
  return [
    `Open ${name} on ${chain} and use its core product once with $${capital} of funds you can leave in place. Rough gas: $2 to $8. Time: about 20 minutes.`,
    `Repeat one core action on ${name} (a deposit, a swap, or a stake in its own product) so the position is more than a single transaction. Gas about $3. Time: about 10 minutes.`,
  ];
}

/** Four to seven concrete steps. At least two name a dollar or gas cost and a time. */
export function farmSteps(protocol: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(protocol);
  const capital = capitalUsd(protocol.tvl_usd);
  const hold = holdDays(age);
  const steps = [
    `Use a fresh wallet for ${protocol.name} and fund it on ${chain} with only the amount you plan to use. Gas to fund the wallet is usually under $5. Time: about 10 minutes.`,
    ...coreSteps(protocol, chain, capital),
    `Keep the ${protocol.name} position open for at least ${hold} days so the activity spans more than one week. The $${capital} stays deployed. Time: ${hold} days.`,
    `Before moving funds, open ${protocol.name}'s own site for a points or claim page and write the wallet, dates, and transactions in a log. No fee to look. Time: about 10 minutes.`,
  ];
  return steps.map(fitStep);
}

interface Scored {
  protocol: SnapshotProtocol;
  age: number | null;
  implied: number;
  base: number;
  peerN: number;
  peerMedian: number;
  growthPct: number;
  growthMultiplier: number;
  maturityMultiplier: number;
}

/** Rankable protocols, strongest implied value first. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const peers = peerTable(snapshot.protocols);
  const scored: Scored[] = [];
  for (const protocol of snapshot.protocols) {
    if (!isRankable(protocol)) continue;
    const age = ageDays(snapshot.as_of, protocol.listed_at);
    const evidence = peerEvidence(protocol.category, peers);
    const base = baseMultiple(protocol.category, peers);
    const { growthPct, growthMultiplier } = growthOf(protocol.change_7d);
    const maturity = maturityMultiplier(age);
    const implied = Math.round(protocol.tvl_usd * base * growthMultiplier * maturity);
    scored.push({
      protocol,
      age,
      implied,
      base,
      peerN: evidence.n,
      peerMedian: evidence.median,
      growthPct,
      growthMultiplier,
      maturityMultiplier: maturity,
    });
  }
  scored.sort((a, b) => {
    if (b.implied !== a.implied) return b.implied - a.implied;
    if (b.protocol.tvl_usd !== a.protocol.tvl_usd) return b.protocol.tvl_usd - a.protocol.tvl_usd;
    if (a.protocol.slug < b.protocol.slug) return -1;
    if (a.protocol.slug > b.protocol.slug) return 1;
    return 0;
  });
  return scored.map((row, index) => {
    const protocol = row.protocol;
    return {
      rank: index + 1,
      slug: protocol.slug,
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains.slice(),
      tvl_usd: protocol.tvl_usd,
      change_7d: protocol.change_7d,
      mcap_usd: protocol.mcap_usd,
      listed_at: protocol.listed_at,
      gecko_id: protocol.gecko_id,
      symbol: protocol.symbol,
      token_status: "pre-token",
      age_days: row.age,
      implied_value_usd: row.implied,
      model: {
        base_multiple: row.base,
        peer_n: row.peerN,
        peer_median: row.peerMedian,
        growth_pct: row.growthPct,
        growth_multiplier: row.growthMultiplier,
        maturity_multiplier: row.maturityMultiplier,
        age_days: row.age,
      },
      farm_steps: farmSteps(protocol, row.age),
    };
  });
}

function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains.slice(),
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    base_multiple: row.model.base_multiple,
    peer_n: row.model.peer_n,
    peer_median: row.model.peer_median,
  };
}

/** Token-bearing protocols, largest market cap first, kept off the ranked board. */
function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((protocol) => !isPreToken(protocol))
    .sort((a, b) => {
      const aCap = a.mcap_usd ?? -1;
      const bCap = b.mcap_usd ?? -1;
      if (bCap !== aCap) return bCap - aCap;
      if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
      if (a.slug < b.slug) return -1;
      if (a.slug > b.slug) return 1;
      return 0;
    })
    .map((protocol) => ({
      slug: protocol.slug,
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains.slice(),
      tvl_usd: protocol.tvl_usd,
      mcap_usd: protocol.mcap_usd,
      change_7d: protocol.change_7d,
    }));
}

/** The ranked board plus the dashboard payload. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((row) => row.tvl_usd < snapshot.floor_usd).length,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/**
 * The first reason the gate would refuse this board, or null.
 * Checks run in a fixed order: size, ranks, value order, watchlist coverage, farm steps.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return `board has ${board.length} rows, outside 100..4000`;
  }
  if (board.some((row, index) => row.rank !== index + 1)) {
    return `ranks are not exactly 1..${board.length}`;
  }
  const rankSet = new Set(board.map((row) => row.rank));
  if (rankSet.size !== board.length) {
    return `ranks are not exactly 1..${board.length}`;
  }
  const firstValue = board[0]!.implied_value_usd;
  let allEqual = true;
  for (let index = 1; index < board.length; index++) {
    const previous = board[index - 1]!.implied_value_usd;
    const current = board[index]!.implied_value_usd;
    if (current !== firstValue) allEqual = false;
    if (current > previous) {
      return `row ${index + 1} implied value ${current} is above row ${index} implied value ${previous}`;
    }
  }
  if (allEqual) {
    return `all ${board.length} rows share implied value ${firstValue}`;
  }
  const slugs = new Set(board.map((row) => row.slug));
  for (const slug of snapshot.watchlist) {
    if (!slugs.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  for (const row of board) {
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps.length} farm steps`;
    }
    for (const step of row.farm_steps) {
      const length = step.trim().length;
      if (length < 20 || length > 600) return `${row.slug} has a farm step of ${length} characters`;
    }
  }
  return null;
}

/** Dashboard bootstrap script. Key order follows the radar object's own fields. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR_DATA = ${JSON.stringify(radar)};\n`;
}
