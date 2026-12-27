# handoff — 現在地

最終更新: 2026-12-27

## いま何をしているか

ここまでに作った機能は、すべて `main` に入っている（最後の機能のマージは 2026-12-25 の `feat/velocity-layers`）。2026-12-26 に公開リポジトリの `origin` へ初めて push し、ライセンスを MIT にした。進行中の実装は無い。`feat/*` と `fix/review-findings` のブランチはマージ済みで、手元にだけ残してある。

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

1. **マイクの録音を実機で確かめる** 左上の Quartzer → Record from microphone… → Record で、秒数が進み続けるか。高負荷の操作テストで 1 回、0.1 秒で止まり、原因は未特定（[tech-debt.md](tech-debt.md) の 5）。デスクトップ版でも、マイクの許可を含めて確かめる。
2. **音と操作を人が確かめる** ループの Fade、弾く強さでの WAV の切り替わり、録音のタイミング、Sync、エフェクトとチェーン。直す場所は、ドラムの配合が `src/engine/core/drum-kits.ts`、シンセの音色が `src/commands/synth-presets.ts`、チェーンが `src/commands/chains.ts`、デバイスの初期値が `src/project/devices/`。
3. **Modulator を作る** LFO などでノブを周期的に動かす。未着手で、設計も無い。`main` から `feat/modulator` を切る案をユーザーに出し、返事を待っている。ほかの候補は [plan.md](plan.md) の「次の候補」。

## 未確定事項（人間の判断待ち）

- `feat/modulator` に着手してよいか。
- デスクトップ版を配布するか（署名、インストーラー、自動更新）。
- agent-harness を更新するか（`harness status` に新しいバージョンが出ている）。
- 公開しない固有名詞の一覧（`.public-check.local`、commit しない）を作るか。無い間、push の関門は固有名詞を検査せず、push のたびに人の確認を求める。
