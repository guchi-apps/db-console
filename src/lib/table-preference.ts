/** 表示列の設定（#271）をメタデータDBへ読み書きする。解釈は column-preference.ts。 */

import {
  isDefaultPreference,
  parseColumnSettings,
  resolveColumnPreference,
  type ColumnPreference,
} from "@/lib/column-preference";
import { db } from "@/lib/db";

export async function getTablePreference(
  userId: string,
  databaseName: string,
  tableName: string,
): Promise<ColumnPreference | null> {
  const row = await db.tablePreference.findUnique({
    where: { userId_databaseName_tableName: { userId, databaseName, tableName } },
  });
  if (!row) return null;
  return {
    columns: parseColumnSettings(row.columnsJson) ?? [],
    summaryColumn: row.summaryColumn,
  };
}

export async function deleteTablePreference(
  userId: string,
  databaseName: string,
  tableName: string,
): Promise<void> {
  await db.tablePreference.deleteMany({ where: { userId, databaseName, tableName } });
}

/** `actualColumns` に無い列は保存しない。既定と同じ内容なら行を消す（追加列が定義順に出るように）。 */
export async function saveTablePreference(
  userId: string,
  databaseName: string,
  tableName: string,
  actualColumns: string[],
  preference: ColumnPreference,
): Promise<void> {
  if (isDefaultPreference(actualColumns, preference)) {
    await deleteTablePreference(userId, databaseName, tableName);
    return;
  }
  const { settings, summaryColumn } = resolveColumnPreference(actualColumns, preference);
  const data = { columnsJson: JSON.stringify(settings), summaryColumn };
  await db.tablePreference.upsert({
    where: { userId_databaseName_tableName: { userId, databaseName, tableName } },
    create: { userId, databaseName, tableName, ...data },
    update: data,
  });
}
