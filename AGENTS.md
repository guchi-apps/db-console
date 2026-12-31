<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# db-console — エージェント向けガイド

スマートフォン向けMariaDB管理画面。技術スタックとセットアップ手順は [README.md](./README.md) を参照する。
ここにはエージェント（Claude Code）が守る運用ルールと、READMEに書かれていない判断基準だけを書く。

**GitHub Actions 上での無人実行は、このリポジトリをチェックアウトしたワークツリーしか参照できない。**
ローカル実行ではユーザー個人環境のグローバルルール（`~/.claude/CLAUDE.md`）も読み込まれるが、
無人実行では読み込まれない。したがって無人実行でも守られる必要があるルールは、このファイルに
明文化しておく必要がある。

## このリポジトリが扱うもの

**他アプリのDBを直接操作する管理コンソールである。** SQLの実行経路（`src/lib` のクエリ実行・
識別子のエスケープ・SQLガード）に触れる変更は、影響がこのアプリの中で閉じない。テストの追加なしに
振る舞いを変えないこと。

### 日付・日時は文字列のまま扱う（#131）

管理対象DBへのプール（`createTargetPool()`）は `dateStrings: true` で、DATE / DATETIME / TIMESTAMP は
`Date` ではなくDBが返した文字列（`YYYY-MM-DD HH:MM:SS`）のまま届く。**`Date` を経由しないこと。**
既定だとmysql2がプロセスのTZで `Date` にするため、TZがUTC以外のサーバーでは `toISOString()` で
DATETIMEが9時間戻り・DATEが前日になり、それを書き戻すと他アプリのデータが壊れる。
フォームとの変換は `src/lib/row-form.ts` が区切り文字（`T`/空白）を変えるだけで行う。

**レコードのUPDATEは、現在の行と比べて差分のあるカラムだけを送る**（`buildRowDataFromForm()` の
`currentRow`）。全カラムを書き戻すと、フォームで表せない値（`0000-00-00` など）や、ブラウザが省く秒を、触っていない
カラムまで変えてしまう。副作用として、`ON UPDATE CURRENT_TIMESTAMP` のカラムは他のカラムを直したときに
DB側の規則どおり更新される。

### カラムの変更（MODIFY COLUMN）は定義を丸ごと置き換える（#132）

`MODIFY COLUMN` は書かなかった属性を黙って消す。SQLは `buildModifyColumnSql()`
（`src/lib/column-definition.ts`）で組み立て、フォームで扱わない `AUTO_INCREMENT`・`ON UPDATE`・
`INVISIBLE`・カラム単位の `CHARACTER SET`/`COLLATE` を、実行直前にDBから読み直した現在の定義から
引き継ぐ。引き継ぎ方の分からない属性（生成列など）があるときは、壊すより拒否する。

**`information_schema.columns.column_default` をそのまま `sqlEscape()` して送り返さない。**
MariaDBは文字列を引用符付き（`'abc'`）、NULLデフォルトを文字列 `NULL`、式をそのまま返すため、
`'''abc'''`・文字列の `'NULL'` に化ける。解釈は `parseColumnDefault()`（`src/lib/column-default.ts`）で行い、
フォームでは「変更しない／値を指定／NULL／CURRENT_TIMESTAMP／なし」を明示的に選ばせる。

### CSV/SQLエクスポートの読み出し（#138）

`src/lib/export.ts` の `streamTableRows()` が全エクスポートの行を読む。**`LIMIT ? OFFSET ?` の
分割取得に戻さないこと**——並び順が保証されず、読んでいる間の追加・削除で行が抜ける・重複する
（SQLエクスポートを流し込むと主キー違反になる）。主キーがあれば主キー順のキーセット方式
（`WHERE k > 前回の最後の値`）、主キーが無い・ビュー・主キーが ENUM/SET/FLOAT 等
（`KEYSET_SAFE_TYPES` 以外）のときは1本のSELECTを1つのコネクションでストリーミングする。
ストリーミングを途中で打ち切ったコネクションは、残りの結果が流れてくるためプールへ戻さず破棄する。

### レコード一覧の絞り込み（#272）

条件は `src/lib/row-filter.ts` に集める。一覧（`getTableRows()`）とCSV出力（`streamTableCsvRows()`）は
`buildRowWhere()` を共用し、キーワード検索もここで組み立てる。URLは `fc`・`fo`・`fv` の組の繰り返しで、
条件どうしは AND。外部キーのリンクが使う `filterColumn` / `filterValue` は「＝」の条件1件へ読み替える。
**解釈できない条件（未知の列・演算子）は捨てずに `RowFilterError` にする**——捨てると絞り込みが外れて
結果が広がる。`LIKE` は `ESCAPE '!'` で `%` `_` を打ち消す。

### テーブルとビュー（VIEW）

一覧・レコード閲覧はビューも対象にするが、**ビューは閲覧のみ**（#86）。実在確認の関数を
`src/lib/identifier.ts` で2つに分けており、**書き込み・DDLの経路では必ず後者を使う**。

| 関数 | 通すもの | 使う場所 |
|---|---|---|
| `assertTableExists()` | テーブル + ビュー | カラム・インデックス・レコードの読み取り |
| `assertBaseTableExists()` | テーブルのみ（ビューは `ViewNotModifiableError`） | `insertRow`・`updateRow`・`deleteRows` と全DDL |

**`SHOW CREATE VIEW` / ビューへの `SHOW CREATE TABLE` は使わない。** どちらも `SHOW VIEW` 権限が
無いと `SHOW VIEW command denied` で落ちる。ビュー定義は `information_schema.views.view_definition`
から読む——こちらは権限が無い場合にエラーではなく**空文字**を返すため、画面で「表示できない」と
伝えるだけで済む。`getTableStructureSql()`（SQL出力）がビューを拒否し、構造画面でSQL出力の導線を
出していないのも同じ理由。

