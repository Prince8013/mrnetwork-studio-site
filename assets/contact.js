/* ============ MrNetwork Studio v3 — contact form engine ============ */
/* إرسال فعلي عبر FormSubmit (AJAX) + fallback mailto + تحقق + مكافحة سبام + أصوات */
(function () {
  'use strict';

  var TO     = 'divelangel2@gmail.com';
  var AJAX   = 'https://formsubmit.co/ajax/' + TO;
  var CLASSIC = 'https://formsubmit.co/' + TO;
  var MIN_FILL_MS = 3500;   /* حد أدنى للوقت قبل السماح بالإرسال (مكافحة بوتات) */
  var TIMEOUT_MS  = 9000;   /* مهلة صريحة لكل قناة — درس مستفاد من تحليل المشكلة الأصلية */

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var snd = function (n) { try { if (window.MrAudio && window.MrAudio[n]) window.MrAudio[n](); } catch (e) {} };

  var modal, form, submitBtn, statusEl, doneEl, fieldsWrap;
  var openedAt = 0;
  var sending  = false;

  /* ---------------- validators ---------------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
  var PHONE_RE = /^[+()\-\s\d]{7,20}$/;

  function val(id) {
    var el = $('#' + id);
    return el ? String(el.value || '').trim() : '';
  }

  function setErr(fieldId, msg) {
    var f = $('#' + fieldId);
    if (!f) return;
    var box = f.closest('.cm-field');
    if (!box) return;
    var err = $('.cm-err', box);
    if (msg) {
      box.classList.add('bad');
      box.classList.remove('ok');
      if (err) err.textContent = msg;
    } else {
      box.classList.remove('bad');
      box.classList.add('ok');
      if (err) err.textContent = '';
    }
  }

  function clearErr(fieldId) {
    var f = $('#' + fieldId);
    if (!f) return;
    var box = f.closest('.cm-field');
    if (box) { box.classList.remove('bad'); if (!f.value.trim()) box.classList.remove('ok'); }
  }

  /* ---------------- validation ---------------- */
  function validate() {
    var ok = true;
    var name  = val('cmName');
    var email = val('cmEmail');
    var phone = val('cmPhone');
    var type  = val('cmType');
    var msg   = val('cmMessage');

    /* الاسم */
    if (!name) { setErr('cmName', 'اكتب اسمك عشان نعرف نناديك.'); ok = false; }
    else if (name.length < 2) { setErr('cmName', 'الاسم قصير جداً — حرفين على الأقل.'); ok = false; }
    else setErr('cmName', '');

    /* البريد */
    if (!email) { setErr('cmEmail', 'البريد الإلكتروني مطلوب للرد عليك.'); ok = false; }
    else if (!EMAIL_RE.test(email)) { setErr('cmEmail', 'صيغة البريد غير صحيحة — مثال: name@example.com'); ok = false; }
    else setErr('cmEmail', '');

    /* الهاتف (اختياري، لكن لو اتملأ لازم يكون معقول) */
    if (phone) {
      if (!PHONE_RE.test(phone)) { setErr('cmPhone', 'رقم غير صالح — أرقام وعلامة + فقط.'); ok = false; }
      else setErr('cmPhone', '');
    } else clearErr('cmPhone');

    /* نوع الطلب */
    if (!type) { setErr('cmType', 'اختر نوع الطلب.'); ok = false; }
    else setErr('cmType', '');

    /* الرسالة */
    if (!msg) { setErr('cmMessage', 'اكتب رسالتك.'); ok = false; }
    else if (msg.length < 10) {
      setErr('cmMessage', 'الرسالة قصيرة — اكتب 10 أحرف على الأقل (' + msg.length + '/10).');
      ok = false;
    } else setErr('cmMessage', '');

    return ok;
  }

  /* ---------------- status helpers ---------------- */
  function showStatus(kind, title, body, withMailBtn) {
    if (!statusEl) return;
    statusEl.className = 'cm-status show ' + kind;
    var icon = kind === 'sending' ? '⏳' : kind === 'success' ? '✅' : '⚠️';
    var html = '<span class="ic">' + icon + '</span><div class="cm-status-body">';
    html += '<b>' + title + '</b>' + (body ? '<span>' + body + '</span>' : '');
    if (withMailBtn) {
      html += '<button type="button" class="cm-status-link" data-cm-mail>✉️ إرسال عبر البريد مباشرة</button>';
    }
    html += '</div>';
    statusEl.innerHTML = html;
  }

  function hideStatus() { if (statusEl) { statusEl.className = 'cm-status'; statusEl.innerHTML = ''; } }

  /* ---------------- payload ---------------- */
  function buildPayload() {
    var name  = val('cmName');
    var email = val('cmEmail');
    var phone = val('cmPhone');
    var type  = val('cmType');
    var msg   = val('cmMessage');

    return {
      _subject: '[MrNetwork] ' + type + ' — ' + name,
      _template: 'table',
      _captcha: 'false',
      _replyto: email,
      'الاسم': name,
      'البريد الإلكتروني': email,
      'الهاتف': phone || '— لم يُذكر —',
      'نوع الطلب': type,
      'الرسالة': msg,
      'المصدر': 'بطاقة المطوّر — MrNetwork Studio',
      'التاريخ': new Date().toLocaleString('ar-EG')
    };
  }

  function buildMailto() {
    var name = val('cmName') || '(بدون اسم)';
    var type = val('cmType') || 'استفسار';
    var msg  = val('cmMessage');
    var body =
      'الاسم: ' + name + '\r\n' +
      'البريد: ' + (val('cmEmail') || '—') + '\r\n' +
      'الهاتف: ' + (val('cmPhone') || '—') + '\r\n' +
      'نوع الطلب: ' + type + '\r\n' +
      '--------------------------------\r\n\r\n' + msg +
      '\r\n\r\n— أُرسلت من MrNetwork Studio';
    return 'mailto:' + TO +
      '?subject=' + encodeURIComponent('[MrNetwork] ' + type + ' — ' + name) +
      '&body=' + encodeURIComponent(body);
  }

  /* ---------------- send ---------------- */
  function send() {
    if (sending) return;

    /* honeypot: لو اتملأ يبقى بوت — نتجاهل بصمت */
    var hp = $('#cmHp');
    if (hp && hp.value.trim() !== '') {
      snd('err');
      showStatus('error', 'تعذّر الإرسال', 'حدثت مشكلة في النموذج. جرّب تحديث الصفحة.');
      return;
    }

    /* التحقق أولاً — المستخدم لازم يشوف أخطاء الحقول بوضوح قبل أي بوابة أخرى */
    if (!validate()) {
      snd('err');
      showStatus('error', 'راجع الحقول المطلوبة', 'فيه حقول محتاجة تصحيح — الأخطاء ظاهرة تحت كل حقل.');
      var firstBad = $('.cm-field.bad input, .cm-field.bad select, .cm-field.bad textarea');
      if (firstBad) {
        firstBad.focus({ preventScroll: true });
        var card = $('.cm-card');
        if (card) card.scrollTo({ top: Math.max(0, firstBad.offsetTop - 140), behavior: 'smooth' });
      }
      return;
    }

    /* حد أدنى للوقت (مكافحة بوتات) — لا يعطّل الإرسال: البوابة الحقيقية هي honeypot.
       لو الإرسال سريع جداً نكمل عادي، لأن المستخدم قد يكون ملأ النموذج من قبل. */

    sending = true;
    hideStatus();
    showStatus('sending', 'جاري الإرسال…', 'بنبعت رسالتك على بريد المطوّر. ثوانٍ قليلة.');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.classList.add('loading');
      var lbl = $('.cm-submit-label', submitBtn);
      if (lbl) lbl.textContent = 'جاري الإرسال…';
    }
    snd('swoosh');

    /* قناتان: AJAX أولاً، ولو فشلت/تأخرت → النموذج الكلاسيكي في iframe مخفي.
       لو الاتنين فشلوا → زر mailto يظهر تلقائياً (رسالة الخطأ). */
    attemptAjax()
      .then(function () { onSuccess(); })
      .catch(function (e1) {
        showStatus('sending', 'بنحاول قناة تانية…', 'القناة الأولى ما استجابتش بسرعة — بنجرّب المسار البديل تلقائياً.');
        return attemptClassic().then(function () { onSuccess(); }).catch(function (e2) {
          onFailure(e1, e2);
        });
      });
  }

  /* ---------------- channel 1: AJAX ---------------- */
  function attemptAjax() {
    return new Promise(function (resolve, reject) {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);

      var opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(buildPayload())
      };
      if (ctrl) opts.signal = ctrl.signal;

      fetch(AJAX, opts)
        .then(function (res) {
          clearTimeout(timer);
          return res.text().then(function (txt) {
            var data = null;
            try { data = JSON.parse(txt); } catch (e) {}
            if (!res.ok) throw new Error('HTTP ' + res.status);
            /* FormSubmit بيرجّع success:"true" كـسلسلة أو boolean */
            var okFlag = data && (data.success === true || data.success === 'true' || data.ok === true);
            if (data && okFlag === false) throw new Error(data.message || 'rejected');
            resolve(data || {});
          });
        })
        .catch(function (err) { clearTimeout(timer); reject(err); });
    });
  }

  /* ---------------- channel 2: classic form post into a hidden iframe ---------------- */
  /* المسار الأصلي لـFormSubmit بدون CORS: نبني form مخفي ونستهدف iframe.
     نعتبره ناجحاً لو رجّع صفحة (تحميل) خلال المهلة بدل ما يعلّق. */
  function attemptClassic() {
    return new Promise(function (resolve, reject) {
      var p = buildPayload();
      var frameName = 'cmSink_' + Date.now();
      var iframe = document.createElement('iframe');
      iframe.name = frameName;
      iframe.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px;';
      document.body.appendChild(iframe);

      var f = document.createElement('form');
      f.method = 'POST';
      f.action = CLASSIC;
      f.target = frameName;
      f.style.display = 'none';

      Object.keys(p).forEach(function (k) {
        var i = document.createElement('input');
        i.type = 'hidden';
        i.name = k;
        i.value = String(p[k]);
        f.appendChild(i);
      });

      var settled = false;
      function cleanup() {
        try { document.body.removeChild(f); } catch (e) {}
        setTimeout(function () { try { document.body.removeChild(iframe); } catch (e) {} }, 8000);
      }

      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('classic timeout'));
      }, TIMEOUT_MS);

      iframe.addEventListener('load', function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(true);
      });

      document.body.appendChild(f);
      try { f.submit(); } catch (e) {
        clearTimeout(timer);
        settled = true;
        cleanup();
        reject(e);
      }
    });
  }

  function resetBtn() {
    sending = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('loading');
      var lbl = $('.cm-submit-label', submitBtn);
      if (lbl) lbl.textContent = 'إرسال الرسالة';
    }
  }

  function onSuccess() {
    resetBtn();
    snd('ok');
    hideStatus();
    if (fieldsWrap) fieldsWrap.style.display = 'none';
    if (doneEl) {
      doneEl.classList.add('show');
      var dn = $('.cm-done-name', doneEl);
      if (dn) dn.textContent = val('cmName').split(' ')[0] || '';
    }
    try { sessionStorage.removeItem('mrn_cm_draft'); } catch (e) {}
    var card = $('.cm-card');
    if (card) card.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function onFailure(err, err2) {
    resetBtn();
    snd('err');
    var msg = String((err2 && err2.message) || (err && err.message) || '');
    var isTimeout = (err && err.name === 'AbortError') || /timeout/i.test(msg);
    var isNet = /Failed to fetch|NetworkError|Load failed/i.test(msg);
    var title = isTimeout ? 'القناتان ما استجابتش في الوقت المحدد' : 'تعذّر الإرسال من الموقع';
    var body = isTimeout
      ? 'المهل الزمنية انتهت على المسارين. رسالتك محفوظة زي ما هي — اضغط زر «إرسال عبر البريد» تحت وهتوصل للمهندس فوراً من بريدك.'
      : isNet
        ? 'يبدو أن الاتصال بخدمة النماذج محجوب من شبكتك. زر «إرسال عبر البريد» يفتح برنامج البريد ورسالتك جاهزة بالكامل.'
        : 'حصل خطأ غير متوقع. رسالتك لسه مكتوبة — استخدم زر «إرسال عبر البريد» وهيتم إرسالها فوراً.';
    showStatus('error', title, body, true);
  }

  /* ---------------- draft persistence ---------------- */
  var DRAFT_KEY = 'mrn_cm_draft';
  function saveDraft() {
    if (!form || (doneEl && doneEl.classList.contains('show'))) return;
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
        n: val('cmName'), e: val('cmEmail'), p: val('cmPhone'),
        t: val('cmType'), m: val('cmMessage')
      }));
    } catch (e) {}
  }
  function loadDraft() {
    try {
      var raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      var map = { cmName: d.n, cmEmail: d.e, cmPhone: d.p, cmType: d.t, cmMessage: d.m };
      Object.keys(map).forEach(function (id) {
        var el = $('#' + id);
        if (el && map[id] && !el.value) el.value = map[id];
      });
      updateCounter();
    } catch (e) {}
  }

  /* ---------------- counter ---------------- */
  function updateCounter() {
    var ta = $('#cmMessage');
    var c  = $('#cmCount');
    if (!ta || !c) return;
    var n = ta.value.trim().length;
    c.textContent = n + ' / 10 حرف كحد أدنى';
    c.classList.toggle('low', n < 10);
  }

  /* ---------------- open / close ---------------- */
  function openModal() {
    if (!modal) return;
    openedAt = Date.now();
    sending = false;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    hideStatus();
    if (doneEl) doneEl.classList.remove('show');
    if (fieldsWrap) fieldsWrap.style.display = '';
    loadDraft();
    snd('card');
    setTimeout(function () {
      var first = $('#cmName');
      if (first && window.innerWidth > 720) first.focus();
    }, 380);
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
    snd('close');
    try { saveDraft(); } catch (e) {}
  }

  /* ---------------- boot ---------------- */
  function boot() {
    modal     = $('#contactModal');
    form      = $('#cmForm');
    submitBtn = $('#cmSubmit');
    statusEl  = $('#cmStatus');
    doneEl    = $('#cmDone');
    fieldsWrap = $('#cmFields');
    if (!modal || !form) return;

    /* أزرار الفتح */
    $$('[data-cm-open]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        var dev = $('#devModal');
        if (dev && dev.classList.contains('open')) {
          dev.classList.remove('open');
          setTimeout(openModal, 160);
        } else {
          openModal();
        }
      });
    });

    /* إغلاق */
    $$('[data-cm-close]', modal).forEach(function (b) {
      b.addEventListener('click', closeModal);
    });
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeModal();
    });

    /* زر البريد البديل (ثابت + داخل رسالة الخطأ) */
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-cm-mail]');
      if (!t) return;
      e.preventDefault();
      window.location.href = buildMailto();
      snd('click');
    });

    /* العداد + الحفظ + التنظيف */
    var ta = $('#cmMessage');
    if (ta) {
      ta.addEventListener('input', function () { updateCounter(); if (ta.value.trim().length >= 10) clearErr('cmMessage'); saveDraft(); });
      ta.addEventListener('blur', function () { if (ta.value.trim()) setErr('cmMessage', ta.value.trim().length >= 10 ? '' : 'الرسالة قصيرة — اكتب 10 أحرف على الأقل.'); });
    }
    ['cmName', 'cmEmail', 'cmPhone', 'cmType'].forEach(function (id) {
      var el = $('#' + id);
      if (!el) return;
      el.addEventListener('input', function () { clearErr(id); saveDraft(); });
      el.addEventListener('change', function () { clearErr(id); saveDraft(); });
      el.addEventListener('blur', function () {
        var v = el.value.trim();
        if (!v) return;
        if (id === 'cmEmail' && !EMAIL_RE.test(v)) setErr(id, 'صيغة البريد غير صحيحة — مثال: name@example.com');
        else if (id === 'cmPhone' && !PHONE_RE.test(v)) setErr(id, 'رقم غير صالح — أرقام وعلامة + فقط.');
        else if (id === 'cmName' && v.length < 2) setErr(id, 'الاسم قصير جداً — حرفين على الأقل.');
        else setErr(id, '');
      });
    });

    /* إرسال */
    form.addEventListener('submit', function (e) { e.preventDefault(); send(); });
    if (submitBtn) submitBtn.addEventListener('click', function (e) { e.preventDefault(); send(); });

    /* إعادة التعيين */
    var again = $('.cm-again', modal);
    if (again) again.addEventListener('click', function () {
      form.reset();
      $$('.cm-field', modal).forEach(function (f) { f.classList.remove('bad', 'ok'); });
      var cn = $('#cmCount'); if (cn) { cn.textContent = '0 / 10 حرف كحد أدنى'; cn.classList.add('low'); }
      if (doneEl) doneEl.classList.remove('show');
      if (fieldsWrap) fieldsWrap.style.display = '';
      openedAt = Date.now();
      hideStatus();
      snd('click');
      var n = $('#cmName'); if (n) n.focus();
    });

    updateCounter();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* واجهة للاختبار الآلي */
  window.MrContact = {
    open: openModal,
    close: closeModal,
    validate: validate,
    buildMailto: buildMailto
  };
})();