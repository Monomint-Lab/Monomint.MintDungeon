# itch.io 페이지 초안 (v2.1.0)

업로드·공개는 대표(Carpe.diem) 몫입니다. 이 문서는 붙여 넣을 값, 찍을 화면, 공개 전에 볼 칸만 정리합니다. 계정 만들기, 약관 동의, 결제·후원 설정은 이 저장소에서 하지 않습니다.

## 1. 파일 만들기

```bash
npm ci
node tools/build-itch.mjs     # → dist/mint-dungeon-itch-v2.1.0.zip  (index.html이 루트, 애드센스 로더 없음)
                              #   + dist/release-notes-v2.1.0.md (CHANGELOG 해당 절) · dist/SHA256SUMS
npm run release               # 테스트 + 스모크 + 위 빌드를 한 번에
node tools/shots.mjs          # → dist/shots/*.png  (Playwright + Chromium 필요, tools/qa.mjs와 같은 조건)
```

**컴퓨터에 Node가 없을 때** — GitHub 저장소의 **Actions → itch.io build** 에서 가장 최근 실행을 열고, 아래 **Artifacts**의 `mint-dungeon-itch-v<버전>`을 내려받으면 위와 같은 ZIP·릴리스 노트·`SHA256SUMS`가 들어 있습니다(30일 보관). 게임 파일이 바뀐 커밋이 `main`에 들어갈 때마다 자동으로 만들어지고, 같은 화면의 **Run workflow** 버튼으로 바로 다시 만들 수도 있습니다. 내려받은 묶음 안의 `.zip` 파일 하나만 itch.io에 올리면 됩니다.

`tools/shots.mjs`는 로컬 서버에서만 돌고, 바깥으로 나가는 요청(GA4·애드센스)은 모두 막습니다. 그래서 스크린샷을 찍어도 방문 통계가 생기지 않습니다.

## 2. 프로젝트 설정 (Create new project)

| 칸 | 값 |
| --- | --- |
| Title | Mint Dungeon |
| Project URL | `mint-dungeon` (원하는 주소로) |
| Short description | 아래 3절의 한 줄 소개 중 하나 |
| Classification | Games |
| Kind of project | HTML |
| Uploads | 위 ZIP 업로드 → **This file will be played in the browser** 체크 |
| Embed options | Viewport 400 × 760 · **Mobile friendly** 체크(Orientation: Portrait) · **Fullscreen button** 체크 · Automatically start on page load 체크 해제 |
| Frame options | **Click to launch in fullscreen** 해제(데스크톱에서는 400폭 그대로가 더 잘 보임) |
| Genre | Puzzle |
| Tags | puzzle, roguelike, roguelite, turn-based, dungeon-crawler, singleplayer, minimalist, one-hand, mobile, short |
| AI generation disclosure | 대표 판단. 사실: 코드·문구 작성에 AI 도구를 썼고, 그림·소리는 생성하지 않음(CSS·인라인 SVG·브라우저에서 바로 만드는 칩튠 효과음) |
| Pricing | No payments |
| Community | 대표 판단(처음엔 Comments 권장 — 피드백 받기 쉬움) |
| Visibility | 처음엔 Draft로 올려 화면 확인 → Public |

태그 고른 이유: itch.io 브라우저 게임 목록은 `puzzle`·`roguelike`·`turn-based`로 많이 찾고, `one-hand`·`mobile`·`short`는 휴대폰으로 잠깐 하는 사람을 겨냥합니다. 태그는 10개까지라 위 10개로 꽉 찹니다.

## 3. 한 줄 소개 (Short description, 영문)

itch.io 목록 카드에 보이는 줄입니다. 하나만 고르면 됩니다.

1. One-stroke puzzle dungeon. Draw a line through matching tiles, read the enemy's next hit, and reach the stage 20 boss.
2. A one-hand puzzle roguelite: link matching tiles in a single swipe to strike, guard and heal your way down 20 floors.
3. Swipe, strike, survive. A short turn-based dungeon where every move is one line through matching tiles.

추천은 1번(게임 규칙이 가장 정확하게 보임). 2번은 `roguelite`를 문장에도 넣고 싶을 때.

## 4. 본문 (영문, 그대로 붙여 넣기)

itch.io 본문 편집기는 굵게·목록을 지원합니다. 아래를 붙여 넣고 굵게만 편집기 버튼으로 다시 적용하면 됩니다.

