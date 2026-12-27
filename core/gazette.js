// 📰 주간 신문 (v1.74.0) — 정해 둔 요일마다 한 호씩 나오는 작은 신문. 규칙 · 상태 · 프롬프트. 그림은 gazetteview.js. 설계: docs/plans/2026-12-27-주간-신문.md
//
//   · **옵트인** — gazette.on === true일 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다.
//   · 표(시세 · 날씨 · 이번 주)는 시스템이 그날 값으로 찍고, 글만 보조 AI가 쓴다. 호출은 안 는다 — 그 주 첫 답의 보조 호출에 한 번 얹는다.
//   · 발행(press)과 글(fill)이 따로다. 글이 아직이어도 신문은 와 있고 표는 읽힌다. 못 받았으면 다음 답에서 한 번 더, 그다음은 앱의 [지금 받아 보기].
//   · 사실(facts)은 발행하는 순간의 값으로 굳는다 — 늦게 써도 그날 신문이다.
//   · 본편에는 1면 제목과 첫 문장만 간다. 인물들이 신문 이야기를 할 수 있을 만큼만.
//
// 스키마:
//   gazette: { on, name(제호), motto?, by?(발행처), day('월' — 나오는 요일. 시간 체계가 있어야) 또는 key(식 — 값이 바뀔 때마다 새 호), when?(받아 보는가 — 식. 안 적으면 늘),
//     desk?(편집국 지침 — 말투 · 무엇을 다루나), facts?: [글](이번 호에 쓸 수 있는 사실. 빈 줄은 빠진다), topics?: [글](호마다 둘씩 돌아가며 AI에게),
//     columns?: [{ title, ask, every? }](every는 늘 실리고, 나머지는 호마다 하나씩 돌아간다), briefs?: 3(작은 기사 수), ads?: 2(쪽광고 수),
//     photos?: [{ name, img, when? }](1면 사진 후보 — AI는 이름만 고른다), boards?: [{ title, look?: 'strip', when?, rows: [{ label, value, note?, tone?, when? }] }],
//     keep?: 6(모아 둘 호 수), tell?: true(본편에 1면을 알린다) }
//   state.gazette = { last(마지막에 낸 호의 열쇠), seen(읽은 호), issues: [{ no, key, date, boards, photo?, lead?, briefs?, cols?, ads?, ask?(글을 받을 때까지), wait?, tries? }] }

const { evaluate, truthy } = require('./expr');
const { timeConfig, calendarOf, formatDate, startOf, EPOCH_KEY, MIN_PER_DAY, DEFAULT_DATE_FMT } = require('./time');

const CAPS = { KEEP: 6, KEEP_MAX: 12, FACTS: 16, FACT: 160, TOPICS: 2, BRIEFS: 3, ADS: 2, BOARDS: 5, ROWS: 9, PHOTOS: 40, TRIES: 2, HEAD: 40, SUB: 70, BODY: 700, BRIEF: 200, COL: 360, AD: 80, CAPTION: 60 };
const TONES = ['up', 'down'], DAWN = 5;   // 신문은 새벽에 온다 — 자정을 넘겨 깨어 있어도 아직 어제 신문

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const listOf = (x) => (Array.isArray(x) ? x : []);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다
const whole = (n, lo, hi, other) => (Number.isInteger(n) && n >= lo && n <= hi ? n : other);

/** 설정 — 꺼져 있거나 언제 나오는지(day · key)를 모르면 null */
function gazetteConfig(schema) {
  const s = schema?.gazette;
  if (!isObj(s) || s.on !== true) return null;
  const time = timeConfig(schema), day = filled(s.day) && time ? time.weekdays.indexOf(s.day.trim()) : -1;
  if (day < 0 && !filled(s.key)) return null;
  const cols = listOf(s.columns).filter((c) => isObj(c) && filled(c.title) && filled(c.ask));
  return {
    name: filled(s.name) ? s.name.trim() : '주간 신문', motto: s.motto || '', by: s.by || '', time, day, key: day < 0 ? s.key : null, when: filled(s.when) ? s.when : null,
    desk: filled(s.desk) ? s.desk.trim() : '', facts: listOf(s.facts).filter(filled), topics: listOf(s.topics).filter(filled), always: cols.filter((c) => c.every === true), turns: cols.filter((c) => c.every !== true),
    briefs: whole(s.briefs, 0, 5, CAPS.BRIEFS), ads: whole(s.ads, 0, 4, CAPS.ADS), photos: listOf(s.photos).filter((p) => isObj(p) && filled(p.name) && filled(p.img)),
    boards: listOf(s.boards).filter((b) => isObj(b) && Array.isArray(b.rows)).slice(0, CAPS.BOARDS), keep: whole(s.keep, 1, CAPS.KEEP_MAX, CAPS.KEEP), tell: s.tell !== false,
  };
}

