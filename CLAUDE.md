# ⚾ 야구 라이브 중계 시스템 (baseball-live)

유튜브 라이브용 야구 중계 시스템. 노트북 한 대로 **카메라 5대 합성 + 중계 그래픽 + 기록 + 유튜브 송출**까지 처리하고, 휴대폰으로 기록·장면 전환을 한다.
사용자는 한국어를 쓴다. **답변·UI 문구·커밋 메시지·문서는 모두 한국어**로 작성한다.

## 구성 요소
| 경로 | 역할 | 실행 위치 |
|---|---|---|
| `site/public/index.html` | 사이트 전체(단일 파일, 빌드 없음). 해시로 화면 전환 | Cloudflare Worker 정적 자산 |
| `site/src/worker.js` | `/ws/:room` → Durable Object `Room`(경기방 실시간 동기화·PIN 인증), 나머지는 정적 자산 | Cloudflare |
| `site/wrangler.jsonc` | Worker 설정(DO 바인딩 `ROOM`, 자산 `ASSETS`, SQLite DO 마이그레이션) | |
| `송출도우미/server.js` | 브라우저 합성 영상(WebM) → FFmpeg → 유튜브 RTMPS. `ws://127.0.0.1:8890` | 방송 노트북(Node) |
| `tools/*.ps1`, `1~4_*.bat` | 윈도우 설치·경기 시작·재배포·장비 점검 자동화 | 방송 노트북 |
| `tests/*.spec.mjs` | Playwright 종단 테스트(가상 카메라·테스트 송출 포함) | 개발 PC |
| `docs/설계서.md` | 조작 화면 디자인(색 토큰·버튼 크기·단축키·길게 누르기) | |

## 화면(해시 모드) — `index.html` 하나로 동작
| URL | 모드 | 코드 위치 |
|---|---|---|
| `/` 또는 `/#control` | 기록 컨트롤(탭: 중계·라인업·기록지·설정) | 맨 아래 데스크톱 UI 섹션 |
| `/#m?room=코드&pin=번호` | 휴대폰 간편 입력 | `MOBILE CONTROLLER (#m)` |
| `/#studio` | 방송 스튜디오(카메라 5슬롯·장면·전환·송출) | `BROADCAST STUDIO (#studio)` |
| `/#overlay?room=코드` | OBS용 투명 오버레이(보기 전용) | `RECEIVER (overlay / stage)` |
| `/#stage` | 카메라+오버레이(구버전 호환) | 같은 RECEIVER |

⚠️ 같은 페이지에서 해시만 바꾸면 **다시 로드되지 않는다**. 테스트에서 모드를 바꿀 땐 `reload()` 필요.

## index.html 내부 지도 (위→아래 순서)
1. **디자인 토큰 CSS**: `.stage[data-theme=…]` 4테마(dark·light·navy·green). 그래픽 좌표계는 **1920×1080 고정**.
2. **경기방 동기화** `NET`, `netConnect(role,onState)`, `netPush()`, `netJoin()`, `netBadge()`
   - 역할 `ctl`(PIN 필요, 상태 전송) / `view`(보기 전용). 상태 전체(S)를 통째로 보내는 last-write-wins.
   - 오프라인 중 입력은 `NET.pending` → 재연결 시 로컬 상태를 우선 전송.
3. **상태 모델** `defaults()` → `S = {gameId, settings, teams{away,home}, view, game, stats, pstats, plays, subs}`
   - `teams.X = {name, short, color, roster[{id,no,name}], lineup[{pid,pos,hist[{pid,pos}]}], pitcher, pitchers[]}`
   - `game = {started, ended, inning, half, balls, strikes, outs, chg, chgBy, bases[pid|null ×3], line{away[],home[]}, hits, errors, bi}` — `chg`=3아웃 공수교대 대기 시각(3초 뒤 `flushChg()`, 대기를 건 창 `chgBy`=`CID`가 실행, 없으면 6초 뒤 다른 기록 창)
   - `stats[pid]`(타자), `pstats[pid]`(투수), `plays[]`(문자중계), `subs[]`(교체)
   - `view = {scene(pre|live|break|final), showBatter, showLine, showTicker, showEv, ticker, ev{text,sub,ts}, studio{…}, sreq{t,id,ts}}`
   - localStorage 키: `bbcast-v2`(경기), `bbcast-archive-v2`(보관함), `bbcast-studio2`(스튜디오 설정), `bbcast-room`·`bbcast-pin-<방>`
