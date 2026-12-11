/* News button: patch notes. To announce an update, add a new entry at the TOP of NOTES with a new id;
   players then see a red dot on the button until they open it. */
(function () {
  'use strict';

  var NOTES = [
    {
      id: '2026-12-11', date: 'December 11, 2026', title: 'Guild troops update',
      items: [
        'Request troops from your guild: open Chat, then the Guild tab.',
        'Donate your trained troops to guildmates. Each player can hold up to 10 population of guild troops, on top of their own army.',
        'Guild troops appear in battle marked (Guild).',
        'Chat now fills the full height of the screen.',
        'Smoother play on low-end phones.',
        'New: this News button, for patch notes.'
      ]
    }
  ];

  var KEY = 'clashoftrash.news';
  var btn = document.getElementById('newsBtn');
  var dot = document.getElementById('newsDot');
  var modal = document.getElementById('news');
  var body = document.getElementById('newsBody');

  function seen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function el(tag, text) { var e = document.createElement(tag); if (text) e.textContent = text; return e; }

  NOTES.forEach(function (n) {
    var box = el('section');
    box.appendChild(el('h3', n.title));
    box.appendChild(el('small', n.date));
    var list = el('ul');
    n.items.forEach(function (t) { list.appendChild(el('li', t)); });
    box.appendChild(list);
    body.appendChild(box);
  });
  dot.hidden = seen() === NOTES[0].id;

  function close() { modal.hidden = true; }
  btn.addEventListener('click', function () {
    modal.hidden = false;
    body.scrollTop = 0;
    dot.hidden = true;
    try { localStorage.setItem(KEY, NOTES[0].id); } catch (e) { /* storage blocked: the dot comes back */ }
  });
  document.getElementById('newsClose').addEventListener('click', close);
  modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });
})();
