const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.31.0 📟 태블릿 화면 — party.nav: 'apps' · actions[].instant · tabs[].choices · vn.css · vn.names
// 계획: docs/plans/2026-12-22-태블릿-화면.md
// 앞은 코어 단언, 뒤는 어댑터의 진짜 조각(태블릿 · 📅 본문 · 고르기 · 올리기 · 단추)을 진짜 크롬에서 눌러 본다. 플레이라이트가 없으면 뒤는 건너뛴다.
// 그림으로 보려면: node 테스트/test-tablet.js <폴더>
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const CORE = src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {'));
(0, eval)(CORE + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), party = SC.require('party'), tablet = SC.require('tablet'), vn = SC.require('vn');
const { validateSchema } = SC.require('validate'), { SimSession } = SC.require('session');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o));
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.message]; } R.push([!!r[0], n, r[1] ?? '']); };

const int = (id, init, max = 999, x = {}) => ({ id, label: id, type: 'int', init, min: 0, max, ...x });
const BOT = {
  simcore: '0.1', meta: { name: 'tablet-test' },
  vars: [int('gold', 100, 9999, { format: '{v}cr' }), int('milk', 5), int('lv', 0, 3), int('due', 1, 1), { id: 'note', label: 'note', type: 'text', init: '<img src=x onerror=1>' },
    { id: 'm1', label: 'm1', type: 'enum', enum: ['비움', '스튜', '정식'], init: '비움' }, { id: 'm2', label: 'm2', type: 'enum', enum: ['비움', '스튜', '정식'], init: '스튜' }],
  actions: [
    { id: 'sell', label: '🥛 출하', mode: 'oneshot', instant: true, when: 'milk > 0', inject: '우유를 다 팔았다.', effects: [{ set: 'gold', expr: 'gold + milk * 10' }, { set: 'milk', expr: '0' }] },
    { id: 'pay', label: '💰 이자', mode: 'oneshot', instant: true, when: 'due == 1 and gold >= 120', inject: '이자를 냈다.', effects: [{ set: 'gold', expr: 'gold - 120' }, { set: 'due', expr: '0' }] },
    { id: 'sleep', label: '🌙 잔다', mode: 'oneshot', effects: [{ set: 'milk', expr: 'milk + 5' }] },
  ],
  party: {
    label: '태블릿', icon: '📟', empty: '비움', unique: false, points: 'gold', nav: 'apps',
    home: { bar: ['우유 {milk}', '{note}'], right: '{gold}cr', todo: [{ when: 'due == 1', text: '이자 내기', tab: 'shop', tone: 'bad' }, { when: 'milk > 90', text: '안 보임', tab: 'shop' }] },
    tabs: [
      { id: 'cook', label: '식단', icon: '🍳', sub: '우유 {milk}', badge: 'due', view: 'board',
        slots: [{ var: 'm1', label: '월', say: '{m1}!', bad: 'm1 == "스튜"' }, { var: 'm2', label: '화' }], choices: { 정식: { note: '맛있다', when: 'lv >= 2', lock: '부엌 Lv2부터' }, 스튜: { note: '그냥' } } },
      { id: 'shop', label: '장터', icon: '🚚', actions: ['sell', 'pay', 'sleep'], actionInfo: { sell: { title: '우유 {milk}병', note: '{milk * 10}cr', button: '팔기', showWhen: 'milk > 0' } } },
      { id: 'works', label: '시설', icon: '🔧', items: [{ var: 'lv', label: '부엌', icon: '🍳', cost: '50 + lv * 50', note: '새 요리' }] },
      { id: 'info', label: '장부', template: '<div>메모 {note}</div>' },
    ],
  },
  promptState: { template: '우유 {milk} · 골드 {gold}' }, updater: { allow: [] },
};
const fresh = (s = BOT, v = {}) => { const st = engine.initState(s); st.meta.setupDone = true; Object.assign(st.vars, v); return st; };
const view = (s, st) => party.partyView(s, st, { actionStates: s.actions.map((a) => { const r = engine.actionAvailability(s, st, a); return { id: a.id, label: a.label, armed: !!st.meta.armed[a.id], disabled: !r.ok, reason: r.reason || '' }; }) });
const html = (st, ui = {}, s = BOT) => tablet.renderTabletHtml(view(s, st), { tpl: (t) => SC.require('render').renderPanelTemplate(s, st, t.template), ...ui });
const errs = (mut) => { const s = clone(BOT); mut(s); const v = validateSchema(s); return v.errors.map((e) => e.path + ' ' + e.msg).join(' | '); };

ck('검증 — 오류 0 · 경고 0', () => { const v = validateSchema(BOT); return [!v.errors.length && !v.warnings.length, J([v.errors, v.warnings])]; });
// v1.40.0 — tabs[].top · slots[].showWhen · slots[].keep · items[].group
const V140 = (mut = () => {}) => { const s = clone(BOT); s.vars.push(int('lv2', 0, 3)); s.party.tabs[0].top = true; s.party.tabs[0].template = '<p>판 {milk}</p>'; s.party.tabs[0].slots[1].showWhen = 'milk > 3';
  s.party.tabs[2].items = [{ ...s.party.tabs[2].items[0], group: '생활' }, { var: 'lv2', label: '욕실', cost: '10', group: '생활' }, { ...s.party.tabs[2].items[0], var: 'due', label: '창고', group: '일터' }]; mut(s); return s; };
