(function () {
  var table = document.getElementById('eventTable');
  var tbody = document.getElementById('eventBody');
  var loadingMsg = document.getElementById('loadingMsg');
  var thresholdInput = document.getElementById('thresholdInput');
  var updatedNote = document.getElementById('updatedNote');
  var hourChart = document.getElementById('hourChart');
  if (!table || !tbody) return;

  function escapeHtml(s) {
    var div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // 따옴표도 바꿔야 href="..." 안에 넣어도 안전함
  }

  function fmtKrw(n) {
    if (n == null) return '-';
    return Math.round(n).toLocaleString() + '원';
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtTime(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + '시';
  }

  var allEvents = []; // 코인 x 시간 전체 조합(약 8만 건) — 화면엔 기준(threshold) 통과한 것만 보여줌
  var sortKey = 'ts';
  var sortDir = -1; // 기본: 최신 순

  function cellValue(e, key) {
    switch (key) {
      case 'ts': return e.ts;
      case 'coin': return e.name;
      case 'changePct': return e.changePct;
      case 'close': return e.close || 0;
      default: return 0;
    }
  }

  function renderRow(e) {
    return '<tr>' +
      '<td>' + fmtTime(e.ts) + '</td>' +
      '<td style="text-align:left;"><strong>' + escapeHtml(e.name) + '</strong> <span class="cell-muted">' + escapeHtml(e.coin) + '</span></td>' +
      '<td><span class="rank-change up">+' + e.changePct.toFixed(1) + '%</span></td>' +
      '<td>' + fmtKrw(e.close) + '</td>' +
      '</tr>';
  }

  // 하루 24시간 중 기준을 넘긴 일이 몇 시에 몰려있었는지 막대로 보여줌 —
  // "다음엔 몇 시에 오른다"가 아니라 "지난 1주일 동안은 이랬다"는 통계일 뿐.
  function renderHourChart(events) {
    var counts = new Array(24).fill(0);
    events.forEach(function (e) {
      counts[new Date(e.ts).getHours()]++;
    });
    var max = Math.max.apply(null, counts) || 1;
    if (hourChart) {
      hourChart.innerHTML = counts.map(function (c, h) {
        var pct = Math.round((c / max) * 100);
        return '<div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%;">' +
          '<div style="width:100%; background:var(--accent); border-radius:3px 3px 0 0; height:' + pct + '%; min-height:' + (c > 0 ? '2px' : '0') + ';" title="' + h + '시: ' + c + '건"></div>' +
          '<span style="font-size:9px; color:var(--text-muted); margin-top:4px;">' + h + '</span>' +
          '</div>';
      }).join('');
    }
  }

  function render() {
    var threshold = parseFloat(thresholdInput.value);
    if (isNaN(threshold)) threshold = 20;
    if (threshold < 1) threshold = 1;
    var filtered = allEvents.filter(function (e) { return Number.isFinite(e.changePct) && e.changePct >= threshold; });
    var sorted = filtered.slice().sort(function (a, b) {
      var av = cellValue(a, sortKey), bv = cellValue(b, sortKey);
      if (av < bv) return -1 * sortDir;
      if (av > bv) return 1 * sortDir;
      return 0;
    });
    // 조건을 널널하게(예: 1%) 잡으면 수만 건이 나올 수 있어서 표는 상위
    // 300건까지만 보여줌 — 막대그래프(빈도)는 걸러진 전체로 계산함.
    tbody.innerHTML = sorted.slice(0, 300).map(renderRow).join('');

    table.querySelectorAll('th[data-sort]').forEach(function (th) {
      var key = th.getAttribute('data-sort');
      th.classList.toggle('sorted', key === sortKey);
      var arrow = th.querySelector('.sort-arrow');
      if (arrow) arrow.remove();
      if (key === sortKey) {
        th.insertAdjacentHTML('beforeend', '<span class="sort-arrow">' + (sortDir === 1 ? '▲' : '▼') + '</span>');
      }
    });

    renderHourChart(filtered);

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="cell-muted">지난 1주일 안에 이 기준을 넘긴 코인이 없어요.</td></tr>';
    }
  }

  table.querySelectorAll('th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (sortKey === key) sortDir = -sortDir;
      else { sortKey = key; sortDir = key === 'ts' ? -1 : 1; }
      render();
    });
  });
  if (thresholdInput) thresholdInput.addEventListener('input', render);

  fetch('/api/crypto-hourly-data')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data.error) throw new Error(data.error);
      var hours = data.hours || [];
      var coins = data.coins || {};
      Object.keys(coins).forEach(function (code) {
        var c = coins[code];
        for (var i = 0; i < c.changes.length; i++) {
          allEvents.push({
            ts: hours[i],
            coin: code,
            name: c.name,
            changePct: c.changes[i],
            close: c.closes ? c.closes[i] : null
          });
        }
      });
      if (loadingMsg) loadingMsg.remove();
      table.style.display = '';
      if (updatedNote && data.generatedAt) {
        updatedNote.textContent = '기준 시각: ' + new Date(data.generatedAt).toLocaleString('ko-KR');
      }
      render();
    })
    .catch(function () {
      if (loadingMsg) loadingMsg.textContent = '데이터를 불러오지 못했어요. 잠시 후 다시 시도해주세요.';
    });
})();
