const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.55.0 🖼 빠진 그림 채우기 (assets.fill) — 본문 AI가 그림 태그를 통째로 빠뜨린 응답(유저 실기 2026-12-24: 여섯 명 장면, 대사 18줄에 태그 0개).
// VN 무대의 인물 · 이름표 · 간격이 전부 그 태그를 보고 붙으므로 화면이 맨글이 된다. 보조에게 대사 번호마다 누구 · 무슨 표정인지만 묻고 태그는 플러그인이 끼운다.
const fs = require('fs'), src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, A = SC.require('assets'), E = SC.require('engine'), V = SC.require('vn'), { validateSchema } = SC.require('validate');
const R = [], J = JSON.stringify, clone = (x) => JSON.parse(J(x)), ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const EMO = ['default', 'smile', 'angry', 'nervous', 'proud', 'surprised', 'acting_coy', 'contemptuous', 'embarrassed', 'worried', 'relieved', 'determined'], ACT = ['wave', 'sit', 'cook', 'sleep', 'read_book', 'hold_hands', 'carry_box', 'clean_floor'];
const WHO = { azki: '아즈키', kanata: '카나타', syuen: '슈엔', furina: '푸리나' };
const S = {
  simcore: '0.1', meta: { name: '여럿' }, vars: [{ id: 'gold', label: '돈', type: 'int', init: 5, min: 0, max: 99 }, { id: 'met', label: '합류', type: 'bool', init: true }],
  updater: { allow: [{ id: 'gold', maxDelta: 5 }] }, promptState: { template: '돈 {gold}', systemGuide: '[장면] 한 장면만 쓴다.' },
  assets: { by: 'main', packs: Object.keys(WHO).flatMap((w) => [
    { id: `${w}_face`, source: 'x', format: '<img="{name}">', sep: '.', usage: `${WHO[w]}의 대사마다 그 대화문 바로 윗줄에 1장`, ...(w === 'furina' ? { when: 'met' } : {}), slots: [{ id: 'who', values: [w] }, { id: 'outfit', values: ['coat'], fallback: 'coat' }, { id: 'emotion', values: EMO, fallback: 'default' }] },
    { id: `${w}_scene`, source: 'x', format: '<img="{name}">', sep: '.', usage: '행동이 중심인 장면', ...(w === 'furina' ? { when: 'met' } : {}), slots: [{ id: 'who', values: [w] }, { id: 'outfit', values: ['coat'], fallback: 'coat' }, { id: 'act', values: ACT, fallback: 'sit' }] }]) },
  vn: { on: true, names: WHO }, statusUI: { mode: 'auto', groups: [{ label: '돈', items: [{ var: 'gold' }] }] },
};
const st0 = () => { const s = E.initState(S); s.meta.setupDone = true; return s; }, L = (s = S, v = {}) => E.makeLookup(s, { ...st0().vars, ...v });
const BARE = '선생이 철문을 밀어 열었다. 천장 등이 켜졌다.\n\n아즈키가 필터 통을 열어 살폈다.\n\n"막힌 곳은 없어 보이네요. 바로 시작할게요."\n\n카나타는 조임 나사를 맨손으로 쥐었다.\n\n"어라, 이거 또 꽉 물렸네."\n\n"야! 지난번처럼 부러뜨리기만 해 봐!"\n\n슈엔이 빽 소리를 질렀다.\n\n"맞는 말이긴 해."\n\n선생이 화면을 껐다.';
const SET = new Set(Object.keys(WHO).flatMap((w) => [...EMO, ...ACT].map((e) => `${w}.coat.${e}`)));

