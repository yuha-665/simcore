// 🛡 남의 정규식 (v1.78.1) — 리수는 플러그인이 낸 화면에도 프리셋 · 모듈 · 카드의 화면용 정규식을 건다(display 훅 → CBS → 정규식 → <style> 해석).
// 그 정규식은 글만 있을 줄 알고 쓴 것이라 우리 CSS의 따옴표를 대사로, 우리 틀을 지울 생각으로 본다. 정규식을 막을 길은 없으니 안 걸리는 꼴로 낸다.
// 실사고 2027-01-01: 소악마 모듈 — 큰따옴표 대사를 상자로 감싸는 것이 CSS에 <div>를 넣어 `CSS ERROR: Unexpected "/" found.`, `# Response` 앞을 지우는 것이 VN 무대를 통째로 지웠다.

// 왼쪽부터 처음 맞는 것. url · CBS({{…}}, 세 겹까지)는 그대로 둔다
const STR = '"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"|\'(?:[^\'\\\\\\n]|\\\\[\\s\\S])*\'';
const CSS_TOKEN = new RegExp([
  '\\[([\\w-]+)([*^$~|]?=)(?:(["\'])([A-Za-z][\\w-]*)\\3|(' + STR + '))',   // 선택자의 [이름="값"]
  '\\{\\{(?:[^{}]|\\{\\{(?:[^{}]|\\{\\{[^{}]*\\}\\})*\\}\\})*\\}\\}', 'url\\((?:' + STR + '|[^)"\'\\n]*)\\)',
  '(' + STR + ')', '/\\*[\\s\\S]*?\\*/', '\\[[\\w-]+\\*=', '(?<!\\|)\\*',
].join('|'), 'g');
/**
 * 뜻은 그대로 두고 한 줄짜리 꾸미기("대사" · *강조*)가 짝을 못 짓게 한다 — 따옴표와 *를 한 줄에 둘이 없게 벌린다. 줄바꿈을 넣어도 되는 자리만 쓴다:
 * 문자열 속의 \⏎는 없는 것으로 치고, * 앞 · [ ] = 안쪽 · 문자열 뒤의 빈칸은 뜻이 없다. 이름뿐인 선택자 값은 따옴표를 떼고, 주석은 뺀다.
 */
function safeCss(css) {
  const src = String(css ?? '');
  return src.replace(CSS_TOKEN, (m, attr, op, _q, name, quoted, str, at) => {
    if (attr) return (op === '*=' ? `[\n${attr}*=\n` : `[${attr}${op}`) + (name ?? quoted + '\n');
    if (str) return str.length > 2 ? str[0] + '\\\n' + str.slice(1).replace(/^\\\n/, '') + '\n' : str + '\n';
    if (m.startsWith('/*')) return /[\w%)]/.test(src[at - 1] ?? '') && /[\w%-]/.test(src[at + m.length] ?? '') ? ' ' : '';
    return m[0] === '[' ? `[\n${m.slice(1)}\n` : m === '*' ? '\n*' : m;   // 앞의 것은 따옴표를 안 쓴 [class*=…]
  });
}
/** HTML 안의 <style>마다 */
const safeStyles = (html) => String(html ?? '').replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, css, b) => a + safeCss(css) + b);

// 프롬프트가 답의 첫머리에 적게 하는 머리글. 모듈은 이 줄을 보고 그 앞(생각)을 전부 지운다 — 우리가 글 앞에 놓은 것까지
const REPLY_HEAD_RE = /(?<![^\s*>])#{1,6}[*\t ]*(Response|응답|応答|响应|OOC)[*\t ]*\r?$/gim;
const INDEX_LINE_RE = /^[ \t]*#{1,6}[*\t ]*Chatindex\b[^\n]*(?:\n|$)/gim;   // 번호 줄 — 늘 지워지는 줄이라 VN의 한 쪽을 내주면 빈 대사창이 된다
const isOoc = (m) => m[1].toUpperCase() === 'OOC';
/** 머리글을 걷는다. 그 앞에 적힌 것은 생각이니 리수가 접어 주는 <Thoughts>로. 글 앞에 무엇을 놓을 때만 부른다 */
function openReply(text) {
  const src = String(text ?? ''), heads = [...src.matchAll(REPLY_HEAD_RE)];
  if (!heads.length) return src.replace(INDEX_LINE_RE, '');
  const named = (s) => s.replace(REPLY_HEAD_RE, '**$1**');   // 또 나온 머리글은 글자만 남긴다 — 하나라도 남으면 모듈이 거기까지 지운다
  const cut = heads.filter((m) => !isOoc(m)).pop() ?? heads[0], before = src.slice(0, cut.index), after = named(src.slice(cut.index + cut[0].length)).replace(INDEX_LINE_RE, '').replace(/^\s+/, '');
  if (isOoc(cut) && /<m?img=/i.test(before)) return `${named(before)}**${cut[1]}**\n\n${after}`.replace(INDEX_LINE_RE, '');   // 글 뒤에 붙은 OOC — 앞이 본문이다
  const think = named(before).replace(/<\/?thoughts?(?:\s[^<>]*)?>/gi, '').replace(/^[\s*>]+|[\s*>]+$/g, '');
  return think ? `<Thoughts>\n${think}\n</Thoughts>\n\n${after}` : after;
}

module.exports = { safeCss, safeStyles, openReply };
