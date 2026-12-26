# NekokoLPA 1

[English](./README.md)

> [!IMPORTANT]
> **NekokoLPA 1 はメンテナンスモードに移行しました。**
> 新機能の開発はすべて [NekokoLPA 2](https://github.com/iebb/NekokoLPA2) で行います。
> 機能の提案や新機能のプルリクエストは、そちらにお寄せください。

NekokoLPA 1 は、対応する eUICC 上の eSIM プロファイルを管理するための LPA アプリです。
Android、iOS、Mac Catalyst に対応しています。

[NekokoLPA 2 をダウンロード](https://github.com/iebb/NekokoLPA2/releases) ·
[公式サイト](https://n.lpa.ee)

## 対応カードリーダー

* Android 端末の OMAPI 対応スロット
* Android の USB CCID リーダー
* iOS および Mac Catalyst で CryptoTokenKit を介して利用できる USB CCID リーダー
* Android と iOS の [Bluetooth LE リーダー](#対応-bluetooth-リーダー)

### 対応 Bluetooth リーダー

Bluetooth の検索結果で以下の名前を探してください。大文字と小文字は区別しません。

| ブランド・機種 | Bluetooth デバイス名 |
| --- | --- |
| [ESTKme-RED](https://www.estk.me/product/estkme-red/?aid=nekoko)（第 1 世代） | `ESTKme-RED`、`ESTKme_RED`、`ESTKmeRED` |
| ESTKme RED（第 2 世代、CCID） | `ESTKme RED`（スペースあり） |
| BeeSIM | `BeeSIM` で始まる名前 |
| 9eSIM / SimLink（旧型、Nordic UART JSON） | `eSIM_Writer` で始まる名前 |
| 9eSIM | `9eSIM12AB34`（末尾は 6 桁の 16 進数） |
| 9eSIM B0 Plus | `9eSIM12345678`（末尾は 8 桁の 10 進数） |
| Tianyu（TYBLE） | `SCT-BT-12345678`、`TES-BT-12345678` |
| FOESIM / 7eSIM | `eSIM-BLE-12345678`、`eSIM-BLER-12345678` |
| GlocalMe | `GlocalMe123ABC` など、`Glocal` を含む名前 |
| Xesim X7 | `Xesim123456`（末尾は 6 桁の 16 進数） |
| Linklan / Linksfield | `BLE-eSIM-12345678` |

表の下 7 機種は 1.14.405 以降で利用できます。入力を求められた場合は、リーダーの Bluetooth PIN またはパスワードを入力してください。Linklan の初期 PIN は EID の末尾 6 桁です。

### iPhone・iPad で USB リーダーを使う場合

カードを挿入し、端末のロックを解除してからリーダーを接続し、更新ボタンを押してください。
リーダーだけが表示される場合はカードを挿し直して再度更新してください。
リーダーが表示されない場合は、給電できる USB ハブや別のデータ通信対応ケーブルをお試しください。
利用できるのは iOS が CryptoTokenKit を通して認識するスロットに限られます。

## Google Play バリアント

* [ShiinaSekiu](https://github.com/ShiinaSekiu) コミュニティキー版の [NekokoLPA アプリ](https://play.google.com/store/apps/details?id=ee.nekoko.nlpa)
* [9eSIM リムーバブルカード](https://9es.im/)用の [9eSIM アプリ](https://play.google.com/store/apps/details?id=ee.nekoko.nlpa.flavor1)

## 非公式ビルドについて

一部の eSIM ブランドが独自に配布している NekokoLPA のフォークや改変版は非公式ビルドです。
本プロジェクトは第三者による改変には関与しておらず、これらのビルドのサポートも行っていません。

## ライセンス

[ライセンス](./LICENSE)は、ソフトウェアの使用、複製、改変、統合、公開、頒布、再許諾、販売を認めています。
その際は以下の条件を守ってください。

> 上記の著作権表示およびこの許可通知は、ソフトウェアのすべてのコピーまたは大部分に含めるものとします。
