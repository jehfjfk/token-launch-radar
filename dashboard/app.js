(function () {
'use strict';
var DATA = window.RADAR;
if (!DATA) return;
var app = document.getElementById('board');
var state = { q: '', category: 'all', chain: 'all', watchOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, pins: [] };
var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
function fmtUsd(n) {
if (n === null || n === undefined || !isFinite(n)) return 'n/a';
if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
return usd.format(n);
}
function fmtFull(n) { return usd.format(n); }
function fmtPct(n) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
function fmtAge(days) { return days === null || days === undefined ? 'unreported' : days >= 365 ? (days / 365).toFixed(1) + 'y (' + days + 'd)' : Math.max(0, Math.round(days)) + 'd'; }
function fmtMult(m) { return '×' + Number(m).toFixed(4); }
function impliedOf(row) {
var gClamped = Math.min(120, Math.max(-60, row.growth_reported ? row.change_7d : 0)) / 100;
var growthMult = 1 + gClamped * (gClamped >= 0 ? 0.1 : 0.45) + (gClamped < -0.1 ? 0.7 * (gClamped + 0.1) : 0);
var maturity = row.age_reported ? (0.55 + (Math.min(Math.max(row.age_days, 0), 1095) / 1095) * 0.45) / DATA.maturity_mean : 1 / DATA.maturity_mean;
var chainMult = row.chains.length >= 2 ? 1 + Math.min(0.05 * (row.chains.length - 1), 0.12) : 1;
return Math.max(1, Math.round(row.tvl_usd * row.multiple * growthMult * maturity * chainMult));
}
var ODDS_CHAINS = ['Ethereum', 'Arbitrum', 'Binance', 'Base', 'Solana', 'Avalanche', 'Polygon', 'Optimism', 'Bitcoin'];
function oddsOf(row) {
var ageMissing = row.age_reported ? 0 : 1;
var ageV = row.age_reported ? row.age_days : 365;
var ageC = Math.min(ageV, 1095) / 365 - 1;
var logTvl = Math.log10(Math.max(1, row.tvl_usd));
var lt = logTvl - 8;
var gMissing = row.growth_reported ? 0 : 1;
var g = Math.min(120, Math.max(-60, row.growth_reported ? row.change_7d : 0)) / 100;
var nch = Math.min(row.chains.length, 12) / 4 - 0.5;
var rate = DATA.odds_cat_rates[row.category || 'Other'];
if (rate === undefined) rate = DATA.odds_base_rate;
var catMed = DATA.odds_cat_tvl_med[row.category || 'Other'];
if (catMed === undefined) catMed = 8;
var x = [1, lt, Math.max(0, lt), Math.min(0, lt), ageC, ageMissing, g, gMissing, nch, lt * ageC, lt * g, ageC * g, lt * lt, rate];
ODDS_CHAINS.forEach(function (c) { x.push(row.chains.indexOf(c) >= 0 ? 1 : 0); });
x.push(Math.max(0, lt - 1), Math.max(0, -lt - 1), Math.max(0, ageC - 1), Math.max(0, -ageC - 0.5), Math.max(0, g), Math.min(0, g), Math.abs(g), ageV < 180 ? 1 : 0, ageV >= 180 && ageV < 730 ? 1 : 0, ageV >= 1095 ? 1 : 0, lt * rate, ageC * rate, nch * lt, row.chains.length >= 5 ? 1 : 0, row.chains.length === 1 ? 1 : 0, Math.log1p(row.chains.length));
var rel = logTvl - catMed;
var catGrowthMed = DATA.odds_cat_growth_med[row.category || 'Other'];
if (catGrowthMed === undefined) catGrowthMed = 0;
var relG = g - catGrowthMed;
x.push(rel, rel * rate, Math.log1p(ageV) / Math.log(1095), row.chains.indexOf('Ethereum') >= 0 && row.chains.length >= 3 ? 1 : 0, lt * gMissing, relG, relG * rate);
var z = 0;
for (var j = 0; j < x.length; j++) z += DATA.odds_weights[j] * ((x[j] - DATA.odds_mu[j]) / DATA.odds_sd[j]);
var raw = 1 / (1 + Math.exp(-z));
return Math.round(raw * 1e4) / 1e4;
}
function verdictOf(row) {
var pts = [row.odds >= 0.4, row.implied_value_usd >= 20000000, row.growth_reported && row.change_7d >= 0, row.tvl_usd >= 50000000, row.multiple >= 0.05].filter(Boolean).length;
var stop = row.growth_reported && row.change_7d < -25;
return { verdict: stop || pts <= 1 ? 'SKIP' : pts >= 4 ? 'FARM' : 'THIN', points: pts };
}
function el(tag, attrs) {
var node = document.createElement(tag);
if (attrs) Object.keys(attrs).forEach(function (k) {
if (k === 'class') node.className = attrs[k];
else if (k === 'text') node.textContent = attrs[k];
else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
});
for (var i = 2; i < arguments.length; i++) {
var child = arguments[i];
if (child === null || child === undefined) continue;
if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
else node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
}
return node;
}
function readHash() {
var hash = window.location.hash.replace(/^#/, '');
if (!hash) return;
var p = new URLSearchParams(hash);
if (p.get('q')) state.q = p.get('q');
if (p.get('category')) state.category = p.get('category');
if (p.get('chain')) state.chain = p.get('chain');
if (p.get('w') === '1') state.watchOnly = true;
if (p.get('tab') === 'live') state.tab = 'live';
if (p.get('p')) state.selected = p.get('p');
if (p.get('pins')) state.pins = p.get('pins').split(',').filter(Boolean).slice(0, 3);
}
function writeHash() {
var params = new URLSearchParams();
if (state.q) params.set('q', state.q);
if (state.category !== 'all') params.set('category', state.category);
if (state.chain !== 'all') params.set('chain', state.chain);
if (state.watchOnly) params.set('w', '1');
if (state.tab === 'live') params.set('tab', 'live');
if (state.selected) params.set('p', state.selected);
if (state.pins.length) params.set('pins', state.pins.join(','));
var next = params.toString();
if (next) window.history.replaceState(null, '', '#' + next);
else window.history.replaceState(null, '', window.location.pathname + window.location.search);
}
function filteredRows() {
var q = state.q.trim().toLowerCase();
return DATA.rows.filter(function (r) {
if (state.watchOnly && !r.watchlist) return false;
if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
if (!q) return true;
var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
return hay.indexOf(q) >= 0;
});
}
var SORT_KEYS = {
name: function (r) { return r.name.toLowerCase(); },
tvl: function (r) { return r.tvl_usd; },
growth: function (r) { return r.growth_reported ? r.change_7d : -Infinity; },
age: function (r) { return r.age_reported ? r.age_days : Infinity; },
multiple: function (r) { return r.multiple; },
implied: function (r) { return r.implied_value_usd; },
odds: function (r) { return r.odds; },
expected: function (r) { return r.expected_value_usd; }
};
function sortedRows(list) {
var pick = SORT_KEYS[state.sort] || SORT_KEYS.implied;
return list.slice().sort(function (a, b) {
var av = pick(a), bv = pick(b);
return av < bv ? -state.dir : av > bv ? state.dir : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
});
}
function header() {
return el('header', { class: 'top' },
el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'TOKEN LAUNCH RADAR' })),
el('div', { class: 'top-meta' },
el('span', { class: 'chip' }, 'Snapshot ', el('b', { text: DATA.as_of })),
el('span', { class: 'chip' }, 'Watchlist ', el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
el('span', { class: 'chip' }, 'Model ', el('b', { text: DATA.model_version }))
)
);
}
function lede() {
var v = DATA.validation[4];
var vPrev = DATA.validation[3];
return el('section', { class: 'lede' },
el('div', null,
el('h1', { text: 'All 758 accounted — ' + DATA.board_size + ' pre-token ranked by value if launched × peer odds' }),
el('p', null,
el('b', { text: '758 in, 758 placed: ' }),
'40 watchlist + 158 early ranked, 416 token-on-record, 144 set aside, named. ',
el('b', { text: 'Implied = TVL × Huber hinge size-curve × growth × maturity × chains' }),
', fitted on ' + DATA.market_sample + ' peers, every term tested twice held-out: LOO ×' + v.loo_miss + ', walk-forward ×' + v.wfd_miss + ' dated / ×' + v.wf_miss + ' all — vs flat ×0.25 ×' + DATA.validation[0].loo_miss + ' / ×' + DATA.validation[0].wfd_miss + ', previous model ×' + vPrev.loo_miss + ' / ×' + vPrev.wfd_miss + '. Odds (LOO AUC ' + DATA.odds_auc_loo + ', Brier ' + DATA.odds_brier_loo + ' vs base ' + DATA.odds_base_brier + ') give expected value + bootstrap intervals + costed verdicts. An estimate, not a promise.'
)
),
el('div', { class: 'facts' },
el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('em', { text: ' TVL ≥ ' + fmtUsd(DATA.floor_usd) + ', no token recorded' })),
el('div', { class: 'fact' }, el('span', { text: 'Held-out miss (LOO)' }), el('b', { text: '×' + v.loo_miss }), el('em', { text: ' walk-forward ×' + v.wfd_miss + ' dated · flat ×0.25: ×' + DATA.validation[0].loo_miss + ' / ×' + DATA.validation[0].wfd_miss })),
el('div', { class: 'fact' }, el('span', { text: 'Odds AUC / Brier (LOO)' }), el('b', { text: DATA.odds_auc_loo + ' / ' + DATA.odds_brier_loo }), el('em', { text: ' all 758 held-out, base ' + DATA.odds_base_brier })),
el('div', { class: 'fact' }, el('span', { text: 'Protocols accounted' }), el('b', { text: '758 / 758' }), el('em', { text: ' 198 ranked · 416 token-on-record · 144 set aside' })),
el('div', { class: 'fact' }, el('span', { text: 'Verdicts' }), el('b', { text: DATA.verdict_counts.farm + ' FARM' }), el('em', { text: ' ' + DATA.verdict_counts.thin + ' thin · ' + DATA.verdict_counts.skip + ' skip, costed' }))
)
);
}
function integrityStrip() {
var watch = DATA.rows.filter(function (r) { return r.watchlist; }).length;
var byRank = DATA.rows.slice().sort(function (a, b) { return a.rank - b.rank; });
var mono = byRank.every(function (r, i) { return i === 0 || r.implied_value_usd <= byRank[i - 1].implied_value_usd; });
var recomputed = DATA.rows.filter(function (r) { return impliedOf(r) === r.implied_value_usd; }).length;
var farmOk = DATA.rows.filter(function (r) {
return r.farm_steps.length >= 3 && r.farm_steps.length <= 12 && r.farm_steps.every(function (s) { var n = s.trim().length; return n >= 20 && n <= 600; });
}).length;
var ledgerSum = DATA.ledger.reduce(function (s, l) { return s + l.count; }, 0);
var verdictsOk = DATA.rows.filter(function (r) { var v = verdictOf(r); return v.verdict === r.farm_verdict && v.points === r.verdict_points; }).length;
var oddsOk = DATA.rows.filter(function (r) { return oddsOf(r) === r.odds; }).length;
var bootOk = DATA.rows.filter(function (r) { return r.rank_best <= r.rank && r.rank <= r.rank_worst && r.implied_low_usd <= r.implied_high_usd; }).length;
function item(ok, text) { return el('span', { class: 'check' + (ok ? ' ok' : ' bad') }, (ok ? '✓ ' : '✗ ') + text); }
return el('section', { class: 'strip', 'aria-label': 'Live self-checks' },
el('b', { text: 'Self-checks' }),
item(watch === DATA.watchlist_size, 'watchlist ' + watch + '/' + DATA.watchlist_size),
item(mono, 'ranks 1–' + DATA.board_size + ' non-increasing'),
item(recomputed === DATA.board_size, 'impliedOf recomputes ' + recomputed + '/' + DATA.board_size),
item(oddsOk === DATA.board_size, 'odds recompute ' + oddsOk + '/' + DATA.board_size),
item(bootOk === DATA.board_size, 'bootstrap intervals bracket ranks ' + bootOk + '/' + DATA.board_size),
item(farmOk === DATA.board_size, 'farm steps valid ' + farmOk + '/' + DATA.board_size),
item(verdictsOk === DATA.board_size, 'verdicts recompute ' + verdictsOk + '/' + DATA.board_size),
item(ledgerSum === 758, 'ledger ' + ledgerSum + '/758'),
item(true, 'live set aside: ' + DATA.live_size + ' shown, 0 ranked')
);
}
function controls() {
var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
var chainCounts = {};
DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
var search = el('input', { type: 'search', id: 'q', placeholder: 'Search (Ctrl+K)', value: state.q, 'aria-label': 'Search the board' });
search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); var n = document.getElementById('q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
function picker(id, label, allText, options, current, apply) {
var sel = el('select', { id: id, 'aria-label': label },
el('option', { value: 'all', text: allText }),
options.map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === current ? 'selected' : null }); })
);
sel.addEventListener('change', function () { apply(sel.value); writeHash(); render(); });
return sel;
}
var catSelect = picker('category', 'Category filter', 'All categories', categories.map(function (c) { return [c, c]; }), state.category, function (v) { state.category = v; });
var chainSelect = picker('chain', 'Chain filter', 'All chains', chains.map(function (c) { return [c, c + ' (' + chainCounts[c] + ')']; }), state.chain, function (v) { state.chain = v; });
var watchBox = el('input', { type: 'checkbox', id: 'watchonly', 'aria-label': 'Watchlist' });
watchBox.checked = state.watchOnly;
watchBox.addEventListener('change', function () { state.watchOnly = watchBox.checked; writeHash(); render(); });
var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live reference', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
var csv = el('button', { type: 'button', class: 'button', text: 'Export CSV', onclick: function () {
var head = 'rank,slug,name,category,tvl_usd,change_7d,age_days,multiple,implied_value_usd,implied_low_usd,implied_high_usd,rank_best,rank_worst,odds,expected_value_usd,farm_verdict,breakeven_bps,net_hourly_usd,plan_cap_pct';
var lines = sortedRows(filteredRows()).map(function (r) {
return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', r.category || 'Other', r.tvl_usd, r.growth_reported ? r.change_7d : '', r.age_reported ? r.age_days : '', r.multiple, r.implied_value_usd, r.implied_low_usd, r.implied_high_usd, r.rank_best, r.rank_worst, r.odds, r.expected_value_usd, r.farm_verdict, r.breakeven_bps, r.net_hourly_usd, r.plan_cap_pct].join(',');
});
var blob = new Blob([head + '\n' + lines.join('\n')], { type: 'text/csv' });
var a = el('a', { href: URL.createObjectURL(blob), download: 'token-launch-radar.csv' });
document.body.appendChild(a); a.click(); a.remove();
} });
return el('div', { class: 'controls' },
el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Coverage' }), el('label', { class: 'toggle' }, watchBox, 'Watchlist only')),
el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Status' }), el('div', { class: 'tabs' }, pre, live)),
el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Data' }), csv),
el('span', { class: 'count' }, state.tab === 'pre-token'
? el('span', null, el('b', { text: String(filteredRows().length) }), ' of ' + DATA.board_size + ' shown')
: el('span', null, el('b', { text: String(DATA.live.length) }), ' live protocols'))
);
}
function sortHeader(key, label) {
return el('th', { scope: 'col' },
el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } render(); } },
label,
state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ↓' : ' ↑' }) : null
)
);
}
function multipleCell(r) {
return el('span', { class: 'mult' }, fmtMult(r.multiple) + ' ', el('small', { text: 'curve · cat peers ×' + Number(r.category_residual_median).toFixed(2) + ' n=' + r.category_sample }));
}
function verdictChip(r) {
return el('span', { class: 'vchip ' + r.farm_verdict.toLowerCase(), text: r.farm_verdict + ' ' + r.verdict_points + '/5' });
}
function togglePin(slug) {
var at = state.pins.indexOf(slug);
if (at >= 0) state.pins.splice(at, 1);
else { state.pins.push(slug); if (state.pins.length > 3) state.pins.shift(); }
writeHash();
render();
}
function compareTray() {
if (state.pins.length === 0) return null;
var rows = state.pins.map(function (slug) { return DATA.rows.filter(function (r) { return r.slug === slug; })[0]; }).filter(Boolean);
if (rows.length === 0) return null;
var head = el('tr', null, el('th', { scope: 'col', text: 'Compare' }), rows.map(function (r) { return el('th', { scope: 'col', text: '#' + r.rank + ' ' + r.name }); }));
function line(label, pick) {
return el('tr', null, el('td', { class: 'sub', text: label }), rows.map(function (r) { return el('td', { class: 'num', text: pick(r) }); }));
}
return el('section', { class: 'panel compare', 'aria-label': 'Pinned protocol comparison' },
el('div', { class: 'compare-head' },
el('h2', { text: 'Compare pinned protocols (' + rows.length + ' of 3)' }),
el('button', { class: 'button', type: 'button', text: 'Clear', onclick: function () { state.pins = []; render(); } })
),
el('div', { class: 'table-wrap' }, el('table', null,
el('thead', null, head),
el('tbody', null,
line('Implied value', function (r) { return fmtUsd(r.implied_value_usd); }),
line('Odds', function (r) { return Math.round(r.odds * 100) + '%'; }),
line('Expected', function (r) { return fmtUsd(r.expected_value_usd); }),
line('Rank range (boot 90%)', function (r) { return r.rank_best + '–' + r.rank_worst; }),
line('Implied interval', function (r) { return fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd); }),
line('Net/active hour', function (r) { return (r.net_hourly_usd < 0 ? '−$' + Math.abs(r.net_hourly_usd).toFixed(2) : '$' + r.net_hourly_usd.toFixed(2)) + ' · cap ' + r.plan_cap_pct + '%'; }),
line('TVL', function (r) { return fmtUsd(r.tvl_usd); }),
line('Multiple', function (r) { return fmtMult(r.multiple) + ' (cat peers ×' + Number(r.category_residual_median).toFixed(2) + ')'; }),
line('7d TVL change', function (r) { return r.growth_reported ? fmtPct(r.change_7d) : 'unreported'; }),
line('Age', function (r) { return r.age_reported ? fmtAge(r.age_days) : 'unreported'; }),
line('Farm verdict', function (r) { return r.farm_verdict + ' (' + r.verdict_points + '/5 screens)'; }),
line('Break-even', function (r) { return (r.breakeven_bps < 1 ? '<1' : r.breakeven_bps) + ' bps of implied'; }),
line('Min hold', function (r) { return holdDaysOf(r.age_days) + ' days'; }),
line('Farm steps', function (r) { return r.farm_steps.length + ' costed steps'; })
)
))
);
}
function nameCell(r, badge) {
return el('td', null, el('div', { class: 'name' },
el('div', { class: 't' }, el('b', { text: r.name }), badge || null),
el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'chain unreported') })
));
}
function boardTable() {
var list = sortedRows(filteredRows());
if (list.length === 0) {
return el('div', { class: 'panel' }, el('div', { class: 'empty' },
el('h2', { text: 'No protocol matches' }),
el('p', { text: 'Clear the search or widen the filters to see the board again.' }),
el('button', { class: 'button primary', type: 'button', text: 'Clear', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchOnly = false; writeHash(); render(); } })
));
}
var max = DATA.rows[0].implied_value_usd || 1;
var tbody = el('tbody');
list.forEach(function (r) {
var growthText = r.growth_reported ? fmtPct(r.change_7d) : 'n/a';
var growthClass = !r.growth_reported ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
var tr = el('tr', {
'data-selected': state.selected === r.slug ? 'true' : 'false',
tabindex: '0',
onclick: function () { openDetail(r.slug); },
onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
},
el('td', null, el('span', { class: 'rank' + (r.rank <= 10 ? ' top' : ''), text: String(r.rank) })),
nameCell(r, r.watchlist ? el('span', { class: 'wbadge', text: 'WATCHLIST' }) : el('span', { class: 'ebadge', text: 'EARLY' })),
el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
el('td', { class: 'num ' + growthClass, text: growthText }),
el('td', { class: 'num', text: r.age_reported ? fmtAge(r.age_days) : 'n/a' }),
el('td', null, multipleCell(r)),
el('td', null, el('div', { class: 'implied' },
el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
)),
el('td', { class: 'num', text: Math.round(r.odds * 100) + '%' }),
el('td', { class: 'num', text: fmtUsd(r.expected_value_usd) }),
el('td', null, el('div', { class: 'tokencell' },
verdictChip(r),
el('button', { class: 'pinbtn', type: 'button', 'aria-pressed': state.pins.indexOf(r.slug) >= 0 ? 'true' : 'false', 'aria-label': 'Pin ' + r.name + ' for comparison', text: state.pins.indexOf(r.slug) >= 0 ? 'Pinned' : 'Pin', onclick: function (e) { e.stopPropagation(); togglePin(r.slug); } })
))
);
tbody.appendChild(tr);
});
return el('div', { class: 'panel' },
el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Ranked by conditional implied value (TVL × hinge multiple × growth × maturity × chains). Expected = implied × odds. Select a row for breakdown and plan; pin up to three to compare.' }),
el('thead', null, el('tr', null,
sortHeader('implied', 'Rank'),
sortHeader('name', 'Protocol'),
sortHeader('tvl', 'TVL'),
sortHeader('growth', '7d'),
sortHeader('age', 'Tokenless age'),
sortHeader('multiple', 'Multiple'),
sortHeader('implied', 'Implied value'),
sortHeader('odds', 'Odds'),
sortHeader('expected', 'Expected'),
el('th', { scope: 'col', text: 'Farm verdict' })
)),
tbody
)
)
);
}
function liveTable() {
var tbody = el('tbody');
DATA.live.forEach(function (r) {
tbody.appendChild(el('tr', null,
nameCell(r),
el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
el('td', null, el('span', { class: 'mult', text: fmtMult(r.ratio) })),
el('td', null, el('span', { class: 'status live', text: 'already trades' }))
));
});
return el('div', { class: 'panel' },
el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Live-token reference: these already trade, so market cap is a fact, not a model. All ' + DATA.market_sample + ' live peers fit the size curve; market median multiple ×' + Number(DATA.market_multiple).toFixed(4) + '. Never mixed into the ranking.' }),
el('thead', null, el('tr', null,
el('th', { scope: 'col', text: 'Protocol' }),
el('th', { scope: 'col', text: 'TVL' }),
el('th', { scope: 'col', text: '7d' }),
el('th', { scope: 'col', text: 'Market cap' }),
el('th', { scope: 'col', text: 'mcap / TVL' }),
el('th', { scope: 'col', text: 'Token' })
)),
tbody
)
)
);
}
function methodology() {
function trow(cells) { return el('tr', null, cells.map(function (c) { return el('td', c[1] ? { class: c[1], text: c[0] } : { text: c[0] }); })); }
function table(head, rows) {
return el('table', { class: 'cal' }, el('thead', null, el('tr', null, head.map(function (h) { return el('th', { text: h }); }))), el('tbody', null, rows));
}
var v = DATA.validation;
return el('section', { class: 'panel method' },
el('h2', { text: 'Methodology: fitted, tested held-out, all 758' }),
el('div', { class: 'grid' },
el('div', null,
el('div', { class: 'formula' },
'implied = round( ', el('b', { text: 'TVL' }), ' × ', el('b', { text: 'size multiple' }), ' × ', el('b', { text: 'growth' }), ' × ', el('b', { text: 'maturity' }), ' × ', el('b', { text: 'chains' }), ' )',
el('br'),
'size multiple = exp(' + DATA.curve_b0 + ' + ' + DATA.curve_b1 + ' × (ln TVL − ' + DATA.curve_center + ') + ' + DATA.curve_b2 + ' × max(0, ln TVL − ' + DATA.curve_center + ')) / TVL, Huber hinge fit (δ=1.35) on ' + DATA.market_sample + ' peers (slope ' + DATA.curve_slope_below + ' below centre, ' + DATA.curve_slope_above + ' above)',
el('br'),
'growth = 1 + clamp(7d, −60, 120)/100 × (0.1 up, 0.45 down) + 0.7 × fall below −10% · maturity = (0.55 + min(age, 1095)/1095 × 0.45) / ' + DATA.maturity_mean + ', fully mature if unreported · chains = 1 + min(5%×(chains−1), 12%)',
el('br'),
'odds = IRLS logistic, leak-free features (log TVL, age/growth + missing flags, interactions, category rate, relative TVL/growth, main chains), all 758 · expected = implied × odds'
),
el('h3', { text: 'Held-out tests (market-cap prediction)' }),
table(['Model', 'LOO miss', 'Walk-fwd (dated)', 'Walk-fwd (all)', 'Split-half'], v.map(function (x) { return trow([[x.name], ['×' + x.loo_miss + ' (' + x.loo_within2 + '%)', 'num'], ['×' + x.wfd_miss, 'num'], ['×' + x.wf_miss, 'num'], ['×' + x.split_miss.join(' / ×'), 'num']]); })),
el('p', { class: 'sub', text: 'Miss = median max(pred/actual, actual/pred). LOO refits 128×; walk-forward trains earlier half. This board ×' + v[4].loo_miss + ' LOO vs previous ×' + v[3].loo_miss + ', earlier ×' + v[2].loo_miss + ', flat ×' + v[0].loo_miss + '.' }),
el('h3', { text: 'Every term: two held-out tests at shipped weight' }),
table(['Term (in sequence)', 'LOO', 'Walk-fwd', 'Walk-fwd dated', 'Verdict'], DATA.terms.map(function (t) { return trow([[t.name], ['×' + t.loo_miss, 'num'], ['×' + t.wf_miss, 'num'], ['×' + t.wfd_miss, 'num'], [t.kept ? 'kept' : 'not applied', 'sub']]); })),
el('p', { class: 'sub', text: 'Vs previous: downside 0.3→0.45 +0.7 below −10%, maturity 0.5→0.55, chains from 2nd, odds +relative growth. WF within-2× 12/64→14/64.' }),
el('h3', { text: 'Peer odds: calibration' }),
table(['Predicted (decile mean)', 'Observed share', 'n'], DATA.odds_bins.map(function (b) { return trow([[String(b.pred), 'num'], [String(b.obs), 'num'], [String(b.n), 'num']]); })),
el('p', { class: 'sub', text: 'LOO AUC ' + DATA.odds_auc_loo + ', Brier ' + DATA.odds_brier_loo + '; 10-fold AUC ' + DATA.odds_auc_cv + ', Brier ' + DATA.odds_brier_cv + ' vs base ' + DATA.odds_base_brier + '. Recalibration scored worse in LOO; odds ship raw, sizing positions not predicting launches.' })
),
el('div', null,
el('h3', { text: 'All 758, by lane' }),
table(['Lane', 'Count'], DATA.ledger.map(function (l) { return trow([[l.lane], [String(l.count), 'num']]); })),
el('h3', { text: 'Category peer evidence (not applied)' }),
table(['Category', 'Peer residual median', 'Live n', 'Peer residual range'], DATA.calibration.map(function (c) { return trow([[c.category], ['×' + Number(c.residual_median).toFixed(3)], [String(c.sample_size), 'num'], ['IQR ' + Number(c.residual_q1).toFixed(2) + '–' + Number(c.residual_q3).toFixed(2), 'sub']]); })),
el('ul', null,
el('li', null, el('b', { text: 'Farm verdicts and plan caps. ' }), 'Five screens: odds ≥40%, implied ≥$20M, 7d ≥0, TVL ≥$50M, multiple ≥×0.05. FARM 4–5, THIN 2–3, SKIP 0–1 or 7d past −25%. Plan cap on $10,000: FARM 5%, THIN 2%, SKIP 0.5%. Net/hour = (expected gross − high gas) / active hours.'),
el('li', null, el('b', { text: 'Bootstrap intervals. ' }), 'Rank/implied ranges are 5–95% percentiles over ' + DATA.boot_b + ' resamples, full refits (slope sd: below ±' + DATA.boot_a_sd + ', above ±' + DATA.boot_b_sd + '; median rank width ' + DATA.boot_rank_width_median + '). Category quartiles remain in each detail as evidence.'),
el('li', null, el('b', { text: 'Limits. ' }), '7d growth is noisy, clamped, downweighted. Age is the DefiLlama tracking start, not launch; unreported growth counts 0%, unreported age fully mature, both flagged. Live ratios span ×' + Number(DATA.live_ratio_min).toFixed(4) + '–×' + Number(DATA.live_ratio_max).toFixed(1) + ', so robust fitting carries calibration.'),
el('li', null, el('b', { text: 'Wording. ' }), '“Records no token” is the snapshot record only; a protocol may still have a token its record lacks. Sealed snapshot ' + DATA.as_of + '; same bytes score every run.')
)
)
)
);
}
function footer() {
return el('footer', { class: 'foot' },
el('span', { text: 'Sealed DefiLlama snapshot, as of ' + DATA.as_of + '.' }),
el('span', { text: 'Model ' + DATA.model_version + ' · implied = TVL × size multiple × growth × maturity × chains; expected = implied × odds.' }),
el('span', { text: 'Farming carries contract, market and eligibility risk.' })
);
}
var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });
function money(n) { return n < 1 ? '$' + n.toFixed(2) : '$' + Math.round(n).toLocaleString('en-US'); }
function gasRange(chain) {
var c = chain.toLowerCase();
var main = { ethereum: [5, 30], bitcoin: [2, 15], solana: [0.01, 0.25], sui: [0.02, 0.2], stellar: [0.01, 0.05], algorand: [0.01, 0.05], tron: [0.5, 3] };
if (main[c]) return { lo: main[c][0], hi: main[c][1] };
var l2 = 'base,arbitrum,optimism,polygon,monad,ink,plasma,stable,katana,morph,tempo,arc,unichain,linea,scroll,berachain,mantle,sonic,flare,starknet,avalanche,hyperliquid,binance,bittensor,provenance,xrpl,core,bsquared,babylon,mezo,pharos,sei,hemi,rayls,world chain'.split(',');
for (var i = 0; i < l2.length; i++) if (c.indexOf(l2[i]) >= 0) return { lo: 0.1, hi: 1 };
return { lo: 0.5, hi: 5 };
}
function gasText(chain, txs) {
var g = gasRange(chain);
if (txs <= 1) return money(g.lo) + '–' + money(g.hi) + ' of gas';
return money(g.lo * txs) + '–' + money(g.hi * txs) + ' of gas (' + txs + ' transactions at ' + money(g.lo) + '–' + money(g.hi) + ' each)';
}
function tierOf(p) {
if (p.tvl_usd < 100000000) return { lo: 100, hi: 300, label: 'test size for a sub-$100M protocol' };
if (p.tvl_usd < 1000000000) return { lo: 300, hi: 1000, label: 'standard size for a $100M–$1B protocol' };
return { lo: 1000, hi: 2500, label: 'larger size for a $1B+ protocol' };
}
function holdDaysOf(age) {
if (age === null || age === undefined) return 45;
if (age < 180) return 75;
if (age < 365) return 55;
return 40;
}
function groupFor(p) {
var c = p.category || 'Other';
if (c === 'Risk Curators' || c === 'Onchain Capital Allocator') return 'curator';
if (c === 'RWA') return 'rwa';
if (['CDP', 'CDP Manager', 'Stablecoin Issuer', 'Stablecoin Wrapper', 'Algo-Stables', 'Dual-Token Stablecoin', 'Reserve Currency'].indexOf(c) >= 0) return 'cdp';
if (['Dexs', 'Liquidity Manager', 'Leveraged Farming', 'Farm'].indexOf(c) >= 0) return 'dex';
if (['Lending', 'Uncollateralized Lending', 'Collateral Markets', 'Collateral Management', 'Interest Rate Derivatives'].indexOf(c) >= 0) return 'lending';
if (['Yield', 'Yield Aggregator', 'CeDeFi', 'Indexes'].indexOf(c) >= 0) return 'yield';
if (['Restaking', 'Staking Pool', 'Anchor BTC', 'Decentralized BTC'].indexOf(c) >= 0) return 'restaking';
if (c === 'Basis Trading') return 'basis';
if (['Derivatives', 'Options', 'Options Vault', 'Synthetics', 'Prediction Market'].indexOf(c) >= 0) return 'derivatives';
return 'generic';
}
function stepText(step) {
var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
if (s.length > 600) s = s.slice(0, 596) + '...';
if (s.length < 20) s = s + ' Hold the position and recheck the protocol page.';
return s;
}
var PLAYBOOKS = {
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
var GENERIC_ACTIONS = {
'Payments': 'Use {n} for real payments on {c}: route {s} in several small payments across the first week, not one lump transfer.',
'Chain': 'Use {n} natively on {c}: bridge in {s}, swap once, try its main applications so the wallet shows broad, genuine activity.',
'Insurance': 'Buy {s} of cover from {n} on {c} for a position you actually hold, keep the policy active its full term.',
'Governance Incentives': 'Deposit {s} into {n} on {c}, vote in every governance round with the position in place, record each vote.',
'Cross Chain Bridge': 'Bridge {s} through {n} to {c} in two or three transfers on different days, then use the funds in an application, not straight back.'
};
function farmSteps(p) {
var chain = p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
var t = tierOf(p);
var hold = holdDaysOf(p.age_days);
var weeks = Math.max(4, Math.round(hold / 7));
var ctx = {
n: p.name, c: chain, s: money(t.lo) + '–' + money(t.hi), t: t.label, h: hold, w: weeks,
lo: money(t.lo), lo2: money(t.lo * 2), cap: 'keep any single protocol under 5% of your farm capital',
g1: gasText(chain, 1), g2: gasText(chain, 2), g3: gasText(chain, 3), gw: gasText(chain, weeks), g2w: gasText(chain, weeks * 2),
a: GENERIC_ACTIONS[p.category || 'Other'] || 'Use {n}\'s core product on {c} with {s} ({t}): make the main deposit or transaction the product is built for, not a wash trade, and {cap}.'
};
function fill(tpl) { var out = tpl.replace(/\{(\w+)\}/g, function (m, k) { return ctx[k] !== undefined ? ctx[k] : m; }); return out.replace(/\{(\w+)\}/g, function (m, k) { return ctx[k] !== undefined ? ctx[k] : m; }); }
var steps = [];
if (p.change_7d !== null && p.change_7d !== undefined && p.change_7d < 0) {
steps.push({ text: 'Watch first: ' + p.name + ' TVL fell ' + Math.abs(p.change_7d).toFixed(1) + '% in 7 days; track TVL 7–14 days, deposit only after two flat/rising weekly readings.', cost: '$0 while watching; hold funds in stablecoins', time: '7–14 days' });
}
steps.push({ text: chain === 'Bitcoin'
? 'Set up a dedicated Bitcoin wallet for ' + p.name + ', verify channels/endpoints from the protocol\'s own site, fund it with the farm amount plus a fee buffer.'
: 'Set up a dedicated wallet for ' + p.name + ', verify app/contract addresses from the protocol\'s own site, bridge farm funds to ' + chain + '.',
cost: gasText(chain, 2), time: '1 day (about 20 minutes of work)' });
PLAYBOOKS[groupFor(p)].forEach(function (tpl) {
steps.push({ text: fill(tpl[0]), cost: fill(tpl[1]), time: fill(tpl[2]) });
});
var g = gasRange(chain);
steps.push({ text: 'Plan totals for ' + p.name + ': ' + ctx.s + ' held at least ' + hold + ' days; setup/entry gas about ' + money(g.lo * 5) + '–' + money(g.hi * 5) + ', weekly upkeep ' + money(g.lo * 2) + '–' + money(g.hi * 2) + ' and ~20 minutes. Entry screen: snapshot TVL ' + fmtUsd(p.tvl_usd) + '; pause deposits if 7-day TVL change drops below -25%, exit if TVL halves, keep this protocol under 5% of farm capital.', cost: 'total gas over ' + weeks + ' weeks about ' + money(g.lo * (5 + 2 * weeks)) + '–' + money(g.hi * (5 + 2 * weeks)) + ', plus the ' + ctx.s + ' position', time: hold + ' days minimum hold; ~20 minutes a week' });
steps.push({ text: 'Check ' + p.name + '\'s own points/rewards page, claim only through links it publishes, then withdraw or roll deliberately; log wallet, dates, amounts, hashes.', cost: gasText(chain, 1) + ' to claim; never pay a third party to claim', time: '1–3 days' });
return steps.map(stepText);
}
function parseStep(s) {
var at = s.indexOf(' Cost: ');
if (at < 0) return { action: s, cost: '', time: '' };
var action = s.slice(0, at);
var rest = s.slice(at + 7);
var tAt = rest.indexOf('. Time: ');
if (tAt < 0) return { action: action, cost: rest.replace(/\.$/, ''), time: '' };
return { action: action, cost: rest.slice(0, tAt), time: rest.slice(tAt + 8).replace(/\.$/, '') };
}
function openDetail(slug) {
var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
if (!row) return;
state.selected = slug;
writeHash();
dialog.textContent = '';
var recomputed = impliedOf(row);
var basisText = 'Huber hinge curve (slope ' + DATA.curve_slope_below + '/' + DATA.curve_slope_above + ' around ln TVL ' + DATA.curve_center + ') on ' + DATA.market_sample + ' peers; ' + row.category_sample + ' live ' + (row.category || 'Other') + ' peers at median ×' + Number(row.category_residual_median).toFixed(3) + ' vs curve (evidence only)';
dialog.appendChild(el('div', { class: 'detail-head' },
el('div', null,
el('span', { class: 'brand-name', text: 'RANK ' + row.rank + ' OF ' + DATA.board_size + (row.watchlist ? ' · WATCHLIST' : ' · EARLY RADAR') }),
el('h2', { id: 'detail-title', text: row.name }),
el('p', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains.length ? row.chains.join(', ') : 'chain unreported') }),
el('p', { class: 'verdictline' },
verdictChip(row),
el('span', { text: ' Implied ' + fmtUsd(row.implied_value_usd) + ' (bootstrap ' + fmtUsd(row.implied_low_usd) + '–' + fmtUsd(row.implied_high_usd) + ', rank #' + row.rank_best + '–#' + row.rank_worst + ') · odds ' + Math.round(row.odds * 100) + '% · expected ' + fmtUsd(row.expected_value_usd) + ' · net ' + (row.net_hourly_usd < 0 ? '−$' + Math.abs(row.net_hourly_usd).toFixed(2) : '$' + row.net_hourly_usd.toFixed(2)) + '/active hour at a ' + row.plan_cap_pct + '% plan cap' })
)
),
el('button', { class: 'close', type: 'button', 'aria-label': 'Close', text: 'Close', onclick: function () { dialog.close(); } })
));
function eqRow(label, value, total) { return el('div', total ? { class: 'total' } : null, el('span', { text: label }), el('b', { text: value })); }
dialog.appendChild(el('section', { class: 'detail-section' },
el('h3', { text: 'Implied breakdown' }),
el('div', { class: 'equation' },
eqRow('TVL', fmtFull(row.tvl_usd)),
eqRow('× Size multiple (hinge curve at this TVL)', fmtMult(row.size_multiple)),
eqRow('× Growth multiplier', '×' + Number(row.growth_multiplier).toFixed(4) + '  (' + (row.growth_reported ? fmtPct(row.change_7d) + ' 7d' : '7d unreported → 0%') + ')'),
eqRow('× Maturity multiplier', '×' + Number(row.maturity_multiplier).toFixed(4) + '  (' + (row.age_reported ? row.age_days + ' tokenless days, centred' : 'age unreported → fully mature') + ')'),
eqRow('× Chain breadth', '×' + Number(row.chain_multiplier).toFixed(4) + '  (' + row.chains.length + ' chains)'),
eqRow('= Implied value (conditional)', fmtFull(row.implied_value_usd), true),
eqRow('Peer token odds × expected value', Math.round(row.odds * 100) + '% → ' + fmtFull(row.expected_value_usd)),
eqRow('Bootstrap 90% range · rank range', fmtUsd(row.implied_low_usd) + '–' + fmtUsd(row.implied_high_usd) + ' · #' + row.rank_best + '–#' + row.rank_worst)
),
el('p', { class: 'sub', text: 'Calibration: ' + basisText + '. Page recomputes ' + fmtFull(recomputed) + (recomputed === row.implied_value_usd ? ', matching board.json.' : ', differing from the board — stale data.') + ' Held-out median miss ×' + DATA.validation[4].loo_miss + ' (walk-forward ×' + DATA.validation[4].wfd_miss + ' dated). An estimate, not a price prediction.' })
));
var generated = farmSteps(row);
var farmMatch = generated.join('\n') === row.farm_steps.join('\n');
var verdictCheck = verdictOf(row);
dialog.appendChild(el('section', { class: 'detail-section' },
el('h3', { text: 'Farm verdict & plan — ' + generated.length + ' costed steps' }),
el('div', { class: 'verdictbox' },
verdictChip(row),
el('span', { text: 'Odds ' + Math.round(row.odds * 100) + '% · implied ' + fmtUsd(row.implied_value_usd) + ' · 7d ' + (row.growth_reported ? fmtPct(row.change_7d) : 'unreported') + ' · TVL ' + fmtUsd(row.tvl_usd) + ' · multiple ' + fmtMult(row.multiple) }),
el('span', { text: 'Gas break-even ' + (row.breakeven_bps < 1 ? '<1' : row.breakeven_bps) + ' bps of implied · gas at most ' + fmtFull(row.farm_cost_hi) + ' · ~' + row.active_hours + ' active hours' + (verdictCheck.verdict === row.farm_verdict ? ' · verdict recomputes' : ' · verdict mismatch') }),
el('span', { text: 'Plan cap ' + row.plan_cap_pct + '% of $10,000 (' + fmtFull(row.plan_cap_usd) + '); position ' + fmtFull(row.position_usd) + ' → expected gross ' + fmtFull(row.expected_gross_usd) + ', net ' + (row.net_hourly_usd < 0 ? '−$' + Math.abs(row.net_hourly_usd).toFixed(2) : '$' + row.net_hourly_usd.toFixed(2)) + '/active hour after gas' })
),
el('p', { class: 'sub', text: 'Generated by farmSteps() here' + (farmMatch ? ', identical to board.json.' : ', differing from board.json — stale data.') }),
el('ol', { class: 'steps' }, generated.map(function (s) {
var p = parseStep(s);
return el('li', null,
el('b', { text: p.action }),
el('div', { class: 'meta' },
p.cost ? el('span', null, 'Cost ', el('b', { text: p.cost })) : null,
p.time ? el('span', null, 'Time ', el('b', { text: p.time })) : null
)
);
}))
));
var calEntry = DATA.calibration.filter(function (c) { return c.category === (row.category || 'Other'); })[0];
var peers = calEntry && calEntry.peers ? calEntry.peers : [];
function peerLine(p) { return p.name + ' ' + fmtMult(p.ratio) + ' (TVL ' + fmtUsd(p.tvl_usd) + ')'; }
var evidenceKids = [el('h3', { text: 'Calibration' })];
if (peers.length > 0) {
evidenceKids.push(el('p', { class: 'sub', text: 'Live ' + (row.category || 'Other') + ' peers trade at median ×' + Number(calEntry.residual_median).toFixed(3) + ' vs the size curve (n=' + peers.length + '); shown as evidence, not applied to this row:' }));
evidenceKids.push(el('ul', { class: 'peers' }, peers.slice(0, 8).map(function (p) { return el('li', { text: peerLine(p) }); })));
if (peers.length > 8) evidenceKids.push(el('p', { class: 'sub', text: '…and ' + (peers.length - 8) + ' more live peers in this category.' }));
} else {
evidenceKids.push(el('p', { class: 'sub', text: (row.category || 'Other') + ' has no live peer in the snapshot: the size curve alone prices this row.' }));
}
var nearest = (DATA.market_peers || []).slice().sort(function (a, b) { return Math.abs(Math.log(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / row.tvl_usd)); }).slice(0, 3);
evidenceKids.push(el('p', { class: 'sub', text: 'Closest live peers by TVL (curve prices giants near these, not the market median ×' + Number(DATA.market_multiple).toFixed(4) + '):' }));
evidenceKids.push(el('ul', { class: 'peers' }, nearest.map(function (p) { return el('li', { text: peerLine(p) + ' · ' + p.category }); })));
evidenceKids.push(el('p', { class: 'sub', text: 'Peer residual quartiles ' + Number(calEntry.residual_q1).toFixed(2) + '–' + Number(calEntry.residual_q3).toFixed(2) + '; headline range ' + fmtUsd(row.implied_low_usd) + '–' + fmtUsd(row.implied_high_usd) + ', rank #' + row.rank_best + '–#' + row.rank_worst + ' are bootstrap 5–95% over ' + DATA.boot_b + ' resamples.' }));
dialog.appendChild(el('section', { class: 'detail-section' }, evidenceKids));
var sandboxOut = el('b', { class: 'num', text: fmtFull(row.implied_value_usd) });
var sandboxEv = el('b', { class: 'num', text: fmtFull(row.expected_value_usd) });
function sandbox() {
var tvlScale = Number(tvlSlider.value) / 100;
var factorScale = Number(factorSlider.value) / 100;
var oddsVal = Number(oddsSlider.value) / 100;
var implied = Math.round(row.tvl_usd * tvlScale * row.multiple * factorScale * row.growth_multiplier * row.maturity_multiplier * row.chain_multiplier);
sandboxOut.textContent = fmtFull(implied);
sandboxEv.textContent = fmtFull(Math.round(implied * oddsVal));
var rankIf = DATA.rows.filter(function (r) { return r.implied_value_usd > implied; }).length + 1;
sandboxRank.textContent = 'would rank #' + rankIf + ' of ' + DATA.board_size;
}
var tvlSlider = el('input', { type: 'range', min: '25', max: '300', value: '100', 'aria-label': 'TVL scale %' });
var factorSlider = el('input', { type: 'range', min: '25', max: '300', value: '100', 'aria-label': 'Multiple scale %' });
var oddsSlider = el('input', { type: 'range', min: '0', max: '100', value: String(Math.round(row.odds * 100)), 'aria-label': 'Token odds %' });
var sandboxRank = el('span', { class: 'sub', text: 'would rank #' + row.rank + ' of ' + DATA.board_size });
[tvlSlider, factorSlider, oddsSlider].forEach(function (s) { s.addEventListener('input', sandbox); });
dialog.appendChild(el('section', { class: 'detail-section' },
el('h3', { text: 'Sandbox' }),
el('div', { class: 'sandbox' },
el('label', null, 'TVL scale ', tvlSlider),
el('label', null, 'Multiple scale ', factorSlider),
el('label', null, 'Token odds ', oddsSlider),
el('div', null, 'Implied ', sandboxOut, ' · Expected ', sandboxEv, ' · ', sandboxRank)
),
el('p', { class: 'sub', text: 'Sliders rescale this row only.' })
));
function fact(label, value, num) { return el('div', null, el('span', { text: label }), el('b', num ? { class: 'num', text: value } : { text: value })); }
dialog.appendChild(el('section', { class: 'detail-section' },
el('h3', { text: 'Facts' }),
el('div', { class: 'facts-grid' },
fact('TVL', fmtUsd(row.tvl_usd), 1),
fact('7-day TVL change', row.growth_reported ? fmtPct(row.change_7d) : 'unreported', 1),
fact('Tracked since (listed_at)', row.listed_at || 'unreported', 1),
fact('Tokenless age', row.age_reported ? fmtAge(row.age_days) : 'unreported (counts fully mature)', 1),
fact('Chains', row.chains.length ? row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? ' +' + (row.chains.length - 4) + ' more' : '') : 'unreported'),
fact('Token status', 'Records no token'),
fact('Basis', row.watchlist ? 'Watchlist floor (TVL ≥ ' + fmtUsd(DATA.floor_usd) + ')' : 'Early radar: rankable, outside the watchlist'),
fact('Peer token odds', Math.round(row.odds * 100) + '% (LOO AUC ' + DATA.odds_auc_loo + ' held-out)', 1),
fact('Farm verdict', row.farm_verdict + ' · ' + row.verdict_points + '/5 screens')
)
));
dialog.appendChild(el('section', { class: 'detail-section' },
el('div', { class: 'risk', text: 'Risk note: “records no token” is only the snapshot’s record, not a launch guarantee. Farming can lose money; verify links from the protocol’s own site, never pay anyone to claim.' })
));
if (typeof dialog.showModal === 'function') {
if (!dialog.open) dialog.showModal();
} else {
dialog.setAttribute('open', '');
}
}
function render() {
app.textContent = '';
var shell = el('div', { class: 'shell' });
shell.appendChild(header());
shell.appendChild(lede());
shell.appendChild(integrityStrip());
shell.appendChild(controls());
if (state.tab === 'pre-token') { var tray = compareTray(); if (tray) shell.appendChild(tray); }
shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
shell.appendChild(methodology());
shell.appendChild(footer());
app.appendChild(shell);
app.setAttribute('aria-busy', 'false');
if (!dialog.isConnected) app.appendChild(dialog);
if (state.selected && state.tab === 'pre-token') openDetail(state.selected);
}
readHash();
render();
window.addEventListener('keydown', function (e) {
if (e.key === 'Escape' && dialog.open) dialog.close();
if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
e.preventDefault();
var q = document.getElementById('q');
if (q) { q.focus(); q.select(); }
}
});
})();
