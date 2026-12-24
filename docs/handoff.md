# handoff — 現在地

最終更新: 2026-12-24

## いま何をしているか

ブランチ `feat/electron` に、デスクトップ版、エフェクト、ピアノロールの目盛りと縮尺、コピー&ペースト、合成のドラム音源、シンセの音色プリセット、ドラムのリズムの規則を commit した。push も `main` へのマージもしていない。`origin` にはまだブランチが 1 つも無い（`main` も未 push）。次は人が音を聴く段階。

## 状態

| 項目                                | 状態                                                                                                                                   | 出典                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 初版の機能                          | 検証済み（音は未試聴）                                                                                                                 | [plan.md](plan.md)、`harness check --full`                                                                        |
| 画面のデザイン                      | 検証済み                                                                                                                               | [design/quartzer.md](design/quartzer.md)                                                                          |
| デスクトップ版                      | 開発用の起動まで検証済み。外部の変更の取りこぼしを 2 件直したが、起きた失敗の原因だった証拠は無い（[tech-debt.md](tech-debt.md) の 3） | [decisions/0001-electron-desktop.md](decisions/0001-electron-desktop.md)、`npx playwright test --project=desktop` |
| エフェクト                          | 検証済み（音は未試聴）                                                                                                                 | `npx vitest run effects`、[../README.md](../README.md) の「エフェクト」                                           |
| ピアノロールの縮尺、コピー&ペースト | 検証済み                                                                                                                               | `npx vitest run piano-grid clipboard`、[../README.md](../README.md)                                               |
| ドラム音源（13 音、5 キット）       | 検証済み。音は Lo-fi の一部だけユーザーが試聴                                                                                          | `npx vitest run drums`、[architecture.md](architecture.md) の「音源を足す」                                       |
| シンセの音色プリセット（23 種）     | 検証済み（音は未試聴）                                                                                                                 | `npx vitest run synth-presets`                                                                                    |
| ドラムのリズムの規則（9 種類の型）  | 検証済み。音は Boom bap の先頭だけユーザーが試聴                                                                                       | `npx vitest run beat`                                                                                             |

## NEXT

1. **人が音を聴く** 直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、キットの中の音量が `src/engine/core/drum-levels.ts`（測った値なので、配合を変えたら測り直す）、シンセの音色が `src/commands/synth-presets.ts`、リズムの型が `src/procedural/beat-grooves.ts`、チェーンが `src/commands/chains.ts`、エフェクトの初期値が `src/project/devices/`。
2. **`feat/electron` を `main` へ入れる** 時期はユーザーが決める。リズムの型は規則の結果の一部なので、公開後に直すと作成済みの曲が変わる。1 を先に済ませる。
3. **次の機能を選ぶ** [plan.md](plan.md) の「次の候補」から。

## 未確定事項（人間の判断待ち）

- `feat/electron` の push と `main` へのマージ。
- 次の機能。候補は plan.md のほか、メトロノーム、クオンタイズ、MIDI 入力、MIDI ファイルの入出力、自作の音色の保存（どれもエージェントの提案）。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