// ── ① 본문 AI에게 가는 글
{ const t = A.mainInjectionText(S, L()), one = clone(S); one.assets.packs = [one.assets.packs[0]]; delete one.assets.packs[0].usage;
  ck('① 쓰임새가 적힌 팩이 있으면 "넣어도 된다"가 아니라 매 응답 넣으라고 한다', /in every reply/.test(t) && !/You may/.test(t) && /You may/.test(A.mainInjectionText(one, L())), t.slice(0, 200));
  ck('① 같은 목록은 한 번만 — 네 사람의 표정 목록이 한 벌', t.split(EMO.join(', ')).length === 2 && t.split(ACT.join(', ')).length === 2 && (t.match(/same list as pack "azki_face"/g) || []).length === 3 && (t.match(/same list as pack "azki_scene"/g) || []).length === 3, t);
  ck('① 짧은 목록은 그대로 적고, 기본값을 알려 준다', /outfit \(default: coat\): coat/.test(t) && /emotion \(default: default\)/.test(t) && !/who: same/.test(t), t.slice(0, 700));
  const gone = clone(S); gone.assets.packs[0].when = 'not met'; const g = A.mainInjectionText(gone, L());
  ck('① 첫 팩이 닫히면 목록은 다음 열린 팩에 적힌다', g.includes(EMO.join(', ')) && /same list as pack "kanata_face"/.test(g) && !/azki_face/.test(g), g.slice(0, 500));
  const block = E.sendPhase(S, st0(), { rng: () => 0.5, userText: '가자' }).promptBlock, off = clone(S); off.vn.on = false;
  ck('① VN 봇은 맨 끝에서 한 번 더 짚는다', /\[그림\][^\n]*윗줄[^\n]*$/.test(block.trim()), block.slice(-300)); ck('① VN이 아닌 봇에는 그 줄이 없다', !/\[그림\]/.test(E.sendPhase(off, st0(), { rng: () => 0.5, userText: '가자' }).promptBlock)); }

