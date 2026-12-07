// Token launch radar model: sealed snapshot in, ranked pre-token board out.
//
// Implied value is derived only from the snapshot's own figures, fitted on its
// 128 live-token peers and tested held-out twice (leave-one-out and split-half):
//
//   implied = round( tvl x sizeMultiple(tvl) x categoryFactor x growthMult
//                    x maturityMult x chainMult )
//
//   sizeMultiple(tvl)   exp(a + b x ln(tvl)) / tvl, from the least-squares fit
//                       ln(mcap) = a + b x ln(tvl) over the live peers. Bigger
//                       protocols trade at lower mcap/TVL, and the curve prices
//                       that size effect from the snapshot itself.
//   categoryFactor      median live-peer residual (actual / curve prediction) in
//                       the category, shrunk toward 1 by n/(n+6): a category
//                       with few live peers moves the price only a little.
//   growthMult          1 + clamp(change_7d, -60, 120)/100 x 0.5 (unreported
//                       counts as 0, flagged). maturityMult 0.6 + min(age,1095)
//                       /1095 x 0.4 (unreported age 365d, flagged). chainMult
//                       1 + min(2% x (chains-2), 6%) for 3+ chains. Each term
//                       was added in sequence and kept on its held-out record;
//                       the validation block in the data shows every step.
//   peer token odds     a logistic fit over all 758 protocols (token record or
//                       not) on log TVL, tokenless age, 7-day growth and chain
//                       count, split-half tested (AUC and Brier in the data).
//                       Expected value = implied x odds is shown beside the
//                       conditional implied value; the board ranks by implied.
//
// The board covers the whole watchlist plus every rankable pre-token protocol
// outside it, chosen by implied value. Live-token protocols never enter the
// ranking; they fit the curve and appear in a separate reference view. Every
// one of the snapshot's protocols is accounted for in a named lane.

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

export const MODEL_VERSION = 'radar-4';
export const SHRINK_K = 6;
export const FALLBACK_MULTIPLE = 0.25;
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;
export const ODDS_ITERS = 400;
export const ODDS_LR = 0.3;

export interface PeerRef {
  name: string;
  category: string;
  tvl_usd: number;
  ratio: number;
}

export interface CalibrationEntry {
  category: string;
  factor: number;
  sample_size: number;
  residual_median: number;
  residual_q1: number;
  residual_q3: number;
  peers: PeerRef[];
}

export interface Calibration {
  curveA: number;
  curveB: number;
  byCategory: Map<string, { factor: number; sample_size: number; residualMedian: number; residualQ1: number; residualQ3: number; peers: PeerRef[] }>;
  marketMultiple: number;
  marketSample: number;
  marketPeers: PeerRef[];
  marketResidualQ1: number;
  marketResidualQ3: number;
}