4. **HTML 오버레이 렌더러** `ovHTML()`, `lineTable()`, `renderEv()` — OBS 오버레이·컨트롤 미리보기용
5. **캔버스 그래픽 렌더러** `makeCanvasGfx()` — 방송 스튜디오 송출 화면용
6. **경기 로직** `RES`(결과 표), `doPA(code)`, `GAME`(볼·스트·파울 등), `runnerAct()`, `force()`, `addOuts()`, `endHalf()`, `doAct(action)` 라우터
7. **동기화·렌더 연결** `localSync()`, `broadcast()`, `commit(soft)`, `applyIncoming(s, fromRoom)`, `renderUI`(모드별로 교체)
8. **스튜디오** `CFG`, `RT`(카메라 런타임), `openCam()`, 테스트 소스(`drawBars`, 파일), `go()/pick()/take(cut)` 전환, `drawPvw()`(PVW 화면), `FTB`/`setFtb()`(화면 검게), `onState()` 자동 연출, 리플레이(`RING`·`replayGo()`), `qList()/qSend()`(자막 바로 보내기), `startStream()/onEnded()` 송출. 화면은 `[data-stab]` 탭 2개: `#stAir`(방송)·`#stPrep`(준비, 설정 ①~⑧)
9. **휴대폰** `renderM()`, 시트(`resSheet`, `runnerSheet`, `camSheet`, `lineupSheet`…)
10. **데스크톱 컨트롤** `renderLive/renderLineup/renderReport/renderSettings`, `openSub()`(교체), `openRoom()`(QR)