> **Mint Dungeon** is a turn-based puzzle dungeon you can play with one thumb.
>
> Drag a single stroke through three or more matching tiles on a 6×6 board. Swords hit, shields block, potions heal, mana charges your skills and coins buy upgrades between floors. Every enemy shows its next attack before you move, so each turn is a real choice: strike now, or guard first.
>
> **How to play**
>
> - Pick a hero before your run: Mint Knight, Shadow Rogue or Grove Sage.
> - Link 3 or more matching tiles up, down, left or right in one swipe, then lift your finger to fire.
> - A longer run hits harder, and one stroke can chain runs of different tiles for a bonus.
> - The red number above the enemy is its next hit. Shields you link this turn block it.
> - Spend mana on Strike, Barrier or Cleanse. A skill does not use up your stroke.
> - Clear a floor, pick an upgrade or rest, and go deeper. Bosses wait on floors 5, 10, 15 and 20.
>
> Your first run opens with a 30-second guide that lights up a good first stroke. You can skip it at any time.
>
> **Features**
>
> - Three heroes: the Mint Knight (more HP, stronger shields and Barrier), the Shadow Rogue (every second sword stroke is a critical hit) and the Grove Sage (stronger heals and extra mana each floor)
> - Combo fever: three strong turns in a row (a run of 5+ tiles or a chain) make your sword hits ×1.5 for 2 turns
> - Enemies wind up and strike back at your hero, and big incoming hits are flagged before they land
> - 20 floors and 17 enemies with their own tricks (poison, burn, tile locks, thorns, life drain, regeneration), including 7 boss fights: three of them (egg-laying, a breakable lightning bolt, twin wardens) can take a boss floor in any run
> - 20 achievements to chase, a record only, with no rewards to grind
> - Chiptune music and sound effects made live in your browser, with no audio files
> - Three difficulties, from a gentler mint to a strong mint with 1.5× score
> - A daily dungeon: the same five floors and the same daily rule for everyone on the same date, three tries a day, and a streak for clearing it day after day
> - A result card with a seed code: share it from here, and friends type the code into **Seed code** on the start screen to play the same dungeon
> - A monster and relic codex, and a 30-second tutorial you can replay any time
> - Hits that land harder the bigger they are, drag off the board to cancel, and a left-hand layout
> - Permanent upgrades and a skill tree from your vault, 12 relics and a monster codex
> - Touch, mouse and keyboard
> - English and Korean
>
> **Controls**
>
> - Phone: swipe across tiles, or tap tiles one by one and tap the last tile again to fire
> - Mouse: click and drag
> - Keyboard: arrow keys to move, Enter to pick tiles, Enter again on the last tile to fire, 1/2/3 for skills
>
> **Your data**
>
> No sign-up and no payments. Your progress is saved only in this browser on itch.io, separately from the MonoMint website, and clearing site data resets it. The game uses Google Analytics to count visits and plays.
>
> **Credits**
>
> Made by MonoMint. Graphics are drawn with CSS and inline SVG and the sound is synthesized in the browser, so the whole game is about a 150 KB download.
> A full guide (Korean) is inside the game: open **Guide & tips** on the start screen.

「Your data」의 GA4 문장은 패키지에 GA4가 남아 있어서 넣었습니다(8절 마지막 칸). 패키지에서 GA4를 빼기로 하면 이 문장도 지웁니다.

가이드는 바깥 주소 대신 「게임 안 Guide & tips 링크」로 안내합니다. `guide.html`은 ZIP에 들어 있어 itch.io 안에서 바로 열리고, `monomint-lab.github.io/Monomint.MintDungeon/` 주소는 저장소가 비공개·Pages 꺼짐이라 지금은 404입니다.

공유 안내: v2.1.0부터 itch.io에서는 결과 카드·공유 글의 주소가 이 itch.io 게임 페이지이고, 포털 게임 프레임에는 `?code=`가 넘어가지 않아 시드 코드는 따로 한 줄로 남습니다. 그래서 본문에 「Seed code 창에 입력」이라고 적었습니다.

## 5. 본문 (한국어, 필요할 때)

> **민트 던전**은 엄지 하나로 하는 턴제 퍼즐 던전입니다. 6×6 판에서 같은 심볼 3칸 이상을 한 붓으로 이어 검으로 치고, 방패로 막고, 물약으로 회복합니다. 적이 다음 공격을 먼저 보여 주니 칠지 막을지 매 턴 고르세요. 첫 판은 30초 안내로 시작합니다. 캐릭터 3종(민트 기사·그림자 도적·숲 현자), 긴 붓이나 연쇄가 3턴 이어지면 콤보 피버, 스테이지 20, 적 17종(보스 7), 업적 20개, 칩튠 효과음, 난이도 3단, 오늘의 던전, 영구 강화, 유물 12종, 도감. 결과 카드의 시드 코드를 친구가 시작 화면 「시드 코드」 창에 넣으면 같은 던전을 할 수 있습니다. 가입·결제 없음, 기록은 이 브라우저에만 저장됩니다.

## 6. 이미지와 스크린샷

새 그림은 만들지 않고 **게임 화면 캡처만** 씁니다(로드맵 §11). `node tools/shots.mjs`가 아래 파일을 만듭니다. 휴대폰 화면은 390 × 844를 2배(780 × 1688)로, 데스크톱은 1280 × 720으로 찍습니다. 모두 영어 화면이고, 움직임 줄이기 설정으로 찍어서 애니메이션 중간 프레임이 섞이지 않습니다.