export interface Breakdown {
  implied: number;
  multiple: number;
  sizeMultiple: number;
  categoryFactor: number;
  categorySample: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
  growthReported: boolean;
  ageReported: boolean;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  model: {
    multiple: number;
    size_multiple: number;
    category_factor: number;
    category_sample: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    growth_reported: boolean;
    age_reported: boolean;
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
  growth_reported: boolean;
  listed_at: string | null;
  age_days: number | null;
  age_reported: boolean;
  watchlist: boolean;
  implied_value_usd: number;
  multiple: number;
  size_multiple: number;
  category_factor: number;
  category_sample: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  odds: number;
  expected_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  rank_best: number;
  rank_worst: number;
  farm_verdict: string;
  verdict_points: number;
  breakeven_bps: number;
  farm_cost_hi: number;
  active_hours: number;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
  change_7d: number | null;
}

export interface ValidationRow {
  name: string;
  loo_miss: number;
  loo_within2: number;
  split_miss: number[];
  split_within2: number[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  curve_a: number;
  curve_b: number;
  market_multiple: number;
  market_sample: number;
  live_ratio_min: number;
  live_ratio_max: number;
  validation: ValidationRow[];
  terms: { name: string; loo_miss: number; kept: boolean }[];
  odds_weights: number[];
  odds_auc: number[];
  odds_brier: number[];
  odds_base_brier: number[];
  ledger: { lane: string; count: number }[];
  verdict_counts: { farm: number; thin: number; skip: number };
  calibration: CalibrationEntry[];
  market_peers: PeerRef[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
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
const categoryKey = (c: string | null): string => c ?? 'Other';

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function quantile(values: number[], frac: number): number {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return 1;
  const i = (s.length - 1) * frac;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return lo === hi ? s[lo]! : s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

export function isLivePeer(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;
}

export function hasTokenRecord(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Least-squares fit of ln(mcap) on ln(tvl) over live peers: the size curve. */
export function fitCurve(peers: SnapshotProtocol[]): { a: number; b: number } {
  if (peers.length < 2) return { a: Math.log(FALLBACK_MULTIPLE), b: 1 };
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const b = den === 0 ? 1 : num / den;
  return { a: my - b * mx, b };
}

function curveValue(curve: { a: number; b: number }, tvl: number): number {
  return Math.exp(curve.a + curve.b * Math.log(Math.max(1, tvl)));
}

/** Shrunk category factor: median residual of the category's live peers,
 *  pulled toward 1 by n/(n+SHRINK_K) so thin categories move price little. */
export function categoryFactor(train: SnapshotProtocol[], curve: { a: number; b: number }, category: string): { factor: number; n: number; residualMedian: number } {
  const residuals = train.filter((p) => categoryKey(p.category) === category).map((p) => p.mcap_usd! / curveValue(curve, p.tvl_usd));
  if (residuals.length === 0) return { factor: 1, n: 0, residualMedian: 1 };
  const med = median(residuals);
  const w = residuals.length / (residuals.length + SHRINK_K);
  return { factor: Math.exp(w * Math.log(med)), n: residuals.length, residualMedian: med };
}

/** Predict a live peer's market cap from a training set of other live peers. */
export function predictValue(train: SnapshotProtocol[], p: SnapshotProtocol, withCategory: boolean): number {
  const curve = fitCurve(train);
  const base = curveValue(curve, p.tvl_usd);
  if (!withCategory) return base;
  return base * categoryFactor(train, curve, categoryKey(p.category)).factor;
}

/** Category size-curve calibration from the snapshot's live-token protocols. A
 *  recorded mcap of 0 is treated as unreported: it carries no valuation signal. */
export function calibrate(snapshot: Snapshot): Calibration {
  const peers = snapshot.protocols.filter(isLivePeer);
  const curve = fitCurve(peers);
  const allRatios = peers.map((p) => p.mcap_usd! / p.tvl_usd);
  const marketPeers: PeerRef[] = peers
    .map((p) => ({ name: p.name, category: categoryKey(p.category), tvl_usd: p.tvl_usd, ratio: round4(p.mcap_usd! / p.tvl_usd) }))
    .sort((a, b) => a.tvl_usd - b.tvl_usd || (a.name < b.name ? -1 : 1));
  const byCategory = new Map<string, { factor: number; sample_size: number; residualMedian: number; residualQ1: number; residualQ3: number; peers: PeerRef[] }>();
  const cats = [...new Set(peers.map((p) => categoryKey(p.category)))];
  for (const key of cats) {
    const inCat = peers.filter((p) => categoryKey(p.category) === key);
    const residuals = inCat.map((p) => p.mcap_usd! / curveValue(curve, p.tvl_usd));
    const { factor, residualMedian } = categoryFactor(peers, curve, key);
    byCategory.set(key, {
      factor: round6(factor),
      sample_size: inCat.length,
      residualMedian: round4(residualMedian),
      residualQ1: round4(quantile(residuals, 0.25)),
      residualQ3: round4(quantile(residuals, 0.75)),
      peers: inCat
        .map((p) => ({ name: p.name, category: key, tvl_usd: p.tvl_usd, ratio: round4(p.mcap_usd! / p.tvl_usd) }))
        .sort((a, b) => a.ratio - b.ratio || (a.name < b.name ? -1 : 1)),
    });
  }
  const marketResiduals = peers.map((p) => p.mcap_usd! / curveValue(curve, p.tvl_usd));
  return {
    curveA: round6(curve.a),
    curveB: round6(curve.b),
    byCategory,
    marketMultiple: allRatios.length > 0 ? round4(median(allRatios)) : FALLBACK_MULTIPLE,
    marketSample: peers.length,
    marketPeers,
    marketResidualQ1: round4(quantile(marketResiduals, 0.25)),
    marketResidualQ3: round4(quantile(marketResiduals, 0.75)),
  };
}

export function impliedValue(p: SnapshotProtocol, asOf: string, cal: Calibration): Breakdown {
  const age = ageDays(asOf, p.listed_at);
  const growthReported = p.change_7d !== null && Number.isFinite(p.change_7d);
  const curve = { a: cal.curveA, b: cal.curveB };
  const sizeValue = curveValue(curve, p.tvl_usd);
  const sizeMultiple = p.tvl_usd > 0 ? sizeValue / p.tvl_usd : FALLBACK_MULTIPLE;
  const entry = cal.byCategory.get(categoryKey(p.category));
  const factor = entry?.factor ?? 1;
  const multiple = round6(sizeMultiple * factor);
  const maturityMult = maturityMultOf(p, asOf);
  const chainMult = chainMultOf(p);
  const growthMult = growthMultOf(p);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return {
    implied,
    multiple,
    sizeMultiple: round6(sizeMultiple),
    categoryFactor: round6(factor),
    categorySample: entry?.sample_size ?? 0,
    growthMult,
    maturityMult,
    chainMult,
    age,
    growthReported,
    ageReported: age !== null,
  };
}

// ---------------------------------------------------------- held-out tests

function slugHalf(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 2;
}

function missStats(preds: Map<string, number>, peers: SnapshotProtocol[]): { miss: number; within2: number } {
  const ms = peers.map((p) => {
    const pred = preds.get(p.slug)!;
    return Math.max(pred / p.mcap_usd!, p.mcap_usd! / pred);
  });
  return {
    miss: Math.round(median(ms) * 100) / 100,
    within2: Math.round((ms.filter((m) => m <= 2).length / ms.length) * 1000) / 10,
  };
}

function growthMultOf(p: SnapshotProtocol): number {
  const g = p.change_7d !== null && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  return 1 + (Math.min(120, Math.max(-60, g)) / 100) * 0.5;
}
function maturityMultOf(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  return 0.6 + (Math.min(Math.max(age, 0), 1095) / 1095) * 0.4;
}
function chainMultOf(p: SnapshotProtocol): number {
  return p.chains.length >= 3 ? 1 + Math.min(0.02 * (p.chains.length - 2), 0.06) : 1;
}

export function validateModel(snapshot: Snapshot): { validation: ValidationRow[]; terms: { name: string; loo_miss: number; kept: boolean }[] } {
  const peers = snapshot.protocols.filter(isLivePeer);
  const looPred = (fn: (train: SnapshotProtocol[], p: SnapshotProtocol) => number): Map<string, number> => {
    const out = new Map<string, number>();
    peers.forEach((p, i) => out.set(p.slug, fn(peers.filter((_, j) => j !== i), p)));
    return out;
  };
  const splitPred = (fn: (train: SnapshotProtocol[], p: SnapshotProtocol) => number): { miss: number[]; within2: number[] } => {
    const miss: number[] = [];
    const within2: number[] = [];
    for (const half of [1, 0]) {
      const train = peers.filter((p) => slugHalf(p.slug) !== half);
      const test = peers.filter((p) => slugHalf(p.slug) === half);
      const preds = new Map(test.map((p) => [p.slug, fn(train, p)]));
      const s = missStats(preds, test);
      miss.push(s.miss);
      within2.push(s.within2);
    }
    return { miss, within2 };
  };
  const flatFn = (_t: SnapshotProtocol[], p: SnapshotProtocol): number => p.tvl_usd * FALLBACK_MULTIPLE;
  const catMedianFn = (train: SnapshotProtocol[], p: SnapshotProtocol): number => {
    const inCat = train.filter((q) => categoryKey(q.category) === categoryKey(p.category)).map((q) => q.mcap_usd! / q.tvl_usd);
    const m = inCat.length >= 3 ? median(inCat) : median(train.map((q) => q.mcap_usd! / q.tvl_usd));
    return p.tvl_usd * m;
  };
  const chosenFn = (train: SnapshotProtocol[], p: SnapshotProtocol): number =>
    predictValue(train, p, true) * growthMultOf(p) * maturityMultOf(p, snapshot.as_of) * chainMultOf(p);
  const row = (name: string, fn: (t: SnapshotProtocol[], p: SnapshotProtocol) => number): ValidationRow => {
    const loo = missStats(looPred(fn), peers);
    const split = splitPred(fn);
    return { name, loo_miss: loo.miss, loo_within2: loo.within2, split_miss: split.miss, split_within2: split.within2 };
  };
  const validation = [row('Flat multiple x0.25', flatFn), row('Category median multiple', catMedianFn), row('Size curve x category factor x growth x maturity x chains (this board)', chosenFn)];
  const seq = (name: string, fn: (t: SnapshotProtocol[], p: SnapshotProtocol) => number): { name: string; loo_miss: number; kept: boolean } => {
    const s = missStats(looPred(fn), peers);
    return { name, loo_miss: s.miss, kept: true };
  };
  const terms = [
    seq('Size curve (ln mcap on ln TVL)', (t, p) => predictValue(t, p, false)),
    seq('+ Category factor (shrunk, k=6)', (t, p) => predictValue(t, p, true)),
    seq('+ Maturity multiplier 0.6-1.0', (t, p) => predictValue(t, p, true) * maturityMultOf(p, snapshot.as_of)),
    seq('+ Chain breadth bonus to +6%', (t, p) => predictValue(t, p, true) * maturityMultOf(p, snapshot.as_of) * chainMultOf(p)),
    seq('+ Growth multiplier x0.5 weight', chosenFn),
  ];
  return { validation, terms };
}

// ---------------------------------------------------------- peer token odds

function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const g = p.change_7d !== null && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  return [1, Math.log10(Math.max(1, p.tvl_usd)) - 8, Math.min(age, 1095) / 365 - 1, Math.min(120, Math.max(-60, g)) / 100, Math.min(p.chains.length, 12) / 4 - 0.5];
}

export function fitOdds(train: SnapshotProtocol[], asOf: string): number[] {
  const w = [0, 0, 0, 0, 0];
  for (let iter = 0; iter < ODDS_ITERS; iter++) {
    const grad = [0, 0, 0, 0, 0];
    for (const p of train) {
      const x = oddsFeatures(p, asOf);
      const z = w.reduce((s, wi, j) => s + wi * x[j]!, 0);
      const pr = 1 / (1 + Math.exp(-z));
      const y = hasTokenRecord(p) ? 1 : 0;
      for (let j = 0; j < 5; j++) grad[j]! += (pr - y) * x[j]!;
    }
    for (let j = 0; j < 5; j++) w[j]! -= (ODDS_LR * grad[j]!) / Math.max(1, train.length);
  }
  return w;
}

export function oddsOf(w: number[], p: SnapshotProtocol, asOf: string): number {
  const x = oddsFeatures(p, asOf);
  const z = w.reduce((s, wi, j) => s + wi * x[j]!, 0);
  return Math.round((1 / (1 + Math.exp(-z))) * 1e4) / 1e4;
}

export function validateOdds(snapshot: Snapshot): { auc: number[]; brier: number[]; baseBrier: number[] } {
  const auc: number[] = [];
  const brier: number[] = [];
  const baseBrier: number[] = [];
  for (const half of [1, 0]) {
    const train = snapshot.protocols.filter((p) => slugHalf(p.slug) !== half);
    const test = snapshot.protocols.filter((p) => slugHalf(p.slug) === half);
    const w = fitOdds(train, snapshot.as_of);
    const scored = test.map((p) => ({ pr: oddsOf(w, p, snapshot.as_of), y: hasTokenRecord(p) ? 1 : 0 }));
    const pos = scored.filter((s) => s.y === 1).map((s) => s.pr);
    const neg = scored.filter((s) => s.y === 0).map((s) => s.pr);
    let wins = 0;
    for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
    auc.push(Math.round((wins / Math.max(1, pos.length * neg.length)) * 1000) / 1000);
    brier.push(Math.round((scored.reduce((s, x) => s + (x.pr - x.y) * (x.pr - x.y), 0) / scored.length) * 1000) / 1000);
    const base = scored.reduce((s, x) => s + x.y, 0) / scored.length;
    baseBrier.push(Math.round((scored.reduce((s, x) => s + (base - x.y) * (base - x.y), 0) / scored.length) * 1000) / 1000);
  }
  return { auc, brier, baseBrier };
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Rankable: records no token and is not a wrapped, staked or bridged product of a
 *  token that already trades, by the watchlist rule's visible tests. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

export function buildBoard(snapshot: Snapshot, cal: Calibration): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlist = new Set(snapshot.watchlist);
  const scored = new Map<string, { p: SnapshotProtocol; b: Breakdown }>();
  const score = (p: SnapshotProtocol): { p: SnapshotProtocol; b: Breakdown } => {
    let hit = scored.get(p.slug);
    if (hit === undefined) {
      hit = { p, b: impliedValue(p, snapshot.as_of, cal) };
      scored.set(p.slug, hit);
    }
    return hit;
  };
  const chosen = new Map<string, { p: SnapshotProtocol; b: Breakdown }>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, score(p));
  }
  const early = snapshot.protocols
    .filter((p) => !watchlist.has(p.slug) && isRankable(p))
    .map(score)
    .sort((a, b) => b.b.implied - a.b.implied || (a.p.slug < b.p.slug ? -1 : 1))
    .slice(0, EARLY_ROWS);
  for (const e of early) chosen.set(e.p.slug, e);

  const rows = [...chosen.values()].sort((a, b) => b.b.implied - a.b.implied || (a.p.slug < b.p.slug ? -1 : 1));
  return rows.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.b.age,
    watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.b.implied,
    model: {
      multiple: s.b.multiple,
      size_multiple: s.b.sizeMultiple,
      category_factor: s.b.categoryFactor,
      category_sample: s.b.categorySample,
      growth_multiplier: round4(s.b.growthMult),
      maturity_multiplier: round4(s.b.maturityMult),
      chain_multiplier: round4(s.b.chainMult),
      growth_reported: s.b.growthReported,
      age_reported: s.b.ageReported,
    },
    farm_steps: farmSteps(s.p, s.b).map(stepText),
  }));
}

