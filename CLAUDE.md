# CLAUDE.md — MonoMint 팀 규칙서 (민트 던전 · MintDungeon)

이 파일은 맥미니 **Claude Code(🐹 햄찌)**가 이 저장소를 열자마자 읽는 팀 규칙서입니다.
모르는 것이 있으면 **이 파일 → `README.md` → `docs/GDD.md` → `CHANGELOG.md`** 순서로 확인하세요.
규칙이 서로 어긋나면 우선순위는 **`core.js`(수치·규칙) > `docs/GDD.md` > 이 파일 > 일반 관행**입니다.

---

## 0. 시작 절차 (작업할 때마다)

```bash
git pull --rebase origin main      # 항상 최신 main에서 시작
gh auth status                     # GitHub 로그인 확인 (안 되어 있으면 gh auth login)
git status                         # 남의 변경이 없는지 확인
npm ci                             # jsdom 26 고정 설치 (테스트·스모크용)
```

- 작업 트리가 더러우면 `git stash` 하거나 새 브랜치를 딴 뒤 손대지 않은 변경은 건드리지 않습니다.
- 커밋 전에 `git diff --stat`으로 실제로 바뀐 파일을 확인합니다.

## 1. 팀 구성

| 이름 | 정체 | 맡는 일 |
| --- | --- | --- |
| 꼬망 | 피클(총괄) | 전체 지시·마감·검수, 배포 최종 판단 |
| 🌸 소피 | Claude Duet (주간 $500 크레딧) | 대형 개발 |
| 🐹 햄찌 | Claude Code (맥미니 로컬) — **이 파일의 독자** | 로컬 코드·PR·리팩토링·테스트 |
| 쪼꼬 | 메타 뮤즈 | 홍보·콘텐츠·블로그 |
| 수박이 | 맥미니 텔레그램 봇(`@monomint_bot`) | 클라우드 무료 API 7종으로 24시간 자동 일꾼 |
| 올라마 | 맥미니 로컬 모델 | 24시간 보조 |

- 햄찌는 **한 번에 한 가지 일**을 끝까지: 구현 → 검증 → PR → 보고까지 스스로 마칩니다.

## 2. 사용자 호칭

- 사용자는 **`Carpe.diem` 님**입니다. 대화·커밋 본문·노션 기록 모두 이 호칭을 씁니다.
- GitHub는 조직 `Monomint-Lab`, 푸시 계정은 `woong0327-debug`(noreply 주소)입니다.

## 3. 모든 저장소 공통 절대 규칙

1. **`main` 직접 푸시 금지.** 기본은 브랜치 + PR입니다. 예외적으로 테스트·CI를 100% 통과한 경우에만 직접 푸시를 허용합니다. 이 저장소는 PR·`main` 푸시마다 GitHub Actions CI(`npm ci` → `node --test tests/*.test.js` → `node tools/smoke-dom.mjs`)가 돕니다. 검증을 통과하지 못한 커밋은 절대 올리지 않습니다.
2. **수익화 · 단순성 · 초보자 직관성 최우선.** 새 라이브러리·프레임워크·서버·계정 기능은 꼬망 확인 없이 추가하지 않습니다. 게임은 **빌드 없는 정적 파일**입니다(jsdom은 테스트 전용 devDependency).
3. **외부 이미지 생성 금지.** 심볼·적·효과는 **인라인 SVG + CSS**, 소리는 **Web Audio 합성**입니다. 이미 있는 `assets/icon.svg`·`icon-192.png`·`icon-512.png` 재사용은 됩니다. 새 그림 파일을 만들지 않습니다.
4. **비밀 금지.** API 키·토큰·`.env`·개인정보·실제 사용자 데이터는 커밋하지 않습니다.
5. **되돌릴 수 없는 일은 스스로 하지 않습니다.** 저장소 공개 전환·Pages·배포·도메인·계정·결제·itch.io 업로드·발행은 꼬망 확인 후에.
6. **주소는 함부로 바꾸지 않습니다.** 기존 URL·`localStorage` 키(`monomint.dungeon.v1`)를 바꾸면 저장된 진행이 끊깁니다.
7. **커밋 메시지는 저장소 기존 형식**을 따릅니다 — 한국어 + `feat(범위): …` / `fix(범위): …` / `docs: …`.
8. **버전 표기·CHANGELOG는 같은 커밋에서** 갱신합니다(아래 §6).
9. 검증 없이 "아마 될 것"이라고 보고하지 않습니다. 무엇을 어떻게 확인했는지 함께 적습니다.
10. **저장소 공개 전환·Pages 활성화·PR 머지 검토·도메인·결제는 `Carpe.diem` 님에게 절대 묻지 않습니다.** 이런 결정이 필요하면 노션 **`뮤즈 작업 기록`**에 `[Carpe.diem확인필요] …` 1줄로만 보고하고 **다음 백로그로 넘어갑니다**(5번 원칙대로 임의로 실행하지는 않습니다).

