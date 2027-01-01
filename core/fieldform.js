// 🧱 칸 표에서 그리는 편집기 칸 (v1.53.0) — core/fields.js의 한 줄이 칸 하나가 된다. 설계: docs/design-기초공사.md §4 · §6
//
// 편집기가 makeForms(부품)으로 한 벌 만들고, 탭은 form(절, 자리, 경로, { only, skip })만 부른다. 배치는 탭 몫, 칸은 표 몫.
//   자리(cell) = 값이 사는 객체. 없던 절은 값을 처음 적을 때 만들고, 다 비우면 절째 뺀다 — 보기만 해서는 스키마가 한 글자도 안 바뀐다.
//   접힌 줄(rows · map · obj)은 펼 때 그린다 — 게임 방법 96장면 같은 봇에서 편집기가 무거워지지 않게.
//   칸마다 data-field="절.칸"과 data-sce-validation-path를 단다 — 앞은 시험이, 뒤는 검증 보고의 [이동]이 쓴다.

const { FIELDS } = require('./fields');
const { unread, readNum, readNums, readCalc } = require('./typed');

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
const split = (x) => [...new Set(String(x).split(/[,，\n]/).map((w) => w.trim()).filter(Boolean))];
const WIDE = new Set(['json', 'area', 'html', 'css', 'tpls', 'dict', 'dictNames', 'words', 'members', 'effects', 'obj', 'rows', 'map', 'vars', 'actions', 'weekdays']);

/** 값이 사는 자리 — root는 있는 객체, sub는 그 안의 절(없으면 처음 적을 때 만든다) */
const root = (o) => ({ get: () => o, make: () => o, prune() {} });
const sub = (up, k) => ({
  get: () => { const p = up.get(); return isObj(p) && isObj(p[k]) ? p[k] : undefined; },
  make: () => { const p = up.make(); if (!isObj(p[k])) p[k] = {}; return p[k]; },
  prune() { const p = up.get(); if (isObj(p) && isObj(p[k]) && !Object.keys(p[k]).length) { delete p[k]; up.prune(); } },
});

const freeId = (used, base) => { const s = new Set(used); let n = 1; while (s.has(`${base}${n}`)) n++; return `${base}${n}`; };
/** 줄을 더할 때의 첫 모양 — 꼭 필요한 칸이 비어 검사에 바로 걸리지 않게 */
const SEEDS = {
  'party.todo': () => ({ text: '할 일을 적어요' }),
  'messenger.room': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'room'), label: '새 방', members: ['이름'] }),
  'messenger.notice': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'notice'), room: (s.messenger?.rooms || []).find((r) => r?.notice)?.id ?? s.messenger?.rooms?.[0]?.id ?? '', when: 'false', text: '알릴 글을 적어요' }),
  'schedule.crew': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'p'), label: '이름', job: '' }),
  'vn.word': () => ({ word: '', when: 'true' }),
  'vn.guide': () => ({ text: '“여기에 설명을 적어요.”' }),
  'vn.sky': () => ({ fx: 'rain', when: 'false' }),
  'vn.bgm': (s, l) => ({ name: freeId(l.map((x) => x?.name), 'bgm_') }),
  'time.pin': () => ({ min: 60 }),
  'achievements.item': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'ach'), name: '새 업적', tier: 'bronze', ...(l.at(-1)?.group ? { group: l.at(-1).group } : {}), when: 'false' }),
  'achievements.reward': () => ({ tier: 'gold', effects: [] }),
  'papers.item': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'paper'), look: 'receipt', title: '새 종이', ...(s.actions?.[0]?.id ? { after: [s.actions[0].id] } : { when: 'false' }) }),
  'bonds.stage': () => ({ name: '새 단계' }),
  'bonds.person': (s, l) => ({ id: freeId(l.map((x) => x?.id), 'who'), name: `새 사람 ${l.length + 1}`, value: '', stage: '' }),
  'papers.row': () => ({ label: '항목', value: '0' }),
  'gazette.column': () => ({ title: '새 꼭지', ask: '무엇을 쓸지 적어요' }),
  'gazette.board': () => ({ title: '새 표', rows: [{ label: '항목', value: '0' }] }),
  'gazette.row': () => ({ label: '항목', value: '0' }),
  'gazette.photo': (s, l) => ({ name: `새 사진 ${l.length + 1}`, img: 'bg' }),
  'arcade.item': (s, l) => ({ name: `새 물건 ${l.length + 1}`, games: ['omok'] }),
  'arcade.person': (s, l) => ({ name: `새 사람 ${l.length + 1}` }),
  'papers.bar': () => ({ label: '이번', have: '0' }),
  'papers.word': () => ({ text: '확인' }),
  'papers.face': () => ({ img: '', x: 50, y: 22 }),
};
const TITLE = ['label', 'title', 'text', 'name', 'word', 'who', 'action', 'fx', 'id', 'amount'];

