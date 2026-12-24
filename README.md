# Quartzer

ゲームの効果音（SE）と BGM を作る、ブラウザで動く音源制作環境。画面での編集と、Claude Code などの外部エージェントによる編集が、同じコマンドと同じ検証を通る。

```sh
npm install
npm run dev          # http://127.0.0.1:5210/
```

本番ビルドは `npm run build` → `npm run preview`（<http://127.0.0.1:5211/>）。Node.js 22 以上と、Chrome などの Chromium 系ブラウザを使う。Safari と Firefox では確認していない。

### デスクトップ版

```sh
npm run desktop      # ビルドして Electron で開く（初回は Electron 本体を取得する）
```

開く、保存（Cmd+S）、別名で保存（Shift+Cmd+S）が実ファイルになる。ほかのプログラムがファイルを書き換えると画面に取り込まれ、Cmd+Z 1 回で戻せる。未保存の編集があるときは、どちらを残すか尋ねる。閉じても未保存の編集は残り、次に開いたときに続きから始まる。

画面を開発しながら使うときは、`npm run dev` を動かしたまま別のターミナルで `npm run desktop:dev`。

## SE を作る

1. 開始画面で **One-shot** を選ぶ。500 ms のクリップが 1 つある。
2. 下の **Piano roll** タブ → グリッドをダブルクリックしてノートを置く。Space で再生、もう一度 Space で停止。
3. **Devices** タブのノブで音色を決める（フィルターはグラフもドラッグできる）。変えてよいパラメータのノブの右の波形ボタンを押すと、右の **Candidates** に範囲と 4 候補が出る。
4. 候補の波形を押して聴く。**Match loudness** がオンの間は、聴く音量だけが揃う（書き出すファイルの音量は変わらない）。
5. 残したい値は範囲の右の鍵で固定し、Seed の右のボタンで引き直す。
6. **Adopt** で採用、**Keep** で Seed と値を名前つきで保存する。**Export 4** は 4 候補を ZIP の WAV で保存する。
7. 1 本だけ書き出すときは右上の **Export** → **Clip** → **Render** → **Save WAV**。

## BGM を作る

1. 開始画面で **Loop** を選ぶ（3 トラック、120 BPM、2 小節のクリップ）。
2. アレンジのクリップを選び、**Piano roll** タブで打ち込む。下端の棒がベロシティ。
3. Cmd+D でクリップを後ろに複製する（Alt を押しながらドラッグでも複製）。ルーラーの上の帯をドラッグしてループ範囲を決める。
4. 規則で作るときは右の **Add pattern**（音階と Seed からノートを作る）と **Add humanize**（ベロシティとタイミングの揺れ、アクセント、スウィング）。手で直したノートは自動でロックされ、Seed を変えても残る。**Bake** で普通のノートに変わる。
5. **Devices** の **Add device** でエフェクトを足し、**Automation** でダブルクリックして点を置く。**Mixer** で音量、パン、Mute、Solo。
6. **Export** → **Loop range** → **Seamless loop**。**Stems** を選ぶとトラックごとの WAV になる。**Play seam** で末尾と先頭のつなぎ目を聴く。

### ドラム

**Loop** の Drums トラックか、アレンジの上の **Add drums** で足したトラックには、合成で鳴らすドラムのキットが付く。ピアノロールの鍵盤に音の名前が出る（C2 Kick、D2 Snare、D♯2 Clap、F♯2 Closed hat、A♯2 Open hat など。General MIDI の配置）。名前の無い鍵盤は鳴らない。ノートの長さは音に影響せず、Closed hat は鳴っている Open hat を止める。

**Devices** タブの **Kit** で 808、909、Acoustic、Lo-fi、Console を切り替える。パッドを押すと音が鳴り、その音の高さ、長さ、明るさ、音量のノブが出る。ノブはキットからの差なので、キットを替えても残る。既存のトラックは **Add device** → **Drums** でシンセと入れ替えられる。

リズムは規則でも作れる。ドラムのトラックのクリップを選び、右の **Add beat** を押す（ほかのトラックでは **Add pattern** が出る）。**Style** で 9 種類の型（House、Techno、Breakbeat、Boom bap、Trap、Rock、Drum and bass、Half-time、Bossa nova）を選ぶ。右に出る BPM は目安で、曲のテンポは変わらない。**Density** は飾りの音の量で、型の軸になる音は 0 でも残る。**Change** は小節ごとの違い、**Fill** は何小節ごとにフィルを入れるか（次の小節の頭に Crash が付く）、**Swing** は裏の 16 分の遅れ。人が叩いたような揺れは **Add humanize** を重ねる。手で直した音と消した音は、Seed や Style を変えても残る。

### 弾いて録音する

トラックを選び、上部バーの丸い **Record** ボタン（R）を押すと、1 小節のカウントの後に開始位置から録音が始まる。もう一度 R か Space で終わる。録音した音は 1 回の Cmd+Z で全部消える。

