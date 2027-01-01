const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.71.0 💬 대사창 선택지 — 어댑터의 진짜 조각을 진짜 크롬에서. 마지막 쪽에서만 뜬다 · 눌러서 고른다 · 상태창과 입력창 위의 것은 감춘다 · 배치 둘 × 읽는 법 둘 · 좁은 화면 · 방송.
// 틀은 test-stream-ui.js의 것을 빌린다. 그림으로 보려면: node 테스트/test-ask-ui.js <폴더> [그림 폴더 — rose.default.png …]
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch, fnOf } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch, fnOf };`)(require, __dirname, process);
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('시험 도구의 자리가 바뀌었다: ' + a.slice(0, 60)); return s.replace(a, () => b); };
let PG = swap(PAGE, 'updateControlStrip = async () => {}, ', '');
PG = swap(PG, "'<div class=\"sim-status\" id=\"simst-' + i + '\">상태 ' + i + '</div>'", "Q('render').renderStatusHtml(schema, session.current, null, null, { includeStyle: true, uid: i })");
PG = swap(PG, 'const Risuai = {', 'let STRIP = null; const Risuai = { alert: async (t) => { (window.ALERTS ||= []).push(t); }, setChatPanel: async (h) => { STRIP = h; }, ');
PG = swap(PG, "if (h && h.kind === 'vn') { await vnOnHit(h); return h.op; }", "if (h && h.kind === 'choice') { if (!(vnFs && await castSkip(vnFs))) await onChoiceClick(h.idx); return 'choice' + h.idx; } if (h && h.kind === 'vn') { await vnOnHit(h); return h.op; }");
PG = swap(PG, 'const humanCond =', `const aimView = async () => {}, inView = () => true, sameChat = () => true, syncControls = async () => { await updateControlStrip(); }, greetLost = () => false; let auxRedo = null, auxRedoNote = null, swiped = false, sendChatDenied = false, sugClipboardBlocked = false, lastSugSig = '', sugCopied = -1;
  ${fnOf('async function updateControlStrip(')}\n  ${fnOf('async function onChoiceClick(')}\n  window.strip = () => STRIP; const humanCond =`);
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2], pics = process.argv[3];
const EV = { id: 'feud', when: 'false', timeout: 3, notify: '앤과 비가 하나 남은 푸딩이 사라진 일로 아침부터 말을 안 한다. 부엌 문이 두 번 세게 닫혔다.', effects: [], choices: [
  { label: '🕊️ 둘을 앉혀 놓고 이야기를 듣는다 (둘 다 기분 +6 · 친밀도 +1)', inject: '듣는다' }, { label: '🍮 푸딩 하나와 숟가락 두 개를 건넨다 (15cr · 둘 다 기분 +9)', inject: '건넨다' }, { label: '🤐 둘이 풀게 둔다', inject: '둔다', when: 'gold < 5' }] };
const BOT = (vn = {}, more = {}) => ({
  simcore: '0.1', meta: { name: '선택지 시험' }, vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'gold', label: '돈', type: 'int', init: 1, min: 0, max: 9 }],
  statusUI: { mode: 'auto', groups: [{ label: '형편', items: [{ var: 'gold' }] }] }, rules: { events: [EV] }, actions: [{ id: 'sleep', label: '🌙 하루 마감', effects: [] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  vn: { on: true, layout: 'right', read: 'click', figPct: 90, statusPct: 45, buttonsPct: 10, names: { ann: '앤', bea: '비' }, actions: ['sleep'], ...vn }, ...more,
});
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, TEXT = [tag('ann', '하나만 남겨 두었는데요. 분명히 어제저녁까지는 냉장고 둘째 칸에 있었어요.'), tag('bea', '그걸 왜 나를 보면서 말해?')].join('\n\n');
const LONG = [TEXT, ...Array.from({ length: 5 }, (_, i) => `부엌에 냉장고 도는 소리만 난다. 둘은 식탁 양 끝에 앉아 서로 다른 데를 본다. 창밖으로 화물차 한 대가 지나갔고, 아무도 고개를 돌리지 않았다. ${i + 1}`)].join('\n\n');

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|선택지:/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PG }); await p.evaluate(([s]) => T.boot(s, {}), [bot]); return p;
  };
  /** 답 하나 — pend면 그 답과 함께 갈림길이 걸린다 */
  const say = (p, n, text, pend = true) => p.evaluate(async ([n, t, pend]) => { session.current.meta = { ...session.current.meta, pendingChoice: pend ? { id: 'feud', turn: 1 } : null, pendingChoicePick: null }; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; T.put(n, t); await T.paint(); await updateControlStrip(); }, [n, text, pend]);
  const st = (p) => p.evaluate(() => {
    const f = [...document.querySelectorAll('.x-risu-sim-vn-frame')].filter((e) => e.offsetWidth).at(-1), F = f.getBoundingClientRect();
    const see = (q) => { const e = [...f.querySelectorAll(q)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.bottom > F.top && r.top < F.bottom; }); if (!e) return null; let o = 1; for (let x = e; x && x !== f; x = x.parentElement) o *= Number(getComputedStyle(x).opacity); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, o }; };
    const items = [...f.querySelectorAll('.x-risu-sim-vn-aqi')].map((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > F.top && r.top < F.bottom ? { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, on: /aqon/.test(e.className), no: /aqno/.test(e.className), wide: e.scrollWidth > e.clientWidth + 1 } : null; }).filter(Boolean);
    return { F: { r: F.right, b: F.bottom, h: F.height, w: F.width }, box: see('.x-risu-sim-vn-aq'), items, text: see('.x-risu-sim-vn-box'), status: see('.x-risu-sim-status'), inStatus: !!see('.x-risu-sim-choices'), btns: see('.x-risu-sim-vn-btns'), at: vnFs && vnMem().at.get(vnFs.n)?.i, pick: session.current.meta.pendingChoicePick, strip: /하나와 숟가락/.test(strip() || '') };
  });
  const until = async (p, f, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(50); } return false; };
  const shown = (p) => until(p, async () => (await st(p)).box?.o > 0.98), click = (p, r) => p.evaluate(([x, y]) => T.click(x, y), [r.x + r.w / 2, r.y + r.h / 2]);
  const turn = (p, k = 1) => p.evaluate(async (k) => { vnMem().at.get(vnFs.n).done = true; await vnTurn(k); }, k);
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const over = (a, c) => !!a && !!c && a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1, inF = (r, F) => r.x >= -1 && r.y >= -1 && r.r <= F.r + 1 && r.b <= F.b + 1;
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  for (const [layout, w, h] of [['right', 1500, 844], ['center', 1500, 844], ['right', 390, 844], ['center', 360, 640]]) job(`눌러서 ${layout} ${w}`, async () => {
    const n = `눌러서 읽기 · ${layout === 'right' ? '오른쪽' : '가운데'} · ${w}`, p = await open(w, h, BOT({ layout })); await say(p, 1, TEXT);
    const m = await st(p); ck(`${n} — 메시지 안에서는 상태창에 그대로, 대사창에는 없다`, m.inStatus && !m.box && m.strip, J([m.inStatus, m.box, m.strip]));
    await p.evaluate(() => vnFsOn()); await until(p, async () => !(await st(p)).strip); await p.waitForTimeout(700); const a = await st(p);
    ck(`${n} — 첫 쪽: 어디에도 안 보인다(상태창 · 입력창 위도)`, a.at === 0 && !a.box && !a.items.length && !a.inStatus && !a.strip, J(a));
    await turn(p); await p.waitForTimeout(120); const mid = await st(p); ck(`${n} — 마지막 쪽: 글이 켜지는 동안은 아직`, mid.at === 1 && !(mid.box?.o > 0.5), J(mid.box));
    ck(`${n} — 글이 다 켜지면 뜬다`, await shown(p), J(await st(p))); const c = await st(p); await shot(p, `눌러서-${layout}-${w}`);
    ck(`${n} — 셋 다 화면 안에, 대사창 · 단추를 안 가린다`, c.items.length === 3 && c.items.every((x) => inF(x, c.F) && !x.wide && x.h >= 40) && !over(c.box, c.text) && !over(c.box, c.btns), J(c));
    if (layout === 'right' && w > 640) ck(`${n} — 무대 아래쪽 가운데, 기둥을 안 침범한다`, Math.abs(c.box.x + c.box.w / 2 - 1500 * 0.36) < 4 && c.box.b > c.F.b * 0.85 && c.box.r < 1500 * 0.72, J(c.box));
    ck(`${n} — 누르면 골라진다`, await click(p, c.items[1]) === 'choice1' && (await st(p)).pick === 1, J(await st(p))); ck(`${n} — 그 자리에 표시가 뜬다. 쪽은 그대로`, await until(p, async () => { const x = await st(p); return x.items[1]?.on && x.at === 1 && x.box.o > 0.98; }, 1500), J(await st(p))); await shot(p, `고름-${layout}-${w}`);
    const d = await st(p); await click(p, d.items[0]); ck(`${n} — 다른 것을 누르면 옮겨 간다`, await until(p, async () => { const x = await st(p); return x.pick === 0 && x.items[0].on && !x.items[1].on; }, 1500), J(await st(p)));
    await turn(p, -1); await p.waitForTimeout(80); ck(`${n} — 앞 쪽으로 가면 걷힌다`, !(await st(p)).box, J(await st(p))); await turn(p); ck(`${n} — 돌아오면 고른 채로 다시 뜬다`, await shown(p) && (await st(p)).items[0].on, '');
    if (w > 640) {
      await p.evaluate(() => vnOnHit({ op: 'hide' })); await p.waitForTimeout(450); ck(`${n} — 대화창을 숨기면 같이 숨는다`, !(await st(p)).box, J((await st(p)).box)); await p.evaluate(() => vnOnHit({ op: 'hide' })); await shown(p);
      await p.evaluate(() => { T.set('turnBusy', true); }); ck(`${n} — 말을 보내 답을 기다리는 동안은 없다`, await until(p, async () => !(await st(p)).box, 1500), ''); await p.evaluate(() => { T.set('turnBusy', false); }); ck(`${n} — 멈추면 되돌아온다`, await shown(p), '');
      await p.evaluate(() => { T.paint(); }); ck(`${n} — 다시 그려도 고른 채로`, await shown(p) && (await st(p)).items[0].on, J(await st(p)));
      await say(p, 3, TEXT, false); await p.waitForTimeout(500); await turn(p); await p.waitForTimeout(900); ck(`${n} — 갈림길이 없는 다음 답에는 없다`, !(await st(p)).box && (await st(p)).at === 1, J(await st(p)));
      await p.evaluate(() => { session.current.meta = { ...session.current.meta, pendingChoice: { id: 'feud', turn: 2 } }; }); ck(`${n} — 늦게 걸린 것도 제자리에서 뜬다`, await shown(p) && (await st(p)).items.length === 3, J(await st(p)));
      await p.evaluate(() => { session.current.vars.gold = 9; }); ck(`${n} — 못 고르는 것은 흐리게, 눌러도 안 골라진다`, await until(p, async () => (await st(p)).items[2]?.no, 1500) && await click(p, (await st(p)).items[2]) === null && (await st(p)).pick === null, J(await st(p)));
      await p.evaluate(() => vnFsOff()); await p.evaluate(() => T.paint()); await p.waitForTimeout(300); const z = await st(p); ck(`${n} — 전체화면을 끄면 상태창과 입력창 위로 돌아간다`, z.inStatus && z.strip && !z.box, J(z));
    }
    ck(`${n} — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });

  job('글이 켜지는 중에 누르기', async () => {
    const p = await open(1500, 844, BOT()); await say(p, 1, `${tag('ann', '가')}\n\n${tag('bea', '아주 긴 말이다. '.repeat(16))}`); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(500); await turn(p); await p.waitForTimeout(300);
    ck('긴 말 — 켜지는 동안 선택지 자리를 눌러도 안 골라진다', !(await st(p)).box, ''); await p.evaluate(async () => { if (await T.click(540, 720) === null) await vnTurn(1); }); ck('그 누름은 글을 마저 켜고, 선택지가 바로 뜬다', (await st(p)).pick === null && await until(p, async () => (await st(p)).box?.o > 0.98, 900), J(await st(p))); ck('긴 말 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });

  for (const [layout, w, h] of [['right', 1500, 844], ['center', 1500, 844], ['right', 390, 844]]) job(`스크롤 ${layout} ${w}`, async () => {
    const n = `스크롤로 읽기 · ${layout === 'right' ? '오른쪽' : '가운데'} · ${w}`, p = await open(w, h, BOT({ layout, read: 'scroll' })); await say(p, 1, `${LONG}\n\n${LONG}`); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(700); const flow = layout === 'center' || w < 640, a = await st(p), tb = (x) => x.box && x.box.y < x.text.b - 20 && x.box.b > x.text.y;
    ck(`${n} — 맨 위에서는 안 보인다`, flow ? !tb(a) : !a.box, J(a)); ck(`${n} — 상태창 · 입력창 위에는 없다`, !a.inStatus && !a.strip, '');
    if (!flow) ck(`${n} — 안 보이는 자리를 눌러도 안 골라진다`, await p.evaluate(() => T.click(540, 720)) !== 'choice1' && (await st(p)).pick === null, '');
    await p.evaluate(() => { const f = document.querySelector('.x-risu-sim-vn-full'), box = f.querySelector('.x-risu-sim-vn-box'), fin = f.querySelector('.x-risu-sim-vn-fin'), last = f.querySelector('.x-risu-sim-vn-askt'); box.scrollTop += (last.offsetHeight ? last.getBoundingClientRect().bottom : fin.getBoundingClientRect().bottom) - box.getBoundingClientRect().bottom + 24; });
    ck(`${n} — 글 끝까지 내리면 뜬다`, await shown(p), J(await st(p))); await p.waitForTimeout(400); const c = await st(p); await shot(p, `스크롤-${layout}-${w}`); ck(`${n} — 셋 다 보이고 안 잘린다`, c.items.length === 3 && c.items.every((x) => inF(x, c.F) && !x.wide) && !over(c.box, c.btns) && (flow ? c.items.every((x) => x.y >= c.text.y && x.b <= c.text.b) : !over(c.box, c.text)), J(c));
    ck(`${n} — 누르면 골라지고 표시가 뜬다`, await click(p, c.items[1]) === 'choice1' && await until(p, async () => (await st(p)).items[1]?.on, 1500), J(await st(p)));
    if (!flow) { await p.evaluate(() => { document.querySelector('.x-risu-sim-vn-full .x-risu-sim-vn-box').scrollTop = 0; }); ck(`${n} — 도로 올리면 걷힌다`, await until(p, async () => !(await st(p)).box, 1500), ''); await say(p, 3, '"짧은 말."'); await p.waitForTimeout(400); ck(`${n} — 스크롤이 없는 짧은 글은 바로 뜬다`, await shown(p), J(await st(p))); }
    ck(`${n} — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });

  job('방송 · 갈림길이 없는 봇', async () => {
    const air = { on: true, when: 'live_on', title: '저녁 방송', host: '앤', topic: '질문', viewers: '12', guide: '반말', actions: [] }, p = await open(1500, 844, BOT({}, { stream: air })); await p.evaluate(() => { session.current.vars.live_on = true; }); await p.evaluate(([t]) => T.turn(1, t, [{ who: 'ㅇㅇ', text: '안녕' }]), [TEXT]); await say(p, 1, TEXT); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(700); await turn(p);
    ck('방송 — 방송 화면 아래에 뜨고 누를 수 있다', await shown(p) && await click(p, (await st(p)).items[0]) === 'choice0' && (await st(p)).pick === 0, J(await st(p))); const c = await st(p); await shot(p, '방송'); ck('방송 — 본문 기둥을 안 침범한다', c.box.r < 1500 * 0.75 && !over(c.box, c.text), J(c)); ck('방송 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
    const none = BOT({}, { rules: { events: [] } }), q = await open(1500, 844, none); await say(q, 1, TEXT, false); await q.evaluate(() => vnFsOn()); await q.waitForTimeout(500); ck('갈림길이 없는 봇 — 자리도 CSS도 안 싣는다', await q.evaluate(() => !document.querySelector('[class*="sim-vn-asks"],[class*="sim-vn-fin"]') && ![...document.querySelectorAll('style')].some((s) => s.textContent.includes('sim-vn-aq'))), ''); ck('갈림길이 없는 봇 — 오류 없음', !q.errs.length, J(q.errs)); await q.close();
  });

  await Promise.all(jobs); await b.close();
})().then(() => {
  const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 900)}`}`);
  console.log(`test-ask-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