`SHOW VIEW` はローカルの `scripts/setup-db.sh` では両ロールへ付与済み。**本番VPSのロールには
付いていない**ため、本番でビュー定義を表示するにはGRANTの追加が要る（#86 から切り出した手作業Issue）。

### リレーション画面（#234）

`/databases/[db]/relations` は外部キー制約（`information_schema.key_column_usage`）だけから描く。
**カラム名（`xxx_id`）から関係を推測しない**——制約が無いDBでは「表示できない」と出す。
他DBを参照する外部キーは `getTableForeignKeys()` と同じく対象外。図は依存ライブラリを使わず、
配置を `src/lib/relation-layout.ts`（純関数・`tests/relation-layout.test.ts`）で決めてSVGへ渡している。

### 操作モードの廃止と構造変更のゲート（#105）

**管理対象DBごとの操作モード（閲覧のみ / データ編集可 / 構造変更可）は廃止した。**
`ManagedDatabase.mode` 列・`DatabaseMode` enum・`modeAtLeast()` はいずれも存在しない。
許可リストに載っているDBはすべて構造変更まで行える。**モードを復活させる変更はこの決定を
覆すことになるので、Issueで相談する。**

歯止めは設定ではなく操作の側に置いた。**構造（DDL）を変えるサーバーアクションは、先頭で必ず
`assertSchemaChangeReauth(returnTo)`（`src/lib/reauth.ts`）を呼ぶ。** 対象はテーブルの
作成・名前変更・空データ化・削除、カラムの追加・変更・削除、インデックスの追加・削除。
レコードの読み書きにはゲートを掛けない。

**画面側の確認ダイアログ（`SchemaChangeConfirmButton`）は補助であって、認可ではない。**
`type="button"` でダイアログを開き、実行を選んだときに `form.requestSubmit()` で送信する
（ダイアログはポータルでフォームの外に出るため `type="submit"` では送れない）。
`type="button"` にするとブラウザ標準の必須チェックが走らなくなるので、開く前に
`form.reportValidity()` を明示的に呼ぶ。ブラウザ側だけの仕掛けなので、**サーバーアクション側の
再認証チェックを省略しないこと。**

**再認証へリダイレクトすると入力中のフォームは失われる。** そのため構造を扱う画面の先頭に
`SchemaChangeNotice`（`src/components/schema-change-notice.tsx`）を置き、入力を始める前に
本人確認を済ませられる導線を出している。

`getPoolForOperation(db, operation)` の第2引数は **どのロールのプールを使うかを選ぶためだけの値**
になった（`DatabaseOperation`）。「このDBでその操作をしてよいか」の判定には使わない。

### SQL実行画面で通すSQL（#85）

種別は `classifyStatement()`（`src/lib/sql-guard.ts`）が先頭キーワードから決め、`OTHER` は
`assertSupportedQueryType()` が拒否する。DML/DDLに加えて `SHOW` / `DESCRIBE` / `EXPLAIN` の
読み取り専用SQLを通す。この3種別のプールは `getDataPool()`。

**`CREATE TABLE` / `ALTER TABLE` は構造変更なので、実行前に確認ダイアログと再認証が要る**（#105）。
判定は `isSchemaChangeSql()`（`src/lib/sql-guard.ts`）で、画面側（`sql-form.tsx`）とサーバー側
（`executeSqlAction`）の両方が同じ関数を使う。**サーバー側は `redirect()` せず状態を返す**——
入力中のSQLが消えるため、画面に本人確認への導線を出して再実行させる。

**`SHOW` は許可リストで判定する（拒否リストにしない）。** 2語目が
`CREATE`・`COLUMNS`・`FIELDS`・`INDEX`・`INDEXES`・`KEYS`・`TABLE`(STATUS)・`TABLES`・`TRIGGERS`、
または `FULL` + `COLUMNS`/`FIELDS`/`TABLES` のときだけ通す。`SHOW GRANTS`・`SHOW PROCESSLIST`・
`SHOW VARIABLES`・`SHOW DATABASES` などサーバー全体の情報を返す文を通さないためで、拒否リストに
すると将来のSHOW文が黙って通る。**`SHOW FULL PROCESSLIST` を落とすために3語目まで見ている**ので、
`FULL` の判定を2語目だけに戻さないこと。

**`EXPLAIN` / `DESCRIBE` の直後が `ANALYZE`・`FOR`・`INSERT`・`UPDATE`・`DELETE`・`REPLACE` の
ときは通さない。** MariaDBの `ANALYZE` 系は対象の文を実際に実行するため読み取り専用ではなく、
`EXPLAIN FOR CONNECTION` は他セッションを覗く。`EXPLAIN FORMAT=JSON SELECT ...` は通る。

**開いているDB以外を名前で指すSQLは拒否する（#134）。** 許可リストの判定（`getPoolForOperation`）が
見るのは画面のパスにあるDB名だけで、data/schema ロールは GRANT 済みのDBすべてに権限を持つ。
拒否しないと `app_a` の画面から `SELECT * FROM app_b.users` や `ALTER TABLE app_b.t ...` が通り、
許可リスト外・除外中の `app_b` にも読み書き・DDLが届く。`executeSql()` が実行前に
`information_schema.schemata`（ロールから見えるDB＝触れてしまうDB）を引き、
`assertNoCrossDatabaseAccess()`（`src/lib/sql-guard.ts`）で判定する。

- 開いているDB以外の実在するDB名が、**直後に `.` を伴う識別子**（`app_b.t`・`` `app_b`.`t` ``）、または
  **`SHOW` の識別子**（`SHOW TABLES FROM app_b`・`SHOW CREATE DATABASE app_b`）として現れたら拒否する。
  `db.table` と `alias.column` はSQLだけでは区別できないため、実在するDB名との一致で見ている
  （DB名と同じ名前のエイリアスを `.` 付きで使うSQLは誤って拒否される。安全側の誤検知）