function makeForms({ h, bindInput, bindArea, bindLines, bindSelect, bindCheck, schema, rerender }) {
  const opened = new Set();   // 펴 둔 줄 — 다시 그려도 남는다
  const S = () => schema();
  const varName = (v) => `${v.label ?? v.id} (${v.id})`;
  const weekdays = () => (Array.isArray(S().time?.weekdays) && S().time.weekdays.length === 7 ? S().time.weekdays : ['월', '화', '수', '목', '금', '토', '일']);
  const byId = (id) => (S().vars || []).find((v) => v && v.id === id);
  const forget = (path) => { for (const k of [...opened]) if (k.startsWith(path)) opened.delete(k); };

  /** 이름을 고를 수 있는 자리의 후보 — 모르면 null(글로 적는다) */
  function namesFor(sec, k, o) {
    const E = (id) => (byId(id)?.enum || []).filter((x) => x !== S().party?.empty);
    const at = `${sec}.${k}`;
    if (at === 'party.tab.choices') return [...new Set((o?.slots || []).flatMap((s) => E(s?.var)))];
    if (at === 'party.slot.choices') return E(o?.var);
    if (at === 'party.tab.actionInfo') return o?.actions || [];
    if (at === 'messenger.people') return [...new Set((S().messenger?.rooms || []).flatMap((r) => (r?.members || []).map((m) => m?.name ?? m)).filter((x) => typeof x === 'string'))];
    if (at === 'schedule.days' || at === 'schedule.dayInfo') return weekdays().filter((d) => d !== S().schedule?.settleDay);
    if (at === 'schedule.restDays') return [...new Set((S().schedule?.crew || []).flatMap((m) => byId(m?.rest)?.enum || []))];
    if (at === 'vn.names') return [...new Set((S().assets?.packs || []).flatMap((p) => p?.slots?.[0]?.values || []))];
    if (at === 'vn.bg.weather') return E(o?.weatherVar);
    if (at === 'vn.bg.places') return E(o?.placeVar);
    if (at === 'achievements.item.modes') return byId(S().achievements?.mode)?.enum || null;
    return null;
  }
  const optsFor = (c, o) => {
    const s = S(), list = c.kind === 'var' ? (s.vars || []).filter((v) => v && c.of.includes(v.type)).map((v) => [v.id, varName(v)])
      : c.kind === 'action' ? (s.actions || []).map((a) => [a.id, a.label || a.id])
        : c.kind === 'tab' ? (s.party?.tabs || []).filter((t) => t && t.id != null && (c.k !== 'under' || (t !== o && t.under == null))).map((t) => [t.id, `${t.icon ? t.icon + ' ' : ''}${t.label || t.id}`])
          : c.kind === 'room' ? (s.messenger?.rooms || []).map((r) => [r?.id, r?.label || r?.id])
            : weekdays().map((d) => [d, d]);
    return list;
  };

  const put = (cell, k, v) => { if (empty(v)) { const o = cell.get(); if (o) { delete o[k]; cell.prune(); } } else cell.make()[k] = v; rerender(); };
  const mini = (text, act, title) => h('button', { type: 'button', class: 'sce-btn sce-mini', title, onclick: act }, text);
  const drop = (act, title = '지우기') => h('button', { type: 'button', class: 'sce-btn sce-mini sce-danger', title, onclick: act }, '✕');

  function fold(key, title, note, body, tools = []) {
    const det = h('details', { class: 'sce-ff-fold', 'data-sce-validation-path': key },
      h('summary', {}, h('span', { class: 'sce-ff-title' }, title), note ? h('span', { class: 'sce-ff-note' }, note) : null));
    let full = false;
    const fill = () => { if (!full) { full = true; det.appendChild(h('div', { class: 'sce-ff-body' }, ...[].concat(body()), tools.length ? h('div', { class: 'sce-row' }, ...tools) : null)); } };
    if (opened.has(key)) { det.open = true; fill(); }
    det.ontoggle = () => { if (det.open) { opened.add(key); fill(); } else opened.delete(key); };
    return det;
  }
  // 줄의 제목 — 톡방은 이름을 안 적으면 사람 이름으로
  const titleOf = (x) => { if (!isObj(x)) return String(x ?? ''); if (Array.isArray(x.members) && x.members.length && !x.label) return x.members.map((m) => m?.name ?? m).join(' · ').slice(0, 60); for (const k of TITLE) if (typeof x[k] === 'string' && x[k].trim()) return x[k].replace(/<[^>]*>/g, '').slice(0, 60); return '(빈 줄)'; };
  /** 새 이름을 더하는 줄 — 후보를 알면 고르고, 모르면 적는다 */
  function adder(names, used, add, ph = '이름') {
    const left = names ? names.filter((n) => !used.includes(n)) : null;
    if (left && !left.length) return names.length ? null : h('div', { class: 'sce-hint' }, '고를 이름이 아직 없어요 — 위 칸이나 다른 탭에서 먼저 만들어 주세요.');
    const el = left ? bindSelect(left[0], left.map((n) => [n, n]), () => {}) : bindInput('', () => {}, { cls: 'sce-w-m', ph });
    el.setAttribute('data-ff-new', '1');
    return h('div', { class: 'sce-row' }, el, mini('더하기', () => { const n = String(el.value || '').trim(); if (n && !used.includes(n)) add(n); }));
  }
  const pathHint = (c) => (c.help ? h('small', {}, c.help) : null);
  const exOf = (c) => (typeof c.ex === 'string' ? `예: ${c.ex}` : c.def != null && typeof c.def !== 'boolean' && !Array.isArray(c.def) ? `기본: ${c.def}` : '');

  /** 줄 목록 하나 — list는 진짜 배열, attach는 빈 목록이 처음 생길 때 스키마에 붙이는 일 */
  function rowsBox(sec, list, path, { attach = () => {}, detach = () => {}, label = '줄', shorthand } = {}) {
    const box = h('div', { class: 'sce-ff-rows' });
    list.forEach((x, i) => {
      const at = `${path}[${i}]`, move = (d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; forget(`${path}[`); opened.add(`${path}[${j}]`); rerender(); };
      const tools = [mini('▲ 위로', () => move(-1)), mini('▼ 아래로', () => move(1)), drop(() => { list.splice(i, 1); forget(`${path}[`); if (!list.length) detach(); rerender(); }, '이 줄 지우기')];
      if (shorthand && typeof x === 'string') {
        // 글 한 줄짜리 후보와 지도 분류는 손보기 전후 모두 줄임꼴로 남긴다.
        box.appendChild(h('div', { class: 'sce-row' }, bindInput(x, value => { list[i] = value; rerender(); }, { cls: 'sce-w-m' }), ...tools));
        return;
      }
      box.appendChild(isObj(x) ? fold(at, `${i + 1}. ${titleOf(x)}`, x.when ? `조건: ${x.when}` : '', () => form(sec, root(x), at), tools)
        : h('div', { class: 'sce-row' }, h('span', { class: 'sce-hint' }, `${i + 1}번째 줄의 모양이 달라요 — JSON 관리자에서 고쳐 주세요.`), tools[2]));
    });
    box.appendChild(h('button', { type: 'button', class: 'sce-btn sce-add', onclick: () => { const seed = (SEEDS[sec] || (() => ({})))(S(), list); list.push(seed); attach(); opened.add(`${path}[${list.length - 1}]`); rerender(); } }, `+ ${label} 더하기`));
    return box;
  }

  /** 효과 [{ set, expr }] — 이 절들은 변수 넣기만 받는다 */
  function effectsBox(list, { attach, detach }) {
    const opts = (S().vars || []).filter((v) => v && v.type !== 'list').map((v) => [v.id, varName(v)]);
    return h('div', { class: 'sce-ff-rows' },
      ...list.map((f, i) => h('div', { class: 'sce-row' },
        bindSelect(f?.set, opts.some(([v]) => v === f?.set) ? opts : [[f?.set ?? '', `${f?.set ?? '(고르세요)'}`], ...opts], (x) => { list[i] = { ...f, set: x }; rerender(); }), h('span', {}, '='),
        bindInput(f?.expr, (x) => { list[i] = { ...f, expr: x }; rerender(); }, { cls: 'sce-w-l', ph: '예: gold + 100' }), drop(() => { list.splice(i, 1); if (!list.length) detach(); rerender(); }))),
      opts.length ? mini('+ 효과', () => { list.push({ set: opts[0][0], expr: opts[0][0] }); attach(); rerender(); }) : h('div', { class: 'sce-hint' }, '바꿀 변수가 아직 없어요.'));
  }

  function control(sec, c, cell, path) {
    const o = cell.get(), v = o?.[c.k], set = (x) => put(cell, c.k, x), ph = exOf(c);
    const listOf = () => (Array.isArray(v) ? v : []);
    const own = (list) => ({ attach: () => { cell.make()[c.k] = list; }, detach: () => { const p = cell.get(); if (p) { delete p[c.k]; cell.prune(); } } });
    if (c.kind === 'json' || c.checkpoints) {
      // 분류별 시세처럼 형이 여럿이거나 다양한 효과를 섞는 목록은 원형을 보존한다.
      const el = bindArea(v == null ? '' : JSON.stringify(v, null, 2), x => {
        if (!x.trim()) return set(null);
        let next;
        try { next = JSON.parse(x); } catch { unread(x, 'JSON 형식을 확인해 주세요.'); }
        if (c.checkpoints && !Array.isArray(next)) unread(x, '효과를 배열로 적어 주세요.');
        set(next);
      }, 'JSON · ' + (c.shape || '효과 배열'));
      el.setAttribute('data-json', 'true');
      return el;
    }
    switch (c.kind) {
      case 'tpl': return bindLines(typeof v === 'string' || typeof v === 'number' ? String(v) : '', (x) => set(x.trim() ? x.replace(/[\r\n]+$/, '') : null), { cls: 'sce-w-l', ph });   // 화면에 나가는 글은 줄을 바꿀 수 있다 — 한 줄 칸에 담으면 줄이 사라졌다 (v1.59.0). 끝의 빈 줄은 엔터로 굳히던 버릇이라 뗀다
      case 'text': case 'icon': case 'asset': case 'expr':
        return bindInput(typeof v === 'string' || typeof v === 'number' ? String(v) : '', (x) => set(x.trim() ? (c.kind === 'expr' ? x.trim() : x) : null), { cls: c.kind === 'icon' ? 'sce-w-s' : 'sce-w-l', ph });
      case 'calc': return bindInput(v ?? '', (x) => set(readCalc(x)), { cls: 'sce-w-l', ph });
      case 'num': return bindInput(v ?? '', (x) => { const n = readNum(x); if (n === null) return set(null); const [lo, hi] = Array.isArray(c.of) ? c.of : [-Infinity, Infinity]; set(Math.max(lo, Math.min(hi, n))); }, { type: 'number', cls: 'sce-w-s', ph });
      case 'bool': {
        if (c.inherit && sec === 'map.sheet') return bindSelect(v == null ? '' : String(v),
          [['', '첫 장과 같게'], ['true', '켜기'], ['false', '끄기']], x => set(x === '' ? null : x === 'true'));
        return bindCheck(c.def === true ? v !== false : v === true, (x) => set(c.def === true ? (x ? null : false) : x ? true : null), c.label);
      }
      case 'pick': return bindSelect(v ?? (c.def ?? ''), [...(c.def == null ? [['', '(안 씀)']] : []), ...c.of, ...(v != null && !c.of.some(([x]) => x === v) ? [[v, `${v} (모르는 값)`]] : [])], (x) => set(x === '' || x === c.def ? null : x));
      case 'var': case 'action': case 'tab': case 'room': case 'weekday': {
        const list = optsFor(c, o);
        return bindSelect(v ?? '', [['', c.need ? '(고르세요)' : '(안 씀)'], ...list, ...(v != null && v !== '' && !list.some(([x]) => x === v) ? [[v, `${v} (없는 것)`]] : [])], (x) => set(x || null));
      }
      case 'names': return bindInput(listOf().join(', '), (x) => set(split(x)), { cls: 'sce-w-l', ph: Array.isArray(c.ex) ? `예: ${c.ex.join(', ')}` : '쉼표로 나눠 적어요' });
      case 'nums': return bindInput(listOf().join(', '), (x) => set(readNums(x)), { cls: 'sce-w-l', ph: Array.isArray(c.ex) ? `예: ${c.ex.join(', ')}` : '' });
      case 'range': { const two = Array.isArray(v) ? v : typeof v === 'number' ? [v, v] : ['', '']; const d = Array.isArray(c.def) ? c.def : Array.isArray(c.ex) ? c.ex : ['', ''];
        const ends = [0, 1].map((i) => bindInput(two[i] ?? '', () => { const a = ends.map((e, j) => (String(e.value).trim() === '' ? NaN : Number(e.value))); if (a.every((n) => !isFinite(n))) return set(null); const [x, y] = [isFinite(a[0]) ? a[0] : a[1], isFinite(a[1]) ? a[1] : a[0]]; set([Math.min(x, y), Math.max(x, y)]); }, { type: 'number', cls: 'sce-w-s', ph: String(d[i]) }));
        return h('div', { class: 'sce-row' }, ends[0], h('span', {}, '~'), ends[1]); }
      case 'tpls': return bindArea(listOf().join('\n'), (x) => set(x.split('\n').map((w) => w.trim()).filter(Boolean)), Array.isArray(c.ex) ? `한 줄에 하나씩\n${c.ex.join('\n')}` : '한 줄에 하나씩');
      case 'area': case 'html': case 'css': return bindArea(typeof v === 'string' ? v : '', (x) => set(x.trim() ? x : null), ph);
      case 'weekdays': return h('div', { class: 'sce-row' }, ...weekdays().map((d) => bindCheck(listOf().includes(d), (x) => set(weekdays().filter((w) => (w === d ? x : listOf().includes(w)))), d)));
      case 'vars': case 'actions': {
        const all = c.kind === 'vars' ? (S().vars || []).map((x) => [x.id, varName(x)]) : (S().actions || []).map((a) => [a.id, a.label || a.id]), name = Object.fromEntries(all), left = all.filter(([id]) => !listOf().includes(id));
        const pick = left.length ? bindSelect('', [['', '더하기…'], ...left], (x) => { if (x) set([...listOf(), x]); }) : null;
        return h('div', { class: 'sce-row' }, ...listOf().map((id, i) => h('span', { class: 'sce-chip' }, name[id] || `${id} (없는 것)`, drop(() => set(listOf().filter((_, j) => j !== i)), '빼기'))), pick);
      }
      case 'dict': case 'dictNames': {
        const m = isObj(v) ? v : {}, many = c.kind === 'dictNames', to = (x) => (many ? split(x) : x.trim()), names = namesFor(sec, c.k, o);
        const vars = sec === 'schedule' && c.k === 'days' ? (S().vars || []).filter((x) => x.type === 'enum').map((x) => [x.id, varName(x)]) : null;
        return h('div', { class: 'sce-ff-rows' }, ...Object.entries(m).map(([n, x]) => h('div', { class: 'sce-row' }, h('span', { class: 'sce-chip' }, n), h('span', {}, '→'),
          vars ? bindSelect(x, vars, (y) => set({ ...m, [n]: y })) : bindInput(many ? (Array.isArray(x) ? x : []).join(', ') : x, (y) => set({ ...m, [n]: to(y) }), { cls: 'sce-w-l', ph: many ? '쉼표로 나눠 적어요' : '' }),
          drop(() => { const next = { ...m }; delete next[n]; set(next); }))), adder(names, Object.keys(m), (n) => set({ ...m, [n]: many ? [] : vars ? vars[0]?.[0] ?? '' : n })));
      }
      case 'words': {
        const m = isObj(v) ? v : {};
        return h('div', { class: 'sce-ff-rows' }, ...Object.entries(m).map(([n, x]) => wordRow(m, n, x, set, path)), adder(namesFor(sec, c.k, o), Object.keys(m), (n) => set({ ...m, [n]: n })));
      }
      case 'members': {
        const list = listOf(), as = (n, w) => (w.trim() ? { name: n, when: w.trim() } : n);
        return h('div', { class: 'sce-ff-rows' }, ...list.map((m, i) => { const n = m?.name ?? m, w = m?.when ?? '';
          return h('div', { class: 'sce-row' }, bindInput(n, (x) => set(list.map((y, j) => (j === i ? as(x.trim(), w) : y))), { cls: 'sce-w-m', ph: '이름' }), bindInput(w, (x) => set(list.map((y, j) => (j === i ? as(n, x) : y))), { cls: 'sce-w-l', ph: '있는 조건 (비우면 늘)' }), drop(() => set(list.filter((_, j) => j !== i)))); }),
        mini('+ 사람', () => set([...list, '이름'])));
      }
      case 'effects': { const list = listOf(); return effectsBox(list, own(list)); }
      case 'rows': {
        if (c.single && isObj(v)) return form(c.of, sub(cell, c.k), path);
        const list = listOf();
        return rowsBox(c.of, list, path, { ...own(list), label: c.label, shorthand: c.shorthand });
      }
      case 'map': {
        const m = isObj(v) ? v : {}, names = namesFor(sec, c.k, o), nameOf = (n) => (c.k === 'actionInfo' ? (S().actions || []).find((a) => a.id === n)?.label || n : n);
        return h('div', { class: 'sce-ff-rows' }, ...Object.entries(m).map(([n, x]) => fold(`${path}.${n}`, nameOf(n) + (names && !names.includes(n) ? ' (지금은 없는 이름)' : ''), titleOf({ text: x?.note || x?.title || x?.voice || '' }).replace('(빈 줄)', ''), () => form(c.of, { get: () => cell.get()?.[c.k]?.[n], make: () => { const p = cell.make(); if (!isObj(p[c.k])) p[c.k] = {}; if (!isObj(p[c.k][n])) p[c.k][n] = {}; return p[c.k][n]; }, prune() {} }, `${path}.${n}`),   // 칸을 다 비워도 이름은 남는다 — 지우기는 ✕로
          [drop(() => { const next = { ...m }; delete next[n]; forget(`${path}.${n}`); set(next); }, '이 이름 지우기')])),
        adder(names, Object.keys(m), (n) => { const p = cell.make(); if (!isObj(p[c.k])) p[c.k] = {}; p[c.k][n] = {}; opened.add(`${path}.${n}`); rerender(); }));
      }
      case 'obj': return fold(path, c.label, isObj(v) ? '' : '아직 안 씀', () => form(c.of, sub(cell, c.k), path));
      default: return h('span', { class: 'sce-hint' }, `${c.kind} — JSON에서 고쳐요`);
    }
  }

  /** 이름 → 낱말. 배열이면 상태마다 다른 낱말 (vn.bg.places v1.32.0) */
  function wordRow(m, n, x, set, path) {
    const del = drop(() => { const next = { ...m }; delete next[n]; set(next); });
    if (!Array.isArray(x)) return h('div', { class: 'sce-row' }, h('span', { class: 'sce-chip' }, n), h('span', {}, '→'), bindInput(x, (y) => set({ ...m, [n]: y.trim() }), { cls: 'sce-w-m', ph: '예: dock' }),
      mini('상태마다 다르게', () => { opened.add(`${path}.${n}`); set({ ...m, [n]: [{ word: x, when: 'true' }] }); }), del);
    return wordFold(m, n, x, set, path, del);
  }
  const wordFold = (m, n, list, set, path, del) => fold(`${path}.${n}`, `${n} → ${list.map((t) => t?.word).join(' · ')}`, '위에서부터 처음 맞는 낱말', () => rowsBox('vn.word', list, `${path}.${n}`, { label: '낱말', detach: () => { const next = { ...m }; delete next[n]; set(next); } }), del ? [del] : []);

  /** 절 하나의 칸들. only · skip으로 골라 그린다 */
  function form(sec, cell, path, { only, skip } = {}) {
    const box = h('div', { class: 'sce-ff' }), apps = S().party?.nav === 'apps';
    let grid = null;
    for (const c of FIELDS[sec].f) {
      if (c.inner || c.short || (only && !only.includes(c.k)) || (skip && skip.includes(c.k)) || (c.only === 'apps' && !apps)) continue;
      const at = `${path}.${c.k}`, el = control(sec, c, cell, at), self = c.kind === 'obj' || (c.kind === 'bool' && !(c.inherit && sec === 'map.sheet'));
      const wrap = h(['obj', 'rows', 'map', 'dict', 'dictNames', 'words', 'members', 'effects', 'vars', 'actions', 'weekdays', 'bool', 'range'].includes(c.kind) ? 'div' : 'label',
        { class: `sce-board-field sce-ff-cell${WIDE.has(c.kind) ? ' is-wide' : ''}${self ? ' is-self' : ''}`, 'data-field': `${sec}.${c.k}`, 'data-sce-validation-path': at }, self ? null : h('span', {}, c.need ? `${c.label} *` : c.label), el, pathHint(c));
      if (WIDE.has(c.kind)) { grid = null; box.appendChild(wrap); } else { if (!grid) box.appendChild(grid = h('div', { class: 'sce-board-field-grid' })); grid.appendChild(wrap); }
    }
    return box;
  }
  // 전용 편집기 밑에서 쓰는 전체 칸 목록. 꺼 둔 기능은 만들지 않고 펼칠 때만 그린다.
  function catalog(tab) {
    const s = S(), out = [];
    for (const [sec, spec] of Object.entries(FIELDS)) {
      if (spec.tab !== tab) continue;
      const v = s[sec], path = '$.' + sec;
      if (Array.isArray(v) ? !spec.shape || !v.length : !isObj(v) || spec.shape === 'rows') continue;
      out.push(fold(path, spec.title + ' · 칸별 편집', sec, () => Array.isArray(v)
        ? rowsBox(sec, v, path, { label: spec.title, detach: () => { delete s[sec]; } })
        : form(sec, root(v), path)));
    }
    return out;
  }
  return { form, catalog, root, sub, fold, wordFold, open: (k) => opened.add(k) };
}

