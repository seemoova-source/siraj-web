#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بيضيف بيانات منظّمة (schema.org) لصفحات الأعمال والرئيسية.

المشكلة: الصفحات الثابتة n/<id>/ كان فيها عنوان ووصف وصورة للمشاركة، بس مفيش
بيانات منظّمة، فجوجل مايعرفش إن دي كتب/قصص لمؤلف اسمه حمدي خالد.
السكربت ده بيقرا الميتا اللي في كل صفحة (مش بينتج نصوص جديدة) وبيحطها JSON-LD.
بيتخطى أي صفحة فيها البيانات خلاص، فممكن يتشغّل كل مرة من غير تكرار.

التشغيل: python3 scripts/add-jsonld.py
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://seemoova-source.github.io/siraj-web/'
AUTHOR = 'حمدي خالد'
PUBLISHER = 'مكتبة السراج'
AR2EN = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')


def meta(html, prop):
    m = re.search(r'<meta (?:property|name)="%s" content="([^"]*)"' % re.escape(prop), html)
    return m.group(1) if m else ''


def canon(html):
    m = re.search(r'<link rel="canonical" href="([^"]*)"', html)
    return m.group(1) if m else ''


def block(obj):
    body = json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=False)
    return '<script type="application/ld+json">\n' + body + '\n</script>\n'


def novel_urls():
    """عناوين الروايات الطويلة: عندها عنوان فرعي مش تصنيف، فمانكتبهوش genre."""
    try:
        with open(os.path.join(ROOT, 'data', 'index.json'), encoding='utf-8') as f:
            idx = json.load(f)
        return set(SITE + 'n/%s/' % str(w.get('id')) for w in idx)
    except Exception:
        return set()


def work_obj(html, novels=()):
    title = meta(html, 'og:title').replace(' — ' + PUBLISHER, '').strip()
    if not title:
        return None
    desc = meta(html, 'og:description')
    url = meta(html, 'og:url') or canon(html)
    img = meta(html, 'og:image')
    obj = {
        '@context': 'https://schema.org',
        '@type': 'Book',
        'name': title,
        'author': {'@type': 'Person', 'name': AUTHOR},
        'publisher': {'@type': 'Organization', 'name': PUBLISHER, 'url': SITE},
        'inLanguage': 'ar',
        'bookFormat': 'https://schema.org/EBook',
        'isAccessibleForFree': True,
    }
    if url:
        obj['url'] = url
    if img:
        obj['image'] = img
    if desc:
        obj['description'] = desc
        # «٧ فصل · حوالي ٤١ دقيقة قراية» — بنحوّلها لأرقام
        m = re.search(r'([٠-٩0-9]+)\s*فصل', desc)
        if m:
            try:
                obj['numberOfPages'] = int(m.group(1).translate(AR2EN))
            except ValueError:
                pass
        g = desc.split(' · ')[0].strip()
        if g and g != desc and len(g) < 24 and url not in novels:
            obj['genre'] = g
    return obj


def site_obj(html):
    desc = meta(html, 'description')
    return [
        {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            'name': PUBLISHER,
            'alternateName': 'السراج',
            'url': SITE,
            'inLanguage': 'ar',
            'description': desc,
            'author': {'@type': 'Person', 'name': AUTHOR},
        },
        {
            '@context': 'https://schema.org',
            '@type': 'Person',
            'name': AUTHOR,
            'url': SITE,
            'worksFor': {'@type': 'Organization', 'name': PUBLISHER, 'url': SITE},
        },
    ]


def add(path, objs):
    with open(path, encoding='utf-8') as f:
        html = f.read()
    if 'application/ld+json' in html:
        return 'skip'
    if '</head>' not in html:
        return 'no-head'
    ins = ''.join(block(o) for o in objs if o)
    if not ins:
        return 'empty'
    html = html.replace('</head>', ins + '</head>', 1)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    return 'ok'


def main():
    done = skip = 0
    novels = novel_urls()
    n_dir = os.path.join(ROOT, 'n')
    for name in sorted(os.listdir(n_dir)):
        p = os.path.join(n_dir, name, 'index.html')
        if not os.path.isfile(p):
            continue
        with open(p, encoding='utf-8') as f:
            html = f.read()
        obj = work_obj(html, novels)
        r = add(p, [obj])
        if r == 'ok':
            done += 1
        else:
            skip += 1
    home = os.path.join(ROOT, 'index.html')
    with open(home, encoding='utf-8') as f:
        hh = f.read()
    r = add(home, site_obj(hh))
    print('works: added %d, skipped %d | home: %s' % (done, skip, r))


if __name__ == '__main__':
    main()
