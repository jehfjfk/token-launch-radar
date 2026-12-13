// Token launch radar model: sealed snapshot in, ranked pre-token board out.
//
// Implied value is derived only from the snapshot's own figures, fitted on its
// 128 live-token peers. Every term passed two held-out tests (leave-one-out
// and a listed_at walk-forward) at the weight used here, or was downweighted
// until it did:
//
//   implied = round( tvl x sizeMultiple(tvl) x growthMult
//                    x maturityMult x chainMult )
//
//   sizeMultiple(tvl)   exp(b0 + b1 x (ln tvl - c) + b2 x max(0, ln tvl - c))
//                       / tvl from a Huber robust fit (IRLS, delta 1.35, MAD
//                       scale) of ln(mcap) on ln(tvl) with a hinge at the
//                       peers' mean ln tvl (c): the slope eases above the
//                       centre (0.61 below, 0.53 above on the full fit), so
//                       the largest protocols are not extrapolated at the
//                       small-protocol slope. The plain line failed the
//                       walk-forward test by comparison.
//   category evidence   live-peer residuals by category are shown in each
//                       detail but no longer move price: a shrunk category
//                       factor (any k tried) failed to improve both held-out
//                       tests once the hinge curve was in.
//   growthMult          1 + clamp(change_7d, -60, 120)/100 x (0.1 up,
//                       0.45 down) plus a downside hinge: below -10% an
//                       extra 0.7 slope on the excess fall (residuals
//                       correlate -0.15 with growth under gentler pricing).
//   maturityMult        tokenless-age term 0.55..1.0 centred on the dated
//                       peers' mean; unreported age counts as fully mature.
//   chainMult           1 + min(5% x (chains-1), 12%) for 2+ chains.
//   peer token odds     IRLS logistic (L2) on leak-free derived features
//                       (piecewise log TVL, age/growth with missing flags,
//                       interactions, a train-only category token rate and
//                       category-relative TVL and growth, main-chain indicators); raw
//                       probabilities, LOO AUC and Brier in the data (Platt
//                       and isotonic calibration both scored worse in
//                       leave-one-out). Expected value = implied x odds.
//   rank uncertainty    bootstrap over the live peers (B=200, seeded):
//                       refit and re-rank, report 5-95% rank and implied
//                       intervals per row.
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

export const MODEL_VERSION = 'radar-7';
export const SHRINK_K = 300;
export const HUBER_DELTA = 1.35;
export const GROWTH_UP = 0.1;
export const GROWTH_DOWN = 0.45;
export const GROWTH_HINGE_T = 0.1;
export const GROWTH_HINGE_S = 0.7;
export const MATURITY_LO = 0.55;
export const CHAIN_PER = 0.05;
export const CHAIN_CAP = 0.12;
export const CHAIN_START = 2;
export const FALLBACK_MULTIPLE = 0.25;
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;
export const ODDS_L2 = 30;
export const ODDS_CAT_SHRINK = 60;
export const ODDS_TOP_CHAINS = ['Ethereum', 'Arbitrum', 'Binance', 'Base', 'Solana', 'Avalanche', 'Polygon', 'Optimism', 'Bitcoin'];
export const BOOT_B = 200;
export const BOOT_SEED = 20261209;
export const REFERENCE_PORTFOLIO_USD = 10_000;

export interface PeerRef {
  name: string;
  category: string;
  tvl_usd: number;
  ratio: number;
}

export interface CalibrationEntry {
  category: string;
  sample_size: number;
  residual_median: number;
  residual_q1: number;
  residual_q3: number;
  peers: PeerRef[];
}

export type Curve =
  | { kind: 'hinge'; center: number; b0: number; b1: number; b2: number }
  | { kind: 'line'; a: number; b: number };

