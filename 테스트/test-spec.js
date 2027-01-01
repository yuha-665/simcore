const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.52.0 📐 신기능 규격 글 (core/spec.js) — AI에게 가르치는 예제가 정말 돌아가는가, 칸 목록이 표와 맞는가. 설계: docs/design-기초공사.md §5
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, Q = SC.require, S = Q('spec'), { FIELDS } = Q('fields'), E = Q('engine'), ED = Q('editor'), { validateSchema } = Q('validate'), { TEMPLATES } = Q('templates');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o)), isO = (x) => x && typeof x === 'object' && !Array.isArray(x);
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.stack.split('\n').slice(0, 3).join(' ')]; } R.push([!!r[0], n, r[1] ?? '']); };
const lay = (a, b) => { for (const [k, v] of Object.entries(b)) { if (Array.isArray(v) && Array.isArray(a[k])) a[k] = [...a[k], ...clone(v)]; else if (isO(v) && isO(a[k])) lay(a[k], v); else a[k] = clone(v); } return a; };
const ORDER = ['time', 'schedule', 'close', 'tablet', 'assets', 'vn', 'start', 'rooms', 'achievements', 'papers', 'bonds', 'gazette', 'arcade', 'calendar'];
const shop = ORDER.reduce((s, id) => lay(s, S.SPEC[id].example), clone(S.BASE));
const probs = (s) => { const v = validateSchema(clone(s)); return [...v.errors, ...v.warnings].map((e) => `${e.path} ${e.msg}`); };

