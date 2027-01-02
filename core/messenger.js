// 메신저 (v1.2.0) — 헌터 단말기형 1:1/단체 문자 (유저 제안: "헌터넷 소스를 살려서
// 연락처 교환한 상대와 문자를 주고받는 메신저").
//
// 보드(board.js) 인프라의 이식이지만 결정들이 다르다:
//   · 방은 **유저만 판다** (패널에서 연락처 골라서) — AI가 방을 만들거나 없애지 않는다
//   · 연락처 풀 = contactsVar(list 변수, 얼헌은 동료 명부 allies) — "파티를 맺을 정도면
//     연락처는 안다" (유저 결정: 별도 연락처 변수 없이 파티 축과 같이 움직인다)
//   · 선톡: 매턴 확률(시드 해시 — 리롤 안정) + 방별 쿨다운으로 상대가 먼저 문자를 보낼
//     수 있다 — 그 턴만 보조 요청에 얹힘 (평턴 비용 0)
//   · **핵심: 활성 방 하나만 메인 프롬프트에 실린다** (유저 설계). 비활성 방은 순수
//     패널 전용 대화 — 서사는 모른다. 토큰 문제를 구조로 풀었다.
//   · 패널 발신(답장 생성)은 채팅 턴 없는 전용 보조 호출 — 인격 컨텍스트(로어북 발췌
//     persona + notesVar 델타)를 실어야 "누구세요" 답장을 막는다 (품질 리스크의 본체)
//
// 스키마 (옵트인):
//   messenger: { contactsVar(필수), label?, icon?, notesVar?, firstChance?, cooldown?,
//                medium?('text'|'letter'), guide?, when?, css? }
//   · medium 'letter' (v1.13.2) — 단말기 문자가 아니라 편지. 보조에게 가는 말("문자 말투로 짧게"·"단말기")이
//     편지 말로 바뀌고 한 통 길이가 600자까지 는다. 아틀리에·베리디아처럼 폰이 없는 세계가 guide로
//     "단말기가 아니라 편지다"라고 덧칠하던 것 — 엔진 문장이 "문자 말투로 짧게"라고 먼저 말하니 서로 부딪혔다.
//
// 상태: state.msgr = { seq, active, rooms: [{ id, kind:'dm'|'group', name, members,
//   msgs: [{from('me'=주인공), body, time}], unread, lastIn }] } — 스냅샷에 실려
//   리롤과 함께 되감긴다 (⚠ 리롤하면 그 턴의 패널 대화도 되감김 — 보드와 같은 규약).

//
// 정해 둔 방 (v1.41.0, 옵트인 — 설계 docs/design-바이오로이드-톡방.md): rooms를 적으면 유저가 방을 파는 대신 봇이 정해 둔 방이
//   조건에 따라 열린다. contactsVar는 필요 없고, 태블릿 앱(tabs[].panel: 'messenger')에서만 쓴다. 같이 쓰는 칸:
//   rooms[{ id, label?, icon?, sub?, members:[이름 | { name, when }], notice?, when? }] · people{이름}{ voice, now, status, away{when,say}, onTalk[] }
//   notices[{ id, room, from?, when, key?, title?, text, go?, quiet? }] · context(답장 요청에 붙는 지금) · carry:'day'(오늘 나눈 방 하나를 자동으로 본편에)
//   상태에 더 붙는 것: room.key · room.hidden · room.at/ln(사람 말/아무 말의 차례) · msgr.n(차례표) · msgr.seen(알림마다 마지막 key) · msgr.talked(사람마다 마지막으로 대화한 날)
//   메시지에 더 붙는 것: d(날) · t(턴) · hm(시각) · sys(시스템이 쓴 알림) · title · go

const { stampNow } = require('./board');
const { evaluate, truthy } = require('./expr');
const { timeConfig, calendarOf, formatClock } = require('./time');
const E = () => require('./engine');   // 늦게 부른다 — 엔진이 이 모듈을 먼저 싣는다

const CAPS = {
  DM_MAX: 5, GROUP_MAX: 2, GROUP_MEMBERS: 4,     // 단체방 NPC 4 + 유저 = 파티 5인 캡
  MSGS_PER_ROOM: 60, MSG_LEN: 300, ROOM_NAME: 20,
  IN_PER_TURN: 3, INJECT_N: 10, INJECT_LEN: 120,
  LETTER_LEN: 600, LETTER_INJECT_N: 6, LETTER_INJECT_LEN: 240,   // medium 'letter' — 한 통이 길고 통수는 적다
  ROOMS: 40, ROOM_PEOPLE: 36, NOTICES: 256, VOICES: 4000, TITLE: 40, KEEP_ROOM: 40, KEEP_NOTICE: 20,   // 정해 둔 방 (v1.41.0)
};
const isLetter = (cfg) => cfg?.medium === 'letter';
/** 한 통 길이 상한 — 문자 300 / 편지 600 */
const msgLen = (cfg) => (isLetter(cfg) ? CAPS.LETTER_LEN : CAPS.MSG_LEN);
const DEFAULTS = { firstChance: 0.25, cooldown: 3 };

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

/** 정해 둔 방 표 (v1.41.0) — 사람은 이름만 적거나 { name, when } */
function roomDefs(m) {
  return (Array.isArray(m?.rooms) ? m.rooms : []).filter((r) => isObj(r) && typeof r.id === 'string' && r.id).map((r) => ({
    id: r.id, label: r.label ?? '', icon: r.icon ?? '', sub: r.sub ?? '', when: r.when ?? '', notice: r.notice === true,
    members: (Array.isArray(r.members) ? r.members : []).map((x) => (typeof x === 'string' ? { name: x, when: '' } : { name: x?.name, when: x?.when ?? '' })).filter((x) => typeof x.name === 'string' && x.name),
  }));
}

