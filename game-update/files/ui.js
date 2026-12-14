/* HUD helpers: chat drawer, settings menu and notification dots. No game logic lives here. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var body = document.body;

  /* ---------- chat drawer ---------- */
  var toggle = $('chatToggle'), dot = $('chatDot'), log = $('chatLog'), badge = $('friendBadge'), input = $('chatInput');
  var unread = 0;

  function paintDot() {
    var friends = badge && !badge.hidden ? Number(badge.textContent) || 0 : 0;
    var gb = $('guildBadge');
    friends += gb && !gb.hidden ? parseInt(gb.textContent, 10) || 0 : 0; // unread guild messages
    var n = (body.classList.contains('chat-open') ? 0 : unread) + friends;
    dot.hidden = !n;
    dot.textContent = n > 99 ? '99+' : n;
  }

  function setChat(open) {
    body.classList.toggle('chat-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
    if (open) { unread = 0; log.scrollTop = log.scrollHeight; if (!input.disabled && matchMedia('(pointer: fine)').matches) input.focus(); }
    paintDot();
  }
  toggle.addEventListener('click', function () { setChat(!body.classList.contains('chat-open')); });

  new MutationObserver(function (list) {
    list.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType === 1 && !n.classList.contains('mine') && !body.classList.contains('chat-open')) unread++;
      });
    });
    paintDot();
  }).observe(log, { childList: true });
  if (badge) new MutationObserver(paintDot).observe(badge, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  if ($('guildBadge')) new MutationObserver(paintDot).observe($('guildBadge'), { childList: true, attributes: true, attributeFilter: ['hidden'] });

  /* ---------- settings menu ---------- */
  var gear = $('gearBtn'), menu = $('settings');
  function setMenu(open) {
    menu.hidden = !open;
    gear.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  gear.addEventListener('click', function (e) { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener('pointerdown', function (e) {
    if (!menu.hidden && !menu.contains(e.target) && e.target !== gear && !gear.contains(e.target)) setMenu(false);
  });

  /* ---------- falling snow ---------- */
  /* Flakes live at different depths d (below 1 = far, above 1 = near). Panning and zooming move near flakes
     more than far ones, so the snow reads as a volume of air over the village, not a film on the glass. */
  var snow = $('snow');
  var ctx = snow.getContext('2d');
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var PAD = 16;                     // flakes wrap just outside the screen so they never pop at the edge
  var flakes = [], W = 0, H = 0, count = 0, snowRaf = 0, last = 0, clock = 0, cam = null;

  var sprite = document.createElement('canvas'); // one soft flake, stamped at every size
  sprite.width = sprite.height = 32;
  var sg = sprite.getContext('2d');
  var glow = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  sg.fillStyle = glow;
  sg.fillRect(0, 0, 32, 32);

  function rand(a, b) { return a + Math.random() * (b - a); }
  function wrap(v, size) { var span = size + PAD * 2; return ((v + PAD) % span + span) % span - PAD; }
  function outside(f) { return f.x < -PAD || f.x > W + PAD || f.y < -PAD || f.y > H + PAD; }
  function scatter(f) { f.x = rand(-PAD, W + PAD); f.y = rand(-PAD, H + PAD); }

  function makeFlake() {
    var d = 0.5 + Math.pow(Math.random(), 2) * 1.1; // mostly far, a few close ones
    var f = {
      d: d,
      r: d * rand(1.3, 2.4),
      fall: d * rand(30, 55),
      sway: d * rand(4, 16),
      freq: rand(0.6, 1.8),
      phase: rand(0, Math.PI * 2),
      alpha: Math.min(0.95, 0.35 + d * 0.4)
    };
    scatter(f);
    return f;
  }

  /* After zooming out the flakes have drawn in towards the centre: move a matching share into the empty border. */
  function refill(f, k) {
    var w = W + PAD * 2, h = H + PAD * 2;
    if (Math.random() < 1 / (1 + k)) {          // top or bottom strip
      var my = Math.random() * h * (1 - k) / 2;
      f.x = rand(-PAD, W + PAD);
      f.y = Math.random() < 0.5 ? -PAD + my : H + PAD - my;
    } else {                                    // left or right strip
      var mx = Math.random() * w * (1 - k) / 2;
      f.x = Math.random() < 0.5 ? -PAD + mx : W + PAD - mx;
      f.y = H / 2 + (Math.random() - 0.5) * h * k;
    }
  }

  /* Match the canvas to the screen and keep the flake count right for its size and the graphics level. */
  function fitSnow() {
    var w = snow.clientWidth, h = snow.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w !== W || h !== H) {
      W = w; H = h;
      snow.width = Math.round(w * dpr);
      snow.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = [];
    }
    var high = window.IsoMap.getGraphics() === 'high';
    count = Math.min(high ? 320 : 160, Math.round(W * H / (high ? 5000 : 10000)));
    while (flakes.length < count) flakes.push(makeFlake());
    flakes.length = count;
  }

  function snowFrame(now) {
    snowRaf = requestAnimationFrame(snowFrame);
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    clock += dt;
    fitSnow();

    /* How the camera moved since the last frame: zoom ratio k, and how far the point at screen centre travelled. */
    var v = window.Zoom && window.Zoom.view ? window.Zoom.view() : null;
    var k = 1, mx = 0, my = 0;
    if (v && cam) {
      k = v.s / cam.s;
      mx = v.x + k * (W / 2 - cam.x) - W / 2;
      my = v.y + k * (H / 2 - cam.y) - H / 2;
    }
    cam = v;
    var zoom = v ? v.s : 1;
    var wind = 12 + 10 * Math.sin(clock * 0.23) + 6 * Math.sin(clock * 0.61); // slow gusts

    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      var near = Math.pow(zoom, 0.35 * f.d); // closer camera: bigger, faster flakes
      if (k !== 1) {
        var kd = Math.pow(k, f.d);
        f.x = W / 2 + (f.x - W / 2) * kd;
        f.y = H / 2 + (f.y - H / 2) * kd;
        if (kd > 1 && outside(f)) scatter(f);
        else if (kd < 1 && Math.random() > kd * kd) refill(f, kd);
      }
      f.x = wrap(f.x + mx * f.d + (wind * f.d + Math.sin(clock * f.freq + f.phase) * f.sway) * near * dt, W);
      f.y = wrap(f.y + my * f.d + f.fall * near * dt, H);
      var r = f.r * near;
      ctx.globalAlpha = f.alpha;
      ctx.drawImage(sprite, f.x - r, f.y - r, r * 2, r * 2);
    }
  }

  /* Runs on Medium and High. Off on Low and for people who ask for reduced motion; paused while the page is hidden. */
  function paintSnow() {
    var wanted = window.IsoMap.getGraphics() !== 'low' && !calm.matches;
    snow.classList.toggle('on', wanted);
    if (!wanted || document.hidden) {
      cancelAnimationFrame(snowRaf);
      snowRaf = 0; last = 0; cam = null;
      return;
    }
    if (!snowRaf) snowRaf = requestAnimationFrame(snowFrame);
  }
  document.addEventListener('visibilitychange', paintSnow);

  /* ---------- graphics quality ---------- */
  var gfxBtns = document.querySelectorAll('#gfxBtns [data-gfx]');
  function paintGfx() {
    var level = window.IsoMap.getGraphics();
    gfxBtns.forEach(function (b) {
      var on = b.getAttribute('data-gfx') === level;
      b.classList.toggle('gold', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('sun').hidden = level === 'low'; // sun rays follow the graphics level like the snow
    paintSnow();
  }
  gfxBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      window.IsoMap.setGraphics(b.getAttribute('data-gfx'));
      paintGfx();
    });
  });
  paintGfx();

  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!menu.hidden) setMenu(false);
    else if (body.classList.contains('chat-open')) setChat(false);
  });

  paintDot();
})();
