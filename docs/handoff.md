# handoff — 現在地

最終更新: 2026-12-24

## いま何をしているか

ブランチ `feat/electron` に、デスクトップ版（Electron）とエフェクト・用途別のチェーンを commit した。push も `main` へのマージもしていない。次は人が音を聴く段階。

## 状態

| 項目           | 状態                                                                                                     | 出典                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 初版の機能     | 検証済み（音は未試聴）                                                                                   | [plan.md](plan.md)、`harness check --full`                                                                        |
| 画面のデザイン | 検証済み                                                                                                 | [design/quartzer.md](design/quartzer.md)                                                                          |
| デスクトップ版 | 開発用の起動まで検証済み。外部の変更の通知に、原因不明の失敗が 1 回（[tech-debt.md](tech-debt.md) の 3） | [decisions/0001-electron-desktop.md](decisions/0001-electron-desktop.md)、`npx playwright test --project desktop` |
| エフェクト     | 検証済み（音は未試聴）                                                                                   | `npx vitest run effects`、[../README.md](../README.md) の「エフェクト」                                           |

## NEXT

1. **人が音を聴く** シンセ、エフェクト、チェーンの初期値を直す。デスクトップ版か `npm run dev` で開き、**Devices** タブの **Add chain** で順に試す。チェーンの値は `src/commands/chains.ts`、エフェクトの初期値は `src/project/devices/`。
2. **外部の変更を取りこぼした原因を調べる** [tech-debt.md](tech-debt.md) の 3。`main` へ入れる前に片付けるのが望ましい。
3. **`feat/electron` を `main` へ入れる** 時期はユーザーが決める。
4. **次の機能を選ぶ** [plan.md](plan.md) の「次の候補」から。

## 未確定事項（人間の判断待ち）

- `feat/electron` の push と `main` へのマージ。
- 次にテンポに合わせる Delay と LFO を足すか（エージェントの提案。ユーザーはまだ答えていない）。今はどちらも秒と Hz で決める。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
