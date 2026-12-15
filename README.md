# CORAL eSIM product feed

ChatGPT Business Hub向けの米国市場・英語・USDの商品フィードです。公開されている[本番カタログ](https://coral-esim.com/feeds/chatgpt-us.jsonl.gz)を毎日20:43 JSTに取得し、検証が通ったスナップショットを公開します。公開リポジトリの標準GitHub Actionsランナーを使用します。

- [公開フィード（JSONL gzip）](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-us.jsonl.gz)
- [生成日時・商品件数・SHA-256](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-us.json)
- [更新履歴・手動実行](https://github.com/boring-biz/coral-esim-product-feed/actions/workflows/refresh-feed.yml)

本番カタログの取得または検証に失敗した場合は、直前のスナップショットを配信します。復旧後はワークフローを手動で再実行できます。Business Hub側の取得間隔は `Daily` に設定します。

## Ads Manager 広告用（日米）

Business Hub の検索用フィードとは別に、本番カタログから日本語・JPY（JP）と英語・USD（US）の広告用スナップショットを公開します。商品 ID・価格は本番の正本を利用し、変換・翻訳・価格計算は行いません。

| 市場 | 本番カタログ | Ads Manager 接続用 URL（初回公開後） |
|---|---|---|
| JP | [JSONL gzip](https://coral-esim.com/feeds/chatgpt-ads-jp.jsonl.gz) | [JSONL gzip](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-ads-jp.jsonl.gz) / [メタデータ](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-ads-jp.json) |
| US | [JSONL gzip](https://coral-esim.com/feeds/chatgpt-ads-us.jsonl.gz) | [JSONL gzip](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-ads-us.jsonl.gz) / [メタデータ](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-ads-us.json) |

- 検索用と広告用を毎日20:43 JSTの同じワークフロー・1ジョブで順次取得し、検証に成功したファイルを1コミットで公開します。GitHub の実行開始時刻はスケジュールから遅れる場合があります。
- 両方の広告カタログを取得・検証できた場合のみ、広告用4ファイルを公開します。取得や検証に失敗した場合は前回の正常な広告用ファイルを維持し、検索用更新には影響しません。検索用の失敗時も広告用は独立して取得・検証します。どちらかの失敗はワークフローの失敗として通知されます。
- 広告適格フラグ・市場・通貨・商品ID・UTM を検証します。ローカルテスト: `node --test test/ads-feed.test.mjs`。
- **本番カタログの両 URL が利用可能になってからこの変更をマージ**し、[共通更新ワークフロー](https://github.com/boring-biz/coral-esim-product-feed/actions/workflows/refresh-feed.yml) を手動実行してください。初回生成が成功し、公開 URL を確認してから Ads Manager に登録します。
- 標準 OpenAI ファイルアップロードは US 固定です。JP/JPY は OpenAI に当該統合の許可市場・通貨を確認し、フィード自体の市場設定と取込後の市場・通貨が一致する場合のみ利用してください。行単位の市場指定だけで変更されるとはみなしません。
- Ads Manager の gzip JSONL の受理は実際のインポート結果で確認してください。広告配信開始・予算設定は別作業です。
