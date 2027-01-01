'use strict';
// 공개 GitHub 전체 번들. URL은 직접 고르며 카드를 여는 것만으로는 요청하지 않는다.
const B = require('./bundle');
const { BASE_COMMENT } = require('./profile');
const MAX = 16 * 1024 * 1024;
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const revOK = rev => Number.isSafeInteger(rev) && rev > 0;
const invalid = () => { throw new Error('공개 GitHub의 .json 파일 주소를 넣어 주세요. 보기(blob) 또는 Raw 주소만 받고 로그인 정보·쿼리·#은 받지 않아요.'); };

// URL을 파싱하기 전에 루트 탈출·인증 정보·포트 등을 거부한다. 요청할 호스트는 고정한다.
function rawUrl(input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  const m = /^https:\/\/(github\.com|raw\.githubusercontent\.com)\/([^?#\\\x00-\x1f]+)$/i.exec(raw);
  if (!m || raw.length > 2048) invalid();
  const parts = m[2].split('/').map(part => {
    let s;
    try { s = decodeURIComponent(part); } catch { invalid(); }
    if (!s || s === '.' || s === '..' || /[%/\\?#\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s)) invalid();
    return s;
  });
  if (m[1].toLowerCase() === 'github.com' && parts.splice(2, 1)[0] !== 'blob') invalid();
  if (parts.length < 4 || !/^[a-z\d-]+$/i.test(parts[0]) || !/^[\w.-]+$/.test(parts[1]) || !/\.json$/i.test(parts[parts.length - 1])) invalid();
  const url = 'https://raw.githubusercontent.com/' + parts.map(encodeURIComponent).join('/');
  if (url.length > 2048) invalid();
  return url;
}

async function fetchBundle(api, input, timeoutMs = 25000) {
  const url = rawUrl(input);
  if (typeof api.nativeFetch !== 'function') throw new Error('이 환경에서는 외부 파일을 받을 수 없어요. 파일을 직접 받아 [번들 넣기]를 써 주세요.');
  const large = '번들이 16MB를 넘어요. 파일을 직접 받아 [번들 넣기]를 써 주세요.';
  async function read() {
    const r = await api.nativeFetch(url, { method: 'GET', headers: {}, redirect: 'error', credentials: 'omit', cache: 'no-store', requestTimeoutMs: timeoutMs, logFetch: false });
    if (!r.ok) throw new Error('GitHub 응답 ' + r.status + ' — 공개 저장소와 파일 주소를 확인해 주세요.');
    if (r.redirected || (r.url && r.url !== url)) throw new Error('요청과 다른 주소로 이동해 중단했어요.');
    if (Number(r.headers?.get?.('content-length')) > MAX) throw new Error(large);
    const body = await r.text();
    if (body.length > MAX || new TextEncoder().encode(body).length > MAX) throw new Error(large);
    try { return JSON.parse(body.replace(/^\ufeff/, '')); }
    catch { throw new Error('응답이 JSON 파일이 아니에요. GitHub에 올린 전체 번들을 확인해 주세요.'); }
  }
  let timer;
  try {
    return await Promise.race([read(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('GitHub 응답이 늦어요. 잠시 뒤 다시 확인해 주세요.')), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

function sourceOf(s) {
  const cfg = s?.meta?.bundleUpdate;
  if (cfg == null) return null;
  if (!B.validBundleId(cfg.id) || !revOK(cfg.rev)) throw new Error('봇에 기록된 업데이트 정보가 올바르지 않아요.');
  return { url: rawUrl(cfg.url), id: cfg.id, rev: cfg.rev };
}

function baseOf(lore) {
  const entries = Array.isArray(lore) && lore.filter(x => x?.comment === BASE_COMMENT);
  if (!entries || entries.length !== 1) throw new Error('카드와 전체 번들에 ⚙simcore가 하나씩 있어야 해요.');
  const entry = entries[0];
  let schema;
  try { schema = JSON.parse(entry.content); } catch { throw new Error('⚙simcore JSON을 읽을 수 없어요.'); }
  if (!isObj(schema) || !isObj(schema.meta) || typeof schema.meta.name !== 'string' || !schema.meta.name.trim()) throw new Error('스키마에 봇 이름이 필요해요.');
  return { schema, entry };
}

// 설치 출처와 받은 판을 같은 로어북에 적으면 카드 이동과 교체 되돌리기도 함께 따라간다.
// 제작자는 내보내는 사본에만 붙인다. 원격 파일이 이후 요청 주소를 다른 곳으로 돌릴 수 없다.
function stamp(data, url, base) {
  const { schema, entry } = base;
  schema.meta.bundleUpdate = { url, id: data.id, rev: data.rev };
  const next = { ...entry, content: JSON.stringify(schema) };
  return { ...data, lorebook: data.lorebook.map(x => x === entry ? next : x) };
}

function forExport(data, input, note, validateSchema) {
  const base = baseOf(data.lorebook);
  if (!validateSchema(base.schema).ok || !B.validBundleId(data.id) || !revOK(data.rev)) throw new Error('검증된 스키마와 유효한 번들 ID·버전이 필요해요.');
  const out = stamp(data, rawUrl(input), base);
  if (note?.trim()) out.note = note.trim().slice(0, 1000);
  if (new TextEncoder().encode(JSON.stringify(out, null, 2)).length > MAX) throw new Error('GitHub용 번들은 16MB까지 지원해요. 파일 배포는 [번들 내보내기]를 써 주세요.');
  return out;
}

function prepare(char, data, input, validateSchema, previous = null) {
  const url = rawUrl(input);
  if (!isObj(data) || data.simcoreBundle !== 1 || !B.validBundleId(data.id) || !revOK(data.rev))
    throw new Error('ID와 버전이 있는 심코어 전체 번들만 지원해요. 조각은 [번들 넣기]를 써 주세요.');
  if (B.hasBadKey(data) || !Array.isArray(data.lorebook) || data.lorebook.some(x => !isObj(x) || (x.content != null && typeof x.content !== 'string')))
    throw new Error('로어북이나 번들 형식이 잘못됐어요.');
  for (const key of ['regex', 'regexAdd']) {
    if (Object.hasOwn(data, key) && (!Array.isArray(data[key]) || data[key].some(x => !isObj(x)))) throw new Error('정규식 목록이 잘못됐어요.');
  }
  const current = baseOf(char.globalLore).schema, incoming = baseOf(data.lorebook);
  const source = sourceOf(current), remote = sourceOf(incoming.schema);
  if (source && (source.id !== data.id || source.url !== url)) throw new Error('연결한 번들 ID나 주소와 달라요. 배포처가 바뀌었다면 새 파일을 확인하고 [번들 넣기]로 교체하세요.');
  if (!source && current.meta.name.trim() !== incoming.schema.meta.name.trim()) throw new Error('처음 연결할 때는 현재 봇과 번들의 스키마 이름이 같아야 해요.');
  // 같은 제목의 배포판과 개인판이 서로 다른 인원 구성으로 배포되기도 한다.
  const oldCrew = current.schedule?.crew?.length || 0, newCrew = incoming.schema.schedule?.crew?.length || 0;
  if (!source && oldCrew !== newCrew) throw new Error('현재 봇(' + oldCrew + '명)과 번들(' + newCrew + '명)의 인원이 달라요. 같은 판인지 확인하고, 인원 변경이 맞다면 첫 설치는 [번들 넣기]를 써 주세요.');
  if (remote && (remote.url !== url || remote.id !== data.id || remote.rev !== data.rev)) throw new Error('번들에 적힌 주소·ID·버전이 요청한 파일과 달라요.');
  if (B.hasBadKey(incoming.schema) || !validateSchema(incoming.schema).ok) throw new Error('동봉한 ⚙simcore 스키마 검증에 실패했어요. 심코어 버전도 확인해 주세요.');
  const prev = source?.rev ?? (previous?.format === 1 && previous.id === data.id && revOK(previous.rev) ? previous.rev : 0);
  const status = data.rev === prev ? 'current' : data.rev < prev ? 'older' : 'new';
  return { status, prev, oldCrew, newCrew, name: incoming.schema.meta.name, data: stamp(data, url, incoming) };
}

module.exports = { rawUrl, fetchBundle, sourceOf, baseOf, forExport, prepare };
