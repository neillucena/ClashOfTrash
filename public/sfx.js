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
  var ac = null;

  /* Browsers only allow sound after a click, so call this from one (the Attack! button). */
  function unlock() {
    if (!Ctx) return;
    if (!ac) {
      ac = new Ctx();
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
    gain.connect(ac.destination);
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