- **PC のキーボードで弾く**: M で切り替える。A の列が白鍵（A が C4）、W E T Y U O P が黒鍵、Z と X でオクターブを変える。ドラムのトラックでは A が Kick（C2）になる。
- **MIDI キーボードで弾く**: 上部バーの右端の丸いボタンを押す。初回はブラウザが許可を求める。強さとサステインペダルに対応する。
- **メトロノームとカウント**: 上部バーのボタンで切り替える。どちらも書き出しには入らない。
- **ループ**: オンのまま録音すると、弾いた音は次の周から鳴り、重ねて録れる。
- **録音先**: 開始位置にクリップがあればその中に入り、無ければ小節単位の新しいクリップができる。カウント中の音は残らない（開始直前の 16 分以内の音は、先頭の音として残る）。

**Piano roll** タブの **Quantize**（Q）は、選んだノート（選んでいなければ全部）の始まりを右の Grid に寄せる。隣の % は寄せる強さで、100% でグリッドにそろう。録音の直後は録った音が選ばれているので、そのまま Q で直せる。

ノブとフェーダーは上下のドラッグ、数値は左右のドラッグかクリックして入力。どれもダブルクリックで初期値。主なキー: Space 再生/停止、Cmd+Z / Shift+Cmd+Z、Delete、Cmd+D 複製、Cmd+C / X / V、B ピアノロールの鉛筆、Cmd+A ノートを全選択、矢印でノート移動、Cmd+S で JSON 保存。グリッドへの吸着は Cmd を押している間だけ外れる。

コピーとカットの対象は、ピアノロールでノートを選んでいればノート、そうでなければクリップになる。貼る位置は再生の開始位置（目盛りをクリックして決める）。ノートは選択中のクリップに入り、開始位置がクリップの外なら先頭に入る。続けて貼ると後ろに並ぶ。クリップは選択中のトラックに入り、開始位置にほかのクリップがあればその後ろに入る。

ピアノロールの上の目盛りはクリップの先頭から数えた「小節.拍.16 分」で、広げるほど細かい番号が出る。左端の `1/16` などは縦線 1 マスの長さで、Grid の設定に従う（詰まって見えない縮尺では粗くなる）。横の縮尺は Cmd か Alt + ホイール、またはトラックパッドのピンチで、ポインターの位置を中心に変わる（アレンジも同じ）。目盛りの上のバーは表示中の範囲で、両端のドラッグで縮尺、中央のドラッグで位置を変える。**Fit** かバーのダブルクリックでクリップ全体に戻る。

### シンセの音色

トラックを選び、**Devices** タブのシンセの見出しの横にあるメニューから、用途別の音色（Bass、Lead、Keys & pluck、Pad、Game SFX）を選ぶ。選ぶと試しに 1 音鳴り、シンセのノブが全部その音色の値になる。エフェクト、オートメーション、ノートは変わらない。その後にノブを動かすと表示は **Custom** になる。**Default** で最初の設定に戻る。

## MIDI ファイル

左上の **Quartzer** メニューから読み書きする。

- **Import MIDI file…**: ファイルを選ぶと、足されるトラックと失われる内容が出る。**Add** で今のプロジェクトにトラックとして足される（Cmd+Z 1 回で戻る）。10 チャンネルはドラム音源、ほかはシンセになり、楽器の番号に近い音色プリセットが付く。音量は各トラック -6 dB で始まる。
- **Export as MIDI file**: 全トラックのノートとテンポを書き出す。規則が作ったノートも、鳴るとおりに入る。Mute したトラックも入る。音色、音量、エフェクト、オートメーションは入らない。

テンポの途中変化、4/4 以外の拍子、ピッチベンド、音量などのコントロールは読み込めない。CLI では `midi-import` と `midi-export`。

## エフェクト

トラックを選び、下の **Devices** タブ → **Add device** で 1 つずつ、**Add chain** で用途別の組み合わせを足す。チェーンは足した後は普通のデバイスになり、1 つずつ直せる。Cmd+Z 1 回で全部外れる。

| 分類        | エフェクト                                      |
| ----------- | ----------------------------------------------- |
| Filter & EQ | Filter, EQ, Auto Filter, Vowel, Resonator       |
| Dynamics    | Compressor, Limiter, Gate, Transient            |
| Distortion  | Drive, Bitcrusher, Shaper                       |
| Modulation  | Chorus, Flanger, Phaser, Tremolo / Pan, Vibrato |
| Pitch       | Pitch Shifter, Freq Shifter, Ring Mod           |
| Space       | Delay, Reverb, Ping Pong                        |
| Stereo      | Widener, Utility                                |

チェーン: Underwater, Cave, Small room, Far away, Behind a wall / Radio, Robot, Monster, Old console / Big impact, Short and tight, Sci-fi weapon / Spell, Dream, Curse / Worn tape, Dense and even, Wobble bass。

