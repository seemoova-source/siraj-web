/* مولّد سَراب v3: تركيب جمل عربية من معجم مصنّف بالجنس، مع منع تكرار حقيقي
   (بصمة لكل جملة + منع تكرار أي ٦ كلمات ورا بعض) وبناء على ٣ مشاهد لكل فصل. */
window.SarrabGen = (function () {
  var L = window.SARRAB_LEX;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function seedOf(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function norm(s) {
    return String(s)
      .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
      .replace(/[«»"'،.؛:!؟\-—\u061F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function words(s) { return norm(s).split(' ').filter(Boolean).length; }

  function Guard(state) {
    state = state || {};
    this.sent = {};
    this.grams = {};
    var i;
    for (i = 0; i < (state.sent || []).length; i++) this.sent[state.sent[i]] = 1;
    for (i = 0; i < (state.grams || []).length; i++) this.grams[state.grams[i]] = 1;
  }
  Guard.prototype.ok = function (s) {
    var n = norm(s), w = n.split(' ');
    if (this.sent[hash(n)]) return false;
    for (var i = 0; i + 5 <= w.length; i++) if (this.grams[w.slice(i, i + 5).join(' ')]) return false;
    return true;
  };
  Guard.prototype.add = function (s) {
    var n = norm(s), w = n.split(' ');
    this.sent[hash(n)] = 1;
    for (var i = 0; i + 5 <= w.length; i++) this.grams[w.slice(i, i + 5).join(' ')] = 1;
  };
  Guard.prototype.dump = function () { return { sent: Object.keys(this.sent), grams: Object.keys(this.grams) }; };
  Guard.prototype.addText = function (text) {
    var parts = String(text || '').split(/[\n.؟!]+/);
    for (var i = 0; i < parts.length; i++) {
      var t = parts[i].trim();
      if (t.length > 3) this.add(t);
    }
  };

  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
  function vform(v, g) { var p = String(v).split('|'); return p[g] || p[0]; }
  function pair(a) { var p = String(a).split('|'); return { m: p[0], f: p[1] || p[0] }; }
  function accM(a) { return a + 'ًا'; }
  function accF(a) { return /ة$/.test(a) ? a.replace(/ة$/, 'ةً') : a + 'ةً'; }
  function shuffle(rng, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  var AR = '٠١٢٣٤٥٦٧٨٩';
  function arNum(n) { return String(n).split('').map(function (d) { return /\d/.test(d) ? AR[+d] : d; }).join(''); }
  function T(t) { return String(t).replace(/^في\s+/, ''); }
  function Tz(t) { var x = String(t); return /^(في|عند|بعد|قبل|مع|منذ|في\s)/.test(x) ? x : 'في ' + x; }
  function bare(p) { return String(p).replace(/^(في|داخل|قرب|عند مدخل|خلف|أمام|في آخر)\s/, ''); }

  function themeOf(idea) {
    var t = String(idea || '');
    var map = [
      ['بحر|شاطئ|موج|مركب|صيد|ملح|ميناء', 'بحر'],
      ['مدينة|شارع|زحمة|عمارة|ميدان|قطار|محطة', 'مدينة'],
      ['صحرا|رمل|قافلة|واحة|بدو|خيمة', 'صحراء'],
      ['قرية|حقل|فلاح|بيادر|طاحونة|نخل|ريف', 'قرية'],
      ['بيت|غرفة|باب|سطح|جيران|حوش|دار', 'بيت'],
      ['حرب|سلاح|جنود|حصار|خوف|هروب|مطاردة', 'حرب'],
      ['سفر|طريق|قطار|مطار|غربة|رحيل', 'سفر'],
      ['ذاكرة|طفولة|أم|جد|صورة|حكاية|رسالة', 'ذاكرة']
    ];
    for (var i = 0; i < map.length; i++) if (new RegExp(map[i][0]).test(t)) return map[i][1];
    return '';
  }

  function newCtx(rng, idea) {
    var ctx = {};
    ctx.idea = String(idea || '').trim();
    ctx.heroM = pick(rng, L.nameM);
    ctx.heroF = pick(rng, L.nameF);
    ctx.thing = pick(rng, L.thing).w;
    ctx.craft = pick(rng, L.craft);
    ctx.theme = themeOf(ctx.idea);
    return ctx;
  }

  /* ---------- حالة الفصل ---------- */
  function Chapter(rng, ctx, guard, target) {
    this.rng = rng; this.ctx = ctx; this.guard = guard; this.target = target;
    this.places = shuffle(rng, L.place).slice(0, 8);
    this.times = shuffle(rng, L.time).slice(0, 8);
    this.verbsUsed = {};
    this.builders = {};
    this.lastOpen = '';
    this.sameOpen = 0;
    this.scene = 0;
    this.pi = 0;
    this.ti = 0;
    this.timeUse = {};
  }
  Chapter.prototype.pick = function (a) { return pick(this.rng, a); };
  Chapter.prototype.P = function () { return this.places[this.pi % this.places.length]; };
  Chapter.prototype.bump = function () {
    if (this.rng() < 0.22) { this.pi = (this.pi + 1) % this.places.length; }
    if (this.rng() < 0.18) { this.ti = (this.ti + 1) % this.times.length; }
  };
  Chapter.prototype.Pw = function () { return this.P().w; };
  Chapter.prototype.prep = function () {
    return pick(this.rng, ['في', 'داخل', 'قرب', 'عند مدخل', 'خلف', 'أمام']);
  };
  Chapter.prototype.PP = function () { return this.prep() + ' ' + this.Pw(); };
  Chapter.prototype.PPadj = function () {
    var n = this.P(), a = pair(pick(this.rng, L.adj));
    return this.prep() + ' ' + n.w + ' ' + (n.g === 'f' ? a.f : a.m);
  };
  Chapter.prototype.adjOf = function (n, pool) {
    var a = pair(pick(this.rng, pool || L.adj));
    return n.g === 'f' ? a.f : a.m;
  };
  Chapter.prototype.accOf = function (n, pool) {
    var a = pair(pick(this.rng, pool || L.adj));
    return n.g === 'f' ? accF(a.f) : accM(a.m);
  };
  Chapter.prototype.cop = function (n) { return n && n.g === 'f' ? 'كانت' : 'كان'; };
  Chapter.prototype.Tm = function () {
    var n = this.times.length;
    for (var k = 0; k < n; k++) {
      var t = this.times[(this.ti + k) % n];
      if ((this.timeUse[t] || 0) < 2) { this.ti = (this.ti + k + 1) % n; this.timeUse[t] = (this.timeUse[t] || 0) + 1; return t; }
    }
    return this.times[this.ti % n];
  };
  Chapter.prototype.After = function () { return pick(this.rng, L.timeAfter); };
  Chapter.prototype.verb = function (kind) {
    var arr = L['verb' + kind] || L.verbMove;
    for (var i = 0; i < 14; i++) {
      var v = pick(this.rng, arr), k = String(v).split('|')[0];
      if (!this.verbsUsed[k]) { this.verbsUsed[k] = 1; return v; }
    }
    return pick(this.rng, arr);
  };
  Chapter.prototype.hal = function () { return pick(this.rng, L.hal); };
  Chapter.prototype.halMove = function () { return pick(this.rng, L.halMove); };
  Chapter.prototype.halStand = function () { return pick(this.rng, L.halStand); };
  Chapter.prototype.snd = function () {
    var n = pick(this.rng, L.sound).w;
    if (/^(صوت|صرير|طقطقة|خشخشة|همهمة|رنين|همس|جلبة|صفير|وقع|نباح|ضحكة|رفرفة|دندنة|زفير|هدير|دقات|أذان)/.test(n)) return n;
    if (this.rng() < 0.4) return 'صوت ' + n;
    return n;
  };
  Chapter.prototype.thg = function () { return pick(this.rng, L.thing).w; };

  /* ---------- البناة ---------- */
  var B = [];
  function addB(id, beats, fn) { B.push({ id: id, beats: beats, fn: fn }); }

  addB('s1', [0, 1], function (c) {
    return T(c.Tm()) + '، ' + c.cop(c.P()) + ' ' + c.Pw() + ' ' + c.accOf(c.P(), L.adjPlace) + '.';
  });
  addB('s2', [0], function (c) {
    var n = c.P();
    return c.cop(n) + ' ' + n.w + ' ' + c.accOf(n, L.adjPlace) + '، ' + pick(c.rng, L.tailPlace) + '.';
  });
  addB('s3', [0, 1], function (c) {
    return pick(c.rng, L.light).w + ' كان يمرّ من ' + c.PP() + '، و' + c.snd() + ' يأتي من بعيد.';
  });
  addB('s4', [0, 1], function (c) {
    return 'لم يكن في ' + c.Pw() + ' أحد، إلا ' + pick(c.rng, L.roleM).w + ' واقفًا ' + c.halStand() + '.';
  });
  addB('s5', [0, 2], function (c) {
    return Tz(c.Tm()) + '، ' + pick(c.rng, L.metaphor) + '.';
  });
  addB('s6', [0, 1], function (c) {
    var n = c.P(); return pick(c.rng, L.weather).w + '، و' + n.w + (n.g === 'f' ? ' خالية' : ' خالٍ') + ' إلا من ' + c.thg() + ' على الأرض.';
  });
  addB('s7', [0, 1], function (c) {
    return 'كانت ' + pick(c.rng, L.smell).w + ' تسبق كل من يدخل ' + c.Pw() + '.';
  });
  addB('s8', [0], function (c) {
    var n = c.P();
    return T(c.Tm()) + '، ' + c.cop(n) + ' ' + n.w + ' ' + c.accOf(n, L.adjPlace) + ' كما تركه آخر مرة.';
  });
  addB('s9', [0, 1], function (c) {
    var a = pick(c.rng, L.animal), f = a.g === 'f'; return a.w + ' ' + (f ? 'عبرت' : 'عبر') + ' ' + c.Pw() + '، ثم ' + (f ? 'اختفت' : 'اختفى') + ' قرب ' + c.thg() + '.';
  });
  addB('s10', [0], function (c) {
    return 'في ' + bare(c.PP()) + ' أثر قديم لا يعرفه أحد.';
  });

  addB('w1', [0], function (c) {
    return pick(c.rng, L.roleM).w + ' اسمه ' + c.ctx.heroM + '.';
  });
  addB('w2', [0], function (c) {
    return c.ctx.heroM + '، ' + pick(c.rng, L.roleM).w + ' يعمل في ' + c.ctx.craft + '، كان يعرف ' + c.Pw() + ' أكثر مما يعرف نفسه.';
  });
  addB('w3', [0], function (c) {
    return c.ctx.heroF + ' كانت تعرف ' + c.Pw() + ' من زمن بعيد، ومنذ ذلك الزمن وهي لا تحبّ ' + pick(c.rng, L.abstract).w + '.';
  });
  addB('w4', [0, 1], function (c) {
    return 'كان ' + c.ctx.heroM + ' يعرف ' + pick(c.rng, L.roleF).w + ' بالاسم فقط، ولم يكن يعرف عنها أكثر من ذلك.';
  });
  addB('w5', [0], function (c) {
    return 'لم يكن ' + c.ctx.heroM + ' من أهل ' + c.Pw() + '، لكنه كان يعرف طرقها أكثر من أهلها.';
  });

  addB('a1', [0, 1, 2], function (c) {
    return T(c.Tm()) + '، ' + c.ctx.heroM + ' ' + vform(c.verb('Move'), 0) + ' ' + c.halMove() + ' حتى بلغ ' + c.Pw() + '.';
  });
  addB('a2', [1], function (c) {
    return c.ctx.heroF + ' ' + vform(c.verb('Move'), 1) + ' ' + c.halMove() + '، ثم توقّفت عند ' + c.Pw() + '.';
  });
  addB('a3', [1], function (c) {
    return c.ctx.heroM + ' ' + vform(c.verb('Do'), 0) + ' ' + c.thg() + '، ثم وضعه في جيبه دون أن ينظر إليه.';
  });
  addB('a4', [1], function (c) {
    return 'مدّ ' + c.ctx.heroM + ' يده إلى ' + c.thg() + '، لكنه سحبها قبل أن يلمسه.';
  });
  addB('a5', [1], function (c) {
    return c.ctx.heroF + ' فتحت ' + c.thg() + ' ببطء، وقرأت ما فيه مرتين.';
  });
  addB('a6', [1], function (c) {
    return 'عبر ' + c.ctx.heroM + ' ' + c.Pw() + ' في خط مستقيم، ودخل ' + c.PP() + ' من بابه الخلفي.';
  });
  addB('a7', [1], function (c) {
    return 'كان ' + c.snd() + ' يقترب، و' + c.ctx.heroM + ' يعدّ أنفاسه.';
  });
  addB('a8', [1], function (c) {
    return c.ctx.heroF + ' ' + vform(c.verb('Talk'), 1) + ' بصوت خفيض، ولم يسمعها أحد.';
  });
  addB('a9', [1], function (c) {
    return c.ctx.heroM + ' ' + vform(c.verb('Feel'), 0) + ' ب' + pick(c.rng, L.feel) + '، ثم أكمل طريقه.';
  });
  addB('a10', [1], function (c) {
    return 'على ' + c.Pw() + '، كان ' + pick(c.rng, L.cloth).w + ' ملقًى كما لو أن أحدًا نسيه هناك.';
  });
  addB('a11', [1], function (c) {
    return c.ctx.heroF + ' ' + vform(c.verb('Do'), 1) + ' ' + c.thg() + ' بين يديها، كأنها توزنه.';
  });
  addB('a12', [1], function (c) {
    return 'لم يكن ' + c.snd() + ' جديدًا على ' + c.ctx.heroM + '، لكنه توقّف هذه المرة.';
  });
  addB('a13', [1], function (c) {
    return c.ctx.heroM + ' ' + vform(c.verb('Move'), 0) + ' ' + c.PP() + ' ' + c.halMove() + '، ولم يلتفت.';
  });
  addB('a14', [1], function (c) {
    return 'حين وصل ' + c.ctx.heroM + ' إلى ' + bare(c.PP()) + '، كان ' + c.snd() + ' قد توقّف.';
  });
  addB('a15', [1], function (c) {
    return 'لم يجد ' + c.ctx.heroM + ' أحدًا ' + c.PP() + '، فجلس ' + c.halStand() + ' وانتظر.';
  });
  addB('a16', [1], function (c) {
    return 'عند ' + bare(c.PP()) + '، كان ' + pick(c.rng, L.roleM).w + ' يقف ' + c.halStand() + '.';
  });

  addB('t1', [1], function (c) {
    return 'قال ' + c.ctx.heroM + ': «' + pick(c.rng, L.line) + '».';
  });
  addB('t2', [1], function (c) {
    return 'قالت ' + c.ctx.heroF + ': «' + pick(c.rng, L.line) + '»، ثم ' + vform(c.verb('Move'), 1) + ' ' + c.halMove() + '.';
  });
  addB('t3', [1], function (c) {
    return 'سأل ' + c.ctx.heroM + ' ' + pick(c.rng, L.roleF).w + ' عن ' + c.thg() + '، فأجابت بأنها لا تعرف.';
  });
  addB('t4', [1], function (c) {
    return 'لم يجب أحد، ف' + vform(c.verb('Talk'), 0) + ' ' + c.ctx.heroM + ' مرة أخرى، بنفس الجملة.';
  });
  addB('t5', [1], function (c) {
    return 'قال ' + pick(c.rng, L.roleM).w + ': «' + pick(c.rng, L.line) + '»، ولم يرفع نظره عن الأرض.';
  });
  addB('t6', [1], function (c) {
    return 'قال ' + c.ctx.heroM + ' وهو ينظر إلى ' + bare(c.PP()) + ': «' + pick(c.rng, L.line) + '».';
  });

  addB('f1', [0, 1, 2], function (c) {
    var f = pick(c.rng, L.feel), ws = f.split(' '), last = ws.pop(); var tail = (ws.length > 1 ? '' : ' لم يعرف ' + (/ة$|ى$/.test(last) ? 'لها' : 'له') + ' سببًا'); return 'شعر ' + c.ctx.heroM + ' ب' + f + tail + '.';
  });
  addB('f2', [1], function (c) {
    return 'أحسّت ' + c.ctx.heroF + ' أن ' + pick(c.rng, L.thought) + '.';
  });
  addB('f3', [1], function (c) {
    return 'كان ' + pick(c.rng, L.feel) + ' يثقل صدره، ولم يكن يعرف كيف يسمّيه.';
  });
  addB('f4', [1, 2], function (c) {
    return 'تذكّر ' + c.ctx.heroM + ' ' + pick(c.rng, L.abstract).w + '، وأغمض عينيه لحظة أطول مما ينبغي.';
  });
  addB('f5', [2], function (c) {
    return 'قرّر ' + c.ctx.heroM + ' أن ' + pick(c.rng, L.thought) + '.';
  });
  addB('f6', [1], function (c) {
    return 'كان ' + pick(c.rng, L.abstract).w + ' شيئًا تعرفه ' + c.ctx.heroF + ' من قبل، ولم تقله.';
  });
  addB('f7', [1, 2], function (c) {
    return 'بين ' + bare(c.PP()) + ' و' + pick(c.rng, L.abstract).w + '، كان ' + pick(c.rng, L.feel) + ' هو الشيء الوحيد الذي يشعر به ' + c.ctx.heroM + '.';
  });

  addB('r1', [1, 2], function (c) {
    return pick(c.rng, L.link) + '، ' + c.snd() + ' انقطع فجأة.';
  });
  addB('r2', [1], function (c) {
    return pick(c.rng, L.link) + ' ظهر ' + pick(c.rng, L.roleM).w + ' عند مدخل ' + c.Pw() + '.';
  });
  addB('r3', [2], function (c) {
    return pick(c.rng, L.link) + ' عاد ' + c.ctx.heroM + ' إلى ' + c.Pw() + '، ولم يكن هناك ما ينتظره.';
  });
  addB('r4', [1], function (c) {
    return c.After() + '، كان ' + c.Pw() + ' قد خلا من ' + pick(c.rng, L.roleM).w + '.';
  });
  addB('r5', [1], function (c) {
    return pick(c.rng, L.link) + ' تغيّر ' + c.snd() + '، وكأن أحدًا فتح بابًا بعيدًا.';
  });

  addB('e1', [2], function (c) {
    return 'في ' + T(c.Tm()) + '، كان ' + c.ctx.heroM + ' لا يزال في مكانه، ولم يذهب ' + pick(c.rng, L.abstract).w + '.';
  });
  addB('e2', [2], function (c) {
    return 'أغلق ' + c.ctx.heroM + ' الباب خلفه، وترك ' + c.thg() + ' على الطاولة كما هو.';
  });
  addB('e3', [2], function (c) {
    return 'لم يقل أحد شيئًا بعد ذلك، وكان ذلك أطول كلام في المكان.';
  });
  addB('e4', [2], function (c) {
    return 'وفي الصباح، كان ' + c.Pw() + ' كما هو، إلا أن شيئًا فيه قد تغيّر.';
  });
  addB('e5', [2], function (c) {
    return 'كان ' + c.ctx.heroM + ' يعرف أن ' + pick(c.rng, L.thought) + '، وأن هذا لن يتغيّر بسهولة.';
  });
  addB('e6', [2], function (c) {
    return 'خرج ' + c.ctx.heroM + ' من ' + bare(c.PP()) + '، وترك ' + c.thg() + ' خلفه.';
  });
  addB('e7', [2], function (c) {
    return 'كان ' + pick(c.rng, L.abstract).w + ' لا يزال هناك في الصباح، ' + c.PP() + '، كما تركه.';
  });

  /* ---------- جمل مركّبة: نواتين في جملة واحدة (مساحة أوسع وإيقاع أطول) ---------- */
  function A1(c) {
    return c.ctx.heroM + ' ' + vform(c.verb('Move'), 0) + ' ' + c.halMove();
  }
  function A2(c) {
    var n = c.P();
    return c.cop(n) + ' ' + n.w + ' ' + c.accOf(n, L.adjPlace);
  }
  function A3(c) {
    return c.snd() + ' يعلو ثم يخفت';
  }
  function A4(c) {
    return 'لم يكن أحد ' + c.PP();
  }
  function A5(c) {
    return 'كان ' + pick(c.rng, L.light).w + ' يقع على ' + c.thg();
  }
  function A6(c) {
    return c.ctx.heroF + ' تنظر إلى ' + bare(c.PP()) + ' ' + c.halStand();
  }
  function A7(c) {
    return 'كان في صدره ' + pick(c.rng, L.feel);
  }
  function A8(c) {
    var a = pick(c.rng, L.abstract); return a.w + ' لم ' + (a.g === 'f' ? 'تذهب' : 'يذهب') + ' بعد';
  }
  function ATOMS() { return [A1, A2, A3, A4, A5, A6, A7, A8]; }
  var JOIN = ['، و', '، بينما '];
  function comp(c) {
    var at = ATOMS();
    var f1 = pick(c.rng, at), f2 = pick(c.rng, at);
    if (f1 === f2) return '';
    return f1(c) + pick(c.rng, JOIN) + f2(c) + '.';
  }
  addB('x1', [0, 1, 2], comp);
  addB('x2', [0, 1, 2], comp);
  addB('x3', [1, 2], comp);
  addB('x4', [1], comp);
  addB('x5', [0, 1], comp);
  addB('x6', [2], comp);

  addB('p1', [0, 1, 2], function (c) { return 'ثم صمت.'; });
  addB('p2', [0, 1, 2], function (c) { return 'لم يحدث شيء.'; });
  addB('p3', [0, 1, 2], function (c) { return 'كان الوقت ' + T(c.Tm()) + '.'; });
  addB('p4', [0, 1, 2], function (c) { return 'وهكذا ' + vform(c.verb('Move'), 0) + ' ' + c.ctx.heroM + ' في ' + c.Pw() + '.'; });

  /* ---------- بناة إضافية (توسيع v4) ---------- */
  addB('n1', [0, 1, 2], function (c) { return 'في ' + c.Pw() + ' ' + c.thg() + ' متروك كما هو.'; });
  addB('n2', [0, 1, 2], function (c) { return c.ctx.heroM + ' لم يجد في ' + c.Pw() + ' ما يبحث عنه.'; });
  addB('n3', [0, 1], function (c) { return T(c.Tm()) + '، دخل ' + c.ctx.heroM + ' ' + c.Pw() + ' ولم يقل شيئًا.'; });
  addB('n4', [1, 2], function (c) { return c.snd() + ' جاء من ' + c.Pw() + '، ثم انقطع.'; });
  addB('n5', [1, 2], function (c) { return 'كان ' + c.thg() + ' في يده أثقل مما توقّع.'; });
  addB('n6', [1], function (c) { return 'سأل ' + c.ctx.heroM + ': «' + pick(c.rng, L.line) + '».'; });
  addB('n7', [1, 2], function (c) { return 'لم يكن ' + c.ctx.heroM + ' يعرف كم بقي من الوقت.'; });
  addB('n8', [1], function (c) { return pick(c.rng, L.roleM).w + ' نظر إلى ' + c.ctx.heroM + '، ثم إلى ' + c.Pw() + '، ولم يجب.'; });
  addB('n9', [0, 1], function (c) { return 'توقّف ' + c.ctx.heroM + ' عند ' + c.Pw() + ' وتنفّس بعمق.'; });
  addB('n11', [0, 1, 2], function (c) { var t = pick(c.rng, L.thing); return 'مرّ ' + c.ctx.heroM + ' بـ' + t.w + ' ولم يلتفت ' + (t.g === 'f' ? 'إليها' : 'إليه') + '.'; });
  addB('n12', [0, 1], function (c) { return c.Pw() + ' بدا كأن أحدًا لم يدخله منذ سنوات.'; });
  addB('n13', [0, 1], function (c) { return 'كانت ' + pick(c.rng, L.smell).w + ' تصل من ' + c.Pw() + '.'; });
  addB('n14', [0, 1], function (c) { return 'جلس ' + c.ctx.heroM + ' في ' + c.Pw() + ' وانتظر.'; });
  addB('n16', [1, 2], function (c) { return 'لم يتغيّر في ' + c.Pw() + ' شيء إلا ' + c.thg() + '.'; });
  addB('n17', [1, 2], function (c) { return c.ctx.heroM + ' فتح ' + c.thg() + ' ببطء، ثم أغلقه.'; });
  addB('n18', [0, 1], function (c) { var n = c.P(); return T(c.Tm()) + '، كان ' + n.w + ' لا يزال ' + (n.g === 'f' ? 'مفتوحة' : 'مفتوحًا') + '.'; });
  addB('n19', [0, 1], function (c) { var a = pick(c.rng, L.animal), f = a.g === 'f'; return a.w + ' ' + (f ? 'ظهرت' : 'ظهر') + ' عند ' + c.Pw() + '، ثم ' + (f ? 'اختفت' : 'اختفى') + '.'; });
  addB('n20', [2], function (c) { return c.ctx.heroM + ' لم يتكلّم حتى خرج من ' + c.Pw() + '.'; });
  addB('n21', [1, 2], function (c) { var n = c.P(); return 'كان ' + n.w + ' ' + (n.g === 'f' ? 'واسعة' : 'واسعًا') + ' أكثر من اللازم، وأخفض من المتوقّع.'; });
  addB('n22', [0, 1, 2], function (c) { return 'لم يبق في ' + c.Pw() + ' شيء يُذكر بما كان.'; });

  /* ---------- بناء فصل ---------- */
  function buildChapter(opt) {
    var rng = mulberry32(opt.seed >>> 0);
    var c = new Chapter(rng, opt.ctx, opt.guard, opt.target || 1800);
    var paras = [], para = [], paraLen = 0, total = 0, tries = 0;
    var cap = Math.max(8, Math.ceil((c.target / 11) / B.length * 4));

    while (total < c.target && tries < c.target * 60) {
      tries++;
      var p = total / c.target;
      c.scene = p < 0.34 ? 0 : (p < 0.72 ? 1 : 2);
      var phase = c.scene;
      var pool = B.filter(function (b) { return b.beats.indexOf(phase) >= 0 && (c.builders[b.id] || 0) < cap; });
      if (!pool.length) pool = B.filter(function (b) { return b.beats.indexOf(phase) >= 0; });
      var b = pool[Math.floor(rng() * pool.length) % pool.length];
      c.bump();
      var s;
      try { s = b.fn(c); } catch (e) { s = ''; }
      if (!s) continue;
      var open = norm(s).split(' ')[0];
      if (open === c.lastOpen) { c.sameOpen++; } else { c.sameOpen = 0; c.lastOpen = open; }
      if (c.sameOpen > 1) continue;
      if (!c.guard.ok(s)) continue;
      c.guard.add(s);
      c.builders[b.id] = (c.builders[b.id] || 0) + 1;
      var w = words(s);
      total += w;
      if (/^(قال|قالت|سأل|«)/.test(s)) {
        if (para.length) { paras.push(para.join(' ')); para = []; paraLen = 0; }
        paras.push(s);
        continue;
      }
      para.push(s);
      paraLen += w;
      if (paraLen >= 40 + Math.floor(rng() * 30)) { paras.push(para.join(' ')); para = []; paraLen = 0; }
    }
    if (para.length) paras.push(para.join(' '));
    return { text: paras.join('\n\n'), words: total };
  }

  function generate(opts) {
    opts = opts || {};
    var idea = String(opts.idea || '').trim();
    var salt = opts.salt || (Date.now() % 100000);
    var seed = seedOf(idea + '|' + salt);
    var rng = mulberry32(seed);
    var ctx = opts.ctx || newCtx(rng, idea);
    var guard = new Guard(opts.guard);
    var wordsPer = opts.wordsPerChapter || 1800;
    var chapters = [];
    for (var i = 0; i < (opts.chapters || 3); i++) {
      var before = Object.keys(guard.sent).length;
      var ch = buildChapter({ seed: seed + (i + 1) * 7919 + Math.floor(rng() * 100000), guard: guard, ctx: ctx, target: wordsPer });
      chapters.push({ t: 'الفصل ' + arNum(i + 1), x: ch.text, words: ch.words, sentences: Object.keys(guard.sent).length - before });
    }
    return {
      title: titleFor(idea, ctx), sub: idea || 'رواية مولّدة', idea: idea,
      ctx: ctx, guard: guard.dump(), chapters: chapters,
      stats: {
        words: chapters.reduce(function (a, ch2) { return a + ch2.words; }, 0),
        sentences: Object.keys(guard.sent).length
      }
    };
  }

  function continueFrom(opts) {
    opts = opts || {};
    var rng = mulberry32(seedOf(String(opts.from || '') + '|' + (opts.salt || Date.now())));
    var ctx = opts.ctx || newCtx(rng, opts.idea || '');
    var guard = new Guard(opts.guard);
    var opening = String(opts.from || '').trim();
    var ch = buildChapter({ seed: seedOf(String(opts.from || 'x')) + Math.floor(rng() * 100000), guard: guard, ctx: ctx, target: opts.words || 1800 });
    var text = opening ? (opening + '\n\n' + ch.text) : ch.text;
    return {
      chapter: { t: 'الفصل ' + arNum(opts.index || 4), x: text, words: ch.words + words(opening) },
      ctx: ctx, guard: guard.dump()
    };
  }

  function titleFor(idea, ctx) {
    var t = String(idea || '').trim();
    if (t.length >= 4 && t.length <= 42) return t;
    if (t.length > 42) return t.slice(0, 40).replace(/\s+\S*$/, '') + '…';
    return 'رواية ' + ctx.heroM;
  }

  return {
    generate: generate, continueFrom: continueFrom, Guard: Guard,
    norm: norm, hash: hash, words: words, arNum: arNum, L: L,
    guardFromText: function (text) { var g = new Guard({}); g.addText(text); return g.dump(); },
    lexSize: function () {
      var n = 0, w = 0;
      for (var k in L) {
        for (var i = 0; i < L[k].length; i++) {
          n++;
          var e = L[k][i];
          var txt = (e && e.w) ? e.w : String(e);
          var parts = txt.split('|'), best = 1;
          for (var j = 0; j < parts.length; j++) {
            var cnt = parts[j].trim().split(/\s+/).filter(Boolean).length;
            if (cnt > best) best = cnt;
          }
          w += best;
        }
      }
      return { entries: n, words: w };
    }
  };
})();
