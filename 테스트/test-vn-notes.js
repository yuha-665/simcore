const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.57.2 📝 쪽지 — 글 앞뒤에 붙는 <dm-memo> · <Thoughts>가 VN의 쪽을 차지하지 않는다.
// 리수와 정규식은 우리 뒤에서 그것을 접거나 지운다. 그래서 눌러 읽기의 글 끝마다 빈 대사창이 떴고(유저 채팅 스무 개, 2026-12-25),
// 응답이 메모 가운데서 끊기면 "닫는 표식이나 글 끝까지"를 지우는 정규식이 상태창까지 지웠다.
const fs = require('fs'), src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), J = JSON.stringify;
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const V = globalThis.__SC.require('vn');
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? pass++ : fail++; };
const packs = [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['rose', 'viola'] }, { id: 'emo', values: ['default', 'smile'] }] }], cfg = V.vnConfig({ vn: { on: true, names: { rose: '로제', viola: '비올라' } } });
const make = (t) => V.renderVnMessage(t, { cfg, n: 1, assetSet: new Set(['rose.default', 'rose.smile', 'viola.default', 'viola.smile']), picks: null, packs, buttons: [{ key: 'a', label: '마감' }], statusHtml: '<div class="sim-status">상태</div>', at: { i: 0, age: 0 }, fresh: false });
const bare = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, ''), hide = (h) => bare(h).replace(/<dm-memo>([\s\S]*?)(?:<\/dm-memo>|$)\s*/g, '');   // 숨기는 정규식 — 유저가 쓰는 모듈의 것
const pageText = (h) => h.split(/(?=<div class="sim-vn-pg sim-vn-pg-)/).slice(1).map((p) => p.split('</div>\n\n</div></div>')[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
const STORY = '숲길이 하얗다.\n\n<img="rose.smile">\n"괜찮아요."\n\n<img="viola.smile">\n"안 추워!"', MEMO = '<dm-memo>\nOff-page: hearth fire burning down; fresh logs needed.\n\nOpen: morning walk.\n</dm-memo>', base = make(STORY), P0 = pageText(bare(base.html));
const names = (h) => [...h.matchAll(/sim-vn-ch-\w+[^>]*src="\{\{raw::([^}]+)/g)].map((m) => m[1]).join();

{
  const r = make(`${STORY}\n\n${MEMO}`);
  ck('★ 끝에 붙은 메모는 쪽을 늘리지 않는다', r.pages.length === base.pages.length, r.pages.length);
  ck('★ 메모를 숨긴 뒤 빈 쪽이 없다 · 글은 그대로', J(pageText(hide(r.html))) === J(P0), J(pageText(hide(r.html))));
  ck('숨기지 않는 사람에게는 끝 쪽에 그대로 보인다 — 잃지 않는다', /안 추워[\s\S]*morning walk/.test(pageText(bare(r.html)).at(-1)), J(pageText(bare(r.html)).at(-1)));
  ck('빈 줄이 든 메모도 쪼개지 않는다', r.html.includes(MEMO), '');
  const lp = make(`${STORY}\n\n${MEMO}\n\n<LP-CTRL/>`); ck('메모 뒤에 번역 단추 자리가 또 있어도', lp.pages.length === base.pages.length && lp.html.includes('<LP-CTRL/>') && J(pageText(hide(lp.html))) === J(P0), lp.pages.length);
  ck('★ 번역 단추 자리만 있으면 전과 글자까지 같은 자리', make(`${STORY}\n<LP-CTRL/>`).html.includes('"안 추워!"\n<LP-CTRL/>'), '');
}
{
  const r = make(`${STORY}\n\n<dm-memo>\nOff-page: hearth fi`), h = hide(r.html);
  ck('★ 메모 가운데서 끊긴 응답 — 닫아 줘서 상태창과 단추가 안 지워진다', /sim-status/.test(h) && /마감/.test(h) && J(pageText(h)) === J(P0), h.slice(-200));
  ck('끊긴 채로 흘러 나오는 동안에도 쪽 수가 안 흔들린다', ['<dm-memo>', '<dm-memo>\nOff', `${MEMO.slice(0, 40)}`].every((m) => make(`${STORY}\n\n${m}`).pages.length === base.pages.length), '');
}
{
  const TH = '<Thoughts>\nLet me plan.\n\nUse <img="viola.default"> first.\n\n"She smiles."\n</Thoughts>', r = make(`${TH}\n${STORY}`);
  ck('★ 추론 모델의 생각은 틀 위로 — 틀은 글자까지 같다', r.html === `${TH}\n\n${base.html}`, r.html.slice(0, 200));
  ck('★ 생각에 적힌 그림 이름은 무대에 안 나온다', names(r.html.slice(TH.length)) === names(base.html) && !/viola\.default/.test(names(r.html.slice(TH.length))), names(r.html));
  ck('두 겹이어도', make(`<Thoughts>\na\n<Thoughts>\nb\n</Thoughts>\nc\n</Thoughts>\n${STORY}`).html.endsWith(base.html), '');
  for (const t of ['think', 'thinking', 'thought', 'reasoning']) ck(`<${t}>도 같다`, make(`<${t}>\nplan\n\nmore\n</${t}>\n\n${STORY}`).html.endsWith(base.html), '');
  const live = make('<Thoughts>\nLet me plan.\n\nThen'); ck('생각이 흘러 나오는 중 — 대사창에 안 쏟아진다', live.html.startsWith('<Thoughts>') && !/Let me plan/.test(live.html.slice(live.html.indexOf('sim-vn-frame'))), live.html.slice(0, 160));
  const lost = make(`<think>\n${STORY}`); ck('★ 닫는 것을 잊은 생각 뒤에 본문이 이어지면 본문을 잃지 않는다', J(names(lost.html)) === J(names(base.html)) && /괜찮아요/.test(pageText(bare(lost.html)).join()), J(pageText(bare(lost.html))));
  ck('글 가운데서 낱말로 쓴 <think>는 글이다', pageText(bare(make(`그는 <think>라고 적었다.\n\n${STORY}`).html)).length === base.pages.length + 1, '');
}
{
  const PLAN = `<plan>\n${'Next: they reach the lake and talk about the old pier. '.repeat(12)}\n\nTone: soft.\n</plan>`, r = make(`${PLAN}\n\n${STORY}`);
  ck('★ 앞에 붙은 긴 계획도 첫 쪽에 — 숨기면 첫 쪽이 비지 않는다', r.pages.length === base.pages.length && J(pageText(bare(r.html).replace(/<plan>[\s\S]*?<\/plan>/, ''))) === J(P0), r.pages.length);
  const both = make(`${PLAN}\n\n${STORY}\n\n${MEMO}`); ck('앞뒤로 다 붙어도', both.pages.length === base.pages.length, both.pages.length);
}
{   // 쪽지가 아닌 것 — 전과 같아야 한다
  const same = (n, t, want) => { const r = make(t); ck(n, r.pages.length === want, `${r.pages.length} ${J(pageText(bare(r.html)))}`); };
  same('★ 본문을 통째로 감싼 상자는 전처럼 나뉜다', `<story>\n\n${STORY}\n\n</story>`, base.pages.length);
  same('감싼 본문 뒤의 메모는 쪽지다', `<story>\n\n${STORY}\n\n</story>\n\n${MEMO}`, base.pages.length);
  same('그림이 든 상자는 그대로 한 쪽', `${STORY}\n\n<phone>\n<img="rose.default">\n"문자 왔어요"\n</phone>`, base.pages.length + 1);
  same('글 가운데의 상자도 그대로', `숲길이 하얗다.\n\n<note>\n쪽지가 떨어져 있다.\n</note>\n\n<img="rose.smile">\n"괜찮아요."\n\n<img="viola.smile">\n"안 추워!"`, base.pages.length + 1);
  same('HTML 상자(<details>)는 그대로', `${STORY}\n\n<details><summary>속마음</summary>춥다</details>`, base.pages.length + 1);
  same('쪽지뿐인 글은 그 글을 보여 준다', MEMO, make(MEMO).pages.length); ck('비어 버리지 않는다', /morning walk/.test(pageText(bare(make(MEMO).html)).join()), '');
  const plain = '눈이 왔다. 길이 하얗고 발자국이 하나도 없다.\n\n<b>멀리</b> 굴뚝 연기가 보인다.'; ck('쪽지가 없으면 가른 것이 없다', J(V.splitNotes(plain)) === J({ think: '', head: '', text: plain, tail: '' }), J(V.splitNotes(plain)));
  ck('그림 없는 글 — 짧은 쪽이 쪽지다', V.splitNotes(`${plain}\n\n<memo>\n짧은 메모\n</memo>`).tail.startsWith('<memo>') && V.splitNotes(`짧다.\n\n<body-text>\n${plain}\n</body-text>`).tail === '', '');
  ck('빈 글 · 표식만 있는 글에서 안 죽는다', ['', '<LP-CTRL/>', '<a></a>', '</dm-memo>', '<dm-memo>', '<Thoughts>', '<Thoughts></Thoughts>', '< >', '<<x>>'].every((t) => typeof make(t).html === 'string'), '');
  const big = `${'<x-a>'.repeat(3000)}${STORY}${'</x-a>'.repeat(2999)}`, t0 = Date.now(); make(big); ck('이상한 글에도 느려지지 않는다', Date.now() - t0 < 1500, `${Date.now() - t0}ms`);
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
