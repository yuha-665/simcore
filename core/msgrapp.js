// 💬 톡방 앱 (v1.41.0) — 태블릿 안의 메신저 화면 (party.tabs[].panel: 'messenger'). 설계: docs/design-바이오로이드-톡방.md
// 태블릿(tablet.js)과 같은 방식이다: 여기서 HTML 한 벌을 만들고, 어댑터는 끼우고 위임 클릭(data-sctk-*)만 받는다.
// 넓은 화면은 방 목록과 대화를 나란히, 좁은 화면은 한 장씩(.sctk-open이면 대화). 값은 전부 esc를 거친다. 색은 태블릿의 --sct-* 그대로.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const TALK_CSS = `
#sc-game .sct-view:has(.sctk){display:flex;flex-direction:column;overflow:hidden}#sc-game .sct-view:has(.sctk)>.sct-hd{flex:none}#sc-game [data-sct-mount="messenger"]{flex:1;min-height:0;display:flex}
#sc-game .sctk{flex:1;min-width:0;min-height:0;display:grid;grid-template-columns:minmax(230px,320px) minmax(0,1fr);gap:14px}
#sc-game .sctk-list{display:flex;flex-direction:column;gap:7px;overflow:auto;min-height:0}
#sc-game .sct button.sctk-room{flex:none;display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:2px 11px;align-items:center;width:100%;padding:11px 13px;border:1px solid var(--sct-line);border-radius:10px;background:var(--sct-board);box-shadow:inset 0 0 22px rgba(80,130,255,.13)}
#sc-game .sct button.sctk-room:hover,#sc-game .sct button.sctk-room.sctk-on{border-color:var(--sct-accent)}#sc-game .sct button.sctk-room.sctk-on{background:#0d1c42}
#sc-game .sctk-room>i{grid-row:1/3;font-style:normal;font-size:23px;line-height:1;text-align:center}#sc-game .sctk-room>b{color:var(--sct-accent);min-width:0;overflow:hidden;white-space:nowrap}#sc-game .sctk-room.sctk-new>b{color:var(--sct-warn)}
#sc-game .sctk-room>small{color:var(--sct-dim);font-size:13px;line-height:1.4;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#sc-game .sctk-room>small.sctk-at{font-size:12px;text-align:right}
#sc-game .sctk-room>u{justify-self:end;min-width:21px;padding:0 6px;border-radius:11px;background:var(--sct-bad);color:#3d0a14;font-size:12px;font-weight:700;line-height:20px;text-align:center;text-decoration:none}
#sc-game .sctk-chat{display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid var(--sct-line);border-radius:10px;background:var(--sct-board);box-shadow:inset 0 0 22px rgba(80,130,255,.13);overflow:hidden}
#sc-game .sctk-hd{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:11px 16px;border-bottom:1px solid var(--sct-line)}#sc-game .sctk-hd b{color:var(--sct-accent);font-size:16px}#sc-game .sctk-hd span:not(.sct-led){color:var(--sct-dim);font-size:13.5px}#sc-game .sct button.sctk-back{display:none;padding:5px 12px 5px 9px}
#sc-game .sctk-log{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px;display:flex;flex-direction:column;gap:7px}#sc-game .sctk-log>:first-child{margin-top:auto}
#sc-game .sctk-day{align-self:center;padding:3px 12px;border-radius:11px;background:var(--sct-chip);color:var(--sct-dim);font-size:12.5px}#sc-game .sctk-day:not(:first-child){margin-top:8px}
#sc-game .sctk-row{display:flex;align-items:flex-end;gap:8px;max-width:100%}#sc-game .sctk-row.sctk-me{flex-direction:row-reverse}#sc-game .sctk-row small{flex:none;color:var(--sct-dim);font-size:11.5px;line-height:1.3}
#sc-game .sctk-who{margin:5px 0 -3px 3px;color:var(--sct-accent);font-size:13px;font-weight:700}
#sc-game .sctk-say{max-width:min(76%,560px);padding:8px 13px;border:1px solid var(--sct-line);border-radius:4px 13px 13px 13px;background:#12234c;font-size:15px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
#sc-game .sctk-me .sctk-say{border-radius:13px 4px 13px 13px;border-color:var(--sct-warn);background:#2b2413;color:#fff3d6}
#sc-game .sctk-note{width:min(430px,86%);padding:11px 15px 12px;border:1px solid var(--sct-line);border-left:3px solid var(--sct-warn);border-radius:8px;background:#0b1836}#sc-game .sctk-note h4{margin:0 0 6px;color:var(--sct-warn);font-size:15px}#sc-game .sctk-note p{margin:0;font-size:14.5px;line-height:1.6;white-space:pre-line;overflow-wrap:anywhere}#sc-game .sct .sctk-note button{margin-top:9px;padding:6px 14px;border:1px solid var(--sct-line);border-radius:8px;background:var(--sct-chip);font-size:13.5px}#sc-game .sct .sctk-note button:hover{border-color:var(--sct-accent)}
#sc-game .sctk-typing{display:flex;align-items:center;gap:6px;padding:7px 4px;color:var(--sct-dim);font-size:13.5px}#sc-game .sctk-typing i{width:9px;height:9px;border-radius:50%;background:var(--sct-off);animation:sctk-lamp 1.2s infinite}#sc-game .sctk-typing i:nth-child(2){animation-delay:.2s}#sc-game .sctk-typing i:nth-child(3){animation-delay:.4s;margin-right:5px}
@keyframes sctk-lamp{30%{background:var(--sct-warn);box-shadow:0 0 8px var(--sct-warn)}60%{background:var(--sct-off);box-shadow:none}}
#sc-game .sctk-hint{margin:auto;padding:20px;color:var(--sct-dim);text-align:center}#sc-game .sctk-wait{flex:none;padding:7px 16px 8px;color:var(--sct-dim);font-size:13.5px}#sc-game .sct button.sctk-again{align-self:flex-end;padding:5px 12px;border:1px solid var(--sct-line);border-radius:8px;background:var(--sct-chip);font-size:13px}
#sc-game .sctk-foot{flex:none;display:flex;gap:9px;align-items:stretch;padding:11px 13px;border-top:1px solid var(--sct-line)}#sc-game .sctk-foot textarea{flex:1;min-width:0;height:46px;box-sizing:border-box;resize:none;padding:10px 13px;border:1px solid var(--sct-line);border-radius:9px;background:#0a1531;color:var(--sct-ink);font:inherit;font-size:16px;line-height:1.5}#sc-game .sctk-foot textarea:focus{outline:2px solid var(--sct-accent);outline-offset:-1px}#sc-game .sctk-foot textarea::placeholder{color:var(--sct-dim)}
@media (max-width:640px){#sc-game .sctk{grid-template-columns:minmax(0,1fr)}#sc-game .sctk .sctk-chat,#sc-game .sctk.sctk-open .sctk-list{display:none}#sc-game .sctk.sctk-open .sctk-chat{display:flex}#sc-game .sct button.sctk-back{display:block}#sc-game .sct-view:has(.sctk-open)>.sct-hd{display:none}#sc-game .sctk-log{padding:10px 11px}#sc-game .sctk-say{max-width:80%}#sc-game .sctk-hd{padding:8px 10px}#sc-game .sctk-foot{padding:9px}}
@media (prefers-reduced-motion:reduce){#sc-game .sctk-typing i{animation:none;background:var(--sct-warn)}}
`.trim();

/** 대화 한 줄 — 제목이 있는 알림은 판으로, 나머지는 말풍선으로 */
function bubble(m, prev, room, ui) {
  const day = m.day ? `<div class="sctk-day">${esc(m.day)}</div>` : '', at = m.hm ? `<small>${esc(m.hm)}</small>` : '', me = m.from === 'me';
  if (m.sys && (m.title || room.kind === 'notice')) {
    const app = m.go && (ui.apps || []).find((a) => a.id === m.go);
    return `${day}<div class="sctk-row"><div class="sctk-note">${m.title ? `<h4${ui.led ? ' class="sct-led sct-led-s"' : ''}>${esc(m.title)}</h4>` : ''}<p>${esc(m.body)}</p>${app ? `<button type="button" data-sct-go="${esc(app.id)}">${esc(`${app.icon || ''} ${app.name}`.trim())} 열기</button>` : ''}</div>${at}</div>`;
  }
  const who = room.kind === 'group' && !me && (!prev || prev.from !== m.from || m.day) ? `<div class="sctk-who">${esc(m.from)}</div>` : '';
  return `${day}${who}<div class="sctk-row${me ? ' sctk-me' : ''}"><div class="sctk-say">${esc(m.body)}</div>${at}</div>`;
}

/**
 * 톡방 본문. view = messenger.appView 결과, ui = { room(연 방 id), draft, busy(답장을 기다리는 방 id), led, apps([{ id, name, icon }]), max }
 */
function renderTalkHtml(view, ui = {}) {
  const led = ui.led ? ' class="sct-led sct-led-s"' : '', room = view.rooms.find((r) => r.id === ui.room) || null;
  const list = view.rooms.map((r) => `<button type="button" class="sctk-room${r === room ? ' sctk-on' : ''}${r.unread ? ' sctk-new' : ''}" data-sctk-room="${esc(r.id)}"><i>${esc(r.icon)}</i><b${led}>${esc(r.name)}</b><small class="sctk-at">${esc(r.lastAt)}</small>`
    + `<small>${esc(r.last || r.status || '아직 나눈 톡이 없다')}</small>${r.unread ? `<u aria-label="안 읽은 톡 ${esc(r.unread)}">${esc(r.unread)}</u>` : ''}</button>`).join('');
  let chat = '<p class="sctk-hint">방을 누르면 대화가 열린다</p>';
  if (room) {
    const waiting = ui.busy === room.id;
    chat = `<div class="sctk-hd"><button type="button" class="sct-back sctk-back" data-sctk-back="1">‹ 목록</button><b${led}>${esc(room.name)}</b>${room.status ? `<span>${esc(room.status)}</span>` : ''}</div>`
      + `<div class="sctk-log" role="log" data-sctk-log="${esc(room.id)}">${room.msgs.map((m, i) => bubble(m, room.msgs[i - 1], room, ui)).join('') || `<p class="sctk-hint">${room.can ? '먼저 말을 걸어 보자' : '아직 온 알림이 없다'}</p>`}`
      + `${waiting ? '<div class="sctk-typing" role="status"><i></i><i></i><i></i>입력 중</div>' : room.again ? `<button type="button" class="sctk-again" data-sctk-again="${esc(room.id)}"${ui.busy != null ? ' disabled' : ''}>답장 받기</button>` : ''}</div>`
      + (room.wait ? `<div class="sctk-wait">💤 ${esc(room.wait)} — 보내 두면 나중에 읽는다</div>` : room.away.length ? `<div class="sctk-wait">💤 ${room.away.map((a) => `${esc(a.name)} — ${esc(a.say)}`).join(' · ')}</div>` : '')
      + (room.can ? `<div class="sctk-foot"><textarea rows="1" maxlength="${esc(ui.max || 300)}" aria-label="${esc(room.name)}에게 보낼 톡" placeholder="톡 보내기" enterkeyhint="send">${esc(ui.draft || '')}</textarea><button type="button" class="sct-go" data-sctk-send="${esc(room.id)}"${ui.busy != null ? ' disabled' : ''}>보내기</button></div>`
        : `<div class="sctk-foot"><span class="sct-c-dim">${esc(room.why)}</span></div>`);
  }
  return `<div class="sctk${room ? ' sctk-open' : ''}"><div class="sctk-list">${list || '<p class="sctk-hint">아직 열린 방이 없다</p>'}</div><div class="sctk-chat">${chat}</div></div>`;
}

module.exports = { TALK_CSS, renderTalkHtml };