function msgrConfig(schema) {
  const m = schema?.messenger;
  if (!m || typeof m !== 'object') return null;
  const rooms = roomDefs(m);
  if (!rooms.length && (typeof m.contactsVar !== 'string' || !m.contactsVar)) return null;
  return {
    rooms, people: isObj(m.people) ? m.people : {}, notices: rooms.length && Array.isArray(m.notices) ? m.notices.filter((n) => isObj(n) && n.id) : [],
    context: typeof m.context === 'string' ? m.context : '', carry: m.carry === 'day',
    label: typeof m.label === 'string' && m.label.trim() ? m.label.trim() : '메신저',
    icon: typeof m.icon === 'string' && m.icon.trim() ? m.icon.trim() : '📱',
    contactsVar: rooms.length ? null : m.contactsVar,
    notesVar: typeof m.notesVar === 'string' && m.notesVar ? m.notesVar : null,
    firstChance: (typeof m.firstChance === 'number' && m.firstChance >= 0 && m.firstChance <= 1)
      ? m.firstChance : DEFAULTS.firstChance,
    firstGap: Number.isInteger(m.firstGap) && m.firstGap > 0 ? Math.min(60, m.firstGap) : 0,   // 어느 방에서든 톡이 오간 뒤 이만큼은 쉰다 (v1.67.0) — 가까운 사람이 여럿이어도 안 쏟아지게
    cooldown: Number.isInteger(m.cooldown) && m.cooldown >= 0 && m.cooldown <= 20
      ? m.cooldown : DEFAULTS.cooldown,
    medium: m.medium === 'letter' ? 'letter' : 'text',
    guide: typeof m.guide === 'string' ? m.guide : '',
    when: typeof m.when === 'string' ? m.when : '',
    css: typeof m.css === 'string' ? m.css : '',
  };
}

function initMsgr() { return { seq: 1, active: null, rooms: [] }; }

/** reconcile 시점에 부착 — 구세이브·스키마에 나중에 켠 경우 */
function ensureMsgr(state) {
  if (!state.msgr || typeof state.msgr !== 'object' || !Array.isArray(state.msgr.rooms)) {
    state.msgr = initMsgr();
  }
  if (typeof state.msgr.seq !== 'number' || !isFinite(state.msgr.seq)) {
    state.msgr.seq = 1 + state.msgr.rooms.reduce((m, r) => Math.max(m, r.id || 0), 0);
  }
  return state.msgr;
}

/** when 게이트 — 닫히면 선톡·발신이 멈춘다 (게이트 안 통신 두절). 열람은 항상 가능 */
function msgrOpen(cfg, schema, vars, makeLookup) {
  if (!cfg.when) return true;
  try { return truthy(evaluate(cfg.when, makeLookup(schema, vars), null)); }
  catch { return true; }
}

const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** 오간 글 — 줄바꿈은 쓴 대로 남긴다, 빈 줄은 하나까지 (v1.59.0). 입력칸은 "Shift+Enter 줄바꿈"이라면서 편지가 한 줄로 붙었다. 프롬프트에 싣는 자리(tail · mainLine)는 cut이 한 줄로 편다 */
const cutBody = (s, n) => String(s ?? '').split(/\r\n?|\n/).map((x) => x.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n).trimEnd();
/** 줄바꿈은 살리고 자른다 — 시스템 알림 */
const cutLines = (s, n) => String(s ?? '').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, n);

// ── 정해 둔 방 (v1.41.0) ─────────────────────────────────────
/** 지금 상태로 식과 글을 읽는 도구. 못 읽는 조건은 거짓으로 */
function reader(schema, state) {
  let lk = null;
  const look = () => (lk ??= E().makeLookup(schema, state.vars));
  return {
    yes: (when) => { if (!when) return true; try { return truthy(evaluate(when, look(), null)); } catch { return false; } },
    val: (expr) => { try { return evaluate(String(expr), look(), null); } catch { return null; } },
    say: (tpl) => (typeof tpl === 'string' && tpl ? String(E().renderTemplate(tpl, look())).trim() : ''),
    tie: (name) => require('./bond').tieOf(schema, state, name, (t) => String(E().renderTemplate(t, look())).trim()),   // 관계 단계 (v1.67.0)
  };
}
const appMode = (cfg) => !!cfg && (cfg.rooms.length > 0 || cfg.carry);

/** 지금이 며칠 · 몇 시인가. 시간 체계가 없으면 턴이 날을 대신한다 */
function stamp(schema, state) {
  const tc = timeConfig(schema), e = state?.vars?.time_epoch, t = state?.meta?.turn ?? 0;
  return tc && typeof e === 'number' ? { d: Math.floor(e / 1440), t, hm: formatClock('HH:mm', calendarOf(e, tc.calendar)) } : { d: t, t };
}
/** 오늘 한 말이거나, 지난 응답 뒤에 한 말(밤에 톡하고 바로 하루를 넘기면 전송 때는 이미 다음 날이다) */
const isFresh = (m, now) => m.d === now.d || m.t === now.t;

/** 방을 표에 맞춘다 — 열릴 방은 만들고, 닫힌 방은 숨기고(대화는 남긴다), 단체방은 지금 있는 사람만. 같은 상태면 늘 같은 결과 */
function syncRooms(schema, state) {
  const cfg = msgrConfig(schema), msgr = ensureMsgr(state);
  if (!cfg) return msgr;
  for (const r of msgr.rooms) if (r.key && !cfg.rooms.some((d) => d.id === r.key)) r.hidden = true;
  if (!cfg.rooms.length) return msgr;
  const { yes } = reader(schema, state);
  for (const def of cfg.rooms) {
    const members = def.members.filter((m) => yes(m.when)).map((m) => cut(m.name, CAPS.ROOM_NAME));
    const kind = def.notice ? 'notice' : def.members.length > 1 ? 'group' : 'dm';
    const open = yes(def.when) && (def.notice || members.length >= (kind === 'group' ? 2 : 1));
    let room = msgr.rooms.find((r) => r.key === def.id);
    if (!room) {
      if (!open) continue;
      msgr.rooms.push(room = { id: msgr.seq++, key: def.id, kind, name: '', members, msgs: [], unread: 0, lastIn: null });
    }
    if (!open) { room.hidden = true; continue; }
    delete room.hidden;
    Object.assign(room, { kind, members, name: cut(def.label, CAPS.ROOM_NAME) || members.join('·').slice(0, CAPS.ROOM_NAME) });
  }
  return msgr;
}

