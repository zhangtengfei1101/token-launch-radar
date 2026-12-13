// Token Launch Radar — the value model.
//
// Question: if a pre-token protocol issued a token today and its record stayed
// as the sealed DefiLlama snapshot shows it, what would that token plausibly
// be worth, and what should a reader do to farm it beforehand?
//
// Universe: every protocol that records no token (gecko_id and symbol both
// null) and is not a wrapped / staked / bridged product of a token that
// already trades — the house watchlist rule with the $50M floor removed, so
// the radar also finds the early ones below the floor. Protocols whose token
// already trades are set aside as the comparable set, never ranked.
//
// Implied value = TVL x category multiple x momentum x maturity x breadth
//   category multiple: median market-cap/TVL of live-token protocols in the
//     same DefiLlama category (TVL >= $20M, multiples winsorised to
//     [0.02, 3]), shrunk toward the global median by sample size, so a
//     category with two comps cannot shout louder than one with twenty.
//   momentum: 1 + clamp(change_7d, -30, +30)/100 * 0.5  (0.85 .. 1.15)
//   maturity: 0.92 + 0.28 * (1 - exp(-age_years/2.5)) — a protocol that has
//     run for years with no token is both proven and overdue; a brand-new
//     one is discounted, never zeroed.
//   breadth: 1 + 0.015 * min(chains - 1, 10) — distribution is worth a
//     little, capped so it can never dominate TVL.
// Every factor is printed on the dashboard and in board.json, and the page
// recomputes each row from these inputs, so screenshots and code agree.

export interface Protocol {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: Protocol[]; watchlist: string[];
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = [
  'binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex',
  'gemini',
];
const VERSION_SUFFIX = /\s(v\d+(\.\d+)?|\d+\.\d+)$/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols/watchlist missing');
  }
  return raw;
}

/** Records no token and is not a wrapped/staked/bridged product. */
export function isPreToken(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  const name = p.name.toLowerCase();
  if (VERSION_SUFFIX.test(name) || WRAPPED_WORD.test(name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => name.startsWith(x))) return false;
  return true;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const round4 = (x: number) => Math.round(x * 10_000) / 10_000;

/** Median mcap/TVL per category from live-token comps, shrunk to global. */
export function categoryMultiples(protocols: Protocol[]) {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd < 20_000_000) continue;
    const mult = clamp(p.mcap_usd / p.tvl_usd, 0.02, 3);
    all.push(mult);
    const key = p.category ?? 'Uncategorised';
    byCat.set(key, [...(byCat.get(key) ?? []), mult]);
  }
  const global = all.length ? median(all) : 0.15;
  const table = new Map<string, { multiple: number; comps: number; raw_median: number }>();
  for (const [cat, xs] of byCat) {
    const raw = median(xs);
    // Shrinkage: 4 pseudo-observations at the global median.
    const shrunk = (xs.length * raw + 4 * global) / (xs.length + 4);
    table.set(cat, { multiple: round4(clamp(shrunk, 0.03, 1.5)), comps: xs.length, raw_median: round4(raw) });
  }
  return { table, global: round4(clamp(global, 0.03, 1.5)), comp_count: all.length };
}

export interface Row {
  slug: string; name: string; rank: number; implied_value_usd: number;
  farm_steps: string[];
  category: string; chains: string[]; tvl_usd: number;
  change_7d: number | null; listed_at: string | null; age_days: number | null;
  watchlist: boolean; tier: string; confidence: number;
  factors: { multiple: number; comps: number; momentum: number; maturity: number; breadth: number };
  value_band_usd: [number, number];
}

function ageDays(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf) - Date.parse(p.listed_at);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
}

/** Suggested working capital band, scaled to protocol size. */
function capitalBand(tvl: number): string {
  if (tvl >= 500_000_000) return '$2,000-$10,000';
  if (tvl >= 100_000_000) return '$1,000-$5,000';
  if (tvl >= 25_000_000) return '$500-$2,500';
  return '$200-$1,000';
}

