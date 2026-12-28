// 메인 화면의 별가루 터널. 외부 라이브러리 없이 canvas(브라우저 기본 그림판)로 그린다.
// 가볍게 유지하는 장치: 초당 30장, 작은 화면은 별 수 감소, 느린 기기는 별 수 자동 감소,
// 화면 밖이나 다른 탭이면 정지, 기기의 "동작 줄이기" 설정이면 멈춘 그림만 표시.
(function () {
  var box = document.getElementById('hero-stars');
  var copy = document.querySelector('.hero-copy');
  if (!box || !copy) return;
  var cv = document.createElement('canvas');
  var c = cv.getContext('2d');
  if (!c) return;
  box.appendChild(cv);

  var TAU = Math.PI * 2;
  var STARS_WIDE = 5600, STARS_SMALL = 1700, STARS_MIN = 600;
  var FPS = 30;
  var SPEED = 0.011;  // 작을수록 느리다 (별 하나가 안쪽까지 약 90초)
  var TWIST = 4.6;    // 클수록 소용돌이가 많이 감긴다
  var COLORS = ['#ffffff', '#dfe6ff', '#c3bdff', '#ffe9d2'];
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function smooth(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }

  // 항상 같은 배치가 나오는 난수 (mulberry32)
  function makeRandom(seed) {
    return function () {
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rand = makeRandom(20261228);
  function gauss() { return Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(TAU * rand()); }

  var stars = [];
  for (var i = 0; i < STARS_WIDE; i++) {
    var arm = rand() < 0.64; // 64%는 느슨한 소용돌이 팔, 나머지는 전체에 고르게
    var tint = rand();
    stars.push({
      t: rand(),
      angle: arm ? (rand() < 0.5 ? 0 : Math.PI) + gauss() * 0.46 : rand() * TAU,
      spread: 1 + gauss() * 0.16,
      speed: 0.8 + rand() * 0.4,
      size: 0.85 + Math.pow(rand(), 14) * 2.2,
      light: (arm ? 0.55 : 0.28) + 0.58 * rand() * rand(),
      color: tint < 0.62 ? 0 : tint < 0.80 ? 1 : tint < 0.94 ? 2 : 3
    });
  }

  // 밝은 별 그림은 한 번만 그려 두고 도장처럼 재사용한다
  var sprites = COLORS.map(function (col) {
    var s = document.createElement('canvas');
    s.width = s.height = 32;
    var x = s.getContext('2d');
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, '#fff'); g.addColorStop(0.17, col); g.addColorStop(0.26, col + '40');
    g.addColorStop(0.5, col + '10'); g.addColorStop(1, col + '00');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return s;
  });

  var v, bg, count = 0, limit = STARS_WIDE;
  var phase = 0, raf = 0, last = 0, seen = false, cost = 0, frames = 0;

  // 별은 화면 전체에 두고, 글자 바로 뒤만 어둡게 해 글이 또렷하게 읽히게 한다
  function fade(x, y) {
    var dx = Math.max(v.tl - x, 0, x - v.tr), dy = Math.max(v.tt - y, 0, y - v.tb);
    return v.dim + (1 - v.dim) * smooth(0, v.soft, Math.sqrt(dx * dx + dy * dy));
  }

  function resize() {
    var w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    var b = box.getBoundingClientRect(), t = copy.getBoundingClientRect();
    var small = w < 640, dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
    var right = t.right - b.left, bottom = t.bottom - b.top;
    var cx = small ? w * 0.58 : Math.max(w * 0.6, right + (w - right) * 0.3);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    v = {
      w: w, h: h, dpr: dpr, small: small,
      x: cx,
      y: small ? bottom + (h - bottom) * 0.56 : h * 0.54,
      rx: small ? w * 1.15 : cx * 1.25,                   // 왼쪽 끝까지 닿는 가로 반지름
      ry: small ? w * 0.8 : Math.max(w * 0.3, h * 0.74), // 세로 반지름
      tl: t.left - b.left, tr: right, tt: t.top - b.top, tb: bottom,
      soft: small ? 80 : 110, dim: small ? 0.12 : 0.3
    };
    count = Math.min(small ? STARS_SMALL : STARS_WIDE, limit);

    // 움직이지 않는 먼 별과 옅은 성운은 크기가 바뀔 때만 그린다
    bg = document.createElement('canvas');
    bg.width = cv.width; bg.height = cv.height;
    var k = bg.getContext('2d');
    k.scale(dpr, dpr);
    [[0, 0, 0.62, '120,110,220', 0.20], [0.20, -0.16, 0.40, '90,130,220', 0.14], [-0.34, 0.16, 0.44, '170,120,200', 0.11]].forEach(function (q) {
      var r = q[2] * v.rx;
      var g = k.createRadialGradient(0, 0, 0, 0, 0, r);
      for (var i = 0; i <= 8; i++) g.addColorStop(i / 8, 'rgba(' + q[3] + ',' + q[4] * Math.pow(1 - i / 8, 2) + ')');
      k.save();
      k.translate(v.x + q[0] * v.rx, v.y + q[1] * v.ry);
      k.scale(1, v.ry / v.rx);
      k.fillStyle = g; k.fillRect(-r, -r, r * 2, r * 2);
      k.restore();
    });
    var r2 = makeRandom(77);
    for (var i = 0; i < (small ? 90 : 260); i++) {
      var x = r2() * w, y = r2() * h, z = r2() < 0.1 ? 1.6 : 1;
      k.fillStyle = 'rgba(225,228,255,' + (0.12 + 0.4 * r2() * r2()) * (0.25 + 0.75 * fade(x, y)) + ')';
      k.fillRect(x, y, z, z);
    }
    paint();
  }

  var COS = Math.cos(-0.2), SIN = Math.sin(-0.2);
  function paint() {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(bg, 0, 0);
    c.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    for (var i = 0; i < count; i++) {
      var s = stars[i];
      var t = (s.t + phase * s.speed) % 1;          // 0 = 바깥, 1 = 구멍 안쪽
      var edge = smooth(0, 0.14, t) * (1 - smooth(0.84, 0.985, t));
      if (edge < 0.02) continue;
      var k = Math.pow(1 - t, 1.45), a = s.angle + t * TWIST, r = k * s.spread;
      var x0 = Math.cos(a) * r * v.rx, y0 = Math.sin(a) * r * v.ry;
      var x = v.x + x0 * COS - y0 * SIN, y = v.y + x0 * SIN + y0 * COS;
      if (x < -8 || y < -8 || x > v.w + 8 || y > v.h + 8) continue;
      var alpha = edge * s.light * fade(x, y);
      if (alpha < 0.02) continue;
      var z = s.size * (0.72 + 0.6 * k);
      c.globalAlpha = Math.min(1, alpha);
      if (z < 1.5) { c.fillStyle = COLORS[s.color]; c.fillRect(x - z / 2, y - z / 2, z, z); }
      else { c.drawImage(sprites[s.color], x - z * 2.5, y - z * 2.5, z * 5, z * 5); }
    }
    c.globalAlpha = 1;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    var dt = now - last;
    if (dt < 1000 / FPS - 4) return;
    last = now;
    phase += Math.min(dt, 80) / 1000 * SPEED;
    var start = performance.now();
    paint();
    cost += performance.now() - start;
    if (++frames === 30) {
      if (cost / frames > 7 && count > STARS_MIN) limit = count = Math.max(STARS_MIN, Math.round(count * 0.7));
      cost = frames = 0;
    }
  }
  function play() {
    cancelAnimationFrame(raf);
    if (still || !seen || document.hidden || !v) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  resize();
  var ro = new ResizeObserver(resize);
  ro.observe(box); ro.observe(copy);
  new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; play(); }).observe(box);
  document.addEventListener('visibilitychange', play);
})();
