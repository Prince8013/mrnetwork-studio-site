/* MrNetwork Studio v2 — cinematic FX + interaction audio engine
   Ken Burns · Parallax · Scroll reveal · Web Audio UI sounds · Mute toggle
   لا يُشغَّل أي صوت قبل تفاعل المستخدم (سياسة المتصفحات). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ================= 1. SCROLL REVEAL ================= */
  function initReveal() {
    var els = $$('.reveal,.reveal-l,.reveal-r,.reveal-s');
    if (!els.length) return;
    if (reduce || !('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        var d = parseInt(el.getAttribute('data-delay') || '0', 10);
        setTimeout(function () { el.classList.add('in'); }, d);
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ================= 2. PARALLAX ================= */
  function initParallax() {
    var items = $$('.par');
    if (!items.length || reduce) return;
    var ticking = false;
    function frame() {
      var vh = window.innerHeight;
      items.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        var speed = parseFloat(el.getAttribute('data-speed') || '0.12');
        var mid = r.top + r.height / 2 - vh / 2;
        el.style.transform = 'translate3d(0,' + (-mid * speed).toFixed(2) + 'px,0)';
      });
      ticking = false;
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(frame);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    frame();
  }

  /* ================= 3. AUDIO ENGINE ================= */
  var Audio = (function () {
    var ctx = null, master = null, muted = false, unlocked = false, ready = false;

    function ensure() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      ready = true;
      return ctx;
    }

    function unlock() {
      if (unlocked) return;
      var c = ensure();
      if (!c) return;
      if (c.state === 'suspended') c.resume();
      unlocked = true;
      var btn = $('#muteBtn');
      if (btn) btn.classList.add('on');
    }

    function tone(freq, dur, type, vol, delay, glideTo) {
      if (muted || !ready) return;
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }

    function noise(dur, vol, delay, hp) {
      if (muted || !ready) return;
      var t0 = ctx.currentTime + (delay || 0);
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource(); src.buffer = buf;
      var f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 900;
      var g = ctx.createGain(); g.gain.value = vol || 0.08;
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0);
    }

    return {
      unlock: unlock,
      isMuted: function () { return muted; },
      setMuted: function (m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; },
      /* نقر خفيف */
      click: function () { tone(1180, 0.055, 'triangle', 0.055); noise(0.03, 0.02, 0, 2400); },
      /* انتقال / تبديل تبويب */
      swoosh: function () { noise(0.20, 0.05, 0, 500); tone(320, 0.20, 'sine', 0.05, 0, 900); },
      /* ظهور قسم */
      reveal: function () { tone(523.25, 0.16, 'sine', 0.045); tone(783.99, 0.22, 'sine', 0.035, 0.07); },
      /* فتح بطاقة المطوّر */
      card: function () {
        tone(392, 0.14, 'triangle', 0.07);
        tone(587.33, 0.16, 'triangle', 0.06, 0.09);
        tone(880, 0.30, 'sine', 0.05, 0.18);
        noise(0.28, 0.03, 0.02, 1600);
      },
      /* إغلاق */
      close: function () { tone(660, 0.10, 'sine', 0.05); tone(392, 0.16, 'sine', 0.045, 0.07); },
      /* نجاح */
      ok: function () { tone(659.25, 0.10, 'sine', 0.06); tone(987.77, 0.20, 'sine', 0.05, 0.08); },
      /* خطأ */
      err: function () { tone(196, 0.22, 'sawtooth', 0.05); tone(146.83, 0.30, 'sawtooth', 0.045, 0.10); },
      /* ضحك — سلسلة نغمات قصيرة متتابعة */
      laugh: function () {
        var seq = [740, 660, 780, 620, 700, 560, 640];
        for (var i = 0; i < seq.length; i++) {
          tone(seq[i] * (1 + (i % 2 ? 0.06 : 0)), 0.075, 'triangle', 0.045, i * 0.075);
        }
        noise(0.14, 0.018, 0.02, 1800);
      },
      /* تصفيق — ضجيج متقطع */
      applause: function () {
        for (var i = 0; i < 16; i++) {
          noise(0.045 + Math.random() * 0.03, 0.022 + Math.random() * 0.016, i * 0.052 + Math.random() * 0.02, 1400);
        }
      },
      /* فقاعات */
      bubbles: function () {
        for (var i = 0; i < 6; i++) {
          tone(520 + i * 150, 0.07, 'sine', 0.05, i * 0.062, 900 + i * 180);
        }
      },
      /* نجاح درامي */
      tada: function () {
        tone(523.25, 0.16, 'triangle', 0.07);
        tone(659.25, 0.16, 'triangle', 0.065, 0.10);
        tone(783.99, 0.22, 'triangle', 0.06, 0.20);
        tone(1046.5, 0.34, 'sine', 0.055, 0.30);
        noise(0.28, 0.02, 0.30, 5200);
      },
      /* ضربة كوميدية — طبل عميق */
      punch: function () {
        tone(120, 0.13, 'sine', 0.2);
        noise(0.05, 0.09, 0, 900);
      }
    };
  })();
  window.MrAudio = Audio;

  /* ================= 4. MUTE TOGGLE ================= */
  function initMute() {
    var btn = $('#muteBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Audio.unlock();
      var m = !Audio.isMuted();
      Audio.setMuted(m);
      btn.classList.toggle('muted', m);
      btn.setAttribute('aria-pressed', String(!m));
      btn.setAttribute('aria-label', m ? 'تشغيل الصوت' : 'كتم الصوت');
      if (!m) Audio.click();
    });
  }

  /* ================= 5. GLOBAL INTERACTION SOUNDS ================= */
  function initSounds() {
    /* أول تفاعل = فتح قفل الصوت */
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      window.addEventListener(ev, function once() {
        Audio.unlock();
        window.removeEventListener(ev, once);
      }, { once: true, passive: true });
    });

    /* نقر على الأزرار والروابط */
    document.addEventListener('click', function (e) {
      var t = e.target.closest('.btn,.tab,.seg,.sfx-btn,.gal-item,.poster,.dev-chip,.mute-btn,.dc-close,.lb-close');
      if (!t) return;
      if (t.id === 'muteBtn') return;
      if (t.classList.contains('dev-chip')) { Audio.card(); return; }
      if (t.classList.contains('gal-item') || t.classList.contains('poster')) { Audio.swoosh(); return; }
      if (t.classList.contains('dc-close') || t.classList.contains('lb-close')) { Audio.close(); return; }
      if (t.classList.contains('tab') || t.classList.contains('seg')) { Audio.swoosh(); return; }
      Audio.click();
    }, true);

    /* صوت ظهور الأقسام */
    if ('IntersectionObserver' in window) {
      var seen = {};
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var id = en.target.id;
          if (seen[id]) return;
          seen[id] = 1;
          Audio.reveal();
          io.unobserve(en.target);
        });
      }, { threshold: 0.35 });
      $$('section[id]').forEach(function (s) { io.observe(s); });
    }
  }

  /* ================= 6. DEVELOPER MODAL ================= */
  function initDevModal() {
    var modal = $('#devModal');
    if (!modal) return;
    function open() {
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
      Audio.card();
      var c = $('.dc-close', modal);
      if (c) c.focus();
    }
    function close() {
      modal.classList.remove('open');
      document.body.style.overflow = '';
      Audio.close();
    }
    $$('[data-dev-open]').forEach(function (b) { b.addEventListener('click', open); });
    $$('[data-dev-close]', modal).forEach(function (b) { b.addEventListener('click', close); });
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
  }

  /* ================= 7. LIGHTBOX ================= */
  function initLightbox() {
    var lb = $('#lightbox');
    if (!lb) return;
    var img = $('img', lb);
    function open(src, alt) {
      img.src = src; img.alt = alt || '';
      lb.classList.add('open');
      document.body.style.overflow = 'hidden';
      Audio.swoosh();
    }
    function close() {
      lb.classList.remove('open');
      document.body.style.overflow = '';
      Audio.close();
    }
    $$('.gal-item').forEach(function (g) {
      g.addEventListener('click', function () {
        var i = $('img', g);
        open(i.getAttribute('data-full') || i.src, i.alt);
      });
    });
    $$('[data-lb-close]', lb).forEach(function (b) { b.addEventListener('click', close); });
    lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lb.classList.contains('open')) close();
    });
  }

  /* ================= 8. BOOT ================= */
  function boot() {
    initReveal();
    initParallax();
    initMute();
    initSounds();
    initDevModal();
    initLightbox();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