- **システムDB（`information_schema` 等）は対象から外す**（`FORBIDDEN_DATABASE_NAMES`）。
  `information_schema` 経由で他DBのテーブル・カラム名を読むことは引き続きできる（メタデータのみ）
- **識別子の検出は `stripStringsAndComments()` とは別の走査（`extractIdentifiers()`）で行う**が、
  コメントの読み飛ばし規則は共有する。`--` は直後が空白・制御文字のときだけコメント（MySQLの規則）。
  `SELECT 1--1 FROM app_b.t` は `--` 以降も実行されるため、無条件にコメント扱いすると見落とす
- **`/*! ... */` `/*M! ... */`（実行可能コメント）を含むSQLは `assertNoExecutableComments()` で拒否する。**
  中身がSQLとして実行されるのに、ガードはコメントとして読み飛ばすため、検知をすり抜けられてしまう
- 検知に失敗した（`information_schema.schemata` を引けない等）ときは実行せずエラーにする（失敗時に通さない）

**`assertNoCrossDatabaseAccess()` を外して「除外したらGRANTをREVOKEする」へ置き換えない。**
REVOKE は管理ロール（本番VPSには無い）が要るうえ、`app_` 以外の管理対象DBには効かず、
許可リストに載っている別のDB同士（`app_a` → `app_b`）の行き来も防げない。

**ビューを対象にした `SHOW CREATE VIEW` / `SHOW CREATE TABLE` は、本番では必ず失敗する。**
本番VPSのロールに `SHOW VIEW` が無く `SHOW VIEW command denied` になる（ローカルは
`scripts/setup-db.sh` が付与済みのため再現しない。#86 から切り出した手作業Issue待ち）。
手打ちで失敗するだけなので許可対象からは外していないが、アプリ自身がビュー定義を読むときは
従来どおり `information_schema.views.view_definition` を使う。

**判定の前処理 `stripStringsAndComments()` は「MariaDBが実行する文」に合わせる**（#137）。
`/*! ... */` と `/*M! ... */`（実行可能コメント）は中身をSQLとして実行するので、コメントとして消さず
中身を残して判定する（マーカーとバージョン番号だけを空白にする）。通常のブロックコメントも、消すのでは
なく**空白1つに置き換える**——MariaDBでは語の区切りになるため、`DROP/**/COLUMN` を「DROPCOLUMN」へ
繋げると `\bDROP\b` をすり抜ける。ここを「コメントは全部消す」へ戻さないこと。

**`SHOW GRANTS` を落としているのは許可リストだけ。** `assertNoForbiddenSql()` の `/\bGRANT\b/i` は
`GRANTS` に一致しない（`\b` が `S` の手前で成立しない）ため、許可リストを拒否リストへ変えると
`SHOW GRANTS` が通ってしまう。

**結果の行数は `MAX_RESULT_ROWS`（1000件、`src/lib/sql-execute.ts`）で打ち切る**（#136）。本番は
`--max-old-space-size=128` のため、他アプリの大きいテーブルへの `SELECT *` を全件メモリに載せると
プロセスが落ちる。`connection.query(sql)` は全行を配列へ積むので使わず、内側のコールバック版
（`connection.connection.query(sql)`）の `result` イベントで行ごとに受けて数え、上限を超えた行が
届いた時点で**接続を `destroy()` する**（サーバーは残りの行を送り続けるため、読み残しのある
コネクションを `release()` でプールへ戻してはいけない）。`SELECT` を外側から `LIMIT` で包む方式は、
列名の重複・`WITH`・`SHOW` / `EXPLAIN` で壊れるため採らなかった。`SqlExecutionResult.truncated`
が立ち、画面が打ち切りを表示する。

SQL実行は実行履歴（`SqlHistory`）と監査ログ（`AuditLog` の `SQL_EXECUTE`）の両方へ記録する。

**保存したSQL（`SavedSql`、#273）と実行履歴の呼び出しは、入力欄へ差し込むだけで実行しない。**
実行は常に入力欄の「SQLを実行」ボタンから行い、構造変更の確認と再認証を通す（入力欄の中身は
`SqlWorkspace` が持ち、送信ボタンの切り替えもその値で判定する）。保存先はユーザー × DB で、
読み書きは `src/lib/saved-sql.ts` が必ず `userId` で絞る。`name` 列は `utf8mb4_bin`
（大文字小文字・濁点だけが違う名前を上書きしないため）。

**記録は操作の結果が確定したあとに、`try` の外で書く（#135）。** 操作（SQL実行・レコード操作・DDL）だけを
`try` で囲み、履歴・監査ログの書き込みを同じ `try` に入れない。入れると、操作が成功したあとにメタデータDBの
書き込みが落ちたとき `catch` に入り、実行済みの操作が「失敗」として記録・表示されて再実行（二重適用）を招く。
監査ログは `writeAuditLogSafely()`（`src/lib/audit.ts`）で書く——失敗しても `console.error` にとどめ、
例外を投げない。実行履歴は `sql/actions.ts` の `saveSqlHistory()` が同じ扱い。失敗側の記録にも同じ関数を使う
（記録の失敗でエラー表示・リダイレクトが漏れないようにするため）。`tests/record-failure.test.ts` が実例。

### DBの作成とDBユーザーの管理（#91）

接続ロールは3つあり、**用途ごとにプールを分けている**。強い権限を持つ管理ロールは
`src/lib/admin-db.ts` の `getAdminPool()` からしか触らない（SQL実行画面は
`getPoolForOperation()` 経由の data/schema プールしか使わないため、画面から任意の
GRANT文を流す経路は無い、という前提を壊さないこと）。

