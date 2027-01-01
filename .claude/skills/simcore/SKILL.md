---
name: simcore
description: RisuAI · 포켓리스 · 리스바드용 시뮬레이션 엔진 플러그인 SimCore(심코어)의 개발 · 유지보수 지침. simcore.plugin.js나 그 소스(core/ · adapter/)를 고칠 때, 베리디아 · 얼헌 · 아틀리에 · 바이오로이드 · 설원 같은 SimCore 봇 스키마를 만들거나 고칠 때, 심코어 봇의 고장 제보를 볼 때, SimCore 가이드 · 업데이트 공지를 쓸 때 사용.
---

# SimCore

봇에 **숫자로 굴러가는 상태**를 붙이는 리수 플러그인. 스키마 하나로 변수 · 규칙 · 이벤트 · 상태창을 정하면, 메인 모델에는 상태 요약을, 보조 모델에는 "무엇이 바뀌었나"를 묻는 글을 보내고, 셈은 엔진이 한다.

이 문서는 뼈대다. 자세한 것은 「더 읽을 것」에서 **필요한 절만** 읽는다. 여기에 판마다 새 소식을 덧붙이지 않는다 — 기록은 `docs/업데이트-기록.md`, 사고의 사연은 `references/incidents.md`로 간다(`test-guide`가 이 파일의 크기를 본다).

## 시작할 때

- 리포는 `yuha-665/simcore`(비공개). 자리는 PC마다 다르다: `E:\0.Risu\simcore` · `E:\0.리수봇\simcore` · `C:\claude\simcore` 가운데 있는 것. 이 문서의 경로는 전부 리포 기준이다.
- **먼저 `git fetch`.** 집과 회사, 다른 세션이 같은 브랜치에 민다.
- 지금 판 = `adapter/risu-plugin.js`의 `//@version`. 실기를 기다리는 것 = `바이오로이드/집-점검표.md`의 `[ ]` 줄. 남은 정리 = `docs/plans/2026-12-25-공통화.md`.
- 정본은 `master`. 기능은 `feat/*`에서 만들고, **집 실기(진짜 리수에서 돌려 봄) 뒤 유저가 말하면** `--no-ff`로 합친다.

## 어디를 고치나

