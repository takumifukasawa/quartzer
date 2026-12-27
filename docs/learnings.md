# learnings — 踏んだ罠と対処

<!-- 書くのは「コードや git log から導出できないこと」だけ。
     形式は「症状 → 原因 → 対処（再発したらまず X を見る）」。日付は絶対日付。
     プロジェクト非依存のものには [harness候補] を付ける。harness-maintain が昇格を検討する。
     昇格先の優先順位: 検査スクリプト（check.sh）> スキル > AGENTS.core.md の文章 -->

## 2026-12-24 開発サーバーを開いたままだと操作テストが始まらない

- 症状: `Found another Vite dev process for this project` で Playwright の webServer が終了する
- 原因: Vite は同じプロジェクトの開発サーバーの二重起動を、ポートが違っても止める
- 対処 / 再発したら: `playwright.config.ts` の開発サーバーに `--bypass-lock` を付けてある。外れていないか見る

## 2026-12-24 操作テストが「visible, enabled and stable」を待ったまま時間切れになる

- 症状: 開始画面のボタンのクリックで止まる。ボタンは画面にあり、アプリのエラーも無い
- 原因: PC の混雑。12 コアで負荷 44 のとき、空のページでも最初の描画フレームまで 1.3〜11 秒かかった。ほかのプロジェクトのテストや Microsoft Defender が同時に動いていた
- 対処 / 再発したら: まず `uptime` で負荷を見る。`playwright.config.ts` は同時実行 2、制限時間 60 秒にしてある。再試行（retries）で隠さない

## 2026-12-24 保存した直後のプロジェクトが「編集あり」になる

- 症状: デスクトップ版で、外部の変更が自動で取り込まれない。単純なファイルでは再現せず、ノートを置いた後だけ起きる
- 原因: プロジェクトを JSON の文字列のまま比べていた。検証を通すとキーの順序が変わり、同じ内容でも文字列が違う
- 対処 / 再発したら: 比べるときは `src/editor/store/file-link.ts` の `sameProject` を使う。`serializeProject` や `JSON.stringify` の結果を直接比べている所が無いか見る

## 2026-12-24 操作テストのたびにデスクトップ版が画面の手前に出る

- 症状: `harness check` や操作テストの間、Electron のウィンドウが作業中の画面に重なる
- 原因: `showInactive()` はフォーカスを奪わないが、ウィンドウは手前に出る。macOS では起動するだけでも前面に来ることがある
- 対処 / 再発したら: Electron を自動で起動するときは必ず `QUARTZER_TEST=1` を付ける。ウィンドウも Dock のアイコンも出ない（`src/desktop/main.ts` の `hidden`）。撮影もそのままできる

## 2026-12-25 単体テストが全体検査のときだけ、たまに 1 件落ちる

- 症状: `tests/recording.test.ts` の録音位置のテストが、`harness check` や commit のときだけ落ちる。単独で回すと通る
- 原因: テストと製品のコードが別々に `performance.now()` を読み、その間に処理が割り込まれると差が許容（約 2.6 ms）を超える。load が 50 を超えると起きた
- 対処 / 再発したら: 時刻を比べるテストは `vi.useFakeTimers({ toFake: ['performance', 'setTimeout'] })` で時計を止める。許容を広げない。全体検査の出力はファイルに残す（`tail` で切ると、落ちた項目の名前が分からなくなる）