| ロール | 権限 | 使う場所 |
|---|---|---|
| `db_console_data` | 管理対象DBへの SELECT/INSERT/UPDATE/DELETE | レコード操作 |
| `db_console_schema` | + CREATE/ALTER/DROP/INDEX | DDL |
| `db_console_admin` | `` `app\_%` `` へ GRANT OPTION 付き、グローバルの `CREATE USER`、`mysql.user`/`mysql.db` の SELECT | DB作成・DBユーザー管理（`src/lib/admin-db.ts`・`src/lib/db-users.ts`）だけ |

**GRANT / REVOKE のDB名は `toDatabaseGrantPattern()`（`src/lib/identifier.ts`）でエスケープする。**
MySQL/MariaDBはGRANT文のDB名を「パターン」として扱い、付与する側が持つパターンに含まれることを
要求する。管理ロールの権限は `` `app\_%` `` なので、`GRANT ... ON \`app_car\`.*` は `_` が
ワイルドカードのまま比較されて `Access denied ... to database 'app_car'` で落ちる。
`` `app\_car` `` へエスケープすると通り、効果は `app_car` だけに掛かる（MySQL 8.0.46 で確認）。
`mysql.db` の `Db` カラムにもエスケープ済みの形で入るため、読むときは
`fromDatabaseGrantPattern()` でDB名へ戻す。

**GRANTの直後に接続プールを張り直す必要は無い。** プール内のコネクションは `USE` 済みにならず
既定DBも持たないため、完全修飾名でのアクセスは毎回ACLを引き直す（GRANT前から張っていた
コネクションで新DBが見えることを実測済み。#91）。**この前提を保つため、SQL実行画面（`executeSql()`）
が `USE` したコネクションは、使い終えたら `release()` ではなく `destroy()` する**（#139）。
プールへ戻すと、カレントDBへの権限がセッションにキャッシュされたまま残り、GRANT の変更が
届かないコネクションができる。

作成・権限変更の対象は `app_` で始まるDB・ユーザーだけ（`MANAGED_NAME_PREFIX`）。パスワードは
保存せず、作成・再発行の直後に画面で1度だけ表示する。**本番VPSには `db_console_admin` ロールが
無い**ため、作られるまで本番の画面には「未設定」と出る（#91 から切り出した手作業Issue）。

### `app_` で始まるDBの自動登録（#97）

`app_` で始まるDBは登録操作なしで管理対象になる。DB一覧・設定画面の描画時に
`src/lib/managed-db-sync.ts` の `syncManagedAppDatabases()` が走り、未登録のものを
**GRANT してから** `ManagedDatabase` へ登録する。GRANTは data / schema の両ロールへ行う。

**#105 より前に登録されたDBには schema ロールへのGRANTが無い。** 同期のたびに
`listSchemaRoleGrantedDatabaseNames()`（`src/lib/admin-db.ts`）で `mysql.db` を引き、
未GRANTの登録済みDBだけへ GRANT を流して差分を埋める（`backfillSchemaRoleGrants()`）。
差分が無ければ GRANT は1本も発行されない。

**列挙は管理ロールでなければできない。** `db_console_data` / `db_console_schema` の
`information_schema.schemata` は**GRANT済みのDBしか返さない**ため、
`listRegistrableDatabaseNames()`（`src/lib/target-db.ts`）には「まだGRANTしていない `app_` のDB」が
出てこない。`` `app\_%` `` への GRANT OPTION を持つ `db_console_admin` で引く必要があり、
そのため自動登録は**管理ロールが設定されている環境でだけ動く**（未設定の本番VPSでは従来どおり
「既存のデータベースを登録」からの手動登録になる）。LIKE の `_` はワイルドカードなのでエスケープする。

**`app_` のDBは「削除」しても行を消さない。** 消すと次の描画で自動登録が戻してしまうため、
`deleteDatabaseEntry()`（`src/lib/config.ts`）は `ManagedDatabase.excludedAt` に日時を入れて
「除外中」にする。除外中の行は `getDatabasesConfig()`・`getDatabaseEntry()` から外れる
（＝許可リストに載らない）が、`listAllManagedDatabaseNames()` には出るので自動登録の対象からも外れる。
戻すときは「既存のデータベースを登録」から選び直すと `createDatabaseEntry()` が除外を解除する。
**除外しても `db_console_data` へ付与済みのGRANTは残る**（REVOKEの経路はこのアプリに無い）。
アプリの画面からは触れなくなる——SQL実行画面で別DBの名前を指定して届かせる経路も #134 で塞いだ。
権限まで剥がしたいときはMariaDB側の手作業になる。

**メタデータDB（`DB_NAME`）は、画面の選択肢・自動登録に加えて `databaseNameSchema`
（`src/lib/config.ts`）でも拒否する**（#140）。「既存のデータベースを登録」「データベースを作成」の両アクションと
`createDatabaseEntry` がこのスキーマを通る。画面の選択肢から除くだけでは、細工したPOSTで
サーバーアクションへ直接届く。登録できると、管理ロールの `` `app\_%` `` がこのアプリ自身の
セッション・監査ログのDBにも掛かり、DBユーザー画面から任意の `app_` ユーザーへ権限を付与できてしまう。
`DB_NAME` は検証のたびに読む（`tests/register-metadata-db.test.ts` が `vi.stubEnv` で差し替える）。

**画面表示用の表示名（`ManagedDatabase.label`）は #97 で廃止した**——DB名をそのまま表示する。
表示名を復活させる変更はこの決定を覆すことになるので、Issueで相談する。

### ログイン許可の判定はStatusHubの共通アクセス設定（#191）

