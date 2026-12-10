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
    watch: function (f) { listeners.push(f); f(level); }
  };
})();

/* Battle sound effects (Web Audio, so many hits can overlap without cutting each other off). */
window.Sfx = (function () {
  'use strict';
  /* skip = silent seconds at the start of the file; max = how many copies may sound at once */
  var SOUNDS = {
    cannon:    { src: '/sounds/canon_fire.mp3',     volume: 0.6, skip: 0,   max: 2 },
    pikeman:   { src: '/sounds/pikeman_bash.mp3',   volume: 0.45, skip: 0.1, max: 3 },
    swordsMan: { src: '/sounds/swordman_slash.mp3', volume: 0.45, skip: 0,   max: 3 }
  };
  var Ctx = window.AudioContext || window.webkitAudioContext;
  var ac = null, master = null;

  /* Browsers only allow sound after a click, so call this from one (the Attack! button). */
  function unlock() {
    if (!Ctx) return;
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
  }

  return { unlock: unlock, play: play, stopAll: stopAll };
})();

/* Background music: one looping track for the home base, one for attacking. */
window.Music = (function () {
  'use strict';
  var VOLUME = 0.25; // kept low so the attack sounds stay audible
  var tracks = {
    base:   new Audio('/sounds/base_background.mp3'),
    attack: new Audio('/sounds/attack_background.mp3')
  };
  Object.keys(tracks).forEach(function (name) { tracks[name].loop = true; });
  window.Volume.watch(function (v) {
    Object.keys(tracks).forEach(function (name) { tracks[name].volume = VOLUME * v; tracks[name].muted = !v; });
  });
  tracks.attack.preload = 'none'; // only downloaded once a battle starts
  var current = 'base';

  /* Does nothing until the browser allows sound; the listeners below retry on the first click or key. */
  function resume() {
    var t = tracks[current];
    if (document.hidden || !t.paused) return;
    var p = t.play();
    if (p) p.catch(function () {});
  }

  function play(name) {
    if (name !== current) {
      tracks[current].pause();
      current = name;
      if (name === 'attack') tracks.attack.currentTime = 0; // each battle starts the track over
    }
    resume();
  }

  window.addEventListener('pointerdown', resume, true);
  window.addEventListener('keydown', resume, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) tracks[current].pause(); else resume();
  });
  resume();

  return { play: play };
})();
