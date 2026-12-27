/* ============================================================
   MrNetwork Studio v8 — Video Provider Layer (optional)
   ------------------------------------------------------------
   التصدير الافتراضي محلي بالكامل: Canvas + MediaRecorder → WebM.
   الطبقة دي بتسمح بربط مزوّد فيديو AI حقيقي (Replicate / Runway /
   Luma / fal.ai) لو المستخدم ضاف مفتاح. لو مفيش مفتاح، بنقول للمستخدم
   بالعربي بالظبط إيه الناقص، وبنرجع تلقائياً للتصدير المحلي.
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'mrnetwork.video.v1';

  var PROVIDERS = {
    replicate: { ar: 'Replicate', endpoint: 'https://api.replicate.com/v1/predictions', note: 'مفتاح يبدأ بـ r8_' },
    runway: { ar: 'Runway', endpoint: 'https://api.dev.runwayml.com/v1/image_to_video', note: 'مفتاح يبدأ بـ key-' },
    luma: { ar: 'Luma', endpoint: 'https://api.lumalabs.ai/dream-machine/v1/generations', note: 'مفتاح Luma' },
    fal: { ar: 'fal.ai', endpoint: 'https://fal.run/fal-ai/', note: 'مفتاح fal' }
  };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return { provider: '', apiKey: '' };
      var o = JSON.parse(raw);
      return { provider: o.provider || '', apiKey: o.apiKey || '' };
    } catch (e) {
      return { provider: '', apiKey: '' };
    }
  }

  function save(patch) {
    var c = load();
    var next = { provider: patch.provider != null ? patch.provider : c.provider, apiKey: patch.apiKey != null ? patch.apiKey : c.apiKey };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    return { provider: '', apiKey: '' };
  }

  /* هل فيه مزوّد فيديو حقيقي مُفعّل؟ */
  function isLive() {
    var c = load();
    return !!(c.provider && c.apiKey);
  }

  function status() {
    var c = load();
    var p = PROVIDERS[c.provider];
    return {
      live: isLive(),
      provider: c.provider,
      providerAr: p ? p.ar : '',
      hasKey: !!c.apiKey,
      keyHint: c.apiKey ? c.apiKey.slice(0, 4) + '••••' + c.apiKey.slice(-3) : ''
    };
  }

  /* واجهة المزوّد — نقطة الربط الوحيدة.
     لو مفيش مفتاح، بترجع خطأ واضح بالعربي وبتقول للواجهة ترجع للتصدير المحلي. */
  function generate(opts) {
    opts = opts || {};
    var c = load();
    if (!c.provider || !c.apiKey) {
      return Promise.resolve({
        ok: false,
        fallback: true,
        error: {
          ar: 'مفيش مزوّد فيديو مُفعّل — هنصدّر محلياً على Canvas.',
          detail: 'ضيف مفتاح مزوّد فيديو (Replicate / Runway / Luma / fal.ai) من «الإعدادات» لو عايز فيديو AI حقيقي.'
        }
      });
    }
    var p = PROVIDERS[c.provider];
    // نقطة الربط الحقيقية: هنا بيتنادى endpoint المزوّد.
    // مبنيّة بنفس شكل طبقة الـLLM في api.js — تغيير الـendpoint يكفي.
    return fetch(p.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.apiKey },
      body: JSON.stringify({ prompt: opts.prompt || '', input: opts.input || {} })
    })
      .then(function (r) {
        if (!r.ok) {
          return r.text().then(function (t) {
            return { ok: false, fallback: true, error: { ar: 'المزوّد رفض الطلب (' + r.status + ') — هنصدّر محلياً.', detail: String(t).slice(0, 200) } };
          });
        }
        return r.json().then(function (j) { return { ok: true, data: j }; });
      })
      .catch(function (e) {
        return { ok: false, fallback: true, error: { ar: 'تعذّر الوصول لمزوّد الفيديو — هنصدّر محلياً.', detail: String(e && e.message || e) } };
      });
  }

  /* ---------- UI ---------- */
  function paintBanner() {
    var b = document.getElementById('videoBanner');
    if (!b) return;
    var st = status();
    var ico = b.querySelector('.cb-ico');
    var t = b.querySelector('.cb-t');
    var s = b.querySelector('.cb-s');
    if (st.live) {
      if (ico) ico.textContent = '✅';
      if (t) t.innerHTML = 'مزوّد الفيديو <b>' + st.providerAr + '</b> مُفعّل';
      if (s) s.textContent = 'المفتاح: ' + st.keyHint + ' — التصدير المحلي لسه متاح كخطة بديلة.';
    } else {
      if (ico) ico.textContent = '🎞️';
      if (t) t.innerHTML = 'التصدير المحلي <b>شغّال</b>';
      if (s) s.textContent = 'الفيديو بيترسم على Canvas وبيتسجّل WebM على جهازك — من غير أي مفتاح.';
    }
  }

  function init() {
    var sel = document.getElementById('setVideoProvider');
    var keyIn = document.getElementById('setVideoKey');
    var saveBtn = document.getElementById('setVideoSave');
    var clearBtn = document.getElementById('setVideoClear');
    var out = document.getElementById('videoTestOut');
    if (!sel) return;

    var c = load();
    sel.value = c.provider;
    if (keyIn) keyIn.value = c.apiKey;
    paintBanner();

    if (saveBtn)
      saveBtn.addEventListener('click', function () {
        save({ provider: sel.value, apiKey: (keyIn.value || '').trim() });
        paintBanner();
        if (out) {
          out.className = 'test-out on ok';
          out.innerHTML = '<div class="to-h">✓ تم الحفظ</div><div>' + (isLive() ? 'مزوّد الفيديو مُفعّل — التصدير هيسأل المزوّد الأول.' : 'مفيش مزوّد مُفعّل — التصدير المحلي شغّال.') + '</div>';
        }
      });

    if (clearBtn)
      clearBtn.addEventListener('click', function () {
        reset();
        sel.value = '';
        if (keyIn) keyIn.value = '';
        paintBanner();
        if (out) {
          out.className = 'test-out on';
          out.innerHTML = '<div class="to-h">تم المسح</div><div>رجعنا للتصدير المحلي على Canvas.</div>';
        }
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.MrVideo = {
    PROVIDERS: PROVIDERS,
    load: load,
    save: save,
    reset: reset,
    isLive: isLive,
    status: status,
    generate: generate,
    paintBanner: paintBanner
  };
})();