ログイン許可は `ALLOWED_EMAILS` ではなく、StatusHubの判定API（`src/lib/access/client.ts` の
`isClaimsAllowed()`）で決める。`getSession()` と `/auth/callback` が呼ぶ。結果は30秒キャッシュし、
取得できないときは直前の判定を最大5分まで使い、超えたら・一度も判定できていない利用者は拒否する。
**旧環境変数を判定にもフォールバックにも使わない**（取り消した利用者が通ってしまうため。`ALLOWED_EMAILS` は廃止済み）。
アプリ別トークンは issue-deck の共有トークン `DB_CONSOLE_ACCESS_APP_TOKEN` から実行時に読む
（`ISSUE_DECK_URL`・`SHARED_TOKEN_API_SECRET` が必要）。反映状況の確認のため、`src/instrumentation.ts` が
4分ごとにハートビートを送る。**判定へ送るのはJWTの署名検証済みクレームだけ**にする。

## アプリ名・アイコン

利用者に見せる名前とアイコンの一次情報源は `src/lib/app-branding.tsx`（`APP_NAME` / 配色 /
`AppIconGlyph`）。`layout.tsx`・`manifest.ts`・`icon.tsx`・`apple-icon.tsx`・`icons/[size]/route.tsx`・
ログイン画面はすべてここを参照する。**各ファイルへ名前や色を直接書かない。**
`db-console` はリポジトリ名・パッケージ名・PM2のプロセス名として使い続け、表示名だけ `DB Console`。

**アイコンのパスは `src/proxy.ts` の `matcher` から除外する。** 未ログインでも取得できないと、
ログイン画面のタブアイコンとホーム画面へ追加したときのアイコンが `/login` へのリダイレクトになる。
除外リストの `icon` は前方一致なので `/icons/*` も一緒に外れるが、`/apple-icon` は別途書く必要がある。

## 稼働版の照合（`/api/app-version`）

本番デプロイの照合は VPS の app-deploy-gate（guchi-apps/vps#301）が行う。`deploy.yml` が
`APP_COMMIT_SHA` を gate へ送り、gate は `.env` の `APP_COMMIT_SHA` と `/api/app-version` の `sha` が
一致するまで（最大60秒）成功にしない（#220）。`/login` は旧版が動いたままでも200を返すため。
issue-deck の新方式リリースは、`deploy.yml` に `APP_COMMIT_SHA` と `/api/app-version` の照合が
あることを稼働確認の根拠に使う。**この照合を `/login` などHTTP 200だけの判定へ戻さない。**

このパスはデプロイ時に127.0.0.1から未ログインで叩くため、`src/lib/public-paths.ts` で**完全一致だけ**
公開している。返すのは版とSHAだけで、DB・接続先・利用者に関わる値を足さないこと。

## 本番デプロイ（app-deploy-gate）

`main` へのマージで `deploy.yml` が走り、`deploy` ジョブは VPS の **app-deploy-gate**
（`/usr/local/sbin/app-deploy-gate`。guchi-apps/vps#275・#301）へ `upload`（配布物）→ `env`（.env の値）→
`deploy` の3語だけを送る（#220）。SSH鍵はこのアプリ専用（GitHub Secret `SSH_PRIVATE_KEY`、正は
`op://apps/db-console/deploy-ssh-key`）で、VPS の `authorized_keys` の `command=` がgateのアプリ名
`db-console`（置き場 `/home/github-user/apps/db-console`）を固定する。任意のシェルコマンドは実行できない。

- 旧配布物の削除・展開・`.env` 更新・`npm ci --omit=dev`・`prisma migrate deploy`・pm2の再起動
  （`deploy/ecosystem.config.js` の `db-console`）・稼働版の照合はgate側の固定手順。**配布物の中の
  スクリプトをSSH先で実行する手順は足せない**（マイグレーション直前の処理だけは `deploy/pre-migrate.sh` に置ける）
- `env` は標準入力の1行1変数（`KEY=VALUE`）。**改行を含む値は送れない**（`deploy.yml` が送る前に落とす）。
  `.env` へ値を足すときは `Send environment variables` ステップの env・改行検査・`printf` の3か所へ足す
- `MIGRATE_DATABASE_URL`（マイグレーション専用ユーザー）は `.env` へ書かれずマイグレーションだけに使われる。
  未設定なら `DATABASE_URL` へフォールバックする。`MIGRATE_DB_USER`・`MIGRATE_DB_PASSWORD` は送らない
- Prisma CLI は devDependencies だが、`@prisma/client` の peerDependency として `npm ci --omit=dev` でも
  入る（gateはCLIが無いときだけマイグレーションの間に全依存を入れる）
- 待受ポート `3109` は平文で `deploy.yml` に持つ（`PORT` はgateへ必須）
- `TARGET_DIR` はgateが置き場を固定するため使わなくなった。マニフェストからも撤去した

## テーブルのピン留め（#274）

ピン留めは `PinnedTable`（ユーザー × DB × テーブル）に持ち、読み書きは `src/lib/pinned-table.ts` だけが行う。
テーブルの削除・改名・DBの除外では行を消さず、表示のたびに `information_schema.tables` と突き合わせて
`missing` にする（リンクにせず「外す」を出す）。`listPinnedTables()` はルートレイアウトから全画面で
呼ばれるので、**管理対象DBへ届かなくても例外にしない**。ピンの追加・解除をしたら
`revalidatePath("/", "layout")` でサイドバーと下タブも作り直す。

## 画面幅（スマホ / PC）

**境目は Tailwind の `md`（768px）だけ。** それ未満はスマホ表示（従来どおりの1カラム＋画面下の
タブバー）、以上はPC表示（左サイドバー＋本文）。**既存画面に手を入れるときは基底のクラスを変えず、
`md:` を足す形にする**——基底を変えるとスマホ表示が一緒に変わる。

