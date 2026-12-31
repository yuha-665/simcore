// 변수와 효과가 있는 자리. 실행 순서와 분리해 편집기·개명·진단·되감기가 같이 걷는다.
// 필드 표 바깥의 기본 문법(패치 8절 등)은 여기서, 기능별 문법은 fields.js에서 기술한다.
const { referencedVars, renameVar, JOSA_RE } = require('./expr');
const { FIELDS, walk } = require('./fields');
const rows = a => Array.isArray(a) ? a : [];
const keys = o => o && typeof o === 'object' ? Object.keys(o) : [];

// renderTemplate과 같은 경계. CBS, 태그의 필터 인수, 조사, 따옴표 속 단어는 개명하지 않는다.
function mapTemplate(text, visit) {
  return text.replace(/\{([^{}]+)\}/g, (whole, inside, i) => {
    if (text[i - 1] === '{' && text[i + whole.length] === '}') return whole;
    const e = (JOSA_RE.exec(inside) || /^(.*?):tags(?::.+)?$/.exec(inside) || /^([\w]+):[^{}]*$/.exec(inside))?.[1] ?? inside;
    const out = visit(e);
    return out === undefined || out === e ? whole : '{' + out + inside.slice(e.length) + '}';
  });
}

function walkRefs(s, { field, effects, write, constants = false } = {}) {
  const at = (o, k, kind, where, what, writer, spec, prefix) => {
    const v = o?.[k];
    if (constants && kind === 'expr' && typeof v === 'number') return field(o, k, kind, where, what);
    if (typeof v !== 'string' || !v) return;
    if (writer && write) write(v, writer);
    if (field) field(o, k, kind, where, what, spec, prefix);
  };
  const cells = (o, kind, names, where, what) => {
    if (field) for (const k of names) at(o, k, kind, where, what);
  };
  const fx = (list, path, writer, where, what, full = true, requiresChange) => {
    if (!Array.isArray(list)) return;
    // 패널 전용 효과(set/expr)에는 체크포인트 명령이 없다.
    if (full && effects) effects(list, path);
    if (!field && !write) return;
    for (const f of list) {
      if (!f || typeof f !== 'object') continue;
      // 목표에 도달하고 나서야 생기는 보상은 그 목표를 처음 채우는 경로가 아니다.
      at(f, 'set', 'var', where, what, f.set === requiresChange ? null : writer);
      const expiryOnly = writer === 'onTurn' && f.add == null && f.remove == null;
      at(f, 'list', 'var', where, what, expiryOnly ? null : writer);
      cells(f, 'expr', ['expr', 'expire', 'gauge'], where, what);
      if (f.front != null) at(f, 'add', 'expr', where, what);
      if (f.sample != null) {
        cells(f, 'var', ['sample', 'exclude'], where, what);
        for (const k of ['into', 'leader']) at(f, k, 'var', where, what, writer);
        at(f, 'n', 'expr', where, what);
      }
    }
  };
  for (const v of rows(s.vars)) {
    at(v, 'quiet', 'expr', '변수', v?.id);
    if (write && v?.cmd) write(v.id, '명령');
  }
  for (const d of rows(s.derived)) at(d, 'expr', 'expr', '파생', d?.label ?? d?.id);
  const re = s.rules?.randomEvents;
  fx(s.rules?.onTurn, '$.rules.onTurn', 'onTurn', '정기 틱', 'onTurn');
  at(re, 'chancePerTurn', 'expr', '랜덤 이벤트', '발동 확률식');
  for (const g of [re?.gauge, ...rows(re?.streams)]) cells(g, 'expr', ['perDay','perTurn'], '랜덤 이벤트', g?.label || g?.id || '게이지 속도식');
  for (const [arr, path, writer, where] of [[s.rules?.events, '$.rules.events', '이벤트', '조건 이벤트'], [re?.table, '$.rules.randomEvents.table', '랜덤', '랜덤 이벤트']]) {
    rows(arr).forEach((e, i) => {
      const name = e?.id;
      cells(e, 'expr', ['when','weight'], where, name);
      cells(e, 'tpl', ['notify','omen','inject'], where, name);
      at(e, 'check', 'check', where, name);
      fx(e?.effects, path + '[' + i + '].effects', writer, where, name);
      rows(e?.choices).forEach((c, j) => {
        at(c, 'when', 'expr', where, name);
        at(c, 'check', 'check', where, name);
        cells(c, 'tpl', ['label','inject'], where, name);
        fx(c?.effects, path + '[' + i + '].choices[' + j + '].effects', '선택', where, name);
      });
    });
  }
  for (const d of rows(s.directives)) {
    at(d, 'when', 'expr', '지시문', d?.id);
    at(d, 'text', 'tpl', '지시문', d?.id);
  }
  rows(s.actions).forEach((a, i) => {
    const name = a?.label ?? a?.id;
    const action = (o, path) => {
      at(o, 'when', 'expr', '액션', name);
      at(o, 'check', 'check', '액션', name);
      cells(o, 'tpl', ['inject','notify'], '액션', name);
      fx(o?.effects, path + '.effects', '액션', '액션', name);
    };
    action(a, '$.actions[' + i + ']');
    rows(a?.detours).forEach((d, j) => action(d, '$.actions[' + i + '].detours[' + j + ']'));
  });
  rows(s.checks).forEach((c, i) => {
    const name = c?.label ?? c?.id, f = c?.fight, path = '$.checks[' + i + ']';
    cells(c, 'expr', ['roll','mod','vs'], '판정', name);
    rows(c?.grades).forEach((g, j) => {
      cells(g, 'expr', ['when','gain'], '판정', name);
      at(g, 'inject', 'tpl', '판정', name);
      fx(g?.effects, path + '.grades[' + j + '].effects', '판정', '판정', name);
    });
    if (!f) return;
    at(f, 'gauge', 'expr', '판정', name);
    at(f, 'reply', 'check', '판정', name);
    at(f, 'foe', 'tpl', '판정', name);
    at(f.lose, 'when', 'expr', '판정', name);
    for (const o of [f.win, f.lose]) at(o, 'inject', 'tpl', '판정', name);
    fx(f.win?.effects, path + '.fight.win.effects', '판정', '판정', name);
  });
  for (const a of rows(s.updater?.allow)) {
    at(a, 'id', 'var', 'AI 계약표', 'allow', 'AI');
    at(a, 'when', 'expr', 'AI 계약표 조건 잠금', a?.id);
    cells(a?.values, 'expr', keys(a?.values), 'AI 계약표 값 조건', a?.id);
    if (Array.isArray(a?.whenArmed)) cells(a.whenArmed, 'action', keys(a.whenArmed), 'AI 계약표', a.id);
    else at(a, 'whenArmed', 'action', 'AI 계약표', a?.id);
  }
  cells(s.promptState, 'tpl', ['template','eventPriority','checkGuide'], 'AI 상태요약', '상태 요약');
  for (const p of rows(s.setup?.presets)) for (const id of keys(p?.set)) {
    if (field) field([id], 0, 'var', '시작 프리셋', p.label ?? p.id);
    if (write) write(id, '새 시작');
  }
  const setup = s.setup?.ai;
  if (write && setup?.enabled && !Array.isArray(setup.vars)) for (const v of rows(s.vars)) if (v) write(v.id, '최초설정');
  for (const k of keys(setup?.vars)) at(setup.vars, k, 'var', '최초설정', 'AI', '최초설정');

  walk(s, (sec, o, path) => {
    const root = sec.split('.')[0], domain = FIELDS[root];
    const where = domain.area || domain.title;
    for (const c of FIELDS[sec].f) {
      if (!field && !(write && c.writer) && !(effects && c.checkpoints)) continue;
      const k = c.k, v = o[k];
      if (v == null) continue;
      const kind = c.ref || c.kind, writer = typeof c.writer === 'function' ? c.writer(o) : c.writer;
      const name = field && (o.name || o.label || o.title || o.id);
      const label = name && o.id && o.id !== name ? name + ' (' + o.id + ')' : name;
      const what = c.usage || FIELDS[sec].usage || (sec === root ? c.label : (label || FIELDS[sec].title) + ' · ' + c.label);
      if (kind === 'effects') fx(v, path + '.' + k, writer, where, what, !!c.checkpoints, c.requiresChange && o[c.requiresChange]);
      else if (kind === 'var') at(o, k, kind, where, what, writer);
      else if (kind === 'vars') for (const n of keys(v)) at(v, n, 'var', where, what, writer);
      else if (field && (kind === 'expr' || kind === 'calc')) {
        if (typeof v === 'object') cells(v, 'expr', keys(v), where, what);
        else at(o, k, 'expr', where, what, null, c, domain.prefix);
      } else if (field && (kind === 'tpl' || kind === 'html')) at(o, k, 'tpl', where, what, null, c, domain.prefix);
      else if (field && kind === 'tpls') for (const n of keys(v)) at(v, n, 'tpl', where, what, null, c, domain.prefix);
    }
  });
}

