# handoff — 現在地

最終更新: 2026-12-24

## いま何をしているか

デスクトップ版、エフェクト、ピアノロールの目盛りと縮尺、コピー&ペースト、合成のドラム音源、シンセの音色プリセット、ドラムのリズムの規則を `feat/electron` で作り、2026-12-24 に `main` へマージした。push はしていない。`origin` にはまだブランチが 1 つも無い。

## 状態

| 項目                                | 状態                                                                                                                                   | 出典                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 初版の機能                          | 検証済み（音は未試聴）                                                                                                                 | [plan.md](plan.md)、`harness check --full`                                                                        |
| 画面のデザイン                      | 検証済み                                                                                                                               | [design/quartzer.md](design/quartzer.md)                                                                          |
| デスクトップ版                      | 開発用の起動まで検証済み。外部の変更の取りこぼしを 2 件直したが、起きた失敗の原因だった証拠は無い（[tech-debt.md](tech-debt.md) の 3） | [decisions/0001-electron-desktop.md](decisions/0001-electron-desktop.md)、`npx playwright test --project=desktop` |
| エフェクト                          | 検証済み（音は未試聴）                                                                                                                 | `npx vitest run effects`、[../README.md](../README.md) の「エフェクト」                                           |
| ピアノロールの縮尺、コピー&ペースト | 検証済み                                                                                                                               | `npx vitest run piano-grid clipboard`、[../README.md](../README.md)                                               |
| ドラム音源（13 音、5 キット）       | 検証済み。音はユーザーが大まかに確認                                                                                                   | `npx vitest run drums`、[architecture.md](architecture.md) の「音源を足す」                                       |
| シンセの音色プリセット（23 種）     | 検証済み。音はユーザーが大まかに確認                                                                                                   | `npx vitest run synth-presets`                                                                                    |
| ドラムのリズムの規則（9 種類の型）  | 検証済み。音はユーザーが大まかに確認                                                                                                   | `npx vitest run beat`                                                                                             |

## NEXT

1. **次の機能を選ぶ** エージェントの提案はメトロノーム、クオンタイズ、MIDI キーボードの入力。ほかは [plan.md](plan.md) の「次の候補」。
2. **気になる音を直す** ユーザーは 2026-12-24 に、ドラム、音色、リズムを「多分大丈夫そう」とした。エフェクトとチェーンは未確認。直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、キットの中の音量が `src/engine/core/drum-levels.ts`（測った値なので、配合を変えたら測り直す）、シンセの音色が `src/commands/synth-presets.ts`、リズムの型が `src/procedural/beat-grooves.ts`、チェーンが `src/commands/chains.ts`、エフェクトの初期値が `src/project/devices/`。リズムの型は規則の結果の一部なので、公開後に直すと作成済みの曲が変わる。

## 未確定事項（人間の判断待ち）

- `main` の push。
- 次の機能。NEXT と plan.md のほか、MIDI ファイルの入出力、自作の音色の保存（エージェントの提案）。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