// ── ② 언제 묻나
{ const ask = (t, s = S) => A.fillAsk(s, L(s), t), tagged = BARE.replace(/\n\n"막/, '\n\n<img="azki.coat.smile">\n"막').replace(/\n\n"어/, '\n\n<img="kanata.coat.nervous">\n"어');
  ck('② 태그가 하나도 없고 대사가 있으면 묻는다 — 네 줄', ask(BARE)?.lines.length === 4, J(ask(BARE)?.lines));
  ck('② 제대로 온 응답은 안 묻는다', ask(tagged) === null); ck('② 대사가 없는 서술은 안 묻는다', ask('눈이 온다.\n\n"그림" 이야기를 "따옴표"로 했다.'.replace('"그림"', '그가 "그림"')) === null);
  const many = Array.from({ length: 9 }, (_, i) => `"대사 ${i + 1}"`).join('\n\n'), half = '<img="azki.coat.smile">\n' + many;
  ck('② 아홉 줄에 한 장뿐이면 나머지 여덟 줄을 묻는다', ask(half)?.lines.length === 8 && !ask(half).lines.some((l) => l.text.includes('대사 1"')), J(ask(half)?.lines.map((l) => l.text)));
  const off = clone(S); off.assets.fill = false; const plain = clone(S); plain.vn.on = false; const want = clone(plain); want.assets.fill = true; const aux = clone(S); aux.assets.by = 'aux';
  ck('② VN 봇은 기본으로 켜짐 · 끌 수 있고 · VN이 아닌 봇은 켜야 한다 · 보조가 그림을 고르는 봇은 해당 없음', !ask(BARE, off) && !ask(BARE, plain) && !!ask(BARE, want) && !ask(BARE, aux));
  ck('② 코드 울타리와 쪽지 안의 따옴표는 대사가 아니다', ask('```\n"code"\n```\n\n<dm-memo>\n"메모"\n</dm-memo>') === null, J(ask('```\n"code"\n```\n\n<dm-memo>\n"메모"\n</dm-memo>'))); }

// ── ③ 보조에게 가는 글
{ const p = E.buildAuxPrompt(S, st0(), BARE, '가자'), t2 = E.buildAuxPrompt(S, st0(), '눈이 온다.', '가자');
  const extra = text => E.auxRequest(S, st0(), text, '가자').cap - Math.max(400, E.auxOutputBudget(S, st0(), text + '\n가자'));
  ck('③ 빠진 표정을 요청할 때만 600 가산', extra(BARE) === 600 && extra('눈이 온다.') === 0);
  ck('③ 대사 번호 · 인물 이름 · 표정 목록을 준다', /"faces"/.test(p) && /1\. "막힌 곳은/.test(p) && /4\. "맞는 말이긴/.test(p) && /azki = 아즈키/.test(p) && p.split(EMO.join(', ')).length === 2, p.slice(-1500));
  ck('③ 유저 말과 모르는 말은 빼라고 한다', /빼라/.test(p.slice(p.indexOf('"faces"')))); ck('③ 빠진 게 없으면 한 글자도 안 는다', !/faces/.test(t2));
  const none = clone(S); none.updater.allow = []; ck('③ 갱신할 변수가 없는 봇도 빠진 응답이면 보조를 부른다', E.auxHasWork(none, st0(), BARE) && !E.auxHasWork(none, st0(), '눈이 온다.') && !E.auxHasWork(none, st0()));
  const r = E.parseAuxResponse('{"changes":{},"reasons":{},"faces":[[1,"azki","smile"]]}'); ck('③ 답을 읽는다', J(r?.faces) === '[[1,"azki","smile"]]' && !!E.parseAuxResponse('{"faces":[[1,"azki","smile"]]}') && E.parseAuxResponse('{"changes":{}}').faces === null, J(r)); }

// ── ④ 끼우기
{ const put = (faces, set = SET, s = S, v = {}) => A.placeFaces(s, L(s, v), BARE, faces, set), r = put([[1, 'azki', 'relieved'], [2, '카나타', 'nervous'], [3, 'Syuen', 'ANGRY'], [4, '선생', 'smile']]);
  ck('④ 대사 바로 윗줄에 — 이름은 한글로 와도, 대소문자가 달라도', r.placed === 3 && r.text.includes('<img="azki.coat.relieved">\n"막힌') && r.text.includes('<img="kanata.coat.nervous">\n"어라') && r.text.includes('<img="syuen.coat.angry">\n"야!') && r.text.includes('\n\n"맞는 말이긴 해."'), r.text);
  ck('④ 태그를 빼면 원래 글 그대로다', r.text.replace(/<img="[^"]*">\n/g, '') === BARE);
  ck('④ 모르는 표정은 기본 표정, 없는 그림도 기본 표정', put([[1, 'azki', '활짝웃음']]).text.includes('azki.coat.default') && put([[1, 'azki', 'smile']], new Set(['azki.coat.default'])).text.includes('azki.coat.default'));
  ck('④ 이상한 답은 버린다 — 없는 번호 · 모양이 다른 줄 · 배열이 아닌 것', put([[9, 'azki', 'smile'], 'x', null, [1], { n: 1 }]).placed === 0 && put('x').placed === 0 && put(null).text === BARE);
  ck('④ 객체로 답해도 받는다', put([{ n: 1, who: 'azki', emotion: 'smile' }]).text.includes('azki.coat.smile'));
  ck('④ 닫힌 팩의 인물은 안 끼운다', put([[1, 'furina', 'proud']], SET, S, { met: false }).placed === 0 && put([[1, 'furina', 'proud']]).placed === 1);
  // 채운 글이 VN 화면에서 앞 응답과 똑같이 서나 — 이름표와 간격
  const cfg = V.vnConfig(S), draw = (t) => { const c = V.extractCuts(t, S.assets.packs, { anchor: null, assetSet: SET, names: cfg.names }); return J(c); };
  const n = (t) => (t.match(/sim-vn-who/g) || []).length; ck('④ 채운 뒤에는 이름표가 붙는다', n(draw(r.text)) === 3 && n(draw(BARE)) === 0, draw(r.text)?.slice(0, 300)); }

// ── ⑤ 설정
{ const v = validateSchema(S), b = clone(S); b.assets.fill = 'x'; ck('⑤ 본보기 봇 — 오류 0', !v.errors.length, J(v.errors)); ck('⑤ fill은 true/false', validateSchema(b).errors.some((e) => e.path === '$.assets.fill')); }

for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${String(x).slice(0, 500)}`);
const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