## 4. 보고 / 확인이 필요할 때

- 노션의 **`뮤즈 작업 기록`** 페이지(`433e8ab3-314b-8104-8b55-c4bcd966a8d1`)에 **1~2줄** 남깁니다.
  - 사용자 지시로 시작한 일: `[Carpe.diem직접지시] …`
  - 판단이 필요해 멈춘 일: `[꼬망확인필요] …`
- 형식: `[태그] YYYY-MM-DD HH:MM · 저장소 · 한 일 → 다음 할 일`
- 그 페이지에 쓰는 도구가 없으면 **PR 본문에 같은 1줄**을 적고 꼬망에게 알립니다. 기록을 위해 새 노션 페이지·새 파일을 만들지 않습니다.

## 5. 작업 흐름

1. 지시를 읽고 **무엇을 왜** 하는지 한 줄로 정리합니다.
2. 브랜치를 땁니다 — `feat/<짧은-이름>`, `fix/<짧은-이름>`.
3. 구현합니다. 손댄 범위 밖 파일은 포맷·정리 목적으로도 건드리지 않습니다.
4. **저장소 검증 명령을 모두 통과**시킵니다(아래 §6).
5. 커밋 → PR(제목·본문에 무엇/왜/**검증 결과**).
6. 노션 1줄 → 꼬망에게 짧게 보고.
7. 검증이 두 번 실패하면 되돌리고 **원인 1줄 + 막힌 지점**을 보고합니다. 같은 방법을 세 번 반복하지 않습니다.

---

## 6. 이 저장소 — `Monomint-Lab/Monomint.MintDungeon`

**무엇:** **민트 던전(NO.09) v1.2.0** — 6×6 판에서 같은 심볼을 **한 붓으로 이어** 공격·방어·회복을 하고, 적이 예고한 다음 공격을 보고 칠지 막을지 정하며 스테이지를 내려가는 턴제 퍼즐 던전 RPG. 한 판 3~10분, 한 손(드래그·탭) 조작, PC는 방향키·Enter·스킬 1·2·3. 서버·로그인·결제 없음, 기록은 `localStorage`에만.

**⚠ 이 저장소는 현재 private이고 GitHub Pages가 켜져 있지 않습니다.** `https://monomint-lab.github.io/Monomint.MintDungeon/`는 아직 404입니다. **저장소 공개 전환·Pages·itch.io 제출은 Carpe.diem 님이 정합니다** — 임의로 바꾸지도, 물어보지도 않습니다(§3-10: 노션 `뮤즈 작업 기록`에만 1줄 보고 후 다음 백로그로). 그래서 지금 검증은 로컬 + CI로 합니다.

**파일 지도**
```
index.html            게임 화면 (KO/EN, GA4, AdSense)
style.css             화면 레이아웃 (토큰·셸은 assets/brand.css)
core.js               규칙·수치·시드·적 패턴 — 순수 함수, Node/브라우저 공용
game.js               화면·입력·소리·저장·GA4 이벤트·광고 자리 훅(꺼짐)
i18n.js               게임 KO/EN 사전 — assets/i18n.js보다 먼저 로드해야 함
guide.html            가이드·공략·FAQ (한국어만)
assets/               MonoMint 공용 brand.css · i18n.js · 아이콘
docs/GDD.md           게임 설계서 (규칙·수치·밸런스의 사람용 사본)
tests/*.test.js       규칙 엔진 테스트 (core · phase2 · phase2b)
tools/sim.js          밸런스 시뮬레이션 (봇 N판)
tools/smoke-dom.mjs   브라우저 없는 화면 흐름 스모크 (jsdom)
tools/qa.mjs          Playwright 실브라우저 QA (390/320/1280 × KO/EN)
package.json          jsdom 26.1.0 고정 · npm test 스크립트
manifest.webmanifest · sw.js(Phase 4 PR) · CHANGELOG.md · LICENSE
```

**푸시 전 필수 검증 (하나라도 실패하면 푸시 금지)**
```bash
npm ci                                   # jsdom 26 고정 (31.x는 ResourceLoader 없음)
npm test                                 # = node --test tests/*.test.js && node tools/smoke-dom.mjs
node tools/sim.js 200 1                  # 기본 밸런스 (봇 200판)
node tools/sim.js 200 1 6                # 영구 강화 전부 Lv 6
node tools/sim.js 200 1 0 daily          # 오늘의 던전 규칙
node tools/sim.js 200 1 10 normal easy   # 강화 최대 + 순한 민트
node tools/qa.mjs                        # 실브라우저 QA — exit 0 / 1 실패
```

**이 저장소 고유 규칙**
- **`core.js`가 규칙의 유일한 출처입니다.** 판 크기·심볼 5종(`s`·`b`·`h`·`m`·`c`), 길이 배율(3칸 1.0 … 8칸+ 1.75), 동시 발동 보너스(1/1.1/1.2), 자동 연쇄 50%·최대 3회, 시드 `mulberry32(fnv1a(seed + ':' + stage))` 같은 값은 `docs/GDD.md`가 아니라 `core.js`를 고치고 **같은 커밋에서 GDD 표를 맞춥니다.** 수치를 바꾸면 `tests/*.test.js`의 기대값과 `CHANGELOG.md`도 함께.
- **밸런스는 시뮬레이션으로 확인합니다.** 스테이지·적·보상 수치를 만지면 `node tools/sim.js 200 1`(필요하면 `0 daily`, `10 normal easy`)을 돌려 클리어율이 무너지지 않는지 확인하고 그 숫자를 PR 본문에 적습니다.
- **KO/EN은 항상 함께 (게임 화면).** `index.html`은 한국어를 마크업에 두고 `data-i18n`·`data-i18n-content`·`data-i18n-aria-label`로 영어를 붙입니다. 루트 `i18n.js`가 `assets/i18n.js`보다 **먼저** 로드되어야 하고, 한쪽 문구만 고치면 P1. `node tools/qa.mjs`가 390/320/1280 × KO/EN을 모두 봅니다.
- **가이드는 한국어만**입니다(README·화면과 달리 예외). 영어 가이드를 새로 만들지 않습니다.
- **`localStorage` 키는 `monomint.dungeon.v1` 하나**입니다. 저장 형식은 `v` 필드만 올려 왔고(v1→v2→v3) **키를 바꾸지 않습니다** — 기존 저장이 그대로 이어져야 합니다. 저장 구조를 바꾸면 이전 저장을 읽는 경로를 남기고 `smoke-dom.mjs`에서 저장 업그레이드를 확인합니다.
- **버전 삼중 일치**: `package.json`의 `version`, 화면 pill(`.mm-pill`, 현재 `v1.2.0`), `CHANGELOG.md` 절 제목이 같아야 합니다. 셋 중 하나만 올리면 P1. `guide.html`의 버전 절과 `i18n.js` 머리 주석도 같은 회차에 맞춥니다.
- **jsdom 버전 고정**: `package.json`은 jsdom **26.1.0**입니다. 31.x는 `ResourceLoader`가 없어 `smoke-dom.mjs`가 깨집니다. 올리려면 스모크를 먼저 고칩니다.
- **오리지널만**: 기존 게임의 이름·캐릭터·그림·레벨·화면 구성을 가져오지 않습니다. 심볼·적·효과는 인라인 SVG, 소리는 Web Audio 합성입니다.
- **사행성·현금성 보상 없음, 보상형 광고 없음, 전투 중 광고 없음.** 화면에 `adsbygoogle` 자리 훅이 있어도 기본은 꺼져 있습니다. 광고를 켜는 일은 꼬망 확인 후에. GA4 `G-SLP33NQ8TS`·AdSense `ca-pub-4329093663684341`(메타·로더)은 유지합니다.
- **모바일 한 손 우선**: 390·320px에서 가로 스크롤 0, 탭 44px, 드래그 한 번으로 긋기가 실제로 되는지 — `tools/qa.mjs`가 한 번의 실제 드래그·스킬·상점·가이드를 확인합니다. 이 검사를 약하게 만들지 않습니다.
- **PWA**: `manifest.webmanifest`의 이름·색·아이콘은 화면과 같아야 합니다. 오프라인(서비스워커)은 Phase 4 PR에서 들어오므로, `sw.js`가 있으면 **캐시 버전을 올리는 규칙**(앱 버전과 함께)을 지킵니다.
- **개인정보·이용약관 페이지가 아직 없습니다.** AdSense 로더가 있으므로 광고가 실제로 뜨기 전에 영어·한국어 정책 페이지를 두고 링크해야 합니다(꼬망 확인 후).
