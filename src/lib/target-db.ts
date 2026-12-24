import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";

import { FORBIDDEN_DATABASE_NAMES, getDatabaseEntry } from "@/lib/config";

// 管理対象DB（asset-manager, car-care, wordpress 等）への接続専用プール。
// db-console 自身のメタデータDB（app_db_console）は lib/db.ts の Prisma 経由でアクセスする。
//
// max_connections=50 をVPS上の全アプリで共有しているため、プールは小さく保つ。
// database を固定せず、常に完全修飾テーブル名（lib/identifier.ts の qualifyTable）で
// クエリを組み立てることで、プールされたコネクション間で `USE` によるセッション状態を
// 持ち回さない設計にしている。SQL実行画面（sql-execute.ts）だけは修飾なしの表名を通すために
// `USE` を発行するが、そのコネクションは使い終えたら破棄し、プールへ戻さない（#139）。

let dataPool: Pool | null = null;
let schemaPool: Pool | null = null;

export function createTargetPool(user: string, password: string): Pool {
  return mysql.createPool({
    // TARGET_DB_HOST/PORT は、ローカル開発からSSHトンネル経由で本番データを
    // 参照する場合など、管理対象DBの接続先がdb-console自身のメタデータDB（DB_HOST/DB_PORT）
    // と異なるときにだけ設定する。本番環境では同一MariaDBインスタンスのため未設定でよい。
    host: process.env.TARGET_DB_HOST ?? process.env.DB_HOST,
    port: Number(process.env.TARGET_DB_PORT ?? process.env.DB_PORT ?? 3306),
    user,
    password,
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 30_000,
    namedPlaceholders: false,
    // DATE / DATETIME / TIMESTAMP を Date にせず、DBが返した文字列のまま扱う。既定の Date だと
    // プロセスのTZで解釈されるため、TZがUTC以外のサーバーでは編集フォームへ出す値がずれ、
    // そのまま書き戻すと他アプリのデータを壊す（#131）。
    dateStrings: true,
  });
}

/** レコードの閲覧・追加・更新・削除に使う通常操作用ロール（db_console_data）。 */
export function getDataPool(): Pool {
  if (!dataPool) {
    dataPool = createTargetPool(
      process.env.DB_CONSOLE_DATA_USER!,
      process.env.DB_CONSOLE_DATA_PASSWORD!,
    );
  }
  return dataPool;
}

/** テーブル・カラム・インデックスのDDL操作に使う構造変更用ロール（db_console_schema）。 */
export function getSchemaPool(): Pool {
  if (!schemaPool) {
    schemaPool = createTargetPool(
      process.env.DB_CONSOLE_SCHEMA_USER!,
      process.env.DB_CONSOLE_SCHEMA_PASSWORD!,
    );
  }
  return schemaPool;
}

export class DatabaseNotAllowedError extends Error {
  constructor(databaseName: string) {
    super(`許可されていないデータベースです: ${databaseName}`);
    this.name = "DatabaseNotAllowedError";
  }
}

/**
 * 呼び出し側が行う操作の種類。**どのロールのプールを使うかを選ぶためだけの値**で、
 * 「このDBでその操作をしてよいか」の判定には使わない（管理対象DBごとの操作モードは
 * #105 で廃止し、許可リストに載っているDBはすべて構造変更まで行える）。
 * 構造変更の歯止めは、実行前の確認ダイアログと再認証（src/lib/reauth.ts）が担う。
 */
export type DatabaseOperation = "read-only" | "data-write" | "schema-write";

/**
 * 許可リスト判定を行った上で、操作の種類に合ったロールのプールを返す。
 * この関数を経由せずに getDataPool/getSchemaPool を直接呼ぶAPIルートを作らないこと
 * （許可リスト判定の抜け漏れを防ぐため）。
 */
export async function getPoolForOperation(
  databaseName: string,
  operation: DatabaseOperation,
): Promise<Pool> {
  const entry = await getDatabaseEntry(databaseName);
  if (!entry) {
    throw new DatabaseNotAllowedError(databaseName);
  }
  return operation === "schema-write" ? getSchemaPool() : getDataPool();
}

async function querySchemaNames(pool: Pool): Promise<string[]> {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT schema_name AS schema_name FROM information_schema.schemata",
    );
    return rows.map((row) => row.schema_name as string);
  } catch {
    // ロール未設定・接続不可などで失敗しても、設定画面自体は表示できるようにする。
    return [];
  }
}

/**
 * db_console_data / db_console_schema ロールに GRANT 済みで、まだ ManagedDatabase に
 * 未登録のDB名一覧を返す（設定画面の新規登録フォームの選択肢用）。
 * MariaDBは `information_schema.schemata` を、接続ユーザーが権限を持つDBだけに絞って
 * 返すため、ここでの結果は「GRANT済みだが未登録」の候補と一致する。
 */
export async function listRegistrableDatabaseNames(): Promise<string[]> {
  const [dataNames, schemaNames] = await Promise.all([
    querySchemaNames(getDataPool()),
    querySchemaNames(getSchemaPool()),
  ]);

  const names = new Set([...dataNames, ...schemaNames]);
  for (const forbidden of FORBIDDEN_DATABASE_NAMES) {
    names.delete(forbidden);
  }
  names.delete(process.env.DB_NAME ?? "");

  return [...names].sort();
}
