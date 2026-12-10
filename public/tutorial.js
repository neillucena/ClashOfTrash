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
  var api = null; // provided by game.js via Tutorial.bind(api)

  function clearPulse() {
    pulsed.forEach(function (el) { if (el) el.classList.remove('tut-pulse'); });
    pulsed = [];
  }

  function pulse(el) {
    if (!el) return;
    el.classList.add('tut-pulse');
    pulsed.push(el);
  }

  function stopWait() {
    if (waitTimer) { clearInterval(waitTimer); waitTimer = null; }
  }

  function show(msg, nextLabel) {
    textEl.textContent = msg;
    if (nextLabel) {
      nextBtn.textContent = nextLabel;
      actionsEl.hidden = false;
    } else {
      actionsEl.hidden = true;
    }
    card.hidden = false;
  }

  function finish() {
    step = null;
    document.body.classList.remove('in-tutorial');
    clearPulse();
    stopWait();
    card.hidden = true;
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
      show('Gold doesn\u2019t multiply on its own\u2014trust me, I checked. Grab a Farm from the Shop and drop it onto an open isometric tile!');
      var farmItem = document.querySelector('#shopGrid .shop-item[data-id*="30"]');
      if (farmItem) {
        pulse(farmItem);
        pulse(farmItem.querySelector('.buy'));
      }
    } else if (s === '2a_place') {
      show('Drop that Farm onto any free green tile, then tap the green checkmark!');
      pulse(document.getElementById('placeOk'));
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
      show('Buyers at the Town Hall will swap your Grain straight for Gold. Make the trade and watch our balance jump!');
      pulse(document.querySelector('#market [data-sell="max"]'));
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

  skipBtn.addEventListener('click', finish);

  window.Tutorial = {
    bind: function (gameApi) { api = gameApi; },
    start: function () {
      if (avatarEl && !avatarEl.getAttribute('src')) {
        avatarEl.src = (window.assetUrl || function (p) { return p; })('/images/seto.png');
      }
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
      else if (ev === 'grainSold' && (step === '4a' || step === '4b')) setStep('5a');
    }
  };
})();
