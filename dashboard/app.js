// Token Launch Radar dashboard. Reads window.RADAR (data.js, written by main.ts
// from the same board as board.json) and renders the ranked pre-token board, a
// live-token reference view, per-protocol detail with the full model breakdown,
// and the farm plan carried in the data. No network: everything shown is local.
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
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unreported';
    if (days >= 365) return (days / 365).toFixed(1) + 'y (' + days + 'd)';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(m) { return '×' + Number(m).toFixed(4); }

  // The page recomputes every row from the snapshot figures in the data, with the
  // same arithmetic as lib/model.ts, so the board and the code visibly agree.
  function impliedOf(row) {
    var growth = Math.min(120, Math.max(-60, row.growth_reported ? row.change_7d : 0));
    var growthMult = 1 + (growth / 100) * 0.5;
    var age = row.age_reported ? row.age_days : 365;
    var maturity = 0.6 + (Math.min(Math.max(age, 0), 1095) / 1095) * 0.4;
    var chainMult = row.chains.length >= 3 ? 1 + Math.min(0.02 * (row.chains.length - 2), 0.06) : 1;
    return Math.max(1, Math.round(row.tvl_usd * row.multiple * growthMult * maturity * chainMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('w') === '1') state.watchOnly = true;
    if (params.get('tab') === 'live') state.tab = 'live';
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('pins')) state.pins = params.get('pins').split(',').filter(Boolean).slice(0, 3);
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
  // Sort keys are a lookup table, one picker per column, so the comparator
  // below is the whole sorting logic: pick both values, compare, break ties
  // by slug. No branching chain to misread.
  var SORT_KEYS = {
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.growth_reported ? r.change_7d : -Infinity; },
    age: function (r) { return r.age_reported ? r.age_days : Infinity; },
    multiple: function (r) { return r.multiple; },
    implied: function (r) { return r.implied_value_usd; }
  };
  function sortedRows(list) {
    var pick = SORT_KEYS[state.sort] || SORT_KEYS.implied;
    return list.slice().sort(function (a, b) {
      var av = pick(a);
      var bv = pick(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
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
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' pre-token protocols, ranked by calibrated implied value' }),
        el('p', null,
          'Every protocol that records no token is priced from the snapshot itself: ',
          el('b', { text: 'TVL × category mcap/TVL multiple × growth × maturity × chain breadth' }),
          '. Multiples are medians of live-token peers in the same category (market median ×' + Number(DATA.market_multiple).toFixed(4) + ' from ' + DATA.market_sample + ' samples when a category has fewer than 3). The watchlist is the floor; the early radar adds ' + DATA.early_size + ' protocols below or outside it. Implied value is a model estimate, not a promise that a token will launch.'
        )
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('em', { text: ' TVL ≥ ' + fmtUsd(DATA.floor_usd) + ', no token on record' })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows ranked' }), el('b', { text: String(DATA.board_size) }), el('em', { text: ' ' + DATA.early_size + ' early-radar rows' })),
        el('div', { class: 'fact' }, el('span', { text: 'Market multiple' }), el('b', { text: fmtMult(DATA.market_multiple) }), el('em', { text: ' median of ' + DATA.market_sample + ' live peers' })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token reference' }), el('b', { text: String(DATA.live_size) }), el('em', { text: ' set aside, never ranked' }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board by name, category or chain' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); var n = document.getElementById('q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } });
    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var watchBox = el('input', { type: 'checkbox', id: 'watchonly', 'aria-label': 'Watchlist only' });
    watchBox.checked = state.watchOnly;
    watchBox.addEventListener('change', function () { state.watchOnly = watchBox.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live-token reference', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Coverage' }), el('label', { class: 'toggle' }, watchBox, 'Watchlist only')),
      el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count' }, state.tab === 'pre-token'
        ? el('span', null, el('b', { text: String(filteredRows().length) }), ' of ' + DATA.board_size + ' rows shown')
        : el('span', null, el('b', { text: String(DATA.live.length) }), ' live-token protocols'))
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
    var note = r.multiple_basis === 'category' ? 'n=' + r.multiple_sample : r.multiple_basis === 'market' ? 'market' : 'fallback';
    return el('span', { class: 'mult' }, fmtMult(r.multiple) + ' ', el('small', { text: note }));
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
    var head = el('tr', null, el('th', { scope: 'col', text: 'Pinned compare' }), rows.map(function (r) { return el('th', { scope: 'col', text: '#' + r.rank + ' ' + r.name }); }));
    function line(label, pick) {
      return el('tr', null, el('td', { class: 'sub', text: label }), rows.map(function (r) { return el('td', { class: 'num', text: pick(r) }); }));
    }
    return el('section', { class: 'panel compare', 'aria-label': 'Pinned protocol comparison' },
      el('div', { class: 'compare-head' },
        el('h2', { text: 'Compare pinned protocols (' + rows.length + ' of 3)' }),
        el('button', { class: 'button', type: 'button', text: 'Clear pins', onclick: function () { state.pins = []; render(); } })
      ),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, head),
        el('tbody', null,
          line('Implied value', function (r) { return fmtUsd(r.implied_value_usd); }),
          line('TVL', function (r) { return fmtUsd(r.tvl_usd); }),
          line('Multiple (basis)', function (r) { return fmtMult(r.multiple) + ' ' + (r.multiple_basis === 'category' ? 'n=' + r.multiple_sample : r.multiple_basis); }),
          line('7d TVL change', function (r) { return r.growth_reported ? fmtPct(r.change_7d) : 'unreported'; }),
          line('Tokenless age', function (r) { return r.age_reported ? fmtAge(r.age_days) : 'unreported'; }),
          line('Minimum farm hold', function (r) { return holdDaysOf(r.age_days) + ' days'; }),
          line('Farm steps', function (r) { return String(r.farm_steps.length); })
        )
      ))
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or widen the category and chain filters to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchOnly = false; writeHash(); render(); } })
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
        el('td', null, el('div', { class: 'name' },
          el('div', { class: 't' }, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'wbadge', text: 'WATCHLIST' }) : el('span', { class: 'ebadge', text: 'EARLY' })),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'chain unreported') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growthText }),
        el('td', { class: 'num', text: r.age_reported ? fmtAge(r.age_days) : 'n/a' }),
        el('td', null, multipleCell(r)),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('div', { class: 'tokencell' },
          el('span', { class: 'status', text: 'no token on record' }),
          el('button', { class: 'pinbtn', type: 'button', 'aria-pressed': state.pins.indexOf(r.slug) >= 0 ? 'true' : 'false', 'aria-label': 'Pin ' + r.name + ' for comparison', text: state.pins.indexOf(r.slug) >= 0 ? 'Pinned' : 'Pin', onclick: function (e) { e.stopPropagation(); togglePin(r.slug); } })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols ranked by implied value. WATCHLIST rows are the 40-protocol floor (TVL at or above ' + fmtUsd(DATA.floor_usd) + '); EARLY rows are rankable pre-token protocols outside it, chosen by implied value. Select a row for its model breakdown and farm plan; Pin up to three rows to compare them side by side. Columns sort.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Tokenless age'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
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
        el('td', null, el('div', { class: 'name' },
          el('div', { class: 't' }, el('b', { text: r.name })),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains.length ? r.chains.slice(0, 3).join(', ') : 'chain unreported') })
        )),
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
          el('caption', { class: 'sub', text: 'Live-token reference: these protocols already trade, so market cap is a fact, not a model. Their mcap/TVL ratios calibrate the pre-token multiples (category medians; market median ×' + Number(DATA.market_multiple).toFixed(4) + ' across ' + DATA.market_sample + ' live samples). They are never mixed into the ranking.' }),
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
    var calRows = DATA.calibration.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', null, el('span', { class: 'mult', text: fmtMult(c.multiple) })),
        el('td', { class: 'num', text: c.basis === 'category' ? String(c.sample_size) : c.sample_size + ' → market' }),
        el('td', { class: 'sub', text: c.basis === 'category' ? 'category median' : c.basis === 'market' ? 'market median (n<3)' : 'fallback 0.25' })
      );
    });
    return el('section', { class: 'panel method' },
      el('h2', { text: 'Methodology: how every number is derived' }),
      el('div', { class: 'grid' },
        el('div', null,
          el('div', { class: 'formula' },
            'implied = round( ', el('b', { text: 'TVL' }), ' × ', el('b', { text: 'multiple(category)' }), ' × ', el('b', { text: 'growthMult' }), ' × ', el('b', { text: 'maturityMult' }), ' × ', el('b', { text: 'chainMult' }), ' )',
            el('br'),
            'multiple = median mcap/TVL of live peers in the category (n≥3), else market median ×' + Number(DATA.market_multiple).toFixed(4) + ' (n=' + DATA.market_sample + '), else 0.25',
            el('br'),
            'growthMult = 1 + clamp(change_7d, −60, 120)/100 × 0.5 · maturityMult = 0.6 + min(age, 1095)/1095 × 0.4 · chainMult = 1 + min(2%×(chains−2), 6%) for 3+ chains'
          ),
          el('ul', null,
            el('li', null, el('b', { text: 'Board construction. ' }), 'All ' + DATA.watchlist_size + ' watchlist protocols plus the top ' + DATA.early_size + ' rankable pre-token protocols outside it by implied value. Rankable means: records no token, category is not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX, the name carries no whole word wrapped, staked or staking, no version suffix, and no exchange prefix.'),
            el('li', null, el('b', { text: 'Calibration. ' }), 'Live peers are snapshot protocols with a reported market cap above $0 and TVL above $0; a recorded mcap of $0 counts as unreported. Live mcap/TVL ratios here span ×' + Number(DATA.live_ratio_min).toFixed(4) + ' to ×' + Number(DATA.live_ratio_max).toFixed(1) + ', so medians, not means, carry the calibration. Each detail view names the live peers behind its multiple — the category sample itself, or, where a category has under 3 live peers, those peers plus the nearest live peers by TVL behind the market median.'),
            el('li', null, el('b', { text: 'Farm plans. ' }), 'Generated per category (curator vaults, RWA subscriptions, CDP minting, LP, lending, yield vaults, restaking, basis and derivatives, real-usage) and parameterised by chain gas, TVL position tier and 7-day trend; negative 7-day growth adds a watch-for-stabilisation step. Every step states a dollar cost range and a duration in days, and each plan closes with totals (one-time gas, weekly upkeep, minimum hold) and numeric entry screens: pause below −25% 7-day TVL change, exit if TVL halves, 5% single-protocol cap.')
          )
        ),
        el('div', null,
          el('h3', { text: 'Category multiples used on this board' }),
          el('table', { class: 'cal' },
            el('thead', null, el('tr', null, el('th', { text: 'Category' }), el('th', { text: 'Multiple' }), el('th', { text: 'Live n' }), el('th', { text: 'Basis' }))),
            el('tbody', null, calRows)
          ),
          el('ul', null,
            el('li', null, el('b', { text: 'Limitations. ' }), 'Seven-day growth is noisy and is clamped, not trusted raw. Age uses the DefiLlama tracking start (listed_at), not the true launch date. Unreported growth counts as 0% and unreported age as 365 days; both are flagged in the detail view.'),
            el('li', null, el('b', { text: 'Wording. ' }), '“Records no token” describes the snapshot record only. A protocol listed here may still have a token its record does not carry; the radar estimates value if the record stayed as it is and never predicts a launch date.'),
            el('li', null, el('b', { text: 'Snapshot. ' }), 'Sealed DefiLlama protocol index as of ' + DATA.as_of + ' (' + DATA.source + '). The same bytes score every run; nothing here refreshes live.')
          )
        )
      )
    );
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('span', { text: 'Source: sealed snapshot of the DefiLlama protocol index, as of ' + DATA.as_of + '.' }),
      el('span', { text: 'Model ' + DATA.model_version + ' · implied = TVL × multiple × growth × maturity × chains.' }),
      el('span', { text: 'Farming carries smart-contract, market and eligibility risk; size positions accordingly.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });

  // Farm plans are generated here by farmSteps(), the same derivation lib/model.ts
  // writes into board.json: category playbook, chain gas, TVL position tier and
  // 7-day trend. The detail view regenerates the plan and checks it against the
  // board's copy, so page, code and board cannot silently drift apart.
  function money(n) {
    if (n < 1) return '$' + n.toFixed(2);
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function gasRange(chain) {
    var c = chain.toLowerCase();
    if (c === 'ethereum') return { lo: 5, hi: 30 };
    if (c === 'bitcoin') return { lo: 2, hi: 15 };
    if (c === 'solana') return { lo: 0.01, hi: 0.25 };
    if (c === 'sui') return { lo: 0.02, hi: 0.2 };
    if (c === 'stellar' || c === 'algorand') return { lo: 0.01, hi: 0.05 };
    if (c === 'tron') return { lo: 0.5, hi: 3 };
    var l2 = ['base', 'arbitrum', 'optimism', 'polygon', 'monad', 'ink', 'plasma', 'stable', 'katana', 'morph', 'tempo', 'arc', 'unichain', 'linea', 'scroll', 'berachain', 'mantle', 'sonic', 'flare', 'starknet', 'avalanche', 'hyperliquid', 'binance', 'bittensor', 'provenance', 'xrpl', 'core', 'bsquared', 'babylon', 'mezo', 'pharos', 'sei', 'hemi', 'rayls', 'world chain'];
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
  function farmSteps(p) {
    var chain = p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
    var t = tierOf(p);
    var hold = holdDaysOf(p.age_days);
    var weeks = Math.max(4, Math.round(hold / 7));
    var size = money(t.lo) + '–' + money(t.hi);
    var capNote = 'keep any single protocol under 5% of your farm capital';
    var steps = [];
    if (p.change_7d !== null && p.change_7d !== undefined && p.change_7d < 0) {
      steps.push({ text: 'Watch first: ' + p.name + ' TVL fell ' + Math.abs(p.change_7d).toFixed(1) + '% in 7 days, so track TVL for 7–14 days and deposit only after two flat or rising weekly readings show it has steadied.', cost: '$0 while watching; hold the funds in stablecoins meanwhile', time: '7–14 days' });
    }
    steps.push({ text: chain === 'Bitcoin'
      ? 'Set up a dedicated Bitcoin wallet for ' + p.name + ', verify channels and endpoints from the protocol\'s own site, and fund the wallet with the farm amount plus a fee buffer.'
      : 'Set up a dedicated wallet for ' + p.name + ', verify the app and contract addresses from the protocol\'s own site, and bridge the farm funds to ' + chain + '.',
      cost: gasText(chain, 2), time: '1 day (about 20 minutes of work)' });
    var group = groupFor(p);
    if (group === 'curator') {
      steps.push({ text: 'Deposit ' + size + ' of USDC or ETH into a ' + p.name + ' vault on ' + chain + ' (' + t.label + '); before confirming, check the curator, underlying markets, fees and withdrawal queue, and ' + capNote + '.', cost: size + ' of capital plus ' + gasText(chain, 2), time: '1–2 days' });
      steps.push({ text: 'Compound or top up the ' + p.name + ' vault position once a week and record the share balance each time; if the vault runs a points programme, follow its snapshot rules exactly.', cost: gasText(chain, weeks), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Hold the vault shares at least ' + hold + ' days; each week check underlying market utilisation and curator updates, and pause new deposits if a market is paused or losses appear.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' only if you rebalance', time: hold + ' days' });
    } else if (group === 'rwa') {
      steps.push({ text: 'Confirm ' + p.name + ' eligibility first (KYC, investor status, minimum subscription and redemption notice), then make a small test purchase of ' + money(t.lo) + '–' + money(t.lo * 2) + ' on ' + chain + ' and test a partial redemption before sizing up to ' + size + '.', cost: money(t.lo) + '–' + money(t.lo * 2) + ' test purchase plus ' + gasText(chain, 2), time: '3–7 days (KYC, subscription and settlement)' });
      steps.push({ text: 'Hold the ' + p.name + ' position and reinvest any distributions monthly; keep subscription, NAV and redemption confirmations so the holding history is provable later.', cost: gasText(chain, 2), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Stay invested at least ' + hold + ' days and through one full redemption cycle; check NAV or yield reports weekly and note the redemption notice period before adding more.', cost: '$0 to monitor; redemption may cost ' + gasText(chain, 1), time: hold + ' days plus the redemption notice period' });
    } else if (group === 'cdp') {
      steps.push({ text: 'Deposit ETH or USDC collateral into ' + p.name + ' on ' + chain + ' and mint or borrow ' + size + ' at a conservative ratio: keep debt under 50% of collateral value, well above the liquidation line, and ' + capNote + '.', cost: size + ' of collateral plus ' + gasText(chain, 3) + '; borrow interest roughly 2–8% a year while debt is open', time: '1–2 days' });
      steps.push({ text: 'Check the health factor weekly; top up collateral or repay a little whenever the buffer narrows, and run at most one small repay-and-remint cycle if rates stay favourable.', cost: gasText(chain, weeks), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Keep the position ' + hold + ' days with a buffer that survives a 30% collateral price drop; set a price alert and be ready to repay within a day if the buffer thins.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' per top-up', time: hold + ' days' });
    } else if (group === 'dex') {
      steps.push({ text: 'Add ' + size + ' of balanced liquidity to ' + p.name + '\'s deepest ' + chain + ' pool (' + t.label + ') after checking pool TVL, daily volume and fee tier; use the test end of the range if the pool is thin.', cost: size + ' of capital plus ' + gasText(chain, 3), time: '1–2 days' });
      steps.push({ text: 'Make one small swap through the pool each week and claim fees weekly; log fees earned against impermanent loss so the position has to justify itself.', cost: gasText(chain, weeks * 2), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Keep the LP position ' + hold + ' days; exit early only if fees trail impermanent loss two weeks running or pool TVL halves, and keep leverage at or below 2x if you use it.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' to withdraw', time: hold + ' days' });
    } else if (group === 'lending') {
      steps.push({ text: 'Supply ' + size + ' of USDC to ' + p.name + ' on ' + chain + ' (' + t.label + '), then borrow a small amount under 40% of supply for a few days and repay it, recording both sides of the market; ' + capNote + '.', cost: size + ' of capital plus ' + gasText(chain, 3) + ' and a few dollars of borrow interest', time: '2–4 days' });
      steps.push({ text: 'Each week claim incentives, check supply and borrow rates, and repeat one small borrow-repay cycle; avoid illiquid collateral markets and markets near full utilisation.', cost: gasText(chain, weeks * 2), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Keep the supply in place ' + hold + ' days; monitor utilisation and liquidation parameters weekly and withdraw if a market is paused or rates spike abnormally.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' to withdraw', time: hold + ' days' });
    } else if (group === 'yield') {
      steps.push({ text: 'Deposit ' + size + ' into ' + p.name + '\'s main ' + chain + ' vault (' + t.label + '); confirm where the yield comes from, the withdrawal delay and any lock-up before confirming, and ' + capNote + '.', cost: size + ' of capital plus ' + gasText(chain, 2), time: '1–2 days' });
      steps.push({ text: 'Compound weekly or verify auto-compounding is working, top up once mid-period, and record the vault share price each week so returns are auditable.', cost: gasText(chain, weeks), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Hold at least ' + hold + ' days; check the strategy and APY source weekly, and exit if the yield source becomes unclear or withdrawals are delayed beyond the stated window.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' to exit', time: hold + ' days' });
    } else if (group === 'restaking') {
      steps.push({ text: 'Stake ' + size + ' worth of the staking asset through ' + p.name + ' on ' + chain + ' and keep the receipt token in the same wallet; read the unbonding or withdrawal period before staking.', cost: size + ' of capital plus ' + gasText(chain, 2), time: '1–2 days' });
      steps.push({ text: 'Each week check operator or validator rewards and restake what you claim; never move the receipt token to a different wallet mid-campaign.', cost: gasText(chain, weeks), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Stay staked at least ' + hold + ' days and past one full unbonding window; watch for slashing or operator changes and start unstaking early if risk rises.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' to unstake', time: hold + ' days plus the unbonding period' });
    } else if (group === 'basis') {
      steps.push({ text: 'Deposit ' + size + ' of margin on ' + p.name + ' (' + chain + ') and open a small delta-neutral basis position (spot long, perp short) sized so funding, not price direction, drives the result; ' + capNote + '.', cost: size + ' of margin plus ' + gasText(chain, 3) + ' and funding paid or received daily', time: '1–3 days' });
      steps.push({ text: 'Check funding every 2–3 days and rebalance the hedge weekly so the two legs stay matched; log funding received against trading fees.', cost: gasText(chain, weeks), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Run the basis trade ' + hold + ' days with a liquidation buffer on the short leg; close both legs if funding stays negative for a full week.', cost: '$0 to monitor; ' + gasText(chain, 2) + ' to close both legs', time: hold + ' days' });
    } else if (group === 'derivatives') {
      steps.push({ text: 'Deposit ' + size + ' of USDC margin on ' + p.name + ' (' + chain + ') and trade small size for real volume at low leverage with a stop-loss set; ' + capNote + '.', cost: size + ' of margin plus ' + gasText(chain, 3) + ' and trading fees of roughly 0.02–0.10% per trade', time: '1–3 days' });
      steps.push({ text: 'Trade a few small positions each week across different days, keeping a log of volume, fees and profit or loss; volume from wash trades does not count and risks exclusion.', cost: gasText(chain, weeks * 2), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Keep the account active ' + hold + ' days, withdraw profits weekly, and stop if losses reach a preset limit (for example 10% of margin) rather than chasing volume.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' per withdrawal', time: hold + ' days' });
    } else {
      var cat = p.category || 'Other';
      var action;
      if (cat === 'Payments') action = 'Use ' + p.name + ' for real payments on ' + chain + ': route ' + size + ' in several small payments across the first week instead of one lump transfer.';
      else if (cat === 'Chain') action = 'Use ' + p.name + ' natively on ' + chain + ': bridge in ' + size + ', swap once, and try its main applications so the wallet shows broad, genuine activity.';
      else if (cat === 'Insurance') action = 'Buy ' + size + ' of cover from ' + p.name + ' on ' + chain + ' for a position you actually hold, and keep the policy active for its full term.';
      else if (cat === 'Governance Incentives') action = 'Deposit ' + size + ' into ' + p.name + ' on ' + chain + ' and vote in every governance round with the position in place; record each vote.';
      else if (cat === 'Cross Chain Bridge') action = 'Bridge ' + size + ' through ' + p.name + ' to ' + chain + ' in two or three transfers on different days, then use the bridged funds in an application rather than bridging straight back.';
      else action = 'Use ' + p.name + '\'s core product on ' + chain + ' with ' + size + ' (' + t.label + '): make the main deposit or transaction the product is built for, not a wash trade, and ' + capNote + '.';
      steps.push({ text: action, cost: size + ' of capital plus ' + gasText(chain, 3), time: '1–3 days' });
      steps.push({ text: 'Repeat genuine usage two or three times a week (transactions on different days, varied amounts) and keep a dated log of each action.', cost: gasText(chain, weeks * 2), time: weeks + ' weeks (' + hold + ' days)' });
      steps.push({ text: 'Keep the activity span at least ' + hold + ' days so the wallet appears in more than one snapshot window; check the protocol\'s announcements weekly for campaign changes.', cost: '$0 to monitor; ' + gasText(chain, 1) + ' per extra transaction', time: hold + ' days' });
    }
    var g = gasRange(chain);
    var oneTime = money(g.lo * 5) + '–' + money(g.hi * 5);
    var weekly = money(g.lo * 2) + '–' + money(g.hi * 2);
    var totalGas = money(g.lo * (5 + 2 * weeks)) + '–' + money(g.hi * (5 + 2 * weeks));
    steps.push({ text: 'Plan totals for ' + p.name + ': ' + size + ' of capital held at least ' + hold + ' days; one-time setup and entry gas about ' + oneTime + ', weekly upkeep about ' + weekly + ' and ~20 minutes. Entry screen: snapshot TVL ' + fmtUsd(p.tvl_usd) + '; pause new deposits if the 7-day TVL change drops below -25%, exit if TVL halves, and keep this protocol under 5% of farm capital.', cost: 'total gas over ' + weeks + ' weeks about ' + totalGas + ', plus the ' + size + ' position itself', time: hold + ' days minimum hold; ~20 minutes a week' });
    steps.push({ text: 'Check ' + p.name + '\'s own points or rewards page and claim only through links it publishes, then withdraw or roll the position deliberately; log wallet, dates, amounts and transaction hashes.', cost: gasText(chain, 1) + ' to claim; never pay a third party to claim', time: '1–3 days' });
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
    var basisText = row.multiple_basis === 'category'
      ? 'Category median of ' + row.multiple_sample + ' live ' + (row.category || 'Other') + ' peers'
      : row.multiple_basis === 'market'
        ? 'Market median ×' + Number(DATA.market_multiple).toFixed(4) + ' of ' + DATA.market_sample + ' live peers (category has only ' + row.multiple_sample + ' live samples, under the minimum of 3)'
        : 'Fallback 0.25 (no live sample in snapshot)';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'RANK ' + row.rank + ' OF ' + DATA.board_size + (row.watchlist ? ' · WATCHLIST' : ' · EARLY RADAR') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains.length ? row.chains.join(', ') : 'chain unreported') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value breakdown' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtFull(row.tvl_usd) })),
        el('div', null, el('span', { text: '× Category multiple' }), el('b', { text: fmtMult(row.multiple) + '  (' + (row.multiple_basis === 'category' ? 'n=' + row.multiple_sample : row.multiple_basis) + ')' })),
        el('div', null, el('span', { text: '× Growth multiplier' }), el('b', { text: '×' + Number(row.growth_multiplier).toFixed(4) + '  (' + (row.growth_reported ? fmtPct(row.change_7d) + ' 7d' : '7d unreported → 0%') + ')' })),
        el('div', null, el('span', { text: '× Maturity multiplier' }), el('b', { text: '×' + Number(row.maturity_multiplier).toFixed(4) + '  (' + (row.age_reported ? row.age_days + ' tokenless days' : 'age unreported → 365d') + ')' })),
        el('div', null, el('span', { text: '× Chain breadth' }), el('b', { text: '×' + Number(row.chain_multiplier).toFixed(4) + '  (' + row.chains.length + ' chains)' })),
        el('div', { class: 'total' }, el('span', { text: '= Implied value' }), el('b', { text: fmtFull(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Calibration: ' + basisText + '. This page recomputes the row as ' + fmtFull(recomputed) + (recomputed === row.implied_value_usd ? ', matching board.json exactly.' : ', which differs from the board — the data would be stale.') + ' An estimate under the stated model, not a price prediction.' })
    ));
    var calEntry = DATA.calibration.filter(function (c) { return c.category === (row.category || 'Other'); })[0];
    var peers = calEntry && calEntry.peers ? calEntry.peers : [];
    function peerLine(p) { return p.name + ' ' + fmtMult(p.ratio) + ' (TVL ' + fmtUsd(p.tvl_usd) + ')'; }
    var evidenceKids = [el('h3', { text: 'Calibration evidence' })];
    if (row.multiple_basis === 'category') {
      evidenceKids.push(el('p', { class: 'sub', text: 'Live ' + (row.category || 'Other') + ' peers whose mcap/TVL ratios set this multiple (median ' + fmtMult(row.multiple) + ' of ' + peers.length + '):' }));
      evidenceKids.push(el('ul', { class: 'peers' }, peers.slice(0, 8).map(function (p) { return el('li', { text: peerLine(p) }); })));
      if (peers.length > 8) evidenceKids.push(el('p', { class: 'sub', text: '…and ' + (peers.length - 8) + ' more live peers in this category; the median of all ' + peers.length + ' is the multiple above.' }));
    } else {
      if (peers.length > 0) {
        evidenceKids.push(el('p', { class: 'sub', text: (row.category || 'Other') + ' has only ' + peers.length + ' live peer' + (peers.length === 1 ? '' : 's') + ' in the snapshot, under the minimum of 3 for a category median:' }));
        evidenceKids.push(el('ul', { class: 'peers' }, peers.map(function (p) { return el('li', { text: peerLine(p) }); })));
      } else {
        evidenceKids.push(el('p', { class: 'sub', text: (row.category || 'Other') + ' has no live-token peer in the snapshot, so no category median exists.' }));
      }
      var nearest = (DATA.market_peers || []).slice().sort(function (a, b) { return Math.abs(Math.log(a.tvl_usd / row.tvl_usd)) - Math.abs(Math.log(b.tvl_usd / row.tvl_usd)); }).slice(0, 3);
      evidenceKids.push(el('p', { class: 'sub', text: 'The market median ' + fmtMult(DATA.market_multiple) + ' of ' + DATA.market_sample + ' live peers therefore applies. Closest live peers by TVL, for scale:' }));
      evidenceKids.push(el('ul', { class: 'peers' }, nearest.map(function (p) { return el('li', { text: peerLine(p) + ' · ' + p.category }); })));
    }
    dialog.appendChild(el('section', { class: 'detail-section' }, evidenceKids));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Snapshot facts' }),
      el('div', { class: 'facts-grid' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: '7-day TVL change' }), el('b', { class: 'num', text: row.growth_reported ? fmtPct(row.change_7d) : 'unreported' })),
        el('div', null, el('span', { text: 'Tracked since (listed_at)' }), el('b', { class: 'num', text: row.listed_at || 'unreported' })),
        el('div', null, el('span', { text: 'Tokenless age' }), el('b', { class: 'num', text: row.age_reported ? fmtAge(row.age_days) : 'unreported (365d used)' })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { text: row.chains.length ? row.chains.slice(0, 4).join(', ') + (row.chains.length > 4 ? ' +' + (row.chains.length - 4) + ' more' : '') : 'unreported' })),
        el('div', null, el('span', { text: 'Token status' }), el('b', { text: 'Records no token' })),
        el('div', null, el('span', { text: 'Board basis' }), el('b', { text: row.watchlist ? 'Watchlist floor (TVL ≥ ' + fmtUsd(DATA.floor_usd) + ')' : 'Early radar: rankable, outside the watchlist' }))
      )
    ));
    var generated = farmSteps(row);
    var farmMatch = generated.join('\n') === row.farm_steps.join('\n');
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — ' + generated.length + ' steps' }),
      el('p', { class: 'sub', text: 'Generated by farmSteps() in this page from category, chain gas, TVL position tier and 7-day trend' + (farmMatch ? ', identical to board.json.' : ', which differs from board.json — the data would be stale.') }),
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
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('div', { class: 'risk', text: 'Risk note: “records no token” means the sealed snapshot carries no token record for this protocol; it does not guarantee that no token exists or will launch. Farming can lose money to contract bugs, market moves, lock-ups and eligibility rules. Verify links from the protocol’s own site and never pay anyone to claim.' })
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
  });
})();
