const fs = require('fs');
const path = require('path');
const dir = __dirname;
const fragment = fs.readFileSync(path.join(dir, 'article.html'), 'utf8').replace(/<img src="(images\/[^\"]+)"[^>]*>/g, (tag, src) => '<a href="' + src + '" target="_blank" rel="noopener noreferrer" title="이미지 원본 보기">' + tag + '</a>');
const matches = [...fragment.matchAll(/src="images\/([^"]+)"/g)];
const names = matches.map(m => m[1]);
if (new Set(names).size !== 11 || matches.length !== 11) throw new Error('Expected 11 unique screenshots');
for (const name of names) if (!fs.existsSync(path.join(dir, 'images', name))) throw new Error('Missing image ' + name);
const allowed = new Set(['div','p','strong','b','br','pre','img','span','details','summary','a','blockquote']);
const stack = [];
for (const match of fragment.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi)) {
  const tag = match[2].toLowerCase();
  if (!allowed.has(tag)) throw new Error('Unexpected tag ' + tag);
  if (['br','img'].includes(tag) || match[3]) continue;
  if (match[1]) { if (stack.pop() !== tag) throw new Error('Unbalanced ' + tag); } else stack.push(tag);
}
if (stack.length || /[\u200b-\u200f\u2060\ufeff\ufffd]/u.test(fragment)) throw new Error('HTML balance or invisible character error');
if (/\s(?:class|on[a-z]+)\s*=/i.test(fragment)) throw new Error('Forbidden attribute');
const wrap = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>심코어 그림 사용가이드 — 대표 기능 3개</title></head><body style="margin:0;background:#f6f4ee">';
fs.writeFileSync(path.join(dir,'index.html'), Buffer.from(wrap + fragment + '</body></html>', 'utf8'));
let post = fragment;
names.forEach((name,i) => { post = post.replaceAll('images/' + name, '__ARCA_IMAGE_' + String(i+1).padStart(2,'0') + '__'); });
fs.writeFileSync(path.join(dir,'아카라이브-본문.html'), Buffer.from(post, 'utf8'));
fs.writeFileSync(path.join(dir,'이미지-순서.txt'), Buffer.from(names.map((name,i) => String(i+1).padStart(2,'0') + '\t' + name).join('\n') + '\n', 'utf8'));
fs.writeFileSync(path.join(dir,'접기-확인용.html'), Buffer.from('<details><summary>눌러서 펼쳐보기</summary><p>이 문장은 펼쳤을 때만 보이면 됩니다.</p></details>\n','utf8'));
const helper = fs.readFileSync(path.join(dir,'upload-helper.template.html'),'utf8');
const payload = JSON.stringify({ post, names }).replace(/</g,'\\u003c');
fs.writeFileSync(path.join(dir,'게시준비.html'), Buffer.from(helper.replace('__GUIDE_DATA__', payload),'utf8'));
console.log(JSON.stringify({ images: names.length, sections: (fragment.match(/<details\b/g)||[]).length, html: 'valid', folding: 'requires Arca save verification' }));
