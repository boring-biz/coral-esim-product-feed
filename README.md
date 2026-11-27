# CORAL eSIM product feed

ChatGPT Business Hub向けの米国市場・英語・USDの商品フィードです。公開されている[本番カタログ](https://coral-esim.com/feeds/chatgpt-us.jsonl.gz)を毎日20:43 JSTに取得し、検証が通ったスナップショットを公開します。公開リポジトリの標準GitHub Actionsランナーを使用します。

- [公開フィード（JSONL gzip）](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-us.jsonl.gz)
- [生成日時・商品件数・SHA-256](https://raw.githubusercontent.com/boring-biz/coral-esim-product-feed/main/feeds/chatgpt-us.json)
- [更新履歴・手動実行](https://github.com/boring-biz/coral-esim-product-feed/actions/workflows/refresh-feed.yml)

本番カタログの取得または検証に失敗した場合は、直前のスナップショットを配信します。復旧後はワークフローを手動で再実行できます。Business Hub側の取得間隔は `Daily` に設定します。
