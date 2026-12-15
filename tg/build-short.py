#!/usr/bin/env python3
"""يبني قسم القصص القصيرة (١٠٥ قصة) من مصدر موقع الـ٧ فصول.
المصدر: ../../seven/data/novels.json + ../../seven/data/texts/<slug>/chNN.txt + ../../seven/covers/<slug>-front.webp
مفيش أي نص مكتوب بإيد: كل فصل بيتقرا من ملفه زي ما هو.
المخرجات: data/short/index.json (فهرس خفيف) + data/short/<slug>.json (ملف لكل قصة) + covers/short/<slug>.webp (مصغّرات)
التشغيل: python3 build-short.py   (من داخل مجلد tg)
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SEVEN = os.path.normpath(os.path.join(HERE, '..', '..', 'seven'))
SRC = os.path.join(SEVEN, 'data', 'novels.json')
OUT = os.path.join(HERE, 'data', 'short')
OUTCOV = os.path.join(HERE, 'covers', 'short')

data = json.load(open(SRC, encoding='utf-8'))
stories = data['novels']
os.makedirs(OUT, exist_ok=True)
os.makedirs(OUTCOV, exist_ok=True)

index = []
total_ch = 0
problems = []
for s in stories:
    slug = s['slug']
    chapters = []
    for ch in s['chapters']:
        rel = ch['file']                      # data/texts/<slug>/chNN.txt
        path = os.path.join(SEVEN, rel.replace('/', os.sep))
        if not os.path.exists(path):
            problems.append('ملف فصل ناقص: %s (%s)' % (slug, rel)); continue
        txt = open(path, encoding='utf-8').read().strip()
        if not txt:
            problems.append('فصل فاضي: %s (%s)' % (slug, rel)); continue
        label = (ch.get('label') or '').strip()
        title = (ch.get('title') or '').strip()
        t = (label + ' · ' + title) if (label and title) else (label or title or ('الفصل %d' % (len(chapters) + 1)))
        chapters.append({'t': t, 'x': txt})
    # الخاتمة والدرس المستفاد: ملفات بيشير ليها المصدر في closing/lesson (مش جوّه chapters)
    after = []
    for fld in ('closing', 'lesson'):
        rec = s.get(fld)
        if not rec or not rec.get('file'):
            continue
        path = os.path.join(SEVEN, rec['file'].replace('/', os.sep))
        if not os.path.exists(path):
            problems.append('ملف %s ناقص: %s' % (fld, slug)); continue
        txt = open(path, encoding='utf-8').read().strip()
        if not txt:
            problems.append('ملف %s فاضي: %s' % (fld, slug)); continue
        after.append({'t': (rec.get('title') or fld).strip(), 'x': txt})
    folder = os.path.join(SEVEN, 'data', 'texts', slug)
    on_disk = len([f for f in os.listdir(folder) if f.endswith('.txt')]) if os.path.isdir(folder) else 0
    if on_disk != len(s['chapters']) + len(after):
        problems.append('عدد ملفات النص مختلف: %s — متوقع %d، موجود %d' % (slug, len(s['chapters']) + len(after), on_disk))
    if len(chapters) != len(s['chapters']):
        problems.append('فصول مقروءة أقل: %s — %d من %d' % (slug, len(chapters), len(s['chapters'])))
    total_ch += len(chapters)
    sub = (s.get('tagline') or '').strip()
    genre = (s.get('genre') or '').strip()
    json.dump({'id': slug, 'title': s['title'], 'sub': sub, 'genre': genre,
               'dedication': s.get('dedication') or [], 'quote': (s.get('quote') or '').strip(),
               'chapters': chapters, 'after': after},
              open(os.path.join(OUT, slug + '.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))
    cov_src = os.path.join(SEVEN, s['cover'].replace('/', os.sep))
    cov_dst = os.path.join(OUTCOV, slug + '.webp')
    if os.path.exists(cov_src):
        subprocess.run(['magick', cov_src, '-resize', '168x252^', '-gravity', 'center',
                        '-extent', '168x252', '-quality', '72', '-strip', cov_dst], check=True)
    else:
        problems.append('غلاف ناقص: %s (%s)' % (slug, s['cover']))
    index.append({'id': slug, 'title': s['title'], 'sub': sub, 'genre': genre,
                  'cover': 'covers/short/%s.webp' % slug, 'n': len(chapters),
                  'extra': len(after)})

json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
json.dump({'stories': len(index), 'chapters': total_ch,
           'extra': sum(x['extra'] for x in index)},
          open(os.path.join(OUT, 'meta.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))

print('قصص:', len(index), '| فصول:', total_ch,
      '| قصص فيها أقسام إضافية:', sum(1 for x in index if x['extra'] >= 1),
      '| أقسام إضافية:', sum(x['extra'] for x in index))
print('مشاكل:', len(problems))
for p in problems[:20]:
    print('  -', p)