function reader(schema, state) {
  let lk = null;
  const look = () => (lk ??= E().makeLookup(schema, state.vars)), cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return {
    yes: (x) => { try { return truthy(evaluate(String(x), look(), null)); } catch (e) { E().failLine(state, '주간 신문', e); return false; } },
    val: (x) => { try { return String(evaluate(String(x), look(), null)); } catch (e) { E().failLine(state, '주간 신문', e); return ''; } },
    say: (t, n = 60) => (filled(t) ? cut(String(E().renderTemplate(t, look())).replace(/\s+/g, ' ').trim(), n) : ''),
  };
}

/** 켠 봇에만 자리를 만든다 */
function ensureGazette(schema, state) {
  const cfg = gazetteConfig(schema);
  if (!cfg) return null;
  const G = isObj(state.gazette) ? state.gazette : (state.gazette = { seen: 0, ...(cfg.key ? { last: reader(schema, state).val(cfg.key) } : {}) });   // key로 내는 봇은 켠 순간의 값에서 시작한다
  if (!Array.isArray(G.issues)) G.issues = [];
  return G;
}

/** 지금 나와 있어야 하는 호 — { key, no, date }. 아직 첫 호가 나올 때가 아니면 null */
function dueOf(cfg, state, rd, G) {
  if (cfg.key) { const key = rd.val(cfg.key); return key === '' ? null : { key, no: (G.issues.at(-1)?.no || 0) + 1, date: cfg.time ? dateOf(cfg, Number(state.vars[EPOCH_KEY] ?? cfg.time.startEpoch)) : '' }; }
  const now = Number(state.vars[EPOCH_KEY] ?? cfg.time.startEpoch), cal = calendarOf(now, cfg.time.calendar), dayNo = (e) => Math.floor(e / MIN_PER_DAY);
  let back = (cal.wd - cfg.day + 7) % 7;
  if (back === 0 && cal.h < DAWN) back = 7;
  const at = dayNo(now) - back, from = dayNo(startOf(cfg.time, state.vars));
  return at > from ? { key: String(at), no: Math.ceil((at - from) / 7), date: dateOf(cfg, at * MIN_PER_DAY) } : null;   // 시작하기 전의 신문은 없다
}
function dateOf(cfg, epoch) {
  const t = cfg.time, cal = calendarOf(epoch, t.calendar), wd = t.weekdays[cal.wd];
  return `${formatDate(t.dateFmt === DEFAULT_DATE_FMT ? 'YYYY년 M월 D일' : t.dateFmt, cal)} ${wd.length === 1 ? `${wd}요일` : wd}`;
}

/** 표 — 그 순간의 값으로. 빈 줄은 안 싣는다 */
function boardsNow(cfg, rd) {
  return cfg.boards.filter((b) => !filled(b.when) || rd.yes(b.when)).map((b) => ({
    t: rd.say(b.title, 24), ...(b.look === 'strip' ? { s: 1 } : {}),
    r: b.rows.filter((r) => isObj(r) && (!filled(r.when) || rd.yes(r.when))).map((r) => { const tone = rd.say(r.tone, 8); return [rd.say(r.label, 40), rd.say(r.value, 60), rd.say(r.note, 40), TONES.includes(tone) ? tone : '']; }).filter((r) => r[0] || r[1]).slice(0, CAPS.ROWS),
  })).filter((b) => b.r.length);
}
/** 돌아가며 고르기 — 굴리지 않는다. 난수를 먹으면 다른 굴림이 밀리고, 차례로 도는 편이 안 겹친다 */
const turn = (list, no, n = 1) => (list.length <= n ? [...list] : Array.from({ length: n }, (_, i) => list[(no * n + i) % list.length]));

