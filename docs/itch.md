# itch.io 페이지 초안 (v1.3.0)

업로드·공개는 대표(Carpe.diem) 몫입니다. 이 문서는 붙여 넣을 값과 체크할 칸만 정리합니다. 계정 만들기, 약관 동의, 결제·후원 설정은 이 저장소에서 하지 않습니다.

## 1. 파일 만들기

```bash
node tools/build-itch.mjs
# → dist/mint-dungeon-itch-v1.3.0.zip  (index.html이 루트, 애드센스 로더 없음)
```

## 2. 프로젝트 설정 (Create new project)

| 칸 | 값 |
| --- | --- |
| Title | Mint Dungeon |
| Project URL | `mint-dungeon` (원하는 주소로) |
| Short description | One-stroke puzzle dungeon. Draw a line through matching tiles, read the enemy's next hit, and reach the stage 20 boss. |
| Classification | Games |
| Kind of project | HTML |
| Uploads | 위 ZIP 업로드 → **This file will be played in the browser** 체크 |
| Embed options | Viewport 400 × 760 · **Mobile friendly** 체크(Orientation: Portrait) · **Fullscreen button** 체크 · Automatically start on page load 체크 해제 |
| Genre | Puzzle |
| Tags | puzzle, roguelike, turn-based, dungeon-crawler, singleplayer, minimalist, one-hand |
| Pricing | No payments |
| Community | 대표 판단 |
| Visibility | 처음엔 Draft로 올려 화면 확인 → Public |

## 3. 본문 (영문)

> **Mint Dungeon** is a turn-based puzzle dungeon you can play with one hand.
>
> Drag one stroke through three or more matching tiles on a 6×6 board. Swords hit, shields block, potions heal, mana charges skills and coins pay for upgrades between stages. Every enemy shows its next attack before you move, so each turn is a choice: strike now, or raise your guard first.
>
> - 20 stages, 14 enemies, bosses at 5, 10, 15 and 20
> - Three difficulties, a daily dungeon with the same board for everyone that day, permanent upgrades, 12 relics and a monster codex
> - Korean and English, keyboard and touch
> - No sign-up, no payments. Progress is saved only in your browser.
>
> Made by MonoMint. Full guide (Korean): https://monomint-lab.github.io/Monomint.MintDungeon/guide.html

## 4. 본문 (한국어, 필요할 때)

> **민트 던전**은 한 손으로 하는 턴제 퍼즐 던전입니다. 6×6 판에서 같은 심볼 3칸 이상을 한 붓으로 이어 검으로 치고, 방패로 막고, 물약으로 회복합니다. 적이 다음 공격을 먼저 보여 주니 칠지 막을지 매 턴 고르세요. 스테이지 20, 적 14종, 난이도 3단, 오늘의 던전, 영구 강화, 유물 12종, 도감. 가입·결제 없음, 기록은 브라우저에만 저장됩니다.

## 5. 이미지

- 커버(630 × 500)와 스크린샷 3~5장은 **게임 화면 캡처**만 씁니다(새 그림 제작 없음, 로드맵 §11).
- 추천 장면: 한 붓으로 3구간을 동시에 터뜨리는 순간 · 보스 강타 예고 · 유물 3택1 · 결과 화면.
- 캡처는 로컬에서 `npx http-server -p 8080 .` 후 390px 폭으로.

## 6. 공개 전 확인

- [ ] ZIP 업로드 뒤 itch.io 미리보기에서 시작 → 전투 → 결과까지 한 판
- [ ] 휴대폰에서 Fullscreen으로 드래그가 화면 스크롤과 섞이지 않는지
- [ ] 저장이 itch.io 도메인에 따로 남는 점(사이트 기록과 별개) 본문이나 FAQ에 한 줄 넣을지
- [ ] GA4는 패키지에도 남아 있음 — itch.io 방문도 같은 속성에 잡힘. 분리하려면 대표가 GA4에서 호스트 이름 필터
