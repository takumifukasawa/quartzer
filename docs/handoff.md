# handoff — 現在地

最終更新: 2026-12-24

## いま何をしているか

`main`（デスクトップ版、エフェクト、ドラム、音色、リズムの規則まで）の上に、機能ごとのブランチを積み重ねた。マージも push もしていない。`origin` にはまだブランチが 1 つも無い。順番は `feat/recording` → `feat/midi-file` → `feat/tempo-sync` → `fix/review-findings` → `feat/my-sounds` → `feat/sampler` → `feat/sample-kit` で、最後の `feat/sample-kit` に全部が入っている。

## 状態

| 項目                             | 状態                                                           | 出典                                                                             |
| -------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `main` までの機能                | 検証済み。エフェクトとチェーンの音は未確認                     | [plan.md](plan.md)                                                               |
| 録音、メトロノーム、クオンタイズ | 検証済み。タイミングの感触と実機の MIDI キーボードは未確認     | `npx vitest run recording`                                                       |
| MIDI ファイルの読み書き          | 検証済み。ほかの DAW で開くのは未確認                          | `npx vitest run midi-file`                                                       |
| テンポに合わせる Sync            | 検証済み（音は未試聴）                                         | `npx vitest run tempo-sync`                                                      |
| 全体のレビューの修正             | 再現テスト付きで修正。残りは [tech-debt.md](tech-debt.md) の 4 | `npx vitest run app review-engine`                                               |
| 自分の音色の保存                 | 検証済み                                                       | `npx vitest run sounds`                                                          |
| サンプラーと WAV の取り込み      | 検証済み（音は未試聴）                                         | `npx vitest run sampler`、[decisions/0004](decisions/0004-samples-in-project.md) |
| ドラムのパッドごとの WAV         | 検証済み（音は未試聴）                                         | `npx vitest run sample-kit`                                                      |

## NEXT

1. **`main` へのマージを決める** 積み重なっているので、`feat/sample-kit` をマージすれば全部入る。
2. **音と操作を人が確かめる** 録音のタイミング、サンプラー、Sync、エフェクトとチェーン。直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、シンセの音色が `src/commands/synth-presets.ts`、チェーンが `src/commands/chains.ts`、デバイスの初期値が `src/project/devices/`。
3. **次の機能を選ぶ** [plan.md](plan.md) の「次の候補」。

## 未確定事項（人間の判断待ち）

- `main` へのマージと push。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