/** Category-specific farm playbooks: concrete action, cost and time. */
const PLAYBOOKS: Record<string, string[]> = {
  'Risk Curators': [
    'Deposit {cap} into the curator vault with the longest track record; keep it there at least 90 days, points programmes reward duration over size spikes.',
    'Split the deposit across two vaults and two chains ({chains}) so one vault wind-down does not erase your history; budget about $5-$20 in gas total.',
    'Rebalance once a month, not daily: curators snapshot average balances, and churn reads as mercenary capital.',
    'Follow the curator governance forum and vote or comment once a month; curator tokens usually reward visible governance users.',
    'Track your vault share price weekly in a spreadsheet; if TVL falls 30% from the snapshot level, halve the position and reassess.',
  ],
  'Onchain Capital Allocator': [
    'Allocate {cap} to the flagship strategy vault and leave it for a full quarter; allocator points are normally time-weighted.',
    'Use the native stablecoin or ETH vault rather than an exotic pair, so a depeg does not force an early exit.',
    'Bridge a small amount ($50-$100) in from a second chain among {chains} to register as a multi-chain user; gas should stay under $10.',
    'Check the strategy page monthly for new vaults and move 20% into the newest one early, when points per dollar are highest.',
    'Keep screenshots or export your deposit history; if a points dashboard appears, verify your balance is counted within the first week.',
  ],
  RWA: [
    'Complete KYC early if the product requires it; RWA launches often gate the airdrop on verified accounts and KYC queues spike at announcement.',
    'Buy or mint {cap} of the tokenised asset and hold it in your own wallet, not on an exchange, for at least 60-90 days.',
    'Use the yield: claim and restake rewards monthly instead of letting them sit, activity counts usually include claim transactions.',
    'Stay on the primary chain ({chains}) where the issuer tracks holders; bridged copies may not be counted.',
    'Read the issuer terms for geographic restrictions before sizing up; a restricted-region wallet can be excluded from any distribution.',
  ],
  Lending: [
    'Supply {cap} of a major asset (ETH, USDC or wstETH) and borrow a small amount against it, keeping health factor above 1.8.',
    'Maintain the position for 90+ days and top up collateral after any 15% market drop rather than closing and reopening.',
    'Use two markets or two chains ({chains}) with smaller amounts instead of one large position; breadth usually beats size in points formulas.',
    'Repay and re-borrow once a month to log activity, keeping total gas under $15 on L2 chains.',
    'Watch the protocol forum for a points or token proposal; lending markets typically announce 4-8 weeks before a snapshot.',
  ],
  Dexs: [
    'Provide {cap} of liquidity in a major pair (ETH/USDC or the chain native pair) inside a sensible range, and leave it for 60+ days.',
    'Trade small amounts weekly ($50-$200 per swap) to build volume history; budget roughly $1-$5 per swap in fees and gas on L2.',
    'Use limit orders or the aggregator route if offered; feature usage is a common airdrop filter beyond raw volume.',
    'Spread activity across the chains listed ({chains}) rather than one deployment, in case snapshots are taken per chain.',
    'Withdraw and re-add liquidity once after 30 days to register as a returning LP, then leave the position untouched.',
  ],
  Yield: [
    'Deposit {cap} into the highest-TVL vault and auto-compound for at least one quarter; short farming bursts rarely qualify.',
    'Prefer vaults on {chains} with audited strategies; check the strategy contract age before depositing.',
    'Claim rewards monthly and redeposit them, logging 3-4 claim transactions over the holding period.',
    'Keep a second small position ($100-$300) in a newer vault to catch early-depositor multipliers.',
    'Monitor TVL weekly; if it drops below half the snapshot figure, exit to a stablecoin and wait for clarity.',
  ],
  CDP: [
    'Mint the protocol stablecoin against {cap} of collateral at a conservative ratio (above 200%) and hold the debt for 90+ days.',
    'Put the minted stablecoin to work in the protocol own savings module or a partner pool instead of selling it.',
    'Keep liquidation buffer healthy: add collateral on any 20% drawdown, a liquidation usually zeroes points history.',
    'Use the position on the main chain ({chains}) and keep the same wallet throughout; do not rotate addresses.',
    'Follow stability-fee governance votes monthly; CDP protocols tend to reward long-lived vault owners at launch.',
  ],
  Derivatives: [
    'Trade {cap} of notional volume over 4-8 weeks in small clips, never one leveraged bet; volume tiers are usually cumulative.',
    'Keep margin in the protocol and leave a resting limit order open; idle margin often counts toward points.',
    'Use both perpetuals and any spot or options product offered, feature breadth is a frequent eligibility filter.',
    'Budget fees honestly: at 0.05% taker fees, $50k of volume costs about $25 plus funding; stop if costs exceed 2% of capital.',
    'Export your trade history monthly so a snapshot dispute can be evidenced with timestamps.',
  ],
  Restaking: [
    'Restake {cap} of ETH or LST and delegate to an operator with a long uptime record; keep it delegated for a full quarter.',
    'Avoid stacking three layers of points leverage; one clean restake position survives slashing scares better.',
    'Claim and restake rewards monthly, and keep the same operator unless performance degrades.',
    'Register for any testnet or AVS beta the protocol runs; early AVS users are a natural airdrop cohort.',
    'Track withdrawal queue times before sizing up; restaking exits can take 7-14 days when you least want them to.',
  ],
  default: [
    'Deposit or stake {cap} in the core product and keep it there at least 90 days; duration is the most common points multiplier.',
    'Use the product on its main chains ({chains}) with one consistent wallet; do not rotate addresses between snapshots.',
    'Log one genuine interaction a week (deposit, claim, vote or trade) and keep total gas spend under $20 for the quarter.',
    'Join the protocol Discord or forum and complete any official quests or testnet tasks, which often gate eligibility.',
    'Review monthly: if TVL halves from the snapshot level or the team goes quiet for 60 days, cut the position and move on.',
  ],
};

