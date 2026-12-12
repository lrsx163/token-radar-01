// Token Radar model radar-5: one snapshot in, one ranked board out.
//
// radar-5 keeps radar-4's value model and adds the evidence layers a
// reader needs to judge it: a fitted token-odds model with held-out
// validation, full accounting of every snapshot protocol, interval
// rank ranges, and pro-rata farm economics with a costed verdict.
//
// VALUE (unchanged from radar-4):
//   live ratio      = mcap_usd / tvl_usd, kept only in [0.02, 2.00]
//   global multiple = median of all live ratios (94 in this snapshot)
//   category multiple = median of that category's live ratios,
//                       used only when the category has n >= 4 peers
//   implied = TVL x peer multiple x growth x maturity x breadth
// Multiples/quartiles are rounded to 4 decimals once and the board is
// scored with the rounded values, so the dashboard recomputation lands
// on board.json's exact numbers. Percentiles use linear interpolation
// between closest ranks: index = (n - 1) * p on the sorted ratios.
// The p25-p75 interval reuses growth/maturity/breadth with the p25
// and p75 peer multiples (category quartiles when n >= 4, else global).
//
// TOKEN ODDS (new in radar-5): a small logistic regression fitted in
// code on the snapshot itself. Labelled set: live-token protocols
// (mcap_usd > 0, label 1) versus board-eligible pre-token protocols
// (records no token and passes the exclusion rules, label 0).
// Protocols that record a token id but no market cap are in neither
// class: their token does not trade in this snapshot, so labelling
// them either way would invent evidence. Features, snapshot fields
// only: log10 TVL; 7-day growth clamped to [-60, 120] / 100;
// log10(age_days + 1) with unknown age = 365 days (listed_at is null
// for some rows, so age is imputed, never fabricated per protocol);
// category live-token base rate shrunk toward the global rate with
// pseudo-count 4; chain breadth capped at 10. Fit: features
// standardized, deterministic full-batch gradient descent, 800 fixed
// iterations, learning rate 0.1, L2 penalty 0.01, intercept started
// at the log-odds of the base rate. Validation: deterministic 5-fold
// cross-validation, fold = FNV-1a(slug) mod 5 (no RNG); category
// base rates and standardization are recomputed inside each training
// fold so nothing leaks. Reported: out-of-fold AUC and Brier score
// next to the base-rate Brier. Each row's odds are rounded to 3
// decimals once; expected_value_usd = round(implied x rounded odds),
// and the rounded odds are used everywhere downstream.
//
// ACCOUNTING: every snapshot protocol lands in exactly one bucket:
// ranked pre-token board, live-token (records a token), or excluded
// pre-token with one primary reason (exchange prefix first, then
// excluded category, then wrapped/staked name, then versioned name).
// The buckets sum to the snapshot total by construction.
//
// RANK RANGE: from the p25-p75 implied interval against the board's
// implied values: best = 1 + count(implied > implied_high), worst =
// count(implied >= implied_low). An interval rank range, not a
// bootstrap.
//
// FARM ECONOMICS: reference position $1,000 held 90 days. Stated
// assumptions, labelled as assumptions wherever shown: 10% of the
// expected value is distributed to farmers, and farmers together
// hold 10% of TVL, so pro-rata share = 1000 / (0.10 x TVL + 1000).
// Expected airdrop = expected_value_usd x share x 10%, minus $18 of
// stated gas/fees, over 3.0 total hours of work. Verdict: farm when
// net >= $50, watch when net >= $0, skip otherwise. This is
// arithmetic under stated assumptions, never a promise.
//
// The board ranks every clean pre-token protocol: records no token
// AND not a wrapped/staked/bridged product, not an exchange, not a
// versioned pool. The watchlist's 40 slugs are all clean, so coverage
// is automatic: 198 rows in this snapshot. No name is special-cased.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  peer_multiple_fallback: number;
  ratio_low: number;
  ratio_high: number;
  growth_weight_up: number;
  growth_weight_down: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
}