/** 새 호를 낸다 — 전송 · 응답 · 화면 조작의 끝마다 부른다. 반환: 새로 낸 호 또는 null */
function press(schema, state) {
  const cfg = gazetteConfig(schema), G = cfg && ensureGazette(schema, state);
  if (!G) return null;
  const rd = reader(schema, state), due = dueOf(cfg, state, rd, G);
  if (!due || due.key === G.last || (cfg.when && !rd.yes(cfg.when))) return null;
  G.last = due.key;
  for (const old of G.issues) if (old.wait) { delete old.wait; delete old.ask; delete old.tries; }   // 끝내 못 받은 지난 호는 표만 남는다
  const cols = [...cfg.always, ...turn(cfg.turns, due.no)];
  const issue = {
    no: due.no, key: due.key, date: due.date, boards: boardsNow(cfg, rd), wait: 1, tries: 0,
    ask: { facts: cfg.facts.map((f) => rd.say(f, CAPS.FACT)).filter(Boolean).slice(0, CAPS.FACTS), topics: turn(cfg.topics, due.no, CAPS.TOPICS).map((t) => rd.say(t, 80)), cols: cols.map((c) => [rd.say(c.title, 20), rd.say(c.ask, 200)]), photos: cfg.photos.filter((p) => !filled(p.when) || rd.yes(p.when)).map((p) => p.name.trim()).slice(0, CAPS.PHOTOS) },
  };
  G.issues = [...G.issues.filter((x) => x.no !== issue.no), issue].slice(-cfg.keep);
  return issue;
}

const lastOf = (state) => state?.gazette?.issues?.at?.(-1) || null;
/** 아직 글을 기다리는 호 */
const waitingOf = (state) => { const it = lastOf(state); return it?.wait ? it : null; };

// ── 글 ──
const clean = (x, n) => { const s = String(x ?? '').replace(/<[^<>]*>/g, '').replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim(); return s.length > n ? `${s.slice(0, n - 1).replace(/[^.!?…"”’]*$/, '') || s.slice(0, n - 1)}`.trim() : s; };
const piece = (x, n) => { if (!isObj(x)) return null; const t = clean(x.title ?? x.head ?? x.headline, CAPS.HEAD), b = clean(x.body ?? x.text, n); return b || t ? { t, b } : null; };

/** 받은 글을 그 호에 싣는다. 1면이 없으면 안 받은 것으로 친다. 반환: 실었나 */
function fill(schema, state, raw) {
  const cfg = gazetteConfig(schema), it = cfg && waitingOf(state), x = isObj(raw?.gazette) ? raw.gazette : raw;
  if (!it || !isObj(x)) return false;
  const lead = piece(x.lead ?? x.front, CAPS.BODY);
  if (!lead?.t || !lead.b) return false;
  const src = x.lead ?? x.front, sub = clean(src.sub ?? src.subtitle, CAPS.SUB), want = clean(src.photo, 40), photo = (it.ask?.photos || []).includes(want) ? cfg.photos.find((p) => p.name.trim() === want && (!filled(p.when) || reader(schema, state).yes(p.when))) || cfg.photos.find((p) => p.name.trim() === want) : null, cap = clean(src.caption, CAPS.CAPTION);
  it.lead = { ...lead, ...(sub ? { s: sub } : {}) };
  if (photo) it.photo = { n: want, i: photo.img.trim(), ...(cap ? { c: cap } : {}) };
  const briefs = listOf(x.briefs).map((b) => piece(b, CAPS.BRIEF)).filter((b) => b?.b).slice(0, cfg.briefs);
  if (briefs.length) it.briefs = briefs;
  const named = listOf(x.columns), cols = (it.ask?.cols || []).map(([k], i) => { const c = piece(named.find((y) => isObj(y) && clean(y.name, 20) === k) ?? named[i], CAPS.COL); return c?.b ? { k, ...c } : null; }).filter(Boolean);
  if (cols.length) it.cols = cols;
  const ads = listOf(x.ads).map((a) => clean(isObj(a) ? a.text ?? a.body : a, CAPS.AD)).filter(Boolean).slice(0, cfg.ads);
  if (ads.length) it.ads = ads;
  delete it.wait; delete it.ask; delete it.tries;
  return true;
}
/** 응답 단계 — 이번 보조 답에 실려 온 글을 거둔다. 안 왔으면 한 번 샌다 */
function take(schema, state, raw) {
  const it = waitingOf(state);
  if (it && !fill(schema, state, raw)) it.tries = (it.tries || 0) + 1;
}