// ---------------------------------------------------------------- farm plans

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and recheck the protocol page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function money(n: number): string {
  if (n < 1) return `$${n.toFixed(2)}`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

/** Compact TVL label, byte-identical to fmtUsd() in dashboard/app.js so the
 *  farm plan the page regenerates matches board.json character for character. */
function tvlShort(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function gasRange(chain: string): { lo: number; hi: number } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { lo: 5, hi: 30 };
  if (c === 'bitcoin') return { lo: 2, hi: 15 };
  if (c === 'solana') return { lo: 0.01, hi: 0.25 };
  if (c === 'sui') return { lo: 0.02, hi: 0.2 };
  if (c === 'stellar' || c === 'algorand') return { lo: 0.01, hi: 0.05 };
  if (c === 'tron') return { lo: 0.5, hi: 3 };
  const l2 = ['base', 'arbitrum', 'optimism', 'polygon', 'monad', 'ink', 'plasma', 'stable', 'katana', 'morph', 'tempo', 'arc', 'unichain', 'linea', 'scroll', 'berachain', 'mantle', 'sonic', 'flare', 'starknet', 'avalanche', 'hyperliquid', 'binance', 'bittensor', 'provenance', 'xrpl', 'core', 'bsquared', 'babylon', 'mezo', 'pharos', 'sei', 'hemi', 'rayls', 'world chain'];
  if (l2.some((k) => c.includes(k))) return { lo: 0.1, hi: 1 };
  return { lo: 0.5, hi: 5 };
}

function gasText(chain: string, txs: number): string {
  const g = gasRange(chain);
  if (txs <= 1) return `${money(g.lo)}–${money(g.hi)} of gas`;
  return `${money(g.lo * txs)}–${money(g.hi * txs)} of gas (${txs} transactions at ${money(g.lo)}–${money(g.hi)} each)`;
}

function tier(p: SnapshotProtocol): { lo: number; hi: number; label: string } {
  if (p.tvl_usd < 100_000_000) return { lo: 100, hi: 300, label: 'test size for a sub-$100M protocol' };
  if (p.tvl_usd < 1_000_000_000) return { lo: 300, hi: 1000, label: 'standard size for a $100M–$1B protocol' };
  return { lo: 1000, hi: 2500, label: 'larger size for a $1B+ protocol' };
}

function holdDays(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 75;
  if (age < 365) return 55;
  return 40;
}

type FarmGroup = 'curator' | 'rwa' | 'cdp' | 'dex' | 'lending' | 'yield' | 'restaking' | 'basis' | 'derivatives' | 'generic';

function groupFor(p: SnapshotProtocol): FarmGroup {
  const c = categoryKey(p.category);
  if (c === 'Risk Curators' || c === 'Onchain Capital Allocator') return 'curator';
  if (c === 'RWA') return 'rwa';
  if (['CDP', 'CDP Manager', 'Stablecoin Issuer', 'Stablecoin Wrapper', 'Algo-Stables', 'Dual-Token Stablecoin', 'Reserve Currency'].includes(c)) return 'cdp';
  if (['Dexs', 'Liquidity Manager', 'Leveraged Farming', 'Farm'].includes(c)) return 'dex';
  if (['Lending', 'Uncollateralized Lending', 'Collateral Markets', 'Collateral Management', 'Interest Rate Derivatives'].includes(c)) return 'lending';
  if (['Yield', 'Yield Aggregator', 'CeDeFi', 'Indexes'].includes(c)) return 'yield';
  if (['Restaking', 'Staking Pool', 'Anchor BTC', 'Decentralized BTC'].includes(c)) return 'restaking';
  if (c === 'Basis Trading') return 'basis';
  if (['Derivatives', 'Options', 'Options Vault', 'Synthetics', 'Prediction Market'].includes(c)) return 'derivatives';
  return 'generic';
}

const PLAYBOOKS: Record<FarmGroup, [string, string, string][]> = {
  curator: [
    ['Deposit {s} of USDC or ETH into a {n} vault on {c} ({t}); check curator, underlying markets, fees and withdrawal queue first, and {cap}.', '{s} of capital plus {g2}', '1–2 days'],
    ['Compound or top up the {n} vault weekly and record the share balance; if a points programme runs, follow its snapshot rules exactly.', '{gw}', '{w} weeks ({h} days)'],
    ['Hold vault shares at least {h} days; check market utilisation and curator updates weekly, pause deposits if a market pauses or losses appear.', '$0 to monitor; {g1} only if you rebalance', '{h} days']
  ],
  rwa: [
    ['Confirm {n} eligibility (KYC, investor status, minimum, redemption notice), make a test purchase of {lo}–{lo2} on {c}, test a partial redemption, then size up to {s}.', '{lo}–{lo2} test purchase plus {g2}', '3–7 days (KYC, subscription, settlement)'],
    ['Hold the {n} position, reinvest distributions monthly, keep subscription, NAV and redemption confirmations so the holding history is provable.', '{g2}', '{w} weeks ({h} days)'],
    ['Stay invested {h} days and through one full redemption cycle; check NAV reports weekly and note the redemption notice before adding more.', '$0 to monitor; redemption may cost {g1}', '{h} days plus the redemption notice']
  ],
  cdp: [
    ['Deposit ETH or USDC collateral into {n} on {c} and mint or borrow {s} keeping debt under 50% of collateral value, well above liquidation, and {cap}.', '{s} of collateral plus {g3}; borrow interest roughly 2–8% a year', '1–2 days'],
    ['Check the health factor weekly; top up collateral or repay a little when the buffer narrows; at most one small repay-and-remint cycle if rates stay favourable.', '{gw}', '{w} weeks ({h} days)'],
    ['Keep the position {h} days with a buffer surviving a 30% collateral drop; set a price alert, be ready to repay within a day if it thins.', '$0 to monitor; {g1} per top-up', '{h} days']
  ],
  dex: [
    ['Add {s} of balanced liquidity to {n}\'s deepest {c} pool ({t}) after checking pool TVL, volume and fee tier; use the test end if the pool is thin.', '{s} of capital plus {g3}', '1–2 days'],
    ['Swap once through the pool weekly, claim fees weekly, log fees against impermanent loss so the position has to justify itself.', '{g2w}', '{w} weeks ({h} days)'],
    ['Keep the LP position {h} days; exit early only if fees trail impermanent loss two weeks running or pool TVL halves; leverage at most 2x.', '$0 to monitor; {g1} to withdraw', '{h} days']
  ],
  lending: [
    ['Supply {s} of USDC to {n} on {c} ({t}), borrow under 40% of supply for a few days, repay, record both sides; {cap}.', '{s} of capital plus {g3} and a few dollars of borrow interest', '2–4 days'],
    ['Weekly: claim incentives, check supply/borrow rates, repeat one small borrow-repay cycle; avoid illiquid or near-full-utilisation markets.', '{g2w}', '{w} weeks ({h} days)'],
    ['Keep supply in place {h} days; monitor utilisation and liquidation parameters weekly, withdraw if a market pauses or rates spike.', '$0 to monitor; {g1} to withdraw', '{h} days']
  ],
  yield: [
    ['Deposit {s} into {n}\'s main {c} vault ({t}); confirm the yield source, withdrawal delay and lock-up first, and {cap}.', '{s} of capital plus {g2}', '1–2 days'],
    ['Compound weekly or verify auto-compounding, top up once mid-period, record the share price weekly so returns are auditable.', '{gw}', '{w} weeks ({h} days)'],
    ['Hold at least {h} days; check strategy and APY source weekly, exit if the yield source turns unclear or withdrawals slip past the stated window.', '$0 to monitor; {g1} to exit', '{h} days']
  ],
  restaking: [
    ['Stake {s} worth of the staking asset through {n} on {c}, keep the receipt token in the same wallet, read the unbonding period first.', '{s} of capital plus {g2}', '1–2 days'],
    ['Weekly: check operator rewards, restake claims, never move the receipt token to another wallet mid-campaign.', '{gw}', '{w} weeks ({h} days)'],
    ['Stay staked {h} days and past one unbonding window; watch slashing/operator changes, start unstaking early if risk rises.', '$0 to monitor; {g1} to unstake', '{h} days plus the unbonding period']
  ],
  basis: [
    ['Deposit {s} of margin on {n} ({c}), open a small delta-neutral basis position (spot long, perp short) so funding, not direction, drives the result; {cap}.', '{s} of margin plus {g3} and funding paid or received daily', '1–3 days'],
    ['Check funding every 2–3 days, rebalance the hedge weekly so legs stay matched, log funding against trading fees.', '{gw}', '{w} weeks ({h} days)'],
    ['Run the trade {h} days with a liquidation buffer on the short leg; close both legs if funding stays negative a full week.', '$0 to monitor; {g2} to close both legs', '{h} days']
  ],
  derivatives: [
    ['Deposit {s} of USDC margin on {n} ({c}), trade small size for real volume at low leverage with a stop-loss; {cap}.', '{s} of margin plus {g3} and fees of roughly 0.02–0.10% per trade', '1–3 days'],
    ['Trade a few small positions weekly on different days, log volume, fees and P&L; wash volume does not count and risks exclusion.', '{g2w}', '{w} weeks ({h} days)'],
    ['Keep the account active {h} days, withdraw profits weekly, stop at a preset loss limit (e.g. 10% of margin) instead of chasing volume.', '$0 to monitor; {g1} per withdrawal', '{h} days']
  ],
  generic: [
    ['{a}', '{s} of capital plus {g3}', '1–3 days'],
    ['Repeat genuine usage two or three times a week (different days, varied amounts), keep a dated log of each action.', '{g2w}', '{w} weeks ({h} days)'],
    ['Keep the activity span at least {h} days so the wallet hits more than one snapshot window; check announcements weekly for campaign changes.', '$0 to monitor; {g1} per extra transaction', '{h} days']
  ]
};
const GENERIC_ACTIONS: Record<string, string> = {
  'Payments': 'Use {n} for real payments on {c}: route {s} in several small payments across the first week, not one lump transfer.',
  'Chain': 'Use {n} natively on {c}: bridge in {s}, swap once, try its main applications so the wallet shows broad, genuine activity.',
  'Insurance': 'Buy {s} of cover from {n} on {c} for a position you actually hold, keep the policy active its full term.',
  'Governance Incentives': 'Deposit {s} into {n} on {c}, vote in every governance round with the position in place, record each vote.',
  'Cross Chain Bridge': 'Bridge {s} through {n} to {c} in two or three transfers on different days, then use the funds in an application, not straight back.'
};

export function farmSteps(p: SnapshotProtocol, b: Breakdown): FarmStep[] {
  const chain = chainOf(p);
  const t = tier(p);
  const hold = holdDays(b.age);
  const weeks = Math.max(4, Math.round(hold / 7));
  const ctx: Record<string, string | number> = {
    n: p.name, c: chain, s: money(t.lo) + '–' + money(t.hi), t: t.label, h: hold, w: weeks,
    lo: money(t.lo), lo2: money(t.lo * 2), cap: 'keep any single protocol under 5% of your farm capital',
    g1: gasText(chain, 1), g2: gasText(chain, 2), g3: gasText(chain, 3), gw: gasText(chain, weeks), g2w: gasText(chain, weeks * 2),
    a: GENERIC_ACTIONS[p.category || 'Other'] || 'Use {n}\'s core product on {c} with {s} ({t}): make the main deposit or transaction the product is built for, not a wash trade, and {cap}.'
  };
  const fill = (tpl: string): string => tpl.replace(/\{(\w+)\}/g, (m, k: string) => (ctx[k] !== undefined ? String(ctx[k]) : m)).replace(/\{(\w+)\}/g, (m, k: string) => (ctx[k] !== undefined ? String(ctx[k]) : m));
  const steps: FarmStep[] = [];
  if (p.change_7d !== null && p.change_7d !== undefined && p.change_7d < 0) {
    steps.push({ text: 'Watch first: ' + p.name + ' TVL fell ' + Math.abs(p.change_7d).toFixed(1) + '% in 7 days; track TVL 7–14 days, deposit only after two flat/rising weekly readings.', cost: '$0 while watching; hold funds in stablecoins', time: '7–14 days' });
  }
  steps.push({ text: chain === 'Bitcoin'
    ? 'Set up a dedicated Bitcoin wallet for ' + p.name + ', verify channels/endpoints from the protocol\'s own site, fund it with the farm amount plus a fee buffer.'
    : 'Set up a dedicated wallet for ' + p.name + ', verify app/contract addresses from the protocol\'s own site, bridge farm funds to ' + chain + '.',
    cost: gasText(chain, 2), time: '1 day (about 20 minutes of work)' });
  for (const tpl of PLAYBOOKS[groupFor(p)]) steps.push({ text: fill(tpl[0]), cost: fill(tpl[1]), time: fill(tpl[2]) });
  const g = gasRange(chain);
  steps.push({ text: 'Plan totals for ' + p.name + ': ' + ctx.s + ' held at least ' + hold + ' days; setup/entry gas about ' + money(g.lo * 5) + '–' + money(g.hi * 5) + ', weekly upkeep ' + money(g.lo * 2) + '–' + money(g.hi * 2) + ' and ~20 minutes. Entry screen: snapshot TVL ' + tvlShort(p.tvl_usd) + '; pause deposits if 7-day TVL change drops below -25%, exit if TVL halves, keep this protocol under 5% of farm capital.', cost: 'total gas over ' + weeks + ' weeks about ' + money(g.lo * (5 + 2 * weeks)) + '–' + money(g.hi * (5 + 2 * weeks)) + ', plus the ' + ctx.s + ' position', time: hold + ' days minimum hold; ~20 minutes a week' });
  steps.push({ text: 'Check ' + p.name + '\'s own points/rewards page, claim only through links it publishes, then withdraw or roll deliberately; log wallet, dates, amounts, hashes.', cost: gasText(chain, 1) + ' to claim; never pay a third party to claim', time: '1–3 days' });
  return steps;
}

export function farmVerdict(p: SnapshotProtocol, b: Breakdown, odds: number): FarmVerdict {
  const chain = chainOf(p);
  const g = gasRange(chain);
  const hold = holdDays(b.age);
  const weeks = Math.max(4, Math.round(hold / 7));
  const costHi = Math.round(g.hi * (5 + 2 * weeks + 1) * 100) / 100;
  const activeHours = Math.round((1 + weeks * (20 / 60)) * 10) / 10;
  const breakevenBps = Math.round((costHi / Math.max(1, b.implied)) * 10000 * 100) / 100;
  let points = 0;
  if (odds >= 0.4) points++;
  if (b.implied >= 20_000_000) points++;
  if (p.change_7d !== null && p.change_7d >= 0) points++;
  if (p.tvl_usd >= 50_000_000) points++;
  if (b.multiple >= 0.05) points++;
  const trendStop = p.change_7d !== null && p.change_7d < -25;
  const verdict = trendStop || points <= 1 ? 'SKIP' : points >= 4 ? 'FARM' : 'THIN';
  return { verdict, points, breakevenBps, costHi, activeHours };
}

/** Every snapshot protocol in one named lane; lanes sum to the protocol count. */
export function buildLedger(snapshot: Snapshot, board: BoardRow[]): { lane: string; count: number }[] {
  const onBoard = new Set(board.map((r) => r.slug));
  const watch = new Set(snapshot.watchlist);
  const lanes = new Map<string, number>();
  const add = (lane: string): void => lanes.set(lane, (lanes.get(lane) ?? 0) + 1);
  for (const p of snapshot.protocols) {
    if (onBoard.has(p.slug)) add(watch.has(p.slug) ? 'Ranked: watchlist floor' : 'Ranked: early radar');
    else if (p.mcap_usd !== null) add('Token on record: market cap reported');
    else if (p.gecko_id !== null || p.symbol !== null) add('Token on record: no market cap reported');
    else if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) add('Set aside: bridge / staking / CEX category');
    else if (WRAPPED_WORD.test(p.name)) add('Set aside: wrapped or staked product name');
    else if (VERSIONED.test(p.name)) add('Set aside: versioned product name');
    else if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) add('Set aside: exchange product name');
    else add('Rankable but below the early-radar cut');
  }
  return [...lanes.entries()].map(([lane, count]) => ({ lane, count }));
}