ナビゲーションは2つあり、**同時に出さない**。`BottomNav`（`md:hidden`）と
`SideNav`（`hidden md:flex`）は同じ役割を担う。サイドバーはルートレイアウトが
セッションのあるときだけ描画する（未ログイン時は出さない）。

**サイドバーの「開いているDBのテーブル一覧」はブラウザから取っている。** ルートレイアウトは
`[db]` を知らず、テーブル一覧を持つのはその配下のページだけなので、サーバー側では渡せない。
既存の `/api/databases/[db]/tables` を `SideNav` から読んでいる。サーバー取得へ変えたい場合は
レイアウトの分割（`databases/[db]/layout.tsx` を作ってシェルを移す）が要る。

**スマホのレコード一覧は「主キー＋表示名の1行」＋タップで詳細シート（#269）。** 1行に出す列は
`pickSummaryColumn()`（`src/lib/row-summary.ts`）が列名と型から推測する（利用者の指定があれば優先）。
一覧と詳細シートは `MobileRowList`（`src/components/mobile-row-list.tsx`）。行のチェックは一括削除の
`<form>` の内側にあり `__pk` を送る。シートはポータルでそのフォームの外へ出るため、1件削除は
シート内に自前の `<form action={deleteRowsAction}>` を持つ（フォームの入れ子にはならない）。

**表示する列・並び順・スマホの主な列は、ユーザー × DB × テーブル単位で保存する（#271。`TablePreference`）。**
保存値は直接使わず `resolveColumnPreference()`（`src/lib/column-preference.ts`）で現在の列に合わせる
（列の追加・削除で画面を壊さないため）。隠すのは一覧の表だけで、詳細シート・編集画面・CSV出力は全列。
主な列が未指定なら `pickSummaryColumn()` の推測を使う。

**レコードの値の見せ方は `describeCell()`（`src/lib/cell-display.ts`）と `CellValue`
（`src/components/cell-value.tsx`）に集める（#270）。** PCの表・スマホの1行・詳細シートで共用する。
表示専用なので、主キー・絞り込みURL・フォームの値には `formatRawValue()` の生の文字列を使う。

**表の見出し行を固定するときは、`th` に背景と下線を持たせる。** 高さを抑えた
`overflow-auto` のコンテナ＋`sticky top-0` の `thead` にする必要があり（高さの制約が無いと
コンテナが縦スクロールしないため固定にならない）、さらに `border-collapse: collapse` の下では
`tr` に付けた背景・`border-b` が固定時に消える。`[&>th]:bg-muted` と
`[&>th]:shadow-[inset_0_-1px_0_var(--border)]` を使う（レコード一覧・SQL実行履歴が実例）。

## 検証コマンド

**`typecheck` の npm script は無い。** CI（`.github/workflows/ci.yml`）は `npx tsc --noEmit` を直接
叩いている。**存在しないコマンドを探さず、下記を使うこと。**

| 目的 | コマンド |
|---|---|
| Lint | `npm run lint` |
| 型チェック | `npx tsc --noEmit` |
| テスト | `npm test`（vitest） |
| ビルド | 下記のとおり環境変数が要る |

**`npm test` はコンポーネントを描画できない。** `vitest.config.ts` は `environment: "node"`・
`include: ["tests/**/*.test.ts"]`（`.tsx` は対象外）で、`jsdom`・`@testing-library/react`・
`@vitejs/plugin-react` は devDependencies にあるだけで使われていない。描画を確かめたいときは、
`plugins: [react()]`・`environment: "jsdom"`・`.tsx` を含む一時の vitest 設定を作って
`npx vitest run --config <一時設定>` で実行する（**設定ファイルはリポジトリ内に置くこと。**
リポジトリ外に置くと `vitest/config` を解決できず起動に失敗する）。常設したい場合は
テスト設定そのものの変更になるため、その旨をIssueで相談する。

**`npm run build` は素で実行すると落ちる。** `/auth/callback` のページデータ収集で Supabase の
URLが `undefined` になり `ERR_INVALID_URL` で失敗する。`.env.local` が無い環境（クローン直後・
GitHub Actions の無人実行）では、CI と同じプレースホルダーを渡して実行する。

```bash
DATABASE_URL=mysql://root@127.0.0.1:3306/db_console_test \
NEXT_PUBLIC_SUPABASE_URL=https://dummy-project.supabase.co \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy-publishable-key-for-ci-only \
npm run build
```

値は `.github/workflows/ci.yml` の `env:` と同じもので、**実シークレットではない**（接続もしない）。

`npm run dev`・`npm run db:migrate` は `.env.local` を `source` するため無人実行では使えない。
**`db:migrate:deploy` の npm script は無い**（共有ワークフローが `--if-present` で呼ぶため落ちないが、
マイグレーションは実行されない）。マイグレーションが要る変更では、`npx prisma migrate deploy` を
明示的に使う。

**手書きしたマイグレーションが `schema.prisma` と一致しているかはCIでは検出できない**（CIは
`prisma migrate deploy` で適用するだけ）。ENUMの値を1つ書き漏らしても lint・型チェック・テスト・
ビルドはすべて通り、本番でだけ `Data truncated for column ...` で落ちる。空のDBを1つ用意して
次の2つを流し、**No difference detected**（終了コード0）を確認する。**Prisma 7 の `migrate diff` に
`--shadow-database-url` は無い**（`--from-migrations` も使わない。設定は `prisma.config.ts` から読む）。