// ── 프롬프트 ──
function rulesOf(cfg, state, it) {
  const A = it.ask || {}, before = (state.gazette?.issues || []).filter((x) => x.lead && x !== it).slice(-2);
  return [
    `- ${cfg.name} ${it.no}호 (${it.date || '이번 호'})의 글을 쓴다. 이야기 속 작은 신문이고, 읽는 사람은 이 세계의 주민이다.`,
    cfg.desk ? `- 편집국: ${cfg.desk}` : null,
    A.facts?.length ? '- 이번 호에 쓸 수 있는 사실 (고친 숫자나 다른 결과를 쓰지 마라):' : null, ...(A.facts || []).map((f) => `  · ${f}`),
    A.topics?.length ? `- 이번 호에 다뤄 볼 거리: ${A.topics.join(' / ')}` : null,
    ...(before.length ? ['- 지난 호에 실린 것 — 되풀이하지 마라. 하나쯤은 뒷이야기로 이어도 좋다:', ...before.map((x) => `  · ${x.no}호 「${x.lead.t}」${(x.briefs || []).map((b) => ` · 「${b.t}」`).join('')}`)] : []),
    '- 소소한 일(잃어버린 물건, 말다툼, 자랑, 소문, 오늘의 솜씨)은 지어내도 된다. 큰 사고 · 죽음 · 새 시설 · 새 규칙은 위 사실에 없으면 쓰지 마라. 주인공 쪽의 속사정이나 사생활, 돈 · 재고 · 몸 상태를 바꾸는 일도 쓰지 마라.',
    it.boards?.length ? '- 아래 표는 신문에 따로 찍힌다. 기사에서는 숫자를 줄줄이 옮기지 말고 뜻을 풀어라. 표에 없는 값은 지어내지 마라:' : null, ...(it.boards || []).map((b) => `  · ${b.t ? `${b.t} — ` : ''}${b.r.map((r) => r.slice(0, 3).filter(Boolean).join(' ')).join(' / ')}`),
    `- lead = 1면. 한 가지 일만 골라 사람과 장면이 보이게 쓴다 — 위 사실을 한 기사에 몰아넣지 마라. 나머지는 작은 기사에 나눠 싣거나 뺀다. title 22자 안쪽, sub 40자 안쪽 한 줄, body 260~380자를 두세 문단(\\n으로 나눔)으로.${A.photos?.length ? ` photo는 이 가운데 하나를 그대로: ${A.photos.join(' · ')}. caption은 사진 아래 한 줄.` : ''}`,
    cfg.briefs ? `- briefs = 작은 기사 ${cfg.briefs}개: title 16자 안쪽, body 60~100자. 저마다 다른 일.` : null,
    A.cols?.length ? `- columns = 꼭지 ${A.cols.length}개, 이 차례대로. name은 꼭지 이름 그대로, title 20자 안쪽, body 120~180자:` : null, ...(A.cols || []).map(([k, ask]) => `  · "${k}" — ${ask}`),
    cfg.ads ? `- ads = 쪽광고 ${cfg.ads}개: 한 줄에 40자 안쪽. 삽니다 · 팝니다 · 찾습니다 · 알립니다.` : null,
    '- 문장은 「~다」로 맺는다(편지와 문답의 말은 그 사람 말투대로). 담담하게 쓰되 읽는 맛이 있게 — 누가 무엇을 했는지 하나라도 또렷하게 적고, 덕담이나 다짐으로 맺지 마라. 꾸미는 표시(*, #, 태그)는 쓰지 마라.',
  ].filter((x) => x != null);
}
const FORMAT = (cfg, it) => `"gazette": {"lead": {"title": "", "sub": "", "body": ""${it.ask?.photos?.length ? ', "photo": "", "caption": ""' : ''}}${cfg.briefs ? ', "briefs": [{"title": "", "body": ""}]' : ''}${it.ask?.cols?.length ? ', "columns": [{"name": "", "title": "", "body": ""}]' : ''}${cfg.ads ? ', "ads": [""]' : ''}}`;
const HEADING = '[주간 신문 원고]';

