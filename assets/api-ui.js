/* ============================================================
   MrNetwork Studio v6 — Settings / Queue / Models controller
   ============================================================ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var API = window.MrAPI, Q = window.MrQueue, M = window.MrModels, DB = window.MrDB;
  if (!API || !Q) return;

  function snd(n) {
    try {
      if (!window.MrAudio) return;
      if (window.MrAudio.unlock) window.MrAudio.unlock();
      if (window.MrAudio[n]) window.MrAudio[n]();
    } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ================= STATUS PILL ================= */
  function paintPill() {
    var pill = $('#apiPill');
    if (!pill) return;
    var st = API.status();
    pill.classList.toggle('live', st.live);
    pill.classList.toggle('demo', !st.live);
    var lbl = $('.lbl', pill);
    if (lbl) lbl.textContent = st.live ? 'متصل · ' + st.model : 'وضع Demo';
    pill.title = st.live
      ? 'متصل بـ' + st.providerAr + ' — ' + st.model
      : 'وضع Demo — اضغط لضبط مفتاح API';
  }

  /* ================= SETTINGS FORM ================= */
  var providerSel, endpointIn, keyIn, modelList, timeoutIn, tempIn, maxTokIn, fallbackIn,
      fbEnabledIn, fbProviderSel, fbKeyIn, fbModelIn;

  function renderModels() {
    if (!modelList) return;
    var c = API.load();
    var p = API.PROVIDERS[c.provider] || API.PROVIDERS.openai;
    modelList.innerHTML = p.models.map(function (m) {
      return '<div class="model-opt' + (m.id === c.model ? ' on' : '') + '" data-model="' + esc(m.id) + '" role="radio" tabindex="0" aria-checked="' + (m.id === c.model) + '">' +
        '<span class="mo-radio"></span>' +
        '<div class="mo-body">' +
        '<div class="mo-name">' + esc(m.ar) + ' <span class="mono">' + esc(m.id) + '</span></div>' +
        '<div class="mo-note">' + esc(m.note) + '</div>' +
        '<div class="mo-meta"><i>⚡ ' + esc(m.speed) + '</i><i>💰 ' + esc(m.cost) + '</i></div>' +
        '</div></div>';
    }).join('');
    $$('.model-opt', modelList).forEach(function (el) {
      function choose() {
        API.save({ model: el.dataset.model });
        renderModels(); paintPill(); paintBanner();
        snd('click');
      }
      el.addEventListener('click', choose);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
    });
  }

  function paintBanner() {
    var b = $('#connBanner');
    if (!b) return;
    var st = API.status();
    b.classList.toggle('live', st.live);
    var t = $('.cb-t', b), s = $('.cb-s', b), i = $('.cb-ico', b);
    if (st.live) {
      i.textContent = '✅';
      t.innerHTML = 'متصل فعلياً — <b>' + esc(st.providerAr) + '</b>';
      s.textContent = 'الموديل: ' + st.model + ' · المفتاح: ' + st.keyHint + ' · مهلة ' + Math.round(st.timeout / 1000) + 'ث';
    } else {
      i.textContent = '🎭';
      t.innerHTML = 'وضع <b>Demo</b> — التوليد محلي بدون نموذج';
      s.textContent = st.hasKey ? 'فيه مفتاح محفوظ بس الاتصال غير مُفعّل — فعّله من الزر تحت' : 'ضيف مفتاح API تحت لتشغيل النموذج الحقيقي';
    }
  }

  function fillForm() {
    var c = API.load();
    if (providerSel) providerSel.value = c.provider;
    if (endpointIn) endpointIn.value = c.endpoint;
    if (fallbackIn) fallbackIn.value = c.fallbackEndpoint || '';
    if (fbEnabledIn) fbEnabledIn.checked = !!c.fallbackEnabled;
    if (fbProviderSel) fbProviderSel.value = c.fallbackProvider || '';
    if (fbKeyIn) fbKeyIn.value = c.fallbackApiKey || '';
    if (fbModelIn) fbModelIn.value = c.fallbackModel || '';
    if (keyIn) keyIn.value = c.apiKey;
    if (timeoutIn) timeoutIn.value = Math.round(c.timeout / 1000);
    if (tempIn) tempIn.value = c.temperature;
    if (maxTokIn) maxTokIn.value = c.maxTokens;
    var note = $('#provNote');
    if (note) note.textContent = (API.PROVIDERS[c.provider] || {}).note || '';
    var fbNote = $('#fbNote');
    if (fbNote && API.fallbackConfig) {
      var fr = API.fallbackConfig(c).reason;
      if (fr === 'needs-own-key') fbNote.textContent = 'العنوان البديل على دومين مختلف: لازم مفتاح خاص بيه. مفتاح المزوّد الأساسي مش بيتبعت له.';
      else if (fr === 'same-key') fbNote.textContent = 'المفتاح البديل هو نفسه مفتاح المزوّد الأساسي — ده مرفوض على دومين تاني. حط مفتاح خاص بالمزوّد البديل.';
      else if (fr === 'own-credential') fbNote.textContent = 'جاهز: الطلب هيتبعت للعنوان البديل بمفتاحه الخاص.';
      else if (fr === 'same-origin') fbNote.textContent = 'العنوان البديل على نفس دومين المزوّد الأساسي، فبيستخدم نفس المفتاح.';
      else fbNote.textContent = 'مفتاح المزوّد الأساسي مش بيتبعت لعنوان على دومين تاني. لو العنوان البديل على دومين مختلف، لازم مفتاح خاص بيه.';
    }
    renderModels(); paintBanner(); paintPill();
  }

  function initSettings() {
    providerSel = $('#setProvider');
    endpointIn = $('#setEndpoint');
    fallbackIn = $('#setFallback');
    fbEnabledIn = $('#setFallbackEnabled');
    fbProviderSel = $('#setFallbackProvider');
    fbKeyIn = $('#setFallbackKey');
    fbModelIn = $('#setFallbackModel');
    keyIn = $('#setKey');
    modelList = $('#modelList');
    timeoutIn = $('#setTimeout');
    tempIn = $('#setTemp');
    maxTokIn = $('#setMaxTokens');
    if (!providerSel) return;

    providerSel.addEventListener('change', function () {
      var p = API.PROVIDERS[providerSel.value];
      API.save({ provider: providerSel.value, endpoint: p.endpoint, model: p.models[0].id });
      fillForm(); snd('click');
    });

    $('#setSave').addEventListener('click', function () {
      var patch = {
        endpoint: (endpointIn.value || '').trim(),
        fallbackEnabled: !!(fbEnabledIn && fbEnabledIn.checked),
        fallbackProvider: fbProviderSel ? fbProviderSel.value : '',
        fallbackEndpoint: fallbackIn ? (fallbackIn.value || '').trim() : '',
        fallbackApiKey: fbKeyIn ? (fbKeyIn.value || '').trim() : '',
        fallbackModel: fbModelIn ? (fbModelIn.value || '').trim() : '',
        apiKey: (keyIn.value || '').trim(),
        timeout: Math.max(5000, Math.min(180000, (parseFloat(timeoutIn.value) || 45) * 1000)),
        temperature: Math.max(0, Math.min(2, parseFloat(tempIn.value) || 0.95)),
        maxTokens: Math.max(64, Math.min(8000, parseInt(maxTokIn.value, 10) || 1400)),
        enabled: !!(keyIn.value || '').trim()
      };
      API.save(patch);
      fillForm();
      snd('win');
      toast('تم حفظ الإعدادات على جهازك', 'ok');
    });

    $('#setClear').addEventListener('click', function () {
      API.reset();
      fillForm();
      snd('click');
      toast('تم مسح المفتاح — رجعنا لوضع Demo', 'ok');
    });

    $('#setTest').addEventListener('click', function () {
      var out = $('#testOut');
      var btn = this;
      out.className = 'test-out on';
      out.innerHTML = '<div class="to-h">⏳ جاري اختبار الاتصال…</div><div class="to-b">POST ' + esc(API.load().endpoint) + '</div>';
      btn.disabled = true;
      snd('click');
      API.test().then(function (r) {
        btn.disabled = false;
        if (r.ok) {
          out.className = 'test-out on ok';
          out.innerHTML = '<div class="to-h">✅ الاتصال ناجح</div>' +
            '<div>الموديل <b>' + esc(r.model) + '</b> ردّ في <b>' + r.ms + 'ms</b>.</div>' +
            '<div class="to-b">' + esc(r.text) + '</div>';
          snd('win');
          if (window.MrComedy && window.MrComedy.confetti) window.MrComedy.confetti({ count: 40 });
        } else {
          out.className = 'test-out on bad';
          var e = r.error || {};
          out.innerHTML = '<div class="to-h">❌ فشل الاختبار</div>' +
            '<div>' + esc(e.ar || 'خطأ غير معروف') + '</div>' +
            (e.detail ? '<div class="to-b">' + esc(e.detail) + '</div>' : '') +
            '<div class="set-hint" style="margin-top:8px">' + (e.retryable ? 'الخطأ قابل لإعادة المحاولة — الطابور هيعيد تلقائياً.' : 'الخطأ غير قابل لإعادة المحاولة — راجع المفتاح أو اسم الموديل.') + '</div>';
          snd('lose');
        }
        paintBanner(); paintPill();
      });
    });

    fillForm();
  }

  /* ================= TOAST ================= */
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'mr-toast ' + (kind || '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('on'); });
    setTimeout(function () {
      t.classList.remove('on');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 320);
    }, 2600);
  }

  /* ================= QUEUE UI ================= */
  var qList, qCounts;

  function fmtDur(ms) {
    if (!ms || ms < 0) return '—';
    if (ms < 1000) return Math.round(ms) + 'ms';
    return (ms / 1000).toFixed(1) + 'ث';
  }

  function paintQueue(snap) {
    if (!qList) return;
    var s = snap || Q.snapshot();
    var c = s.counts;

    if (qCounts) {
      qCounts.innerHTML =
        '<span class="q-chip queued">في الانتظار <b>' + c.queued + '</b></span>' +
        '<span class="q-chip running">شغّالة <b>' + c.running + '</b></span>' +
        '<span class="q-chip retrying">إعادة <b>' + c.retrying + '</b></span>' +
        '<span class="q-chip done">تمت <b>' + c.done + '</b></span>' +
        '<span class="q-chip failed">فشلت <b>' + c.failed + '</b></span>';
    }

    /* عدّاد استخدام الجلسة + حالة قاطع الدائرة — من غير ما نزعم حصة المزوّد */
    var usage = $('#qUsage');
    if (usage && API.stats) {
      var st = API.stats();
      usage.innerHTML =
        '<span class="q-chip">طلبات <b>' + st.calls + '</b></span>' +
        '<span class="q-chip">نجحت <b>' + st.ok + '</b></span>' +
        '<span class="q-chip">فشلت <b>' + st.fail + '</b></span>' +
        '<span class="q-chip">tokens <b>' + (st.tokens || '—') + '</b></span>' +
        (st.fallbackHits ? '<span class="q-chip">مزوّد بديل <b>' + st.fallbackHits + '</b></span>' : '') +
        (st.breakerOpen
          ? '<span class="q-chip" style="border-color:rgba(214,69,69,.5);color:#e08a8a">قاطع الدائرة مفتوح <b>' + st.openFor + 'ث</b></span>'
          : '<span class="q-chip">قاطع الدائرة <b>مقفول</b></span>');
    }

    if (!s.tasks.length) {
      qList.innerHTML = '<div class="q-empty">الطابور فاضي — ولّد مشهد أو جرّب نموذج كوميدي وهتلاقي المهمة هنا.</div>';
      return;
    }

    var now = Date.now();
    qList.innerHTML = s.tasks.slice(0, 20).map(function (t) {
      var pct = t.status === 'done' ? 100
        : t.status === 'failed' ? 100
        : t.status === 'cancelled' ? 100
        : t.status === 'running' ? Math.min(92, 18 + t.attempts * 22)
        : t.status === 'retrying' ? 12
        : 4;
      var waitTxt = '';
      if (t.status === 'retrying' && t.nextAt) waitTxt = 'إعادة بعد ' + Math.max(0, (t.nextAt - now) / 1000).toFixed(1) + 'ث';
      else if (t.status === 'queued') waitTxt = 'في الانتظار';
      else if (t.waitMs) waitTxt = 'استغرقت ' + fmtDur(t.waitMs);

      var acts = '';
      if (t.status === 'queued' || t.status === 'running' || t.status === 'retrying') {
        acts += '<button class="q-btn danger" data-qcancel="' + t.id + '">إلغاء</button>';
      }
      if (t.status === 'failed' || t.status === 'cancelled') {
        acts += '<button class="q-btn" data-qretry="' + t.id + '">↻ إعادة محاولة</button>';
      }
      if (t.log && t.log.length) {
        acts += '<button class="q-btn" data-qlog="' + t.id + '">سجل المحاولات</button>';
      }

      return '<div class="q-item st-' + t.status + '">' +
        '<div class="q-top">' +
        '<span class="q-id">' + esc(t.id) + '</span>' +
        '<span class="q-label">' + esc(t.label) + '</span>' +
        '<span class="q-badge ' + t.status + '">' + statusAr(t.status) + '</span>' +
        '</div>' +
        '<div class="q-bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="q-meta">' +
        '<span>محاولة <b>' + t.attempts + '/' + t.maxAttempts + '</b></span>' +
        (waitTxt ? '<span>' + esc(waitTxt) + '</span>' : '') +
        (t.status === 'retrying' ? '<span>محاولة ' + t.attempts + ' من ' + t.maxAttempts + ' — إعادة بعد ' + Math.max(0, (t.nextAt - now) / 1000).toFixed(1) + ' ثانية</span>' : '') +
        '</div>' +
        (t.error ? '<div class="q-err">' + esc(t.error.ar) + (t.error.detail ? '<small>' + esc(t.error.detail) + '</small>' : '') + '</div>' : '') +
        (acts ? '<div class="q-acts">' + acts + '</div>' : '') +
        '</div>';
    }).join('');

    $$('[data-qcancel]', qList).forEach(function (b) {
      b.addEventListener('click', function () {
        Q.cancel(b.dataset.qcancel); snd('click'); toast('تم إلغاء المهمة', 'ok');
      });
    });
    $$('[data-qretry]', qList).forEach(function (b) {
      b.addEventListener('click', function () {
        Q.retry(b.dataset.qretry); snd('click'); toast('أُعيدت المهمة للطابور', 'ok');
      });
    });
    $$('[data-qlog]', qList).forEach(function (b) {
      b.addEventListener('click', function () {
        var t = Q.find(b.dataset.qlog);
        if (!t) return;
        var txt = (t.log || []).map(function (l) {
          var d = new Date(l.at);
          return '[' + d.toLocaleTimeString('ar-EG', { hour12: false }) + '] ' + l.msg;
        }).join('\n');
        alert('سجل المهمة ' + t.id + '\n\n' + txt);
      });
    });
  }

  function statusAr(s) {
    return { queued: 'في الانتظار', running: 'شغّالة', retrying: 'إعادة محاولة', done: 'تمت', failed: 'فشلت', cancelled: 'ملغاة' }[s] || s;
  }

  function initQueue() {
    qList = $('#qList');
    qCounts = $('#qCounts');
    if (!qList) return;

    Q.on(paintQueue);
    paintQueue();

    var conc = $('#qConc');
    if (conc) {
      conc.value = Q.cfg.concurrency;
      conc.addEventListener('change', function () {
        Q.setCfg({ concurrency: parseInt(conc.value, 10) || 2 });
        toast('التزامن بقى ' + Q.cfg.concurrency, 'ok');
      });
    }
    var clr = $('#qClear');
    if (clr) clr.addEventListener('click', function () { Q.clearFinished(); snd('click'); });

    // live ticker for countdowns
    setInterval(function () {
      var s = Q.snapshot();
      if (s.counts.retrying > 0 || s.counts.running > 0) paintQueue(s);
    }, 500);
  }

  /* ================= MODELS UI ================= */
  var curModel = 'multi';

  function initModels() {
    var grid = $('#mdlGrid');
    if (!grid) return;

    // populate genre + place selects from the DB
    var gSel = $('#mdlGenre'), pSel = $('#mdlSetting');
    if (gSel && !gSel.options.length) {
      gSel.innerHTML = DB.DB.genres.map(function (g) {
        return '<option value="' + g.id + '">' + g.em + ' ' + esc(g.ar) + '</option>';
      }).join('');
    }
    if (pSel && !pSel.options.length) {
      pSel.innerHTML = DB.DB.places.map(function (p) {
        return '<option>' + esc(p) + '</option>';
      }).join('');
    }

    grid.innerHTML = Object.keys(M.MODELS).map(function (k) {
      var m = M.MODELS[k];
      return '<div class="mdl-card' + (k === curModel ? ' on' : '') + '" data-mdl="' + k + '" role="button" tabindex="0">' +
        '<span class="mc-em">' + m.em + '</span>' +
        '<div class="mc-t">' + esc(m.ar) + '</div>' +
        '<div class="mc-d">' + modelDesc(k) + '</div>' +
        '</div>';
    }).join('');

    $$('.mdl-card', grid).forEach(function (el) {
      function choose() {
        curModel = el.dataset.mdl;
        $$('.mdl-card', grid).forEach(function (x) { x.classList.toggle('on', x === el); });
        snd('click');
      }
      el.addEventListener('click', choose);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
    });

    var runBtn = $('#mdlRun');
    if (runBtn) runBtn.addEventListener('click', runModel);
  }

  function modelDesc(k) {
    return {
      multi: 'مشهد كامل بشخصيات متعددة وحوار موزّع',
      duo: 'حوار A/B متبادل ينتهي بضربة',
      endings: 'نفس المشهد بثلاث نبرات مختلفة',
      failed: 'نسخة مضحكة من مشهد فشل تراكمياً',
      series: 'ثلاث حلقات مترابطة مع Cliffhanger'
    }[k] || '';
  }

  function runModel() {
    var out = $('#mdlOut');
    var btn = $('#mdlRun');
    if (!out) return;

    var subject = ($('#mdlSubject') && $('#mdlSubject').value || '').trim();
    if (subject.length < 3) {
      out.innerHTML = '<div class="mo-empty" style="color:#F0796A">اكتب فكرة المشهد الأول — 3 أحرف على الأقل.</div>';
      if ($('#mdlSubject')) $('#mdlSubject').focus();
      snd('lose');
      return;
    }

    var genreId = ($('#mdlGenre') && $('#mdlGenre').value) || 'deadpan';
    var g = DB.DB.genres.filter(function (x) { return x.id === genreId; })[0] || DB.DB.genres[0];
    var setting = ($('#mdlSetting') && $('#mdlSetting').value) || DB.pick(DB.DB.places);
    var castN = parseInt(($('#mdlCast') && $('#mdlCast').value) || '3', 10);
    var beats = parseInt(($('#mdlBeats') && $('#mdlBeats').value) || '5', 10);

    var castList = DB.pickN(DB.DB.firstNames, castN).map(function (n, i) {
      return { name: n, quirk: DB.pick(DB.DB.quirks), voice: DB.pick(DB.DB.voices) };
    });

    var opts = {
      subject: subject, setting: setting, genreAr: g.ar, genre: g.id,
      tone: 'مصري شعبي', char: castList[0], other: castList[1] || null,
      castList: castList, cast: castN, beats: beats
    };

    btn.disabled = true;
    out.innerHTML = '<div class="mo-empty">⏳ المهمة اتضافت للطابور…</div>';

    var id = Q.add('model', M.MODELS[curModel].ar + ' — ' + subject.slice(0, 26), { kind: curModel, opts: opts });

    // poll for completion
    var iv = setInterval(function () {
      var t = Q.find(id);
      if (!t) { clearInterval(iv); btn.disabled = false; return; }
      if (t.status === 'done') {
        clearInterval(iv); btn.disabled = false;
        renderModelOut(out, t.result, curModel);
        snd('win');
        if (window.MrComedy && window.MrComedy.confetti) window.MrComedy.confetti({ count: 45 });
        if (window.zikoSay) window.zikoSay('generate');
      } else if (t.status === 'failed' || t.status === 'cancelled') {
        clearInterval(iv); btn.disabled = false;
        out.innerHTML = '<div class="mo-empty" style="color:#F0796A">' +
          (t.status === 'cancelled' ? 'أُلغيت المهمة.' : 'فشلت: ' + esc(t.error && t.error.ar)) +
          '<br><small style="color:var(--muted)">جرّب تاني من لوحة الطابور.</small></div>';
        snd('lose');
      } else if (t.status === 'retrying') {
        out.innerHTML = '<div class="mo-empty">⏳ محاولة ' + t.attempts + ' من ' + t.maxAttempts +
          ' — إعادة بعد ' + Math.max(0, (t.nextAt - Date.now()) / 1000).toFixed(1) + ' ثانية…</div>';
      }
    }, 220);
  }

  function renderModelOut(out, res, kind) {
    var d = res.data;
    var liveTag = res.live
      ? '<span class="live-tag real">● نموذج حقيقي · ' + esc(res.model || '') + ' · ' + res.ms + 'ms</span>'
      : '<span class="live-tag demo">○ Demo محلي</span>';
    var h = '';

    if (kind === 'multi') {
      h += '<div class="mo-title">' + esc(d.title) + liveTag + '</div>';
      h += '<div style="font-size:11.5px;color:var(--muted);margin-bottom:10px">الشخصيات: ' + d.cast.map(esc).join(' · ') + '</div>';
      d.beats.forEach(function (b) {
        h += '<div class="mo-beat' + (b.stage === 'ضربة' ? ' punch' : '') + '">' +
          '<div class="mb-h"><b>ضربة ' + b.no + '</b><span>' + esc(b.stage) + '</span><span>🎬 ' + esc(b.shot) + '</span><span>🎥 ' + esc(b.cam) + '</span><span>⏱ ' + b.dur + 's</span><span>🔊 ' + esc(b.sfx) + '</span></div>' +
          '<div class="mb-t"><span class="who">' + esc(b.who) + ':</span> ' + esc(b.line) + '</div>' +
          '</div>';
      });
    } else if (kind === 'duo') {
      h += '<div class="mo-title">' + esc(d.title) + liveTag + '</div>';
      h += '<div style="font-size:11.5px;color:var(--muted);margin-bottom:10px">A = ' + esc(d.A) + ' · B = ' + esc(d.B) + '</div>';
      d.lines.forEach(function (l) {
        h += '<div class="mo-beat">' +
          '<div class="mb-h"><b>' + l.no + '</b><span>' + esc(l.who) + '</span><span>🎬 ' + esc(l.shot) + '</span><span>⏱ ' + l.dur + 's</span></div>' +
          '<div class="mb-t"><span class="who">' + esc(l.name) + ':</span> ' + esc(l.text) + '</div>' +
          '</div>';
      });
    } else if (kind === 'endings') {
      h += '<div class="mo-title">' + esc(d.title) + liveTag + '</div>';
      d.endings.forEach(function (e) {
        h += '<div class="mo-beat">' +
          '<div class="mb-h"><b>النهاية ' + e.no + '</b><span>' + esc(e.mood) + '</span><span>🎬 ' + esc(e.shot) + '</span><span>🔊 ' + esc(e.sfx) + '</span></div>' +
          '<div class="mb-t">' + esc(e.text) + '</div>' +
          '</div>';
      });
    } else if (kind === 'failed') {
      h += '<div class="mo-title">' + esc(d.title) + liveTag + '</div>';
      d.fails.forEach(function (f) {
        h += '<div class="mo-beat"><div class="mb-h"><b>فشل ' + f.no + '</b></div><div class="mb-t">' + esc(f.text) + '</div></div>';
      });
      h += '<div class="mo-beat punch"><div class="mb-h"><b>الدرس</b></div><div class="mb-t">' + esc(d.lesson) + '</div></div>';
    } else if (kind === 'series') {
      h += '<div class="mo-title">' + esc(d.title) + liveTag + '</div>';
      d.episodes.forEach(function (e) {
        h += '<div class="mo-beat">' +
          '<div class="mb-h"><b>الحلقة ' + e.no + '</b><span>' + esc(e.title) + '</span></div>' +
          '<div class="mb-t"><b style="color:var(--gold)">تأسيس:</b> ' + esc(e.setup) + '<br>' +
          '<b style="color:var(--red)">ضربة:</b> ' + esc(e.punch) + '<br>' +
          '<b style="color:#7FD1E8">Cliffhanger:</b> ' + esc(e.cliff) + '</div>' +
          '</div>';
      });
    }

    if (res.live && res.raw) {
      h += '<div class="mo-raw"><div class="mr-h">● نص الموديل الحقيقي</div>' + esc(res.raw) + '</div>';
    }
    out.innerHTML = h;
  }

  /* ================= DB EXPLORER ================= */
  function initDB() {
    var statsEl = $('#dbStats');
    if (!statsEl) return;
    var st = DB.stats();
    statsEl.innerHTML =
      '<div class="db-stat"><b>' + st.total + '</b><span>إجمالي المدخلات</span></div>' +
      '<div class="db-stat"><b>' + st.genres + '</b><span>نوع كوميديا</span></div>' +
      '<div class="db-stat"><b>' + st.jokes + '</b><span>نكتة</span></div>' +
      '<div class="db-stat"><b>' + st.categories + '</b><span>فئة</span></div>';

    var sel = $('#dbCat');
    if (sel) {
      sel.innerHTML = '<option value="all">كل الفئات</option>' + DB.categories().map(function (c) {
        return '<option value="' + c.id + '">' + esc(c.ar) + ' (' + c.n + ')</option>';
      }).join('');
    }

    var inp = $('#dbSearch'), res = $('#dbResults');
    function paint() {
      var q = inp ? inp.value : '';
      var cat = sel ? sel.value : 'all';
      var rows = DB.search(q, cat).slice(0, 60);
      if (!rows.length) {
        res.innerHTML = '<div class="db-none">مفيش نتائج — جرّب كلمة تانية.</div>';
        return;
      }
      res.innerHTML = rows.map(function (r) {
        return '<div class="db-row"><span class="dr-cat">' + esc(r.catAr) + '</span>' + esc(r.text) +
          (r.extra ? '<span class="dr-x">' + esc(r.extra) + '</span>' : '') + '</div>';
      }).join('');
    }
    if (inp) inp.addEventListener('input', paint);
    if (sel) sel.addEventListener('change', paint);
    paint();
  }

  /* ================= REGISTER QUEUE HANDLERS ================= */
  Q.register('model', function (task) {
    return M.run(task.payload.kind, task.payload.opts);
  });

  Q.register('scene', function (task) {
    var o = task.payload.opts;
    if (API.isLive()) {
      return API.call({
        messages: [
          { role: 'system', content: M.SYSTEM },
          { role: 'user', content: 'اكتب مشهداً كوميدياً سينمائياً عن: ' + o.subject + ' في ' + o.setting + ' بنوع ' + o.genreAr + '، ' + o.beats + ' ضربات. كل ضربة: [ضربة N] الشخصية: «الحوار» | اللقطة | الكاميرا | المدة | المؤثر.' }
        ]
      }).then(function (r) { return { live: true, raw: r.text, ms: r.ms, model: r.model }; });
    }
    return new Promise(function (res) {
      setTimeout(function () { res({ live: false, raw: null, ms: 0 }); }, 300 + Math.random() * 400);
    });
  });

  /* ================= BOOT ================= */
  function boot() {
    initSettings();
    initQueue();
    initModels();
    initDB();
    paintPill();

    var pill = $('#apiPill');
    if (pill) pill.addEventListener('click', function () {
      var s = $('#settings');
      if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
      snd('click');
    });

    // refresh pill when settings change elsewhere
    setInterval(paintPill, 3000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.MrUI = { toast: toast, paintPill: paintPill, paintQueue: paintQueue };
})();
