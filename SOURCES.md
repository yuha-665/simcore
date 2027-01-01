# SimCore 소스 지도

`simcore.plugin.js`(리수에 넣는 번들)의 원본. 번들은 늘 `node build.js` 산출물과 바이트까지 같다 — `node tools/check.js`가 빌드하고, 넣고, 시험까지 돌린다.

## 자리

| 자리 | 무엇 |
|---|---|
| `core/*.js` | 엔진과 편집기(아래 모듈 지도). 순수한 쪽 — 리수를 모른다 |
| `adapter/risu-plugin.js` | 리수와 붙는 자리 — `//@` 머리말, 훅, 패널, 태블릿, VN 전체화면, 소리 |
| `build.js` | 묶기 → `dist/simcore.plugin.js` + `playground.html`. 새 모듈은 `CORE`에 넣어야 실린다 |
| `tools/check.js` | 고치고 나면 돌리는 것 전부 |
| `tools/unbundle.js` | 번들을 직접 고친 판을 소스로 되돌린다 |
| `tools/release.js` | 배포 — 공개 리포 `../simcore-release`에 번들 · CHANGELOG.md · 다리 zip |
| `tools/cli-bridge/` | 이 PC의 Claude Code · Codex 다리 |
| `test/run-tests.js` · `테스트/test-*.js` | 코어 단위 시험 · 기능별 시험(일부는 크롬). `테스트/fixtures/` = 기준 자료 |
| `docs/` | 설계 `design-*` · 계획 `plans/` · 점검 기록 · `업데이트-기록.md` |
| `베리디아/` `얼헌/` `아틀리에/` `바이오로이드/` `설원/` | 봇 — 생성기를 고치고 돌린다 |
| `배포/` | 공지 · 가이드 원고 |

## 모듈 지도

모듈마다 파일 머리에 무엇이고 왜 있는지가 적혀 있다. 이 표는 어디를 열지만 알려 준다(`test-guide`가 `build.js`의 `CORE`와 대 본다).

