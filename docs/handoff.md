# handoff — 現在地

最終更新: 2026-12-25

## いま何をしているか

録音、MIDI ファイル、テンポ同期、全体のレビューの修正、自分の音色、サンプラー、ドラムのパッドごとの WAV を、2026-12-25 に `main` へマージした（`feat/sample-kit` までのブランチを積み重ねたもの）。その後の作業は `feat/kit-sounds` → `feat/loop-fade` → `feat/microphone` → `feat/velocity-layers` に積み重ねてあり、`main` には未マージ。push はしていない。`origin` にはまだブランチが 1 つも無い。

## 状態

| 項目                                | 状態                                                                 | 出典                                                                             |
| ----------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| それより前の機能                    | 検証済み。エフェクトとチェーンの音は未確認                           | [plan.md](plan.md)                                                               |
| 録音、メトロノーム、クオンタイズ    | 検証済み。タイミングの感触と実機の MIDI キーボードは未確認           | `npx vitest run recording`                                                       |
| MIDI ファイルの読み書き             | 検証済み。ほかの DAW で開くのは未確認                                | `npx vitest run midi-file`                                                       |
| テンポに合わせる Sync               | 検証済み（音は未試聴）                                               | `npx vitest run tempo-sync`                                                      |
| 全体のレビューの修正                | 再現テスト付きで修正。残りなし                                       | `npx vitest run app review-engine`                                               |
| 自分の音色の保存                    | 検証済み                                                             | `npx vitest run sounds`                                                          |
| サンプラーと WAV の取り込み         | 検証済み（音は未試聴）                                               | `npx vitest run sampler`、[decisions/0004](decisions/0004-samples-in-project.md) |
| ドラムのパッドごとの WAV            | 検証済み（音は未試聴）                                               | `npx vitest run sample-kit`                                                      |
| WAV 入りの音色の保存、ループの Fade | 検証済み（音は未試聴）。未マージ                                     | `npx vitest run sounds sampler`                                                  |
| マイクの録音                        | 疑似マイクで検証済み。実機のマイクとデスクトップ版は未確認。未マージ | `npx playwright test microphone --project=build`                                 |
| ベロシティレイヤー                  | 検証済み（音は未試聴）。未マージ                                     | `npx vitest run sample-kit sampler`                                              |

## NEXT

1. **音と操作を人が確かめる** 録音のタイミング、サンプラー、Sync、エフェクトとチェーン。直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、シンセの音色が `src/commands/synth-presets.ts`、チェーンが `src/commands/chains.ts`、デバイスの初期値が `src/project/devices/`。
2. **次の機能を選ぶ** [plan.md](plan.md) の「次の候補」。

## 未確定事項（人間の判断待ち）

- `feat/velocity-layers` までのマージ。
- `main` の push。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
