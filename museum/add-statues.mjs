#!/usr/bin/env node
/* add-statues.mjs — يحقن تماثيل الروايات الجديدة في باندل المتحف بعد أي rebuild.
   الاستخدام:  node museum/add-statues.mjs            (بيعدّل museum/index.html)
               node museum/add-statues.mjs --dry-run  (بيقول هيعمل إيه وبس)
   آمن إنه يتشغّل كذا مرة: لو التماثيل موجودة بالفعل، مش بيعمل حاجة. */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(here, 'index.html');
const DATA = path.join(here, 'statues-new.json');
const dry = process.argv.includes('--dry-run');

const T_START = 0.03;
const T_END = 0.97;
const SIDE = 3.8;
const HEIGHT = 2.15;

/* ---------- أدوات قراءة الكود ---------- */
function findClose(s, start, open, close) {
  let depth = 0, quote = null;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('مش لاقي القوس المقفول لـ ' + open);
}

function indexOfOrThrow(s, needle) {
  const i = s.indexOf(needle);
  if (i < 0) throw new Error('مش لاقي في الباندل: ' + needle);
  return i;
}

const ENTRY = /\{img:ST\.([A-Za-z0-9_]+),t:([\d.]+),side:(-?[\d.]+),h:([\d.]+),ar:([\d.]+),nm:"([^"]*)",nv:"([^"]*)"\}/g;

function parseEntries(arrText) {
  const out = [];
  let m;
  ENTRY.lastIndex = 0;
  while ((m = ENTRY.exec(arrText))) {
    out.push({
      key: m[1], t: parseFloat(m[2]), side: parseFloat(m[3]), h: parseFloat(m[4]),
      ar: parseFloat(m[5]), name: m[6], novel: m[7],
    });
  }
  return out;
}

function fmt(n) { return Number(n).toString(); }
function fmtT(n) { return n.toFixed(4); }

function entryText(e) {
  return '{img:ST.' + e.key + ',t:' + fmtT(e.t) + ',side:' + fmt(e.side) + ',h:' + fmt(e.h) +
    ',ar:' + fmt(e.ar) + ',nm:"' + e.name + '",nv:"' + e.novel + '"}';
}

/* ---------- قراءة الداتا ---------- */
const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const wanted = [];
for (const group of data.novels || []) {
  for (const s of group.statues || []) {
    wanted.push({
      key: s.key, name: s.name, img: s.img, ar: s.ar,
      novel: group.novel, hall: group.hall || group.novel,
    });
  }
}
if (!wanted.length) {
  console.log('مفيش تماثيل في statues-new.json — مفيش حاجة اتعملت.');
  process.exit(0);
}

let html = fs.readFileSync(HTML, 'utf8');

/* ---------- ١) خريطة الصور ST ---------- */
const stStart = indexOfOrThrow(html, 'const ST={');
const stOpen = html.indexOf('{', stStart);
const stClose = findClose(html, stOpen, '{', '}');
const stKeys = new Set();
for (const m of html.slice(stOpen, stClose).matchAll(/([A-Za-z0-9_]+):"img\//g)) stKeys.add(m[1]);

const stMissing = wanted.filter((s) => !stKeys.has(s.key));
if (stMissing.length) {
  const add = stMissing.map((s) => ',' + s.key + ':"' + s.img + '"').join('');
  html = html.slice(0, stClose) + add + html.slice(stClose);
}

/* ---------- ٢) مصفوفة التماثيل E ---------- */
const eStart = indexOfOrThrow(html, 'const E=[');
const eOpen = html.indexOf('[', eStart);
const eClose = findClose(html, eOpen, '[', ']');
const arrText = html.slice(eOpen, eClose + 1);
const existing = parseEntries(arrText);
const haveKeys = new Set(existing.map((e) => e.key));

const eMissing = wanted.filter((s) => !haveKeys.has(s.key));
if (!eMissing.length && !stMissing.length) {
  console.log('التماثيل الجديدة موجودة بالفعل (' + existing.length + ' تمثال في المتحف) — مفيش تغيير.');
  process.exit(0);
}

const rows = [];
const added = [];
const pushNew = (s) => {
  added.push(s);
  rows.push({ key: s.key, side: 0, h: HEIGHT, ar: s.ar, name: s.name, novel: s.novel });
};
if ((data.order || 'first') === 'last') {
  existing.forEach((e) => rows.push(e));
  eMissing.forEach(pushNew);
} else {
  eMissing.forEach(pushNew);
  existing.forEach((e) => rows.push(e));
}

/* توزيع متساوي على الممر + تبديل الناحية */
const n = rows.length;
const step = n > 1 ? (T_END - T_START) / (n - 1) : 0;
let side = SIDE;
for (let i = 0; i < n; i++) {
  rows[i].t = T_START + i * step;
  rows[i].side = side;
  side = -side;
}

/* ---------- ٣) تحقق قبل الكتابة ---------- */
for (const s of wanted) {
  const p = path.join(here, s.img);
  if (!fs.existsSync(p)) throw new Error('صورة ناقصة: ' + s.img);
}
const newArr = '[' + rows.map(entryText).join(',') + ']';
const rebuilt = html.slice(0, eOpen) + newArr + html.slice(eClose + 1);
if (parseEntries(newArr).length !== n) throw new Error('المصفوفة الجديدة مش سليمة');

if (dry) {
  console.log('[dry-run] هيتضاف ' + added.length + ' تمثال، الإجمالي هيبقى ' + n + '.');
  added.forEach((s) => console.log('  + ' + s.key + ' — ' + s.name + ' (' + s.novel + ')'));
  process.exit(0);
}

fs.writeFileSync(HTML, rebuilt);
console.log('اتضاف ' + added.length + ' تمثال. إجمالي التماثيل في المتحف: ' + n + '.');
added.forEach((s) => console.log('  + ' + s.key + ' — ' + s.name + ' (' + s.novel + ')'));
console.log('الباندل: ' + path.relative(process.cwd(), HTML));