| 모듈 | 무엇 | 설계 |
|---|---|---|
| **바닥** | | |
| `expr` | 조건식 · 계산식의 파서와 평가기 |  |
| `rng` | 씨앗으로 정해지는 난수 — 리롤해도 같은 눈 |  |
| `store` | 스냅샷 저장(pre · send · out) |  |
| `time` | 시간 · 달력 셈, 표시 꼴 | `docs/design-시간.md` |
| `engine` | 턴 처리의 심장 — 전송 · 응답 단계, 보조 지시문, 답 읽기. 전부 순수 함수 |  |
| `session` | 스냅샷 규약과 파이프라인 순서 |  |
| `render` | 상태창 HTML · CSS 가두기 | `docs/design-UI-크롬.md` |
| **스키마를 아는 자리** | | |
| `fields` | 🧱 칸 표 — 새 칸은 여기 한 줄이 경고 · AI 규격 · 편집기 칸이 된다 | `docs/design-기초공사.md` |
| `refs` | 변수 참조·쓰기와 효과 목록 — 편집기·패치·진단·되감기 공용 | |
| `spec` | 신기능 규격 글과 예제(AI가 읽는다) | `docs/design-기초공사.md` |
| `validate` | 검증 · 아는 키 표 · 켜진 절 목록 |  |
| `diagnose` | N턴 굴려 보고 죽은 콘텐츠 찾기 |  |
| `patch` | AI가 준 부분 수정 얹기 · 비교 | `docs/design-ai-왕복-패치.md` |
| `profile` | 🔀 한 봇에 판 여러 벌 | `docs/design-프로필.md` |
| `bundle` | 🧩 번들 조각 · 업데이트 병합 | `docs/design-번들-조각.md` |
| `github` | GitHub 봇 업데이트 · 공개 번들 주소와 버전 확인 | `docs/GitHub-봇-업데이트.md` |
| `templates` | 내장 템플릿 16종 |  |
| **규칙이 있는 기능** | | |
| `fight` | 전투 안무 | `docs/design-주사위-선택지.md` |
| `choice` | 보조가 쓰는 갈림길 | `docs/design-갈림길-확장.md` |
| `scenario` | 막과 해금 | `docs/design-시나리오레이터.md` |
| `secret` | 🔒 비밀 | `docs/design-비밀.md` |
| `checkpoint` | ⏪ 되감기 | `docs/design-조퇴악녀.md` |
| `front` | 🎭 무대 뒤 | `docs/design-조퇴악녀.md` |
| `gauge` | 사건 게이지 · 징조 · 사건 줄기(v1.70.0) |  |
| `sample` | 🎲 추첨 | `docs/design-추첨.md` |
| `schedule` | 📅 주간 일정 · ⏩ 빨리 가기 | `docs/design-바이오로이드-타이쿤.md` |
| `sheet` | 🪪 동적 시트 | `docs/design-동적-시트.md` |
| `assets` | 에셋 팩 · 이미지 태그 | `docs/design-에셋-슬롯.md` |
| **게임 패널** | | |
| `party` | 편성표 · 업그레이드 · 물건 | `docs/design-편성표.md` |
| `tablet` | 📟 태블릿(party.nav: apps) | `docs/plans/2026-12-22-태블릿-화면.md` |
| `calendar` | 달력 |  |
| `board` | 게시판 |  |
| `messenger` | 메신저 — 방 · 연락처 · 첫 답장 |  |
| `msgrapp` | 💬 태블릿 안 톡방 화면 | `docs/design-바이오로이드-톡방.md` |
| `stream` | 🔴 라이브 방송 — 규칙 | `docs/design-바이오로이드-라이브.md` |
| `streamview` | 🔴 라이브 방송 — 화면 |  |
| `castfx` | 🎆 라이브 후원 연출 — 단계 · 목표 · 영수증의 그림과 CSS |  |
| `castsound` | 🔔 후원 연출 · 업적의 소리 — 그 자리에서 만든다 |  |
| `achieve` | 🏅 업적 — 규칙 · 기록 | `docs/design-업적.md` |
| `calview` | 📅 달력 — 달 · 한 해 화면의 그림 |  |
| `achview` | 🏅 업적 — 알림과 업적 벽의 그림 |  |
| `gazette` | 📰 주간 신문 — 나오는 날 · 표 · 원고 부탁과 거두기 · 지난 호 | `docs/plans/2026-12-27-주간-신문.md` |
| `gazetteview` | 📰 신문 한 장의 그림 — 태블릿 앱 | 같은 문서 |
| `arcade` | 🕹️ 놀이판 — 언제 열리고 누가 앉나 · 씨앗 · 끝난 판 적기 | |
| `arcadeview` | 🕹️ 놀이판 — 판을 고르는 화면(태블릿 앱) | |
| `playroom` | 🎲 여섯 놀이의 규칙 — 오목 · 체스 · 도둑잡기 · 포커 · 다트 · 당구 | |
| `playroomview` | 🎲 여섯 놀이의 화면 — 대타 · 얼굴 그림 | |
| `playwatch` | 🎮 게임기의 규칙 — 함대전 · 경주 · 격투 | |
| `playwatchview` | 🎮 게임기의 화면 | |
| `letters` | 💌 손편지 — 글 속의 편지 읽기 · 편지지 · 무대의 봉투 · 편지함 | `docs/plans/2026-12-27-손편지.md` |
| `outside` | 🛡 남의 정규식 — 프리셋 · 모듈의 화면용 정규식에 안 걸리게 CSS와 글머리를 다듬는다 |  |
| `papers` | 🧾 결과 종이 — 규칙 · 찍기 | `docs/plans/2026-12-26-결과-종이.md` |
| `paperview` | 🧾 결과 종이 — 영수증 · 상자 · 쪽지 · 증명서 · 관계 카드의 그림 |  |
| `bond` | 💞 관계 단계 — 하루 상한 · 둘만의 장면 · 태도 | `docs/design-바이오로이드-인연.md` |
| `bondview` | 💞 관계 단계 — 인연 앱의 그림 |  |
| `shop` | 상점 · 환전 |  |
| `quest` | 의뢰판 |  |
| `map` | 🗺️ 지도 | `docs/design-지도.md` · `docs/design-지도-여러장.md` |
| `route` | 🚉 노선도 |  |
| `led` | 💡 전광판 글자 |  |
| `led-font` | 전광판 글꼴(허락 전문 포함) |  |
| **메시지 화면** | | |
| `vn` | 🎬 VN 무대 — 컷 · 묶음 · 표정 효과 | `docs/design-VN-무대.md` |
| `bgm` | 🎵 배경음악 고르기 |  |
| `exits` | 🚪 VN 무대에서 누가 언제 내려가나 (v1.69.0) |  |
| `start` | 🎮 첫 화면 · 게임 방법 | `docs/design-바이오로이드-첫화면.md` |
| **만들기 도구** | | |
| `editor` | 블록 편집기 · AI 어시스턴트 | `docs/design-내장-AI-생성.md` |
| `fieldform` | 칸 표에서 그리는 편집기 칸 | `docs/design-기초공사.md` |
| `typed` | 칸에 적은 글 읽기 — 수 · 범위 · 표 |  |
| `redraw` | 편집기를 다시 그릴 때 — 미루기 · 눌렀던 것 · 초점 |  |
| `bible` | 🧑‍🎨 봇 제작 설정집 | `docs/design-봇제작-대화.md` |