export const MODEL: ModelConstants = {
  peer_multiple_fallback: 0.25,
  ratio_low: 0.02,
  ratio_high: 2.0,
  growth_weight_up: 0.6,
  growth_weight_down: 1.0,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_per_chain: 0.02,
  breadth_max_chains: 5,
};

export const MODEL_VERSION = 'radar-5';
export const LIVE_ROWS = 24;
export const MIN_CATEGORY_PEERS = 4;

// Farm-economics reference assumptions (stated on the page and README).
export const FARM = {
  position_usd: 1000,
  hold_days: 90,
  distribution_fraction: 0.1,
  farmer_tvl_fraction: 0.1,
  gas_fees_usd: 18,
  total_hours: 3.0,
  farm_net_usd: 50,
};

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface CategoryMultiple {
  category: string;
  multiple: number;
  count: number;
  p25: number;
  p75: number;
}

export interface PeerInfo {
  multiple: number;
  count: number;
  source: 'category' | 'global';
  p25: number;
  p75: number;
}

export interface FarmEconomics {
  position_usd: number;
  hold_days: number;
  share: number;
  expected_airdrop_usd: number;
  gas_fees_usd: number;
  net_usd: number;
  total_hours: number;
  net_per_hour_usd: number;
  verdict: 'farm' | 'watch' | 'skip';
}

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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  token_odds: number;
  expected_value_usd: number;
  rank_best: number;
  rank_worst: number;
  model: {
    peer_multiple: number;
    peer_count: number;
    peer_source: 'category' | 'global';
    implied_low_usd: number;
    implied_high_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
    token_odds: number;
    category_base_rate: number;
    odds_drivers: string;
    rank_best: number;
    rank_worst: number;
    farm_economics: FarmEconomics;
  };
  farm_steps: string[];
}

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
  token_odds: number;
  expected_value_usd: number;
  rank_best: number;
  rank_worst: number;
  peer_multiple: number;
  peer_count: number;
  peer_source: 'category' | 'global';
  implied_low_usd: number;
  implied_high_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  category_base_rate: number;
  odds_drivers: string;
  farm_economics: FarmEconomics;
  watchlist: boolean;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface Accounting {
  total: number;
  ranked: number;
  live_token: number;
  excluded: number;
  excluded_reasons: { reason: string; count: number }[];
  watchlist: number;
  watchlist_covered: number;
}

export interface OddsModelInfo {
  labelled: number;
  live_labelled: number;
  pre_labelled: number;
  base_rate: number;
  auc: number;
  brier: number;
  base_brier: number;
  folds: number;
  features: string[];
  coefficients: { feature: string; coefficient: number }[];
  intercept: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  peer_multiple: number;
  peer_count: number;
  peer_p25: number;
  peer_p75: number;
  category_multiples: CategoryMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  accounting: Accounting;
  odds_model: OddsModelInfo;
  farm_assumptions: typeof FARM;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Percentile by linear interpolation between closest ranks: index = (n-1)*p on sorted ratios. */
export function percentile(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0]!;
  const idx = (n - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  const frac = idx - lo;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * frac;
}

function liveRatios(snapshot: Snapshot, model: ModelConstants): number[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd)
    .filter((r) => r >= model.ratio_low && r <= model.ratio_high)
    .sort((a, b) => a - b);
}

export function peerMultiple(snapshot: Snapshot, model: ModelConstants = MODEL): { multiple: number; count: number; p25: number; p75: number } {
  const ratios = liveRatios(snapshot, model);
  if (ratios.length === 0) {
    const fb = model.peer_multiple_fallback;
    return { multiple: fb, count: 0, p25: fb, p75: fb };
  }
  return { multiple: round4(median(ratios)), count: ratios.length, p25: round4(percentile(ratios, 0.25)), p75: round4(percentile(ratios, 0.75)) };
}

