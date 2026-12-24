# 構成

## 層

```
project ← procedural ← commands ← cli
   ↑           ↑                ↖
   └────── engine ←──────────── editor → platform
```

| 層                | 役割                                                                                  | DOM                    |
| ----------------- | ------------------------------------------------------------------------------------- | ---------------------- |
| `src/project/`    | スキーマ、パラメータ表、時間の換算、検証、移行                                        | 使わない               |
| `src/procedural/` | Seed つき乱数、パターン、ドラムのリズム、ヒューマナイズ、候補。規則からノートを求める | 使わない               |
| `src/commands/`   | すべての編集操作。検証、一括適用、差分、コマンドの一覧                                | 使わない               |
| `src/engine/`     | 音を計算する。`live/` だけが AudioWorklet と Worker を知る                            | `live/` 以外は使わない |
| `src/platform/`   | 保存とファイルの読み書き                                                              | 使う                   |
| `src/desktop/`    | Electron の main と preload。`platform` の型だけを使う                                | 使わない               |
| `src/editor/`     | React の画面。`kit/` だけが vernia-ui を知る                                          | 使う                   |
| `src/cli/`        | Node の CLI                                                                           | 使わない               |

向きは `tests/layers.test.ts`、DOM を使わないことは `tsconfig.core.json`（DOM の型を渡さない）が確かめる。

## データの流れ

1. 画面の操作も CLI も `applyBatch(project, { expectedRevision, commands })` を呼ぶ。全件が通ったときだけ新しい `Project` が返り、revision が 1 上がる。
2. `session` が確定した状態と Undo の履歴を持つ。ドラッグ中は `preview` で仮の状態を作り、離したときに 1 回だけ確定する。
3. `compile(project)` が規則を適用し、秒で並んだイベントと値の `Plan` を作る。エンジンは `Plan` だけを受け取り、`Project` を知らない。
4. `Plan` は再生では AudioWorklet、書き出しでは Worker、CLI では Node で、同じ `createEngine` に渡る。

## 決めたこと

- **規則の結果を保存しない。** パターン、ドラムのリズム、ヒューマナイズは再生と表示のたびに計算し、ファイルには規則と、手で直して固定したノートだけを残す。固定は同じ ID のノートが規則の結果を置き換えるしくみなので、Seed を変えても残る。Bake で普通のノートにする。
- **乱数は項目ごとに独立させる。** 値を Seed、候補の番号、デバイスとパラメータの ID から計算する。1 項目を固定したり外したりしても、他の項目の値は変わらない。
- **Undo でも revision を上げる。** Undo する前の状態に向けて書かれた編集ファイルを、古いものとして拒むため。
- **時間の単位はクリップが持つ。** SE は秒、BGM は tick（960 PPQ）。BPM を変えても SE の長さは変わらない。
- **ドラムのノブはキットからの差で持つ。** 値そのものを持つと、キットを切り替えたときに調整が消えるか、キットの違いが消えるため。
- **長さ 10 分を超える書き出しは拒む。** 結果をメモリに持つため。

### ブリーフの「初期案」から変えたこと

| 初期案                                                  | 実装                                                        | 理由                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| メインスレッドの先読み予約で Web Audio のノードを鳴らす | AudioWorklet の中の自前のエンジンが、サンプル単位で発音する | 画面の処理が遅れても発音がずれない。停止と再開で予約が残らず、二重に鳴らない |
| `OfflineAudioContext` で書き出す                        | 再生と同じエンジンを Worker で動かす                        | 再生と書き出しの差をなくす。CLI からも同じ音を書き出して検査できる           |

代わりに、シンセとエフェクトを自分で書いて保守する必要がある。

### 参考にした製品

- **openDAW**（調査したコミット 2a93b00）: 音の計算を画面から分ける、書き出しも同じエンジンを Worker で動かす、960 PPQ、区間を半開区間で処理する、オートメーションと Modulator を分ける、という設計を参考にした。AGPL v3 or later なので、コードは持ち込んでいない。
- **Ableton Live 12**: アレンジ、ピアノロール、デバイスの並びの基本。
- **FL Studio**: ピアノロールの下のベロシティ、クリックしやすいノート編集。
- **Houdini**: 規則を残す非破壊の編集、Seed、Bake。
- **Bitwig**: Modulator。初版には入れていない。パラメータ表が範囲と単位を持つので、後から同じ対象を指せる。

## 拡張のしかた

- **デバイスを足す**: 分類ごとに `src/project/devices/` へ定義、`src/engine/core/effects/` へ DSP、`src/editor/bottom/effect-curves.ts` へグラフを書く。`tests/effects.test.ts` が全エフェクトの無音、範囲の両端、余韻、ループの継ぎ目を確かめる。周期で動くものは `process` の `fit` で周期をループ長に合わせる（合わせないと書き出したループに切れ目が出る）。用途別の組み合わせは `src/commands/chains.ts`。画面、CLI のコマンド一覧、候補、オートメーションはパラメータ表から作られる。
- **音源を足す**: 定義を `src/project/devices/`、発音を `src/engine/core/` に書き、`src/engine/core/instruments.ts` に登録する。音源は 1 トラックに 1 つ。ドラムの配合は `drum-kits.ts`、キットの中の音量は `drum-levels.ts`（測ったピークから決めた値。配合を変えたら測り直す）。
- **編集操作を足す**: `src/commands/` にコマンドを足す。検証、dry-run、差分、Undo、JSON Schema が付く。
- **規則を足す**: `src/project/schema.ts` の `Generator` に型、`src/procedural/` に計算、`src/engine/compile.ts` が呼ぶ `resolve.ts` に適用を足す。計算を変えるときは `algorithmVersion` を上げ、古いプロジェクトの結果を保つ。ドラムの型の表（`src/procedural/beat-grooves.ts`）も結果の一部なので、公開後に直すときは同じ扱いにする。
- **別の環境で動かす**: `Platform` を実装する。実ファイルを扱える環境では `files` も実装する（例: `src/desktop/`）。
- **外部から読む**: `src/engine/sync.ts` の `SyncSource`。ページでは `window.quartzer`。`now()` が時刻と拍、`events(from, to)` がノート、`value(...)` がオートメーションの値を返す。

## 受け入れテスト

| 段階 | 確かめたこと                                                                                                     | 場所                                          |
| ---- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1    | 空の画面 → 追加 → 再生 → 停止 → 保存 → 再読込 → WAV                                                              | `e2e/sfx.spec.ts`                             |
| 2    | 同じ Seed で同じ 4 候補、固定、採用、Undo、一括書き出し                                                          | `e2e/sfx.spec.ts`, `tests/procedural.test.ts` |
| 3    | 3 トラック、複製、ループ、Solo、オートメーション、ステム 3 本が各 768,000 サンプル、ステムの合計とミックスの一致 | `e2e/bgm.spec.ts`, `tests/engine.test.ts`     |
| 4    | 保存 → inspect → dry-run → 画面で採用 → 1 回の Undo。古い revision と不正な ID は何も変えない                    | `e2e/agent.spec.ts`, `tests/commands.test.ts` |
| 5    | 停止と再開をくり返して二重発音なし、ループ 1 周で 1 回だけ発音、WAV のヘッダー・長さ・無音・非有限値・ピーク     | `e2e/bgm.spec.ts`, `tests/engine.test.ts`     |

`e2e/dev.spec.ts` は、dev サーバーでも再生と書き出しが動くことを確かめる（Worklet の読み込み方がビルドと違うため）。
