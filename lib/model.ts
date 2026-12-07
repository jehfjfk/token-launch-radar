// Token launch radar model: sealed snapshot in, ranked pre-token board out.
//
// Implied value is derived only from the snapshot's own figures:
//
//   implied = round( tvl_usd x multiple(category) x growthMult x maturityMult x chainMult )
//
//   multiple(category)  median mcap/TVL of live-token protocols in the same category,
//                       computed from this snapshot; a category with fewer than 3 live
//                       samples falls back to the all-market median, and if the snapshot
//                       held no live sample at all, to 0.25. The dashboard prints the
//                       multiple and its sample size for every row.
//   growthMult          1 + clamp(change_7d, -60, 120) / 100 x 0.5; an unreported
//                       change_7d counts as 0 and is flagged as unreported.
//   maturityMult        0.6 + min(age_days, 1095) / 1095 x 0.4, where age is days since
//                       DefiLlama first tracked the protocol (listed_at); an unreported
//                       listed_at counts as 365 days and is flagged.
//   chainMult           1 + min(0.02 x (chains - 2), 0.06) when the protocol runs on
//                       3 or more chains, else 1. A small, stated breadth bonus.
//
// The board covers the whole watchlist plus an early radar of rankable pre-token
// protocols outside it, chosen by implied value. Live-token protocols never enter
// the ranking; they calibrate the multiples and appear in a separate reference view.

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

export const MODEL_VERSION = 'radar-3';
export const GROWTH_WEIGHT = 0.5;
export const GROWTH_FLOOR = -60;
export const GROWTH_CAP = 120;
export const MATURITY_FLOOR = 0.6;
export const MATURITY_RANGE = 0.4;
export const MATURITY_DAYS = 1095;
export const UNKNOWN_AGE_DAYS = 365;
export const FALLBACK_MULTIPLE = 0.25;
export const MIN_CATEGORY_SAMPLE = 3;
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;

export type MultipleBasis = 'category' | 'market' | 'fallback';

export interface PeerRef {
  name: string;
  category: string;
  tvl_usd: number;
  ratio: number;
}

export interface CalibrationEntry {
  category: string;
  multiple: number;
  sample_size: number;
  basis: MultipleBasis;
  peers: PeerRef[];
}

export interface Calibration {
  byCategory: Map<string, { multiple: number; sample_size: number; peers: PeerRef[] }>;
  marketMultiple: number;
  marketSample: number;
  marketPeers: PeerRef[];
}

