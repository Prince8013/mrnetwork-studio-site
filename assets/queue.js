/* ============================================================
   MrNetwork Studio v6 — Task Queue (MrQueue)
   FIFO · concurrency قابل للضبط · retry أسّي + jitter
   حالات: queued / running / retrying / done / failed / cancelled
   محفوظ في localStorage — يصمد بعد إعادة التحميل
   ============================================================ */
(function () {
  'use strict';

  var LS_KEY = 'mrnetwork.queue.v2';
  var LS_CFG = 'mrnetwork.queuecfg.v2';
  var MAX_LOG = 20;

  var cfg = { concurrency: 2, base: 800, maxAttempts: 5, cap: 20000 };
  try {
    var rawCfg = localStorage.getItem(LS_CFG);
    if (rawCfg) {
      var s = JSON.parse(rawCfg);
      for (var k in s) if (s[k] != null) cfg[k] = s[k];
    }
  } catch (e) {}

  var tasks = [];      // كل المهام (بما فيها المنتهية، بحد أقصى 60)
  var running = 0;
  var seq = 1;
  var listeners = [];
  var handlers = {};   // kind -> fn(task, signal) => Promise

  function uid() {
    return 'mt_' + Date.now().toString(36) + '_' + (seq++).toString(36);
  }

  function persist() {
    try {
      var slim = tasks.slice(-60).map(function (t) {
        return {
          id: t.id, kind: t.kind, label: t.label, status: t.status,
          attempts: t.attempts, maxAttempts: t.maxAttempts,
          createdAt: t.createdAt, startedAt: t.startedAt, endedAt: t.endedAt,
          nextAt: t.nextAt, error: t.error, result: t.result,
          waitMs: t.waitMs, partial: t.partial || '', streamed: !!t.streamed,
          log: (t.log || []).slice(-8)
        };
      });
      localStorage.setItem(LS_KEY, JSON.stringify(slim));
    } catch (e) {}
  }

  function restore() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      arr.forEach(function (t) {
        // المهام اللي كانت شغّالة وقت الإغلاق ترجع للطابور
        if (t.status === 'running' || t.status === 'retrying') {
          t.status = 'queued';
          t.log = (t.log || []).concat([{ at: Date.now(), msg: 'استُعيدت بعد إعادة تحميل الصفحة' }]);
        }
        tasks.push(t);
        var n = parseInt(String(t.id).split('_')[2] || '0', 36);
        if (n >= seq) seq = n + 1;
      });
    } catch (e) {}
  }

  function emit() {
    listeners.forEach(function (fn) { try { fn(snapshot()); } catch (e) {} });
  }

  function snapshot() {
    return {
      cfg: { concurrency: cfg.concurrency, base: cfg.base, maxAttempts: cfg.maxAttempts, cap: cfg.cap },
      running: running,
      counts: countBy(),
      tasks: tasks.slice().reverse()
    };
  }

  function countBy() {
    var c = { queued: 0, running: 0, retrying: 0, done: 0, failed: 0, cancelled: 0 };
    tasks.forEach(function (t) { if (c[t.status] != null) c[t.status]++; });
    return c;
  }

  function on(fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; }

  function register(kind, fn) { handlers[kind] = fn; }

  function backoffFor(attempt) {
    var raw = cfg.base * Math.pow(2, attempt);
    var capped = Math.min(cfg.cap, raw);
    var jitter = Math.round(capped * (0.15 + Math.random() * 0.35));
    return Math.min(cfg.cap, capped + jitter);
  }

  function add(kind, label, payload) {
    var t = {
      id: uid(), kind: kind, label: label || kind, payload: payload || {},
      status: 'queued', attempts: 0, maxAttempts: cfg.maxAttempts,
      createdAt: Date.now(), startedAt: null, endedAt: null, nextAt: null,
      error: null, result: null, waitMs: 0, log: [{ at: Date.now(), msg: 'أُضيفت للطابور' }]
    };
    tasks.push(t);
    if (tasks.length > 60) tasks = tasks.slice(-60);
    persist(); emit(); pump();
    return t.id;
  }

  function find(id) { return tasks.filter(function (t) { return t.id === id; })[0]; }

  function cancel(id) {
    var t = find(id);
    if (!t) return false;
    if (t.status === 'done' || t.status === 'failed' || t.status === 'cancelled') return false;
    t.status = 'cancelled';
    t.endedAt = Date.now();
    t.log.push({ at: Date.now(), msg: 'أُلغيت يدوياً' });
    if (t._ctrl) { try { t._ctrl.abort(); } catch (e) {} }
    persist(); emit(); pump();
    return true;
  }

  function retry(id) {
    var t = find(id);
    if (!t) return false;
    if (t.status !== 'failed' && t.status !== 'cancelled') return false;
    t.status = 'queued';
    t.attempts = 0;
    t.error = null;
    t.result = null;
    t.endedAt = null;
    t.nextAt = null;
    t.log.push({ at: Date.now(), msg: 'إعادة محاولة يدوية' });
    persist(); emit(); pump();
    return true;
  }

  function clearFinished() {
    tasks = tasks.filter(function (t) {
      return t.status === 'queued' || t.status === 'running' || t.status === 'retrying';
    });
    persist(); emit();
  }

  function setCfg(patch) {
    for (var k in patch) if (patch[k] != null) cfg[k] = patch[k];
    cfg.concurrency = Math.max(1, Math.min(6, cfg.concurrency));
    try { localStorage.setItem(LS_CFG, JSON.stringify(cfg)); } catch (e) {}
    emit(); pump();
  }

  function pump() {
    while (running < cfg.concurrency) {
      var next = null;
      for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i];
        if (t.status === 'queued') { next = t; break; }
        if (t.status === 'retrying' && t.nextAt && t.nextAt <= Date.now()) { next = t; break; }
      }
      if (!next) break;
      run(next);
    }
  }

  function run(t) {
    var fn = handlers[t.kind];
    if (!fn) {
      t.status = 'failed';
      t.error = { ar: 'نوع مهمة غير معروف: ' + t.kind, retryable: false };
      t.endedAt = Date.now();
      persist(); emit();
      return;
    }
    running++;
    t.status = 'running';
    t.startedAt = t.startedAt || Date.now();
    t.attempts++;
    t.nextAt = null;
    t._ctrl = new AbortController();
    t.log.push({ at: Date.now(), msg: 'محاولة ' + t.attempts + ' من ' + t.maxAttempts + ' — بدأت' });
    persist(); emit();

    var started = Date.now();
    /* ctx يمرَّر للمعالج: onDelta لتجميع النص الجزئي (للبث والاستكمال) */
    var ctx = {
      onDelta: function (chunk) {
        if (!chunk) return;
        t.partial = (t.partial || '') + chunk;
        t.streamed = true;
        emit();
        /* حفظ دوري للنص الجزئي (كل ~1.2ث) ليصمد بعد إعادة التحميل */
        var now = Date.now();
        if (!t._lastPersist || now - t._lastPersist > 1200) { t._lastPersist = now; persist(); }
      },
      partial: function () { return t.partial || ''; }
    };
    Promise.resolve()
      .then(function () { return fn(t, t._ctrl.signal, ctx); })
      .then(function (res) {
        running--;
        if (t.status === 'cancelled') { persist(); emit(); pump(); return; }
        t.status = 'done';
        t.result = res;
        t.error = null;
        t.endedAt = Date.now();
        t.waitMs = t.endedAt - t.createdAt;
        t.log.push({ at: Date.now(), msg: 'نجحت في ' + Math.round((Date.now() - started) / 100) / 10 + ' ث' });
        persist(); emit(); pump();
      })
      .catch(function (err) {
        running--;
        if (t.status === 'cancelled') { persist(); emit(); pump(); return; }
        var info = err && err.kind ? err : { ar: (err && err.message) || 'خطأ غير معروف', retryable: false, kind: 'unknown' };
        t.error = { ar: info.ar, detail: info.detail || '', kind: info.kind || 'unknown', status: info.status || 0 };
        var canRetry = info.retryable !== false && t.attempts < t.maxAttempts;
        if (canRetry) {
          var wait = info.retryAfter && info.retryAfter > 0 ? Math.min(cfg.cap, info.retryAfter) : backoffFor(t.attempts - 1);
          t.status = 'retrying';
          t.nextAt = Date.now() + wait;
          t.log.push({ at: Date.now(), msg: 'فشل (' + info.ar + ') — إعادة بعد ' + (wait / 1000).toFixed(1) + ' ث' });
          persist(); emit();
          setTimeout(function () { pump(); }, wait + 30);
        } else {
          t.status = 'failed';
          t.endedAt = Date.now();
          t.waitMs = t.endedAt - t.createdAt;
          t.log.push({ at: Date.now(), msg: 'فشلت نهائياً — ' + info.ar });
          persist(); emit(); pump();
        }
      });
  }

  restore();

  window.MrQueue = {
    add: add, cancel: cancel, retry: retry, clearFinished: clearFinished,
    register: register, on: on, snapshot: snapshot, setCfg: setCfg,
    find: find, pump: pump, backoffFor: backoffFor,
    get cfg() { return cfg; }
  };
})();
