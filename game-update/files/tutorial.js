/* New-player interactive tutorial guided by Seto (Base Manager). */
(function () {
  'use strict';

  var card = document.getElementById('tutorialCard');
  var avatarEl = document.getElementById('tutAvatar');
  var textEl = document.getElementById('tutText');
  var actionsEl = document.getElementById('tutActions');
  var nextBtn = document.getElementById('tutNext');
  var skipBtn = document.getElementById('tutSkip');
  if (!card || !textEl || !actionsEl || !nextBtn || !skipBtn) return;

  var step = null;
  var pulsed = [];
  var waitTimer = null;
  var spotTarget = null;
  var api = null; // provided by game.js via Tutorial.bind(api)

  var spot = document.createElement('div');
  spot.className = 'tut-spot';
  spot.setAttribute('aria-hidden', 'true');
  document.body.appendChild(spot);

  var arrow = document.createElement('button');
  arrow.type = 'button';
  arrow.className = 'tut-arrow';
  arrow.setAttribute('aria-label', 'Jump to the highlighted control');
  arrow.innerHTML = '<span class="tut-arrow-ico"><svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12 3l8 9h-5v9h-6v-9H4z" fill="#3b2408" stroke="#1b0f05" stroke-width="1.4" stroke-linejoin="round"/></svg></span>';
  document.body.appendChild(arrow);

  arrow.addEventListener('click', function () {
    if (!spotTarget) return;
    try { spotTarget.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch (e) { spotTarget.scrollIntoView(); }
  });

  function hideArrow() { arrow.classList.remove('on'); }

  function updateArrow(r, vw, vh) {
    var m = 58;
    var inside = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    if (inside) { hideArrow(); return; }
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = cx - vw / 2, dy = cy - vh / 2;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var halfW = vw / 2 - m, halfH = vh / 2 - m;
    var tx = Math.abs(dx) > 1 ? halfW / Math.abs(dx) : Infinity;
    var ty = Math.abs(dy) > 1 ? halfH / Math.abs(dy) : Infinity;
    var s = Math.min(tx, ty, 1);
    var px = vw / 2 + dx * s, py = vh / 2 + dy * s;
    var deg = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    // keep the arrow clear of Seto's card when pointing to the bottom of the screen
    var cardEl = document.getElementById('tutorialCard');
    if (cardEl && !cardEl.hidden) {
      var cr = cardEl.getBoundingClientRect();
      if (px > cr.left - 34 && px < cr.right + 34 && py > cr.top - 34) py = cr.top - 34;
    }
    arrow.style.left = px + 'px';
    arrow.style.top = py + 'px';
    arrow.style.transform = 'translate(-50%, -50%) rotate(' + deg.toFixed(1) + 'deg)';
    arrow.classList.add('on');
  }

  function placeSpot() {
    if (!spotTarget || !spotTarget.isConnected) {
      spot.classList.remove('on');
      hideArrow();
      return;
    }
    var r = spotTarget.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!r.width && !r.height) { spot.classList.remove('on'); hideArrow(); return; }
    // fully or partly on screen: punch a soft-cornered hole; off screen: full dim
    if (r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw) {
      var c = 10;
      var x1 = Math.max(0, r.left - 7), y1 = Math.max(0, r.top - 7);
      var x2 = Math.min(vw, r.right + 7), y2 = Math.min(vh, r.bottom + 7);
      if (x2 - x1 < c * 2) { x1 -= c; x2 += c; }
      if (y2 - y1 < c * 2) { y1 -= c; y2 += c; }
      spot.style.clipPath =
        'polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%, 0px 0px,' +
        (x1 + c) + 'px ' + y1 + 'px,' + (x2 - c) + 'px ' + y1 + 'px,' +
        x2 + 'px ' + (y1 + c) + 'px,' + x2 + 'px ' + (y2 - c) + 'px,' +
        (x2 - c) + 'px ' + y2 + 'px,' + (x1 + c) + 'px ' + y2 + 'px,' +
        x1 + 'px ' + (y2 - c) + 'px,' + x1 + 'px ' + (y1 + c) + 'px,' +
        (x1 + c) + 'px ' + y1 + 'px)';
    } else {
      var ox = Math.max(0, Math.min(vw, r.left + r.width / 2));
      var oy = Math.max(0, Math.min(vh, r.top + r.height / 2));
      spot.style.clipPath =
        'polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%, 0px 0px,' +
        ox + 'px ' + oy + 'px)';
    }
    spot.classList.add('on');
    updateArrow(r, vw, vh);
  }
  window.addEventListener('resize', placeSpot);
  window.addEventListener('scroll', placeSpot, true);

  function clearPulse() {
    pulsed.forEach(function (el) { if (el) el.classList.remove('tut-pulse'); });
    pulsed = [];
    spotTarget = null;
    spot.classList.remove('on');
    hideArrow();
  }

  function pulse(el, withSpot) {
    if (!el) return;
    el.classList.add('tut-pulse');
    pulsed.push(el);
    if (withSpot === false) return; // canvas steps keep the map visible
    spotTarget = el;
    placeSpot();
    // the shop card pops in with a scale animation: re-measure while it settles
    setTimeout(placeSpot, 60);
    setTimeout(placeSpot, 200);
    setTimeout(placeSpot, 380);
  }

  function stopWait() {
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }
  }

  function swapText(msg) {
    textEl.textContent = msg;
    textEl.classList.remove('swap');
    void textEl.offsetWidth; // restart the animation
    textEl.classList.add('swap');
  }

  function show(msg, nextLabel) {
    swapText(msg);
    if (nextLabel) {
      nextBtn.textContent = nextLabel;
      actionsEl.hidden = false;
    } else {
      actionsEl.hidden = true;
    }
    if (card.hidden) card.hidden = false;
  }

  function finish() {
    step = null;
    document.body.classList.remove('in-tutorial');
    clearPulse();
    stopWait();
    card.classList.add('leaving');
    setTimeout(function () {
      card.hidden = true;
      card.classList.remove('leaving');
    }, 220);
    if (api && api.markDone) api.markDone();
  }

  function setStep(s) {
    step = s;
    document.body.classList.toggle('in-tutorial', !!s);
    clearPulse();
    stopWait();

    if (s === '1a') {
      if (window.Zoom && window.Zoom.home) window.Zoom.home();
      show('Welcome to Clash of Trash, boss! We\u2019ve got one sturdy Town Hall, an empty lot, and 2,000 Gold\u2014not bad for starting from scratch.', 'Next');
    } else if (s === '1b') {
      show('Let\u2019s put that cash to work before it collects dust. Tap the Shop button!');
      pulse(document.getElementById('shopBtn'));
    } else if (s === '2a') {
      show('Gold doesn\u2019t multiply on its own\u2014trust me, I checked. Grab a Farm from the Shop and drop it onto an open isometric tile! (I scrolled down to it for you.)');
      var farmItem = document.querySelector('#shopGrid .shop-item[data-id*="30"]');
      if (farmItem) {
        farmItem.scrollIntoView({ block: 'center', behavior: 'auto' });
        pulse(farmItem);
        pulse(farmItem.querySelector('.buy'));
      }
    } else if (s === '2a_place') {
      show('Drop that Farm onto any free green tile, then tap the green checkmark!');
      pulse(document.getElementById('placeOk'), false);
    } else if (s === '2b') {
      show('Clean placement! Look how nicely that fits the grid. Your Farm will steadily crank out Grain over time.');
      waitTimer = setInterval(function () {
        if (!api) return;
        if (api.farmReadyForHarvest && api.farmReadyForHarvest()) setStep('3a');
      }, 400);
    } else if (s === '3a') {
      show('Ooh, quick turnaround\u2014your first batch of Grain is ready! Tap the Farm to scoop it up.');
      if (api && api.redraw) api.redraw();
    } else if (s === '3b') {
      show('Nice haul! Folks around here are always desperate for fresh Grain.', 'Next');
    } else if (s === '4a') {
      if (window.Zoom && window.Zoom.home) window.Zoom.home();
      show('Now for my favorite part: turning crops into cold, hard coin. Tap your Town Hall to open the trade menu.');
      if (api && api.redraw) api.redraw();
    } else if (s === '4b') {
      show('Tell the market how much Grain to sell first\u2014type a number, or tap Max and I\u2019ll fill it in for you.');
      pulse(document.getElementById('marketAmount'));
    } else if (s === '4b_sell') {
      show('Now hit Sell grains and watch the gold counter jump!');
      pulse(document.getElementById('marketSell'));
    } else if (s === '5a') {
      show('And boom\u2014you\u2019ve mastered the hustle: Build, Harvest, Trade.', 'Next');
    } else if (s === '5b') {
      show('Keep stacking Gold, fill out those isometric tiles with more Farms, and build up your empire. I\u2019ll be right here if you need backup, boss!', 'Got it!');
    }
  }

  nextBtn.addEventListener('click', function () {
    if (step === '1a') setStep('1b');
    else if (step === '3b') setStep('4a');
    else if (step === '5a') setStep('5b');
    else if (step === '5b') finish();
  });

  // Market: once a sell amount is picked (typed or quick button), flow to the Sell button.
  var marketAmountEl = document.getElementById('marketAmount');
  if (marketAmountEl) {
    marketAmountEl.addEventListener('input', function () {
      if (step === '4b') setStep('4b_sell');
    });
  }
  var sellQuickBtns = document.querySelectorAll('#market [data-sell]');
  [].forEach.call(sellQuickBtns, function (b) {
    b.addEventListener('click', function () {
      if (step === '4b') setStep('4b_sell');
    });
  });

  skipBtn.addEventListener('click', finish);

  window.Tutorial = {
    bind: function (gameApi) { api = gameApi; },
    start: function () {
      if (avatarEl && !avatarEl.getAttribute('src')) {
        avatarEl.src = (window.assetUrl || function (p) { return p; }())('/images/seto.png');
      }
      card.classList.remove('leaving');
      setStep('1a');
    },
    isActive: function () { return !!step; },
    step: function () { return step; },
    highlightTarget: function () {
      if (step === '3a') return 'farm';
      if (step === '4a') return 'townHall';
      return null;
    },
    onEvent: function (ev) {
      if (!step) return;
      if (ev === 'shopOpen' && step === '1b') setStep('2a');
      else if (ev === 'farmBuying' && step === '2a') setStep('2a_place');
      else if (ev === 'farmPlaceCancel' && step === '2a_place') setStep('1b');
      else if (ev === 'farmPlaced' && (step === '2a' || step === '2a_place')) setStep('2b');
      else if (ev === 'farmClaimed' && (step === '2b' || step === '3a')) setStep('3b');
      else if (ev === 'marketOpen' && step === '4a') setStep('4b');
      else if (ev === 'grainSold' && (step === '4a' || step === '4b' || step === '4b_sell')) setStep('5a');
    }
  };
})();