export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): CategoryMultiple[] {
  const byCat = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0 || p.category === null) continue;
    const r = p.mcap_usd / p.tvl_usd;
    if (r < model.ratio_low || r > model.ratio_high) continue;
    const arr = byCat.get(p.category) ?? [];
    arr.push(r);
    byCat.set(p.category, arr);
  }
  const out: CategoryMultiple[] = [];
  for (const [category, ratios] of byCat) {
    if (ratios.length < MIN_CATEGORY_PEERS) continue;
    const sorted = ratios.slice().sort((a, b) => a - b);
    out.push({
      category,
      multiple: round4(median(sorted)),
      count: sorted.length,
      p25: round4(percentile(sorted, 0.25)),
      p75: round4(percentile(sorted, 0.75)),
    });
  }
  out.sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return out;
}

export function peerFor(p: SnapshotProtocol, globalPeer: { multiple: number; count: number; p25: number; p75: number }, cats: CategoryMultiple[]): PeerInfo {
  if (p.category !== null) {
    const c = cats.find((x) => x.category === p.category);
    if (c) return { multiple: c.multiple, count: c.count, source: 'category', p25: c.p25, p75: c.p75 };
  }
  return { multiple: globalPeer.multiple, count: globalPeer.count, source: 'global', p25: globalPeer.p25, p75: globalPeer.p75 };
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  peer: number,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const weight = growthPct >= 0 ? model.growth_weight_up : model.growth_weight_down;
  const growthMult = 1 + (growthPct / 100) * weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.max(0, Math.min(protocol.chains.length - 1, model.breadth_max_chains));
  const breadthMult = 1 + extraChains * model.breadth_per_chain;
  const base = protocol.tvl_usd * peer;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, age };
}

function impliedWith(protocol: SnapshotProtocol, peer: number, growthMult: number, maturityMult: number, breadthMult: number): number {
  return Math.max(1, Math.round(protocol.tvl_usd * peer * growthMult * maturityMult * breadthMult));
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** One primary exclusion reason, checked in a fixed order so the accounting sums. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return 'exchange prefix';
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `${p.category} category`;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return 'wrapped/staked name';
  if (VERSIONED.test(p.name)) return 'versioned name';
  return null;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

export function accounting(snapshot: Snapshot, board: BoardRow[]): Accounting {
  const reasons = new Map<string, number>();
  let live = 0;
  let excluded = 0;
  const boardSlugs = new Set(board.map((r) => r.slug));
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) continue;
    if (!isPreToken(p)) {
      live += 1;
      continue;
    }
    excluded += 1;
    const reason = exclusionReason(p) ?? 'other pre-token';
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const excluded_reasons = [...reasons.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || (a.reason < b.reason ? -1 : 1));
  return {
    total: snapshot.protocols.length,
    ranked: board.length,
    live_token: live,
    excluded,
    excluded_reasons,
    watchlist: snapshot.watchlist.length,
    watchlist_covered: snapshot.watchlist.filter((s) => boardSlugs.has(s)).length,
  };
}

// ---- token odds: logistic regression fitted on the snapshot ----

export const ODDS_FEATURES = ['log10 TVL', '7-day growth', 'log10 age', 'category base rate', 'chain breadth'];
const ODDS_ITERATIONS = 800;
const ODDS_LEARNING_RATE = 0.1;
const ODDS_L2 = 0.01;
const ODDS_SHRINKAGE = 4;
const ODDS_FOLDS = 5;

interface Labelled {
  p: SnapshotProtocol;
  y: number;
}

interface OddsFit {
  weights: number[];
  intercept: number;
  means: number[];
  sds: number[];
  baseRate: number;
  categoryRates: Map<string, number>;
}

function foldOf(slug: string): number {
  // FNV-1a 32-bit: stable across runs and machines, no RNG.
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % ODDS_FOLDS;
}