ck('v1.40 — 판을 위로(top) · 칸 숨기기(showWhen) · 안 적으면 예전 그대로', () => {
  const s = V140(), a = html(fresh(s), { tab: 'cook' }, s), b = html(fresh(s, { milk: 1 }), { tab: 'cook' }, s), old = V140((x) => { delete x.party.tabs[0].top; }), c = html(fresh(old), { tab: 'cook' }, old);
  const g = [!validateSchema(s).errors.length, a.indexOf('판 5') < a.indexOf('sct-board'), c.indexOf('판 5') > c.indexOf('sct-board'), a.includes('data-sct-slot="m2"'), !b.includes('data-sct-slot="m2"') && b.includes('data-sct-slot="m1"')];
  return [g.every(Boolean), J([g, validateSchema(s).errors])];
});
ck('v1.40 — 숨긴 칸이 전부면 후보 자리도 안 나온다', () => {
  const s = V140((x) => { x.party.tabs[0].slots.forEach((k) => { k.showWhen = 'milk > 3'; }); }), h = html(fresh(s, { milk: 0 }), { tab: 'cook' }, s);
  return [!h.includes('sct-board"') && !h.includes('sct-pickhd'), ''];
});
ck('v1.40 — 비우기 없는 칸(keep): 단추가 없고, 후보에 빈값이 없어도 검증을 지난다', () => {
  const mk = (keep) => V140((x) => { x.vars.find((v) => v.id === 'm2').enum = ['스튜', '정식']; if (keep) x.party.tabs[0].slots[1].keep = true; });
  const a = mk(true), b = mk(false), h = (slot) => html(fresh(a), { tab: 'cook', slot }, a), no = (x) => !x.includes('비우기');
  const chips = V140((x) => { delete x.party.tabs[0].view; x.party.tabs[0].slots = [{ var: 'm2', keep: true }]; });
  const g = [!validateSchema(a).errors.length, validateSchema(b).errors.length > 0, no(h('m2')), html(fresh(a, { m1: '스튜' }), { tab: 'cook', slot: 'm1' }, a).includes('비우기'), !html(fresh(chips), { tab: 'cook' }, chips).includes('>비움</button>')];
  return [g.every(Boolean), J(g)];
});
ck('v1.40 — 업그레이드 묶음 제목은 바뀔 때만 한 번 · 안 적으면 없다', () => {
  const s = V140(), h = html(fresh(s), { tab: 'works' }, s), n = (w) => h.split(`>${w}</h3>`).length - 1;
  return [n('생활') === 1 && n('일터') === 1 && h.indexOf('욕실') < h.indexOf('>일터</h3>') && h.indexOf('창고') > h.indexOf('>일터</h3>') && !html(fresh(), { tab: 'works' }).includes('sct-group'), J([n('생활'), n('일터')])];
});
ck('v1.40 — 검증이 틀린 값을 잡는다', () => {
  const e = (mut) => validateSchema(V140(mut)).errors.map((x) => x.path).join();
  const g = [e((s) => { s.party.tabs[0].top = 1; }), e((s) => { s.party.tabs[0].slots[1].showWhen = 'nope > 1'; }), e((s) => { s.party.tabs[0].slots[1].keep = 'y'; }), e((s) => { s.party.tabs[2].items[0].group = 3; })];
  return [g[0].includes('.top') && g[1].includes('.showWhen') && g[2].includes('.keep') && g[3].includes('.group'), J(g)];
});
// v1.47.0 — items[].button · items[].tally · choices[].group · tabs[].actFirst
const V147 = (mut = () => {}) => { const s = V140(); s.vars.push(int('way', 0, 9), int('spent', 0, 9999)); s.party.tabs[2].items = [{ var: 'way', label: '푸딩', cost: 1, button: '사기', tally: 'spent', group: '간식' }, { var: 'lv2', label: '욕실', cost: '1' }]; mut(s); return s; };
ck('v1.47 — 사는 물건: 단추 글이 바뀌고 단계 표시가 빠진다 · 옆의 시설은 그대로', () => {
  const s = V147(), pt = s.party.tabs[2].points ?? s.party.points, h = html(fresh(s, { [pt]: 50 }), { tab: 'works' }, s), card = (w) => h.slice(h.indexOf(w)).split('</div>')[0], full = html(fresh(s, { [pt]: 50, way: 9 }), { tab: 'works' }, s);
  const g = [!validateSchema(s).errors.length, card('푸딩').includes('사기') && !/pips|dots|Lv /.test(card('푸딩')), card('욕실').includes('올리기') && /pips|dots|Lv /.test(card('욕실')), full.includes('더 담을 수 없어요')];
  return [g.every(Boolean), J([g, validateSchema(s).errors])];
});
ck('v1.47 — 산 값이 모으는 변수에 더해진다 · 안 적은 항목은 안 건드린다', () => {
  const s = V147(), pt = s.party.tabs[2].points ?? s.party.points, P = SC.require('party'), a = P.applyUpgrade(s, fresh(s, { [pt]: 50, spent: 4 }), 'way'), b = P.applyUpgrade(s, fresh(s, { [pt]: 50 }), 'lv2');
  return [a.ok && a.bought && a.changes.way === 1 && a.changes[pt] === 49 && a.changes.spent === 5 && b.ok && !b.bought && !('spent' in b.changes), J([a, b])];
});
ck('v1.47 — 후보 묶음 제목은 바뀔 때만 한 번 · 단추 줄을 항목 위로', () => {
  const s = V147((x) => { x.party.tabs[0].choices = { 스튜: { note: '가', group: '한 가지' }, 정식: { note: '나', group: '두 가지' } }; }), h = html(fresh(s), { tab: 'cook', slot: 'm1' }, s), n = (w) => h.split(`>${w}</h3>`).length - 1;
  const row = (on) => { const q = V147((x) => { const t = x.party.tabs[1]; t.items = [{ var: 'way', label: '푸딩', cost: 1, button: '사기' }]; x.party.tabs[2].items = x.party.tabs[2].items.slice(1); if (on) t.actFirst = true; }), z = html(fresh(q), { tab: q.party.tabs[1].id }, q); return z.indexOf('data-sct-act') < z.indexOf('data-sct-buy'); };
  return [n('한 가지') === 1 && n('두 가지') === 1 && h.indexOf('한 가지') < h.indexOf('두 가지') && !html(fresh(), { tab: 'cook', slot: 'm1' }).includes('sct-group') && row(true) && !row(false), J([n('한 가지'), n('두 가지'), row(true), row(false)])];
});
ck('v1.47 — 즉시 처리의 글: 자리표시자는 처리한 뒤의 값 · 없으면 그대로', () => {
  const s = V147((x) => { const a = x.actions.find((k) => k.instant); a.inject = '남은 것 {milk}'; }), id = s.actions.find((k) => k.instant).id, r = engine.runInstant(s, fresh(s), id), line = r.state.meta.pendingNotifies.join('|');
  return [r.done && line.includes(`남은 것 ${r.state.vars.milk}`) && !line.includes('{'), line];
});
ck('v1.47 — 검증이 틀린 값을 잡는다', () => {
  const e = (mut) => validateSchema(V147(mut)).errors.map((x) => x.path).join();
  const g = [e((s) => { s.party.tabs[2].items[0].button = 3; }).includes('.button'), e((s) => { s.party.tabs[2].items[0].tally = 'nope'; }).includes('.tally'), e((s) => { s.party.tabs[2].items[0].tally = 'way'; }).includes('.tally'), e((s) => { s.party.tabs[0].actFirst = 1; }).includes('.actFirst'), e((s) => { s.party.tabs[0].choices.정식.group = 1; }).includes('.group')];
  return [g.every(Boolean), J(g)];
});
// v1.48.0 — tabs[].under · tabs[].page
const V148 = (mut = () => {}) => { const s = clone(BOT); Object.assign(s.party.tabs[1], { page: '팔기', badge: 'due' }); Object.assign(s.party.tabs[3], { under: 'shop', page: '정산', badge: '2' }); mut(s); return s; };
ck('v1.48 — 앱 안의 탭: 홈에는 없고 큰 앱을 열면 줄로 보인다 · 숫자는 큰 앱에 더해진다', () => {
  const s = V148(), h = html(fresh(s), {}, s), a = html(fresh(s), { tab: 'shop' }, s), b = html(fresh(s), { tab: 'info' }, s), on = (x, id) => new RegExp('class="sct-chip sct-on" data-sct-go="' + id + '"').test(x);
  const g = [!validateSchema(s).errors.length && !validateSchema(s).warnings.length, !h.includes('data-sct-go="info"') && /data-sct-go="shop"[^]*?<u>3<\/u>/.test(h), on(a, 'shop') && !on(a, 'info') && a.includes('팔기') && a.includes('정산') && !a.includes('메모'),
    on(b, 'info') && !on(b, 'shop') && b.includes('<h2>장터</h2>') && b.includes('메모') && b.includes('data-sct-view="info"') && !b.includes('data-sct-act='), !html(fresh(s), { tab: 'cook' }, s).includes('sct-pages') && !html(fresh(), { tab: 'shop' }).includes('sct-pages')];
  return [g.every(Boolean), J([g, validateSchema(s)])];
});
ck('v1.48 — 큰 앱이 숨으면 안의 탭도 숨는다 · 탭이 숨으면 줄도 없다 · 할 일에서 바로 열린다', () => {
  const s = V148((x) => { x.party.tabs[1].when = 'milk > 3'; x.party.home.todo[0].tab = 'info'; }), off = html(fresh(s, { milk: 0 }), { tab: 'info' }, s), q = V148((x) => { x.party.tabs[3].when = 'milk > 3'; });
  return [off.includes('sct-home') && !off.includes('data-sct-go="info"') && html(fresh(s), {}, s).includes('data-sct-go="info"') && !html(fresh(q, { milk: 0 }), { tab: 'shop' }, q).includes('sct-pages'), off.slice(0, 400)];
});
ck('v1.48 — 검증: 없는 앱 · 자기 자신 · 탭 속의 탭 · 글이 아닌 이름 · 태블릿이 아닌 봇', () => {
  const v = (mut) => validateSchema(V148(mut)), e = (mut) => v(mut).errors.map((x) => x.path).join();
  const g = [e((s) => { s.party.tabs[3].under = 'nope'; }).includes('tabs[3].under'), e((s) => { s.party.tabs[3].under = 'info'; }).includes('tabs[3].under'), e((s) => { s.party.tabs[2].under = 'info'; }).includes('tabs[2].under'), e((s) => { s.party.tabs[3].page = 3; }).includes('tabs[3].page'),
    v((s) => { s.party.nav = 'tabs'; delete s.party.home; }).warnings.some((x) => x.path.includes('tabs[3].under'))];
  return [g.every(Boolean), J(g)];
});
ck('검증 — 즉시 처리와 같이 못 쓰는 것 · 없는 탭 · 모르는 변수를 잡는다', () => {
  const g = [errs((s) => { s.actions[0].dayClose = true; }), errs((s) => { s.actions[0].effects[0].expr = 'rand(1, 6)'; }), errs((s) => { s.actions[0].effects.push({ checkpoint: 'save' }); }), errs((s) => { s.party.home.todo[0].tab = 'nope'; }),
    errs((s) => { s.party.tabs[0].sub = '{nope}'; }), errs((s) => { s.party.tabs[0].choices.정식.when = 'nope > 1'; }), errs((s) => { s.party.tabs[1].actionInfo.zzz = {}; }), errs((s) => { s.party.tabs[0].panel = 'schedule'; }), errs((s) => { s.party.nav = 'phone'; })];
  const want = ['dayClose', 'rand', '효과', 'todo[0].tab', 'nope', 'choices', 'actionInfo.zzz', 'panel', 'party.nav'];
  return [want.every((w, i) => g[i].includes(w)), J(g.map((x, i) => (x.includes(want[i]) ? 'ok' : x)))];
});
ck('즉시 처리 — 값이 바로 바뀌고, 조건이 안 되면 아무것도 안 바뀐다 · 원본 상태는 그대로', () => {
  const s = fresh(), a = engine.runInstant(BOT, s, 'sell'), b = engine.runInstant(BOT, fresh(), 'pay'), c = engine.runInstant(BOT, a.state, 'pay'), d = engine.runInstant(BOT, fresh(), 'sleep');
  return [a.done && a.state.vars.gold === 150 && s.vars.gold === 100 && !b.done && !!b.blocked && c.state.vars.gold === 30 && !d.done, J([a.state.vars.gold, b.blocked, c.state.vars.gold, d.blocked])];
});
ck('한 일은 다음 전송에 한 줄 · 한 번만 · 이벤트 규칙은 안 붙는다', () => {
  let s = engine.runInstant(BOT, engine.runInstant(BOT, fresh(), 'sell').state, 'pay').state;
  s = clone(s);   // 저장했다 읽어도 남는다
  const a = engine.sendPhase(BOT, s, {}), b = engine.sendPhase(BOT, a.state, {}), p = String(a.promptBlock), l = p.split('\n').filter((x) => x.includes('[한 일]'));
  return [l.length === 1 && l[0].endsWith('우유를 다 팔았다. / 이자를 냈다.') && !p.includes('[이벤트]') && !p.includes('※') && !String(b.promptBlock).includes('[한 일]'), l.join('|')];
});
ck('상태창 단추 줄 (v1.54.0) — 켜면 태블릿에 자리가 있는 단추는 걸어 두는 것도 빠진다', () => {
  const { renderStatusHtml } = SC.require('render'), s = V147((x) => { x.actions.push({ id: 'walk', label: '🌲 숲길로', mode: 'oneshot', effects: [] }, { id: 'free', label: '🎈 놀기', mode: 'oneshot', effects: [] }); const t = x.party.tabs.find((k) => k.actions?.length); t.actions.push('walk'); });
  const acts = s.actions.map((a) => ({ id: a.id, label: a.label, armed: false, disabled: false })), row = (x) => [...renderStatusHtml(x, fresh(x), null, acts, { uid: '1' }).matchAll(/sim-hitact-(\w+)/g)].map((m) => m[1]);
  const on = JSON.parse(JSON.stringify(s)); on.statusUI = { ...(on.statusUI || {}), hidePanelActions: true }; const bad = JSON.parse(JSON.stringify(on)); bad.statusUI.hidePanelActions = 'x';
  const armed = [...renderStatusHtml(on, fresh(on), null, acts.map((x) => ({ ...x, armed: x.id === 'walk' })), { uid: '1' }).matchAll(/sim-hitact-(\w+)/g)].map((m) => m[1]);
  const a = row(s), b = row(on); return [armed.includes('walk') && a.includes('walk') && a.includes('free') && !b.includes('walk') && b.includes('free') && !validateSchema(on).errors.length && validateSchema(bad).errors.some((e) => e.path === '$.statusUI.hidePanelActions'), JSON.stringify([a, b, armed, validateSchema(on).errors])];
});
ck('세션의 단추 길 — 즉시 액션은 걸리지 않고, 다른 액션은 예전처럼 걸린다', () => {
  const s = new SimSession(BOT, {}, { chatId: 'x' }); s.current = fresh();
  const a = s.toggle('sell'), b = s.toggle('sleep');
  return [a.done && !a.armed && s.current.vars.gold === 150 && b.armed && !s.current.meta.armed.sell && s.current.meta.armed.sleep, J([a.done, b.armed])];
});
ck('잠긴 후보 — 화면에서도, 값을 넣는 함수에서도 안 들어간다. 조건이 되면 열린다', () => {
  const s = fresh(), no = party.applyPartyPick(BOT, s, 'm1', '정식'), yes = party.applyPartyPick(BOT, fresh(BOT, { lv: 2 }), 'm1', '정식'), h = html(s, { tab: 'cook', slot: 'm1' });
  return [!no.ok && no.reason.includes('부엌 Lv2부터') && yes.ok && /data-sct-pick="m1\|정식" disabled/.test(h) && h.includes('🔒 정식'), no.reason];
});
ck('같은 값을 여러 칸에 (unique: false)', () => { const r = party.applyPartyPick(BOT, fresh(), 'm1', '스튜'); return [r.ok && J(r.changes) === '{"m1":"스튜"}', J(r)]; });
ck('홈 — 할 일은 조건이 참인 것만, 앱마다 아이콘 · 밑글 · 숫자', () => {
  const h = html(fresh()), done = html(fresh(BOT, { due: 0 }));
  return [h.includes('이자 내기') && !h.includes('안 보임') && (h.match(/class="sct-app"/g) || []).length === 4 && h.includes('<u>1</u>') && h.includes('우유 5') && done.includes('급한 일은 다 했어요') && !done.includes('<u>'), ''];
});
ck('앱 — 조건이 거짓인 단추 줄은 숨고, 못 하는 것은 까닭과 함께 잠긴다', () => {
  const a = html(fresh(), { tab: 'shop' }), b = html(fresh(BOT, { milk: 0 }), { tab: 'shop' });
  return [a.includes('우유 5병') && a.includes('50cr') && a.includes('팔기') && !b.includes('data-sct-act="sell"') && /data-sct-act="pay" disabled/.test(a), ''];
});
ck('값이 HTML로 새지 않는다', () => { const all = [null, 'cook', 'shop', 'works', 'info'].map((tab) => html(fresh(), { tab, slot: 'm1', notice: '<b>x</b>' })).join(''); return [!/<img|<b>x/.test(all) && all.includes('&#60;img'), '']; });
ck('안 적은 봇 — 뷰와 VN 설정에 새 칸이 안 생긴다', () => {
  const s = clone(BOT); delete s.party.home; s.party.nav = 'tabs'; s.party.tabs = [{ id: 'a', label: '가', slots: [{ var: 'm1', label: '월' }], actions: ['sleep'] }];
  const v = view(s, fresh(s)), c = vn.vnConfig({ vn: { on: true } });
  return [!('home' in v) && J(Object.keys(v.tabs[0])) === J(['id', 'label', 'note', 'roster', 'points', 'slots', 'actions', 'items', 'template', 'fab']) && J(Object.keys(v.tabs[0].slots[0].candidates[0])) === J(['name', 'usedBy', 'locked', 'portrait']) && !('css' in c) && !('names' in c), J(Object.keys(v.tabs[0]))];
});
{
  const PACK = { id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['azki', 'kana'] }, { id: 'emo', values: ['smile'] }] };
  const make = (cfg, body) => vn.renderVnMessage(body, { cfg: vn.vnConfig({ vn: { on: true, ...cfg } }), packs: [PACK], n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '', moveAnchor: null, prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: false, fs: null }).html;
  const BODY = '<img="azki.smile">\n"안녕하세요."\n\n<img="azki.smile">\n아즈키가 문을 열었다.\n\n<img="kana.smile">\n"왔어요?"';
  ck('VN 단추 칸 액션 — 설정에 실리고, 없는 액션은 검증이 잡는다 · 어댑터가 상태창 단추와 같은 길로 건다', () => {
    const e = errs((s) => { s.vn = { on: true, actions: ['sleep', 'nope'] }; });
    return [J(vn.vnConfig({ vn: { on: true, actions: ['sleep'] } }).actions) === '["sleep"]' && e.includes("'nope'") && !e.includes("'sleep'") && /sp\?\.kind === 'action'\) await onActionButton\(sp\.tab\)/.test(src), e];
  });
  ck('VN 이름표 — 그림 뒤가 대사일 때만, 이름을 적은 사람만', () => { const h = make({ names: { azki: '아즈키<' } }, BODY); return [(h.match(/<div class="sim-vn-who">/g) || []).length === 1 && h.includes('아즈키&lt;'), (h.match(/<div class="sim-vn-who">[^<]*/g) || []).join()]; });
  ck('VN 꾸미기 — .sim-vn-frame 안으로 갇히고 한 줄이다 · 안 적으면 없다', () => {
    const h = make({ css: '.sim-vn-box{\n color:red;\n}\nbody .x{color:blue}</style><b>' }, BODY), css = h.slice(h.lastIndexOf('<style>') + 7, h.lastIndexOf('</style>'));
    return [css.includes('.sim-vn-frame .sim-vn-box{color:red;}') && css.includes('.sim-vn-frame body .x{') && !css.includes('\n') && !make({}, BODY).includes('color:red') && !make({}, BODY).includes('class="sim-vn-who"'), css.slice(-120)];
  });
}

