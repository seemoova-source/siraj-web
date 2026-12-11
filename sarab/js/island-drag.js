/* سَراب — island clearance + drag (added): sits below the status bar, drags anywhere, remembers where */
(function () {
  'use strict';
  var isl = document.getElementById('island');
  if (!isl) return;
  var bar = document.getElementById('islBar');
  var KEY = 'sarrab:island.pos.v1';

  function sbInset() {
    try {
      var d = document.createElement('div');
      d.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
      document.body.appendChild(d);
      var h = d.offsetHeight || 0;
      d.parentNode.removeChild(d);
      return h;
    } catch (e) { return 0; }
  }
  var SB = sbInset();
  function minTop() { return SB + 6; }
  function clamp(x, y, w, h) {
    var maxX = Math.max(6, window.innerWidth - w - 6);
    var maxY = Math.max(minTop(), window.innerHeight - h - 6);
    return { x: Math.max(6, Math.min(maxX, x)), y: Math.max(minTop(), Math.min(maxY, y)) };
  }

  var floating = false;
  function apply(x, y) {
    var r = isl.getBoundingClientRect();
    var c = clamp(x, y, r.width || 250, r.height || 38);
    floating = true;
    isl.classList.add('isl-floating');
    isl.style.position = 'fixed';
    isl.style.left = c.x + 'px';
    isl.style.top = c.y + 'px';
    isl.style.right = 'auto';
    isl.style.transform = 'none';
    isl.style.width = (r.width || 250) + 'px';
  }
  function dock() {
    floating = false;
    isl.classList.remove('isl-floating');
    isl.style.position = '';
    isl.style.left = '';
    isl.style.top = '';
    isl.style.right = '';
    isl.style.transform = '';
    isl.style.width = '';
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  /* public reset: put the capsule back where it belongs */
  window.__sarrabIslandReset = function () { try { dock(); } catch (e) {} return true; };
  function wireResetBtn() {
    var b = document.getElementById('setIslandReset');
    if (!b || b.dataset.wired === '1') return;
    b.dataset.wired = '1';
    b.onclick = function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      dock();
      var t0 = b.textContent;
      b.textContent = '\u0631\u062c\u0639\u062a';
      setTimeout(function () { b.textContent = t0; }, 1600);
    };
  }
  wireResetBtn();
  document.addEventListener('DOMContentLoaded', wireResetBtn);

  function save() {
    try {
      var r = isl.getBoundingClientRect();
      localStorage.setItem(KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), vw: window.innerWidth, vh: window.innerHeight }));
    } catch (e) {}
  }
  function restore() {
    try {
      var p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return;
      var k = (p.vw > 0) ? window.innerWidth / p.vw : 1;
      apply(p.x * k, p.y);
    } catch (e) {}
  }
  restore();
  window.addEventListener('resize', function () { if (floating) { var r = isl.getBoundingClientRect(); apply(r.left, r.top); save(); } });
  window.addEventListener('orientationchange', function () {
    setTimeout(function () { if (floating) { var r = isl.getBoundingClientRect(); apply(r.left, r.top); save(); } }, 350);
  });
  /* while the capsule floats, do not reserve room for it at the top */
  setInterval(function () {
    if (!floating) return;
    var ex = document.documentElement.style.getPropertyValue('--island-extra');
    if (ex && ex !== '0px') document.documentElement.style.setProperty('--island-extra', '0px');
  }, 300);

  var d = { on: false, dx: 0, dy: 0, sx: 0, sy: 0, moved: false }, suppress = 0, lastTap = 0;
  var wasOpen = false;
  isl.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest && e.target.closest('input,textarea,select')) return;
    var r = isl.getBoundingClientRect();
    wasOpen = isl.dataset.open === '1';
    d.on = true; d.moved = false;
    d.dx = e.clientX - r.left; d.dy = e.clientY - r.top;
    d.sx = e.clientX; d.sy = e.clientY;
    try { isl.setPointerCapture(e.pointerId); } catch (_) {}
  });
  isl.addEventListener('pointermove', function (e) {
    if (!d.on) return;
    var mx = e.clientX - d.sx, my = e.clientY - d.sy;
    if (!d.moved && (Math.abs(mx) + Math.abs(my)) < 9) return;
    d.moved = true;
    apply(e.clientX - d.dx, e.clientY - d.dy);
    if (e.cancelable) e.preventDefault();
  });
  function setOpenLater(on) {
    try { if (window.__sarrab && window.__sarrab.island) window.__sarrab.island(!!on); } catch (e) { isl.dataset.open = on ? '1' : '0'; }
  }
  function end() {
    if (!d.on) return;
    d.on = false;
    if (!d.moved) { tap(); return; }
    suppress = Date.now() + 400;
    /* a drag must never change whether the capsule is open (hover/enter may fire on the way) */
    setTimeout(function () { setOpenLater(wasOpen); }, 90);
    setTimeout(function () { setOpenLater(wasOpen); }, 460);
    var r = isl.getBoundingClientRect(), cx = r.left + r.width / 2;
    if (r.top < SB + 70 && Math.abs(cx - window.innerWidth / 2) < 60) { dock(); return; }
    save();
  }
  isl.addEventListener('pointerup', end);
  isl.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);

  /* while dragging, hover must not open the capsule (it moves under the cursor) */
  var HOVER = !!(window.matchMedia && window.matchMedia('(hover: hover)').matches);
  isl.addEventListener('mouseenter', function (e) { if (!HOVER || d.on) { e.stopImmediatePropagation(); } }, true);
  isl.addEventListener('mouseleave', function (e) { if (!HOVER || d.on) { e.stopImmediatePropagation(); } }, true);

  function setOpen(on) {
    try { if (window.__sarrab && window.__sarrab.island) return window.__sarrab.island(!!on); } catch (e) {}
    isl.dataset.open = on ? '1' : '0';
  }
  /* taps are handled on pointerup so they keep working wherever the capsule sits */
  function tap() {
    var now = Date.now();
    suppress = now + 380;
    if (now - lastTap < 330) { lastTap = 0; setOpen(true); return; }   /* double tap = open */
    lastTap = now;
    setOpen(isl.dataset.open !== '1');                                  /* single tap = toggle */
  }
  /* anything the browser still turns into a click must not reach the app twice */
  document.addEventListener('click', function (e) {
    if (!isl.contains(e.target)) return;
    if (Date.now() < suppress) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  }, true);
})();
