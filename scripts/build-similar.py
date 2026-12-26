#!/usr/bin/env python3
"""يبني data/similar.json: لكل عمل، أقرب ٣ أعمال بالتشابه في النص نفسه.

مش تصنيف ولا تسمية — تشابه مفردات وأسلوب: TF-IDF على كلمات العمل، وبعدين
cosine similarity بين كل عمل وكل عمل. النتيجة أرقام بس: [{"k":kind,"i":id}, ...].
بيتشغّل بعد أي تعديل في النصوص: python3 scripts/build-similar.py
"""
import glob, json, math, os, re, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'similar.json')

AR = re.compile(r'[\u0621-\u064A]+')

def norm_word(w):
    w = ''.join(c for c in w if not (0x064B <= ord(c) <= 0x065F or ord(c) == 0x0670 or ord(c) == 0x0640))
    w = (w.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ٱ', 'ا')
          .replace('ة', 'ه').replace('ى', 'ي').replace('ؤ', 'و').replace('ئ', 'ي'))
    return w

STOP = set('''
من في على عن الي الى ان أن لا ما هو هي هم كان كانت كانوا هذا هذه ذلك التي الذي كل بعد قبل مع بين حتي حتى
ثم قد لقد لو لم لن ولا وما وهو وهي فيه فيها به بها له لها عليه عليها منه منها اليه إليه انا أنا انت أنت
كنت كنتي كنا نا احنا إحنا زي برضه كده كدا بس يعني لما علشان عشان فيه فيا ليه ازاي إزاي ايه إيه واحد واحدة
ولا لكن لكنه غير فيه كمان تاني تانيه تانية جدا قوي خالص
'''.split())

def tokens(text):
    out = []
    for w in AR.findall(text or ''):
        n = norm_word(w)
        if len(n) < 3 or n in STOP:
            continue
        out.append(n)
    return out

works = []   # (kind, id, title, text)
subs = {}
for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'n', '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    txt = ' '.join((c.get('x') or '') for c in (d.get('chapters') or []) + (d.get('after') or []))
    works.append(('long', str(d.get('id')), d.get('title', ''), txt))
    subs['long:' + str(d.get('id'))] = d.get('sub', '')
for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'short', '*.json'))):
    if f.endswith('index.json') or f.endswith('meta.json'):
        continue
    d = json.load(open(f, encoding='utf-8'))
    txt = ' '.join((c.get('x') or '') for c in (d.get('chapters') or []) + (d.get('after') or []))
    works.append(('short', str(d.get('id')), d.get('title', ''), txt))
    subs['short:' + str(d.get('id'))] = d.get('sub', '')

N = len(works)
df = {}
tf = []
for _, _, _, txt in works:
    counts = {}
    for t in tokens(txt):
        counts[t] = counts.get(t, 0) + 1
    tf.append(counts)
    for t in counts:
        df[t] = df.get(t, 0) + 1

def vec(counts):
    v = {}
    for t, c in counts.items():
        idf = math.log((1 + N) / (1 + df[t])) + 1
        v[t] = (1 + math.log(c)) * idf
    norm = math.sqrt(sum(x * x for x in v.values())) or 1
    return {t: x / norm for t, x in v.items()}

vecs = [vec(c) for c in tf]
sim = {}
for i in range(N):
    scores = []
    for j in range(N):
        if i == j:
            continue
        a, b = vecs[i], vecs[j]
        if len(a) > len(b):
            a, b = b, a
        s = sum(x * b.get(t, 0) for t, x in a.items())
        scores.append((s, j))
    scores.sort(reverse=True)
    sim['%s:%s' % (works[i][0], works[i][1])] = [
        {'k': works[j][0], 'i': works[j][1], 't': works[j][2],
         'sub': subs.get('%s:%s' % (works[j][0], works[j][1]), ''), 'sc': round(s, 3)}
        for s, j in scores[:3]
    ]

open(OUT, 'w', encoding='utf-8').write(json.dumps(sim, ensure_ascii=False, separators=(',', ':')))
print('works', N, '->', OUT, os.path.getsize(OUT), 'bytes')
for k in list(sim)[:3]:
    print(k, [x['t'] for x in sim[k]])