// ── 전광판 태블릿 (v1.36.0) ──
{
  const T = tablet, v = { label: 'P', empty: '비움', home: { bar: ['x'], right: '5cr', todoLabel: '할 일', todoDone: '끝', todo: [] }, tabs: [{ id: 'a', name: '창고', icon: '📦', view: 'board',
    slots: [{ var: 'm', label: '월', value: '콩', candidates: [{ name: '콩' }, { name: '팥', locked: true }] }, { var: 'n', label: '화', isEmpty: true, candidates: [] }],
    items: [{ var: 'u', label: '부엌', icon: '🍳', level: 1, max: 3, cost: 5, canBuy: true }], actions: [{ id: 'go', label: '출하' }] }] };
  const on = T.renderTabletHtml({ ...v, led: true }, { tab: 'a', slot: 'm' }), off = T.renderTabletHtml(v, { tab: 'a', slot: 'm' }), home = T.renderTabletHtml({ ...v, led: true }, {});
  ck('전광판 — 칸 · 후보 · 시설 · 액션의 이름이 도트로', () => [['<span class="sct-led sct-led-s sct-led-w">콩</span>', '<b class="sct-led sct-led-s sct-led-w">콩</b>', '<h4 class="sct-led sct-led-s">🍳 부엌</h4>', '<h4 class="sct-led sct-led-s">출하</h4>', '<div class="sct sct-lit"'].every((x) => on.includes(x)), on]);
  ck('전광판 — 빈 칸 · 잠긴 후보는 보통 글자, 단계는 램프 점', () => [on.includes('<span>비움</span>') && on.includes('<b>🔒 팥</b>') && on.includes('<i class="sct-lamp"></i><i></i><i></i>') && !on.includes('■'), on]);
  ck('전광판 — 홈의 할 일 제목과 아이콘', () => [home.includes('<h3 class="sct-led sct-led-s">할 일</h3>') && home.includes('<i class="sct-led sct-led-l">📦</i>'), home]);
  ck('전광판을 안 켠 봇은 지금까지의 모양 그대로', () => [!/sct-led|sct-lit|sct-dots/.test(off) && off.includes('<h4>🍳 부엌</h4><span class="sct-pips" title="1단계">■□□</span>') && off.includes('<b>콩</b>'), off]);
  ck('상태 글 나누기 — 숫자로 끝나는 조각만 이름과 숫자로', () => [J(T.statBits('컨디션 60 · 불량 0% · 하루 값 −4 · 감기')) === J([{ name: '컨디션', value: '60' }, { name: '불량', value: '0%' }, { name: '하루 값', value: '−4' }, { name: '감기', value: null }]) && J(T.statBits('')) === '[]', J(T.statBits('컨디션 60 · 불량 0% · 하루 값 −4 · 감기'))]);
}

