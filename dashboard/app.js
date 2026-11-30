// Token Radar dashboard: renders window.RADAR into the board, the live-token
// view and one protocol's detail view. No network, no framework. The hash
// drives the view, so a screenshot can open a state directly:
//   #detail=<slug> opens that protocol, #view=live opens live tokens,
//   #cat=<category> filters the board to that category.
(function () {
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data.'; return; }
  var $ = function (id) { return document.getElementById(id); };
  var rows = D.rows, live = D.live;

  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function age(n) {
    if (n === null || n === undefined) return '—';
    if (n < 365) return n + 'd';
    return (n / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Header chips and model box.
  $('chips').innerHTML =
    '<span class="chip">Snapshot <b>' + esc(D.as_of) + '</b></span>' +
    '<span class="chip"><b>' + D.board_size + '</b> ranked rows</span>' +
    '<span class="chip"><b>' + D.watchlist_size + '</b> on the watchlist</span>' +
    '<span class="chip">Model <b>' + esc(D.model_version) + '</b></span>';
  var m = D.model;
  $('model').innerHTML = '<b>How the radar scores:</b> implied value = TVL × ' + m.base_multiple +
    ', times a growth multiplier (up: half weight, down: full weight, clamped ' + m.growth_floor + '% to ' + m.growth_cap +
    '%), times a maturity multiplier (' + m.maturity_floor + ' + age up to ' + m.maturity_days + ' days × ' + m.maturity_range +
    '), times a breadth multiplier (+' + (m.breadth_per_chain * 100) + '% per extra chain, capped at +' +
    (m.breadth_cap * 100) + '%). No protocol name is special-cased; every row is scored by the same formula. ' +
    'A protocol is listed as pre-token when its record carries no token — that record is not proof it has none.';
  $('foot').textContent = 'Source: ' + D.source + '. Snapshot as of ' + D.as_of +
    '; watchlist floor $' + D.floor_usd.toLocaleString() + '. Implied values are this entry\u2019s own claims, never make.fun\u2019s.';

  // Filter options.
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  function fill(sel, values, allLabel) {
    var h = '<option value="">' + allLabel + '</option>';
    Object.keys(values).sort().forEach(function (v) { h += '<option>' + esc(v) + '</option>'; });
    sel.innerHTML = h;
  }
  fill($('cat'), cats, 'All categories');
  fill($('chain'), chains, 'All chains');

  var state = { view: 'board', q: '', cat: '', chain: '', sort: 'implied', detail: null };

  function hash() {
    var out = [];
    if (state.view === 'live') out.push('view=live');
    if (state.cat) out.push('cat=' + encodeURIComponent(state.cat));
    if (state.detail) out.push('detail=' + encodeURIComponent(state.detail));
    return out.length ? '#' + out.join('&') : '#';
  }
  function readHash() {
    var h = location.hash.slice(1);
    h.split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv[0] === 'view' && kv[1] === 'live') state.view = 'live';
      if (kv[0] === 'cat') state.cat = decodeURIComponent(kv[1] || '');
      if (kv[0] === 'detail') state.detail = decodeURIComponent(kv[1] || '');
    });
    if (state.cat) $('cat').value = state.cat;
  }

  function filtered() {
    var q = state.q.toLowerCase();
    var list = rows.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = state.sort;
    list.sort(function (a, b) {
      if (by === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (by === 'growth') return (b.change_7d || 0) - (a.change_7d || 0);
      if (by === 'age') return (b.age_days || 0) - (a.age_days || 0);
      return a.rank - b.rank;
    });
    return list;
  }

  function renderBoard() {
    var list = filtered();
    var h = '';
    list.forEach(function (r) {
      var g = r.change_7d;
      h += '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b><br><span class="pill">' + esc(r.slug) + '</span>' +
        (r.on_watchlist ? ' <span class="watch">★ watchlist</span>' : '') + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + r.chains.slice(0, 3).map(esc).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + (g === null ? '' : g >= 0 ? 'up' : 'down') + '">' + pct(g) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td></tr>';
    });
    $('rows').innerHTML = h || '<tr><td colspan="8">No protocols match this filter.</td></tr>';
    $('count').textContent = 'Showing ' + list.length + ' of ' + rows.length + ' rows · snapshot ' + D.as_of + ' · floor $' + D.floor_usd.toLocaleString();
  }

  function renderLive() {
    var h = '';
    live.forEach(function (r) {
      h += '<tr><td><b>' + esc(r.name) + '</b><br><span class="pill">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + r.chains.slice(0, 3).map(esc).join(', ') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td></tr>';
    });
    $('live-rows').innerHTML = h;
  }

  function renderDetail() {
    var box = $('detail');
    if (!state.detail) { box.innerHTML = ''; return; }
    var r = null;
    rows.forEach(function (x) { if (x.slug === state.detail) r = x; });
    if (!r) { box.innerHTML = ''; return; }
    var base = Math.round(r.tvl_usd * D.model.base_multiple);
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    box.innerHTML = '<div class="card"><h2>#' + r.rank + ' ' + esc(r.name) + '</h2>' +
      '<p class="meta">' + esc(r.slug) + ' · ' + esc(r.category || 'no category') + ' · ' + r.chains.map(esc).join(', ') +
      (r.on_watchlist ? ' · <span class="watch">★ on the watchlist</span>' : '') + '</p>' +
      '<div class="grid">' +
      '<div class="stat"><span>Implied value</span><b>' + money(r.implied_value_usd) + '</b></div>' +
      '<div class="stat"><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div class="stat"><span>7-day growth</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div class="stat"><span>Age</span><b>' + age(r.age_days) + '</b></div></div>' +
      '<p><b>Model:</b> ' + money(r.tvl_usd) + ' × ' + D.model.base_multiple + ' = ' + money(base) +
      ' base, × ' + r.growth_multiplier + ' growth, × ' + r.maturity_multiplier + ' maturity, × ' +
      r.breadth_multiplier + ' breadth = <b>' + money(r.implied_value_usd) + '</b>.</p>' +
      '<p><b>Farm plan</b> — concrete steps, with what each costs and how long it takes:</p>' +
      '<ol class="steps">' + steps + '</ol></div>';
  }

  function render() {
    var isLive = state.view === 'live';
    $('tab-board').classList.toggle('on', !isLive);
    $('tab-live').classList.toggle('on', isLive);
    $('board').hidden = isLive;
    $('live').hidden = !isLive;
    $('count').hidden = isLive;
    if (isLive) renderLive(); else renderBoard();
    renderDetail();
  }

  $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; state.detail = null; history.replaceState(null, '', hash()); render(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  $('tab-board').addEventListener('click', function () { state.view = 'board'; state.detail = null; history.replaceState(null, '', hash()); render(); });
  $('tab-live').addEventListener('click', function () { state.view = 'live'; state.detail = null; history.replaceState(null, '', hash()); render(); });
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    state.detail = tr.getAttribute('data-slug');
    history.replaceState(null, '', hash());
    renderDetail();
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  readHash();
  render();
})();