## 반드시 지킬 규칙
- **예능 자막은 렌더러가 1개다.** `drawCaption()`(700×160 로컬 좌표, 화면 2배)을 오버레이(`#capb` 캔버스)와 스튜디오 `makeCanvasGfx()`의 `caption()`이 함께 쓴다. 스타일 5종 `CAP_STYLES`(navy3d·blueBrush·fireTwoTone·redStamp3d·vintageRed), 항목 `{id,cat,style,subTag,part1,part2}`는 `S.captions`, 송출 상태는 `S.view.cap={on,item,ts,dur,pos}`. 등장 효과는 CSS `@keyframes cap*`와 `CAP_KF`가 짝이다. `CAP_*` 상수는 `defaults()`보다 위에 둔다(TDZ).
- **그래픽은 렌더러가 2개다.** 스코어보드·타자바·라인스코어·배너 등을 바꾸면 `ovHTML()`(HTML)와 `makeCanvasGfx()`(캔버스)를 **둘 다** 같은 모양으로 고친다. → `/broadcast-graphics` 스킬 참고
- **3아웃은 바로 넘기지 않는다**: `addOuts()`는 `g.chg`를 걸고, 공수교대는 `flushChg()`에서만. 대기 중 다른 입력은 `doAct()`가 먼저 교대시킨다. 경기 종료·수동 조정은 대기를 취소한다.
- **결과 종류를 추가·변경**하면 `RES`, `doPA`, 데스크톱 버튼, 단축키 `KEYS`, 휴대폰 `R2`, 스튜디오 자동연출 정규식(`onState`의 타구 판정), 기록지/CSV를 함께 고친다. → `/scoring-rules` 스킬 참고
- 모드 분기(`if(MODE==='studio'){…return}`, `#m`) **안에서 쓰는 함수가 그 아래 `const`/`let`을 참조하면 TDZ 오류**가 난다. 공용 상수는 분기보다 위에 둔다(예: `SUBT`).
- **상태 변경은 반드시 `commit()`을 거친다.** `commit()`이 리비전 `S.rev`를 올리고, `applyIncoming()`·오버레이는 `rev`가 더 낮은(오래된) 상태를 무시한다. 같은 브라우저의 컨트롤·스튜디오가 경기방과 BroadcastChannel 두 경로로 같은 상태를 받기 때문에 이 순서 보장이 없으면 장면이 되돌아가는 버그가 생긴다(2026-12-01 수정).
- 상태 구조를 바꾸면 `defaults()`에 기본값을 추가한다(`merge()`가 예전 저장값과 합쳐 줌). 저장 형식이 깨지는 변경이면 localStorage 키 버전을 올린다.
- 카메라는 deviceId가 바뀔 수 있으므로 **장치 이름(`devLabel`)으로 다시 찾는** 로직을 유지한다.
- 송출 규격(유튜브 권장): H.264 · **CBR** · **키프레임 2초** · AAC 48kHz 스테레오. `송출도우미/server.js`의 `buildArgs()`에서만 바꾼다.
- 스튜디오 프레임은 **워커 타이머**로 돌린다(창이 가려져도 송출 유지). `requestAnimationFrame`으로 바꾸지 않는다.
- 비밀값(유튜브 스트림 키, PIN, 설정.json, **사이트 암호**)은 **절대 커밋하지 않는다**.
- **조작 화면 규칙**(→ `docs/설계서.md`): 색은 `:root`의 `--c-*` 토큰과 `k-*` 클래스로만 칠한다(색 하나 = 뜻 하나). 위험한 동작(경기 종료·종료 장면·FTB·방송 종료)은 `BH()`/`MH()`(`data-hold`) 길게 누르기 버튼으로 만들고 단축키를 주지 않는다. 장면 단축키는 `SFK`(F1~F4·F6~F9, F5·F11·F12 제외)를 기록 창(원격 `sreq`)과 스튜디오가 함께 쓴다. `SFK`·`BH`는 모드 분기보다 위에 있다(TDZ). 기록 창: Shift+1~5 = 스튜디오 카메라, F10 = 리플레이, 7·8·9 = 3·2·1루 주자 진루(Alt = 아웃), O = 낫아웃(`dk3`, 직전 3번째 스트라이크를 되돌린 뒤 `KN`), Shift+F = 번트파울(`bfoul`). 스튜디오: 1~5 카메라, Space 전환, Enter 즉시 컷, B/F10 리플레이, Esc 자막 내리기. 기록 창: I·Q = 타자 정보·하단 자막, ? = 단축키 도움말, ` = 자막 창.
- **자막 창**(`openCapDeck()`, 기록 창 전용): 크롬 Document PiP(안 되면 `window.open` 팝업)에 기록 창이 직접 그린다. **자막 송출 키(1~9 슬롯·↑↓ Enter·/·Esc, 분류 Alt+Q~O(`DECK_CK`, `CAP_CATS` 순서 고정)·←→·Tab)는 자막 창 안에서만** 동작하고, 기록 창·스튜디오에는 자막 송출 키를 두지 않는다(키는 포커스된 창 하나에만 들어가므로 기록 키와 겹치지 않음). 자막 창의 글자 키는 기록하지 않고 안내만. 송출 후 기록 창으로 포커스를 자동으로 돌리지 않는다(다음 숫자 키가 안타로 기록될 위험). 슬롯은 자막 항목의 `hk`(1~9), `capSlots()`(hk가 하나도 없으면 앞 9개) — 모드 분기보다 위.
- **리플레이**(스튜디오 전용, 상태 `S`에 저장하지 않음): `frame()`에서 그래픽 전 화면을 `rcv`(1280×720)에 복사 → `RING`(2초마다 새 `MediaRecorder`, 최근 20조각) → `replayGo()`가 `MARKS`(스튜디오가 새 `plays`를 받은 시각) 기준 조각을 `playReplay()`로 재생. 조각 교체는 `frame()`의 `ringTick()`(워커 타이머). 원격은 `sreq {t:'replay'}`, 상태 표시는 `S.view.studio.rep`(0 꺼짐·1 녹화·2 재생). REPLAY 배지는 스튜디오 캔버스 전용(`repBadge`)이라 `ovHTML()`에는 넣지 않는다.
- **휴대폰 무선 카메라**: `#cam` 모드(휴대폰) → `netConnect('cam')` → `{t:'sig'}` 메시지로 offer/answer/tally/bye를 경기방 DO가 중계(`relay`) → 스튜디오 `onPhoneSig`가 `PHONES[slot]` 생성, 카메라 슬롯 `dev:'phone'`. 영상은 WebRTC P2P(STUN만, TURN 없음 → 같은 와이파이 전제). cam 역할은 `set` 불가.
- **사이트 암호**는 Cloudflare 비밀값 `SITE_PASSWORD`로만 설정한다(코드·wrangler.jsonc·문서에 실제 값 금지). Worker(`site/src/worker.js`)가 쿠키 `bb_auth`(=HMAC 열쇠)로 모든 요청을 잠그고, `?key=열쇠` 링크(휴대폰 QR·OBS 주소)는 쿠키를 심은 뒤 주소에서 지운다. 로컬 `wrangler dev`에는 `--var SITE_PASSWORD:…`(테스트는 `test-pass-1234`).
- **설정 저장**: `settingsBundle()`/`applyBundle()` — 팀·경기설정·자막·스튜디오(`bbcast-studio2`). 스트림 키(`key`)는 서버·파일 어디에도 넣지 않는다. 서버 저장은 `/__settings`(Durable Object `__settings__`), 암호가 켜져 있을 때만.
- 외부 CDN 의존을 늘리지 않는다(예외: Pretendard, 예능 자막 글꼴 — Google Fonts의 Black Han Sans·Do Hyeon·Noto Sans KR).
- 코드 스타일: 기존처럼 압축된 바닐라 JS, 프레임워크·빌드 도구 도입 금지(사용자 승인 없이).

