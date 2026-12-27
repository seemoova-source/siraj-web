#!/usr/bin/env python3
"""يبني data/readtime.json: عدد كلمات كل فصل في كل عمل.
الوقت عند الزائر بيتحسب في المتصفح: ٢٠٠ كلمة/دقيقة، والفصول أقل من ٣٠٠ كلمة مش محسوبة.
شغّله بعد أي تغيير في نص أي عمل:  python3 scripts/build-readtime.py"""
import json, gzip, os

WPM = 200
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def words(t):
    return len([x for x in str(t or '').split() if len(x) > 1])


def main():
    out = {'wpm': WPM, 'long': {}, 'short': {}}
    ndir = os.path.join(ROOT, 'data', 'n')
    for f in sorted(os.listdir(ndir)):
        if not f.endswith('.json'):
            continue
        j = json.load(open(os.path.join(ndir, f), encoding='utf-8'))
        out['long'][str(j['id'])] = [
            {'c': i, 't': c.get('t', ''), 'w': words(c.get('x', ''))}
            for i, c in enumerate(j.get('chapters', []))
        ]
    with gzip.open(os.path.join(ROOT, 'data', 'short', 'text.json.gz'), 'rt', encoding='utf-8') as fh:
        stories = json.load(fh)
    for s in stories:
        out['short'][s['i']] = [
            {'c': i, 't': ch[0], 'w': words(ch[1])} for i, ch in enumerate(s.get('c', []))
        ]
    dst = os.path.join(ROOT, 'data', 'readtime.json')
    with open(dst, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
    print('wrote', dst, os.path.getsize(dst), 'bytes')


if __name__ == '__main__':
    main()