| 하려는 일 | 자리 |
|---|---|
| 엔진 · 편집기 | `core/*.js` — 모듈 지도는 `SOURCES.md` |
| 리수와 붙는 자리 — 훅 · 패널 · 태블릿 · VN 전체화면 · 소리 | `adapter/risu-plugin.js` (구간마다 `// ── 이름 ──` 머리) |
| 스키마에 새 칸 | `core/fields.js`(칸 표) 한 줄부터 → 그다음 엔진 (금지 #3) |
| 새 기능(절) 하나를 통째로 | `references/incidents.md` 끝의 「절을 새로 만들 때 같이 고칠 자리」 표를 옆에 두고 — 자리가 스무 곳쯤이고 대개 조용히 틀린다 |
| 봇 | 생성기만 고친다: `베리디아/estate-vars.js`(3분) → `make-bundle.js` · `얼헌/hunter-vars.js` → `convert-import.js` → `build-bundle.js` · `아틀리에/atelier-vars.js` · `바이오로이드/README.md` · `설원/README.md` |
| 이 PC의 Claude Code · Codex 다리 | `tools/cli-bridge/` (금지 #17 · #19 · #20) |
| 손대지 않는다 | `이전판/`(백업) · `dist/` · `playground.html`(산출물) · `simcore.plugin.js`(번들 — 직접 고친 판이면 `tools/unbundle.js`로 소스에 되돌린다) |

## 고치고 나면

```bash
node tools/check.js            # 빌드 → 번들 넣기 → 코어 시험 → 전체 시험. 실패와 건너뛴 것만 말한다
node tools/check.js vn tablet  # 이름에 든 시험만
```

1. **⚠ 건너뜀은 통과가 아니다.** 플레이라이트를 못 찾아 크롬 부분이 빠진 것이다 — `SIMCORE_PLAYWRIGHT`에 자리를 적고 다시 돌린다.
2. 봇 생성기를 고쳤으면 그 생성기도 돌린다(`검증: 통과`, ❗ 0).
3. 판을 올릴 땐 `//@version` · `//@display-name` · `docs/업데이트-기록.md` 맨 위 · `test-bundle`의 핀을 같이.
4. 겉을 안 바꾸는 정리는 `test-same`이 `--update` 없이 통과해야 한다. 갈라지면 `node 테스트/test-same.js HEAD`가 어디서인지 보여 준다.
5. AI에게 가는 글(규격서 · 지시문 · 어시스턴트 규약)을 고쳤으면 **고치기 전 · 뒤를 실제 모델로 견준다.** 글자 검사로는 안 잡힌다(본보기 `docs/plans/2026-12-24-기초공사.md` 2-3). 기본 규격서는 80KB 안(`test-aischema`).
6. 임포트용 사본도 바꾼다: 리포 옆 `플러그인/simcore.plugin.js`. 그리고 유저에게 **"다시 임포트하세요"**라고 말한다 — 안 하면 리수에서는 옛 판이 돈다. 새 판마다 리수가 권한을 다시 물으니 작은 수정은 한 판에 모은다.

7. **이 스킬도 같은 커밋에서 고친다.** 칸 · 탭 · 버튼 글자는 `test-guide`가 코드와 대 보지만, 동작이 바뀐 것은 못 잡는다 — 바뀐 기능의 이름으로 `references/`를 grep해 틀려진 문장을 고친다(옆에 덧붙이지 않는다). 공지를 게시했거나 배포 방식이 바뀌었으면 `references/publishing.md`의 「지금 상태」.

PowerShell의 `Set-Content` · `-replace`로 한글 파일을 고치지 않는다(인코딩이 깨진다). 커밋 메시지에 `"`를 넣지 않는다. 본문 · 코어에 줄머리 `//@`를 두지 않는다(리수가 머리말로 읽는다).

## 유저와 정한 것

- **커밋 · 푸시**(비공개 리포)는 고치면 한다. **배포**(`node tools/release.js` → 공개 리포)는 올리는 순간 모든 사용자에게 업데이트 단추가 뜬다 — 집 실기 뒤, 유저가 배포하자고 할 때만.
- 플러그인만 배포한다. 바이오로이드 · 설원 봇은 업데이트 글의 예시로만 보여 준다 (2026-12-24).
- 폰 실기를 부탁하지 않는다. 좁은 크롬 창으로 대신 본다 (2026-12-24).
- 유저가 "잘 됐다"고 해도 저장된 상태로 확인한다 (금지 #23).

## 하면 안 되는 것

번호는 코드 주석과 설계 문서가 부르니 바꾸지 않는다. 그 자리를 고치기 전에 `references/incidents.md`에서 **그 번호를 읽는다** — 전부 실제로 난 사고다.

1. `beforeRequest` · `afterRequest`에서 `type`을 안 보는 것 — 앱의 모든 LLM 요청에 걸린다. 우리 턴(`model`)이 아니면 아무것도 얹지 않는다.
2. 보조 호출을 system 한 통으로 보내거나 출력 상한을 고정하는 것 — 짧은 user 턴을 붙이고, 상한은 `engine.auxOutputBudget`.
3. 엔진에만 기능을 넣고 편집기 칸을 안 만드는 것 — 칸 표 한 줄이 경고 · AI 규격 · 편집기 칸을 같이 만든다.
4. 상태창 HTML에 고정 `id` · `name`을 박는 것 — 상태창은 메시지마다 그려진다. `{uid}`를 섞는다.
5. 새 진단 · 경고를 내장 템플릿과 저장소의 봇 전부에 안 돌려 보고 넣는 것 — 거짓 경보 0을 보고 넣는다.
6. 패널이 떠 있는데 `Risuai.alert` · `alertConfirm` · 권한 요청을 부르는 것 — 가려져서 조용히 거절되고, 권한 거절은 영구 저장된다. 확인은 패널 안 두 번 누르기로.
7. 엔진 예약 키(`time_epoch` · `scn_*` · `fight_*` · `sec_*` · `fr_*` · `re_*` · `bond_*` · `sim_profile`)를 스키마 변수로 만드는 것.
8. 시험이 소스의 구간을 잘라 돌린다는 것을 잊는 것 — 편집기 최상위나 표시된 구간에서 바깥 이름을 새로 쓰면 그 하니스에도 넣는다.
9. 상태창을 메인 모델이 읽는다고 믿는 것 — 메인이 값을 받는 길은 `promptState.template`뿐이다.
10. `skip_day`에 도약 상한을 두는 것 — 달력은 서사를 따라간다.
11. 에셋 이름에서 확장자를 `\.[a-z0-9]+$`로 떼는 것 — `이름.default`를 먹는다. 알려진 이미지 확장자만 뗀다.
12. 전투의 결착을 한 응답 안에 넣는 것 — 게이지에서 나오게 한다.
13. 에셋 `usage`에 "감정이 크게 변할 때만" 같은 조건을 적는 것 — 앞 응답에 그림이 없으면 계속 없다. 매 응답 할 일로 적는다.
14. 허가 없이 리수의 화면 · 데이터를 건드리는 것 — 기본층은 허가 없이 전부 돌고, 나머지는 물러날 길이 있는 확장층이다(`docs/design-권한-단계.md`). 루트 문서에 z-index 50 이상 금지.
15. 배포 번들의 `regex`로 남의 카드 정규식을 통째로 덮는 것 — 몇 개 얹을 땐 `regexAdd`.
16. 잘라 내는 상자(`overflow:hidden`) 안에 단추를 두는 것 — 글자만 접고 단추는 `flex:0 0 auto`.
17. 이 PC 다리(`cli`)를 편집기 생성(`callGenLLM`) 밖에서 쓰는 것.
18. 새 기능을 넣고 편집기 `FEATURE_MAP`에 줄을 안 넣는 것 — 어시스턴트가 그 기능을 모른다.
19. 배치 파일에 한글을 넣거나 LF로 두는 것 — ASCII + CRLF. 사용자가 실행할 파일은 사용자가 실행하는 방식으로 시험한다.
20. 다리를 아무나 부르게 열거나 Codex 샌드박스를 믿는 것 — 샌드박스는 쓰기만 막는다.
21. 상태창을 편집기 미리보기만 보고 믿는 것 — 채팅은 마크다운과 엄격한 CSS 해석을 한 번 더 탄다.
22. 동적 시트가 카드 · 로어북 · 페르소나에 쓰는 것 — 칸은 `state.sheets`에만 산다.
23. 보조 호출의 실패를 패널에만 적는 것 — 본문은 멀쩡히 오니 아무도 모른다. `auxAsk` → `meta.auxMiss` → 입력창 위 알림.
24. 패널 처리기가 턴 중인지(`turnBusy`) 안 보고 상태를 바꾸는 것 — 답이 오면 덮여 사라진다.
25. 응답을 처리하면서 "지금 채팅"을 묻는 것 — 보낼 때 잡은 `turn`만 쓴다. `session` · `schema` · `lastOutIndex`는 **보고 있는** 채팅의 것이다. 고쳤으면 `test-review12-flow` · `test-flow-random`.

## 더 읽을 것

| 언제 | 문서 | 읽는 법 |
|---|---|---|
| 스키마의 칸 · 문법 · 검증 규칙 | [references/schema.md](references/schema.md) | 크다. `grep -n "^## "`로 절을 찾아 그 절만 |
| 봇을 새로 짜거나 크게 고친다 · 어느 기능으로 만들지 고른다 | [references/bot-design.md](references/bot-design.md) | 전부 |
| 금지 목록의 까닭 · 엔진 안쪽 사정 | [references/incidents.md](references/incidents.md) | 해당 번호만 |
| 편집기 화면의 이름과 동작 | [references/editor.md](references/editor.md) | 해당 절만 |
| 내장 템플릿이 무엇을 열고 닫았나 | [references/templates.md](references/templates.md) | 예시를 고를 때 |
| 리수가 실제로 하는 일 | [references/risu-facts.md](references/risu-facts.md) | 훅 · 권한 · CSS · 스트리밍을 만지기 전에 해당 절 |
| 공지 · 가이드를 쓴다 · 배포한다 | [references/publishing.md](references/publishing.md) | 전부. 지난 공지와 배포는 `docs/배포-기록.md` |
| GitHub에서 봇을 업데이트 · 배포용 전체 번들 만들기 | [references/bot-design.md](references/bot-design.md) | GitHub 봇 업데이트 |
| 모듈 지도 · 번들 규약 · 빌려 온 것 | `SOURCES.md` | |
| 왜 이렇게 만들었나 | `docs/design-*.md` · `docs/업데이트-기록.md` | 판 번호나 기능 이름으로 grep |
| AI가 자주 틀리는 것(규격서의 근거) | `docs/ai-mistakes.md` | |