楽器の設定は、自分の音色として保存できる。**Devices** タブの楽器の見出しの横にあるメニュー → **Save or delete…** で名前を付ける。保存した音色は同じメニューの **My sounds** に並び、ほかのプロジェクトでも使える（シンセとドラムは別々）。エフェクトとオートメーションは含まない。ブラウザ版ではそのブラウザの中、デスクトップ版ではそのアプリの中に保存され、プロジェクトの JSON には入らない。曲で使っている設定そのものはプロジェクトに入るので、音色を消しても曲の音は変わらない。

Delay、Ping Pong、Flanger、Phaser、Tremolo / Pan、Auto Filter には **Sync** がある。デバイスの右上の選択欄で `1/8` などの音価を選ぶと、Time や Rate がテンポに合わせて決まる（D は付点、T は 3 連）。テンポを変えると追従し、揺れの頭は拍にそろう。`off` に戻すとノブの値に戻る。デバイスの範囲を超える長さは、収まるまで半分（短すぎれば倍）にする。

ループ再生とループの書き出しでは、周期で動くエフェクトの Rate を、ループ長に整数回収まる値へ丸める（継ぎ目を作らないため）。Rate がノブの値と少し変わる。

## Claude Code から編集する

画面でプロジェクトを保存し（左上の **Quartzer** → **Save as JSON**）、CLI で読んで編集ファイルを作る。

```sh
npm run quartzer -- inspect song.quartzer.json             # ID、revision、現在値
npm run quartzer -- commands track                         # コマンド、型、単位、範囲
npm run quartzer -- apply song.quartzer.json edits.json --dry-run
npm run quartzer -- render song.quartzer.json --range loop # 長さ、ピーク、無音の確認
```

`edits.json` の例。全件が通ったときだけ反映される。

```json
{
  "expectedRevision": 12,
  "label": "Lower the bass, open its filter",
  "commands": [
    { "op": "track.update", "trackId": "bass", "gain": -8 },
    { "op": "device.update", "deviceId": "bass-synth", "params": { "cutoff": 1800 } }
  ]
}
```

画面で採用するには **Quartzer** → **Apply edit file…** でファイルを選び、変更の一覧を見て **Apply**。1 回の Cmd+Z で全部戻る。CLI だけで完結させるときは `--out edited.quartzer.json` を付け、画面の **Open…** で開く。

そのまま動く例は [examples/](examples/) にある。エージェント向けの手順は [AGENTS.md](AGENTS.md)。

## 実装済み

- トラック、クリップ（小節 / 秒）、ピアノロール、ベロシティ、クリップ複製、ループ、Mute / Solo、ミキサー、オートメーション
- シンセ（音色プリセット 23 種）、合成のドラム（13 音、5 キット）、Filter / Drive / Delay / Reverb
- 規則による生成: 4 候補（Seed、範囲、固定、採用、保存）、パターン、ドラムのリズム（9 種類の型）、ヒューマナイズ、Bake
- WAV（16 / 24 bit、48 / 44.1 kHz、ミックス / ステム / クリップ / 候補一括）。書き出し結果の波形、長さ、ピーク、無音、クリップの検出
- 自動保存（IndexedDB）、JSON の保存と読み込み、別タブや別ファイルとの競合表示、Undo / Redo
- CLI（取得、検証、dry-run、適用、差分、書き出し）と画面での編集ファイルの採用
- 外部のプログラムが時刻・拍・イベント・値を読む境界（`window.quartzer`、読み取り専用）

## 未実装

サンプラー、オーディオの録音と取り込み、Session View、Modulator、ノード編集、テンポ変化と 4/4 以外の拍子、MCP や開いているタブへの直接接続、ゲーム用の再生 SDK、render-riff との連携本体、デスクトップアプリ。

## 既知の制限

- **音は聴いて確かめていない。** 波形と数値（長さ、ピーク、無音、不連続）だけを検査した。音色と音量バランスは人が聴いて判断する必要がある。
- オートメーションの点は拍の位置で持つ。秒で置いた SE に付けると、BPM を変えたとき位置がずれる。
- 再生や書き出しの開始位置より前に始まったノートは鳴らない。
- 書き出しは 10 分まで。16 bit への変換でディザを加えない。
- プロジェクトはこのブラウザに保存される。サイトのデータを消すと失われるので、残すものは JSON で保存する。
- 同じ入力から同じになるのはノートと値で、ブラウザが違うと WAV の内容が 1 サンプル単位で一致するとは限らない。

## 検査

```sh
npm run check        # 整形、lint、型、設計文書、単体テスト
npm run test:e2e     # 本番ビルドと dev サーバーを Chrome で操作する
```

結果（2026-12-24、macOS、Chrome）: 単体テスト 54 件、ブラウザ操作テスト 13 件がすべて成功。内容は [docs/architecture.md](docs/architecture.md#受け入れテスト)。

## 文書

[docs/README.md](docs/README.md) に一覧がある。