/** 턴 갱신 — 새 호가 글을 기다리는 답에서만 기존 보조 호출에 얹는다 */
function auxSpec(schema, state) {
  const cfg = gazetteConfig(schema), it = cfg && waitingOf(state);
  if (!it || (it.tries || 0) >= CAPS.TRIES) return '';
  return ['', `${HEADING} (필수 항목)`, '- 위의 일과 따로, 최상위 "gazette" 필드에 이번 호의 원고를 담아라. 이번 장면을 기사로 쓰지 마라.', ...rulesOf(cfg, state, it), `- 형식: ${FORMAT(cfg, it)}`].join('\n');
}
/** [지금 받아 보기] — 원고만 따로 부른다 */
function askPrompt(schema, state) {
  const cfg = gazetteConfig(schema), it = cfg && waitingOf(state);
  return it ? ['너는 이야기 속 작은 신문의 편집국이다. 이번 호의 원고만 JSON으로 출력하라.', '', ...rulesOf(cfg, state, it), '', `출력 형식: {${FORMAT(cfg, it)}}`].join('\n') : null;
}
function parseAsk(text, extract) { const o = extract(text, 'gazette') || extract(text, 'lead'); return isObj(o?.gazette) ? o.gazette : isObj(o?.lead) ? o : null; }

/** 본편에 — 이번 주 신문이 온 것과 1면. 지난 신문은 안 싣는다 */
function mainLine(schema, state) {
  const cfg = gazetteConfig(schema), it = cfg?.tell ? lastOf(state) : null;
  if (!it || dueOf(cfg, state, reader(schema, state), state.gazette)?.key !== it.key) return null;
  if (!it.lead) return it.wait && !it.tries ? `[신문] 오늘 아침 「${cfg.name}」 새 호가 왔다. 아직 아무도 안 펼쳤다 — 기사 내용을 지어내지 마라.` : null;
  const first = it.lead.b.split('\n')[0], one = (/^.{1,110}?[.!?…](?=\s|$)/.exec(first) || [first.slice(0, 110)])[0];
  return `[신문] 이번 주 「${cfg.name}」 1면 「${it.lead.t}」 — ${one}${it.briefs?.length ? ` 그 밖에 ${it.briefs.map((b) => `「${b.t}」`).join(' · ')}.` : ''} 다들 읽었다. 말에 섞어도 좋지만 늘 꺼낼 것은 없다.`;
}

// ── 화면에 줄 값 ──
/** 안 읽은 새 호가 있나 — 앱의 빨간 숫자 */
const unread = (state) => { const it = lastOf(state); return it && it.no > (state.gazette.seen || 0) ? 1 : 0; };
/** 앱 아래의 한 줄 */
const lastLine = (schema, state) => { const it = lastOf(state), cfg = gazetteConfig(schema); return !cfg ? '' : !it ? cfg.name : `${it.no}호${it.lead ? ` — ${it.lead.t}` : ''}`; };
/** 펼쳤다 — 글이 실린 호만 읽은 것으로 친다. 반환: 바뀌었나 */
function markRead(state) { const it = lastOf(state); if (!it?.lead || !unread(state)) return false; state.gazette.seen = it.no; return true; }