ck('예제를 다 얹은 우유 가게 — 오류 0 · 경고 0', () => { const p = probs(shop); return [!p.length, p.slice(0, 5).join(' | ')]; });
ck('예제는 모두 시험에 든다 (새 예제를 더하고 잊지 않게)', () => { const all = Object.keys(S.SPEC).filter((k) => S.SPEC[k].example); return [J([...all].sort()) === J([...ORDER].sort()), J(all)]; });
ck('돌려 본다 — 시작 화면에서 고르고, 우유를 팔고, 하루를 닫으면 다음 날 아침 7시', () => {
  const st0 = E.initState(shop); st0.meta.setupDone = true;
  const inst = (st, id) => { const r = E.runInstant(shop, st, id); if (r.blocked) throw new Error(id + ' ' + r.blocked); return r.state; };
  let st = inst(st0, 'pick_easy'); const a = [st.vars.hard, st.vars.gold];
  st = inst(st, 'sell_milk'); const b = [st.vars.gold, st.vars.milk];
  st = E.toggleAction(shop, st, 'day_end').state; st = E.sendPhase(shop, st, { rng: () => 0.5 }).state; const lk = E.makeLookup(shop, st.vars), c = [lk('weekday'), lk('hour'), lk('minute'), st.vars.milk];
  st = E.outputPhase(shop, st, {}, {}, { rng: () => 0.5 }).state; const late = E.runInstant(shop, st, 'pick_normal');
  return [J([a, b, c]) === J([['쉬움', 500], [540, 0], ['목', 7, 0, 6]]) && st.vars.started === true && !!late.blocked, J([a, b, c, st.vars.started, late.blocked])];
});
ck('돌려 본다 — 시작 화면이 고른 것을 표시하고, 태블릿 홈과 앱이 그려진다', () => {
  const st = E.initState(shop); st.meta.setupDone = true; const h = Q('render').renderStatusHtml(shop, st, null, [], { start: true, opens: [] });
  const v = Q('party').partyView(shop, st, { actionStates: shop.actions.map((a) => ({ id: a.id, label: a.label })) }), T = Q('tablet'), home = T.renderTabletHtml(v, {}), led = T.renderTabletHtml(v, { tab: 'ledger' });
  return [/pick_normal[^>]*\bon\b/.test(h) && !/pick_easy[^>]*\bon\b/.test(h) && home.includes('장부') && home.includes('톡') && led.includes('우유 4병') && led.includes('낼 것 없음') && led.includes('현황판'), ''];
});
// REST에 적은 모양을 그대로 쓴 봇 — 2026-12-24 비교 시험에서 목록 효과를 글로 적어 두었다가 AI가 그대로 베껴 오류가 났다
const OLD = { simcore: '0.1', meta: { name: '옛 절' },
  vars: [{ id: 'hp', label: '체력', type: 'int', init: 20, min: 0, max: 20 }, { id: 'loop', label: '회차', type: 'int', init: 0, min: 0, max: 99 }, { id: 'bag', label: '가방', type: 'list', init: ['빵'] }, { id: 'crew', label: '일행', type: 'list', init: [] },
    { id: 'gold', label: '돈', type: 'int', init: 50, min: 0, max: 9999 }, { id: 'curse', label: '저주', type: 'bool', init: true }, { id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }],
  derived: [], time: { start: '2026-04-01 07:30' }, directives: [], updater: { allow: [{ id: 'skip_min', maxDelta: 600 }], guide: '흐른 분만 적는다', contextTurns: 2 },
  checks: [{ id: 'talk', label: '설득', roll: 'rand(1, 20)', mod: '2', vs: '12', grades: [{ when: 'total >= vs', label: '성공', effects: [{ set: 'gold', expr: 'gold + 5' }], inject: '말이 통했다' }, { label: '실패' }] },
    { id: 'dodge', label: '회피', roll: 'rand(1, 20)', vs: '10', grades: [{ when: 'total >= vs', label: '피함' }, { label: '맞음', effects: [{ set: 'hp', expr: 'hp - 3' }] }] },
    { id: 'hit', label: '공격', roll: 'rand(1, 20)', vs: '10', grades: [{ when: 'total >= vs', label: '명중', gain: 20 }, { label: '빗나감', gain: 0 }], fight: { gauge: '30 + loop * 5', reply: 'dodge', foe: '늑대', win: { effects: [{ set: 'gold', expr: 'gold + 10' }], inject: '늑대가 달아났다' }, lose: { when: 'hp <= 0', inject: '쓰러졌다' } } }],
  rules: { onTurn: [{ list: 'bag', expire: 'elapsed' }],
    randomEvents: { gauge: { perDay: 7, jitter: 0.5, cooldown: 3, omenAt: 80 }, streams: [{ id: 'people', label: '사람', perDay: 6, cooldown: 3, ff: false }], gap: 2, table: [{ id: 'tiff', stream: 'people', weight: 1, effects: [], notify: '{gold:이/가} 화제다.' }, { id: 'fair', when: 'gold > 0', weight: 1, cooldown: 10, effects: [{ set: 'gold', expr: 'gold + 5' }], notify: 'A fair opens.', omen: '길에 깃발이 걸린다' }] },
    events: [{ id: 'wolf', when: 'gold >= 60', once: true, notify: 'A wolf appears.', timeout: 3, strict: 'last', choices: [{ label: '말로 달랜다', when: 'gold > 0', effects: [], check: 'talk' }, { label: '물러난다', effects: [{ list: 'bag', add: ['겁먹은 기억'], remove: ['빵'] }], inject: '물러났다' }] },
      { id: 'dead', when: 'hp <= 0', effects: [{ set: 'loop', expr: 'loop + 1' }, { checkpoint: 'load' }], notify: 'You died.' }, { id: 'pick', when: 'count(crew) == 0', once: true, effects: [{ sample: 'folk', into: 'crew', n: 3 }] }] },
  liveChoices: { label: '선택', icon: '⚡', when: 'curse', chance: 0.1, count: [2, 3], timeout: 2, strict: 'last', shuffle: true, worst: 'bad', tags: [{ id: 'good', desc: '무난한 길', effects: [{ set: 'gold', expr: 'gold + 1' }], check: 'talk' }, { id: 'bad', desc: '나쁜 길', effects: [{ set: 'hp', expr: 'hp - 1' }], inject: '나쁜 길로 갔다' }], guide: '둘 다 그럴듯하게' },
  checkpoint: { keep: ['loop'], notify: '[{loop}회차] 다시 아침이다' }, pools: [{ id: 'folk', items: [{ name: '리아', weight: 2, group: 'a' }, { name: '도른', group: 'a' }, '세이', '한'], groups: { a: { affinity: 0.5, max: 1 } } }],
  suggest: { count: 3, guide: '하나는 뜻밖의 것' }, setup: { presets: [{ id: 'easy', label: '쉬움', set: { gold: 100 }, startAt: '2026-04-02 08:00' }], ai: { enabled: true, vars: ['gold'], instruction: 'Set the opening.' } },
  actions: [{ id: 'fight', label: '⚔️ 공격', mode: 'oneshot', check: 'hit', effects: [] }, { id: 'run', label: '🏃 도망', mode: 'oneshot', when: 'fight_on', fightEnd: true, effects: [] }, { id: 'save', label: '💾 저장', mode: 'oneshot', effects: [{ checkpoint: 'save' }] }],
  promptState: { template: '{date} · 체력 {hp} · 돈 {gold}', systemGuide: '한 장면만 쓴다' },
  statusUI: { mode: 'auto', layout: 'tabs', theme: 'card', groups: [{ label: '몸', visibility: 'show', tab: '나', showWhen: 'hp >= 0', items: [{ var: 'hp', label: '체력', bar: { max: 20 }, color: "hp < 5 ? '#c0392b' : '#2e8b57'", showWhen: 'hp >= 0' }] }, { label: '짐', visibility: 'collapsed', tab: '짐', items: [{ var: 'bag' }, { var: 'gold' }] }] } };