function farmSteps(p: Protocol): string[] {
  const book = PLAYBOOKS[p.category ?? ''] ?? PLAYBOOKS['default']!;
  const chains = p.chains.slice(0, 3).join(', ') || 'its home chain';
  return book.map((s) => s.replace('{cap}', capitalBand(p.tvl_usd)).replace('{chains}', chains));
}

export function buildRadar(snapshot: Snapshot) {
  const { table, global, comp_count } = categoryMultiples(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const preToken = snapshot.protocols.filter(isPreToken);
  const live = snapshot.protocols.filter((p) => p.gecko_id !== null || p.symbol !== null);

  const scored = preToken.map((p) => {
    const cat = p.category ?? 'Uncategorised';
    const entry = table.get(cat);
    const multiple = entry?.multiple ?? global;
    const momentum = round4(1 + (clamp(p.change_7d ?? 0, -30, 30) / 100) * 0.5);
    const age = ageDays(p, snapshot.as_of);
    const years = (age ?? 365) / 365;
    const maturity = round4(0.92 + 0.28 * (1 - Math.exp(-years / 2.5)));
    const breadth = round4(1 + 0.015 * Math.min(Math.max(p.chains.length - 1, 0), 10));
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * maturity * breadth));
    // Confidence: comp depth + age known + size, 0..100, display only.
    const confidence = Math.round(clamp(
      35 + Math.min(entry?.comps ?? 0, 10) * 3 + (age !== null ? 15 : 0)
      + Math.min(Math.log10(Math.max(p.tvl_usd, 1)) - 6, 3) * 7, 5, 97));
    return { p, cat, multiple, comps: entry?.comps ?? 0, momentum, maturity, breadth, implied, age, confidence };
  }).sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd);

  const rows: Row[] = scored.map((s, i) => ({
    slug: s.p.slug, name: s.p.name, rank: i + 1,
    implied_value_usd: s.implied, farm_steps: farmSteps(s.p),
    category: s.cat, chains: s.p.chains, tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d, listed_at: s.p.listed_at, age_days: s.age,
    watchlist: watch.has(s.p.slug),
    tier: i < 10 ? 'S' : i < 30 ? 'A' : i < 75 ? 'B' : 'C',
    confidence: s.confidence,
    factors: { multiple: s.multiple, comps: s.comps, momentum: s.momentum, maturity: s.maturity, breadth: s.breadth },
    value_band_usd: [Math.round(s.implied * 0.55), Math.round(s.implied * 1.8)],
  }));

  const catStats = [...table.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.comps - a.comps);

  return {
    rows,
    radar: {
      as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
      universe: snapshot.protocols.length, watchlist_size: snapshot.watchlist.length,
      pre_token_size: preToken.length, live_size: live.length,
      comp_count, global_multiple: global, category_multiples: catStats,
      total_implied_usd: rows.reduce((a, r) => a + r.implied_value_usd, 0),
      total_tvl_usd: rows.reduce((a, r) => a + r.tvl_usd, 0),
      rows,
    },
  };
}

/** Gate-shaped self-check, run before writing anything. */
export function boardIssue(rows: Row[], snapshot: Snapshot): string | null {
  if (rows.length < 100) return `only ${rows.length} rows`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Infinity;
  for (const [i, r] of rows.entries()) {
    if (r.rank !== i + 1) return `rank gap at ${r.slug}`;
    if (!slugs.has(r.slug) || seen.has(r.slug)) return `bad slug ${r.slug}`;
    seen.add(r.slug);
    if (r.implied_value_usd > prev) return `value rises at rank ${r.rank}`;
    prev = r.implied_value_usd;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `farm steps ${r.slug}`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `farm step length ${r.slug}`;
  }
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `watchlist missing ${w}`;
  return null;
}

export function dataScript(radar: unknown): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
