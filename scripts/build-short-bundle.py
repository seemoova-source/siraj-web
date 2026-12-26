#!/usr/bin/env python3
"""يبني data/short/text.json.gz: نص القصص القصيرة الـ١٠٥ في ملف واحد مضغوط.

بيتحمّل وقت البحث بس (مش مع فتح الصفحة)، وبيوفّر ١٠٥ طلب شبكة.
الصيغة: [{"i": id, "t": title, "c": [[chapter title, text], ...]}, ...]
بيتشغّل بعد أي تعديل في data/short/:  python3 scripts/build-short-bundle.py
"""
import glob, gzip, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'short')
OUT = os.path.join(SRC, 'text.json.gz')

files = sorted(f for f in glob.glob(os.path.join(SRC, '*.json'))
               if not f.endswith('index.json') and not f.endswith('meta.json'))
out = []
chars = 0
for f in files:
    d = json.load(open(f, encoding='utf-8'))
    chs = [[c.get('t', ''), c.get('x', '')] for c in (d.get('chapters') or []) + (d.get('after') or [])]
    for c in chs:
        chars += len(c[1])
    out.append({'i': d.get('id'), 't': d.get('title', ''), 'c': chs})

raw = json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
gz = gzip.compress(raw, 9)
open(OUT, 'wb').write(gz)
print('stories %d, chapters %d, chars %d' % (len(out), sum(len(s['c']) for s in out), chars))
print('raw %.2f MB -> gz %.2f MB' % (len(raw) / 1e6, len(gz) / 1e6))