export interface Breakdown {
  implied: number;
  multiple: number;
  multipleSample: number;
  basis: MultipleBasis;
  growthPct: number;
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
    multiple_sample: number;
    multiple_basis: MultipleBasis;
    growth_pct: number;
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
  multiple_sample: number;
  multiple_basis: MultipleBasis;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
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

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  market_multiple: number;
  market_sample: number;
  live_ratio_min: number;
  live_ratio_max: number;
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

/** Category mcap/TVL medians from the snapshot's live-token protocols. A recorded
 *  mcap of 0 is treated as unreported: it carries no valuation signal. */
export function calibrate(snapshot: Snapshot): Calibration {
  const all: number[] = [];
  const grouped = new Map<string, number[]>();
  const peersByCategory = new Map<string, PeerRef[]>();
  const marketPeers: PeerRef[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    all.push(ratio);
    const key = categoryKey(p.category);
    const list = grouped.get(key) ?? [];
    list.push(ratio);
    grouped.set(key, list);
    const peer: PeerRef = { name: p.name, category: key, tvl_usd: p.tvl_usd, ratio: round4(ratio) };
    const peers = peersByCategory.get(key) ?? [];
    peers.push(peer);
    peersByCategory.set(key, peers);
    marketPeers.push(peer);
  }
  const byCategory = new Map<string, { multiple: number; sample_size: number; peers: PeerRef[] }>();
  for (const [key, list] of grouped) {
    const peers = (peersByCategory.get(key) ?? []).sort((a, b) => a.ratio - b.ratio || (a.name < b.name ? -1 : 1));
    byCategory.set(key, { multiple: round4(median(list)), sample_size: list.length, peers });
  }
  marketPeers.sort((a, b) => a.tvl_usd - b.tvl_usd || (a.name < b.name ? -1 : 1));
  return {
    byCategory,
    marketMultiple: all.length > 0 ? round4(median(all)) : FALLBACK_MULTIPLE,
    marketSample: all.length,
    marketPeers,
  };
}

export function multipleFor(p: SnapshotProtocol, cal: Calibration): { multiple: number; sample: number; basis: MultipleBasis } {
  const entry = cal.byCategory.get(categoryKey(p.category));
  if (entry !== undefined && entry.sample_size >= MIN_CATEGORY_SAMPLE) {
    return { multiple: entry.multiple, sample: entry.sample_size, basis: 'category' };
  }
  if (cal.marketSample > 0) {
    return { multiple: cal.marketMultiple, sample: entry?.sample_size ?? 0, basis: 'market' };
  }
  return { multiple: FALLBACK_MULTIPLE, sample: 0, basis: 'fallback' };
}

export function impliedValue(p: SnapshotProtocol, asOf: string, cal: Calibration): Breakdown {
  const age = ageDays(asOf, p.listed_at);
  const growthReported = p.change_7d !== null && Number.isFinite(p.change_7d);
  const growthPct = Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, growthReported ? p.change_7d! : 0));
  const growthMult = 1 + (growthPct / 100) * GROWTH_WEIGHT;
  const ageForModel = age ?? UNKNOWN_AGE_DAYS;
  const maturityMult = MATURITY_FLOOR + (Math.min(Math.max(ageForModel, 0), MATURITY_DAYS) / MATURITY_DAYS) * MATURITY_RANGE;
  const chainMult = p.chains.length >= 3 ? 1 + Math.min(0.02 * (p.chains.length - 2), 0.06) : 1;
  const { multiple, sample, basis } = multipleFor(p, cal);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult * chainMult));
  return {
    implied,
    multiple,
    multipleSample: sample,
    basis,
    growthPct,
    growthMult,
    maturityMult,
    chainMult,
    age,
    growthReported,
    ageReported: age !== null,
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
      multiple_sample: s.b.multipleSample,
      multiple_basis: s.b.basis,
      growth_pct: s.b.growthPct,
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

export function farmSteps(p: SnapshotProtocol, b: Breakdown): FarmStep[] {
  const chain = chainOf(p);
  const t = tier(p);
  const hold = holdDays(b.age);
  const weeks = Math.max(4, Math.round(hold / 7));
  const size = `${money(t.lo)}–${money(t.hi)}`;
  const capNote = 'keep any single protocol under 5% of your farm capital';
  const steps: FarmStep[] = [];

  if (p.change_7d !== null && p.change_7d < 0) {
    steps.push({
      text: `Watch first: ${p.name} TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in 7 days, so track TVL for 7–14 days and deposit only after two flat or rising weekly readings show it has steadied.`,
      cost: '$0 while watching; hold the funds in stablecoins meanwhile',
      time: '7–14 days',
    });
  }

  steps.push({
    text: chain === 'Bitcoin'
      ? `Set up a dedicated Bitcoin wallet for ${p.name}, verify channels and endpoints from the protocol's own site, and fund the wallet with the farm amount plus a fee buffer.`
      : `Set up a dedicated wallet for ${p.name}, verify the app and contract addresses from the protocol's own site, and bridge the farm funds to ${chain}.`,
    cost: gasText(chain, 2),
    time: '1 day (about 20 minutes of work)',
  });

  const group = groupFor(p);
  if (group === 'curator') {
    steps.push({
      text: `Deposit ${size} of USDC or ETH into a ${p.name} vault on ${chain} (${t.label}); before confirming, check the curator, underlying markets, fees and withdrawal queue, and ${capNote}.`,
      cost: `${size} of capital plus ${gasText(chain, 2)}`,
      time: '1–2 days',
    });
    steps.push({
      text: `Compound or top up the ${p.name} vault position once a week and record the share balance each time; if the vault runs a points programme, follow its snapshot rules exactly.`,
      cost: gasText(chain, weeks),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Hold the vault shares at least ${hold} days; each week check underlying market utilisation and curator updates, and pause new deposits if a market is paused or losses appear.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} only if you rebalance`,
      time: `${hold} days`,
    });
  } else if (group === 'rwa') {
    steps.push({
      text: `Confirm ${p.name} eligibility first (KYC, investor status, minimum subscription and redemption notice), then make a small test purchase of ${money(t.lo)}–${money(t.lo * 2)} on ${chain} and test a partial redemption before sizing up to ${size}.`,
      cost: `${money(t.lo)}–${money(t.lo * 2)} test purchase plus ${gasText(chain, 2)}`,
      time: '3–7 days (KYC, subscription and settlement)',
    });
    steps.push({
      text: `Hold the ${p.name} position and reinvest any distributions monthly; keep subscription, NAV and redemption confirmations so the holding history is provable later.`,
      cost: gasText(chain, 2),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Stay invested at least ${hold} days and through one full redemption cycle; check NAV or yield reports weekly and note the redemption notice period before adding more.`,
      cost: `$0 to monitor; redemption may cost ${gasText(chain, 1)}`,
      time: `${hold} days plus the redemption notice period`,
    });
  } else if (group === 'cdp') {
    steps.push({
      text: `Deposit ETH or USDC collateral into ${p.name} on ${chain} and mint or borrow ${size} at a conservative ratio: keep debt under 50% of collateral value, well above the liquidation line, and ${capNote}.`,
      cost: `${size} of collateral plus ${gasText(chain, 3)}; borrow interest roughly 2–8% a year while debt is open`,
      time: '1–2 days',
    });
    steps.push({
      text: `Check the health factor weekly; top up collateral or repay a little whenever the buffer narrows, and run at most one small repay-and-remint cycle if rates stay favourable.`,
      cost: gasText(chain, weeks),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Keep the position ${hold} days with a buffer that survives a 30% collateral price drop; set a price alert and be ready to repay within a day if the buffer thins.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} per top-up`,
      time: `${hold} days`,
    });
  } else if (group === 'dex') {
    steps.push({
      text: `Add ${size} of balanced liquidity to ${p.name}'s deepest ${chain} pool (${t.label}) after checking pool TVL, daily volume and fee tier; use the test end of the range if the pool is thin.`,
      cost: `${size} of capital plus ${gasText(chain, 3)}`,
      time: '1–2 days',
    });
    steps.push({
      text: `Make one small swap through the pool each week and claim fees weekly; log fees earned against impermanent loss so the position has to justify itself.`,
      cost: gasText(chain, weeks * 2),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Keep the LP position ${hold} days; exit early only if fees trail impermanent loss two weeks running or pool TVL halves, and keep leverage at or below 2x if you use it.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} to withdraw`,
      time: `${hold} days`,
    });
  } else if (group === 'lending') {
    steps.push({
      text: `Supply ${size} of USDC to ${p.name} on ${chain} (${t.label}), then borrow a small amount under 40% of supply for a few days and repay it, recording both sides of the market; ${capNote}.`,
      cost: `${size} of capital plus ${gasText(chain, 3)} and a few dollars of borrow interest`,
      time: '2–4 days',
    });
    steps.push({
      text: `Each week claim incentives, check supply and borrow rates, and repeat one small borrow-repay cycle; avoid illiquid collateral markets and markets near full utilisation.`,
      cost: gasText(chain, weeks * 2),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Keep the supply in place ${hold} days; monitor utilisation and liquidation parameters weekly and withdraw if a market is paused or rates spike abnormally.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} to withdraw`,
      time: `${hold} days`,
    });
  } else if (group === 'yield') {
    steps.push({
      text: `Deposit ${size} into ${p.name}'s main ${chain} vault (${t.label}); confirm where the yield comes from, the withdrawal delay and any lock-up before confirming, and ${capNote}.`,
      cost: `${size} of capital plus ${gasText(chain, 2)}`,
      time: '1–2 days',
    });
    steps.push({
      text: `Compound weekly or verify auto-compounding is working, top up once mid-period, and record the vault share price each week so returns are auditable.`,
      cost: gasText(chain, weeks),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Hold at least ${hold} days; check the strategy and APY source weekly, and exit if the yield source becomes unclear or withdrawals are delayed beyond the stated window.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} to exit`,
      time: `${hold} days`,
    });
  } else if (group === 'restaking') {
    steps.push({
      text: `Stake ${size} worth of the staking asset through ${p.name} on ${chain} and keep the receipt token in the same wallet; read the unbonding or withdrawal period before staking.`,
      cost: `${size} of capital plus ${gasText(chain, 2)}`,
      time: '1–2 days',
    });
    steps.push({
      text: `Each week check operator or validator rewards and restake what you claim; never move the receipt token to a different wallet mid-campaign.`,
      cost: gasText(chain, weeks),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Stay staked at least ${hold} days and past one full unbonding window; watch for slashing or operator changes and start unstaking early if risk rises.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} to unstake`,
      time: `${hold} days plus the unbonding period`,
    });
  } else if (group === 'basis') {
    steps.push({
      text: `Deposit ${size} of margin on ${p.name} (${chain}) and open a small delta-neutral basis position (spot long, perp short) sized so funding, not price direction, drives the result; ${capNote}.`,
      cost: `${size} of margin plus ${gasText(chain, 3)} and funding paid or received daily`,
      time: '1–3 days',
    });
    steps.push({
      text: `Check funding every 2–3 days and rebalance the hedge weekly so the two legs stay matched; log funding received against trading fees.`,
      cost: gasText(chain, weeks),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Run the basis trade ${hold} days with a liquidation buffer on the short leg; close both legs if funding stays negative for a full week.`,
      cost: `$0 to monitor; ${gasText(chain, 2)} to close both legs`,
      time: `${hold} days`,
    });
  } else if (group === 'derivatives') {
    steps.push({
      text: `Deposit ${size} of USDC margin on ${p.name} (${chain}) and trade small size for real volume at low leverage with a stop-loss set; ${capNote}.`,
      cost: `${size} of margin plus ${gasText(chain, 3)} and trading fees of roughly 0.02–0.10% per trade`,
      time: '1–3 days',
    });
    steps.push({
      text: `Trade a few small positions each week across different days, keeping a log of volume, fees and profit or loss; volume from wash trades does not count and risks exclusion.`,
      cost: gasText(chain, weeks * 2),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Keep the account active ${hold} days, withdraw profits weekly, and stop if losses reach a preset limit (for example 10% of margin) rather than chasing volume.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} per withdrawal`,
      time: `${hold} days`,
    });
  } else {
    const cat = categoryKey(p.category);
    let action: string;
    if (cat === 'Payments') {
      action = `Use ${p.name} for real payments on ${chain}: route ${size} in several small payments across the first week instead of one lump transfer.`;
    } else if (cat === 'Chain') {
      action = `Use ${p.name} natively on ${chain}: bridge in ${size}, swap once, and try its main applications so the wallet shows broad, genuine activity.`;
    } else if (cat === 'Insurance') {
      action = `Buy ${size} of cover from ${p.name} on ${chain} for a position you actually hold, and keep the policy active for its full term.`;
    } else if (cat === 'Governance Incentives') {
      action = `Deposit ${size} into ${p.name} on ${chain} and vote in every governance round with the position in place; record each vote.`;
    } else if (cat === 'Cross Chain Bridge') {
      action = `Bridge ${size} through ${p.name} to ${chain} in two or three transfers on different days, then use the bridged funds in an application rather than bridging straight back.`;
    } else {
      action = `Use ${p.name}'s core product on ${chain} with ${size} (${t.label}): make the main deposit or transaction the product is built for, not a wash trade, and ${capNote}.`;
    }
    steps.push({ text: action, cost: `${size} of capital plus ${gasText(chain, 3)}`, time: '1–3 days' });
    steps.push({
      text: `Repeat genuine usage two or three times a week (transactions on different days, varied amounts) and keep a dated log of each action.`,
      cost: gasText(chain, weeks * 2),
      time: `${weeks} weeks (${hold} days)`,
    });
    steps.push({
      text: `Keep the activity span at least ${hold} days so the wallet appears in more than one snapshot window; check the protocol's announcements weekly for campaign changes.`,
      cost: `$0 to monitor; ${gasText(chain, 1)} per extra transaction`,
      time: `${hold} days`,
    });
  }

  const g = gasRange(chain);
  const oneTime = `${money(g.lo * 5)}–${money(g.hi * 5)}`;
  const weekly = `${money(g.lo * 2)}–${money(g.hi * 2)}`;
  const totalGas = `${money(g.lo * (5 + 2 * weeks))}–${money(g.hi * (5 + 2 * weeks))}`;
  steps.push({
    text: `Plan totals for ${p.name}: ${size} of capital held at least ${hold} days; one-time setup and entry gas about ${oneTime}, weekly upkeep about ${weekly} and ~20 minutes. Entry screen: snapshot TVL ${tvlShort(p.tvl_usd)}; pause new deposits if the 7-day TVL change drops below -25%, exit if TVL halves, and keep this protocol under 5% of farm capital.`,
    cost: `total gas over ${weeks} weeks about ${totalGas}, plus the ${size} position itself`,
    time: `${hold} days minimum hold; ~20 minutes a week`,
  });

  steps.push({
    text: `Check ${p.name}'s own points or rewards page and claim only through links it publishes, then withdraw or roll the position deliberately; log wallet, dates, amounts and transaction hashes.`,
    cost: `${gasText(chain, 1)} to claim; never pay a third party to claim`,
    time: '1–3 days',
  });
  return steps;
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
  const boardCategories = [...new Set(board.map((r) => categoryKey(r.category)))].sort();
  const calibration: CalibrationEntry[] = boardCategories.map((category) => {
    const entry = cal.byCategory.get(category);
    const peers = entry?.peers ?? [];
    if (entry !== undefined && entry.sample_size >= MIN_CATEGORY_SAMPLE) {
      return { category, multiple: entry.multiple, sample_size: entry.sample_size, basis: 'category' as const, peers };
    }
    if (cal.marketSample > 0) {
      return { category, multiple: cal.marketMultiple, sample_size: entry?.sample_size ?? 0, basis: 'market' as const, peers };
    }
    return { category, multiple: FALLBACK_MULTIPLE, sample_size: 0, basis: 'fallback' as const, peers };
  });
  const liveRatios = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    market_multiple: cal.marketMultiple,
    market_sample: cal.marketSample,
    live_ratio_min: liveRatios.length > 0 ? round4(Math.min(...liveRatios)) : 0,
    live_ratio_max: liveRatios.length > 0 ? round4(Math.max(...liveRatios)) : 0,
    calibration,
    market_peers: cal.marketPeers,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    rows: board.map((r) => ({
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
      multiple_sample: r.model.multiple_sample,
      multiple_basis: r.model.multiple_basis,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      chain_multiplier: r.model.chain_multiplier,
      farm_steps: r.farm_steps,
    })),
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
