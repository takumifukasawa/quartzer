# handoff — 現在地

最終更新: 2026-12-25

## いま何をしているか

録音、MIDI ファイル、テンポ同期、自分の音色、サンプラー、ドラムのパッドごとの WAV、WAV 入りの音色の保存、ループの Fade、マイクの録音、ベロシティレイヤーは、どれも `main` に入っている（最後のマージは 2026-12-25 の `feat/velocity-layers`）。公開先は `origin` の `main`（公開リポジトリ）。

## 状態

| 項目                                | 状態                                                       | 出典                                                                             |
| ----------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------- |
| それより前の機能                    | 検証済み。エフェクトとチェーンの音は未確認                 | [plan.md](plan.md)                                                               |
| 録音、メトロノーム、クオンタイズ    | 検証済み。タイミングの感触と実機の MIDI キーボードは未確認 | `npx vitest run recording`                                                       |
| MIDI ファイルの読み書き             | 検証済み。ほかの DAW で開くのは未確認                      | `npx vitest run midi-file`                                                       |
| テンポに合わせる Sync               | 検証済み（音は未試聴）                                     | `npx vitest run tempo-sync`                                                      |
| 全体のレビューの修正                | 再現テスト付きで修正。残りなし                             | `npx vitest run app review-engine`                                               |
| 自分の音色の保存                    | 検証済み                                                   | `npx vitest run sounds`                                                          |
| サンプラーと WAV の取り込み         | 検証済み（音は未試聴）                                     | `npx vitest run sampler`、[decisions/0004](decisions/0004-samples-in-project.md) |
| ドラムのパッドごとの WAV            | 検証済み（音は未試聴）                                     | `npx vitest run sample-kit`                                                      |
| WAV 入りの音色の保存、ループの Fade | 検証済み（音は未試聴）                                     | `npx vitest run sounds sampler`                                                  |
| マイクの録音                        | 疑似マイクで検証済み。実機のマイクとデスクトップ版は未確認 | `npx playwright test microphone --project=build`                                 |
| ベロシティレイヤー                  | 検証済み（音は未試聴）                                     | `npx vitest run sample-kit sampler`                                              |

## NEXT

1. **音と操作を人が確かめる** 録音のタイミング、サンプラー、Sync、エフェクトとチェーン。直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、シンセの音色が `src/commands/synth-presets.ts`、チェーンが `src/commands/chains.ts`、デバイスの初期値が `src/project/devices/`。
2. **次の機能を選ぶ** [plan.md](plan.md) の「次の候補」。

## 未確定事項（人間の判断待ち）

- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
