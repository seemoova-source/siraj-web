#!/usr/bin/env python3
"""يبني بيانات الميني أب من نفس مصدر المكتبة: ../sarab/data/novels.js
التشغيل: python3 build-data.py   (من داخل مجلد tg)
لا يكتب أي نص بإيده: بياخد النصوص زي ما هي من المصدر، ويقصّر بس الأغلفة لمصغّرات."""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'sarab', 'data', 'novels.js')
COVERS = os.path.join(HERE, '..', 'sarab', 'data', 'covers')
OUT = os.path.join(HERE, 'data')
OUTN = os.path.join(OUT, 'n')
OUTCOV = os.path.join(HERE, 'covers')

# تصحيح مطابقة الغلاف بالرواية:
# في المصدر (novels.js) الرواية 3 «قلم وألم» مربوطة بـ covers/03.webp، والرواية 4
# «إثار والكتاب الذي غنّى» مربوطة بـ covers/04.webp — لكن الاسم المطبوع على صورة
# 03.webp هو «إثار والكتاب الذي غنّى»، وعلى 04.webp هو «قلم وألم». يعني الغلافين
# مقلوبين في المصدر. التصحيح هنا بمطابقة الاسم المطبوع على الغلاف، مش بالترتيب
# ومش برقم الملف. (المصدر نفسه ما اتغيّرش.)
COVER_FIX = {3: '04.webp', 4: '03.webp'}

raw = open(SRC, encoding='utf-8').read()
data = json.loads(raw[raw.index('['):raw.rindex(']') + 1])

os.makedirs(OUTN, exist_ok=True)
os.makedirs(OUTCOV, exist_ok=True)

index = []
for n in data:
    nid = int(n['id'])
    stem = os.path.splitext(os.path.basename(n.get('cover', '')))[0] or ('%02d' % nid)
    src_stem = os.path.splitext(COVER_FIX.get(nid, stem + '.webp'))[0]
    cov = 'covers/%02d.webp' % nid
    index.append({
        'id': nid,
        'title': n['title'],
        'sub': n.get('sub', ''),
        'cover': cov,
        'chapters': [c['t'] for c in n['chapters']],
    })
    with open(os.path.join(OUTN, '%02d.json' % nid), 'w', encoding='utf-8') as f:
        json.dump({'id': nid, 'title': n['title'], 'sub': n.get('sub', ''),
                   'chapters': [{'t': c['t'], 'x': c['x']} for c in n['chapters']]},
                  f, ensure_ascii=False, separators=(',', ':'))
    src_cover = os.path.join(COVERS, src_stem + '.webp')
    dst_cover = os.path.join(OUTCOV, '%02d.webp' % nid)
    if os.path.exists(src_cover):
        subprocess.run(['magick', src_cover, '-resize', '168x252^', '-gravity', 'center',
                        '-extent', '168x252', '-quality', '72', '-strip', dst_cover], check=True)

with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
    json.dump(index, f, ensure_ascii=False, separators=(',', ':'))

print('novels:', len(index), '| chapters:', sum(len(n['chapters']) for n in index))
