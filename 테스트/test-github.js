'use strict';
// GitHub 번들 업데이트 — 실제 서버나 리수 저장소 없이 주소, 응답, 교체 전 검사를 확인한다.
const assert = require('node:assert/strict');
const G = require('../core/github');
const url = 'https://raw.githubusercontent.com/owner/repo/main/file.json';
const path = 'https://github.com/owner/repo/blob/main/folder/한글.json';
const id = 'b_demo', name = '봇', stamp = (rev) => ({ url, id, rev });
const entry = (bundleUpdate) => ({
  comment: '⚙simcore',
  content: JSON.stringify({ simcore: '0.1', meta: { name, bundleUpdate }, vars: [] }),
});
const char = { globalLore: [entry(stamp(1))] }, fresh = { globalLore: [entry()] };
const incoming = { simcoreBundle: 1, id, rev: 2, name, lorebook: [entry(), { comment: '설정', content: '본문' }] };
const ok = () => ({ ok: true }), prepare = (fields, target = char) => G.prepare(target, { ...incoming, ...fields }, url, ok);
const response = (fields = {}) => ({
  status: 200, ok: true, headers: new Headers(), url, text: async () => JSON.stringify(incoming), ...fields,
});
const api = (fields) => ({ nativeFetch: async () => response(fields) });
const cases = [], test = (label, run) => cases.push({ label, run });

test('공개 raw 주소와 한글 파일의 GitHub 보기 주소를 같은 형식으로 만든다', () => {
  assert.equal(G.rawUrl(url), url);
  const target = url.replace('file', 'folder/' + encodeURIComponent('한글'));
  assert.equal(G.rawUrl(path), target);
  assert.equal(G.rawUrl(target), target);
});
test('다른 호스트, 인증 정보, 쿼리, 경로 탈출, 구분자와 제어 문자를 거른다', () => {
  for (const bad of [
    url.replace('https:', 'http:'), url.replace('.com/', '.com.example.org/'), url.replace('://', '://user@'),
    url + '?q=x', url + '#ref', path.replace('/blob/', '/tree/'), 'https://example.org/owner/repo/main/file.json',
    ...['./file.json', '../file.json', '%2e%2e/file.json', 'a%2fb.json', 'a%5Cb.json', 'a%0Ab.json', 'a%00b.json', 'a.js']
      .map((file) => url.replace('file.json', file)),
  ]) assert.throws(() => G.rawUrl(bad), bad);
});
test('GET 한 번으로 JSON을 읽고, 본문이나 인증 정보를 보내지 않는다', async () => {
  const calls = [];
  const data = await G.fetchBundle({ nativeFetch: async (s, opts) => { calls.push([s, opts]); return response(); } }, url);
  assert.deepEqual(data, incoming);
  assert.equal(calls.length, 1);
  const [target, options] = calls[0];
  assert.equal(new URL(target).origin + new URL(target).pathname, url);
  assert.equal(options.method, 'GET');
  assert.ok(options.body == null && !new Headers(options.headers).has('Authorization'));
});
test('미지원, HTTP 오류, 다른 출처로 이동, 잘못된 JSON은 적용 후보에서 뺀다', async () => {
  for (const a of [{}, api({ status: 404, ok: false }), api({ redirected: true, url: 'https://example.org/file.json' }),
    api({ text: async () => '<html>오류</html>' })]) await assert.rejects(async () => G.fetchBundle(a, url));
});
test('가져오기와 본문 읽기가 각각 너무 오래 걸리면 멈춘다', async () => {
  const delay = (x) => new Promise((resolve) => setTimeout(() => resolve(x), 150));
  for (const a of [{ nativeFetch: () => delay(response()) }, api({ text: () => delay(JSON.stringify(incoming)) })])
    await assert.rejects(async () => G.fetchBundle(a, url, 10));
});
test('길이 헤더 없이 온 과대 JSON도 거른다', async () => {
  await assert.rejects(async () => G.fetchBundle(api({ text: async () => ' '.repeat(32 * 1024 * 1024) + JSON.stringify(incoming) }), url));
});
test('새 판과 첫 연결의 교체 사본에 출처를 기록하고 원본은 그대로 둔다', () => {
  const original = JSON.stringify([char, fresh, incoming]);
  for (const c of [char, fresh]) {
    const p = prepare({}, c);
    assert.equal(p.status, 'new');
    assert.deepEqual(JSON.parse(p.data.lorebook[0].content).meta.bundleUpdate, stamp(2));
    assert.deepEqual(p.data.lorebook[1], incoming.lorebook[1]);
  }
  assert.equal(JSON.stringify([char, fresh, incoming]), original);
});
test('같은 판과 이전 판을 구분하고, 출처가 일치하는 다음 판을 허용한다', () => {
  assert.equal(prepare({ rev: 1 }).status, 'current');
  assert.equal(prepare({}, { globalLore: [entry(stamp(3))] }).status, 'older');
  assert.equal(prepare({ lorebook: [entry(stamp(2))] }).status, 'new');
});
test('다른 번들, 조각, 잘못된 판, 깨진 스키마와 다른 출처를 거부한다', () => {
  for (const fields of [
    { id: 'b_other' }, { simcoreBundle: 2 }, { rev: -1 }, { rev: 1.5 }, { rev: undefined },
    { lorebook: [] }, { lorebook: [{ comment: '⚙simcore', content: '{' }] },
    ...[{ ...stamp(2), id: 'b_other' }, stamp(3), { ...stamp(2), url: url.replace('owner', 'other') }]
      .map((source) => ({ lorebook: [entry(source)] })),
  ]) assert.throws(() => prepare(fields));
  assert.throws(() => G.prepare(char, incoming, url, () => ({ ok: false, errors: ['검증 실패'] })));
});
test('첫 연결 시 봇 이름이 다르면 중지한다', () => {
  const other = { globalLore: [{ ...entry(), content: entry().content.replace('봇', '다른 봇') }] };
  assert.throws(() => prepare({}, other));
});