/** 앱에 그릴 것. no = 고른 호(없으면 새 호) */
function gazetteView(schema, state, no = null) {
  const cfg = gazetteConfig(schema);
  if (!cfg) return null;
  const G = state.gazette || { issues: [] }, rd = reader(schema, state), all = G.issues || [], at = all.findIndex((x) => x.no === no), i = at < 0 ? all.length - 1 : at;
  return { name: cfg.name, motto: rd.say(cfg.motto, 60), by: rd.say(cfg.by, 60), on: !cfg.when || rd.yes(cfg.when), fresh: !!unread(state), issue: all[i] || null, prev: all[i - 1]?.no ?? null, next: all[i + 1]?.no ?? null, last: i === all.length - 1, day: cfg.day >= 0 ? cfg.time.weekdays[cfg.day] : '' };
}

/** 편집기 미리 보기 — 표와 이름은 처음 값으로, 글은 보기로 */
function sampleView(schema) {
  const state = E().initState(schema), cfg = gazetteConfig(schema);
  if (!cfg) return null;
  const rd = reader(schema, state), pic = cfg.photos[0], text = '여기에 보조 AI가 쓴 기사가 실려요. 편집국 지침과 이번 호의 사실, 다뤄 볼 거리를 보고 써요.';
  const col = (c) => ({ k: rd.say(c.title, 20), t: '꼭지의 제목', b: rd.say(c.ask, 200) });
  const issue = { no: 1, date: cfg.time ? dateOf(cfg, cfg.time.startEpoch) : '', boards: boardsNow(cfg, rd), lead: { t: '1면 기사의 제목이 이렇게 크게 실린다', s: '제목 아래의 한 줄', b: `${text}\n${text}\n${text}` }, ...(pic ? { photo: { n: pic.name, i: pic.img, c: `${pic.name} — 사진 아래의 한 줄` } } : {}),
    briefs: Array.from({ length: cfg.briefs }, (_, i) => ({ t: `작은 기사 ${i + 1}`, b: '이웃의 소소한 일이 두세 줄로 실려요.' })), cols: [...cfg.always, ...cfg.turns.slice(0, 1)].map(col), ads: Array.from({ length: cfg.ads }, () => '찾습니다 — 쪽광고 한 줄') };
  return { name: cfg.name, motto: rd.say(cfg.motto, 60), by: rd.say(cfg.by, 60), on: true, issue, prev: null, next: null, last: true, day: cfg.day >= 0 ? cfg.time.weekdays[cfg.day] : '' };
}

