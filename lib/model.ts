// Snapshot types and the filters that decide which protocols are rankable.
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
