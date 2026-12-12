// Token Radar dashboard radar-5: renders window.RADAR into the board,
// live-token view and detail view. No network, no framework.
// Hash states: #detail=<slug>, #watch=1, #cat=, #chain=, #q=, #sort=, #view=live.
// The cover is evidence-first: 758 accounting strip, held-out odds
// validation strip, chips, then the board with Odds and Expected.
// impliedOf uses the row's own peer_multiple (category median when the
// category has n>=4 live peers, else the global median); expected is
// round(implied x rounded odds); farm economics and verdict strings
// are recomputed here with the same constants as lib/model.ts, so the
// page and board.json agree exactly.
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
  function moneyFull(n) {
    return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US');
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
  function mult(n) { return Number(n).toFixed(4); }
  function odds3(n) { return Number(n).toFixed(3); }

  function impliedOf(r) {
    var m = D.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d === null ? 0 : r.change_7d));
    var w = growth >= 0 ? m.growth_weight_up : m.growth_weight_down;
    var growthMult = 1 + (growth / 100) * w;
    var a = r.age_days === null ? m.unknown_age_days : r.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(a, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + Math.max(0, Math.min((r.chains || []).length - 1, m.breadth_max_chains)) * m.breadth_per_chain;
    return Math.max(1, Math.round(r.tvl_usd * r.peer_multiple * growthMult * maturity * breadth));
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
  function peerLabel(r) {
    if (r.peer_source === 'category') return 'Peer multiple ' + mult(r.peer_multiple) + ' (' + (r.category || 'category') + ' median, n=' + r.peer_count + ')';
    return 'Peer multiple ' + mult(r.peer_multiple) + ' (global median, n=' + r.peer_count + '; category has fewer than 4 live peers)';
  }

  // Farm economics: identical constants and strings to lib/model.ts.
  var FARM = D.farm_assumptions;
  function farmEconomics(r) {
    var share = FARM.position_usd / (FARM.farmer_tvl_fraction * r.tvl_usd + FARM.position_usd);
    var expectedAirdrop = r.expected_value_usd * share * FARM.distribution_fraction;
    var net = expectedAirdrop - FARM.gas_fees_usd;
    return {
      share: share,
      expected_airdrop_usd: Math.round(expectedAirdrop),
      net_usd: Math.round(net),
      net_per_hour_usd: Math.round(net / FARM.total_hours),
      verdict: net >= FARM.farm_net_usd ? 'farm' : net >= 0 ? 'watch' : 'skip'
    };
  }
  function verdictText(econ) {
    return 'Verdict: ' + econ.verdict + ' — net ' + moneyFull(econ.net_usd) + ' over ' + FARM.total_hours.toFixed(1) +
      ' h at the stated assumptions ($' + FARM.position_usd.toLocaleString('en-US') + ' for ' + FARM.hold_days + ' days, ' +
      Math.round(FARM.distribution_fraction * 100) + '% of expected value to farmers holding ' +
      Math.round(FARM.farmer_tvl_fraction * 100) + '% of TVL, $' + FARM.gas_fees_usd + ' gas/fees). Assumptions, not a promise.';
  }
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
  function riskFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Risk: collateral can be liquidated if prices fall fast, so keep a wide buffer.';
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Risk: impermanent loss can exceed fees when the pair price moves.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Risk: staked funds may be locked through an unbonding period.';
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) return 'Risk: vault strategy and smart-contract risk can cut principal.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Risk: funding can flip and margin positions can be liquidated.';
    if (c.indexOf('rwa') >= 0) return 'Risk: the issuer or redemption path may delay or block exit.';
    if (c.indexOf('prediction') >= 0) return 'Risk: market resolution can settle against your position.';
    if (c.indexOf('stable') >= 0) return 'Risk: a stable asset can depeg from its target price.';
    if (c.indexOf('insurance') >= 0) return 'Risk: cover may exclude the loss you expect it to pay.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('asset management') >= 0) return 'Risk: curator vaults concentrate risk in chosen strategies.';
    if (c.indexOf('chain') >= 0) return 'Risk: bridge or sequencer failure can trap funds temporarily.';
    return 'Risk: smart-contract risk applies; size the position accordingly.';
  }
  function stepText(t, cost, time) {
    var s = t + ' Cost: ' + cost + '. Time: ' + time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p), second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    var capital = capitalFor(p), hold = holdFor(p.age_days);
    var econ = farmEconomics(p);
    var secondAction = second === null
      ? 'Do one qualifying action on ' + p.name + ', such as a deposit, a swap, a vote or a claim, and keep the receipt.'
      : 'Repeat the position on ' + second + ' with half the capital, $' + Math.round(capital / 2) + ', so the farm covers two chains.';
    return [
      stepText('Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'under $3 of gas for the first transaction', '5 minutes'),
      stepText(actionFor(p, capital, chain) + ' ' + riskFor(p), '$' + capital + ' of capital and about $' + (capital >= 200 ? 8 : 4) + ' of gas', '15 minutes to set up'),
      stepText(secondAction, second === null ? 'about $2 of gas' : '$' + Math.round(capital / 2) + ' of capital and about $4 of gas', '15 minutes'),
      stepText('Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', 'about $2 of gas a week', '10 minutes a week'),
      stepText('Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'),
      stepText('Size check: a $' + FARM.position_usd.toLocaleString('en-US') + ' position for ' + FARM.hold_days + ' days is a ' + (econ.share * 100).toFixed(4) +
        '% pro-rata share if farmers hold ' + Math.round(FARM.farmer_tvl_fraction * 100) + '% of TVL; at ' +
        Math.round(FARM.distribution_fraction * 100) + '% of expected value distributed, expected airdrop is ' +
        moneyFull(econ.expected_airdrop_usd) + ' before $' + FARM.gas_fees_usd + ' gas/fees.',
        'nothing to compute; assumptions stated, not a promise', '2 minutes'),
      stepText("Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'),
      stepText('Write the wallet, the dates and every transaction in a farm log, then unwind in tranches and keep gas aside for the exit. ' + verdictText(econ),
        'nothing but the log, plus exit gas', '5 minutes to log, 1 day to exit')
    ];
  }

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
      else if (state.sort === 'expected') { av = a.expected_value_usd; bv = b.expected_value_usd; }
      else if (state.sort === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (state.sort === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (state.sort === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (state.sort === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return 1;
      if (av > bv) return -1;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  function renderStrips() {
    var a = D.accounting, o = D.odds_model;
    var reasons = a.excluded_reasons.slice(0, 4).map(function (x) { return esc(x.reason) + ' ' + x.count; }).join(', ');
    $('accounting').innerHTML = '<b>' + a.total + ' protocols accounted:</b> ' + a.ranked + ' ranked pre-token &middot; ' +
      a.live_token + ' live-token (records a token, set aside) &middot; ' + a.excluded + ' excluded (' + reasons + ', &hellip;) &middot; watchlist <b>' +
      a.watchlist_covered + '/' + a.watchlist + '</b>';
    $('validation').innerHTML = '<b>Odds model held-out:</b> AUC <b>' + odds3(o.auc) + '</b> &middot; Brier <b>' + odds3(o.brier) +
      '</b> vs base-rate ' + odds3(o.base_brier) + ' (' + o.folds + '-fold, ' + o.labelled + ' labelled: ' + o.live_labelled +
      ' live-token vs ' + o.pre_labelled + ' pre-token) &middot; expected = implied &times; odds';
  }
  function renderChips() {
    var boardCats = {};
    rows.forEach(function (r) { if (r.category) boardCats[r.category] = true; });
    var boardCatCount = (D.category_multiples || []).filter(function (c) { return boardCats[c.category]; }).length;
    $('chips').innerHTML =
      '<span class="chip">Snapshot <b>' + esc(D.as_of) + '</b></span>' +
      '<span class="chip">Watchlist <b>' + D.watchlist_size + '/' + D.watchlist_size + '</b></span>' +
      '<span class="chip">Board <b>' + D.board_size + ' rows</b></span>' +
      '<span class="chip">Global peer multiple <b>' + mult(D.peer_multiple) + ' (n=' + D.peer_count + ')</b></span>' +
      '<span class="chip">Category multiples <b>' + boardCatCount + '</b></span>' +
      '<span class="chip">Odds AUC <b>' + odds3(D.odds_model.auc) + '</b></span>';
  }
  function renderSpotlight() {
    var topExpected = rows.slice().sort(function (a, b) { return b.expected_value_usd - a.expected_value_usd; })[0];
    var cards = rows.slice(0, 2).map(function (r) {
      return '<article class="spot"><p class="rank">Rank ' + r.rank + ' (range ' + r.rank_best + '–' + r.rank_worst + ') &middot; peer ' + mult(r.peer_multiple) + '</p><h2>' + esc(r.name) + '</h2>' +
        '<p>' + esc(r.category || 'Other') + ' &middot; Implied <b>' + money(r.implied_value_usd) + '</b> (' + money(r.implied_low_usd) + '–' + money(r.implied_high_usd) +
        ') &middot; odds <b>' + odds3(r.token_odds) + '</b> &middot; expected <b>' + money(r.expected_value_usd) + '</b></p></article>';
    });
    cards.push('<article class="spot"><p class="rank">Top expected value &middot; rank ' + topExpected.rank + '</p><h2>' + esc(topExpected.name) + '</h2>' +
      '<p>' + esc(topExpected.category || 'Other') + ' &middot; Expected <b>' + money(topExpected.expected_value_usd) + '</b> = implied ' +
      money(topExpected.implied_value_usd) + ' &times; odds ' + odds3(topExpected.token_odds) + ' &middot; farm verdict <b>' +
      esc(topExpected.farm_economics.verdict) + '</b></p></article>');
    $('spotlight').innerHTML = cards.join('');
  }
  function renderModel() {
    var m = D.model, o = D.odds_model, a = D.accounting;
    var boardCats = {};
    rows.forEach(function (r) { if (r.category) boardCats[r.category] = true; });
    var cats = (D.category_multiples || []).filter(function (c) { return boardCats[c.category]; }).map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td>' + mult(c.multiple) + '</td><td>' + c.count + '</td><td>' + mult(c.p25) + '–' + mult(c.p75) + '</td></tr>';
    }).join('');
    var coefs = o.coefficients.map(function (c) {
      return '<tr><td>' + esc(c.feature) + '</td><td>' + c.coefficient.toFixed(3) + '</td></tr>';
    }).join('');
    var reasons = a.excluded_reasons.map(function (x) {
      return '<tr><td>' + esc(x.reason) + '</td><td>' + x.count + '</td></tr>';
    }).join('');
    $('model').innerHTML = '<div class="card"><div class="model-grid"><div>' +
      '<h2>How implied value is computed</h2>' +
      '<p>Live-token peers are priced by category: median market-cap / TVL of live protocols in the same category, used when <b>n&gt;=4</b> (ratios ' + m.ratio_low + '–' + m.ratio_high + '). Otherwise the global median <b>' + mult(D.peer_multiple) + ' (n=' + D.peer_count + ')</b> applies.</p>' +
      '<p style="margin-top:4px"><code>implied = round(TVL &times; category peer multiple &times; growth &times; maturity &times; breadth)</code></p>' +
      '<p style="margin-top:4px">Growth: 7d change clamped ' + m.growth_floor + '%..' + m.growth_cap + '%, up &times;' + m.growth_weight_up + ' / down &times;' + m.growth_weight_down + '. Maturity: ' + m.maturity_floor + ' + age/' + m.maturity_days + 'd &times;' + m.maturity_range + ' (unknown age = ' + m.unknown_age_days + 'd). Breadth: +' + (m.breadth_per_chain * 100) + '%/extra chain. Interval: p25–p75 multiples, same multipliers — interquartile range, not a price promise. Rank range: best = 1 + rows above the interval high, worst = rows at or above the interval low (interval rank range, not a bootstrap).</p>' +
      '<h2>Token odds model (fitted, held-out validated)</h2>' +
      '<p>Logistic regression fitted in code on this snapshot: <b>' + o.live_labelled + ' live-token</b> (market cap &gt; 0) vs <b>' + o.pre_labelled + ' board pre-token</b> = ' + o.labelled + ' labelled; base rate ' + odds3(o.base_rate) + '. Protocols recording a token id but no market cap are in neither class. Features: ' + o.features.join(', ') + ' (category base rate shrunk toward the global rate; unknown age imputed at ' + m.unknown_age_days + 'd). Deterministic gradient descent (800 iterations, L2 0.01, standardized features); ' + o.folds + '-fold cross-validation by slug hash, base rates refit inside each fold.</p>' +
      '<p style="margin-top:4px"><b>Held-out AUC ' + odds3(o.auc) + ' &middot; Brier ' + odds3(o.brier) + ' vs base-rate Brier ' + odds3(o.base_brier) + '.</b> Odds rounded to 3 decimals once; <code>expected = round(implied &times; odds)</code>. Odds estimate whether a token like the live ones exists — not whether or when one is issued.</p>' +
      '<h2>Pro-rata farm economics (stated assumptions)</h2>' +
      '<p>Reference: <b>$' + FARM.position_usd.toLocaleString('en-US') + ' for ' + FARM.hold_days + ' days</b>. Assumptions, labelled as such: <b>' + Math.round(FARM.distribution_fraction * 100) + '% of expected value distributed to farmers</b>, farmers together hold <b>' + Math.round(FARM.farmer_tvl_fraction * 100) + '% of TVL</b>, so share = ' + FARM.position_usd + ' / (' + FARM.farmer_tvl_fraction + ' &times; TVL + ' + FARM.position_usd + '). Expected airdrop = expected value &times; share &times; ' + FARM.distribution_fraction + ', minus <b>$' + FARM.gas_fees_usd + ' gas/fees</b>, over <b>' + FARM.total_hours.toFixed(1) + ' h</b> of work. Verdict: farm when net &gt;= $' + FARM.farm_net_usd + ', watch when net &gt;= $0, skip otherwise. Arithmetic under assumptions, never a promise.</p>' +
      '</div><div>' +
      '<table class="cat-table"><thead><tr><th>Category multiple (board, n&gt;=4)</th><th>Multiple</th><th>n</th><th>p25–p75</th></tr></thead><tbody>' + cats + '</tbody></table>' +
      '<p style="margin-top:3px;font-size:11.5px">Global p25–p75: ' + mult(D.peer_p25) + '–' + mult(D.peer_p75) + '.</p>' +
      '<table class="cat-table"><thead><tr><th>Odds coefficient (standardized)</th><th>Weight</th></tr></thead><tbody>' + coefs +
      '<tr><td>intercept</td><td>' + o.intercept.toFixed(3) + '</td></tr></tbody></table>' +
      '<table class="cat-table"><thead><tr><th>' + a.total + ' protocols accounted</th><th>Count</th></tr></thead><tbody>' +
      '<tr><td>Ranked pre-token board</td><td>' + a.ranked + '</td></tr>' +
      '<tr><td>Live-token (records a token)</td><td>' + a.live_token + '</td></tr>' +
      '<tr><td>Excluded pre-token</td><td>' + a.excluded + '</td></tr>' + reasons +
      '<tr><td><b>Total</b></td><td><b>' + a.total + '</b></td></tr></tbody></table>' +
      '<p style="margin-top:3px;font-size:11.5px">One primary exclusion reason per protocol (exchange prefix, then excluded category, then wrapped/staked name, then versioned name), so the buckets sum to ' + a.total + '. Watchlist ' + a.watchlist_covered + '/' + a.watchlist + ' on the board.</p>' +
      '</div></div></div>';
  }
  function renderSummary() {
    $('summary').textContent = (state.watch ? 'Watchlist only · ' : '') + 'Watchlist ' + D.watchlist_size + '/' + D.watchlist_size + ' · ' + D.board_size +
      ' rows · implied = TVL x category peer multiple (n>=4, else global ' + mult(D.peer_multiple) + ') x growth x maturity x breadth · expected = implied x odds (AUC ' + odds3(D.odds_model.auc) + ')';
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
    $('rows').innerHTML = list.map(function (r) {
      var g = r.change_7d === null ? '—' : pct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var range = r.rank <= 25 ? '<span class="range">range ' + r.rank_best + '–' + r.rank_worst + '</span>' : '';
      return '<tr data-slug="' + esc(r.slug) + '" class="' + (state.detail === r.slug ? 'sel' : '') + '">' +
        '<td class="num">' + r.rank + range + '</td>' +
        '<td><span class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' &middot; ' + esc((r.chains || []).slice(0, 2).join(', ') || 'one chain') + (watchSet[r.slug] ? ' &middot; watchlist' : '') + '</span></span></td>' +
        '<td class="hide-narrow">' + esc(r.category || 'Other') + '</td>' +
        '<td class="hide-narrow">' + esc((r.chains || []).slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num hide-narrow ' + gc + '">' + g + '</td>' +
        '<td class="num hide-narrow">' + age(r.age_days) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="num">' + odds3(r.token_odds) + '</td>' +
        '<td class="num"><b>' + money(r.expected_value_usd) + '</b></td></tr>';
    }).join('') || '<tr><td colspan="10">No protocol matches that filter. Clear the search or pick another category.</td></tr>';
    $('count').textContent = list.length + ' of ' + rows.length + ' rows shown. Select a row for its model breakdown, odds drivers and farm verdict.';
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
    var econ = farmEconomics(r);
    var steps = farmSteps(r);
    var bar = function (label, v, max) {
      return '<div class="bar-row"><span>' + label + '</span><div class="bar"><i style="width:' + Math.max(2, Math.round((v / max) * 100)) + '%"></i></div><b>' + v.toFixed(2) + '</b></div>';
    };
    box.innerHTML = '<div class="card" id="detail-card"><button class="close" type="button" id="close-detail">Close</button>' +
      '<p class="kicker">Rank ' + r.rank + ' of ' + rows.length + ' (interval rank range ' + r.rank_best + '–' + r.rank_worst + ')' + (watchSet[r.slug] ? ' &middot; <span class="badge">Watchlist</span>' : '') + '</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Other') + ' on ' + esc((r.chains || []).join(', ') || 'an unnamed chain') + ' &middot; listed ' + esc(r.listed_at || 'date unknown') + '</p>' +
      '<div class="detail-grid">' +
      '<div><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div><span>Implied value</span><b>' + money(r.implied_value_usd) + '</b></div>' +
      '<div><span>Expected value</span><b>' + money(r.expected_value_usd) + '</b></div>' +
      '<div><span>Token odds</span><b>' + odds3(r.token_odds) + '</b></div>' +
      '<div><span>Seven-day growth</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div><span>Age with no token</span><b>' + age(r.age_days) + '</b></div>' +
      '<div><span>Peer multiple</span><b>' + esc(peerLabel(r)) + '</b></div>' +
      '<div><span>Category base rate</span><b>' + odds3(r.category_base_rate) + '</b></div>' +
      '<div><span>Chains</span><b>' + (r.chains || []).length + '</b></div></div>' +
      '<p class="interval">Implied interval <b>' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + '</b> around ' + money(r.implied_value_usd) +
      ' (rank ' + r.rank + ', range ' + r.rank_best + '–' + r.rank_worst + '). The interval is the interquartile range (p25–p75) of comparable live-token multiples, not a price promise.</p>' +
      '<p class="oddsline">Token ' + esc(r.odds_drivers) + '. Expected value <b>' + money(r.expected_value_usd) + '</b> = implied ' + money(r.implied_value_usd) +
      ' &times; odds ' + odds3(r.token_odds) + ' (held-out AUC ' + odds3(D.odds_model.auc) + ', Brier ' + odds3(D.odds_model.brier) + ' vs base-rate ' + odds3(D.odds_model.base_brier) + ').</p>' +
      '<p class="oddsline">Pro-rata farm arithmetic: $' + FARM.position_usd.toLocaleString('en-US') + ' for ' + FARM.hold_days + ' days = <b>' + (econ.share * 100).toFixed(4) +
      '% share</b> if farmers hold ' + Math.round(FARM.farmer_tvl_fraction * 100) + '% of ' + money(r.tvl_usd) + ' TVL; expected airdrop = ' + money(r.expected_value_usd) +
      ' &times; share &times; ' + Math.round(FARM.distribution_fraction * 100) + '% distributed = <b>' + moneyFull(econ.expected_airdrop_usd) + '</b>; minus $' + FARM.gas_fees_usd +
      ' gas/fees = <b>net ' + moneyFull(econ.net_usd) + '</b> (' + moneyFull(econ.net_per_hour_usd) + '/h over ' + FARM.total_hours.toFixed(1) + ' h). <b>' + esc(verdictText(econ)) + '</b></p>' +
      '<div class="bars">' + bar('Growth multiplier', mm.growth, 1.8) + bar('Maturity multiplier', mm.maturity, 1.05) + bar('Breadth multiplier', mm.breadth, 1.15) + '</div>' +
      '<p class="sub" style="margin-top:6px">The page recomputes this row as ' + money(recomputed) + (agree ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price, and no token is promised.</p>' +
      '<h3 style="margin-top:10px">Farm plan &mdash; eight steps, costed verdict last</h3>' +
      '<ol class="steps">' + steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        return '<li><b>' + esc(at >= 0 ? s.slice(0, at) : s) + '</b><span class="cost">' + esc(at >= 0 ? s.slice(at + 1) : '') + '</span></li>';
      }).join('') + '</ol></div>';
    $('close-detail').addEventListener('click', function () { state.detail = null; writeHash(); render(); });
  }
  function render() {
    renderStrips(); renderChips(); renderSpotlight(); renderModel(); renderSummary(); renderControls();
    $('board').hidden = state.view !== 'board';
    $('live').hidden = state.view !== 'live';
    $('count').hidden = state.view !== 'board';
    $('summary').hidden = state.view !== 'board';
    $('tab-board').classList.toggle('on', state.view === 'board');
    $('tab-live').classList.toggle('on', state.view === 'live');
    renderBoard(); renderLive(); renderDetail();
    var a = D.accounting;
    $('foot').textContent = 'Snapshot ' + D.as_of + ' from DefiLlama. ' + a.total + ' protocols accounted: ' + a.ranked + ' ranked pre-token rows (the ' +
      D.watchlist_size + '-protocol watchlist plus ' + D.early_size + ' more), ' + a.live_token + ' live-token set aside, ' + a.excluded +
      ' excluded by rule. Implied value and odds are models, not promises; a protocol records no token, never that it has none.';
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