/** 답을 못 하는 사람이면 그 까닭, 아니면 null */
function awaySay(cfg, name, rd) {
  const a = cfg.people[name]?.away;
  return isObj(a) && a.when && rd.yes(a.when) ? rd.say(a.say) || '지금은 답할 수 없다' : null;
}
/** 방에서 지금 답할 수 있는 사람 · 없는 사람 */
function whoIsIn(cfg, room, rd) {
  const away = room.members.map((name) => ({ name, say: awaySay(cfg, name, rd) })).filter((x) => x.say);
  return { here: room.members.filter((m) => !away.some((a) => a.name === m)), away };
}

/** 유저가 이 방에 쓸 수 있나 → { ok, reason? , wait? }. wait = 보내지지만 지금은 답이 안 온다 */
function canSend(schema, state, roomId) {
  const cfg = msgrConfig(schema), room = state?.msgr?.rooms?.find((r) => r.id === roomId);
  if (!cfg || !room || room.hidden) return { ok: false, reason: '없는 방이에요' };
  if (room.kind === 'notice') return { ok: false, reason: '알림만 오는 방이에요' };
  if (!msgrOpen(cfg, schema, state.vars, E().makeLookup)) return { ok: false, reason: '지금은 연락이 닿지 않아요' };
  const { here, away } = whoIsIn(cfg, room, reader(schema, state));
  return here.length ? { ok: true } : { ok: true, wait: away[0].say };
}

/**
 * 시스템 알림 — 조건이 거짓에서 참이 되거나, 참인 채로 key 값이 바뀌면 한 통. 숫자는 그때 값으로 굳는다.
 * 방이 닫혀 있으면 열릴 때까지 기다린다. 반환: 방마다 몇 통 [{ key, name, n }]
 */
function runNotices(schema, state) {
  const cfg = msgrConfig(schema);
  if (!cfg?.rooms.length) return [];
  const msgr = syncRooms(schema, state), rd = reader(schema, state), sent = new Map();
  if (cfg.notices.length) msgr.seen = isObj(msgr.seen) ? msgr.seen : {};
  for (const n of cfg.notices) {
    if (!n.when || !rd.yes(n.when)) { delete msgr.seen[n.id]; continue; }
    const key = n.key ? String(rd.val(n.key)) : '1', room = msgr.rooms.find((r) => r.key === n.room && !r.hidden);
    if (!room || msgr.seen[n.id] === key) continue;
    const body = cutLines(rd.say(n.text), msgLen(cfg)), title = cut(rd.say(n.title), CAPS.TITLE);
    msgr.seen[n.id] = key;
    if (!body) continue;
    pushMsg(schema, state, room, cut(n.from, CAPS.ROOM_NAME) || (room.kind === 'dm' ? room.members[0] : room.name), body, { sys: true, ...(title ? { title } : {}), ...(n.go ? { go: n.go } : {}) });
    if (n.quiet !== true) room.unread += 1;
    if (n.quiet !== true) sent.set(room, (sent.get(room) || 0) + 1);
  }
  return [...sent].map(([r, n]) => ({ key: r.key, name: r.name, n }));
}

/** 안 읽은 톡 수 — 숨은 방은 안 센다 */
const unread = (state) => (state?.msgr?.rooms || []).reduce((n, r) => n + (r.hidden ? 0 : r.unread || 0), 0);
const lineOf = (m) => `${m.from === 'me' ? '나: ' : ''}${m.title || cut(m.body, 60)}`;
/** 가장 최근 톡 한 줄 — 앱 아이콘 밑글 */
function lastLine(state) {
  const r = (state?.msgr?.rooms || []).filter((x) => !x.hidden && x.msgs.length).sort((a, b) => (b.ln || 0) - (a.ln || 0))[0];
  if (!r) return '';
  const m = r.msgs[r.msgs.length - 1], body = cut(m.body, 999), short = body.length > 22 ? `${body.slice(0, 21).trim()}…` : body;
  return m.from === 'me' ? `나 → ${r.name}: ${short}` : `${m.from}: ${m.title || short}`;
}

/** 톡방 앱의 화면 자료 (core/msgrapp.js가 그린다) */
function appView(schema, state) {
  const cfg = msgrConfig(schema);
  if (!cfg) return null;
  const msgr = syncRooms(schema, state), rd = reader(schema, state), now = stamp(schema, state);
  const dayName = (m) => (m.d === now.d ? '오늘' : m.d === now.d - 1 ? '어제' : m.time);
  const rooms = msgr.rooms.filter((r) => !r.hidden).map((r) => {
    const def = cfg.rooms.find((d) => d.id === r.key) || {}, last = r.msgs[r.msgs.length - 1], can = canSend(schema, state, r.id);
    let day = null;
    return {
      id: r.id, kind: r.kind, name: r.name, icon: def.icon || (r.kind === 'group' ? '👥' : r.kind === 'notice' ? '📋' : '💬'), unread: r.unread || 0, ln: r.ln || 0,
      status: r.kind === 'dm' ? rd.say(cfg.people[r.members[0]]?.status) || rd.say(def.sub) : rd.say(def.sub) || (r.kind === 'group' ? r.members.join(' · ') : ''),
      last: last ? lineOf(last) : '', lastAt: last ? (last.d === now.d ? last.hm || '' : dayName(last)) : '',
      msgs: r.msgs.map((m) => { const head = m.d !== day ? dayName(m) : ''; day = m.d; return { ...m, ...(head ? { day: head } : {}) }; }),
      can: can.ok, why: can.reason || '', wait: can.wait || '',
      away: r.kind === 'group' ? whoIsIn(cfg, r, rd).away : [],
      again: !!last && last.from === 'me' && can.ok && !can.wait,   // 답장을 못 받은 채 남은 내 톡 — [답장 받기]
    };
  });
  return { label: cfg.label, icon: cfg.icon, unread: unread(state), rooms: rooms.sort((a, b) => b.ln - a.ln) };
}

