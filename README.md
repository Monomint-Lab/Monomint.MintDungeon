# 민트 던전 · Mint Dungeon (MonoMint NO.09)

같은 심볼을 **한 붓으로 이어** 공격·방어·회복을 하고, 적이 예고한 다음 공격을 보고 칠지 막을지 정하며 20개 스테이지를 내려가는 턴제 퍼즐 던전 RPG입니다.

- 무료 · 설치 없음 · 로그인 없음 · 결제 없음
- 모바일 한 손(드래그·탭) + PC(마우스·키보드 방향키/Enter, 스킬 1·2·3)
- 외부 이미지·소리 파일 없음: 인라인 SVG + CSS, 소리는 Web Audio 칩튠 합성(`sfx.js`)
- 기록은 이 브라우저 `localStorage`(`monomint.dungeon.v1`)에만 저장, 서버 없음
- KO/EN 전환 (가이드는 한국어)
- 오늘의 던전(날짜 시드 5스테이지, 하루 3번) · 금고와 영구 강화 6종 · 유물 12종 · 몬스터 도감 (v1.1.0)
- 스테이지 20(보스 5·10·15·20, 적 14종) · 난이도 3단 순한 민트/기본/진한 민트 (v1.2.0)
- 오프라인 캐시(https에서 설치·북마크 플레이) · itch.io 업로드용 ZIP 빌드 (v1.3.0)
- 빠른 스와이프·대각선 보정·진동 손맛, 첫 판 3단계 안내(건너뛰기 가능), itch.io 스크린샷 스크립트 (v1.4.0)
- 새 보스 3종(늪 어미·폭풍 사제·쌍둥이 파수꾼, 스테이지 5·10·15에 번갈아) · 업적 20개 · 칩튠 효과음 · 릴리즈 노트/체크섬까지 만드는 itch.io 빌드 (v1.5.0)
- 금고 「능력치·스킬 트리」 탭(스킬 3종 × 3단계) · 오늘의 던전 날짜별 규칙 4종과 연속 클리어 · 스킬 길게 눌러 효과 보기·시트 끌어 닫기 (v1.6.0)
- 결과 공유 카드(공유·이미지 저장) · 8자리 시드 코드로 같은 던전 해 보기, 지난 오늘의 던전 연습 (v1.7.0)
- 도감 「몬스터·유물」 탭 · 다시 할 수 있는 30초 튜토리얼 (v1.7.1)
- 약·강·결정타 타격감 · 판 밖으로 끌어 취소 · 왼손 배치 · 칩튠 배경음악 2곡, 브라우저 QA CI (v1.8.0)
- 잇는 동안 길이 배율 표시 · 5칸·8칸에서 궤적이 굵어지고 빛나는 붓 힘 단계 · 안드로이드 단계 진동 (v1.8.1)
- 결과 창 「다음 목표」: 지금 금고로 살 수 있는 강화·가장 싼 강화까지 남은 골드·가장 가까운 업적, 「금고 열기」 바로가기 (v1.9.0)
- 출정 전 캐릭터 3종(기사·도적·현자, 고유 패시브·스킬 할인) · 콤보 피버(강한 턴 3연속 → 2턴 검 ×1.5) · 몬스터 공격 예고·박치기·베기·투사체 · 피격 비네트·넉백·데미지 팝업·저HP 맥박 · 새 효과음 10개와 피버 음악 (v2.0.0)
- 도적 「검 붓 2번마다 치명타 ×1.4」·현자 회복 ×1.1로 세 캐릭터 밸런스 재조정, 모바일 첫 터치 소리 깨우기 보강, 예고 중 피격 모션이 가려지던 문제 수정, `sitemap.xml` 추가 (v2.0.1)
- 안드로이드(동작 줄이기·WebView)에서도 타격·피격·콤보 이펙트가 보이도록 수정, 첫 소리가 오디오 깨어남을 기다렸다 재생, 경쾌한 던전 어드벤처 배경음악 3곡으로 교체 (v2.0.2)
- 해외 포털 준비: itch.io·CrazyGames·Playgama·GameDistribution 감지(`portal.js`), 포털에서는 허브 링크 숨김·공유 카드 주소를 포털 페이지로, 보상형 광고는 꺼진 자리만 (v2.1.0)

설계: [`docs/GDD.md`](docs/GDD.md) · 변경 기록: [`CHANGELOG.md`](CHANGELOG.md)

## 실행

정적 파일이라 빌드가 없습니다. 아무 정적 서버로 루트를 열면 됩니다.

```bash
npx http-server -p 8080 .
# http://localhost:8080/
```

## 검증

```bash
node --test tests/*.test.js          # 규칙 엔진 테스트
node tools/sim.js 200 1              # 밸런스 시뮬레이션 (봇 200판)
node tools/sim.js 200 1 6            # 영구 강화 전부 Lv 6일 때
node tools/sim.js 200 1 0 daily      # 오늘의 던전 규칙
node tools/sim.js 200 1 10 normal easy  # 영구 강화 최대 + 순한 민트
npm ci                               # jsdom 26 설치 (package.json에 고정)
node tools/smoke-dom.mjs             # 브라우저 없이 화면 흐름 스모크
node tools/qa.mjs                    # Playwright 실브라우저 QA (390/320/1280 × KO/EN)
node tools/build-itch.mjs            # itch.io 업로드용 ZIP + 릴리즈 노트 + SHA256SUMS → dist/ (업로드는 직접)
npm run release                      # 테스트 + 스모크 + 위 빌드
node tools/sim.js 200 1 10 normal normal new  # 새 보스만 나오게 (old면 원래 보스만)
node tools/shots.mjs                 # itch.io 스크린샷 8장 → dist/shots/ (로컬 Playwright·Chromium 필요)
```

## 파일

| 파일 | 역할 |
| --- | --- |
| `core.js` | 규칙·수치·시드·적 패턴 (순수 함수, Node/브라우저 공용) |
| `game.js` | 화면·입력·소리·저장·업적 카운터·GA4 이벤트·광고 자리 훅(꺼짐) |
| `sfx.js` | 칩튠 효과음 엔진 `MDSfx` (Web Audio, 파일 없음, Node 테스트 가능) |
| `i18n.js` | KO/EN 사전 (`assets/i18n.js`보다 먼저 로드) |
| `index.html`, `style.css` | 게임 화면 |
| `guide.html` | 가이드·공략·FAQ |
| `sw.js` | 오프라인 캐시 (https 최상위 창에서만 등록) |
| `manifest.webmanifest` | 홈 화면 추가용 앱 정보 |
| `docs/itch.md` | itch.io 페이지 자료(영어 본문·태그·스크린샷 순서·점검표) |
| `tools/shots.mjs` | itch.io 스크린샷 자동 촬영 (로컬 Playwright) |
| `docs/releases/` | 버전별 업데이트 글(영문 Devlog·한국어 안내) |
| `assets/` | MonoMint 공용 brand.css·i18n.js·아이콘 (Web-Arcade에서 복사) |

## 원칙

100% 오리지널 코드와 그림 · 개인정보 수집 없음(GA4 외 추적 없음) · 도박·현금성 보상 없음 · 보상형 광고 없음 · 전투 중 광고 없음.

## 라이선스

MIT — `LICENSE` 참고.