## 명령
```bash
npm run setup        # 처음 1회: 의존성 + Playwright 크롬 설치
npm run dev          # 로컬 사이트 http://127.0.0.1:8787 (wrangler dev, Durable Object 포함)
npm run helper:test  # 송출 도우미를 "파일 저장" 테스트 모드로 실행 (유튜브 대신 임시 폴더에 저장)
npm run check        # 문법 검사 (index.html 스크립트, worker.js, server.js)
npm test             # check + Playwright 종단 테스트 전체 (서버 자동 실행)
npm run deploy       # 수동 배포 (평소엔 git push로 자동 배포)
```

## 배포
- GitHub `shrimpfri-beep/baseball-live`의 **main에 push → Cloudflare Workers Builds가 자동 배포** (루트 디렉터리 `site`, 배포 명령 `npx wrangler deploy`).
- 운영 주소: https://baseball-live.hamzzi2026.workers.dev
- push 전에는 반드시 `npm test` 통과. 배포 후 운영 주소에서 `/`, `/#m`, `/#studio` 로딩 확인.

## 테스트 방식
- Playwright가 `wrangler dev`(8787)와 송출 도우미 테스트 모드(8890)를 자동으로 띄운다.
- 크롬 가상 카메라(`--use-fake-device-for-media-stream=device-count=3`)와 스튜디오 **🧪 테스트 화면/🎞 테스트 영상 파일** 소스로 카메라 없이 검증한다.
- 송출 테스트는 출력 파일을 FFmpeg로 분석해 **1920×1080·30fps·H.264·AAC·키프레임 2초 간격**을 확인한다.
- 실제 유튜브 송출·실제 카메라 연결은 자동 테스트로 확인할 수 없다 → 사용자에게 "일부 공개 리허설"을 안내한다.

## Claude Code 도구 (이 저장소에 포함)
| 종류 | 이름 | 용도 |
|---|---|---|
| 스킬(명령) | `/dev` `/test` `/release` `/game-day-check` | 개발 서버, 테스트, 배포, 경기 당일 점검 |
| 스킬(자동 참고) | `broadcast-graphics`, `scoring-rules` | 그래픽·기록 로직 수정 규칙 |
| 서브에이전트 | `broadcast-qa` | 방송 사고 관점 변경 검토 + 테스트 |
| 훅 | PostToolUse → `node scripts/check.mjs --hook` | 핵심 파일 편집 직후 문법 검사(실패 시 차단) |
| 권한 | `.claude/settings.json` | 테스트·git 조회는 자동 허용, push·배포는 확인, 설정.json 접근 금지 |

작업을 마치면 `npm test`를 돌리고, 결과와 "사람이 직접 확인할 것"을 함께 보고한다.

## 사용자 환경
- 방송 노트북: **윈도우**, 크롬. 카메라: 윈도우에 카메라로 보이는 장치 최대 5대 → CAM 1~5 (특정 기종 가정 금지)
- 사용자는 개발자가 아니다. 결과는 쉬운 한국어로, 무엇을 눌러야 하는지 단계별로 설명한다.