/** 연락처 풀 — contactsVar(list)의 이름들. 방 파기의 유일한 근거 */
function contacts(cfg, state) {
  const v = state?.vars?.[cfg.contactsVar];
  return Array.isArray(v) ? v.map((x) => cut(x, CAPS.ROOM_NAME)).filter(Boolean) : [];
}

/**
 * 방 생성 — 유저 전용 (패널 경로). AI는 방을 만들지 않는다.
 * @returns {ok, id} | {ok:false, reason}
 */
function createRoom(cfg, state, { kind, members, name }) {
  const msgr = ensureMsgr(state);
  if (cfg.rooms?.length) return { ok: false, reason: '이 톡방은 방이 정해져 있어요' };
  const k = kind === 'group' ? 'group' : 'dm';
  const ms = [...new Set((Array.isArray(members) ? members : [])
    .map((x) => cut(x, CAPS.ROOM_NAME)).filter(Boolean))];
  const pool = contacts(cfg, state);
  const outsider = ms.find((m) => !pool.includes(m));
  if (outsider) return { ok: false, reason: `'${outsider}'은(는) 연락처에 없어요 — 연락처는 ${cfg.contactsVar} 목록과 함께 움직입니다` };
  if (k === 'dm') {
    if (ms.length !== 1) return { ok: false, reason: '1:1 방은 상대 한 명을 골라 주세요' };
    if (msgr.rooms.filter((r) => r.kind === 'dm').length >= CAPS.DM_MAX) {
      return { ok: false, reason: `1:1 방은 최대 ${CAPS.DM_MAX}개예요 — 안 쓰는 방을 나가 주세요` };
    }
    if (msgr.rooms.some((r) => r.kind === 'dm' && r.members[0] === ms[0])) {
      return { ok: false, reason: `${ms[0]}와의 방이 이미 있어요` };
    }
  } else {
    if (ms.length < 2 || ms.length > CAPS.GROUP_MEMBERS) {
      return { ok: false, reason: `단체방은 상대 2~${CAPS.GROUP_MEMBERS}명이에요 (본인 포함 ${CAPS.GROUP_MEMBERS + 1}인 — 파티 정원과 같음)` };
    }
    if (msgr.rooms.filter((r) => r.kind === 'group').length >= CAPS.GROUP_MAX) {
      return { ok: false, reason: `단체방은 최대 ${CAPS.GROUP_MAX}개예요` };
    }
  }
  const room = {
    id: msgr.seq++, kind: k,
    name: cut(name, CAPS.ROOM_NAME) || (k === 'dm' ? ms[0] : ms.join('·').slice(0, CAPS.ROOM_NAME)),
    members: ms, msgs: [], unread: 0, lastIn: null,
  };
  msgr.rooms.push(room);
  return { ok: true, id: room.id };
}

/** 방 나가기 — 대화가 통째로 사라진다 (유저 확인은 패널 몫) */
function leaveRoom(state, roomId) {
  const msgr = ensureMsgr(state);
  const i = msgr.rooms.findIndex((r) => r.id === roomId);
  if (i < 0 || msgr.rooms[i].key) return false;   // 정해 둔 방은 못 나간다 (v1.41.0)
  msgr.rooms.splice(i, 1);
  if (msgr.active === roomId) msgr.active = null;
  return true;
}

/** 활성 방 지정 — **하나만** (다음 인풋에 그 대화가 서사로 전달된다). null = 전부 비활성 */
function setActive(state, roomId) {
  const msgr = ensureMsgr(state);
  msgr.active = (roomId != null && msgr.rooms.some((r) => r.id === roomId)) ? roomId : null;
  return msgr.active;
}

/** 방 열람 — 안읽음 소거 (패널이 방을 그릴 때 부른다) */
function markRead(state, roomId) {
  const room = ensureMsgr(state).rooms.find((r) => r.id === roomId);
  if (room) room.unread = 0;
}

function pushMsg(schema, state, room, from, body, extra = {}) {
  const more = {};
  if (appMode(msgrConfig(schema))) {   // 날 · 시각 · 차례 (v1.41.0)
    const msgr = state.msgr;
    msgr.n = room.ln = (msgr.n || 0) + 1;
    if (!extra.sys) room.at = msgr.n;
    Object.assign(more, stamp(schema, state), extra);
  }
  room.msgs.push({ from, body, time: stampNow(schema, state), ...more });
  const keep = room.kind === 'notice' ? CAPS.KEEP_NOTICE : room.key ? CAPS.KEEP_ROOM : CAPS.MSGS_PER_ROOM;   // 상태는 턴마다 세 벌씩 저장된다 — 정해 둔 방은 수가 많아 조금만 남긴다
  if (room.msgs.length > keep) room.msgs.splice(0, room.msgs.length - keep);
}

/** 주인공 발신 — 즉시 등록 (답장은 전용 보조 호출이 이어 받는다) */
function userMsg(schema, state, roomId, body) {
  const room = ensureMsgr(state).rooms.find((r) => r.id === roomId);
  const b = cutBody(body, msgLen(msgrConfig(schema)));
  if (!room || !b || room.hidden || room.kind === 'notice') return false;
  pushMsg(schema, state, room, 'me', b);
  return true;
}

/**
 * 보조가 준 msgr 델타 적용 — [{id, msgs:[{from, body}]}]. 턴 피기백(선톡)과 패널 답장이
 * 같은 규격. from은 그 방 멤버만 (주인공 'me' 위조·비멤버는 버림). 상태 제자리 수정.
 * people{}.onTalk (v1.41.0) — 오늘 내가 말을 건 방에서 그 사람의 첫 답장이면 효과를 낸다 (하루 한 번). changeLog에 남는다
 */
