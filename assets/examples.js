/* ============================================================
   MrNetwork Studio v9 — Examples (10 كروت)
   ------------------------------------------------------------
   كل كارت بيملأ مدخلات الاستوديو ويشغّل التوليد فوراً:
   مشهد كامل + Storyboard + شخصيات + منحنى إيقاع + إعدادات فيديو.
   ============================================================ */
(function () {
  'use strict';

  function $(s, r) { return (r || document).querySelector(s); }

  function setVal(sel, val) {
    var el = $(sel);
    if (!el) return;
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function runExample(card) {
    var d = card.dataset;

    setVal('#subject', d.subject || '');
    setVal('#setting', d.setting || '');
    setVal('#genre', d.genre || 'deadpan');
    setVal('#tone', d.tone || 'مصري شعبي');
    setVal('#beats', d.beats || '4');
    var beatsVal = $('#beatsVal');
    if (beatsVal) beatsVal.textContent = d.beats || '4';

    // إعدادات الفيديو
    if (d.ratio) setVal('#exRatio', d.ratio);
    if (d.secs) {
      setVal('#exSecs', d.secs);
      var sv = $('#exSecsVal');
      if (sv) sv.textContent = parseFloat(d.secs).toFixed(0) + 's';
    }
    if (d.caption) setVal('#exCaption', d.caption);

    // روح لتبويب التوليد
    var tab = document.querySelector('.tab[data-tab="scene"]');
    if (tab) tab.click();
    var studio = $('#studio');
    if (studio) studio.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // شغّل التوليد
    var gen = $('#genBtn');
    if (gen) setTimeout(function () { gen.click(); }, 320);

    if (window.MrComedy && window.MrComedy.confetti) window.MrComedy.confetti({ count: 30 });

    // علّم الكارت المختار
    document.querySelectorAll('.ex-card').forEach(function (c) { c.classList.remove('is-active'); });
    card.classList.add('is-active');
  }

  function init() {
    var grid = $('#exGrid');
    if (!grid) return;
    grid.addEventListener('click', function (e) {
      var card = e.target.closest('.ex-card');
      if (!card) return;
      runExample(card);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