ck('그 밖의 절 — 규격서에 적은 모양 그대로 쓴 봇이 오류 0', () => { const v = validateSchema(clone(OLD)); return [!v.errors.length, J(v.errors.slice(0, 5)) + J(v.warnings.map((w) => w.msg.slice(0, 80)))]; });
ck('그 밖의 절 — 글에 나온 칸이 그 봇에 다 있다 (글을 고치고 시험을 잊지 않게)', () => {
  const text = S.REST.join('\n'), keys = new Set([...text.matchAll(/"([a-zA-Z]+)"\??\s*:/g)].map((m) => m[1])), have = J([OLD, { chancePerTurn: 0, price: 0, name: 0 }]), miss = [...keys].filter((k) => !have.includes(`"${k}":`));
  return [keys.size > 40 && !miss.length, `${keys.size} · ${miss.join(' ')}`];
});
ck('칸 목록 — 표의 칸이 빠짐없이 나간다(속 칸 · 편집기 이름 · 줄임꼴은 빼고)', () => {
  const p = ED.buildSchemaSpecPrompt ? ED.buildSchemaSpecPrompt('business', false) : Object.keys(S.SPEC).flatMap((id) => S.specLines(id)).join('\n'), miss = [];
  for (const [sec, F] of Object.entries(FIELDS)) { const line = p.split('\n').find((l) => l.includes(`- \`${sec}\` `)); if (!line) { miss.push(sec); continue; }
    for (const c of F.f) if (!c.inner && !c.edit && !c.short && !line.includes(`\`${c.k}\``)) miss.push(`${sec}.${c.k}`); }
  return [!miss.length, miss.join(' ')];
});
ck('규격 글에 이 봇(바이오로이드)의 이름이 새지 않는다', () => { const t = J([S.SPEC, S.REST, S.BASE]), hit = ['바이오로이드', '아즈키', '카나타', '밀브룩', 'azki', 'today_a '].filter((w) => t.includes(w)); return [!hit.length, hit.join(' ')]; });
ck('탭 요청서 — 태블릿 · 하루 닫기 · 주간 일정 · 톡방 규격이 그 탭에 실린다', () => {
  const B = ED.buildTabExportPrompt, s = clone(shop), has = (tab, ...w) => { const p = B(s, tab, { want: 'x' }); return w.every((x) => p.includes(x)); };
  const g = [has('party', '## 태블릿', '`party.todo`', '`day_end` 🌙 하루 마감 (하루 닫기)'), has('actions', '## 바로 처리와 하루 닫기'), has('calendar', '## 주간 일정과 빨리 가기', '하루 닫기 액션: `day_end`'), has('msgr', '`messenger.notice`'), has('vn', '## VN 무대', '`ann_face`'), has('stream', '`stream.give`'), has('start', 'sim-hitact-', '`pick_easy`', '2장 있음')];
  return [g.every(Boolean), J(g)];
});
ck('VN 창구 — 카드에 있는 배경 · 소리 이름만 추려 보낸다', () => { const p = ED.buildTabExportPrompt(shop, 'vn', { assetNames: ['bg.shop.day', 'se_pop', 'bgm_day', 'ann.smile', 'icon'] }), l = p.split('\n').find((x) => x.includes('배경 · 소리 이름')); return [l.includes('bg.shop.day · se_pop · bgm_day') && !l.includes('ann.smile'), l]; });
ck('시작 화면 가져오기 — 상태창의 다른 칸은 그대로, 글이 아니면 거절', () => {
  const s = clone(shop); s.statusUI.theme = 'clean'; const r = ED.pickTabFragment('start', { startTemplate: '<b>새 화면</b>', startText: '가자', groups: [] }, s);
  const wrap = ED.pickTabFragment('start', { statusUI: { startTemplate: '<b>둘</b>' } }, s); let no = ''; try { ED.pickTabFragment('start', { startTemplate: ['x'] }, s); } catch (e) { no = e.message; }
  return [r.statusUI.startTemplate === '<b>새 화면</b>' && r.statusUI.startText === '가자' && r.statusUI.theme === 'clean' && J(r.statusUI.groups) === J(s.statusUI.groups) && wrap.statusUI.startText === '가게 문을 연다.' && no.includes('글이 없습니다'), J([r, no]).slice(0, 200)];
});
ck('AI가 방 · 장소 · 배정을 빠뜨리면 넣기 전에 알린다', () => {
  const lost = (tab, frag) => ED.planTabImport(shop, tab, ED.pickTabFragment(tab, frag, shop)).lost, m = clone(shop.messenger), v = clone(shop.vn), c = clone(shop.schedule); m.rooms.pop(); delete v.bg.places.목장; c.crew = []; delete c.fastForward;
  const g = [lost('msgr', { messenger: m }), lost('vn', { vn: v }), lost('calendar', { schedule: c }), lost('party', { party: { ...shop.party, home: undefined } })];
  return [J(g) === J([['방 news'], ['장소 목장'], ['배정 ann', '빨리 가기'], ['태블릿 홈']]), J(g)];
});
let bad = 0;
for (const [ok, n, d] of R) { if (!ok) { bad++; console.log('  ✗ ' + n + '\n      ' + d); } else console.log('  ✓ ' + n); }
console.log(`[test-spec] ${R.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