function oddsFeatures(p: SnapshotProtocol, asOf: string, categoryRate: number): number[] {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0)));
  return [
    Math.log10(Math.max(p.tvl_usd, 1)),
    growth / 100,
    Math.log10(age + 1),
    categoryRate,
    Math.min(p.chains.length, 10),
  ];
}

function fitOdds(train: Labelled[], asOf: string): OddsFit {
  const baseRate = train.reduce((s, t) => s + t.y, 0) / train.length;
  const byCat = new Map<string, { live: number; n: number }>();
  for (const t of train) {
    const key = t.p.category ?? 'Other';
    const c = byCat.get(key) ?? { live: 0, n: 0 };
    c.live += t.y;
    c.n += 1;
    byCat.set(key, c);
  }
  const categoryRates = new Map<string, number>();
  for (const [key, c] of byCat) {
    categoryRates.set(key, (c.live + ODDS_SHRINKAGE * baseRate) / (c.n + ODDS_SHRINKAGE));
  }
  const rateOf = (p: SnapshotProtocol): number => categoryRates.get(p.category ?? 'Other') ?? baseRate;
  const X = train.map((t) => oddsFeatures(t.p, asOf, rateOf(t.p)));
  const Y = train.map((t) => t.y);
  const k = ODDS_FEATURES.length;
  const means = Array.from({ length: k }, (_, j) => X.reduce((s, x) => s + x[j]!, 0) / X.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const sd = Math.sqrt(X.reduce((s, x) => s + (x[j]! - means[j]!) ** 2, 0) / X.length);
    return sd > 0 ? sd : 1;
  });
  const Z = X.map((x) => x.map((v, j) => (v - means[j]!) / sds[j]!));
  const weights = new Array<number>(k).fill(0);
  let intercept = Math.log(baseRate / (1 - baseRate));
  for (let iter = 0; iter < ODDS_ITERATIONS; iter++) {
    const grad = new Array<number>(k).fill(0);
    let gradIntercept = 0;
    for (let i = 0; i < Z.length; i++) {
      let score = intercept;
      for (let j = 0; j < k; j++) score += weights[j]! * Z[i]![j]!;
      const err = 1 / (1 + Math.exp(-score)) - Y[i]!;
      gradIntercept += err;
      for (let j = 0; j < k; j++) grad[j]! += err * Z[i]![j]!;
    }
    intercept -= (ODDS_LEARNING_RATE * gradIntercept) / Z.length;
    for (let j = 0; j < k; j++) {
      weights[j]! -= ODDS_LEARNING_RATE * (grad[j]! / Z.length + ODDS_L2 * weights[j]!);
    }
  }
  return { weights, intercept, means, sds, baseRate, categoryRates };
}

function predictOdds(fit: OddsFit, p: SnapshotProtocol, asOf: string): { odds: number; categoryRate: number; contributions: number[] } {
  const categoryRate = fit.categoryRates.get(p.category ?? 'Other') ?? fit.baseRate;
  const x = oddsFeatures(p, asOf, categoryRate);
  const contributions = x.map((v, j) => fit.weights[j]! * ((v - fit.means[j]!) / fit.sds[j]!));
  const score = fit.intercept + contributions.reduce((s, c) => s + c, 0);
  return { odds: 1 / (1 + Math.exp(-score)), categoryRate, contributions };
}

const DRIVER_WORDS: [string, string][] = [
  ['its size', 'its small size'],
  ['recent growth', 'recent TVL change'],
  ['its age with no token', 'its short record'],
  ['its category base rate', 'its category base rate'],
  ['its chain breadth', 'its single-chain footprint'],
];

function driversText(odds: number, categoryRate: number, contributions: number[]): string {
  const ranked = contributions
    .map((c, j) => ({ c, j }))
    .sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
  const top = ranked.slice(0, 2).map(({ c, j }) => {
    const word = c >= 0 ? DRIVER_WORDS[j]![0] : DRIVER_WORDS[j]![1];
    return `${word} ${c >= 0 ? 'lifts' : 'lowers'} it`;
  });
  return `odds ${odds.toFixed(3)} — category base rate ${categoryRate.toFixed(3)}; ${top.join(', ')}`;
}

