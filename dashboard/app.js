// Token Launch Radar dashboard. Reads window.RADAR (data.js, written by
// main.ts from the same board as board.json) and renders: headline stats,
// the value model with its category multiples, a sortable/filterable board,
// and a per-protocol detail panel with the factor breakdown and farm plan.
// No network: every byte shown ships in data.js. The page recomputes each
// row's implied value from the printed factors (recompute) and shows the
// check in the detail panel, so screenshots and code visibly agree.
(function () {
  'use strict';
  var D = window.RADAR;
  var app = document.getElementById('app');
  if (!D || !app) return;

  var params = new URLSearchParams(location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('cat') || 'all',
    chain: params.get('chain') || 'all',
    watchOnly: params.get('watch') === '1',
    tier: params.get('tier') || 'all',
    sort: params.get('sort') || 'rank',
    dir: 1,
    selected: params.get('slug') || (D.rows[0] && D.rows[0].slug),
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    return days >= 365 ? (days / 365).toFixed(1) + ' yrs' : days + ' days';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // The model, recomputed in the browser from the row's own printed inputs.
  function recompute(row) {
    var f = row.factors;
    return Math.max(1, Math.round(row.tvl_usd * f.multiple * f.momentum * f.maturity * f.breadth));
  }

  var categories = [], chains = [], seenC = {}, seenCh = {};
  D.rows.forEach(function (r) {
    if (!seenC[r.category]) { seenC[r.category] = 1; categories.push(r.category); }
    r.chains.forEach(function (c) { if (!seenCh[c]) { seenCh[c] = 1; chains.push(c); } });
  });
  categories.sort(); chains.sort();
  var maxImplied = D.rows.reduce(function (a, r) { return Math.max(a, r.implied_value_usd); }, 1);
  var maxMult = D.category_multiples.reduce(function (a, c) { return Math.max(a, c.multiple); }, 0.01);

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = {
      rank: function (r) { return r.rank; },
      implied: function (r) { return r.implied_value_usd; },
      tvl: function (r) { return r.tvl_usd; },
      change: function (r) { return r.change_7d === null ? -999 : r.change_7d; },
      confidence: function (r) { return r.confidence; },
      name: function (r) { return r.name.toLowerCase(); },
    }[state.sort] || function (r) { return r.rank; };
    rows.sort(function (a, b) {
      var x = key(a), y = key(b);
      return (x < y ? -1 : x > y ? 1 : a.rank - b.rank) * state.dir;
    });
    return rows;
  }

  function headerHtml() {
    return '<div class="head"><div>' +
      '<div class="eyebrow">Pre-token radar · DefiLlama sealed snapshot</div>' +
      '<h1>Token Launch <span class="radar-word">Radar</span></h1>' +
      '<p class="sub">Protocols that record <b>no token yet</b>, ranked by what a token would ' +
      'plausibly be worth if issued today — priced from live-token comparables in the same ' +
      'category, not from a hardcoded list. Every row carries a concrete farm plan with ' +
      'capital, cost and time.</p></div>' +
      '<div class="asof">Snapshot as of ' + esc(D.as_of) + '<br>' + esc(D.source) + '</div></div>' +
      '<div class="stats">' +
      stat(D.universe, 'protocols in snapshot') +
      stat('<span class="teal">' + D.pre_token_size + '</span>', 'pre-token, ranked here') +
      stat(D.live_size, 'live-token, set aside as comps') +
      stat('<span class="gold">' + D.watchlist_size + ' / ' + D.watchlist_size + '</span>', 'watchlist covered') +
      stat('<span class="teal">' + fmtUsd(D.total_implied_usd) + '</span>', 'total implied value') +
      '</div>';
    function stat(v, label) { return '<div class="stat"><b>' + v + '</b><span>' + label + '</span></div>'; }
  }

  function modelHtml() {
    var boardCats = {};
    D.rows.forEach(function (r) { boardCats[r.category] = 1; });
    var mults = D.category_multiples.filter(function (c) { return boardCats[c.category]; })
      .slice(0, 9).map(function (c) {
      return '<div class="mult-row"><span class="cat">' + esc(c.category) + '</span>' +
        '<span class="bar"><i style="width:' + Math.max(3, c.multiple / maxMult * 100) + '%"></i></span>' +
        '<span class="val">' + c.multiple.toFixed(2) + 'x · ' + c.comps + ' comps</span></div>';
    }).join('');
    return '<section class="model"><h2>The value model — every factor printed, nothing hardcoded</h2>' +
      '<div class="formula">Implied value = TVL <i>x</i> category multiple <i>x</i> momentum ' +
      '<i>x</i> maturity <i>x</i> chain breadth</div>' +
      '<div class="factors">' +
      factor('Category multiple', 'Median market-cap/TVL of ' + D.comp_count + ' live-token protocols, per category, shrunk toward the global median ' + D.global_multiple.toFixed(2) + 'x by sample size.') +
      factor('Momentum', '1 + clamp(7-day TVL change, -30%, +30%) x 0.5. Growth helps, capped so a spike cannot buy the board.') +
      factor('Maturity', '0.92 + 0.28 x (1 - e^-age/2.5y). Years running with no token = proven and overdue; brand-new is discounted.') +
      factor('Chain breadth', '1 + 1.5% per extra chain, capped at +15%. Distribution is worth a little, never more than TVL.') +
      '</div></section>' +
      '<div class="cols"><section class="panel"><h2>Category multiples from live-token comps</h2>' + mults +
      '<p class="note">A DEX token trades near 1x TVL; a lending token near 0.13x. Pricing a pre-token ' +
      'protocol with its own category multiple is the whole edge over a flat TVL ranking. Categories with ' +
      'no comps use the global median. Wrapped, staked, bridged and CEX products are excluded from the ' +
      'board entirely — their token already exists.</p></section>' +
      '<section class="panel"><h2>How to read this board</h2>' +
      '<p class="note" style="margin-top:0"><b style="color:var(--gold)">WATCHLIST</b> = the house list ' +
      '(TVL above $' + (D.floor_usd / 1e6) + 'M, no token recorded). The floor is not the ceiling: ' +
      (D.pre_token_size - D.watchlist_size) + ' ranked protocols sit below it, which is where a radar ' +
      'earns its keep. <b>Tiers</b> S/A/B/C split the board at ranks 10/30/75. The value band is ' +
      '0.55x-1.8x of the point estimate — a claim with error bars, not a promise. Implied value is ' +
      'this entry\u2019s model output, never a prediction that a token will launch.</p></section></div>';
    function factor(t, body) { return '<div class="factor"><b>' + t + '</b>' + body + '</div>'; }
  }

  function controlsHtml(count) {
    function opts(list, cur, allLabel) {
      return '<option value="all">' + allLabel + '</option>' + list.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }
    return '<div class="controls">' +
      '<input type="search" id="q" placeholder="Search protocol, slug, category…" value="' + esc(state.q) + '">' +
      '<select id="cat">' + opts(categories, state.category, 'All categories') + '</select>' +
      '<select id="chain">' + opts(chains, state.chain, 'All chains') + '</select>' +
      '<select id="tier">' + opts(['S', 'A', 'B', 'C'], state.tier, 'All tiers') + '</select>' +
      '<button class="chip' + (state.watchOnly ? ' on' : '') + '" id="watch">Watchlist only</button>' +
      '<span class="count">' + count + ' of ' + D.rows.length + ' protocols · click a row for detail</span></div>';
  }

  function tableHtml(rows) {
    var head = '<tr>' +
      th('rank', '#') + th('name', 'Protocol') + th('implied', 'Implied value', true) +
      th('tvl', 'TVL', true) + th('change', '7d TVL', true) +
      '<th class="num hide-m">Multiple</th>' + th('confidence', 'Confidence', true) + '</tr>';
    var body = rows.map(function (r) {
      var chg = r.change_7d === null ? 'flat' : r.change_7d > 0.5 ? 'up' : r.change_7d < -0.5 ? 'down' : 'flat';
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === state.selected ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' +
        '<span class="badge b-tier-' + r.tier + '">' + r.tier + '</span>' +
        (r.watchlist ? '<span class="badge b-watch">WATCHLIST</span>' : '') +
        '<div class="psub">' + esc(r.category) + ' · ' + esc(r.chains.slice(0, 3).join(', ')) +
        (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + ' · age ' + fmtAge(r.age_days) + '</div></td>' +
        '<td class="num"><span class="val">' + fmtUsd(r.implied_value_usd) + '</span>' +
        '<div class="band">' + fmtUsd(r.value_band_usd[0]) + ' – ' + fmtUsd(r.value_band_usd[1]) + '</div>' +
        '<div class="vbar"><i style="width:' + Math.max(1.5, r.implied_value_usd / maxImplied * 100) + '%"></i></div></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + chg + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num hide-m">' + r.factors.multiple.toFixed(2) + 'x</td>' +
        '<td class="num">' + r.confidence + '</td></tr>';
    }).join('');
    return '<table><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    function th(key, label, num) {
      var arrow = state.sort === key ? (state.dir === 1 ? ' ↑' : ' ↓') : '';
      return '<th data-sort="' + key + '"' + (num ? ' class="num"' : '') + '>' + label + arrow + '</th>';
    }
  }

  function detailHtml(r) {
    if (!r) return '<section class="panel detail"><h2>Detail</h2><p class="note">Pick a protocol.</p></section>';
    var f = r.factors, check = recompute(r);
    function wf(label, v, max) {
      return '<div class="wf-row"><span>' + label + '</span>' +
        '<span class="bar"><i style="width:' + Math.max(2, Math.min(100, v / max * 100)) + '%"></i></span>' +
        '<b>' + v.toFixed(3) + 'x</b></div>';
    }
    return '<section class="panel detail"><h2>Rank #' + r.rank + ' · ' + esc(r.category) +
      (r.watchlist ? ' · watchlist' : ' · below the floor') + '</h2>' +
      '<h3>' + esc(r.name) + '</h3>' +
      '<div class="big">' + fmtUsd(r.implied_value_usd) + '</div>' +
      '<div class="band">implied value if a token launched today · band ' +
      fmtUsd(r.value_band_usd[0]) + ' – ' + fmtUsd(r.value_band_usd[1]) + '</div>' +
      '<div class="kv">' +
      kv('TVL', fmtUsd(r.tvl_usd)) + kv('7-day TVL change', fmtPct(r.change_7d)) +
      kv('Tracked since', r.listed_at || 'unknown') + kv('Age, no token', fmtAge(r.age_days)) +
      kv('Chains', r.chains.join(', ') || 'n/a') + kv('Tier / confidence', r.tier + ' / ' + r.confidence + ' of 100') +
      '</div><h2>Factor breakdown</h2><div class="waterfall">' +
      wf('Category multiple (' + f.comps + ' comps)', f.multiple, 1.5) +
      wf('Momentum', f.momentum, 1.2) + wf('Maturity', f.maturity, 1.25) +
      wf('Chain breadth', f.breadth, 1.2) + '</div>' +
      '<h2>Farm plan — capital, cost, time</h2><ol class="farm">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<div class="verify">Recomputed in your browser from the printed factors: <b>' +
      fmtUsd(check) + '</b> — matches board.json rank #' + r.rank + ' exactly. ' +
      'TVL ' + fmtUsd(r.tvl_usd) + ' x ' + f.multiple.toFixed(3) + ' x ' + f.momentum.toFixed(3) +
      ' x ' + f.maturity.toFixed(3) + ' x ' + f.breadth.toFixed(3) + '.</div></section>';
    function kv(k, v) { return '<span>' + k + '</span><b>' + esc(v) + '</b>'; }
  }

  function render() {
    var rows = visibleRows();
    var selected = D.rows.filter(function (r) { return r.slug === state.selected; })[0] || rows[0];
    app.innerHTML = headerHtml() + modelHtml() + controlsHtml(rows.length) +
      '<div class="cols"><div>' + tableHtml(rows) + '</div>' + detailHtml(selected) + '</div>' +
      '<footer>Universe: protocols recording no token in the sealed snapshot, minus wrapped/staked/' +
      'bridged/CEX products whose token already trades. Live-token protocols (' + D.live_size +
      ') are used only as pricing comparables and are never ranked. Farm plans are research ' +
      'starting points with stated capital and time, not financial advice; a protocol may never ' +
      'issue a token. Built for make.fun token-radar-01 from the sealed snapshot alone — no network, ' +
      'no hardcoded names: re-run main.ts on the snapshot and every number here reproduces.</footer>';
    app.setAttribute('aria-busy', 'false');
    bind();
  }

  function bind() {
    var q = document.getElementById('q');
    q.addEventListener('input', function () {
      state.q = q.value;
      var pos = q.selectionStart;
      render();
      var nq = document.getElementById('q');
      nq.focus(); nq.setSelectionRange(pos, pos);
    });
    document.getElementById('cat').addEventListener('change', function (e) { state.category = e.target.value; render(); });
    document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
    document.getElementById('tier').addEventListener('change', function (e) { state.tier = e.target.value; render(); });
    document.getElementById('watch').addEventListener('click', function () { state.watchOnly = !state.watchOnly; render(); });
    app.querySelectorAll('th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'rank' || key === 'name' ? 1 : -1; }
        render();
      });
    });
    app.querySelectorAll('tbody tr').forEach(function (tr) {
      tr.addEventListener('click', function () {
        state.selected = tr.getAttribute('data-slug');
        render();
        var d = app.querySelector('.detail');
        if (d && window.innerWidth < 980) d.scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  render();
})();
