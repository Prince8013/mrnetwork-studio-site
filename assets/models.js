/* ============================================================
   MrNetwork Studio v6 — Comedy Models (MrModels)
   خمسة نماذج كوميدية تمر كلها عبر نفس الطابور والـretry:
   1) مشهد متعدد الشخصيات   2) حوار ثنائي A/B
   3) ثلاث نهايات بديلة      4) «لو المشهد فشل»
   5) سلسلة 3 حلقات مترابطة
   كل نموذج: prompt للموديل الحقيقي + مولّد محلي (Demo) بنفس الشكل
   ============================================================ */
(function () {
  'use strict';

  var DB = window.MrDB;
  var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  var pickN = function (a, n) {
    var c = a.slice(), o = [];
    while (c.length && o.length < n) o.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]);
    return o;
  };

  var SYSTEM = 'أنت «زيكو»، كاتب كوميديا سينمائية عربي محترف. تكتب بالعربية (فصحى أو عامية مصرية حسب الطلب). ' +
    'قواعدك: كل مشهد له تأسيس ثم تصعيد ثم تحويلة ثم ضربة ثم قفلة. الحوار قصير وطبيعي. ' +
    'لا تكتب أي شرح خارج المطلوب. لا تستخدم placeholders مثل [اسم] أو {شيء}. اكتب نصاً نهائياً جاهزاً للتصوير.';

  function ctx(o) {
    return 'الفكرة: ' + o.subject + '\nالمكان: ' + o.setting + '\nنوع الكوميديا: ' + o.genreAr +
      '\nالنبرة: ' + o.tone + '\nالشخصية الرئيسية: ' + o.char.name + ' (علامتها: ' + o.char.quirk + ')' +
      (o.other ? '\nالشخصية الثانية: ' + o.other.name : '');
  }

  /* ============ 1) مشهد متعدد الشخصيات ============ */
  function promptMulti(o) {
    return ctx(o) + '\n\nاكتب مشهداً كوميدياً سينمائياً فيه ' + (o.cast || 3) + ' شخصيات. ' +
      'أخرج النتيجة بهذا الشكل بالضبط، بلا أي إضافة:\n' +
      'العنوان: ...\n' +
      'ثم لكل ضربة سطر بالشكل:\n' +
      '[ضربة N] الشخصية: «الحوار» | اللقطة: ... | الكاميرا: ... | المدة: X.Xs | المؤثر: ...\n' +
      'اجعل عدد الضربات ' + (o.beats || 5) + '.';
  }

  function localMulti(o) {
    var cast = o.castList && o.castList.length ? o.castList : [o.char, o.other || { name: 'صاحبه', quirk: 'بيقول «يعني»' }];
    var n = o.beats || 5;
    var beats = [];
    var stages = ['تأسيس', 'تصعيد', 'تحويلة', 'ضربة', 'قفلة'];
    for (var i = 0; i < n; i++) {
      var who = cast[i % cast.length];
      var stage = stages[Math.min(i, stages.length - 1)];
      var line;
      if (i === 0) line = '«' + o.subject + '؟ سهل. أنا عملتها قبل الفطار.»';
      else if (i === n - 1) line = '«' + pick(DB.DB.punchlines) + '»';
      else if (i === n - 2) line = '«' + who.quirk + '… وده اللي بيخلّي الموضوع أسوأ.»';
      else line = '«' + pick(DB.DB.punchlines) + '»';
      beats.push({
        no: i + 1, stage: stage, who: who.name, line: line,
        shot: pick(DB.DB.shots), cam: pick(DB.DB.cams),
        dur: (1.2 + Math.random() * 1.8).toFixed(1),
        sfx: pick(DB.DB.sfx)
      });
    }
    return {
      title: o.subject + ' — ' + (o.genreAr || 'مشهد'),
      cast: cast.map(function (c) { return c.name; }),
      beats: beats
    };
  }

  /* ============ 2) حوار ثنائي A/B ============ */
  function promptDuo(o) {
    return ctx(o) + '\n\nاكتب حواراً كوميدياً بين شخصيتين فقط (A و B)، ' + (o.beats || 6) + ' تبادلات. ' +
      'كل سطر بالشكل: A: «...» أو B: «...». بعد كل سطرين أضف سطراً: (اللقطة: ... | المدة: X.Xs). ' +
      'A هي الشخصية الرئيسية، B هي الشخصية الثانية. النهاية لازم تكون ضربة قوية.';
  }

  function localDuo(o) {
    var A = o.char.name, B = (o.other && o.other.name) || 'صاحبه';
    var n = o.beats || 6;
    var lines = [];
    var openers = [
      '«إنت فاهم إحنا بنعمل إيه؟»', '«أنا عندي فكرة، ومش هتعجبك.»',
      '«خلّينا نتكلم بجد شوية.»', '«إنت متأكد إن ده المكان الصح؟»'
    ];
    var mids = [
      '«أنا فاهم. بس مش مقتنع.»', '«ده بالظبط اللي كنت خايف منه.»',
      '«طيب لو عملناها بالعكس؟»', '«إنت بتبالغ.»', '«أنا مببالغش، أنا بدقّق.»',
      '«خلّينا نتفق إننا مش متفقين.»', '«أنا مش زعلان، أنا بس بفكر.»'
    ];
    lines.push({ who: 'A', text: pick(openers) });
    for (var i = 1; i < n - 1; i++) {
      lines.push({ who: i % 2 === 1 ? 'B' : 'A', text: pick(mids) });
    }
    lines.push({ who: 'B', text: '«' + pick(DB.DB.punchlines) + '»' });
    return {
      title: 'حوار ثنائي — ' + o.subject,
      A: A, B: B,
      lines: lines.map(function (l, i) {
        return { no: i + 1, who: l.who, name: l.who === 'A' ? A : B, text: l.text, shot: pick(DB.DB.shots), dur: (1.0 + Math.random() * 1.4).toFixed(1) };
      })
    };
  }

  /* ============ 3) ثلاث نهايات بديلة ============ */
  function promptEndings(o) {
    return ctx(o) + '\n\nاكتب نفس المشهد بثلاث نهايات مختلفة تماماً في النبرة. ' +
      'الشكل:\nالنهاية 1 — [اسم النبرة]: ...\nالنهاية 2 — [اسم النبرة]: ...\nالنهاية 3 — [اسم النبرة]: ...\n' +
      'كل نهاية 2-3 أسطر، وكل واحدة لازم تنتهي بضربة مختلفة.';
  }

  function localEndings(o) {
    var moods = [
      { ar: 'نهاية متفائلة كاذبة', line: 'وكل حاجة بقت تمام. تمام أوي. لدرجة إن حد قال «إحنا لازم نعمل ده تاني» — وسكتوا كلهم.' },
      { ar: 'نهاية عبثية', line: 'وفجأة الدنيا اتقلبت، وطلع إن الكرسي هو اللي كان بيدير المشهد من الأول. الكرسي مشي.' },
      { ar: 'نهاية سوداء خفيفة', line: 'واتفقوا إن المشكلة مش فيهم. المشكلة في التوقيت. وبعدها اتأخروا تاني.' },
      { ar: 'نهاية رومانسية مفاجئة', line: 'وبصّوا لبعض، وقال واحد فيهم «إنت عارف إننا ممكن نكون حاجة». والتاني قال «إحنا بالفعل حاجة. مشكلة».' },
      { ar: 'نهاية رعب', line: 'والنور قطع. وسمعوا صوت بيقول «أنا كنت مستني حد يقفل الباب». الباب كان مقفول.' }
    ];
    var chosen = pickN(moods, 3);
    return {
      title: 'ثلاث نهايات — ' + o.subject,
      endings: chosen.map(function (m, i) {
        return { no: i + 1, mood: m.ar, text: m.line, shot: pick(DB.DB.shots), sfx: pick(DB.DB.sfx) };
      })
    };
  }

  /* ============ 4) «لو المشهد فشل» ============ */
  function promptFailed(o) {
    return ctx(o) + '\n\nاكتب نسخة مضحكة من مشهد فاشل: المشهد بيبدأ بشكل جيد ثم كل حاجة بتفشل ' +
      'بشكل تراكمي ومضحك (تقني، بشري، لوجستي). ' +
      'الشكل: 5 أسطر، كل سطر «فشل N: ...» ثم سطر أخير «الدرس: ...» ساخر.';
  }

  function localFailed(o) {
    var fails = [
      'الكاميرا شغالة، بس الميموري كارت في البيت.',
      'الممثل حفظ الدور، بس نسي إنه في مشهد.',
      'الإضاءة تمام، بس فيه حد فتح الباب في نص اللقطة.',
      'الصوت نضيف، ما عدا صوت التكييف اللي بيقول كلام.',
      'المشهد خلص بنجاح، بس محدش ضغط تسجيل.',
      'الملف اتصدّر، بس بجودة تحس إنها من ٢٠٠٩.',
      'العميل قال «حلو»، وبعدها قال «بس خلّينا نغيّر كل حاجة».'
    ];
    var chosen = pickN(fails, 5);
    return {
      title: 'لو المشهد فشل — ' + o.subject,
      fails: chosen.map(function (f, i) { return { no: i + 1, text: f }; }),
      lesson: 'الدرس: الفشل مش مشكلة. المشكلة إنك تعيده بنفس الطريقة وتستغرب إن النتيجة مختلفة.'
    };
  }

  /* ============ 5) سلسلة 3 حلقات ============ */
  function promptSeries(o) {
    return ctx(o) + '\n\nاكتب سلسلة من 3 حلقات مترابطة (كل حلقة تكمل اللي قبلها وتفتح حاجة للحلقة الجاية). ' +
      'الشكل:\nالحلقة 1 — [عنوان]: [3 أسطر: تأسيس، ضربة، Cliffhanger]\n' +
      'الحلقة 2 — ...\nالحلقة 3 — ...\n' +
      'الحلقة 3 لازم تقفل الخيط الأساسي وتفتح خيط جديد.';
  }

  function localSeries(o) {
    var arcs = [
      { t: 'البداية اللي مكانت بداية', a: 'قرروا يبدأوا مشروع. اجتمعوا. اتفقوا على كل حاجة ما عدا الاسم.', p: 'واحد قال «أنا عندي اسم». محدش سأله.', c: 'وفتحوا اللاب توب، ولقوا إنهم مش فاتحين حساب.' },
      { t: 'الاجتماع التاني', a: 'اجتمعوا تاني. المرة دي مع أجندة. الأجندة كانت فاضية.', p: '«إحنا محتاجين أجندة» — قالها اللي كتب الأجندة الفاضية.', c: 'وقرروا يعملوا اجتماع تالت لتحديد الأجندة.' },
      { t: 'الإطلاق', a: 'أطلقوا المشروع. محدش عرف. حتى هم نفسهم.', p: '«الإحصائيات بتقول صفر» — «صفر ده رقم. الأرقام بتبدأ من صفر».', c: 'وبعدها جالهم أول عميل. طلب استرجاع.' }
    ];
    return {
      title: 'سلسلة — ' + o.subject,
      episodes: arcs.map(function (a, i) {
        return { no: i + 1, title: a.t, setup: a.a, punch: a.p, cliff: a.c };
      })
    };
  }

  /* ============ registry ============ */
  var MODELS = {
    multi: { ar: 'مشهد متعدد الشخصيات', em: '👥', prompt: promptMulti, local: localMulti, needs: ['cast', 'beats'] },
    duo: { ar: 'حوار ثنائي A/B', em: '💬', prompt: promptDuo, local: localDuo, needs: ['beats'] },
    endings: { ar: 'ثلاث نهايات بديلة', em: '🔀', prompt: promptEndings, local: localEndings, needs: [] },
    failed: { ar: 'لو المشهد فشل', em: '💥', prompt: promptFailed, local: localFailed, needs: [] },
    series: { ar: 'سلسلة 3 حلقات', em: '📺', prompt: promptSeries, local: localSeries, needs: [] }
  };

  /* ينفّذ نموذجاً: حقيقي إن وُجد مفتاح، وإلا محلي */
  function run(kind, o) {
    var m = MODELS[kind];
    if (!m) return Promise.reject({ ar: 'نموذج غير معروف', retryable: false });
    if (window.MrAPI && window.MrAPI.isLive()) {
      return window.MrAPI.call({
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: m.prompt(o) }
        ]
      }).then(function (r) {
        return { kind: kind, live: true, raw: r.text, ms: r.ms, model: r.model, data: m.local(o) };
      });
    }
    return new Promise(function (res) {
      setTimeout(function () {
        res({ kind: kind, live: false, raw: null, ms: 0, data: m.local(o) });
      }, 260 + Math.random() * 420);
    });
  }

  window.MrModels = { MODELS: MODELS, run: run, SYSTEM: SYSTEM };
})();