function eachUse(s, add) {
  walkRefs(s, { field(o, k, kind, where, what, spec, prefix) {
    const report = id => {
      if (spec?.locals?.includes(id)) return;
      add(prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id, where, what);
    };
    const expr = e => {
      let ids;
      try { ids = referencedVars(e); } catch { return; } // 잘못된 식은 검사기 몫
      ids.forEach(report);
    };
    if (kind === 'var') report(o[k]);
    if (kind === 'expr') expr(o[k]);
    if (kind === 'tpl') mapTemplate(o[k], expr);
  } });
}

function rename(s, namespace, from, to) {
  const change = e => renameVar(e, from, to);
  walkRefs(s, { field(o, k, kind) {
    if (kind === namespace && o[k] === from) o[k] = to;
    if (namespace !== 'var') return;
    if (kind === 'expr') o[k] = change(o[k]);
    if (kind === 'tpl') o[k] = mapTemplate(o[k], change);
  } });
}

// 예전 섹션별 헬퍼를 직접 부르는 쪽도 같은 칸 표를 쓴다.
function sectionRefs(root, value, { ex, tpl, set, id }) {
  walkRefs({ [root]: value }, { constants: true, field(o, k, kind, where, what, spec) {
    let v = o[k];
    if (kind === 'var') return (id || set)?.(v, what);
    if (spec?.locals) v = v.replace(/\{(\w+)\}/g, (m, word) => spec.locals.includes(word) ? '' : m);
    if (FIELDS[root].prefix && typeof v === 'string') v = v.replace(/\bwas_(?=\w)/g, '');
    if (kind === 'expr') ex?.(v, what);
    if (kind === 'tpl') tpl?.(v, what);
  } });
}

module.exports = { walkRefs, eachUse, rename, sectionRefs };