function applyDelta(schema, state, rawDelta) {
  const cfg = msgrConfig(schema);
  if (!cfg || !Array.isArray(rawDelta)) return { received: 0, changeLog: [], rooms: [] };
  const msgr = ensureMsgr(state), app = appMode(cfg), rd = reader(schema, state), changeLog = [], rooms = [];
  let received = 0;
  for (const d of rawDelta) {
    if (!d || typeof d !== 'object') continue;
    const room = msgr.rooms.find((r) => r.id === Number(d.id));
    if (!room || room.hidden) continue;
    const here = app ? whoIsIn(cfg, room, rd).here : room.members, spoke = new Set();
    let n = 0;
    for (const m of Array.isArray(d.msgs) ? d.msgs : []) {
      if (n >= CAPS.IN_PER_TURN) break;
      const from = cut(m?.from, CAPS.ROOM_NAME);
      const body = cutBody(m?.body, msgLen(cfg));
      if (!body || !here.includes(from)) continue;   // 'me'·비멤버 위조 차단
      pushMsg(schema, state, room, from, body);
      spoke.add(from);
      n++;
    }
    if (n) {
      received += n;
      room.lastIn = state?.meta?.turn ?? 0;
      if (msgr.active !== room.id) room.unread += n;
      rooms.push({ key: room.key ?? room.id, name: room.name, n });
      if (app) talkEffects(schema, state, cfg, room, spoke, changeLog);
    }
  }
  return { received, changeLog, rooms };
}

/** 그날 첫 답장의 효과 — 내가 오늘 이 방에서 먼저든 나중이든 말을 건 사람만. 먼저 온 톡을 읽기만 해서는 안 난다 */
function talkEffects(schema, state, cfg, room, spoke, changeLog) {
  const today = stamp(schema, state).d;
  if (!room.msgs.some((m) => m.from === 'me' && m.d === today)) return;
  for (const name of spoke) {
    const fx = cfg.people[name]?.onTalk, talked = state.msgr.talked;
    if (!Array.isArray(fx) || !fx.length || talked?.[name] === today) continue;
    state.msgr.talked = { ...talked, [name]: today };
    E().applySets(schema, state, fx, null, changeLog, 'talk');
  }
}

