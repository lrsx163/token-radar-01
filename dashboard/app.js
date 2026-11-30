// Token Radar dashboard, radar-3: renders window.RADAR into the board, the
// live-token view and one protocol's detail view. No network, no framework.
// The hash drives the view, so a screenshot can open a state directly:
//   #detail=<slug> opens that protocol, #view=live opens live tokens,
//   #cat=<category> filters the board, #q=<text> searches it.
// The farm plan and the implied value are recomputed here from the same
// figures main.ts used, so the page, board.json and the code agree: if a
// row's recomputed value ever differed, the detail view says so in plain
// words instead of hiding it.
(function () {
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data.'; return; }
  var $ = function (id) { return document.getElementById(id); };
  var rows = D.rows, live = D.live;
  var watchSet = {};
  rows.forEach(function (r) { if (r.watchlist) watchSet[r.slug] = true; });

  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function age(n) {
    if (n === null || n === undefined) return 'unknown';
    if (n >= 365) return (n / 365).toFixed(1) + 'y';
    return n + 'd';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // The model in one function: peer multiple x TVL, growth (up at 0.6, down
  // at 1.0), maturity from age, breadth from chain count. Same arithmetic
  // as lib/model.ts impliedValue, with the same constants from D.model.
  function impliedOf(r) {
    var m = D.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d === null ? 0 : r.change_7d));
    var w = growth >= 0 ? m.growth_weight_up : m.growth_weight_down;
    var growthMult = 1 + (growth / 100) * w;
    var a = r.age_days === null ? m.unknown_age_days : r.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(a, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + Math.max(0, Math.min((r.chains || []).length - 1, m.breadth_max_chains)) * m.breadth_per_chain;
    return Math.max(1, Math.round(r.tvl_usd * D.peer_multiple * growthMult * maturity * breadth));
  }
  function multipliers(r) {
    var m = D.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d === null ? 0 : r.change_7d));
    var w = growth >= 0 ? m.growth_weight_up : m.growth_weight_down;
    var a = r.age_days === null ? m.unknown_age_days : r.age_days;
    return {
      growth: 1 + (growth / 100) * w,
      maturity: m.maturity_floor + (Math.min(Math.max(a, 0), m.maturity_days) / m.maturity_days) * m.maturity_range,
      breadth: 1 + Math.max(0, Math.min((r.chains || []).length - 1, m.breadth_max_chains)) * m.breadth_per_chain
    };
  }

  // Farm plan: the same derivation board.json carries. Category, chains,
  // TVL and age decide the action, the capital, the hold and every cost
  // and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) { if (p.tvl_usd >= 1e9) return 200; if (p.tvl_usd >= 1e8) return 100; return 50; }
  function holdFor(a) { if (a === null || a === undefined) return 45; if (a < 180) return 60; if (a < 365) return 45; return 30; }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('asset management') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return "Provide $" + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'Deposit $' + capital + " into " + name + "'s highest-TVL vault on " + chain + ' and keep the shares.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + ', then leave it to settle.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('chain') >= 0) return 'Use $' + capital + ' in ' + name + "'s own app on " + chain + ' and keep the position open.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(t, cost, time) {
    var s = t + ' Cost: ' + cost + '. Time: ' + time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p), second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    var capital = capitalFor(p), hold = holdFor(p.age_days);
    var secondAction = second === null
      ? 'Do one qualifying action on ' + p.name + ', such as a deposit, a swap, a vote or a claim, and keep the receipt.'
      : 'Repeat the position on ' + second + ' with half the capital, $' + Math.round(capital / 2) + ', so the farm covers two chains.';
    return [
      stepText('Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'under $3 of gas for the first transaction', '5 minutes'),
      stepText(actionFor(p, capital, chain), '$' + capital + ' of capital and about $' + (capital >= 200 ? 8 : 4) + ' of gas', '15 minutes to set up'),
      stepText(secondAction, second === null ? 'about $2 of gas' : '$' + Math.round(capital / 2) + ' of capital and about $4 of gas', '15 minutes'),
      stepText('Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', 'about $2 of gas a week', '10 minutes a week'),
      stepText('Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'),
      stepText("Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'),
      stepText('Write the wallet, the dates and every transaction in a farm log, then unwind in tranches and keep gas aside for the exit.', 'nothing but the log, plus exit gas', '5 minutes to log, 1 day to exit')
    ];
  }

  // State from the hash, so each screenshot is a plain URL state.
  var state = { view: 'board', q: '', cat: 'all', chain: 'all', sort: 'implied', watch: false, detail: null };
  function readHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('view')) state.view = h.get('view');
    if (h.get('q') !== null) state.q = h.get('q');
    if (h.get('cat')) state.cat = h.get('cat');
    if (h.get('chain')) state.chain = h.get('chain');
    if (h.get('sort')) state.sort = h.get('sort');
    if (h.get('watch') === '1') state.watch = true;
    if (h.get('detail')) state.detail = h.get('detail');
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.view !== 'board') h.set('view', state.view);
    if (state.q) h.set('q', state.q);
    if (state.cat !== 'all') h.set('cat', state.cat);
    if (state.chain !== 'all') h.set('chain', state.chain);
    if (state.sort !== 'implied') h.set('sort', state.sort);
    if (state.watch) h.set('watch', '1');
    if (state.detail) h.set('detail', state.detail);
    var s = h.toString();
    history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return rows.filter(function (r) {
      if (state.watch && !watchSet[r.slug]) return false;
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sorted(list) {
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (state.sort === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (state.sort === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (state.sort === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (state.sort === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return 1;
      if (av > bv) return -1;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  function renderChips() {
    $('chips').innerHTML =
      '<span class="chip">Snapshot <b>' + esc(D.as_of) + '</b></span>' +
      '<span class="chip">Watchlist <b>' + D.watchlist_size + ' / ' + D.watchlist_size + '</b></span>' +
      '<span class="chip">Board <b>' + D.board_size + ' rows</b></span>' +
      '<span class="chip">Peer multiple <b>' + D.peer_multiple + '</b></span>';
  }
  function renderSpotlight() {
    $('spotlight').innerHTML = rows.slice(0, 3).map(function (r, i) {
      return '<article class="spot"><p class="rank">Rank ' + r.rank + '</p><h2>' + esc(r.name) + '</h2>' +
        '<p>' + esc(r.category || 'Other') + ' &middot; ' + esc((r.chains || []).slice(0, 2).join(', ') || 'one chain') + '</p>' +
        '<p>Implied value <b>' + money(r.implied_value_usd) + '</b> on ' + money(r.tvl_usd) + ' TVL</p></article>';
    }).join('');
  }
  function renderModel() {
    var m = D.model;
    $('model').innerHTML = '<div class="card"><h2>How implied value is computed</h2>' +
      '<p style="margin-top:6px">The peer multiple is the median market-cap / TVL ratio of the ' + D.peer_count +
      ' live-token protocols in this snapshot whose ratio sits between ' + m.ratio_low + ' and ' + m.ratio_high +
      ': <b>' + D.peer_multiple + '</b>. Every pre-token protocol is then priced off that market price, not a guessed multiple.</p>' +
      '<p style="margin-top:8px"><code>implied = round( TVL &times; ' + D.peer_multiple + ' &times; growth &times; maturity &times; breadth )</code></p>' +
      '<p style="margin-top:8px">Growth is the 7-day TVL change clamped to ' + m.growth_floor + '%..' + m.growth_cap +
      '%, weighted ' + m.growth_weight_up + ' on the upside and ' + m.growth_weight_down + ' on the downside. Maturity is ' + m.maturity_floor +
      ' + age up to ' + m.maturity_days + ' days &times; ' + m.maturity_range + '; an unknown age uses ' + m.unknown_age_days +
      ' days. Breadth adds ' + (m.breadth_per_chain * 100) + '% per extra chain, up to ' + m.breadth_max_chains + '. ' +
      'Bridged, staked and wrapped products, exchanges and versioned pools are excluded from the board entirely: they are not launches. ' +
      'The live-token protocols are set aside with their market caps shown, never mixed into the ranking.</p></div>';
  }
  function renderControls() {
    var cats = Array.from(new Set(rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(rows.flatMap(function (r) { return r.chains || []; }))).sort();
    $('cat').innerHTML = '<option value="all">All categories</option>' + cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === state.cat ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    $('chain').innerHTML = '<option value="all">All chains</option>' + chains.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    $('q').value = state.q;
    $('sort').value = state.sort;
    $('watch-only').checked = state.watch;
  }
  function renderBoard() {
    var list = sorted(filtered());
    var max = (list[0] && list[0].implied_value_usd) || 1;
    $('rows').innerHTML = list.map(function (r) {
      var g = r.change_7d === null ? '—' : pct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.detail === r.slug ? 'sel' : '') + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' &middot; ' + esc((r.chains || []).slice(0, 2).join(', ') || 'one chain') + (watchSet[r.slug] ? ' &middot; watchlist' : '') + '</span></span></td>' +
        '<td>' + esc(r.category || 'Other') + '</td>' +
        '<td>' + esc((r.chains || []).slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + gc + '">' + g + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td></tr>';
    }).join('') || '<tr><td colspan="8">No protocol matches that filter. Clear the search or pick another category.</td></tr>';
    $('count').textContent = list.length + ' of ' + rows.length + ' rows shown. Select a row for its model breakdown and farm plan.';
    document.querySelectorAll('#rows tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.detail = tr.getAttribute('data-slug'); writeHash(); render(); });
    });
  }
  function renderLive() {
    $('live-rows').innerHTML = live.map(function (r) {
      return '<tr><td><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' &middot; ' + esc((r.chains || []).slice(0, 2).join(', ') || 'one chain') + '</span></span></td>' +
        '<td>' + esc(r.category || 'Other') + '</td><td>' + esc((r.chains || []).slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg') + '">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
  }
  function renderDetail() {
    var box = $('detail');
    if (!state.detail) { box.innerHTML = ''; return; }
    var r = rows.filter(function (x) { return x.slug === state.detail; })[0];
    if (!r) { box.innerHTML = ''; return; }
    var mm = multipliers(r);
    var recomputed = impliedOf(r);
    var agree = recomputed === r.implied_value_usd;
    var steps = farmSteps(r);
    var bar = function (label, v, max) {
      return '<div class="bar-row"><span>' + label + '</span><div class="bar"><i style="width:' + Math.max(2, Math.round((v / max) * 100)) + '%"></i></div><b>' + v.toFixed(2) + '</b></div>';
    };
    box.innerHTML = '<div class="card"><button class="close" type="button" id="close-detail">Close</button>' +
      '<p class="kicker">Rank ' + r.rank + ' of ' + rows.length + (watchSet[r.slug] ? ' &middot; <span class="badge">Watchlist</span>' : '') + '</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Other') + ' on ' + esc((r.chains || []).join(', ') || 'an unnamed chain') + ' &middot; listed ' + esc(r.listed_at || 'date unknown') + '</p>' +
      '<div class="detail-grid">' +
      '<div><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div><span>Implied value</span><b>' + money(r.implied_value_usd) + '</b></div>' +
      '<div><span>Seven-day growth</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div><span>Age with no token</span><b>' + age(r.age_days) + '</b></div>' +
      '<div><span>Peer multiple</span><b>' + D.peer_multiple + '</b></div>' +
      '<div><span>Chains</span><b>' + (r.chains || []).length + '</b></div></div>' +
      '<div class="bars">' + bar('Growth multiplier', mm.growth, 1.8) + bar('Maturity multiplier', mm.maturity, 1.05) + bar('Breadth multiplier', mm.breadth, 1.15) + '</div>' +
      '<p class="sub" style="margin-top:10px">The page recomputes this row as ' + money(recomputed) + (agree ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price, and no token is promised.</p>' +
      '<h3 style="margin-top:18px">Farm plan &mdash; seven steps</h3>' +
      '<ol class="steps">' + steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        return '<li><b>' + esc(at >= 0 ? s.slice(0, at) : s) + '</b><span class="cost">' + esc(at >= 0 ? s.slice(at + 1) : '') + '</span></li>';
      }).join('') + '</ol></div>';
    $('close-detail').addEventListener('click', function () { state.detail = null; writeHash(); render(); });
  }
  function render() {
    renderChips(); renderSpotlight(); renderModel(); renderControls();
    $('board').hidden = state.view !== 'board';
    $('live').hidden = state.view !== 'live';
    $('count').hidden = state.view !== 'board';
    $('tab-board').classList.toggle('on', state.view === 'board');
    $('tab-live').classList.toggle('on', state.view === 'live');
    renderBoard(); renderLive(); renderDetail();
    $('foot').textContent = 'Snapshot ' + D.as_of + ' from DefiLlama. ' + D.board_size + ' clean pre-token rows: the ' + D.watchlist_size +
      '-protocol watchlist plus ' + D.early_size + ' more below and above the $' + Math.round(D.floor_usd / 1e6) +
      'M floor. ' + D.live_size + ' live-token protocols are set aside. Implied value is a model, not a promise; a protocol records no token, never that it has none.';
  }

  readHash();
  render();
  $('tab-board').addEventListener('click', function () { state.view = 'board'; writeHash(); render(); });
  $('tab-live').addEventListener('click', function () { state.view = 'live'; writeHash(); render(); });
  $('watch-only').addEventListener('change', function (e) { state.watch = e.target.checked; writeHash(); render(); });
  $('q').addEventListener('input', function (e) { state.q = e.target.value; writeHash(); renderBoard(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; writeHash(); render(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); render(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; writeHash(); render(); });
})();
