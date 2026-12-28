'use strict';
// 📮 이자가 밀리면 — 독촉장과 강제 징수. schema.js가 부른다. 설계: docs/design-바이오로이드-강제-징수.md, 수수료는 numbers.js의 collect
//
// - 차례(유저 2026-12-28): 일요일 이자 안내(talk.js) → 안 내면 월요일 아침 독촉장 → 다음 일요일 밤까지도 안 내면 밀린 이자와 그 주 이자에 수수료를 얹어 소지금에서 바로 뺀다. 그다음 주는 처음부터다.
// - 모자라면 소지금이 마이너스가 된다. 낼 것 · 살 것이 모두 '소지금이 값보다 많을 때'라 저절로 잠기고, 팔아서 메운다. 굶을 지경이면 구제 대출이 받친다.
// - 밀린 이자(arrear)는 빚에 얹지 않는다 — 한 주 뒤에 반드시 걷으니, 얹으면 두 번 받는 셈이 된다.
// - 사람이 찾아오거나 설비 · 식구를 건드리지 않는다. 돈만 빠진다.
const T = require('./numbers'), FEE = T.collect.fee, PCT = Math.round(FEE * 100);

/** @param h { int, Q1, SUN } */
function buildCollect({ int, Q1, SUN }) {
  const set = (id, expr) => ({ set: id, expr: String(expr) }), HIT = `${SUN} and arrear > 0`, when = (id, expr, c = HIT) => set(id, `(${c}) ? ${expr} : ${id}`);
  const day = '{month}월 {dom}일';
  return {
    vars: [
      int('arrear', '밀린 이자', 0, 0, 999999, { format: '{v}cr' }), int('arrear_paid', '방금 낸 밀린 이자', 0, 0, 999999, Q1),
      int('dun_new', '신용청의 새 우편', 0, 0, 2, Q1),   // 1 독촉장 · 2 징수 통지 — 이야기에 한 번 실리면 0
      int('seize_n', '강제 징수', 0, 0, 999, { format: '{v}번', ...Q1 }), int('seize_old', '징수 — 밀린 이자', 0, 0, 999999, Q1), int('seize_due', '징수 — 그 주 이자', 0, 0, 999999, Q1), int('seize_fee', '징수 — 수수료', 0, 0, 999999, Q1),
    ],
    derived: [
      { id: 'rent_due', label: '낼 이자', expr: '(interest_paid ? 0 : interest) + arrear', format: '{v}cr' },
      { id: 'seize_next', label: '넘기면 걷어 갈 돈', expr: `rent_due + round(rent_due * ${FEE})`, format: '{v}cr' },
      { id: 'seize_sum', label: '강제로 거둬 간 돈', expr: 'seize_old + seize_due + seize_fee', format: '{v}cr' },
    ],
    // 일요일 밤 — 이번 주 이자의 납입 표시를 비우기 전, 정산서를 넘기기 전에. arrear는 맨 끝에 바꾼다(앞의 식들이 읽는다)
    NIGHT: [
      set('dun_new', `${SUN} ? (arrear > 0 ? 2 : (rent_due > 0 ? 1 : 0)) : dun_new`),
      when('seize_fee', 'seize_next - rent_due'), when('seize_due', 'rent_due - arrear'), when('seize_old', 'arrear'), when('seize_n', 'seize_n + 1'),
      when('credits', 'credits - seize_sum'), when('wk_int', 'wk_int + seize_sum'),
      when('late', 'late + 1', `${SUN} and rent_due > 0`), when('arrear', 'arrear > 0 ? 0 : rent_due', SUN),
    ],
    /** 이자를 내는 단추에 붙는 효과 — 밀린 것까지 다 낸다 */
    settle: [set('arrear_paid', 'arrear'), set('wk_int', 'wk_int + rent_due'), set('arrear', '0')],
    action: {
      // 독촉장을 받은 주의 평일에, 또는 일요일인데 다 낼 돈은 없을 때
      id: 'pay_arrear', label: '📮 밀린 이자 내기', mode: 'oneshot', instant: true, when: 'arrear > 0 and credits >= arrear',
      inject: '[중앙신용청] 밀린 이자 {arrear_paid}cr을 냈다 — 독촉장은 이제 휴지다.',
      effects: [set('arrear_paid', 'arrear'), set('credits', 'credits - arrear'), set('wk_int', 'wk_int + arrear'), set('arrear', '0')],
    },
    info: { name: '밀린 이자 내기', text: `독촉장이 와 있다. 지금 내면 수수료가 없다. 일요일 밤을 넘기면 그 주 이자까지 합쳐 ${PCT}%를 얹고, 소지금에서 바로 거둬 간다`, button: '{arrear}cr 내기', showWhen: `arrear > 0 and (not (${SUN}) or credits < dues)` },
    events: [
      { id: 'dun', when: 'dun_new == 1', effects: [set('dun_new', 0)],
        notify: `아침 우편에 중앙신용청의 독촉장이 끼어 있었다 — 어제 내지 못한 이자 {arrear}cr을 이번 일요일까지 내라는 내용이다. 그날 밤을 넘기면 그 주 이자까지 합쳐 수수료 ${PCT}%를 얹고, 소지금에서 바로 거둬 간다고 적혀 있다. 사람이 찾아온 것은 아니다.` },
      { id: 'seized', when: 'dun_new == 2', effects: [set('dun_new', 0)],
        notify: '밤사이 중앙신용청이 밀린 이자를 강제로 거둬 갔다 — 수수료까지 {seize_sum}cr이 소지금에서 빠져나갔고, 단말에는 징수 통지서만 남았다. {credits < 0 ? "소지금이 마이너스라, 물건을 팔아 메우기 전에는 아무것도 살 수 없다." : "남은 소지금은 " + credits + "cr이다."} 설비와 창고, 식구에게는 손대지 않았다.' },
    ],
    // 도장이 파란 쪽이 가라앉은 소리와 모양이다(결과 종이의 '적자')
    papers: [
      { id: 'dun', look: 'receipt', when: 'arrear > 0', key: 'late', title: '중앙신용청', sub: `독촉장 · ${day}`,
        rows: [{ label: '받는 곳', value: '섹터 7 정제소' }, { label: '낼 날', value: '이번 일요일' }, { label: '넘기면', value: `수수료 ${PCT}% · 강제 징수` }], total: { label: '밀린 이자', value: '{arrear}cr' },
        stamp: [{ text: '독촉', tone: 'blue' }], note: '이번 주 이자는 따로 셉니다' },
      { id: 'seized', look: 'receipt', when: 'seize_n > 0', key: 'seize_n', title: '중앙신용청', sub: `강제 징수 통지 · ${day}`,
        rows: [{ label: '밀린 이자', value: '−{seize_old}' }, { label: '지난주 이자', value: '−{seize_due}', when: 'seize_due > 0' }, { label: `수수료 ${PCT}%`, value: '−{seize_fee}' }, { line: true }, { label: '남은 소지금', value: '{credits < 0 ? "−" + abs(credits) : credits}cr' }], total: { label: '거둔 돈', value: '−{seize_sum}cr' },
        stamp: [{ text: '징수', tone: 'blue' }], note: '{credits < 0 ? "팔아서 메워 주십시오" : "모두 정리되었습니다"}' },   // 길면 도장에 가린다
    ],
    notices: [
      { id: 'dun', room: 'bank', when: 'arrear > 0', key: 'late', go: 'shop', title: '독촉장 · 밀린 이자 {arrear}cr', text: `지난 일요일의 이자가 들어오지 않았습니다. 이번 일요일까지 내 주십시오.\n그날 밤을 넘기면 그 주 이자까지 합쳐 수수료 ${PCT}%를 얹고, 소지금에서 바로 거둡니다.` },
      { id: 'seized', room: 'bank', when: 'seize_n > 0', key: 'seize_n', go: 'shop', title: '강제 징수 {seize_sum}cr', text: '밀린 이자 {seize_old}cr{seize_due > 0 ? " · 지난주 이자 " + seize_due + "cr" : ""} · 수수료 {seize_fee}cr을 소지금에서 거뒀습니다.\n{credits < 0 ? "모자란 " + abs(credits) + "cr은 물건을 팔아 메워 주십시오." : "밀린 이자가 모두 정리되었습니다."}' },
    ],
    todo: [
      { when: 'credits < 0', text: '소지금이 마이너스 {abs(credits)}cr다 — 물건을 팔아 메워야 다시 살 수 있다', tab: 'shop', tone: 'bad' },
      { when: `${SUN} and arrear > 0`, text: '독촉장의 날 — 오늘 밤을 넘기면 {seize_next}cr을 소지금에서 강제로 거둬 간다', tab: 'shop', tone: 'bad' },
      { when: `not (${SUN}) and arrear > 0`, text: '📮 독촉장 — 밀린 이자 {arrear}cr. 일요일 밤까지 내면 수수료가 없다', tab: 'shop', tone: 'bad' },
    ],
    /** 현황 한 줄에 붙는 말 */
    line: `{arrear > 0 ? " · 밀린 이자 " + arrear + "cr(독촉장이 와 있다 — 일요일 밤을 넘기면 강제 징수)" : ""}`,
    minus: '{credits < 0 ? "(마이너스 — 강제 징수로 모자란 돈, 팔아서 메우기 전에는 아무것도 못 산다)" : ""}',
  };
}

module.exports = { buildCollect, PCT };