/** 시드 해시 [0,1) — Math.random 금지 지대 (리롤 안정). 같은 턴 = 같은 결과 */
function hash01(...parts) {
  let h = 2166136261;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

/** 이번 턴 선톡이 뜰 방 — 쿨다운 지난 방 중 확률에 든 것 하나 (턴당 최대 1방). null 가능 */
function firstContactRoom(cfg, state, ok = () => true, times = () => 1) {
  const msgr = state?.msgr;
  if (!msgr?.rooms?.length || !cfg.firstChance) return null;
  const turn = state?.meta?.turn ?? 0;
  if (cfg.firstGap && msgr.rooms.some((r) => r.kind !== 'notice' && r.lastIn != null && turn - r.lastIn < cfg.firstGap)) return null;
  const hits = msgr.rooms.filter(ok)
    .filter((r) => r.lastIn == null || (turn - r.lastIn) >= cfg.cooldown)
    .map((r) => ({ r, h: hash01('first', turn, r.id, r.name), c: cfg.firstChance * times(r) }))   // times — 가까운 사람일수록 자주 (관계 단계, v1.67.0)
    .filter((x) => x.h < x.c)
    .sort((a, b) => a.h - b.h);
  return hits.length ? hits[0].r : null;
}

const tail = (room, n, len = 80) => room.msgs.slice(-n)
  .map((m) => `${m.from === 'me' ? '나' : m.from}: "${m.title ? `[${m.title}] ` : ''}${cut(m.body, len)}"`).join(' / ');

/** 답장 · 선톡 요청에 붙는 줄 (v1.41.0) — 지금 · 사람마다 말투와 상태 · 답할 수 없는 사람. 안 적은 봇이면 빈 목록 */
function peopleLines(cfg, room, rd, persona = '') {
  const { here, away } = whoIsIn(cfg, room, rd), out = [], long = Math.max(160, Math.min(500, Math.floor(CAPS.VOICES / Math.max(1, here.length))));   // 여덟까지는 500자씩, 더 모이면 나눠 갖는다
  if (cfg.context) out.push(rd.say(cfg.context));
  for (const name of here) {
    const p = cfg.people[name] || {}, bits = [p.voice && !String(persona).includes(cut(p.voice, 40)) && `말투와 성격: ${cut(p.voice, long)}`, p.now && `지금: ${rd.say(p.now)}`, rd.tie(name) && `유저와의 사이: ${rd.tie(name)}`].filter(Boolean);
    if (bits.length) out.push(`◆ ${name} — ${bits.join(' / ')}`);
  }
  if (away.length) out.push(`지금 답할 수 없는 사람(답장에 넣지 마라): ${away.map((a) => `${a.name} — ${a.say}`).join(', ')}`);
  return out;
}

/** 턴 갱신 요청 — 선톡이 뜬 턴만 기존 보조 호출에 얹는다 (평턴 비용 0) */
function auxSpec(schema, state, makeLookup, addBudget) {
  const cfg = msgrConfig(schema);
  if (!cfg) return '';
  if (!msgrOpen(cfg, schema, state.vars, makeLookup)) return '';
  const rd = reader(schema, state);
  const room = firstContactRoom(cfg, state, (r) => !r.hidden && r.kind !== 'notice' && (!appMode(cfg) || whoIsIn(cfg, r, rd).here.length > 0), (r) => (r.members?.length === 1 ? require('./bond').firstTimes(schema, state, r.members[0]) : 1));
  if (!room) return '';
  addBudget?.(isLetter(cfg) ? 700 : 300);
  const who = appMode(cfg) ? whoIsIn(cfg, room, rd).here : room.members, about = peopleLines(cfg, room, rd);
  if (isLetter(cfg)) {
    return [
      '',
      `[${cfg.label} — 주인공에게 오는 편지] (선택 항목)`,
      `- 이번 턴, "${room.name}"(${who.join(', ')}) 쪽에서 주인공에게 먼저 편지를 보낼 만한 때다. 서사 흐름상 어색하면 안 보내도 된다.`,
      ...about,
      room.msgs.length ? `- 지금까지 오간 편지: ${tail(room, 3, 120)}` : '- 아직 오간 편지가 없다 — 첫 편지다.',
      cfg.guide ? `- ${cfg.guide}` : null,
      `- msgr 형식: {"msgr":[{"id":${room.id},"msgs":[{"from":"이름","body":"내용"}]}]} — 편지 1통${room.kind === 'group' ? '(여럿에게 온 서신이면 쓸 사람만)' : ''}. 짧은 전갈에서 한 문단까지, 그 사람의 격식과 서명대로. from은 멤버 이름만.`,
    ].filter((x) => x !== null).join('\n');
  }
  return [
    '',
    `[${cfg.label} — 주인공의 단말기] (선택 항목)`,
    `- 이번 턴, "${room.name}" 방(멤버: ${who.join(', ')})의 상대가 주인공에게 먼저 메시지를 보낼 자연스러운 순간이다. 서사 흐름상 어색하면 안 보내도 된다.`,
    ...about,
    room.msgs.length ? `- 이 방의 최근 대화: ${tail(room, 5)}` : '- 이 방은 아직 대화가 없다 — 첫 연락이다.',
    cfg.guide ? `- ${cfg.guide}` : null,
    `- msgr 형식: {"msgr":[{"id":${room.id},"msgs":[{"from":"이름","body":"내용"}]}]} — 1~${CAPS.IN_PER_TURN}통, 문자 말투로 짧게. from은 멤버 이름만.`,
  ].filter((x) => x !== null).join('\n');
}

/**
 * 메인 프롬프트 주입 — **활성 방 하나만** (유저 설계의 핵심: 토큰은 유저가 고른 방만 쓴다).
 * 비활성 방 대화는 서사가 모른다 (순수 패널 전용).
 */
function mainLine(schema, state) {
  const cfg = msgrConfig(schema);
  if (!cfg) return null;
  const msgr = state?.msgr;
  // carry: 'day' (v1.41.0) — 오늘 사람과 나눈 방 가운데 마지막 방 하나, 오늘 말만. 알림만 온 방은 안 싣는다(그 숫자는 현황에 있다)
  const now = cfg.carry ? stamp(schema, state) : null;
  const room = cfg.carry
    ? (msgr?.rooms || []).filter((r) => !r.hidden && r.msgs.some((m) => !m.sys && isFresh(m, now))).sort((a, b) => (b.at || 0) - (a.at || 0))[0]
    : msgr?.rooms?.find((r) => r.id === msgr.active);
  if (!room || !room.msgs.length) return null;
  const letter = isLetter(cfg);
  const lines = (now ? room.msgs.filter((m) => isFresh(m, now)) : room.msgs).slice(-(letter ? CAPS.LETTER_INJECT_N : CAPS.INJECT_N))
    .map((m) => `  ${m.from === 'me' ? '나' : m.from}: ${m.title ? `[${m.title}] ` : ''}${cut(m.body, letter ? CAPS.LETTER_INJECT_LEN : CAPS.INJECT_LEN)}`);
  if (letter) {
    return [
      `[${cfg.label}] 주인공이 ${now ? '오늘 주고받은' : '주고받은 최근'} 서신 — "${room.name}"${room.kind === 'group' ? ` (${room.members.join(', ')})` : ''}:`,
      ...lines,
      '— 이 편지들은 이미 오간 사실이다. 서사에 자연스럽게 반영하되, 원문을 본문에 옮겨 적지 마라.',
    ].join('\n');
  }
  return [
    `[${cfg.label}] 주인공이 단말기로 ${now ? '오늘 나눈' : '나눈 최근'} 대화 — "${room.name}"${room.kind === 'group' ? ` (단체방: ${room.members.join(', ')})` : ''}:`,
    ...lines,
    '— 이 대화는 이미 오간 사실이다. 서사에 자연스럽게 반영하되, 원문을 본문에 옮겨 적지 마라.',
  ].join('\n');
}

/**
 * 패널 발신 답장 프롬프트 — 전용 보조 호출 (채팅 턴 소모 없음).
 * payload.persona = 어댑터가 로어북에서 발췌한 인물 정보 (품질 리스크 대응의 본체),
 * payload.narrative = 최근 서사 맥락. notesVar 델타는 여기서 직접 붙인다.
 */
function interactionPrompt(schema, state, roomId, payload = {}) {
  const cfg = msgrConfig(schema);
  const room = state?.msgr?.rooms?.find((r) => r.id === roomId);
  if (!cfg || !room) return null;
  const rd = reader(schema, state), who = appMode(cfg) ? whoIsIn(cfg, room, rd).here : room.members, about = peopleLines(cfg, room, rd, payload.persona);   // 말투가 발췌에 이미 있으면 두 번 안 싣는다
  // notesVar("이름 — 변화" 꼴 list) — 방 멤버 것만 발췌
  const notes = cfg.notesVar && Array.isArray(state.vars?.[cfg.notesVar])
    ? state.vars[cfg.notesVar].filter((x) => room.members.some((m) => String(x).includes(m)))
    : [];
  if (isLetter(cfg)) {
    return [
      `너는 "${cfg.label}" 서신 시뮬레이터다. 주인공이 방금 "${room.name}"에게 편지를 보냈다. 상대의 답장만 JSON으로 출력하라.`,
      `받는 사람 (주인공 제외): ${who.join(', ')}`,
      ...about,
      payload.persona ? `[인물 정보 — 이 말투와 설정 그대로]\n${String(payload.persona).slice(0, 2800)}` : null,
      notes.length ? `[인물 최근 변화] ${notes.slice(0, 8).join(' · ')}` : null,
      cfg.guide ? cfg.guide : null,
      payload.narrative ? `[최근 이야기 맥락]\n${String(payload.narrative).slice(0, 1600)}` : null,
      '',
      '[지금까지 오간 편지]',
      tail(room, 8, CAPS.LETTER_LEN) || '(첫 편지)',
      '',
      `- 답장 편지 1통${room.kind === 'group' ? ' — 여럿에게 보낸 서신이니 답할 사람만 쓴다 (전원 답장 강제 아님)' : ''}. from은 받는 사람 이름 중에서만.`,
      '- 편지다 — 실시간 대화처럼 주고받지 마라. 받은 편지에 답하고, 할 말을 한 통에 담는다. 짧은 전갈에서 한 문단까지, 그 사람의 격식과 서명대로.',
      '- 답장은 편지가 오가는 시간만큼 뒤에 도착한 것이다 — 그사이 상대 쪽 사정이 움직였을 수 있다.',
      '- 상대는 주인공을 전지적으로 알지 못한다 — 직접 겪었거나 들은 것까지만. 모르는 사이면 모르는 사람에게 쓰듯 쓴다.',
      `출력 형식 (JSON만, 다른 텍스트 금지): {"msgr":[{"id":${room.id},"msgs":[{"from":"이름","body":"내용"}]}]}`,
    ].filter((x) => x !== null).join('\n');
  }
  return [
    `너는 "${cfg.label}" 메신저 시뮬레이터다. 주인공이 방금 "${room.name}" 방에 메시지를 보냈다. 상대의 답장만 JSON으로 출력하라.`,
    `방 멤버 (주인공 제외): ${who.join(', ')}`,
    ...about,
    payload.persona ? `[인물 정보 — 이 말투와 설정 그대로]\n${String(payload.persona).slice(0, 2800)}` : null,
    notes.length ? `[인물 최근 변화] ${notes.slice(0, 8).join(' · ')}` : null,
    cfg.guide ? cfg.guide : null,
    payload.narrative ? `[최근 이야기 맥락]\n${String(payload.narrative).slice(0, 1600)}` : null,
    '',
    '[이 방의 최근 대화]',
    tail(room, 15, CAPS.MSG_LEN) || '(첫 대화)',
    '',
    `- 답장 1~${CAPS.IN_PER_TURN}통${room.kind === 'group' ? ' — 단체방이니 말할 사람만 말한다 (전원 답장 강제 아님)' : ''}. from은 멤버 이름 중에서만.`,
    '- 문자 말투로 짧게. 즉답이 어색한 상황(전투 중, 새벽)이면 뜸 들인 한 통이나 짧은 반응도 좋다.',
    '- 상대는 주인공을 전지적으로 알지 못한다 — 직접 겪었거나 들은 것까지만.',
    `출력 형식 (JSON만, 다른 텍스트 금지): {"msgr":[{"id":${room.id},"msgs":[{"from":"이름","body":"내용"}]}]}`,
  ].filter((x) => x !== null).join('\n');
}

/** 인터랙션 응답 파싱 — {"msgr":[...]}만 회수 (관대) */
function parseInteraction(text, extractJsonObject) {
  const obj = extractJsonObject(text, 'msgr');
  return Array.isArray(obj?.msgr) ? obj.msgr : null;
}

/**
 * 인물 이름 → 답장 인격을 뽑을 로어북 문항 (v1.13.2, 어댑터 buildMsgrPersona가 부른다).
 * 정확히 맞는 것부터 — 부분 일치만 보면 "리아나"가 앞에 있는 "릴리아나" 문항에 걸려 리아나의 답장을 릴리아나의
 * 인격으로 썼다 (베리디아). 제목 = 이름 → 키워드 칸 하나 = 이름 → 이름의 한 낱말(「알라릭 여왕」→ 알라릭·여왕)로
 * 같은 두 단계 → 마지막에만 옛 부분 일치. pool = 심코어 스키마 문항을 뺀 로어북 배열.
 */
function personaEntry(pool, name) {
  const list = Array.isArray(pool) ? pool.filter(Boolean) : [];
  const n0 = String(name ?? '').trim();
  if (!n0) return null;
  const keysOf = (l) => String(l.key || '').split(',').map((k) => k.trim()).filter(Boolean);
  const exact = (n) => list.find((l) => String(l.comment || '').trim() === n) || list.find((l) => keysOf(l).includes(n));
  let hit = exact(n0);
  for (const w of n0.split(/\s+/).filter((x) => x.length >= 2 && x !== n0)) { if (hit) break; hit = exact(w); }
  return hit || list.find((l) => String(l.key || '').includes(n0) || String(l.comment || '').includes(n0)) || null;
}

/**
 * 답장 요청에 실을 인물 발췌 (v1.41.0) — 앞에서 자르되, 뒤에 있는 말투 줄(Speech: · 말투:)은 살린다.
 * 긴 시트는 생김새가 앞이라 700자 안에 말투가 안 들어갔다 (바이오로이드 카나타 — 851자째에 Speech)
 */
function personaText(content, max = 700) {
  const s = String(content ?? '').trim();
  if (s.length <= max) return s;
  const m = /^[^\S\n]*[-*•]?[^\S\n]*(?:speech|voice|말투|말씨|어투)[^:：\n]{0,24}[:：].*$/im.exec(s);
  if (!m || m.index + m[0].length <= max) return s.slice(0, max);
  const voice = m[0].trim().slice(0, Math.floor(max * 0.6));
  return `${s.slice(0, max - voice.length - 3)}…\n${voice}`.slice(0, max);
}

/** 정해 둔 방의 검증 — validate.js가 부른다. 여기 두는 까닭은 tablet.js와 같다(AI 규격서가 validate.js 원문을 싣는다) */
function validateRooms(schema, { allIds, varById, err, warn, checkExpr, checkTemplateRefs }) {
  const Mx = schema.messenger, P = '$.messenger', tabs = Array.isArray(schema.party?.tabs) ? schema.party.tabs : [];
  const expr = (x, at) => { if (typeof x !== 'string' || !x.trim()) err(at, '표현식 문자열이어야 함'); else checkExpr(x, at, allIds, err, { allowRand: false }); };
  const text = (x, at) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 함'); else checkTemplateRefs(x, at, allIds, err); };
  if (Mx.carry != null && Mx.carry !== 'day') err(`${P}.carry`, "carry는 'day' — 오늘 나눈 방 하나를 자동으로 본편에 싣는다");
  text(Mx.context, `${P}.context`);
  const defs = Array.isArray(Mx.rooms) ? Mx.rooms : [], names = new Set(), ids = new Set();
  if (Mx.rooms != null && !Array.isArray(Mx.rooms)) err(`${P}.rooms`, 'rooms는 배열이어야 함');
  if (defs.length > CAPS.ROOMS) err(`${P}.rooms`, `정해 둔 방은 ${CAPS.ROOMS}개까지`);
  if (defs.length && !tabs.some((t) => t?.panel === 'messenger')) err(`${P}.rooms`, "정해 둔 방은 태블릿 앱에서만 열립니다 — party.tabs에 panel: 'messenger'인 탭을 두세요");
  if (defs.length && Mx.contactsVar) warn(`${P}.contactsVar`, '정해 둔 방(rooms)이 있으면 연락처 목록은 안 씁니다');
  defs.forEach((r, i) => {
    const p = `${P}.rooms[${i}]`;
    if (!isObj(r)) { err(p, '방은 객체여야 함'); return; }
    if (typeof r.id !== 'string' || !/^\w{1,20}$/.test(r.id)) err(`${p}.id`, 'id는 영문 · 숫자 · _ 20자까지');
    else if (ids.has(r.id)) err(`${p}.id`, `방 id '${r.id}'가 겹칩니다`);
    ids.add(r.id);
    for (const k of ['label', 'icon']) if (r[k] != null && typeof r[k] !== 'string') err(`${p}.${k}`, '문자열이어야 함');
    text(r.sub, `${p}.sub`);
    if (r.when != null) expr(r.when, `${p}.when`);
    const ms = Array.isArray(r.members) ? r.members : [];
    if (r.notice === true) { if (ms.length) err(`${p}.members`, '알림 방(notice)에는 사람을 안 둡니다'); } else if (!ms.length || ms.length > CAPS.ROOM_PEOPLE) err(`${p}.members`, `방에는 사람이 1~${CAPS.ROOM_PEOPLE}명 있어야 합니다 (알림만 오는 방이면 notice: true)`);
    if ((r.notice === true || ms.length > 1) && !(typeof r.label === 'string' && r.label.trim())) err(`${p}.label`, '단체방과 알림 방에는 이름(label)이 필요합니다');
    ms.forEach((m, j) => {
      const name = typeof m === 'string' ? m : m?.name;
      if (typeof name !== 'string' || !name.trim() || name.length > CAPS.ROOM_NAME) err(`${p}.members[${j}]`, `이름은 ${CAPS.ROOM_NAME}자까지의 글`); else names.add(name);
      if (isObj(m) && m.when != null) expr(m.when, `${p}.members[${j}].when`);
    });
  });
  if (Mx.people != null && !isObj(Mx.people)) err(`${P}.people`, 'people은 { "이름": { voice, now, status, away, onTalk } }');
  else for (const [name, c] of Object.entries(Mx.people || {})) {
    const p = `${P}.people.${name}`;
    if (!isObj(c)) { err(p, '객체여야 함'); continue; }
    if (!names.has(name)) warn(p, `'${name}'이(가) 있는 방이 없습니다`);
    if (c.voice != null && typeof c.voice !== 'string') err(`${p}.voice`, '문자열이어야 함');
    text(c.now, `${p}.now`); text(c.status, `${p}.status`);
    if (c.away != null) { if (!isObj(c.away)) err(`${p}.away`, 'away는 { when, say }'); else { expr(c.away.when, `${p}.away.when`); text(c.away.say, `${p}.away.say`); } }
    if (c.onTalk != null) {
      if (!Array.isArray(c.onTalk)) err(`${p}.onTalk`, 'onTalk는 [{ set, expr }] 배열');
      else c.onTalk.forEach((f, i) => {
        const at = `${p}.onTalk[${i}]`;
        if (!isObj(f) || typeof f.set !== 'string' || !varById[f.set]) err(at, `set은 있는 변수여야 합니다${f?.set ? ` ('${f.set}'이 없음)` : ''}`); else expr(f.expr, at);
      });
    }
  }
  const list = Array.isArray(Mx.notices) ? Mx.notices : [], seen = new Set();
  if (Mx.notices != null && !Array.isArray(Mx.notices)) err(`${P}.notices`, 'notices는 배열이어야 함');
  if (list.length > CAPS.NOTICES) err(`${P}.notices`, `알림은 ${CAPS.NOTICES}개까지`);
  list.forEach((n, i) => {
    const p = `${P}.notices[${i}]`;
    if (!isObj(n)) { err(p, '알림은 객체여야 함'); return; }
    if (typeof n.id !== 'string' || !n.id) err(`${p}.id`, 'id가 필요합니다'); else if (seen.has(n.id)) err(`${p}.id`, `알림 id '${n.id}'가 겹칩니다`);
    seen.add(n.id);
    if (!ids.has(n.room)) err(`${p}.room`, `'${n.room}' 방이 rooms에 없습니다`);
    expr(n.when, `${p}.when`);
    if (n.key != null) expr(n.key, `${p}.key`);
    if (typeof n.text !== 'string' || !n.text.trim()) err(`${p}.text`, '보낼 글(text)이 필요합니다'); else text(n.text, `${p}.text`);
    text(n.title, `${p}.title`);
    if (n.from != null && typeof n.from !== 'string') err(`${p}.from`, '문자열이어야 함');
    if (n.go != null && !tabs.some((t) => t?.id === n.go)) err(`${p}.go`, `'${n.go}' 앱(탭)이 없습니다`);
    if (n.quiet != null && typeof n.quiet !== 'boolean') err(`${p}.quiet`, 'quiet는 true/false — 안 읽음을 안 올린다');
  });
}

module.exports = {
  syncRooms, runNotices, unread, lastLine, appView, canSend, personaText, validateRooms, appMode,   // 정해 둔 방 (v1.41.0)
  CAPS, msgLen, msgrConfig, initMsgr, ensureMsgr, msgrOpen, contacts,
  createRoom, leaveRoom, setActive, markRead, userMsg, cutBody,
  applyDelta, firstContactRoom, auxSpec, mainLine, interactionPrompt, parseInteraction, personaEntry,
};
