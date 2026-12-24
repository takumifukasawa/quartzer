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
