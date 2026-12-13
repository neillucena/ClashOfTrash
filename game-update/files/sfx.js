/* Master volume (0 to 1), set by the slider beside the title and remembered in this browser. */
window.Volume = (function () {
  'use strict';
  var KEY = 'clashoftrash.volume', level = 1, listeners = [];
  try {
    var saved = parseFloat(localStorage.getItem(KEY));
    if (saved >= 0 && saved <= 1) level = saved;
  } catch (e) { /* storage blocked: start at full */ }
  var slider = document.getElementById('volume'), icon = document.getElementById('volumeIcon');
  function show() { icon.textContent = level ? '\ud83d\udd0a' : '\ud83d\udd07'; }
  slider.value = Math.round(level * 100);
  show();
  slider.addEventListener('input', function () {
    level = slider.value / 100;
    show();
    try { localStorage.setItem(KEY, level); } catch (e) { /* ignore */ }
    listeners.forEach(function (f) { f(level); });
  });
  return {
    /* Calls f with the level now and after every change. */
    watch: function (f) { listeners.push(f); f(level); },
    get: function () { return level; }
  };
})();

/* Battle sound effects (Web Audio, so many hits can overlap without cutting each other off). */
window.Sfx = (function () {
  'use strict';
  /* skip = silent seconds at the start of the file; max = how many copies may sound at once */
  var asset = window.assetUrl || function (p) { return p; }; // adds ?v=<hash> so browsers can cache the file for good
  var SOUNDS = {
    cannon:    { src: asset('/sounds/canon_fire.mp3'),     volume: 0.6, skip: 0,   max: 2 },
    pikeman:   { src: asset('/sounds/pikeman_bash.mp3'),   volume: 0.45, skip: 0.1, max: 3 },
    swordsMan: { src: asset('/sounds/swordman_slash.mp3'), volume: 0.45, skip: 0,   max: 3 },
    arcer:     { src: asset('/sounds/archer_sfx.mp3'),     volume: 0.45, skip: 0,   max: 3 }, // 'arcer' is the unit type (sprite name)
    mage:      { src: asset('/sounds/mage_sfx.mp3'),       volume: 0.45, skip: 0,   max: 2 },
    witch:     { src: asset('/sounds/witch_sfx.mp3'),      volume: 0.45, skip: 0,   max: 2 },
    heal:      { src: asset('/sounds/healer_sfx.mp3'),     volume: 0.5,  skip: 0,   max: 2 }, // Sagebloom's healing pulse
    building_destruction: { src: asset('/sounds/building_destruction.mp3'), volume: 0.55, skip: 0, max: 2 }
  };
  var Ctx = window.AudioContext || window.webkitAudioContext;
  var ac = null, master = null;

  /* Browsers only allow sound after a click, so call this from one (the Attack! button). */
  function unlock() {
    if (!Ctx || !window.Volume.get()) return;
    if (!ac) {
      ac = new Ctx();
      master = ac.createGain();
      master.connect(ac.destination);
      window.Volume.watch(function (v) { master.gain.value = v; });
      Object.keys(SOUNDS).forEach(function (name) {
        var s = SOUNDS[name];
        s.playing = [];
        fetch(s.src)
          .then(function (r) { return r.arrayBuffer(); })
          .then(function (data) { return ac.decodeAudioData(data); })
          .then(function (buffer) { s.buffer = buffer; })
          .catch(function () { /* missing file: stay silent */ });
      });
    }
    if (ac.state === 'suspended') ac.resume();
  }

  function play(name) {
    var s = SOUNDS[name];
    if (!ac || !s || !s.buffer || s.playing.length >= s.max) return;
    var node = ac.createBufferSource(), gain = ac.createGain();
    node.buffer = s.buffer;
    gain.gain.value = s.volume;
    node.connect(gain);
    gain.connect(master);
    node.onended = function () { var i = s.playing.indexOf(node); if (i >= 0) s.playing.splice(i, 1); };
    s.playing.push(node);
    node.start(0, s.skip);
  }

  function stopAll() {
    Object.keys(SOUNDS).forEach(function (name) {
      (SOUNDS[name].playing || []).splice(0).forEach(function (node) { node.stop(); });
    });
    setBuilding(false);
  }

  /* Builder hammer loop: loaded on demand only when a peasant is actively constructing at home. */
  var buildAudio = null, buildActive = false, buildVol = 1, buildUnlocked = false;
  function syncBuildAudio() {
    if (!buildActive || document.hidden || !buildVol || !buildUnlocked) {
      if (buildAudio && !buildAudio.paused) buildAudio.pause();
      return;
    }
    if (!buildAudio) {
      buildAudio = new Audio();
      buildAudio.loop = true;
      buildAudio.src = asset('/sounds/building_sfx.mp3');
    }
    buildAudio.volume = 0.55 * buildVol;
    if (buildAudio.paused) {
      var p = buildAudio.play();
      if (p) p.catch(function () {});
    }
  }
  function setBuilding(on) {
    on = !!on;
    if (on === buildActive) return;
    buildActive = on;
    if (!on && buildAudio) {
      buildAudio.pause();
      try { buildAudio.currentTime = 0; } catch (e) {}
    } else {
      syncBuildAudio();
    }
  }
  window.Volume.watch(function (v) { buildVol = v; syncBuildAudio(); });
  window.addEventListener('pointerdown', function () { buildUnlocked = true; syncBuildAudio(); }, true);
  window.addEventListener('keydown', function () { buildUnlocked = true; syncBuildAudio(); }, true);
  document.addEventListener('visibilitychange', syncBuildAudio);

  return { unlock: unlock, play: play, stopAll: stopAll, setBuilding: setBuilding };
})();

/* Background music: one looping track for the home base, one for attacking.
   Nothing is downloaded until the player's first tap or key press (browsers would block the sound
   before that anyway). Each track is then created the first time it is needed, so the attack
   music is only fetched when the first battle starts. */
window.Music = (function () {
  'use strict';
  var VOLUME = 0.25; // kept low so the attack sounds stay audible
  var asset = window.assetUrl || function (p) { return p; };
  var FILES = {
    base:   asset('/sounds/base_background.mp3'),
    attack: asset('/sounds/attack_background.mp3')
  };
  var tracks = {};      // name -> Audio, created on demand
  var level = 1;        // master volume from the slider
  var current = 'base';
  var unlocked = false; // set by the first tap / key press

  function tune(t) { t.volume = VOLUME * level; t.muted = !level; }
  window.Volume.watch(function (v) {
    level = v;
    Object.keys(tracks).forEach(function (name) { tune(tracks[name]); });
    if (v > 0 && unlocked && !document.hidden) resume();
  });

  function track(name) {
    if (!tracks[name]) {
      var t = new Audio();
      t.loop = true;
      t.preload = 'auto';
      tune(t);
      t.src = FILES[name];
      tracks[name] = t;
    }
    return tracks[name];
  }

  /* Does nothing before the first tap; after it, starts (or restarts) the current track. */
  function resume() {
    if (!unlocked || document.hidden || !level) return;
    var t = track(current);
    if (!t.paused) return;
    var p = t.play();
    if (p) p.catch(function () {});
  }

  function unlock() { unlocked = true; resume(); }

  function play(name) {
    if (name !== current) {
      if (tracks[current]) tracks[current].pause();
      current = name;
      if (name === 'attack' && tracks.attack) tracks.attack.currentTime = 0; // each battle starts the track over
    }
    resume();
  }

  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (tracks[current]) tracks[current].pause(); } else resume();
  });

  return { play: play };
})();
