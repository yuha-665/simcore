// 첫 화면과 게임 방법 (v1.50.0) — 새 채팅의 인사말 밑에서 고르고 시작하는 화면(statusUI.startTemplate · startText)과, 인물이 VN 무대에서
// 기능을 알려 주는 듀토리얼(vn.guide). 순수 모듈 — 상태를 바꾸지 않는다. 고르는 단추는 보통의 즉시 액션이고, 여기는 글과 검증만 맡는다.
// 설계: docs/design-바이오로이드-첫화면.md

const { evaluate, truthy } = require('./expr');

const filled = (x) => typeof x === 'string' && x.trim() !== '';
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

/** 지금 상태에서 보일 장면들 — 글이 있고 조건(when)이 참인 것만 */
function guidePages(schema, lookup) {
  if (schema?.vn?.on !== true || !Array.isArray(schema.vn.guide)) return [];
  const yes = (w) => { if (!filled(w)) return true; try { return truthy(evaluate(w, lookup, null)); } catch { return false; } };
  return schema.vn.guide.filter((p) => isObj(p) && filled(p.text) && yes(p.when));
}

/**
 * 장면들 → 메시지 꼴의 글. 그 뒤는 보통 메시지와 똑같이 vn.renderVnMessage가 그린다. fill = 자리표시자를 채우는 함수.
 * 마크다운을 안 타고 화면에 바로 들어가므로 문단은 여기서 <p>로 싼다. 한 장면 = 한 묶음이라 장면 안에는 빈 줄을 두지 않는다.
 */
function guideText(schema, lookup, fill) {
  const packs = schema.assets?.packs || [];
  const tag = (name) => {
    const hit = packs.find((p) => typeof p?.format === 'string' && p.format.includes('{name}') && (p.slots?.[0]?.values || []).includes(name.split(p.sep || '.')[0]));
    return (hit?.format || '<img="{name}">').replace('{name}', name);
  };
  return guidePages(schema, lookup).map((p) => [
    filled(p.cue) ? `⟦무대: ${fill(p.cue).trim()}⟧` : '',
    filled(p.img) ? tag(fill(p.img).trim()) : '',
    fill(p.text).split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${x}</p>`).join('\n'),
  ].filter(Boolean).join('\n\n')).join('\n\n');
}

/** 검증 — stream.validateStream이 부른다. validate.js에 안 두는 까닭: AI 규격서가 그 원문을 통째로 싣고, 128KB에 닿아 있다 (test-aischema) */
function validateStart(schema, { allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const ui = schema?.statusUI, refs = (s, at) => checkTemplateRefs(s.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/\{opens\}/g, ''), at, allIds, err);
  if (ui?.startTemplate != null) {
    if (typeof ui.startTemplate !== 'string') err('$.statusUI.startTemplate', 'startTemplate은 HTML 글이에요 — 새 채팅의 첫 화면');
    else {
      refs(ui.startTemplate, '$.statusUI.startTemplate');
      if (ui.startTemplate.trim() && ui.start !== true) warn('$.statusUI.startTemplate', '첫 화면을 적었는데 start가 꺼져 있어요 — statusUI.start를 true로 해야 보여요');
      const acts = new Map((schema.actions || []).map((a) => [a?.id, a]));
      for (const id of new Set([...ui.startTemplate.matchAll(/sim-hitact-([A-Za-z_]\w*)/g)].map((m) => m[1]))) {
        if (!acts.has(id)) err('$.statusUI.startTemplate', `첫 화면의 단추 '${id}'는 없는 액션 id예요`);
        else if (acts.get(id).instant !== true) warn('$.statusUI.startTemplate', `첫 화면의 단추 '${id}'는 즉시 처리(instant) 액션이어야 누르는 자리에서 바뀌어요`);
      }
      if (/sim-hitstart-guide/.test(ui.startTemplate) && !(schema.vn?.on === true && schema.vn.guide?.length)) warn('$.statusUI.startTemplate', '[게임 방법] 단추가 있는데 보여 줄 장면(vn.guide)이 없거나 VN 무대가 꺼져 있어요');
    }
  }
  if (ui?.startText != null) { if (typeof ui.startText !== 'string') err('$.statusUI.startText', 'startText는 글이에요 — [시작] 단추가 대신 보낼 첫 말'); else refs(ui.startText, '$.statusUI.startText'); }
  const g = schema?.vn?.guide;
  if (g == null) return;
  if (!Array.isArray(g)) { err('$.vn.guide', 'guide는 [{ when, img, cue, text }] 배열이에요 — 게임 방법 장면들'); return; }
  g.forEach((p, i) => {
    const at = `$.vn.guide[${i}]`;
    if (!isObj(p) || !filled(p.text)) { err(at, '장면마다 글(text)이 있어야 해요'); return; }
    for (const k of ['text', 'img', 'cue']) if (p[k] != null) { if (typeof p[k] !== 'string') err(`${at}.${k}`, `${k}는 글이에요`); else refs(p[k], `${at}.${k}`); }
    if (p.when != null) checkExpr(p.when, `${at}.when`, allIds, err, { allowRand: false });
  });
}

module.exports = { guidePages, guideText, validateStart };
