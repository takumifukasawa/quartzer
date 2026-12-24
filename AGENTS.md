# Quartzer: エージェント向けの手順

## 曲や SE のプロジェクトを編集する

プロジェクトの JSON を直接書き換えない。コマンドの一覧（編集ファイル）を作って適用する。

1. `npm run quartzer -- inspect <file>` で `revision`、ID、現在値を読む。全体は `--full`。規則を適用した後のノートは `events <file>`。
2. `npm run quartzer -- commands [prefix]` で引数の型、単位、範囲を読む。推測で書かない。
3. 編集ファイルを書く: `{ "expectedRevision": <revision>, "label": "...", "commands": [ { "op": "...", ... } ] }`。後で参照するものには `id` を自分で付ける。
4. `apply <file> <edits.json> --dry-run` で `changes` を確かめる。失敗すると `problems` に対象の ID、理由、何番目の操作かが出て、ファイルは変わらない。
5. ユーザーが画面で開いているプロジェクトは、編集ファイルを渡して **Quartzer** → **Apply edit file…** で採用してもらう。画面を使わないときは `--out <新しいファイル>`。
6. `render <file>` で長さ、ピーク、無音、クリップを確かめる。聴いていない音を「良い」と報告しない。

単位: 小節のクリップは tick（1 拍 960、1 小節 3840）、秒のクリップは秒。画面の ms と % は、JSON では秒と 0〜1。音量は dB、音高は MIDI 番号（C4 = 60）。
規則が作ったノートは保存されない。固定するには同じ ID で `note.add` し `locked: true` にするか、`clip.bake` を使う。

## コードを変える

- 層と依存の向き: [docs/architecture.md](docs/architecture.md)。`tests/layers.test.ts` が確かめる。
- 画面から項目を変えるときも `src/commands/` のコマンドを通す。画面だけの編集経路を作らない。
- 画面の規則: [docs/design/README.md](docs/design/README.md)。vernia-ui を import するのは `src/editor/kit/` だけ。
- 終える前に `npm run check` と `npm run test:e2e`。画面の撮影は `SHOTS=<フォルダ> npx playwright test look`。
- コードのコメントと画面の文言は英語、文書は日本語。
