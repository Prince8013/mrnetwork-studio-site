/* ============================================================
   MrNetwork Studio v7 — Live Streaming (SSE) controller
   - بث حقيقي عبر MrAPI.stream() مع onDelta
   - يمر عبر نفس الطابور (MrQueue) بنفس الحالات والـretry
   - استكمال من آخر نقطة عند الفشل في المنتصف
   - fallback لطلب عادي لو المزوّد لا يدعم البث
   - وضع Demo: محاكاة كتابة تدريجية بنفس الواجهة والعدّادات
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var API = window.MrAPI, Q = window.MrQueue, DB = window.MrDB;
  if (!API || !Q) return;

  var curId = null, pollIv = null, startedAt = 0, follow = true, lastLen = 0, lastTick = 0, lastChars = 0, speed = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function snd(n) {
    try {
      if (!window.MrAudio) return;
      if (window.MrAudio.unlock) window.MrAudio.unlock();
      if (window.MrAudio[n]) window.MrAudio[n]();
    } catch (e) {}
  }

  /* ---------- genres ---------- */
  function populateGenres() {
    var sel = $('#stGenre');
    if (!sel || sel.options.length) return;
    if (DB && DB.DB && DB.DB.genres) {
      sel.innerHTML = DB.DB.genres.map(function (g) {
        return '<option value="' + g.id + '">' + g.em + ' ' + esc(g.ar) + '</option>';
      }).join('');
    }
  }

  function genreAr(id) {
    if (DB && DB.DB && DB.DB.genres) {
      var g = DB.DB.genres.filter(function (x) { return x.id === id; })[0];
      if (g) return g.ar;
    }
    return id;
  }

  /* ---------- prompt ---------- */
  function buildMessages(o) {
    var sys = (window.MrModels && window.MrModels.SYSTEM) ||
      'أنت «زيكو»، كاتب كوميديا سينمائية عربي محترف. اكتب بالعربية. لا تستخدم placeholders.';
    var user = 'اكتب مشهداً كوميدياً سينمائياً عن: ' + o.subject + ' بنوع ' + o.genreAr + '، ' + o.beats + ' ضربات.\n' +
      'كل ضربة في سطر بالشكل:\n[ضربة N] الشخصية: «الحوار» | اللقطة: ... | الكاميرا: ... | المدة: X.Xs | المؤثر: ...';
    return [{ role: 'system', content: sys }, { role: 'user', content: user }];
  }

  /* ---------- demo text ---------- */
  function demoText(o) {
    var lines = [];
    lines.push('العنوان: ' + o.subject + ' — ' + o.genreAr);
    lines.push('');
    if (window.MrComedy && window.MrComedy.buildScene) {
      var ch = { name: 'عم صابر', quirk: 'بيقول «يعني» قبل كل جملة', voice: 'جهوري بطيء', seed: 481920 };
      var sc = window.MrComedy.buildScene({
        subject: o.subject, setting: 'كورنيش النيل', genre: o.genre,
        tone: 'مصري شعبي', beats: o.beats, char: ch, other: { name: 'نوسة' }
      });
      sc.beats.forEach(function (b) {
        lines.push('[ضربة ' + b.no + '] ' + (b.who ? b.who + ': ' : '') + '«' + b.text + '» | اللقطة: ' +
          b.shot + ' | الكاميرا: ' + b.cam + ' | المدة: ' + b.dur + 's | المؤثر: ' + (b.sfx || 'Ba-Dum-Tss'));
      });
    } else {
      for (var i = 1; i <= o.beats; i++) {
        lines.push('[ضربة ' + i + '] «' + o.subject + '؟ سهلة.» | اللقطة: لقطة متوسطة | الكاميرا: ثابت | المدة: 1.8s | المؤثر: Pop');
      }
    }
    return lines.join('\n');
  }

  function demoStream(o, ctx, signal) {
    return new Promise(function (resolve, reject) {
      var full = demoText(o);
      var i = 0, t0 = Date.now(), ttfb = 0, chunks = 0;
      function tick() {
        if (signal && signal.aborted) { reject({ kind: 'timeout', retryable: false, ar: 'أُلغي البث' }); return; }
        if (i >= full.length) {
          resolve({ live: false, text: full, ms: Date.now() - t0, ttfb: ttfb || (Date.now() - t0), chunks: chunks, model: 'demo' });
          return;
        }
        var step = 3 + Math.floor(Math.random() * 4);
        if (!chunks) ttfb = Date.now() - t0; // زمن أول chunk حقيقي في المحاكاة المحلية
        ctx.onDelta(full.slice(i, i + step));
        chunks++;
        i += step;
        setTimeout(tick, 16 + Math.random() * 26);
      }
      setTimeout(tick, 120);
    });
  }

  /* ---------- queue handler ---------- */
  Q.register('stream', function (task, signal, ctx) {
    var o = task.payload.opts;
    var prior = ctx.partial();

    if (API.isLive()) {
      var messages = buildMessages(o);
      if (prior) {
        messages.push({ role: 'assistant', content: prior });
        messages.push({ role: 'user', content: 'أكمل من حيث توقفت بالضبط. لا تكرر ما كتبته سابقاً.' });
      }
      return API.stream({
        messages: messages, signal: signal,
        idleTimeout: (o.idle || 20) * 1000, onDelta: ctx.onDelta
      }).then(function (r) {
        task.meta = { ttfb: r.ttfb, chunks: r.chunks, model: r.model, resumed: !!prior, streamed: r.streamed };
        return { live: true, text: r.text, ms: r.ms, ttfb: r.ttfb, chunks: r.chunks, model: r.model, resumed: !!prior };
      }).catch(function (e) {
        /* fallback لطلب عادي لو المزوّد رفض البث (خطأ غير قابل لإعادة المحاولة) */
        if (e && e.retryable === false && e.kind !== 'demo' && !prior) {
          return API.call({ messages: buildMessages(o), signal: signal }).then(function (r) {
            ctx.onDelta(r.text);
            task.meta = { fallback: true, model: r.model };
            return { live: true, text: r.text, ms: r.ms, model: r.model, fallback: true };
          });
        }
        throw e;
      });
    }
    return demoStream(o, ctx, signal).then(function (r) {
      task.meta = { ttfb: r.ttfb, chunks: r.chunks, model: 'demo', streamed: false, simulated: true };
      return r;
    });
  });

  /* ---------- UI ---------- */
  function setBadge(txt, cls) {
    var b = $('#stBadge');
    if (!b) return;
    b.textContent = txt;
    b.className = 'st-badge' + (cls ? ' ' + cls : '');
  }

  function paintStats(t) {
    var el = $('#stStats');
    if (!el) return;
    var txt = (t && t.partial) || '';
    var chars = txt.length;
    var words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    var elapsed = startedAt ? (Date.now() - startedAt) / 1000 : 0;
    var now = Date.now();
    if (now - lastTick > 400) {
      var inst = (chars - lastChars) / ((now - lastTick) / 1000);
      speed = speed ? speed * 0.6 + inst * 0.4 : inst;
      lastTick = now; lastChars = chars;
    }
    var ttfb = t && t.meta && t.meta.ttfb ? t.meta.ttfb + 'ms' : '—';
    var chunks = t && t.meta && t.meta.chunks ? t.meta.chunks : '—';
    el.innerHTML =
      '<span class="st-chip">أحرف <b>' + chars + '</b></span>' +
      '<span class="st-chip">كلمات <b>' + words + '</b></span>' +
      '<span class="st-chip">الزمن <b>' + elapsed.toFixed(1) + 'ث</b></span>' +
      '<span class="st-chip">السرعة <b>' + Math.max(0, Math.round(speed)) + ' حرف/ث</b></span>' +
      '<span class="st-chip">أول chunk <b>' + ttfb + '</b></span>' +
      '<span class="st-chip">chunks <b>' + chunks + '</b></span>';
  }

  function render() {
    var t = Q.find(curId);
    var out = $('#stOut');
    if (!out) return;
    if (!t) return;
    var txt = t.partial || '';
    var running = t.status === 'running' || t.status === 'retrying' || t.status === 'queued';

    var nearBottom = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
    if (follow || nearBottom) follow = true;

    out.innerHTML = '<span class="st-text">' + esc(txt) + '</span>' +
      (running ? '<span class="st-caret" aria-hidden="true"></span>' : '');

    if (follow) out.scrollTop = out.scrollHeight;
    var fb = $('#stFollow');
    if (fb) fb.style.display = follow ? 'none' : 'block';

    paintStats(t);

    if (t.status === 'done') {
      stopPoll();
      setBadge('تم ✓', 'ok');
      $('#stStart').disabled = false;
      $('#stStop').disabled = true;
      $('#stAgain').disabled = false;
      snd('win');
      if (window.MrComedy && window.MrComedy.confetti) window.MrComedy.confetti({ count: 40 });
      if (window.zikoSay) window.zikoSay('generate');
    } else if (t.status === 'failed') {
      stopPoll();
      setBadge('فشل ✕', 'bad');
      $('#stStart').disabled = false;
      $('#stStop').disabled = true;
      $('#stAgain').disabled = false;
      out.innerHTML += '<div class="st-err">' + esc((t.error && t.error.ar) || 'خطأ') +
        (t.error && t.error.detail ? '<small>' + esc(t.error.detail) + '</small>' : '') +
        '<small>النص اللي وصل محفوظ فوق — تقدر تعيد المحاولة من لوحة الطابور للاستكمال.</small></div>';
      snd('lose');
    } else if (t.status === 'cancelled') {
      stopPoll();
      setBadge('متوقف ■', 'warn');
      $('#stStart').disabled = false;
      $('#stStop').disabled = true;
      $('#stAgain').disabled = false;
    } else if (t.status === 'retrying') {
      setBadge('إعادة محاولة…', 'warn');
      var wait = t.nextAt ? Math.max(0, (t.nextAt - Date.now()) / 1000).toFixed(1) : '0';
      out.innerHTML = '<span class="st-text">' + esc(txt) + '</span>' +
        '<div class="st-retry">⟳ محاولة ' + t.attempts + ' من ' + t.maxAttempts + ' — إعادة بعد ' + wait + ' ثانية' +
        (txt ? ' (استكمال من آخر نقطة)' : '') + '</div>';
    } else if (t.status === 'running') {
      setBadge('زيكو بيكتب…', 'live');
    } else {
      setBadge('في الانتظار…', 'warn');
    }
  }

  function stopPoll() { if (pollIv) { clearInterval(pollIv); pollIv = null; } }
  function startPoll() { stopPoll(); pollIv = setInterval(render, 90); }

  function start() {
    var subject = ($('#stSubject').value || '').trim();
    if (subject.length < 3) {
      $('#stOut').innerHTML = '<div class="empty" style="color:#F0796A">اكتب فكرة المشهد الأول — 3 أحرف على الأقل.</div>';
      $('#stSubject').focus();
      snd('lose');
      return;
    }
    var genre = $('#stGenre').value || 'deadpan';
    var beats = parseInt($('#stBeats').value, 10) || 5;
    var idle = parseInt($('#stIdle').value, 10) || 20;

    var o = { subject: subject, genre: genre, genreAr: genreAr(genre), beats: beats, idle: idle };

    $('#stOut').innerHTML = '<div class="empty">⏳ المهمة اتضافت للطابور…</div>';
    $('#stStart').disabled = true;
    $('#stStop').disabled = false;
    $('#stAgain').disabled = true;
    setBadge('في الانتظار…', 'warn');
    follow = true; speed = 0; lastChars = 0; lastTick = Date.now();
    startedAt = Date.now();
    snd('click');

    curId = Q.add('stream', 'بث — ' + subject.slice(0, 26), { opts: o });
    startPoll();
  }

  function stop() {
    if (!curId) return;
    Q.cancel(curId);
    snd('click');
  }

  function again() {
    if (!curId) { start(); return; }
    var t = Q.find(curId);
    if (t && (t.status === 'failed' || t.status === 'cancelled')) {
      /* إعادة مع الاستكمال: نمسح النص الجزئي لبداية نظيفة */
      t.partial = '';
      Q.retry(curId);
      startedAt = Date.now(); speed = 0; lastChars = 0; lastTick = Date.now();
      $('#stStart').disabled = true;
      $('#stStop').disabled = false;
      $('#stAgain').disabled = true;
      setBadge('في الانتظار…', 'warn');
      startPoll();
    } else {
      start();
    }
  }

  function boot() {
    populateGenres();
    var s = $('#stStart'), st = $('#stStop'), ag = $('#stAgain');
    if (!s) return;
    s.addEventListener('click', start);
    st.addEventListener('click', stop);
    ag.addEventListener('click', again);

    var beats = $('#stBeats');
    if (beats) beats.addEventListener('input', function () {
      var v = $('#stBeatsVal'); if (v) v.textContent = beats.value;
    });

    var out = $('#stOut');
    if (out) out.addEventListener('scroll', function () {
      var nearBottom = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
      follow = nearBottom;
      var fb = $('#stFollow');
      if (fb) fb.style.display = follow ? 'none' : 'block';
    });
    var fb = $('#stFollow');
    if (fb) fb.addEventListener('click', function () {
      follow = true; out.scrollTop = out.scrollHeight; fb.style.display = 'none';
    });

    /* populate genres when the tab is opened */
    var tabBtn = document.querySelector('[data-tab="stream"]');
    if (tabBtn) tabBtn.addEventListener('click', populateGenres);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
