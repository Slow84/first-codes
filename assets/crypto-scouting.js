(function () {
  var MAX_CANDIDATES = 15;
  var POOL_CONCURRENCY = 4; // confirmed via direct testing the demo key handles 14-15 concurrent calls fine; keeping some headroom since the key is shared across all visitors

  // runs worker(item) over items with up to `concurrency` in flight at once,
  // calling onEach after every settled item and onDone once all are done
  function runPool(items, concurrency, worker, onEach, onDone) {
    var idx = 0, active = 0, doneCount = 0;
    if (!items.length) { onDone(); return; }
    function next() {
      if (idx >= items.length) {
        if (active === 0) onDone();
        return;
      }
      var item = items[idx++];
      active++;
      worker(item).catch(function () {}).then(function () {
        active--;
        doneCount++;
        if (onEach) onEach(doneCount, items.length);
        next();
      });
    }
    for (var c = 0; c < concurrency && c < items.length; c++) next();
  }

  // calls CoinGecko directly — see assets/crypto-market.js for why a
  // Worker-side proxy doesn't work here (CoinGecko 403s Cloudflare's IPs).
  // demo key is fine to ship client-side — see assets/crypto-market.js.
  var CG_DEMO_KEY = 'CG-FMfLVSBE5qcpYQ2R9RYTVogy';
  function cgUrl(path) {
    var sep = path.indexOf('?') === -1 ? '?' : '&';
    return 'https://api.coingecko.com' + path + sep + 'x_cg_demo_api_key=' + CG_DEMO_KEY;
  }

  // 직접 조사해서 채워넣는 수동 메모입니다. coingecko 코인 id를 key로 쓰세요.
  // 예: 'ethereum': '2014년 ICO, a16z 등 다수 VC 투자. 재단 재무 매우 안정적.'
  var INVESTOR_NOTES = {
    // 'some-coin-id': '메모 내용'
  };

  function escapeHtml(s) {
    var div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // 따옴표도 바꿔야 href="..." 안에 넣어도 안전함
  }

  // 바깥에서 받은 주소는 http(s)로 시작할 때만 씀 (javascript: 같은 주소를 막음)
  function safeUrl(u) {
    return /^https?:\/\//i.test(u || '') ? escapeHtml(u) : '';
  }

  function fmtNum(n) {
    if (n == null) return '-';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return String(n);
  }

  function fmtUsdAgg(n) {
    if (n == null) return '-';
    var neg = n < 0; n = Math.abs(n);
    var s;
    if (n >= 1e9) s = (n / 1e9).toFixed(2) + 'B';
    else if (n >= 1e6) s = (n / 1e6).toFixed(1) + 'M';
    else if (n >= 1e3) s = (n / 1e3).toFixed(1) + 'K';
    else s = Math.round(n).toLocaleString();
    return (neg ? '-$' : '$') + s;
  }

  function fmtUsdPrice(n) {
    if (n == null) return '-';
    var digits = n < 1 ? 4 : 2;
    return '$' + n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  var table = document.getElementById('candidateTable');
  var tbody = document.getElementById('candidateBody');
  var loadingMsg = document.getElementById('loadingMsg');
  if (!table || !tbody) return;

  var candidates = [];
  var sortKey = 'market_cap_rank';
  var sortDir = 1; // 1 = ascending, -1 = descending

  function cellValue(c, key) {
    switch (key) {
      case 'name': return (c.name || '').toLowerCase();
      case 'current_price': return c.current_price || 0;
      case 'price_change_percentage_24h': return c.price_change_percentage_24h || 0;
      case 'market_cap': return c.market_cap || 0;
      case 'market_cap_rank': return c.market_cap_rank || 0;
      case 'ath_change_percentage': return c.ath_change_percentage || 0;
      // undated coins sort last regardless of direction — a missing launch
      // date isn't meaningfully "oldest" or "newest"
      case 'genesis_date': return c.genesis_date ? new Date(c.genesis_date).getTime() : (sortDir === 1 ? Infinity : -Infinity);
      case 'total_volume': return c.total_volume || 0;
      case 'exchanges': return c.exchanges == null ? -1 : c.exchanges;
      case 'devScore': return c.devScore == null ? -1 : c.devScore;
      default: return 0;
    }
  }

  function fmtPct24h(n) {
    if (n == null) return '-';
    var cls = n >= 0 ? 'up' : 'down';
    var sign = n >= 0 ? '+' : '';
    return '<span class="rank-change ' + cls + '">' + sign + n.toFixed(1) + '%</span>';
  }

  function fmtGenesisDate(s) {
    if (!s) return '<span class="cell-muted">정보없음</span>';
    return escapeHtml(s);
  }

  function renderRow(c) {
    return '<tr>' +
      '<td><a class="coin-cell coin-link" href="https://www.coingecko.com/en/coins/' + encodeURIComponent(c.id) + '" target="_blank" rel="noopener">' +
        '<img src="' + safeUrl(c.image) + '" alt="" loading="lazy">' +
        '<strong>' + escapeHtml(c.name) + '</strong><span>' + escapeHtml(c.symbol.toUpperCase()) + '</span>' +
      '</a></td>' +
      '<td>' + fmtUsdPrice(c.current_price) + '</td>' +
      '<td>' + fmtPct24h(c.price_change_percentage_24h) + '</td>' +
      '<td>' + fmtUsdAgg(c.market_cap) + '</td>' +
      '<td>#' + (c.market_cap_rank || '-') + '</td>' +
      '<td class="cell-warn">' + (c.ath_change_percentage != null ? c.ath_change_percentage.toFixed(1) + '%' : '-') + '</td>' +
      '<td>' + fmtGenesisDate(c.genesis_date) + '</td>' +
      '<td>' + fmtUsdAgg(c.total_volume) + '</td>' +
      '<td class="cell-muted">' + (c.exchanges != null ? c.exchanges : (c.detailsLoaded ? '정보없음' : '준비중')) + '</td>' +
      '<td>' + (c.devScore != null ? fmtNum(c.devScore) : '<span class="cell-muted">' + (c.detailsLoaded ? '정보없음' : '불러오는 중') + '</span>') + '</td>' +
      '<td>' + (INVESTOR_NOTES[c.id] ? escapeHtml(INVESTOR_NOTES[c.id]) : '<span class="cell-muted">조사 필요</span>') + '</td>' +
      '</tr>';
  }

  // 빈 결과("조건에 맞는 코인 없음") 메시지를 보여주거나 치운다.
  var emptyMsgEl = null;
  function updateEmptyState(visibleCount) {
    if (visibleCount === 0) {
      table.style.display = 'none';
      if (!emptyMsgEl) {
        emptyMsgEl = document.createElement('p');
        emptyMsgEl.className = 'loading-note';
        emptyMsgEl.textContent = failedPages ? '불러온 자료에서 조건에 맞는 코인을 찾지 못했어요.' : '지금은 조건에 맞는 코인이 없어요.';
        table.insertAdjacentElement('afterend', emptyMsgEl);
      }
    } else {
      table.style.display = '';
      if (emptyMsgEl) { emptyMsgEl.remove(); emptyMsgEl = null; }
    }
  }

  function render() {
    var visible = candidates;
    var sorted = visible.slice().sort(function (a, b) {
      var av = cellValue(a, sortKey), bv = cellValue(b, sortKey);
      if (av < bv) return -1 * sortDir;
      if (av > bv) return 1 * sortDir;
      return 0;
    });
    tbody.innerHTML = sorted.map(renderRow).join('');
    updateEmptyState(visible.length);

    table.querySelectorAll('th').forEach(function (th) {
      var key = th.getAttribute('data-sort');
      th.classList.toggle('sorted', key === sortKey);
      var arrow = th.querySelector('.sort-arrow');
      if (arrow) arrow.remove();
      if (key === sortKey) {
        th.insertAdjacentHTML('beforeend', '<span class="sort-arrow">' + (sortDir === 1 ? '▲' : '▼') + '</span>');
      }
    });
  }

  table.querySelectorAll('th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (sortKey === key) sortDir = -sortDir;
      else { sortKey = key; sortDir = 1; }
      render();
    });
  });

  // ---- 개발지수: CoinGecko가 2026-08-28부로 developer_data(별점/커밋수 등)를
  // API에서 완전히 없애버려서(공식 changelog 확인, 대체 엔드포인트 없음),
  // 코인 상세정보에 남아있는 links.repos_url.github(깃허브 저장소 주소)로
  // 깃허브 공개 API를 직접 불러서 "최근 4주 커밋 수"를 우리가 계산한다.
  // 깃허브 API는 CORS가 열려있고(Access-Control-Allow-Origin: *) 비로그인
  // 60회/시간 한도가 "호출하는 쪽 IP" 기준이라 방문자마다 자기 몫을 쓰는
  // 거라, CoinGecko 데모키처럼 전체 방문자가 한도를 같이 쓰는 위험이 없다
  // — 그래서 Worker를 거치지 않고 여기서 바로 호출한다.
  function ghUrl(path) { return 'https://api.github.com' + path; }

  // url 하나에서 "owner/repo"를 뽑아낸다. 경로가 한 단계뿐인 조직 전체
  // 링크(예: github.com/skalenetwork)는 실제 저장소가 아니라 null을 반환.
  function parseOwnerRepo(url) {
    try {
      var u = new URL(url);
      if (u.hostname !== 'github.com' && u.hostname !== 'www.github.com') return null;
      var parts = u.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      return { owner: parts[0], repo: parts[1].replace(/\.git$/, '') };
    } catch (e) { return null; }
  }

  // CoinGecko가 저장소 대신 "조직" 링크만 줄 때(실제로 흔함 — 샘플 8개 중
  // 5개) 그 조직의 대표 저장소를 추정한다: fork·archived·".github"(메타
  // 저장소) 제외하고 스타 많은 순으로 1개를 고른다. 추정이라 100% 정확하진
  // 않지만, 실제 코인들로 확인했을 때 엉뚱한 포크나 메타 저장소를 걸러내는
  // 효과가 있었다(2026-10-07 직접 검증 — 샘플 기준 커버리지 25%→75%).
  function guessOrgRepo(org) {
    return fetch(ghUrl('/orgs/' + org + '/repos?sort=full_name&per_page=100'))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (repos) {
        if (!Array.isArray(repos)) return null;
        var picks = repos.filter(function (r) { return !r.fork && !r.archived && r.name !== '.github'; });
        if (!picks.length) return null;
        picks.sort(function (a, b) { return b.stargazers_count - a.stargazers_count; });
        return { owner: org, repo: picks[0].name };
      })
      .catch(function () { return null; });
  }

  // githubUrls(링크 배열)에서 실제로 커밋 수를 조회할 owner/repo 하나를 정한다.
  function resolveGithubRepo(githubUrls) {
    if (!Array.isArray(githubUrls)) return Promise.resolve(null);
    for (var i = 0; i < githubUrls.length; i++) {
      var direct = parseOwnerRepo(githubUrls[i]);
      if (direct) return Promise.resolve(direct);
    }
    var firstOrg = null;
    for (var j = 0; j < githubUrls.length; j++) {
      try {
        var parts = new URL(githubUrls[j]).pathname.split('/').filter(Boolean);
        if (parts.length === 1) { firstOrg = parts[0]; break; }
      } catch (e) {}
    }
    return firstOrg ? guessOrgRepo(firstOrg) : Promise.resolve(null);
  }

  // 깃허브 저장소 통계는 아직 집계가 안 끝났으면 202(계산 중)를 주는데
  // 실제로 꽤 자주 발생한다(직접 재현 확인) — 에러가 아니라 "아직 모름"
  // 으로 보고 정보없음 처리한다(재시도는 다음 페이지 방문 때 자연히 됨).
  function fetchCommits4w(owner, repo) {
    return fetch(ghUrl('/repos/' + owner + '/' + repo + '/stats/commit_activity'))
      .then(function (r) { return (r.status === 202 || !r.ok) ? null : r.json(); })
      .then(function (weeks) {
        if (!Array.isArray(weeks) || !weeks.length) return null;
        return weeks.slice(-4).reduce(function (sum, w) { return sum + (w.total || 0); }, 0);
      })
      .catch(function () { return null; });
  }

  function fetchDevScore(githubUrls) {
    return resolveGithubRepo(githubUrls)
      .then(function (repo) { return repo ? fetchCommits4w(repo.owner, repo.repo) : null; })
      .catch(function () { return null; });
  }

  function fetchDetails() {
    runPool(candidates, POOL_CONCURRENCY, function (c) {
      return fetch(cgUrl('/api/v3/coins/' + c.id + '?localization=false&tickers=true&market_data=false&sparkline=false'))
        .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (detail) {
          c.genesis_date = detail.genesis_date || null;
          var markets = (detail.tickers || []).map(function (t) { return t.market && t.market.identifier; }).filter(Boolean);
          c.exchanges = Array.isArray(detail.tickers) ? new Set(markets).size : null;
          var githubUrls = detail.links && detail.links.repos_url && detail.links.repos_url.github;
          return fetchDevScore(githubUrls).then(function (score) { c.devScore = score; });
        })
        .then(function () { c.detailsLoaded = true; })
        .catch(function () { c.genesis_date = null; c.exchanges = null; c.devScore = null; c.detailsLoaded = true; });
    }, function () { render(); }, function () {});
  }

  // scan market-cap rank 500-4000 instead of the top 250 — coins that
  // famous already aren't really "hidden gems." 250-per-page, so that's
  // pages 3 through 16 (rank 501-4000).
  var START_PAGE = 3, END_PAGE = 16;
  var allCoins = [];
  var failedPages = 0;

  function fetchPages() {
    var pages = [];
    for (var p = START_PAGE; p <= END_PAGE; p++) pages.push(p);
    runPool(pages, POOL_CONCURRENCY, function (page) {
      return fetch(cgUrl('/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=' + page + '&sparkline=false'))
        .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (coins) {
          if (!Array.isArray(coins)) throw new Error();
          allCoins = allCoins.concat(coins);
        })
        .catch(function () { failedPages++; });
    }, function (done, total) {
      if (loadingMsg) loadingMsg.textContent = '시가총액 501~4000위 코인을 불러오는 중... (' + done + '/' + total + ')';
    }, finishLoading);
  }

  function finishLoading() {
    candidates = allCoins
      .filter(function (c) { return typeof c.ath_change_percentage === 'number' && c.ath_change_percentage <= -90; })
      .slice(0, MAX_CANDIDATES)
      .map(function (c) {
        c.exchanges = null;
        c.devScore = null;
        c.genesis_date = null;
        c.detailsLoaded = false;
        return c;
      });

    if (failedPages && loadingMsg) {
      loadingMsg.textContent = '목록 ' + failedPages + '개를 불러오지 못했어요. 새로고침해주세요.';
      if (failedPages === END_PAGE - START_PAGE + 1) return;
    } else if (loadingMsg) loadingMsg.remove();
    table.style.display = '';
    render();
    if (candidates.length) fetchDetails();
  }

  fetchPages();
})();
