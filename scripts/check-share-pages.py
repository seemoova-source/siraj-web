#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بيتأكد إن صفحات المشاركة الثابتة (n/<id>/) وبطاقاتها (share/*.jpg) كلها شغالة لايف.

الاستخدام:
  python3 scripts/check-share-pages.py            # يفحص الموقع اللايف
  python3 scripts/check-share-pages.py --local    # يفحص الملفات اللي عندنا بس

بيطبع سطر لكل حاجة بايظة، وفي الآخر ملخص. كود الخروج 1 لو فيه أي مشكلة.
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://seemoova-source.github.io/siraj-web/'


def works():
    novels = json.load(open(os.path.join(ROOT, 'data/index.json'), encoding='utf-8'))
    shorts = json.load(open(os.path.join(ROOT, 'data/short/index.json'), encoding='utf-8'))
    out = []
    for n in novels:
        out.append((str(n['id']), n['title'], 'n-%s.jpg' % n['id']))
    for s in shorts:
        out.append((str(s['id']), s['title'], 's-%s.jpg' % s['id']))
    return out


def head(url, timeout=20):
    req = urllib.request.Request(url, method='GET', headers={'User-Agent': 'siraj-check'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(40000)
    except Exception as e:
        return 0, str(e).encode()


def check_live(item):
    wid, title, card = item
    page = SITE + 'n/' + wid + '/'
    st, body = head(page)
    if st != 200:
        return 'page %s -> %s' % (page, st)
    text = body.decode('utf-8', 'ignore')
    if 'og:title' not in text or 'share/' + card not in text:
        return 'page %s بلا بطاقة صحيحة' % page
    st2, img = head(SITE + 'share/' + card)
    if st2 != 200:
        return 'card %sshare/%s -> %s' % (SITE, card, st2)
    if len(img) < 5000:
        return 'card %sshare/%s صغيرة أوي (%d بايت)' % (SITE, card, len(img))
    return None


def check_local(item):
    wid, title, card = item
    page = os.path.join(ROOT, 'n', wid, 'index.html')
    if not os.path.exists(page):
        return 'مفيش صفحة ' + page
    text = open(page, encoding='utf-8').read()
    if 'share/' + card not in text:
        return 'الصفحة %s بتشاور على بطاقة غلط' % page
    c = os.path.join(ROOT, 'share', card)
    if not os.path.exists(c):
        return 'مفيش بطاقة ' + c
    if os.path.getsize(c) < 5000:
        return 'بطاقة صغيرة ' + c
    return None


def main():
    local = '--local' in sys.argv
    ws = works()
    fn = check_local if local else check_live
    bad = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        for res in ex.map(fn, ws):
            if res:
                bad.append(res)
    print('اتفحص %d عمل (%s)' % (len(ws), 'محلي' if local else 'لايف'))
    for b in bad:
        print(' ✗', b)
    print('مشاكل: %d' % len(bad))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