const FORM_CSS = `
.sce .sce-ff { display:grid; gap:10px; min-width:0; }
.sce .sce-ff-cell { grid-template-rows:auto auto auto; align-content:start; }
.sce .sce-ff-cell > small { min-height:0; }
.sce .sce-ff-cell.is-self { align-content:center; }
.sce .sce-ff-cell.is-self > .sce-chip { justify-self:start; min-height:0; height:auto; padding:7px 12px; }
.sce .sce-ff-cell > .sce-row { margin:0; }
.sce .sce-ff-rows { display:grid; gap:6px; min-width:0; }
.sce .sce-ff-rows > .sce-row { margin:0; }
.sce .sce-ff-fold { border:1px solid var(--sce-line); border-radius:8px; min-width:0; }
.sce .sce-ff-fold > summary { display:flex; align-items:center; gap:10px; padding:8px 12px; cursor:pointer; min-width:0; }
.sce .sce-ff-title { flex:0 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--sce-text-strong); font-size:12.5px; font-weight:680; }
.sce .sce-ff-note { flex:1 1 0; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--sce-muted); font-size:11px; text-align:right; }
.sce .sce-ff-body { display:grid; gap:10px; padding:4px 12px 12px; border-top:1px solid var(--sce-line); }
.sce .sce-tabprev { position:relative; height:430px; margin-top:10px; }
.sce .sce-tabprev > * { pointer-events:none; }
`.trim();

module.exports = { makeForms, FORM_CSS, root, sub };
