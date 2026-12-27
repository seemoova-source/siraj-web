#!/usr/bin/env python3
"""يقسّم نص القصص (data/short/text.json.gz) لعشرة أجزاء صغيرة.

الموقع بيحمّل الأجزاء في الخلفية بعد ما الصفحة تبقى جاهزة، والبحث بيعرض نتايج
كل جزء أول ما يوصل — عشان أول نتيجة تظهر بسرعة على النت الضعيف.

التشغيل: python3 scripts/build-short-chunks.py
"""
import gzip, json, os, sys

SRC = 'data/short/text.json.gz'
N = 10

def main():
    with gzip.open(SRC, 'rt', encoding='utf-8') as f:
        data = json.load(f)
    if not isinstance(data, list) or not data:
        sys.exit('bad bundle')
    size = (len(data) + N - 1) // N
    total = 0
    for k in range(N):
        part = data[k * size:(k + 1) * size]
        if not part:
            continue
        out = 'data/short/t%d.json.gz' % (k + 1)
        with gzip.open(out, 'wt', encoding='utf-8') as f:
            json.dump(part, f, ensure_ascii=False, separators=(',', ':'))
        sz = os.path.getsize(out)
        total += sz
        print(out, len(part), 'works', sz // 1024, 'KB')
    print('total', total // 1024, 'KB of', len(data), 'works')

if __name__ == '__main__':
    main()