서로 부를 때: 상수 · 검증 · 표시 조각은 제 모듈에, 엔진 함수를 쓰는 로직은 `engine.js`에 둔다(순환 require를 피한다 — `fight.js`가 본보기).

## 번들을 직접 고쳤을 때

1. `node tools/unbundle.js simcore.plugin.js` — 소스로 되돌린다
2. `node tools/check.js` — 바이트까지 같은지 보고 시험한다 (번들이 손으로 고친 판인데 1을 빠뜨리면 멈춘다)

## 따로 돌리는 시험

```bash
node test/smoke-plugin-mock.js  # 모의 리스 API 위 통합 (playwright)
node test/smoke-playground.js   # 플레이그라운드 화면 (playwright)
node test/check-lua-bridge.js   # 생성한 루아 브리지의 문법 (playwright + luaparse)
```

## 빌려 온 것

| 자리 | 출처 | 라이선스 | 어떻게 |
|---|---|---|---|
| `core/editor.js` `STATUS_DESIGN_GUIDE`·`STATUS_DESIGN_LAYOUT` (v1.22.0) | [Hallmark](https://github.com/Nutlope/hallmark) (Nutlope / Together AI) · [Anthropic frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) | MIT · Apache-2.0 | 상태창에 해당하는 원칙만 골라 한국어로 **새로 썼다** (원문 전재 없음). 웹 페이지용 절(히어로·스크롤·사진)은 뺐다 |
| `core/editor.js` `STATUS_MATERIALS` 재질 10종 (v1.22.0) | Hallmark `skills/hallmark/references/themes/` — almanac·vellum·newsprint·darkroom·terminal·blueprint·garden·kiln·sticker·midnight (커밋 407fa68, 2026-11-05) | MIT — Copyright (c) 2026 Hallmark contributors | 테마의 재질 설명과 색 토큰(oklch → hex)을 상태창 클래스에 옮기고, 웹폰트를 기기 글꼴로 바꿨다. CSS는 새로 짰다 |

Hallmark MIT 고지: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files
(the "Software"), to deal in the Software without restriction … The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software. (전문: https://github.com/Nutlope/hallmark/blob/main/LICENSE)