```bash
export DATABASE_URL="mysql://<user>:<pass>@127.0.0.1:3306/<空のDB>"
npx prisma migrate deploy
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

**MySQL/MariaDB の ENUM は列に紐づく型なので、enum を使っている列を `DROP COLUMN` すれば
`schema.prisma` から enum 定義を消すだけで差分なしになる**（`DROP TYPE` にあたる文は要らない。
#105 の `DatabaseMode` で確認）。

**サブPCのリリース検証（issue-deck の統合検証）でビルドを通すには `bash scripts/verify-build.sh` を使う**（#207）。
統合検証のコマンドは `.env` の無い新しいworktreeで単独の `bash -c` として走るため、検証用DBも自前で用意する。
このスクリプトはサブPCの `mysqld` を一時ディレクトリ・空きポート・認証なしrootで起動し、
`prisma migrate deploy` → `npm run build` を流して終了時に必ず止めて消す（常駐DB・実シークレットには触れない）。
サブPCは MySQL 8.0 で本番・CIの MariaDB 10.11 とは別物のため、マイグレーションが適用できるかは分かるが
MariaDB 固有の差異までは保証しない（それはCIの役割）。

`prisma.config.ts` は DATABASE_URL が未設定のとき、接続できないプレースホルダーへ倒す。
**これが無いと `npm ci` の postinstall（`prisma generate`）ごと落ちる。** 詳細はファイル内のコメントを参照。

CIのDBは **MariaDB 10.11**。本番がMariaDBで、このアプリはMariaDB固有の挙動（`mariadb` ドライバ）を
扱うため、他アプリの `mysql:8.0` とは揃えていない。

## マルチエージェント運用

**Issueの計画・実装はホスト上のセッションで行う。GitHub Actions 経由のIssue実装は無い。**
issue-deck が経路ごと廃止し（guchi-apps/issue-deck#4680）、このリポジトリの caller
（`claude-issue-dispatch.yml`）も削除した（#258）。`@claude` コメントを書いても実装は始まらない。
caller を復活させない——参照先の共有ワークフローは `workflows/v53` 以降に存在しない。

GitHub Actions 上で Claude を無人実行するのは、PRの自動レビュー（`claude-review-develop.yml`）と、
その指摘の修正・CI失敗の修正・コンフリクト解消・PR修復の各ワークフローと、公開の版上げ
（`release-flow-version.yml`。上げ幅と更新履歴の判定）である。
ワークフローの実体は `guchi-apps/issue-deck` にあり、このリポジトリの `.github/workflows/` には
`uses:` で参照する薄い caller だけを置いている。**caller を追加・更新するときは、既存の caller と
同じタグへ必ず揃える**（`uses:` と `prompts-ref` の両方）。

**タグは「どのジョブが存在するか」も固定する。** 参照先の共有ワークフローは issue-deck の `main` で
先に育つため、caller のトリガー（`on:`）を新しいジョブへ合わせて広げても、参照しているタグ時点に
そのジョブが無ければ何も起きない。「トリガーは足したのに動かない」ときは、まず
`gh api repos/guchi-apps/issue-deck/contents/.github/workflows/<reusable-*.yml>?ref=<タグ> --jq .content | base64 -d`
で、そのタグにジョブ本体が入っているかを確かめる（実例: guchi-apps/db-console#60）。

コンフリクトの自動解消（`claude-conflict-resolve.yml`）は、develop向けPRが
`develop` とコンフリクトすると無人で解消を試みる。

設計・運用の詳細は issue-deck 側を参照する。

- 進捗管理の設計: [progress-status-architecture.md](https://github.com/guchi-apps/issue-deck/blob/main/docs/progress-status-architecture.md)
- Actions経由のIssue実装の廃止: [actions-implementation-retirement.md](https://github.com/guchi-apps/issue-deck/blob/main/docs/actions-implementation-retirement.md)

### ブランチ

- 機能開発: `develop`（**デフォルトブランチ**）
- 安定版 / 本番デプロイ: `main`（マージ時に GitHub Actions が VPS へデプロイ）

Issue専用ブランチは `develop` から作成し、ブランチ名は **`issue-<Issue番号>`** とする（例: `issue-19`）。
ワークフローはブランチ名から対象Issueを特定するため、**この命名規約に従わないブランチはすべて対象外**になる。

デフォルトブランチは `develop` から変えない。`issues`・`workflow_run` などのイベントはデフォルトブランチの
ワークフロー定義で起動するため、`main` に戻すと `develop` へ入れたワークフローの変更がリリースまで効かなくなる。

### Issueの進捗

**進捗は GitHub Projects の Status で管理する。進捗ラベルは存在しない**
（issue-deck#1010 / #991 Phase 5 で `01.wip`〜`09.main` を廃止した）。

1. `Ready` — 未着手
2. `Planning` — 計画検討中（`21.plan-required` 選択時のみ経由）
3. `Implementation` — 実装中
4. `Develop PR` — developへPR作成・マージ中
5. `Develop` — developへマージ完了（main未反映）
6. `Release` — mainへPR作成・マージ中
7. `Done` — mainへマージ完了。この時点でissueをcloseする

**`gh issue edit` で進捗を進めることはできない。** Status を書けるのは issue-deck だけで、
ワークフローは進捗報告API（`POST /api/progress`）へ報告する。ブランチのpush・PR作成・PRマージを
トリガーに自動で遷移するため、エージェントが自分で進捗を動かす必要はない。

### リリース（develop→main）

**リリースは issue-deck の「公開する」で行う**（旧 `release-develop-to-main.yml` によるバンプPR・リリースPRは
廃止・削除した）。設定で自動公開を有効にしている場合は、条件を満たすと issue-deck が同じ公開を始める。
仕組みの正は issue-deck の [release.md「公開フロー」](https://github.com/guchi-apps/issue-deck/blob/main/docs/multi-agent/release.md)。

1. develop の先端から `release/<番号>` ブランチと main 向けPRが作られ、コンフリクト・CI・統合ビルド
   （`scripts/verify-build.sh`）・全体レビューで点検する
2. 点検に合格すると `release-flow-version.yml` が起動し、`release/<番号>` へ版上げのコミットを積む。
   上げ幅は main とのコード差分から自動判定する
3. 最終確認に通ると **issue-deck がPRを自動でマージする。手動ではマージしない**
4. `deploy.yml` が `v<version>` タグを作って VPS へデプロイし、稼働版の照合まで終えると、main を
   develop へ戻す同期PR（`release-sync/main-<SHA>`）が作られる

エージェントはこのフローを自分で起動せず、公開PRの作成・マージもしない。バージョンを手で書き換える必要もない
（`package.json` の `version` は公開の版上げだけが更新する）。

**実装エージェントは `npm version` 系コマンドを実行せず、`package.json` の `version` と
更新履歴（`src/lib/changelog.ts`）を変更しない。** 版上げのなかで `npm version` が
`scripts/version-changelog.mjs`（`"version"` lifecycle）を呼び、リリース差分から生成した
利用者向けの文面を `APP_CHANGELOG` の先頭へ挿入する。Issueごとに手で追記すると、
並行して進む他のIssueと必ずコンフリクトする。画面表示は設定画面の「アプリ情報」
（`src/components/changelog-dialog.tsx`）。版上げは依存をインストールせずに動くので、
`version-changelog.mjs` は Node 標準モジュールだけで完結させる。

### 条件を表すラベル（進捗とは別軸）

Status = 今どこにいるか、Label = どんな性質・条件があるか、という役割分担にしている。

| ラベル | 意味 |
|---|---|
| `00.check-user` | ユーザーの確認・指示が必要。どの段階でも併用する |
| `01.check-*` | `00.check-user` が付いた理由（`plan`・`input`・`merge`・`blocked`・`answered`） |
| `11.local` | ローカル（VSCode等）で対応中。付いている間は無人実行を起動しない |
| `21.plan-required` | 実装前に計画を提示し承認を得る |
| `25.artifact-required` | 実装前に見た目のアーティファクトを公開して承認を得る |
| `71.manual-step` | エージェントが代行できないユーザー自身の手作業 |

`22.merge-confirm-required`・`23.preview-required`・`24.screenshot-required` は廃止された。
現行の自動レビュー（共有ワークフロー）はこれらを見ないため、**付いていてもdevelopへの自動マージは止まらない。**

### 自動マージ不可カテゴリ

以下に該当する変更は自動マージせず `00.check-user` を付与してユーザーの確認を待つ。

- 認証・認可（Supabase Auth まわり・`src/proxy.ts`）
- **SQLの実行経路**（識別子のエスケープ・SQLガード・接続ユーザーの権限）
- DBスキーマ変更・マイグレーション（`prisma/migrations/**`）
- 本番環境の設定（`deploy/**`）
- GitHub Actionsやデプロイ設定（`.github/workflows/**`）
- Secretsや環境変数（`.env*`・`scripts/sync-github-secrets.sh`）
- 課金・決済
- 大規模な依存関係の更新

### 実装エージェントの禁止事項

- `main` / `develop` への直接コミット・push
- 他Issueのブランチの編集
- 担当Issue以外の実装（別件を新規Issueとして起票するのはよい）
- 不要なforce push
- 自分が作成したPull Requestの自己マージ
- **本番DBへの接続・変更**（`npm run db:tunnel:prod`・`npm run dev:prod-db` を無人実行で使わない）

### コミット・PR・コメントの書き方

- コミットメッセージ・PRタイトル・PR本文・issueコメントは**日本語**で書く
- コミットの author は `Claude Code <claude-code@example.com>` にする
- `develop` 宛のPR本文には、対応Issue・実装内容・テスト内容・確認方法・注意点を記載する。
  developマージ時点ではissueをcloseしない運用のため、`closes #番号` / `fixes #番号` は使わず
  `#番号` のみ記載する

### 依存関係の追加

新しい依存関係を追加する前には、必ずユーザーに確認を取る。無人実行では確認相手がいないため、
追加が必要だと判断した場合は追加せずに作業を止め、`00.check-user` を付与したうえで
なぜ必要かをIssueコメントで相談する。

### シークレットの扱い

APIキー・トークン・パスワード等の実シークレットをコミットしない。コミットしてよいのは値を空にした
サンプル（`.env.example`・`.env.op.example`）と、1Passwordの `op://vault/item/field` 形式の参照だけを
書いたテンプレート（`.env.tpl`）に限る。実値は `.gitignore` 済みの `.env*` と1Password側、および
GitHubのsecret/variableにのみ置く。

**実行時の1Password呼び出しは行わない**（issue-deck#1307）。GitHub Actions は GitHubの
secret/variable から値を取得する。

**このリポジトリは public である**（2026-08-18に private から変更。#49）。GitHub Actions の
標準ランナーぶんが課金対象外になるのが目的で、運用上は次の3点が変わっている。

- **Secret scanning と push protection が有効。** 実シークレットらしき文字列を含むコミットは
  push が拒否される。ダミー値をサンプルへ書くときも、実在するトークン形式（`ghp_` 等）を
  真似た文字列は使わない
- **Actions の成果物（`build-artifact`）とログは誰でもダウンロードできる。** ビルドへ
  シークレットを焼き込まない。クライアントバンドルへ入る `NEXT_PUBLIC_*` は公開前提の値だけにする
- **issue / PR の本文とコメントも全世界から読める。** 個人のメールアドレス・VPSの実IP・
  実パスワードを書かない。書いてしまった場合は編集ではなく削除する（編集履歴に原文が残るため）

**課金が外れたことを billing usage API の `netAmount` で判定してはいけない。** private でも
無料枠（3,000分/月）の範囲内なら `netAmount` は $0 になり、public 化の前後で値が変わらない。
`GET /organizations/<org>/settings/billing/usage` の結果から**現在 private なリポジトリぶんの
`Minutes` を合計**し、無料枠に対してどれだけ消費しているかで見る（#49）。