export interface Calibration {
  curve: Curve;
  maturityMean: number;
  byCategory: Map<string, { sample_size: number; residualMedian: number; residualQ1: number; residualQ3: number; peers: PeerRef[] }>;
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
  categoryResidualMedian: number;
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
    category_residual_median: number;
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
  category_residual_median: number;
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
  plan_cap_pct: number;
  plan_cap_usd: number;
  position_usd: number;
  expected_gross_usd: number;
  net_hourly_usd: number;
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
  wf_miss: number;
  wf_within2: number;
  wfd_miss: number;
  wfd_within2: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  curve_center: number;
  curve_b0: number;
  curve_b1: number;
  curve_b2: number;
  curve_slope_below: number;
  curve_slope_above: number;
  maturity_mean: number;
  market_multiple: number;
  market_sample: number;
  live_ratio_min: number;
  live_ratio_max: number;
  validation: ValidationRow[];
  terms: { name: string; loo_miss: number; wf_miss: number; wfd_miss: number; kept: boolean }[];
  odds_weights: number[];
  odds_mu: number[];
  odds_sd: number[];
  odds_cat_rates: Record<string, number>;
  odds_cat_tvl_med: Record<string, number>;
  odds_cat_growth_med: Record<string, number>;
  odds_base_rate: number;
  odds_auc_loo: number;
  odds_brier_loo: number;
  odds_auc_cv: number;
  odds_brier_cv: number;
  odds_base_brier: number;
  odds_bins: { pred: number; obs: number; n: number }[];
  boot_b: number;
  boot_a_sd: number;
  boot_b_sd: number;
  boot_rank_width_median: number;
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

/** Least-squares fit of ln(mcap) on ln(tvl): the Huber starting point and the
 *  earlier model's curve, kept as a validation comparator. */
export function fitOls(peers: SnapshotProtocol[]): { a: number; b: number } {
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

/** Huber robust line fit of ln(mcap) on ln(tvl) by IRLS with a MAD scale:
 *  peers far from the curve are downweighted instead of dragging it. Kept for
 *  the previous-model comparison row. */
export function fitHuberLine(peers: SnapshotProtocol[], delta: number): Curve {
  if (peers.length < 2) return { kind: 'line', a: Math.log(FALLBACK_MULTIPLE), b: 1 };
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  let { a, b } = fitOls(peers);
  for (let iter = 0; iter < 100; iter++) {
    const res = ys.map((y, i) => y - (a + b * xs[i]!));
    const med = median(res);
    const s = 1.4826 * median(res.map((r) => Math.abs(r - med)));
    if (!(s > 1e-12)) break;
    let sw = 0;
    let swx = 0;
    let swy = 0;
    let swxx = 0;
    let swxy = 0;
    for (let i = 0; i < xs.length; i++) {
      const u = res[i]! / (delta * s);
      const w = Math.abs(u) <= 1 ? 1 : 1 / Math.abs(u);
      sw += w;
      swx += w * xs[i]!;
      swy += w * ys[i]!;
      swxx += w * xs[i]! * xs[i]!;
      swxy += w * xs[i]! * ys[i]!;
    }
    const det = sw * swxx - swx * swx;
    if (det === 0) break;
    const na = (swy * swxx - swx * swxy) / det;
    const nb = (sw * swxy - swx * swy) / det;
    const shift = Math.max(Math.abs(na - a), Math.abs(nb - b));
    a = na;
    b = nb;
    if (shift < 1e-12) break;
  }
  return { kind: 'line', a, b };
}

/** Huber robust hinge fit: ln(mcap) on [1, ln tvl - c, max(0, ln tvl - c)]
 *  with the knot c at the training peers' mean ln tvl, IRLS with a MAD scale.
 *  The slope above the centre is b1 + b2. */
export function fitHingeCurve(peers: SnapshotProtocol[], delta: number): Curve {
  if (peers.length < 4) return { kind: 'line', a: Math.log(FALLBACK_MULTIPLE), b: 1 };
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const center = xs.reduce((s, v) => s + v, 0) / xs.length;
  const design = xs.map((x) => [1, x - center, Math.max(0, x - center)]);
  const solveW = (w: number[]): number[] => {
    const A: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const bvec = [0, 0, 0];
    for (let i = 0; i < xs.length; i++) {
      for (let j = 0; j < 3; j++) {
        bvec[j]! += w[i]! * design[i]![j]! * ys[i]!;
        for (let k = 0; k < 3; k++) A[j]![k]! += w[i]! * design[i]![j]! * design[i]![k]!;
      }
    }
    return solveLinear(A, bvec);
  };
  let beta = solveW(xs.map(() => 1));
  for (let iter = 0; iter < 100; iter++) {
    const res = ys.map((y, i) => y - (beta[0]! * design[i]![0]! + beta[1]! * design[i]![1]! + beta[2]! * design[i]![2]!));
    const med = median(res);
    const s = 1.4826 * median(res.map((r) => Math.abs(r - med)));
    if (!(s > 1e-12)) break;
    const w = res.map((r) => {
      const u = r / (delta * s);
      return Math.abs(u) <= 1 ? 1 : 1 / Math.abs(u);
    });
    const next = solveW(w);
    const shift = Math.max(Math.abs(next[0]! - beta[0]!), Math.abs(next[1]! - beta[1]!), Math.abs(next[2]! - beta[2]!));
    beta = next;
    if (shift < 1e-12) break;
  }
  return { kind: 'hinge', center, b0: beta[0]!, b1: beta[1]!, b2: beta[2]! };
}

function curveValue(curve: Curve, tvl: number): number {
  const lt = Math.log(Math.max(1, tvl));
  if (curve.kind === 'line') return Math.exp(curve.a + curve.b * lt);
  const d = lt - curve.center;
  return Math.exp(curve.b0 + curve.b1 * d + curve.b2 * Math.max(0, d));
}

/** Shrunk category factor: median residual of the category's live peers,
 *  pulled toward 1 by n/(n+k). Used only by the previous-model comparison
 *  row and the rejected-term check; the board itself applies no factor. */
export function categoryFactorK(train: SnapshotProtocol[], curve: Curve, category: string, k: number): { factor: number; n: number; residualMedian: number } {
  const residuals = train.filter((p) => categoryKey(p.category) === category).map((p) => p.mcap_usd! / curveValue(curve, p.tvl_usd));
  if (residuals.length === 0) return { factor: 1, n: 0, residualMedian: 1 };
  const med = median(residuals);
  const w = residuals.length / (residuals.length + k);
  return { factor: Math.exp(w * Math.log(med)), n: residuals.length, residualMedian: med };
}

/** Raw tokenless-age term lo..1.0 (1095 days caps it). */
function maturityRaw(age: number, lo: number): number {
  return lo + (Math.min(Math.max(age, 0), 1095) / 1095) * (1 - lo);
}

/** Mean raw maturity over a training set's dated peers: the centring divisor. */
export function maturityMeanOf(train: SnapshotProtocol[], asOf: string, lo: number): number {
  const vals = train.map((p) => ageDays(asOf, p.listed_at)).filter((a): a is number => a !== null).map((a) => maturityRaw(a, lo));
  return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : 1;
}

/** Centred maturity multiplier: relative tokenless age versus dated peers.
 *  Unreported age counts as fully mature (raw 1.0) when undatedFull, else
 *  neutral (x1) as in the previous model. */
export function maturityMultOf(p: SnapshotProtocol, asOf: string, mean: number, lo: number, undatedFull: boolean): number {
  const age = ageDays(asOf, p.listed_at);
  if (age === null) return undatedFull ? 1 / mean : 1;
  return maturityRaw(age, lo) / mean;
}

export interface PredictCfg {
  fit: 'huber' | 'ols';
  hinge: boolean;
  delta: number;
  catK: number | null;
  growthUp: number;
  growthDown: number;
  growthHingeS: number;
  maturityLo: number | null;
  undatedFull: boolean;
  chainPer: number;
  chainCap: number;
  chainStart: number;
}

export const FINAL_CFG: PredictCfg = { fit: 'huber', hinge: true, delta: HUBER_DELTA, catK: null, growthUp: GROWTH_UP, growthDown: GROWTH_DOWN, growthHingeS: GROWTH_HINGE_S, maturityLo: MATURITY_LO, undatedFull: true, chainPer: CHAIN_PER, chainCap: CHAIN_CAP, chainStart: CHAIN_START };
const V5_CFG: PredictCfg = { fit: 'huber', hinge: true, delta: HUBER_DELTA, catK: null, growthUp: 0.1, growthDown: 0.3, growthHingeS: 0, maturityLo: 0.5, undatedFull: true, chainPer: 0.04, chainCap: 0.08, chainStart: 3 };

/** Predict a live peer's market cap from a training set of other live peers. */
export function predictWith(train: SnapshotProtocol[], p: SnapshotProtocol, asOf: string, cfg: PredictCfg): number {
  const curve: Curve = cfg.fit === 'ols'
    ? { kind: 'line', ...fitOls(train) }
    : cfg.hinge
      ? fitHingeCurve(train, cfg.delta)
      : fitHuberLine(train, cfg.delta);
  let v = curveValue(curve, p.tvl_usd);
  if (cfg.catK !== null) v *= categoryFactorK(train, curve, categoryKey(p.category), cfg.catK).factor;
  if (cfg.growthUp > 0 || cfg.growthDown > 0) v *= growthMultOf(p, cfg.growthUp, cfg.growthDown, cfg.growthHingeS);
  if (cfg.maturityLo !== null) v *= maturityMultOf(p, asOf, maturityMeanOf(train, asOf, cfg.maturityLo), cfg.maturityLo, cfg.undatedFull);
  if (cfg.chainCap > 0) v *= chainMultOf(p, cfg.chainPer, cfg.chainCap, cfg.chainStart);
  return v;
}

/** Category size-curve calibration from the snapshot's live-token protocols. A
 *  recorded mcap of 0 is treated as unreported: it carries no valuation signal. */
export function calibrate(snapshot: Snapshot): Calibration {
  const peers = snapshot.protocols.filter(isLivePeer);
  const curve = fitHingeCurve(peers, HUBER_DELTA);
  const allRatios = peers.map((p) => p.mcap_usd! / p.tvl_usd);
  const marketPeers: PeerRef[] = peers
    .map((p) => ({ name: p.name, category: categoryKey(p.category), tvl_usd: p.tvl_usd, ratio: round4(p.mcap_usd! / p.tvl_usd) }))
    .sort((a, b) => a.tvl_usd - b.tvl_usd || (a.name < b.name ? -1 : 1));
  const byCategory = new Map<string, { sample_size: number; residualMedian: number; residualQ1: number; residualQ3: number; peers: PeerRef[] }>();
  const cats = [...new Set(peers.map((p) => categoryKey(p.category)))];
  for (const key of cats) {
    const inCat = peers.filter((p) => categoryKey(p.category) === key);
    const residuals = inCat.map((p) => p.mcap_usd! / curveValue(curve, p.tvl_usd));
    const residualMedian = median(residuals);
    byCategory.set(key, {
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
    curve,
    maturityMean: round6(maturityMeanOf(peers, snapshot.as_of, MATURITY_LO)),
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
  const sizeValue = curveValue(cal.curve, p.tvl_usd);
  const sizeMultiple = p.tvl_usd > 0 ? sizeValue / p.tvl_usd : FALLBACK_MULTIPLE;
  const entry = cal.byCategory.get(categoryKey(p.category));
  const multiple = round6(sizeMultiple);
  const maturityMult = maturityMultOf(p, asOf, cal.maturityMean, MATURITY_LO, true);
  const chainMult = chainMultOf(p, CHAIN_PER, CHAIN_CAP, CHAIN_START);
  const growthMult = growthMultOf(p, GROWTH_UP, GROWTH_DOWN, GROWTH_HINGE_S);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return {
    implied,
    multiple,
    sizeMultiple: round6(sizeMultiple),
    categoryResidualMedian: entry?.residualMedian ?? 1,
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

function growthMultOf(p: SnapshotProtocol, upWeight: number, downWeight: number, hingeS = 0): number {
  const g = (p.change_7d !== null && Number.isFinite(p.change_7d) ? p.change_7d : 0);
  const clamped = Math.min(120, Math.max(-60, g)) / 100;
  let m = 1 + clamped * (clamped >= 0 ? upWeight : downWeight);
  if (hingeS !== 0 && clamped < -GROWTH_HINGE_T) m += hingeS * (clamped + GROWTH_HINGE_T);
  return m;
}
function chainMultOf(p: SnapshotProtocol, per: number, cap: number, start = 3): number {
  return p.chains.length >= start ? 1 + Math.min(per * (p.chains.length - (start - 1)), cap) : 1;
}

export function validateModel(snapshot: Snapshot): { validation: ValidationRow[]; terms: { name: string; loo_miss: number; wf_miss: number; wfd_miss: number; kept: boolean }[] } {
  const peers = snapshot.protocols.filter(isLivePeer);
  const asOf = snapshot.as_of;
  type Fn = (train: SnapshotProtocol[], p: SnapshotProtocol) => number;
  const looPred = (fn: Fn): Map<string, number> => {
    const out = new Map<string, number>();
    peers.forEach((p, i) => out.set(p.slug, fn(peers.filter((_, j) => j !== i), p)));
    return out;
  };
  const splitPred = (fn: Fn): { miss: number[]; within2: number[] } => {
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
  // Walk-forward: train on the earlier-listed half, test on the later half.
  // Dated peers only for the headline number (undated peers cannot be
  // time-ordered); the all-peers variant sorts undated peers last.
  const wfPred = (fn: Fn, datedOnly: boolean): { miss: number; within2: number } => {
    const pool = datedOnly ? peers.filter((p) => p.listed_at !== null) : peers;
    const sorted = [...pool].sort((a, b) => {
      const ka = a.listed_at ?? '9999-12-31';
      const kb = b.listed_at ?? '9999-12-31';
      return ka < kb ? -1 : ka > kb ? 1 : a.slug < b.slug ? -1 : 1;
    });
    const mid = Math.floor(sorted.length / 2);
    const train = sorted.slice(0, mid);
    const test = sorted.slice(mid);
    return missStats(new Map(test.map((p) => [p.slug, fn(train, p)])), test);
  };
  const flatFn: Fn = (_t, p) => p.tvl_usd * FALLBACK_MULTIPLE;
  const catMedianFn: Fn = (train, p) => {
    const inCat = train.filter((q) => categoryKey(q.category) === categoryKey(p.category)).map((q) => q.mcap_usd! / q.tvl_usd);
    const m = inCat.length >= 3 ? median(inCat) : median(train.map((q) => q.mcap_usd! / q.tvl_usd));
    return p.tvl_usd * m;
  };
  const v3Fn: Fn = (train, p) => {
    const curve: Curve = { kind: 'line', ...fitOls(train) };
    const age = ageDays(asOf, p.listed_at) ?? 365;
    const maturity = 0.6 + (Math.min(Math.max(age, 0), 1095) / 1095) * 0.4;
    return curveValue(curve, p.tvl_usd) * categoryFactorK(train, curve, categoryKey(p.category), 6).factor * growthMultOf(p, 0.5, 0.5) * maturity * chainMultOf(p, 0.02, 0.06);
  };
  const v5Fn: Fn = (train, p) => predictWith(train, p, asOf, V5_CFG);
  const finalFn: Fn = (train, p) => predictWith(train, p, asOf, FINAL_CFG);
  const row = (name: string, fn: Fn): ValidationRow => {
    const loo = missStats(looPred(fn), peers);
    const split = splitPred(fn);
    const wf = wfPred(fn, false);
    const wfd = wfPred(fn, true);
    return { name, loo_miss: loo.miss, loo_within2: loo.within2, split_miss: split.miss, split_within2: split.within2, wf_miss: wf.miss, wf_within2: wf.within2, wfd_miss: wfd.miss, wfd_within2: wfd.within2 };
  };
  const validation = [
    row('Flat multiple x0.25', flatFn),
    row('Category median multiple', catMedianFn),
    row('Earlier model (OLS curve, k=6, growth x0.5, 365d age default)', v3Fn),
    row('Previous model (hinge curve, growth up x0.1/down x0.3, maturity 0.5, chains +4% to 8% from 3)', v5Fn),
    row('Huber hinge curve x downside-hinge growth x centred maturity x chains from 2 (this board)', finalFn),
  ];
  const seq = (name: string, cfg: PredictCfg, kept: boolean): { name: string; loo_miss: number; wf_miss: number; wfd_miss: number; kept: boolean } => {
    const fn: Fn = (t, p) => predictWith(t, p, asOf, cfg);
    return { name, loo_miss: missStats(looPred(fn), peers).miss, wf_miss: wfPred(fn, false).miss, wfd_miss: wfPred(fn, true).miss, kept };
  };
  const curveOnly: PredictCfg = { ...FINAL_CFG, growthUp: 0, growthDown: 0, growthHingeS: 0, maturityLo: null, chainPer: 0, chainCap: 0 };
  const terms = [
    seq('Huber hinge size curve (delta 1.35)', curveOnly, true),
    seq('+ Centred maturity (unreported age fully mature)', { ...curveOnly, maturityLo: MATURITY_LO, undatedFull: true }, true),
    seq('+ Asymmetric growth with downside hinge (up x0.1 / down x0.45, extra x0.7 below -10%)', { ...curveOnly, maturityLo: MATURITY_LO, undatedFull: true, growthUp: GROWTH_UP, growthDown: GROWTH_DOWN, growthHingeS: GROWTH_HINGE_S }, true),
    seq('+ Chain breadth bonus from 2nd chain to +12%', FINAL_CFG, true),
    seq('+ Category factor (shrunk, k=300) - no clear gain, not applied', { ...FINAL_CFG, catK: SHRINK_K }, false),
  ];
  return { validation, terms };
}

// ---------------------------------------------------------- peer token odds

/** Deterministic PRNG (mulberry32) for seeded shuffles and the bootstrap:
 *  both program runs must write identical bytes. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const rand = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Train-only category token-record rate, shrunk toward the base rate. */
export function catRatesOf(train: SnapshotProtocol[]): { rates: Map<string, number>; base: number } {
  const base = train.length > 0 ? train.filter(hasTokenRecord).length / train.length : 0.5;
  const sums = new Map<string, { y: number; n: number }>();
  for (const p of train) {
    const key = categoryKey(p.category);
    const e = sums.get(key) ?? { y: 0, n: 0 };
    e.y += hasTokenRecord(p) ? 1 : 0;
    e.n += 1;
    sums.set(key, e);
  }
  const rates = new Map<string, number>();
  for (const [key, e] of sums) rates.set(key, (e.y + ODDS_CAT_SHRINK * base) / (e.n + ODDS_CAT_SHRINK));
  return { rates, base };
}

/** Train-only category median of log10 TVL, for the category-relative size
 *  feature (a protocol's size against its own category's typical size). */
export function catTvlMedOf(train: SnapshotProtocol[]): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of train) {
    const key = categoryKey(p.category);
    const arr = byCat.get(key) ?? [];
    arr.push(Math.log10(Math.max(1, p.tvl_usd)));
    byCat.set(key, arr);
  }
  const out = new Map<string, number>();
  for (const [key, arr] of byCat) out.set(key, median(arr));
  return out;
}

/** Train-only category median of clamped 7d growth (reported only). */
export function catGrowthMedOf(train: SnapshotProtocol[]): Map<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of train) {
    if (p.change_7d === null || !Number.isFinite(p.change_7d)) continue;
    const key = categoryKey(p.category);
    const arr = byCat.get(key) ?? [];
    arr.push(Math.min(120, Math.max(-60, p.change_7d)) / 100);
    byCat.set(key, arr);
  }
  const out = new Map<string, number>();
  for (const [key, arr] of byCat) out.set(key, median(arr));
  return out;
}

/** Leak-free odds features: derived only from TVL, age, growth, chains and
 *  category; never from mcap/gecko/symbol, which define the label. */
export function oddsFeatures(p: SnapshotProtocol, asOf: string, catRate: number, catMed: number, catGrowthMed = 0): number[] {
  const age = ageDays(asOf, p.listed_at);
  const ageMissing = age === null ? 1 : 0;
  const ageV = age ?? 365;
  const ageC = Math.min(ageV, 1095) / 365 - 1;
  const logTvl = Math.log10(Math.max(1, p.tvl_usd));
  const lt = logTvl - 8;
  const gMissing = p.change_7d === null || !Number.isFinite(p.change_7d) ? 1 : 0;
  const g = Math.min(120, Math.max(-60, gMissing === 1 ? 0 : p.change_7d!)) / 100;
  const nch = Math.min(p.chains.length, 12) / 4 - 0.5;
  const feats = [1, lt, Math.max(0, lt), Math.min(0, lt), ageC, ageMissing, g, gMissing, nch, lt * ageC, lt * g, ageC * g, lt * lt, catRate];
  for (const c of ODDS_TOP_CHAINS) feats.push(p.chains.includes(c) ? 1 : 0);
  feats.push(
    Math.max(0, lt - 1), Math.max(0, -lt - 1), Math.max(0, ageC - 1), Math.max(0, -ageC - 0.5),
    Math.max(0, g), Math.min(0, g), Math.abs(g),
    ageV < 180 ? 1 : 0, ageV >= 180 && ageV < 730 ? 1 : 0, ageV >= 1095 ? 1 : 0,
    lt * catRate, ageC * catRate, nch * lt,
    p.chains.length >= 5 ? 1 : 0, p.chains.length === 1 ? 1 : 0,
    Math.log1p(p.chains.length),
  );
  const rel = logTvl - catMed;
  const relG = g - catGrowthMed;
  feats.push(
    rel, rel * catRate, Math.log1p(ageV) / Math.log(1095),
    p.chains.includes('Ethereum') && p.chains.length >= 3 ? 1 : 0,
    lt * gMissing,
    relG, relG * catRate,
  );
  return feats;
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    const tmp = M[col]!;
    M[col] = M[piv]!;
    M[piv] = tmp;
    const d = M[col]![col]!;
    if (Math.abs(d) < 1e-14) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r]![col]! / d;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row, i) => row[n]! / (Math.abs(row[i]!) < 1e-14 ? 1 : row[i]!));
}

export interface OddsModel {
  w: number[];
  mu: number[];
  sd: number[];
  rates: Map<string, number>;
  base: number;
  catMed: Map<string, number>;
  catGrowthMed: Map<string, number>;
}

function fitIrls(X: number[][], y: number[]): { w: number[]; mu: number[]; sd: number[] } {
  const n = X.length;
  const d = X[0]!.length;
  const mu = new Array<number>(d).fill(0);
  const sd = new Array<number>(d).fill(1);
  for (let j = 1; j < d; j++) {
    const mean = X.reduce((s, row) => s + row[j]!, 0) / n;
    const varSum = X.reduce((s, row) => s + (row[j]! - mean) * (row[j]! - mean), 0) / n;
    mu[j] = mean;
    sd[j] = varSum > 0 ? Math.sqrt(varSum) : 1;
  }
  const Xs = X.map((row) => row.map((v, j) => (v - mu[j]!) / sd[j]!));
  const w = new Array<number>(d).fill(0);
  for (let iter = 0; iter < 25; iter++) {
    const grad = new Array<number>(d).fill(0);
    const H: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    for (let i = 0; i < n; i++) {
      const row = Xs[i]!;
      let z = 0;
      for (let j = 0; j < d; j++) z += w[j]! * row[j]!;
      const pr = 1 / (1 + Math.exp(-z));
      const diff = pr - y[i]!;
      const wt = pr * (1 - pr);
      for (let j = 0; j < d; j++) {
        grad[j]! += diff * row[j]!;
        for (let k = j; k < d; k++) H[j]![k]! += wt * row[j]! * row[k]!;
      }
    }
    for (let j = 0; j < d; j++) {
      grad[j]! /= n;
      for (let k = j; k < d; k++) {
        H[j]![k]! /= n;
        H[k]![j] = H[j]![k]!;
      }
      if (j > 0) {
        grad[j]! += (ODDS_L2 / n) * w[j]!;
        H[j]![j]! += ODDS_L2 / n;
      }
    }
    const step = solveLinear(H, grad);
    let maxStep = 0;
    for (let j = 0; j < d; j++) {
      w[j]! -= step[j]!;
      maxStep = Math.max(maxStep, Math.abs(step[j]!));
    }
    if (maxStep < 1e-10) break;
  }
  return { w, mu, sd };
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

function oddsRawOf(model: OddsModel, p: SnapshotProtocol, asOf: string): number {
  const key = categoryKey(p.category);
  const x = oddsFeatures(p, asOf, model.rates.get(key) ?? model.base, model.catMed.get(key) ?? 8, model.catGrowthMed.get(key) ?? 0);
  let z = 0;
  for (let j = 0; j < x.length; j++) z += model.w[j]! * ((x[j]! - model.mu[j]!) / model.sd[j]!);
  return sigmoid(z);
}

/** Fit the odds model on a training set. Probabilities are the raw IRLS
 *  output: Platt and isotonic recalibration both scored worse in
 *  leave-one-out tests, so neither is applied. */
export function fitOddsModel(train: SnapshotProtocol[], asOf: string): OddsModel {
  const { rates, base } = catRatesOf(train);
  const catMed = catTvlMedOf(train);
  const catGrowthMed = catGrowthMedOf(train);
  const X = train.map((p) => oddsFeatures(p, asOf, rates.get(categoryKey(p.category)) ?? base, catMed.get(categoryKey(p.category)) ?? 8, catGrowthMed.get(categoryKey(p.category)) ?? 0));
  const y = train.map((p) => (hasTokenRecord(p) ? 1 : 0));
  const { w, mu, sd } = fitIrls(X, y);
  return { w, mu, sd, rates, base, catMed, catGrowthMed };
}

export function oddsOf(model: OddsModel, p: SnapshotProtocol, asOf: string): number {
  return Math.round(oddsRawOf(model, p, asOf) * 1e4) / 1e4;
}

function aucOf(scored: { pr: number; y: number }[]): number {
  const pos = scored.filter((s) => s.y === 1).map((s) => s.pr);
  const neg = scored.filter((s) => s.y === 0).map((s) => s.pr);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / Math.max(1, pos.length * neg.length);
}

export function validateOdds(snapshot: Snapshot): { aucLoo: number; brierLoo: number; aucCv: number; brierCv: number; baseBrier: number; bins: { pred: number; obs: number; n: number }[] } {
  const all = snapshot.protocols;
  const asOf = snapshot.as_of;
  const yOf = (p: SnapshotProtocol): number => (hasTokenRecord(p) ? 1 : 0);
  // Leave-one-out probabilities (category rates and medians refit per fold).
  const looScored: { pr: number; y: number }[] = [];
  for (let i = 0; i < all.length; i++) {
    const train = all.filter((_, j) => j !== i);
    const { rates, base } = catRatesOf(train);
    const catMed = catTvlMedOf(train);
    const catGrowthMed = catGrowthMedOf(train);
    const fit = fitIrls(train.map((p) => oddsFeatures(p, asOf, rates.get(categoryKey(p.category)) ?? base, catMed.get(categoryKey(p.category)) ?? 8, catGrowthMed.get(categoryKey(p.category)) ?? 0)), train.map(yOf));
    looScored.push({ pr: oddsRawOf({ ...fit, rates, base, catMed, catGrowthMed }, all[i]!, asOf), y: yOf(all[i]!) });
  }
  // 10-fold cross-validation, full refit inside each fold.
  const order = shuffled(all.map((_, i) => i), 11);
  const cvScored: { pr: number; y: number }[] = [];
  for (let f = 0; f < 10; f++) {
    const te = order.filter((_, i) => i % 10 === f);
    const teSet = new Set(te);
    const train = order.filter((i) => !teSet.has(i)).map((i) => all[i]!);
    const model = fitOddsModel(train, asOf);
    for (const i of te) cvScored.push({ pr: oddsOf(model, all[i]!, asOf), y: yOf(all[i]!) });
  }
  const brier = (s: { pr: number; y: number }[]): number => s.reduce((sum, x) => sum + (x.pr - x.y) * (x.pr - x.y), 0) / s.length;
  const baseRate = all.filter(hasTokenRecord).length / all.length;
  const sorted = [...cvScored].sort((a, b) => a.pr - b.pr);
  const bins: { pred: number; obs: number; n: number }[] = [];
  for (let bIdx = 0; bIdx < 10; bIdx++) {
    const slice = sorted.slice(Math.floor((bIdx * sorted.length) / 10), Math.floor(((bIdx + 1) * sorted.length) / 10));
    if (slice.length === 0) continue;
    bins.push({
      pred: round4(slice.reduce((s, x) => s + x.pr, 0) / slice.length),
      obs: round4(slice.reduce((s, x) => s + x.y, 0) / slice.length),
      n: slice.length,
    });
  }
  return {
    aucLoo: round4(aucOf(looScored)),
    brierLoo: round4(brier(looScored)),
    aucCv: round4(aucOf(cvScored)),
    brierCv: round4(brier(cvScored)),
    baseBrier: round4(brier(all.map((p) => ({ pr: baseRate, y: yOf(p) })))),
    bins,
  };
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
      category_residual_median: s.b.categoryResidualMedian,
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

export interface FarmVerdict {
  verdict: string;
  points: number;
  breakevenBps: number;
  costHi: number;
  activeHours: number;
  planCapPct: number;
  planCapUsd: number;
  positionUsd: number;
  expectedGrossUsd: number;
  netHourlyUsd: number;
}

/** Five-screen farm verdict plus plan economics. The plan cap is a share of a
 *  stated $10,000 reference farm portfolio (FARM 5%, THIN 2%, SKIP 0.5%);
 *  the modelled position is the TVL-tier midpoint capped at that share.
 *  Expected gross assumes any token value is shared pro-rata to capital
 *  against TVL: expected value x position / (TVL + position). Net per hour
 *  subtracts the high-end gas cost and divides by active hours. */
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
  const planCapPct = verdict === 'FARM' ? 5 : verdict === 'THIN' ? 2 : 0.5;
  const planCapUsd = Math.round((REFERENCE_PORTFOLIO_USD * planCapPct) / 100);
  const t = tier(p);
  const positionUsd = Math.min(Math.round((t.lo + t.hi) / 2), planCapUsd);
  const expectedGrossUsd = Math.round(b.implied * odds * (positionUsd / Math.max(1, p.tvl_usd + positionUsd)));
  const netHourlyUsd = Math.round(((expectedGrossUsd - costHi) / Math.max(0.1, activeHours)) * 100) / 100;
  return { verdict, points, breakevenBps, costHi, activeHours, planCapPct, planCapUsd, positionUsd, expectedGrossUsd, netHourlyUsd };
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
  const oddsModel = fitOddsModel(snapshot.protocols, snapshot.as_of);
  const oddsCheck = validateOdds(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const boardCategories = [...new Set(board.map((r) => categoryKey(r.category)))].sort();
  const calibration: CalibrationEntry[] = boardCategories.map((category) => {
    const entry = cal.byCategory.get(category);
    return {
      category,
      sample_size: entry?.sample_size ?? 0,
      residual_median: entry?.residualMedian ?? 1,
      residual_q1: entry !== undefined && entry.sample_size >= 3 ? entry.residualQ1 : cal.marketResidualQ1,
      residual_q3: entry !== undefined && entry.sample_size >= 3 ? entry.residualQ3 : cal.marketResidualQ3,
      peers: entry?.peers ?? [],
    };
  });
  // Bootstrap rank/implied intervals: resample the live peers, refit the
  // hinge curve and maturity centring, re-rank the fixed board.
  const peers = snapshot.protocols.filter(isLivePeer);
  const rand = mulberry32(BOOT_SEED);
  const rankSamples = new Map<string, number[]>(board.map((r) => [r.slug, []]));
  const impSamples = new Map<string, number[]>(board.map((r) => [r.slug, []]));
  const aSamples: number[] = [];
  const bSamples: number[] = [];
  for (let rep = 0; rep < BOOT_B; rep++) {
    const train = peers.map(() => peers[Math.floor(rand() * peers.length)]!);
    const curve = fitHingeCurve(train, HUBER_DELTA);
    if (curve.kind === 'hinge') {
      aSamples.push(curve.b1);
      bSamples.push(curve.b1 + curve.b2);
    }
    const meanM = maturityMeanOf(train, snapshot.as_of, MATURITY_LO);
    const vals = board.map((r) => {
      const p = index.get(r.slug)!;
      let v = curveValue(curve, p.tvl_usd);
      v *= growthMultOf(p, GROWTH_UP, GROWTH_DOWN, GROWTH_HINGE_S);
      v *= maturityMultOf(p, snapshot.as_of, meanM, MATURITY_LO, true);
      v *= chainMultOf(p, CHAIN_PER, CHAIN_CAP, CHAIN_START);
      return { slug: r.slug, v: Math.max(1, Math.round(v)) };
    });
    const order = [...vals].sort((x, y) => y.v - x.v || (x.slug < y.slug ? -1 : 1));
    order.forEach((entry, i) => {
      rankSamples.get(entry.slug)!.push(i + 1);
      impSamples.get(entry.slug)!.push(entry.v);
    });
  }
  const sdOf = (vals: number[]): number => {
    const m = vals.reduce((s, v) => s + v, 0) / vals.length;
    return Math.sqrt(vals.reduce((s, v) => s + (v - m) * (v - m), 0) / vals.length);
  };
  const rankWidths: number[] = [];
  const rangeBySlug = new Map<string, { low: number; high: number; best: number; worst: number }>();
  for (const r of board) {
    const rs = rankSamples.get(r.slug)!;
    const iv = impSamples.get(r.slug)!;
    const best = Math.max(1, Math.floor(quantile(rs, 0.05)));
    const worst = Math.min(board.length, Math.ceil(quantile(rs, 0.95)));
    rankWidths.push(worst - best);
    rangeBySlug.set(r.slug, { low: Math.round(quantile(iv, 0.05)), high: Math.round(quantile(iv, 0.95)), best, worst });
  }
  const verdictCounts = { farm: 0, thin: 0, skip: 0 };
  const rows: RadarRow[] = board.map((r) => {
    const p = index.get(r.slug)!;
    const b = impliedValue(p, snapshot.as_of, cal);
    const odds = oddsOf(oddsModel, p, snapshot.as_of);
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
      category_residual_median: r.model.category_residual_median,
      category_sample: r.model.category_sample,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      chain_multiplier: r.model.chain_multiplier,
      odds,
      expected_value_usd: Math.round(r.implied_value_usd * odds),
      implied_low_usd: range.low,
      implied_high_usd: range.high,
      rank_best: range.best,
      rank_worst: range.worst,
      farm_verdict: v.verdict,
      verdict_points: v.points,
      breakeven_bps: v.breakevenBps,
      farm_cost_hi: v.costHi,
      active_hours: v.activeHours,
      plan_cap_pct: v.planCapPct,
      plan_cap_usd: v.planCapUsd,
      position_usd: v.positionUsd,
      expected_gross_usd: v.expectedGrossUsd,
      net_hourly_usd: v.netHourlyUsd,
      farm_steps: r.farm_steps,
    };
  });
  const liveRatios = snapshot.protocols.filter(isLivePeer).map((p) => p.mcap_usd! / p.tvl_usd);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    curve_center: cal.curve.kind === 'hinge' ? round6(cal.curve.center) : 0,
    curve_b0: cal.curve.kind === 'hinge' ? round6(cal.curve.b0) : 0,
    curve_b1: cal.curve.kind === 'hinge' ? round6(cal.curve.b1) : 0,
    curve_b2: cal.curve.kind === 'hinge' ? round6(cal.curve.b2) : 0,
    curve_slope_below: cal.curve.kind === 'hinge' ? round6(cal.curve.b1) : 0,
    curve_slope_above: cal.curve.kind === 'hinge' ? round6(cal.curve.b1 + cal.curve.b2) : 0,
    maturity_mean: cal.maturityMean,
    market_multiple: cal.marketMultiple,
    market_sample: cal.marketSample,
    live_ratio_min: liveRatios.length > 0 ? round4(Math.min(...liveRatios)) : 0,
    live_ratio_max: liveRatios.length > 0 ? round4(Math.max(...liveRatios)) : 0,
    validation,
    terms,
    odds_weights: oddsModel.w,
    odds_mu: oddsModel.mu,
    odds_sd: oddsModel.sd,
    odds_cat_rates: Object.fromEntries([...oddsModel.rates.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
    odds_cat_tvl_med: Object.fromEntries([...oddsModel.catMed.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
    odds_cat_growth_med: Object.fromEntries([...oddsModel.catGrowthMed.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
    odds_base_rate: oddsModel.base,
    odds_auc_loo: oddsCheck.aucLoo,
    odds_brier_loo: oddsCheck.brierLoo,
    odds_auc_cv: oddsCheck.aucCv,
    odds_brier_cv: oddsCheck.brierCv,
    odds_base_brier: oddsCheck.baseBrier,
    odds_bins: oddsCheck.bins,
    boot_b: BOOT_B,
    boot_a_sd: round4(sdOf(aSamples)),
    boot_b_sd: round4(sdOf(bSamples)),
    boot_rank_width_median: Math.round(median(rankWidths) * 10) / 10,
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