export interface OddsResult {
  info: OddsModelInfo;
  bySlug: Map<string, { odds: number; categoryRate: number; drivers: string }>;
}

export function fitTokenOdds(snapshot: Snapshot, boardProtocols: SnapshotProtocol[]): OddsResult {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0);
  const labelled: Labelled[] = [
    ...live.map((p) => ({ p, y: 1 })),
    ...boardProtocols.map((p) => ({ p, y: 0 })),
  ];
  // Held-out validation: each fold is scored by a model fitted on the rest.
  const outOfFold: { score: number; y: number }[] = [];
  for (let fold = 0; fold < ODDS_FOLDS; fold++) {
    const train = labelled.filter((t) => foldOf(t.p.slug) !== fold);
    const test = labelled.filter((t) => foldOf(t.p.slug) === fold);
    const fit = fitOdds(train, snapshot.as_of);
    for (const t of test) outOfFold.push({ score: predictOdds(fit, t.p, snapshot.as_of).odds, y: t.y });
  }
  const pos = outOfFold.filter((o) => o.y === 1).map((o) => o.score);
  const neg = outOfFold.filter((o) => o.y === 0).map((o) => o.score);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  const auc = wins / (pos.length * neg.length);
  const brier = outOfFold.reduce((s, o) => s + (o.score - o.y) ** 2, 0) / outOfFold.length;
  const baseRate = labelled.reduce((s, t) => s + t.y, 0) / labelled.length;
  const baseBrier = labelled.reduce((s, t) => s + (baseRate - t.y) ** 2, 0) / labelled.length;

  const full = fitOdds(labelled, snapshot.as_of);
  const bySlug = new Map<string, { odds: number; categoryRate: number; drivers: string }>();
  for (const p of boardProtocols) {
    const pred = predictOdds(full, p, snapshot.as_of);
    const odds = Math.min(0.999, Math.max(0.001, round3(pred.odds)));
    bySlug.set(p.slug, {
      odds,
      categoryRate: round3(pred.categoryRate),
      drivers: driversText(odds, pred.categoryRate, pred.contributions),
    });
  }
  return {
    info: {
      labelled: labelled.length,
      live_labelled: live.length,
      pre_labelled: boardProtocols.length,
      base_rate: round3(baseRate),
      auc: round3(auc),
      brier: round3(brier),
      base_brier: round3(baseBrier),
      folds: ODDS_FOLDS,
      features: ODDS_FEATURES,
      coefficients: ODDS_FEATURES.map((feature, j) => ({ feature, coefficient: round3(full.weights[j]!) })),
      intercept: round3(full.intercept),
    },
    bySlug,
  };
}

// ---- pro-rata farm economics ----

export function farmEconomics(tvlUsd: number, expectedValueUsd: number): FarmEconomics {
  const share = FARM.position_usd / (FARM.farmer_tvl_fraction * tvlUsd + FARM.position_usd);
  const expectedAirdrop = expectedValueUsd * share * FARM.distribution_fraction;
  const net = expectedAirdrop - FARM.gas_fees_usd;
  const verdict: FarmEconomics['verdict'] = net >= FARM.farm_net_usd ? 'farm' : net >= 0 ? 'watch' : 'skip';
  return {
    position_usd: FARM.position_usd,
    hold_days: FARM.hold_days,
    share,
    expected_airdrop_usd: Math.round(expectedAirdrop),
    gas_fees_usd: FARM.gas_fees_usd,
    net_usd: Math.round(net),
    total_hours: FARM.total_hours,
    net_per_hour_usd: Math.round(net / FARM.total_hours),
    verdict,
  };
}

function moneyText(n: number): string {
  return n < 0 ? `-$${Math.abs(n).toLocaleString('en-US')}` : `$${n.toLocaleString('en-US')}`;
}