// ── 검증 · 변수 쓰임 ──
function validateGazette(schema, { allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const s = schema.gazette, P = '$.gazette';
  if (s == null) return;
  if (!isObj(s)) { err(P, '주간 신문(gazette)은 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  const expr = (x, at) => { if (x == null) return; if (!filled(x)) err(at, '조건식 글이어야 해요'); else checkExpr(x, at, allIds, err, { allowRand: false }); };
  const text = (x, at) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 해요'); else checkTemplateRefs(x, at, allIds, err); };
  const rows = (x, at, what, fn) => { if (x == null) return; if (!Array.isArray(x)) err(at, `${what} 배열이어야 해요`); else x.forEach((v, i) => fn(v, `${at}[${i}]`)); };
  const time = timeConfig(schema);
  if (s.day != null && s.key != null) warn(`${P}.key`, 'day(요일)를 적으면 key는 안 읽어요');
  if (s.day != null) { if (!time) err(`${P}.day`, '요일마다 내려면 시간 체계(time)가 있어야 해요 — 없는 봇은 key를 쓰세요'); else if (!time.weekdays.includes(s.day)) err(`${P}.day`, `요일은 ${time.weekdays.join(' · ')} 가운데 하나예요`); }
  else if (!filled(s.key)) err(P, '언제 나오는지 적어야 해요 — day(요일)나 key(값이 바뀔 때마다)');
  expr(s.key, `${P}.key`); expr(s.when, `${P}.when`);
  for (const k of ['name', 'motto', 'by']) text(s[k], `${P}.${k}`);
  if (s.desk != null && typeof s.desk !== 'string') err(`${P}.desk`, '문자열이어야 해요');
  rows(s.facts, `${P}.facts`, '글', text); rows(s.topics, `${P}.topics`, '글', text);
  rows(s.columns, `${P}.columns`, '꼭지', (c, at) => { if (!isObj(c) || !filled(c.title) || !filled(c.ask)) { err(at, '꼭지에는 title(이름)과 ask(무엇을 쓸지)가 있어야 해요'); return; } text(c.title, `${at}.title`); text(c.ask, `${at}.ask`); if (c.every != null && typeof c.every !== 'boolean') err(`${at}.every`, 'every는 true/false예요'); });
  rows(s.photos, `${P}.photos`, '사진', (p, at) => { if (!isObj(p) || !filled(p.name) || !filled(p.img)) { err(at, '사진에는 name(AI가 고를 이름)과 img(에셋 이름)가 있어야 해요'); return; } expr(p.when, `${at}.when`); });
  rows(s.boards, `${P}.boards`, '표', (b, at) => {
    if (!isObj(b)) { err(at, '표는 { title, rows }예요'); return; }
    text(b.title, `${at}.title`); expr(b.when, `${at}.when`);
    if (b.look != null && !['table', 'strip'].includes(b.look)) err(`${at}.look`, "look은 'table'(줄마다) · 'strip'(옆으로 늘어선 칸)");
    if (!Array.isArray(b.rows) || !b.rows.length) err(`${at}.rows`, '표에 줄이 하나는 있어야 해요');
    else b.rows.forEach((r, j) => { if (!isObj(r)) err(`${at}.rows[${j}]`, '줄은 { label, value }예요'); else { for (const k of ['label', 'value', 'note', 'tone']) text(r[k], `${at}.rows[${j}].${k}`); expr(r.when, `${at}.rows[${j}].when`); } });
  });
  for (const [k, lo, hi] of [['briefs', 0, 5], ['ads', 0, 4], ['keep', 1, CAPS.KEEP_MAX]]) if (s[k] != null && whole(s[k], lo, hi, null) == null) err(`${P}.${k}`, `${k}는 ${lo}~${hi}의 정수예요`);
  if (s.tell != null && typeof s.tell !== 'boolean') err(`${P}.tell`, 'tell은 true/false예요');
  if (s.on === true && !filled(s.desk)) warn(P, '편집국 지침(desk)이 없어요 — 어떤 동네의 어떤 신문인지 한두 줄 적어 주세요');
  if (s.on === true && !(schema.party?.nav === 'apps' && listOf(schema.party.tabs).some((t) => t?.panel === 'gazette'))) warn(P, "신문을 펼칠 앱이 없어요 — 태블릿(party.nav: 'apps')의 tabs에 { \"id\": \"paper\", \"label\": \"신문\", \"icon\": \"📰\", \"panel\": \"gazette\" }를 두세요");
}
/** 이 절이 읽는 변수들 — 편집기의 쓰임 표시 · 지우기 전 확인 */
function gazetteRefs(S, { ex, tpl }) {
  if (!isObj(S)) return;
  ex(S.when, '받아 보는 조건'); ex(S.key, '새 호가 나오는 기준');
  for (const k of ['name', 'motto', 'by']) tpl(S[k], '제호');
  for (const f of listOf(S.facts)) tpl(f, '쓸 수 있는 사실');
  for (const f of listOf(S.topics)) tpl(f, '다뤄 볼 거리');
  for (const c of listOf(S.columns)) { tpl(c?.title, '꼭지'); tpl(c?.ask, '꼭지'); }
  for (const p of listOf(S.photos)) ex(p?.when, '사진');
  for (const b of listOf(S.boards)) { ex(b?.when, '표'); tpl(b?.title, '표'); for (const r of listOf(b?.rows)) { ex(r?.when, '표'); for (const k of ['label', 'value', 'note', 'tone']) tpl(r?.[k], '표'); } }
}

module.exports = { CAPS, HEADING, gazetteConfig, ensureGazette, dueOf, press, fill, take, waitingOf, auxSpec, askPrompt, parseAsk, mainLine, unread, lastLine, markRead, gazetteView, sampleView, validateGazette, gazetteRefs };
