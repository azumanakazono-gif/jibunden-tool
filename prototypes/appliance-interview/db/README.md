# 社内ヒアリング DB の公開手順

この機能は既存の共有提案シートには入れず、担当者専用 Neon PostgreSQL に保存します。未設定ではこの端末の履歴だけに保存でき、既存見積の保存・帳票・データは変更しません。

1. 環境・実データの隔離を確認したうえで新規の本番専用 Neon DB `jibunden_interview` を作成。別枝の検証 DB、資格情報、利用申請、架空案件は流用しない。
2. DB 管理者が `migration.sql` を適用すると `public.staff_registry`（既定は非承認）が作られる。名簿、Google 認証済みの主体、所属を照合して必要な営業だけを承認する。ログイン API は新規登録・権限変更を行わない。
3. 専用の非管理ロール `jibunden_hearing_runtime` にロール継承・DDL・DELETE・担当権限を変更する権限なしで、同ファイル末尾にある最小権限のみを付与する。ロール資格情報は Vercel の本番環境のみに設定する。
4. 案件の正式な ID と営業担当を権限付きデータで照合し、案件所有者・閲覧者・編集者を管理者が登録する。共有シートの未認証の担当者名・ブラウザから送信された名前や ID・提案名の一致だけでの自動割り当ては不可。ID が分岐、競合、未確定なら登録保留。
5. 営業用 Google OAuth Web クライアントに正規の本番 origin を登録し、Vercel 本番にだけ `JIBUNDEN_HEARING_ORIGIN`、`JIBUNDEN_HEARING_GOOGLE_CLIENT_ID`、`JIBUNDEN_HEARING_SESSION_SECRET`（32 バイト以上の強いランダム値）、`JIBUNDEN_HEARING_DATABASE_HOST`（専用DBのNeonホスト名のみ）、`JIBUNDEN_HEARING_DATABASE_URL` を設定する。専用ロール URL は TLS を検証した Neon 接続のみ。アプリの設定やキーは公開しない。
6. UI の公開とは独立に、本番の環境変数 `JIBUNDEN_HEARING_DATABASE=enforce` を設定・反映して有効化する。まず同意を得た営業 1 人と架空案件で、実画面の保存 → 別端末で読み戻し、未承認アカウント・他案件・閲覧専用・二重更新の拒否を確認。異常時は設定を外して再デプロイ。確認後に所定の営業と正式に紐づけた案件だけに拡大。

保存対象：季節別月間使用量、家電の台数・時間帯・頻度・消費電力、試算用 PV / 蓄電池条件。30 分値 CSV 原本・設置場所メモ・提案名・自由記述・電気料金の明細は社内ヒアリング DB へ保存しません。
