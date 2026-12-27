#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بيبني صفحات المشاركة الثابتة + صور البطاقات لعرض اللينك.

المشكلة: الموقع كله صفحة واحدة بمسارات hash، فلو حد بعت لينك رواية على واتساب
البطاقة كانت بتطلع باسم المكتبة وصورة عامة. السكربت ده بيعمل لكل عمل صفحة
ثابتة n/<id>/ فيها عنوان العمل ووصفه وصورته، وبتحوّل الزائر على المسار الأصلي.

التشغيل: python3 scripts/build-share-pages.py
"""
import json
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://seemoova-source.github.io/siraj-web/'
OG_DIR = os.path.join(ROOT, 'share')
N_DIR = os.path.join(ROOT, 'n')

FONT_BOLD = '/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf'
FONT_REG = '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf'
FONT_SEMI = '/usr/share/fonts/truetype/noto/NotoSansArabic-SemiBold.ttf'

W, H = 1200, 630
GOLD = (216, 178, 92)
FG = (242, 232, 213)
HINT = (162, 152, 138)
BG = (10, 9, 8)


def ar(n):
    return str(n).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.truetype(FONT_REG, size)


def wrap(draw, text, fnt, max_w):
    words = text.split()
    lines, cur = [], ''
    for w in words:
        trial = (cur + ' ' + w).strip()
        if draw.textlength(trial, font=fnt) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def card(work, cover_path, out_path):
    """بطاقة ١٢٠٠×٦٣٠: الغلاف على اليمين والاسم والوصف على الشمال."""
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)

    # هالة دهبية خفيفة ورا الغلاف
    glow = Image.new('RGB', (W, H), BG)
    gd = ImageDraw.Draw(glow)
    gd.ellipse([620, -120, 1340, 750], fill=(34, 27, 15))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    img = Image.blend(img, glow, 0.9)
    d = ImageDraw.Draw(img)

    # خط دهبي رفيع تحت
    d.rectangle([0, H - 6, W, H], fill=(58, 46, 24))

    # الغلاف
    cov = Image.open(cover_path).convert('RGB')
    ch = 500
    cw = max(1, round(cov.width * ch / cov.height))
    cov = cov.resize((cw, ch), Image.LANCZOS)
    cov = cov.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=3))
    cx = W - 96 - cw
    cy = (H - ch) // 2
    # ظل
    shadow = Image.new('RGB', (W, H), (0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rectangle([cx - 10, cy + 14, cx + cw + 10, cy + ch + 20], fill=(0, 0, 0))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    img = Image.composite(shadow, img, shadow.convert('L').point(lambda v: min(255, v * 3)))
    img.paste(cov, (cx, cy))
    d = ImageDraw.Draw(img)
    d.rectangle([cx, cy, cx + cw - 1, cy + ch - 1], outline=(122, 98, 46), width=2)

    # النص
    tx2 = cx - 64
    tx1 = 96
    max_w = tx2 - tx1

    title = work['title']
    size = 66
    while size > 34:
        f = font(FONT_BOLD, size)
        lines = wrap(d, title, f, max_w)
        if len(lines) <= 2:
            break
        size -= 4
    f = font(FONT_BOLD, size)
    lines = wrap(d, title, f, max_w)[:3]
    lh = int(size * 1.42)
    block_h = lh * len(lines)
    ty = (H - block_h) // 2 - 74
    for i, ln in enumerate(lines):
        d.text((tx2, ty + i * lh), ln, font=f, fill=GOLD, anchor='ra',
               direction='rtl', language='ar')

    # سطر الوصف + سطر الأرقام (فصول / وقت القراية)
    fs = 34
    fsub = font(FONT_REG, fs)
    sy = ty + block_h + 26
    rows = []
    sub = work.get('line') or ''
    if sub and sub not in ('رواية', 'قصة'):
        rows.append(sub)
    if work.get('meta'):
        rows.append(work['meta'])
    for i, row in enumerate(rows[:2]):
        # الخط مافيهوش الرمز «·» فبيطلع مربع فاضي في الصورة، فبنكتب فاصلة عربية
        row = row.replace(' · ', '، ')
        for j, ln in enumerate(wrap(d, row, fsub, max_w)):
            if i + j > 1:
                break
            d.text((tx2, sy + (i + j) * int(fs * 1.5)), ln, font=fsub, fill=HINT, anchor='ra',
                   direction='rtl', language='ar')

    # توقيع المكتبة
    fsite = font(FONT_SEMI, 30)
    d.text((tx1, H - 86), 'مكتبة السراج', font=fsite, fill=(150, 128, 76), anchor='la',
           direction='rtl', language='ar')
    fauth = font(FONT_REG, 26)
    d.text((tx1 + 6, H - 128), 'حمدي خالد', font=fauth, fill=(120, 112, 100), anchor='la',
           direction='rtl', language='ar')

    img.save(out_path, 'JPEG', quality=86, optimize=True, progressive=True)


PAGE = '''<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} — مكتبة السراج</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{page}">
<meta name="theme-color" content="#0a0908">
<meta property="og:type" content="book">
<meta property="og:site_name" content="مكتبة السراج">
<meta property="og:locale" content="ar_EG">
<meta property="og:title" content="{title} — مكتبة السراج">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="غلاف {title} — مكتبة السراج">
<meta property="og:url" content="{page}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title} — مكتبة السراج">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{image}">
<style>
  html,body{{margin:0;height:100%;background:#0a0908;color:#f2e8d5;
    font-family:"Noto Naskh Arabic","Segoe UI",Tahoma,system-ui,sans-serif}}
  .w{{max-width:420px;margin:0 auto;padding:28px 20px 40px;text-align:center}}
  img{{width:150px;height:auto;border:2px solid rgba(216,178,92,.55);border-radius:6px}}
  h1{{color:#d8b25c;font-size:22px;margin:16px 0 6px;line-height:1.5}}
  p{{color:#a2988a;font-size:15px;margin:0 0 22px;line-height:1.7}}
  a.b{{display:inline-block;background:#d8b25c;color:#0a0908;text-decoration:none;
    font-weight:700;padding:13px 30px;border-radius:12px}}
  .n{{color:#6f685c;font-size:13px;margin-top:26px}}
</style>
</head>
<body>
<div class="w">
  <img src="{cover}" alt="غلاف {title}">
  <h1>{title}</h1>
  <p>{desc}</p>
  <a class="b" href="{hash}">افتح {kind}</a>
  <div class="n">بتنقلك على المكتبة…</div>
</div>
<script>
(function(){{
  var base={jsurl}, h=location.hash||'', m=/^#\/n\/[^\/]+\/(\d+)$/.exec(h);
  location.replace(m ? base+'/'+m[1] : base);
}})();
</script>
<noscript><meta http-equiv="refresh" content="0;url={hash}"></noscript>
</body>
</html>
'''


def main():
    novels = json.load(open(os.path.join(ROOT, 'data/index.json'), encoding='utf-8'))
    shorts = json.load(open(os.path.join(ROOT, 'data/short/index.json'), encoding='utf-8'))
    os.makedirs(OG_DIR, exist_ok=True)

    works = []
    for n in novels:
        works.append({
            'id': str(n['id']),
            'kind': 'long',
            'title': n['title'],
            'cover': n['cover'],
            'ch': len(n.get('chapters') or []),
            'm': n.get('m') or 0,
            'line': n.get('sub') or '',
            'meta': ' · '.join([x for x in [
                (ar(len(n.get('chapters') or [])) + ' فصل') if n.get('chapters') else '',
                ('حوالي ' + ar(n['m']) + ' دقيقة قراية') if n.get('m') else ''] if x]),
        })
    for s in shorts:
        works.append({
            'id': str(s['id']),
            'kind': 'short',
            'title': s['title'],
            'cover': s['cover'],
            'ch': s.get('n') or 0,
            'm': s.get('m') or 0,
            # «تأليف حمدي خالد» مكررة مع توقيع المكتبة تحت، فبنحط التصنيف بدالها
            'line': (s.get('genre') or '') if (s.get('sub') or '').startswith('تأليف')
                    else (s.get('sub') or s.get('genre') or ''),
            'meta': ' · '.join([x for x in [
                (ar(s['n']) + ' فصل') if s.get('n') else '',
                ('حوالي ' + ar(s['m']) + ' دقيقة قراية') if s.get('m') else ''] if x]),
        })

    made = 0
    for w in works:
        cover_src = os.path.join(ROOT, w['cover'])
        # أغلفة الروايات في الموقع صغيرة (168×252) للسرعة؛ النسخة الكبيرة (600×900)
        # موجودة في sarab/data/covers، فالبطاقة بتتولد من الأكبر لو موجودة
        if w['kind'] == 'long':
            big = os.path.join(ROOT, 'sarab/data/covers/%02d.webp' % int(w['id']))
            if os.path.exists(big):
                cover_src = big
        if not os.path.exists(cover_src):
            print('skip (no cover):', w['id'], w['cover'])
            continue
        ogname = ('s-' if w['kind'] == 'short' else 'n-') + w['id'] + '.jpg'
        ogpath = os.path.join(OG_DIR, ogname)
        card(w, cover_src, ogpath)

        page_url = SITE + 'n/' + w['id'] + '/'
        hash_url = SITE + '#/n/' + w['id']
        bits = []
        if w['line']:
            bits.append(w['line'])
        if w['ch']:
            bits.append(ar(w['ch']) + ' فصل')
        if w['m']:
            bits.append('حوالي ' + ar(w['m']) + ' دقيقة قراية')
        desc = ' · '.join(bits)
        desc = (desc + ' — من مكتبة السراج.') if desc else 'من مكتبة السراج.'

        html = PAGE.format(
            title=w['title'],
            desc=desc,
            page=page_url,
            image=SITE + 'share/' + ogname,
            cover=w['cover'],
            hash=hash_url,
            jsurl=json.dumps(hash_url, ensure_ascii=False),
            kind='الرواية' if w['kind'] == 'long' else 'القصة',
        )
        out = os.path.join(N_DIR, w['id'])
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(out, 'index.html'), 'w', encoding='utf-8') as fh:
            fh.write(html)
        made += 1

    # sitemap: بنشيل البلوك القديم ونحط واحد جديد
    sm_path = os.path.join(ROOT, 'sitemap.xml')
    sm = open(sm_path, encoding='utf-8').read()
    sm = re.sub(r'\s*<!-- works:start -->.*?<!-- works:end -->', '', sm, flags=re.S)
    rows = []
    for w in works:
        rows.append('  <url>\n    <loc>%sn/%s/</loc>\n    <changefreq>monthly</changefreq>\n'
                    '    <priority>0.7</priority>\n  </url>' % (SITE, w['id']))
    block = '\n  <!-- works:start -->\n' + '\n'.join(rows) + '\n  <!-- works:end -->\n'
    sm = sm.replace('</urlset>', block + '</urlset>')
    open(sm_path, 'w', encoding='utf-8').write(sm)

    print('pages + cards:', made)


if __name__ == '__main__':
    main()