test('제목이 같아도 첫 연결에서 서로 다른 인원판을 섞지 않는다', () => {
  const crew = (n) => ({ ...entry(), content: JSON.stringify({ simcore: '0.1', meta: { name }, schedule: { crew: Array.from({ length: n }, (_, id) => ({ id })) } }) });
  const original = { globalLore: [crew(20)] }, release = { globalLore: [crew(17)] };
  assert.throws(() => prepare({ lorebook: release.globalLore }, original), /20명.*17명/);
  assert.throws(() => prepare({ lorebook: original.globalLore }, release), /17명.*20명/);
  assert.equal(prepare({ lorebook: release.globalLore }, release).newCrew, 17);
});
test('제작자용 내보내기는 사본에만 주소와 변경 내용을 남기며 같은 주소에서 다음 판을 받는다', () => {
  const first = G.forExport(incoming, path, '첫 배포', ok);
  const next = G.forExport({ ...incoming, rev: 3 }, path, '두 번째 배포', ok);
  const from = G.rawUrl(path), installed = { globalLore: first.lorebook };
  assert.equal(G.prepare(installed, next, from, ok).prev, 2);
  assert.equal(G.prepare(installed, next, from, ok).data.note, '두 번째 배포');
  assert.equal(G.sourceOf(G.baseOf(incoming.lorebook).schema), null);
  assert.throws(() => G.prepare(installed, next, url, ok));
  assert.throws(() => G.prepare(installed, next, from, () => ({ ok: false })));
});

(async () => {
  let passed = 0;
  for (const { label, run } of cases) {
    try { await run(); passed++; } catch (err) { console.error('✗ ' + label, err); process.exitCode = 1; }
  }
  console.log('[test-github] ' + passed + '/' + cases.length + ' 통과');
})();
