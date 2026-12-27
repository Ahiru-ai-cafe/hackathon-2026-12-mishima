# さんぽクエスト

近所の散歩をRPG風に楽しむWebアプリです。時間、カロリー、距離、歩数の目標から散歩コースを提案し、歩くたびに「冒険の書」の物語が1話ずつ増えます。

## できること

- 出発地点に戻るコース(一周、往復)と、目的地までの片道コースの提案
- 出発地点の天気と、歩く時間帯の見込みの表示
- 散歩中の現在地の追従、曲がり角の案内、GPSのずれの自動補正
- 歩いた記録、レベル、勲章、挿絵付きの物語

## 動かし方

[Node.js](https://nodejs.org/) が必要です。追加のパッケージはありません。

| コマンド | 内容 |
|---|---|
| `npm start` | http://localhost:8123 で起動 |
| `npm test` | テスト |
| `npm run build` | 公開用のファイルを `dist/` に作成 |

スマホで位置情報を使うには、HTTPSでの公開が必要です。手順は [公開手順.md](公開手順.md) にあります。

## ファイルの構成

| 場所 | 内容 |
|---|---|
| `js/app.js` | 画面の動き |
| `js/core.js` | コース、曲がり角、位置の補正、レベルなどの計算 |
| `js/maps.js` | GoogleマップとOpenStreetMapの切り替え |
| `js/weather.js` | 天気 |
| `js/story.js` | 物語の文章 |
| `js/art.js` `js/cast.js` `js/scenes.js` | 挿絵 |
| `js/game.js` | 画面のゲーム風の演出 |
| `tools/` | 公開用ファイルの作成 |
| `test/` | テスト |

## 使っている外部サービス

- 地図: [OpenStreetMap](https://www.openstreetmap.org/copyright)、[Leaflet](https://leafletjs.com/)(APIキーを設定した場合はGoogleマップ)
- 経路検索: routing.openstreetmap.de
- 住所検索: Nominatim
- 天気: [Open-Meteo](https://open-meteo.com/)
- 文字: Google Fonts

経路や天気を調べるため、出発地点や目的地の座標がこれらのサービスに送られます。散歩の記録とAPIキーは、使っている端末のブラウザの中だけに保存されます。APIキーをこのリポジトリに書き込まないでください。