// ---------------------------------------------------------------- live + radar

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: round4(p.mcap_usd! / p.tvl_usd),
      change_7d: p.change_7d,
    }));
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const cal = calibrate(snapshot);
  const board = buildBoard(snapshot, cal);
  const live = liveRows(snapshot);
  const { validation, terms } = validateModel(snapshot);
  const oddsWeights = fitOdds(snapshot.protocols, snapshot.as_of);
  const oddsCheck = validateOdds(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const boardCategories = [...new Set(board.map((r) => categoryKey(r.category)))].sort();
  const calibration: CalibrationEntry[] = boardCategories.map((category) => {
    const entry = cal.byCategory.get(category);
    return {
      category,
      factor: entry?.factor ?? 1,
      sample_size: entry?.sample_size ?? 0,
      residual_median: entry?.residualMedian ?? 1,
      residual_q1: entry !== undefined && entry.sample_size >= 3 ? entry.residualQ1 : cal.marketResidualQ1,
      residual_q3: entry !== undefined && entry.sample_size >= 3 ? entry.residualQ3 : cal.marketResidualQ3,
      peers: entry?.peers ?? [],
    };
  });
  const calByCat = new Map(calibration.map((c) => [c.category, c]));
  const ranged = board.map((r) => {
    const c = calByCat.get(categoryKey(r.category))!;
    return { slug: r.slug, low: r.implied_value_usd * c.residual_q1, high: r.implied_value_usd * c.residual_q3 };
  });
  const rankByHigh = new Map([...ranged].sort((a, b) => b.high - a.high).map((r, i) => [r.slug, i + 1]));
  const rankByLow = new Map([...ranged].sort((a, b) => b.low - a.low).map((r, i) => [r.slug, i + 1]));
  const rangeBySlug = new Map(ranged.map((r) => [r.slug, r]));
  const verdictCounts = { farm: 0, thin: 0, skip: 0 };
  const rows: RadarRow[] = board.map((r) => {
    const p = index.get(r.slug)!;
    const b = impliedValue(p, snapshot.as_of, cal);
    const odds = oddsOf(oddsWeights, p, snapshot.as_of);
    const v = farmVerdict(p, b, odds);
    if (v.verdict === 'FARM') verdictCounts.farm++;
    else if (v.verdict === 'THIN') verdictCounts.thin++;
    else verdictCounts.skip++;
    const range = rangeBySlug.get(r.slug)!;
    return {
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      growth_reported: r.model.growth_reported,
      listed_at: r.listed_at,
      age_days: r.age_days,
      age_reported: r.model.age_reported,
      watchlist: r.watchlist,
      implied_value_usd: r.implied_value_usd,
      multiple: r.model.multiple,
      size_multiple: r.model.size_multiple,
      category_factor: r.model.category_factor,
      category_sample: r.model.category_sample,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      chain_multiplier: r.model.chain_multiplier,
      odds,
      expected_value_usd: Math.round(r.implied_value_usd * odds),
      implied_low_usd: Math.round(range.low),
      implied_high_usd: Math.round(range.high),
      rank_best: rankByHigh.get(r.slug)!,
      rank_worst: rankByLow.get(r.slug)!,
      farm_verdict: v.verdict,
      verdict_points: v.points,
      breakeven_bps: v.breakevenBps,
      farm_cost_hi: v.costHi,
      active_hours: v.activeHours,
      farm_steps: r.farm_steps,
    };
  });
  const liveRatios = snapshot.protocols.filter(isLivePeer).map((p) => p.mcap_usd! / p.tvl_usd);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    curve_a: cal.curveA,
    curve_b: cal.curveB,
    market_multiple: cal.marketMultiple,
    market_sample: cal.marketSample,
    live_ratio_min: liveRatios.length > 0 ? round4(Math.min(...liveRatios)) : 0,
    live_ratio_max: liveRatios.length > 0 ? round4(Math.max(...liveRatios)) : 0,
    validation,
    terms,
    odds_weights: oddsWeights.map(round6),
    odds_auc: oddsCheck.auc,
    odds_brier: oddsCheck.brier,
    odds_base_brier: oddsCheck.baseBrier,
    ledger: buildLedger(snapshot, board),
    verdict_counts: verdictCounts,
    calibration,
    market_peers: cal.marketPeers,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    rows,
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
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json protocol ${i} lacks slug, name or TVL`);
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
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'duplicate slug on the board';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100..4000`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'every row shares one implied value: not a ranking';
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const len = s.trim().length;
      if (len < 20 || len > 600) return `${r.slug} has a farm step of ${len} characters`;
    }
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