| 파일 | 장면 | itch.io 어디에 |
| --- | --- | --- |
| `01-start-390x844.png` | 시작 화면(기록 있는 플레이어: 최고 기록·금고·난이도) | 스크린샷 1 |
| `03-stroke-390x844.png` | 손가락을 떼기 전 한 붓이 이어진 순간(민트 궤적 + 아래 피해 미리보기) | 스크린샷 2 — 게임이 뭔지 한 장으로 보임 |
| `04-boss-390x844.png` | 스테이지 5 보스와 공격 예고 | 스크린샷 3 |
| `05-relic-390x844.png` | 스테이지 3 뒤 유물 3택1 | 스크린샷 4 |
| `07-result-390x844.png` | 스테이지 20 클리어 결과 | 스크린샷 5 |
| `02-guide-390x844.png` | 첫 판 안내 1단계 | 필요할 때 |
| `06-desktop-1280x720.png` | 데스크톱 전투 화면 | 필요할 때 |
| `cover-candidate-630x500@2x.png` | 전투 화면(적 + 판)을 630:500 비율로 자른 후보 | 커버 이미지 후보 |

- 커버: itch.io 권장 비율은 630:500입니다. 후보 파일은 그 비율의 2배 크기(약 1260 × 1000)라 그대로 올려도 됩니다. 글자가 작게 보이면 다른 스크린샷을 골라 같은 비율로 잘라도 됩니다.
- 스크린샷 순서는 위 표 순서를 권합니다. 목록에서 들어온 사람이 앞의 두세 장만 넘겨 보는 경우가 많아, 규칙이 보이는 한 붓 장면을 2번째에 둡니다.
- 움직이는 그림(GIF)을 넣고 싶으면: 휴대폰 화면 녹화로 한 붓 3~4번을 8초 안팎으로 찍고 3MB 이하로 줄여 스크린샷 칸에 올립니다. 녹화와 변환은 이 저장소 밖에서 합니다.
- 페이지 색: Edit theme에서 Background `#060809`, Text `#f0f4f2`, Link `#38f2c7`로 두면 게임 화면과 이어집니다.

## 7. 공개 글(Devlog) 초안 (영문, 선택)

공개하는 날 itch.io Devlog에 올릴 짧은 글입니다. 올릴지는 대표 판단입니다.

> **Mint Dungeon is out**
>
> Mint Dungeon is a small turn-based puzzle dungeon built for one thumb: draw one stroke through matching tiles, read the enemy's next hit, and decide whether to strike or guard.
>
> It runs in the browser, is about a 150 KB download, needs no account and keeps your progress on your device. This release has three heroes, combo fever, 20 floors, 17 enemies with 7 boss fights, 20 achievements, three difficulties, a daily dungeon and a short guide for your first run.
>
> I'd love to hear where you got stuck and which floor ended your run. Comments are open.

## 7-1. v2.1.0 업데이트 글

업데이트를 올릴 때 쓸 영문 Devlog·한국어 안내는 `docs/releases/v2.1.0.md`에 있습니다. `node tools/build-itch.mjs`가 만든 `dist/release-notes-v2.1.0.md`는 CHANGELOG 절을 그대로 뽑은 것이라 내부용입니다. 같은 프로젝트에 새 ZIP을 올리고 이전 ZIP은 내리면 됩니다(올리기는 대표 몫).

## 8. 공개 전 확인

- [ ] ZIP 업로드 뒤 itch.io 미리보기에서 시작 → 첫 판 안내 → 전투 → 결과까지 한 판
- [ ] (v2.1.0) itch.io 화면에 MonoMint 허브로 나가는 링크(머리 로고 링크·아래 「← MonoMint」)가 안 보이는지, 가이드는 게임 안에서 열리는지
- [ ] (v2.1.0) 결과 공유 글·카드 아래 주소가 itch.io 게임 페이지이고, 시드 코드가 따로 한 줄로 남는지
- [ ] 휴대폰 Fullscreen에서 드래그가 화면 스크롤과 섞이지 않는지, 빠르게 그어도 칸이 빠지지 않는지
- [ ] 안드로이드에서 이을 때 짧은 진동이 오는지, 소리 버튼을 끄면 진동도 꺼지는지(iPhone 브라우저는 진동을 지원하지 않음)
- [ ] 저장이 itch.io 도메인에 따로 남는 점은 본문 「Your data」에 넣어 둠 — 문구 확인
- [ ] GA4는 패키지에도 남아 있음 — itch.io 방문도 같은 속성에 잡힘. 분리하려면 GA4에서 호스트 이름 필터, 패키지에서 빼려면 build-itch에서 GA4도 제거(요청하면 소피가 처리)
- [ ] AI generation disclosure 칸