// ── 진짜 크롬 — 어댑터 조각 그대로 ──
function findPlaywright() {
  for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } }
  return null;
}
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
  }
  return null;
}
/** 어댑터에서 함수 하나를 통째로 — 머리부터 같은 들여쓰기의 닫는 괄호까지 */
const ADAPTER = src.slice(src.indexOf('(async () => {'));
const fnOf = (head) => { const i = ADAPTER.indexOf('\n  ' + head); if (i < 0) throw new Error('어댑터에 없음: ' + head); return ADAPTER.slice(i, ADAPTER.indexOf('\n  }\n', i) + 5); };

async function browserPart(out) {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const bio = JSON.parse(fs.readFileSync(__P('../바이오로이드/바이오로이드-스키마.json'), 'utf8'));
  const code = `${CORE};
    const R = SimCore.require, engine = R('engine'), partyMod = R('party'), tabletMod = R('tablet'), ledMod = R('led'), vnMod = R('vn'), talkMod = R('msgrapp'), castView = R('streamview'), streamMod = R('stream'), msgrMod = R('messenger'), scheduleMod = R('schedule'), timeMod = R('time'), mapMod = R('map'), { renderPanelTemplate, scopeCss } = R('render'), { SimSession } = R('session');
    const gazBody = () => {}, arcBody = () => {}, arcStop = () => {}, arcUi = { s: null }; const letterMod = R('letters'), gazMod = R('gazette'), gazView = R('gazetteview'), arcMod = R('arcade'), arcView = R('arcadeview'),  paperMod = R('papers'), bondMod = R('bond'), bondView = R('bondview'), bondBody = () => {}, paperView = R('paperview'), achMod = R('achieve'), achView = R('achview'), achEarn = () => null, achToast = () => {}, achKeep = async () => {}, achBody = () => {}, calView = R('calview'), calBody = () => null, achNext = () => {}; let achQueue = [], achRun = null, achUi = {};   // 업적은 test-achieve-ui.js가 본다
    let schema, session, msgrView = { roomId: null, drafts: {} }, msgrBusy = false, msgrBusyRoom = null, gameBuilt = false, gameKind = 'party', gameVisible = true, gameNotice = null, gameOpenSlot = null, gameOpenTab = null, scheduleView = { confirm: false }, turnBusy = false, panelBuilt = false, shopView = null, mapUi = { cat: null, sel: null, sheet: null }, mapBgShown = { sheet: null, url: null, ask: null }, currentChaId = 'c', portraitCache = new Map(), closed = 0, saved = 0;
    const boardSaveNow = async () => { saved++; }, talkSend = async () => {}, callMsgrAux = async () => {}, castSend = async () => {}, castMore = async () => {}, castUi = { body: '', name: null, amount: 0, note: null }, castBusy = false;   // 보내기 · 답장은 test-talk-ui.js가 본다
    const vnAssetIndex = async () => ({ set: new Set(['bg.lake.day.clear', 'bg.quarters.day.clear']), picks: new Map() });
    const aimView = async () => {}, inView = () => !!session, sameChat = (a, b) => a === b;   // 보이는 채팅으로 맞추기 (v1.59.0)
    const TURN_BUSY_MSG = '바쁨', humanCond = (x) => x, escapeText = (x) => String(x).replace(/</g, '&lt;');
    const closeGamePanel = () => { closed++; }, persistCurrent = async () => { saved++; }, syncControls = async () => { renderGamePanel(); }, syncUtilButtons = async () => {}, refreshStatusDom = async () => true, renderPanel = () => {}, updateControlStrip = async () => {};
    const commitPanelChanges = async (c) => { Object.assign(session.current.vars, c); saved++; renderGamePanel(); };
    const renderGamePanel = () => renderPartyPanel(document.getElementById('sc-game'));
    ${['function safeAvailability(', 'function currentActionStates()', 'function buildGameSkeleton()', 'function applyGameCss()', 'function scheduleWeekdays()', 'function scheduleBody(', 'function crewWeek(', 'async function onCrewPick(', 'async function onFastForwardClick(', 'function mapViewNow(', 'function mapBody(', 'function talkBody(', 'function castBody(', 'function renderTablet(', 'function renderPartyPanel(', 'async function onPartyPick(', 'async function onUpgradeClick(', 'async function onActionButton('].map((h) => (h.includes('scheduleWeekdays') ? ADAPTER.match(/\n  function scheduleWeekdays\(\)[^\n]*/)[0] : fnOf(h))).join('\n')}
    window.start = (s, vars, steps) => { schema = s; session = new SimSession(s, {}, { chatId: 'x' }); session.current = engine.initState(s); session.current.meta.setupDone = true; let t = session.current;
      for (let i = 0; i < steps; i++) { t = engine.sendPhase(s, engine.toggleAction(s, t, 'sleep').state, { rng: () => 0.5 }).state; t = engine.outputPhase(s, t, {}, {}, { rng: () => 0.5 }).state; }
      Object.assign(t.vars, vars); session.current = t; gameOpenTab = null; gameOpenSlot = null; gameNotice = null; buildGameSkeleton(); applyGameCss(); document.getElementById('sc-game').style.display = 'flex'; renderGamePanel(); };
    window.peek = () => ({ vars: session.current.vars, tab: gameOpenTab, notice: gameNotice, closed, saved });`;
  const rich = { free_weeks: 0, credits: 1284, milk: 56, milk_val: 450, honey: 24, honey_val: 380, feed: 1, water: 40, water_val: 120, fuel: 6, fuel_val: 30, owed: 161, bean: 9, beet: 4, veg: 2, meat: 3, upg_kitchen: 1, upg_ranch: 1, upg_field: 1, fame: 47, order_good: '꿀', order_left: 22, order_weeks: 1, market: '꿀 +4 · 술 +6 · 우유 −2 · 식수 −1',
    weather: '맑음', temp: 29, ft_1: 31, ft_2: 34, ft_3: 36, ft_4: 33, ft_5: 26, ft_6: 4, ft_7: -12, fw_5: '비', fw_6: '흐림', fw_7: '눈',
    a_cond: 58, a_mood: 74, menu_1: '콩 스튜', menu_2: '콩 스튜', menu_3: '고기 구이', menu_4: '콩 그라탱', menu_5: '사탕무 조림', menu_6: '콩 그라탱', veg: 1 };
  const errors = [];
  // PC와 폰을 같이 돌린다 — 서로 다른 페이지라 안 섞인다
  await Promise.all([['pc', 1200, 800], ['phone', 360, 780]].map(async ([name, w, h]) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    await p.setContent('<!doctype html><body style="margin:0;background:#222"></body>');
    await p.addScriptTag({ content: code });
    await p.evaluate(([s, v]) => window.start(s, v, 7), [bio, rich]);
    const shot = async (k) => { if (out) await p.screenshot({ path: path.join(out, `${name}-${k}.png`) }); };
    const wide = [];
    const look = async (k) => { await shot(k); if (await p.evaluate(() => { const v = document.querySelector('.sct-view'), t = document.querySelector('.sct').getBoundingClientRect(); return v.scrollWidth > v.clientWidth + 1 || t.right > innerWidth + 1 || t.bottom > innerHeight + 1; })) wide.push(k); };
    const dull = [];   // 안 켜진 도트 글자 · 판이 아닌 카드
    const lit = async (k) => { const bad = await p.evaluate(() => { const bg = (e) => getComputedStyle(e).backgroundColor, low = innerWidth <= 640; return [...document.querySelectorAll('.sct-led')].filter((e) => e.textContent.trim() && !(low && e.classList.contains('sct-led-w'))).map((e) => '글자 ' + e.textContent).concat([...document.querySelectorAll('.sct-card,.sct-row,.sct-cell:not(.sct-no),.scs-crew,.sct-bd,.sct-todo')].filter((e) => bg(e) !== 'rgb(6, 13, 32)').map((e) => e.className + ' ' + bg(e))); }); if (bad.length) dull.push(`${k}: ${bad.slice(0, 3)}`); };
    const go = (id) => p.click(id === 'home' ? '.sct-back' : `[data-sct-go="${id}"]`), peek = () => p.evaluate(() => window.peek());
    await look('home');
    const apps = await p.$$eval('.sct-app', (l) => l.map((x) => x.getAttribute('data-sct-go')));
    for (const id of apps) { await p.click(`.sct-app[data-sct-go="${id}"]`); await p.waitForTimeout(60); await look(id); await lit(id); await go('home'); }
    ck(`크롬 ${name} — 모든 앱의 도트가 켜지고 카드가 같은 전광판 판이다`, () => [!dull.length, dull.join(' / ')]);
    ck(`크롬 ${name} — 홈과 앱 ${apps.length}개가 화면 밖으로 안 넘친다`, () => [apps.length >= 7 && !wide.length, wide.join() || apps.join(' ')]);
    // 식단: 부족한 날을 눌러 다른 요리로
    await p.click('.sct-app[data-sct-go="cook"]'); await p.click('[data-sct-slot="menu_6"]'); await look('cook-open');
    const lockedOff = await p.$eval('[data-sct-pick="menu_6|농장 정식"]', (x) => x.disabled), badBefore = await p.$$eval('.sct-cell.sct-no', (l) => l.length);
    await p.evaluate(() => { document.querySelector('.sct-view').scrollTop = 60; });
    const top0 = await p.$eval('.sct-view', (x) => x.scrollTop);
    await p.click('[data-sct-pick="menu_6|콩 스튜"]');
    const after = await peek(), badAfter = await p.$$eval('.sct-cell.sct-no', (l) => l.length), top1 = await p.$eval('.sct-view', (x) => x.scrollTop), open = await p.$$eval('.sct-pick', (l) => l.length);
    ck(`크롬 ${name} — 식단 고르기: 값이 바뀌고 ⚠가 사라지고, 칸과 스크롤이 그대로다`, () => [lockedOff && badBefore === 1 && badAfter === 0 && after.vars.menu_6 === '콩 스튜' && open > 3 && Math.abs(top1 - Math.min(top0, 9999)) <= 60, J([lockedOff, badBefore, badAfter, top0, top1])]);
    // 장터: 납품 → 이자와 공과금 즉시 · 상점: 사료와 간식 주문, 건네기
    await go('home'); await p.click('.sct-app[data-sct-go="shop"]');
    const c0 = (await peek()).vars.credits; await p.click('[data-sct-act="deliver"]'); const c1 = (await peek()).vars; await p.click('[data-sct-act="pay_interest"]'); const c2 = await peek(); await look('shop-done');
    const rows = await p.$$eval('[data-sct-act^="sell_"]', (l) => l.map((x) => x.textContent + (x.disabled ? '×' : ''))); await p.click('.sct-pages [data-sct-go="ledger"]'); await look('ledger'); await lit('ledger');
    const led = await p.evaluate(() => ({ tab: window.peek().tab, text: document.querySelector('.sct-view').textContent, rows: document.querySelectorAll('.sct-view .sct-row').length })); await p.click('.sct-pages [data-sct-go="shop"]');
    ck(`크롬 ${name} — 장터: 다섯 품목이 늘 보이고 없는 것은 재고 없음 · 정산서는 옆 탭`, () => [J(rows) === J(['출하하기', '출하하기', '재고 없음×', '출하하기', '출하하기']) && led.tab === 'ledger' && led.text.includes('순수익') && led.rows === 0, J([rows, led.tab, led.rows])]);
    ck(`크롬 ${name} — 장터: 누르는 즉시 처리되고 저장된다`, () => [c1.credits > c0 && c1.order_left === 0 && c2.vars.interest_paid === true && c2.vars.owed === 0 && c2.saved >= 3 && String(c2.notice).startsWith('✓'), J([c0, c1.credits, c2.vars.credits, c2.notice])]);
    await go('home'); await p.evaluate(() => { window.peek().vars.it_pudding = 1; }); await p.click('.sct-app[data-sct-go="mail"]'); await p.click('[data-sct-act="buy_supply"]'); await p.click('[data-sct-buy="way_pudding"]'); const m1 = await peek(); await p.click('[data-sct-slot="gift_what"]'); await p.click('[data-sct-pick="gift_what|푸딩"]'); await look('mail-pick'); await p.click('[data-sct-act="give"]'); const m2 = await peek();
    const shutAgain = await p.$eval('[data-sct-act="give"]', (x) => x.disabled);
    ck(`크롬 ${name} — 상점: 사료 · 간식을 주문하고, 고른 것을 건네면 한 번에 바뀐다`, () => [m1.vars.way_feed === 3 && m1.vars.way_pudding === 1 && m1.vars.credits === c2.vars.credits - 24 - 15 && m1.vars.wk_gift === 15 && String(m1.notice).includes('샀어요') && m2.vars.it_pudding === 0 && m2.vars.a_mood === m1.vars.a_mood + 7 && shutAgain, J([m1.vars.way_feed, m1.vars.way_pudding, c2.vars.credits - m1.vars.credits, m1.notice, m2.vars.a_mood - m1.vars.a_mood, shutAgain])]);
    // 시설 · 배정 · 닫기
    await go('home'); await p.click('.sct-app[data-sct-go="works"]'); await p.click('[data-sct-buy="upg_store"]'); const u = (await peek()).vars.upg_store;
    await go('home'); await p.click('.sct-app[data-sct-go="crew"]'); await p.locator('.scs-chips .scg-chip', { hasText: /^꿀$/ }).first().click(); const job = await peek();
    ck(`크롬 ${name} — 시설 올리기 · 📅 배정이 태블릿 안에서 된다`, () => [u === 1 && job.vars.a_job === '꿀' && job.tab === 'crew', J([u, job.vars.a_job, job.tab])]);
    // 밀브룩 (v1.32.0) — 투자하면 나들이 후보가 열리고, 지도에 새 핀이 뜬다
    await go('home'); await p.click('.sct-app[data-sct-go="map"]'); await p.click('[data-scm-sheet="millbrook"]'); const pins = () => p.$$eval('.scm-rn:not(.scm-off)', (l) => l.length), n0 = await pins();
    await go('home'); await p.click('.sct-app[data-sct-go="town"]'); await p.evaluate(() => { window.peek().vars.credits = 9000; }); await p.click('[data-sct-buy="town_nature"]'); await p.click('[data-sct-buy="town_nature"]'); await p.click('[data-sct-buy="town_leisure"]'); await look('town-up');
    const t = await peek();
    await go('home'); await p.click('.sct-app[data-sct-go="trip"]'); await p.click('[data-sct-slot="trip"]'); await p.click('[data-sct-pick="trip|숲속 산책로"]'); await look('trip-pick');
    const shut = await p.$eval('[data-sct-pick="trip|해변"]', (x) => x.disabled), trip = (await peek()).vars.trip;
    await go('home'); await p.click('.sct-app[data-sct-go="map"]'); const n1 = await pins(); await p.click('.scm-rn[aria-label="호수 공원"] span'); await look('map-town');
    const card = await p.$eval('.scm-detail', (x) => x.textContent); const seen = await p.evaluate(() => { const d = document.querySelector('.scm-detail').getBoundingClientRect(), v = document.querySelector('.sct-view').getBoundingClientRect(); return d.bottom <= v.bottom + 1 && d.top >= v.top; });
    // 핀 이름표끼리 안 겹친다 — 다 열린 지도에서
    await p.evaluate(() => { for (const k of ['town_nature', 'town_leisure', 'town_life', 'town_industry']) window.peek().vars[k] = 5; }); await p.click('[data-scm-sheet="main"]'); await look('map-plant');
    const hit = () => p.$$eval('.scm-rn:not(.scm-off) span,.scm-rgate', (l) => { const b = l.map((x) => [x.textContent, x.getBoundingClientRect()]), f = document.querySelector('.scm-frame').getBoundingClientRect(), out = []; for (let i = 0; i < b.length; i++) { if (b[i][1].right > f.right + 1 || b[i][1].left < f.left - 1 || b[i][1].bottom > f.bottom + 1) out.push(b[i][0] + ' 밖'); for (let j = i + 1; j < b.length; j++) { const A = b[i][1], B = b[j][1]; if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) out.push(b[i][0] + '×' + b[j][0]); } } return out; });
    const h1 = await hit(); await p.click('[data-scm-sheet="millbrook"]'); await look('map-full'); const h2 = await hit();
    ck(`크롬 ${name} — 밀브룩: 투자 → 나들이 후보 · 지도 핀이 같이 열린다`, () => [n0 === 2 && t.vars.town_nature === 2 && t.vars.credits === 9000 - 250 - 400 - 300 && shut && trip === '숲속 산책로' && n1 === 5 && card.includes('나무 데크') && seen, J([n0, n1, t.vars.credits, shut, trip, seen])]);
    ck(`크롬 ${name} — 지도 두 장: 다 열려도 이름표가 안 겹치고 밖으로 안 나간다`, () => [!h1.length && !h2.length, J([h1, h2])]);
    ck(`크롬 ${name} — 밀브룩 화면들이 화면 밖으로 안 넘친다`, () => [!wide.length, wide.join()]);
    await p.click('[data-sct-close]'); const end = await peek();
    ck(`크롬 ${name} — 닫기`, () => [end.closed === 1, String(end.closed)]);
    await p.close();
  }));
  ck('크롬 — 스크립트 오류 없음', () => [!errors.length, errors.join(' / ')]);
  await b.close();
}
browserPart(process.argv[2]).catch((e) => ck('크롬 시험', () => [false, e.message])).then(() => {
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length;
  console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