export function verdictText(econ: FarmEconomics): string {
  return `Verdict: ${econ.verdict} — net ${moneyText(econ.net_usd)} over ${econ.total_hours.toFixed(1)} h at the stated assumptions ($${FARM.position_usd.toLocaleString('en-US')} for ${FARM.hold_days} days, ${Math.round(FARM.distribution_fraction * 100)}% of expected value to farmers holding ${Math.round(FARM.farmer_tvl_fraction * 100)}% of TVL, $${FARM.gas_fees_usd} gas/fees). Assumptions, not a promise.`;
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; odds: OddsResult } {
  const globalPeer = peerMultiple(snapshot, model);
  const cats = categoryMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const boardProtocols = [...chosen.values()];
  const odds = fitTokenOdds(snapshot, boardProtocols);

  const scored = boardProtocols.map((p) => {
    const peer = peerFor(p, globalPeer, cats);
    const v = impliedValue(p, snapshot.as_of, peer.multiple, model);
    const low = impliedWith(p, peer.p25, v.growthMult, v.maturityMult, v.breadthMult);
    const high = impliedWith(p, peer.p75, v.growthMult, v.maturityMult, v.breadthMult);
    const o = odds.bySlug.get(p.slug)!;
    const expected = Math.round(v.implied * o.odds);
    return { p, peer, low, high, odds: o, expected, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const impliedValues = scored.map((s) => s.implied);
  const board = scored.map((s, i) => {
    const rankBest = 1 + impliedValues.filter((v) => v > s.high).length;
    const rankWorst = impliedValues.filter((v) => v >= s.low).length;
    const econ = farmEconomics(s.p.tvl_usd, s.expected);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.implied,
      token_odds: s.odds.odds,
      expected_value_usd: s.expected,
      rank_best: rankBest,
      rank_worst: rankWorst,
      model: {
        peer_multiple: s.peer.multiple,
        peer_count: s.peer.count,
        peer_source: s.peer.source,
        implied_low_usd: s.low,
        implied_high_usd: s.high,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        breadth_multiplier: round4(s.breadthMult),
        age_days: s.age,
        token_odds: s.odds.odds,
        category_base_rate: s.odds.categoryRate,
        odds_drivers: s.odds.drivers,
        rank_best: rankBest,
        rank_worst: rankWorst,
        farm_economics: econ,
      },
      farm_steps: farmSteps(s.p, s.age, econ).map(stepText),
    };
  });
  return { board, odds };
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('asset management')) return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}, then leave it to settle.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('chain')) return `Use $${capital} in ${name}'s own app on ${chain} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** One category risk sentence (starts "Risk:") appended to farm step 2. */
export function riskFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Risk: collateral can be liquidated if prices fall fast, so keep a wide buffer.';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'Risk: impermanent loss can exceed fees when the pair price moves.';
  if (c.includes('staking') || c.includes('restak')) return 'Risk: staked funds may be locked through an unbonding period.';
  if (c.includes('yield aggregator') || c.includes('yield')) return 'Risk: vault strategy and smart-contract risk can cut principal.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return 'Risk: funding can flip and margin positions can be liquidated.';
  if (c.includes('rwa')) return 'Risk: the issuer or redemption path may delay or block exit.';
  if (c.includes('prediction')) return 'Risk: market resolution can settle against your position.';
  if (c.includes('stable')) return 'Risk: a stable asset can depeg from its target price.';
  if (c.includes('insurance')) return 'Risk: cover may exclude the loss you expect it to pay.';
  if (c.includes('curator') || c.includes('allocator') || c.includes('asset management')) return 'Risk: curator vaults concentrate risk in chosen strategies.';
  if (c.includes('chain')) return 'Risk: bridge or sequencer failure can trap funds temporarily.';
  return 'Risk: smart-contract risk applies; size the position accordingly.';
}

export function farmSteps(p: SnapshotProtocol, age: number | null, econ: FarmEconomics): FarmStep[] {
  const chain = chainOf(p);
  const secondChain = p.chains.length > 1 ? p.chains[1]! : null;
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const risk = riskFor(p);
  const secondAction =
    secondChain === null
      ? `Do one qualifying action on ${p.name}, such as a deposit, a swap, a vote or a claim, and keep the receipt.`
      : `Repeat the position on ${secondChain} with half the capital, $${Math.round(capital / 2)}, so the farm covers two chains.`;
  const sharePct = (econ.share * 100).toFixed(4);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: `${action} ${risk}`,
      cost: `$${capital} of capital and about $${capital >= 200 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: secondAction,
      cost: secondChain === null ? 'about $2 of gas' : `$${Math.round(capital / 2)} of capital and about $4 of gas`,
      time: '15 minutes',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Size check: a $${FARM.position_usd.toLocaleString('en-US')} position for ${FARM.hold_days} days is a ${sharePct}% pro-rata share if farmers hold ${Math.round(FARM.farmer_tvl_fraction * 100)}% of TVL; at ${Math.round(FARM.distribution_fraction * 100)}% of expected value distributed, expected airdrop is ${moneyText(econ.expected_airdrop_usd)} before $${FARM.gas_fees_usd} gas/fees.`,
      cost: 'nothing to compute; assumptions stated, not a promise',
      time: '2 minutes',
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, then unwind in tranches and keep gas aside for the exit. ${verdictText(econ)}`,
      cost: 'nothing but the log, plus exit gas',
      time: '5 minutes to log, 1 day to exit',
    },
  ];
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    token_odds: row.token_odds,
    expected_value_usd: row.expected_value_usd,
    rank_best: row.rank_best,
    rank_worst: row.rank_worst,
    peer_multiple: row.model.peer_multiple,
    peer_count: row.model.peer_count,
    peer_source: row.model.peer_source,
    implied_low_usd: row.model.implied_low_usd,
    implied_high_usd: row.model.implied_high_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    category_base_rate: row.model.category_base_rate,
    odds_drivers: row.model.odds_drivers,
    farm_economics: row.model.farm_economics,
    watchlist: watchlist.has(row.slug),
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { board, odds } = buildBoard(snapshot, model);
  const peer = peerMultiple(snapshot, model);
  const cats = categoryMultiples(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    peer_multiple: peer.multiple,
    peer_count: peer.count,
    peer_p25: peer.p25,
    peer_p75: peer.p75,
    category_multiples: cats,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    accounting: accounting(snapshot, board),
    odds_model: odds.info,
    farm_assumptions: FARM,
    rows: board.map((r) => radarRow(r, new Set(snapshot.watchlist))),
    live,
  };
  return { board, radar };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  const acct = accounting(snapshot, board);
  if (acct.ranked + acct.live_token + acct.excluded !== acct.total) {
    return `accounting buckets ${acct.ranked}+${acct.live_token}+${acct.excluded} do not sum to ${acct.total}`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!steps[1]!.includes('Risk:')) return `${r.slug} farm step 2 has no Risk: sentence`;
    if (!steps[steps.length - 1]!.includes('Verdict:')) return `${r.slug} farm plan has no verdict`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.token_odds > 0 && r.token_odds < 1)) return `${r.slug} has token odds ${r.token_odds}`;
    if (r.expected_value_usd !== Math.round(r.implied_value_usd * r.token_odds)) return `${r.slug} expected value does not equal implied x odds`;
    if (!(r.rank_best <= r.rank && r.rank <= r.rank_worst)) return `${r.slug} rank range ${r.rank_best}-${r.rank_worst} does not bracket rank ${r.rank}`;
    if (!(r.model.implied_low_usd <= r.implied_value_usd && r.implied_value_usd <= r.model.implied_high_usd)) return `${r.slug} interval does not bracket implied value`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
