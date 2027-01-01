// v1.78.2 — 첫 메시지가 빈 카드의 알림에 달린 단추. 화면 조작을 허락한 리수(가짜)에 통째로 띄운다. 알림이 뜨고 걷히는 것은 test-greeting.js
const { boot, until, J } = require('./fixtures/fake-risu');
const R = [], ck = (n, c, x = '') => R.push([!!c, n, x]);
const BOT = (ui = {}) => ({
  simcore: '0.1', meta: { name: '첫 메시지 시험' }, vars: [{ id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 }, { id: 'front', label: '전위', type: 'enum', init: '없음', enum: ['없음', '아린'] }],
  party: { label: '태블릿', icon: '📟', empty: '없음', slots: [{ var: 'front' }] }, promptState: { template: '체력 {hp}' },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }] }], start: true, panels: true, ...ui },
});
(async () => {
  const LOST = /첫 메시지가 비어 있어/, CHIP = /class="sim-hit sim-hitopen-party"[^>]*>📟 태블릿</;
  let w = await boot({ schema: BOT(), screen: true, chars: [{ firstMessage: '' }] });
  ck('★ 부팅하자마자 알림과 태블릿 단추가 같이 뜬다', await until(() => LOST.test(w.strip || '') && CHIP.test(w.strip)), w.strip);
  await w.send('안녕', '답이다.'); ck('첫 말을 보내면 걷힌다', await until(() => !LOST.test(w.strip || '')), w.strip);
  w = await boot({ schema: BOT({ panels: false }), screen: true, chars: [{ firstMessage: '' }] });
  ck('패널 단추를 안 쓰는 봇은 까닭만', await until(() => LOST.test(w.strip || '')) && !/sim-hitopen/.test(w.strip), w.strip);
  w = await boot({ schema: BOT(), screen: true, click: false, chars: [{ firstMessage: '' }] });
  ck('화면 조작을 허락하지 않았으면 못 누르는 단추를 안 보여 준다', await until(() => LOST.test(w.strip || '')) && !/sim-hitopen/.test(w.strip), w.strip);
  w = await boot({ schema: BOT(), screen: true, chars: [{ firstMessage: '첫 아침이다. 앞마당에 안개가 깔려 있다.' }] });
  ck('첫 메시지가 있는 카드에는 아무 말도 없다', !LOST.test(w.strip || ''), w.strip);
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${J(x)}`);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
