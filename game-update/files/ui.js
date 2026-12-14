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

  /* ---------- graphics quality ---------- */
  var gfxBtns = document.querySelectorAll('#gfxBtns [data-gfx]');
  function paintGfx() {
    var level = window.IsoMap.getGraphics();
    gfxBtns.forEach(function (b) {
      var on = b.getAttribute('data-gfx') === level;
      b.classList.toggle('gold', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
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
