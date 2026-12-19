import { cache } from "react";
import type { RowDataPacket } from "mysql2/promise";

import { getDatabasesConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { assertTableExists } from "@/lib/identifier";
import { getDataPool, getPoolForOperation } from "@/lib/target-db";

export interface PinnedTableEntry {
  databaseName: string;
  tableName: string;
  /** 削除・改名された、またはDBが管理対象から外れたテーブル。リンクにしない。 */
  missing: boolean;
}

/** JSONの配列にすると区切り文字の衝突が起きない。 */
function keyOf(databaseName: string, tableName: string): string {
  return JSON.stringify([databaseName, tableName]);
}

/**
 * 実在するテーブル・ビューのキー集合。確かめられなかったときは null。
 * 呼び出し側は許可リストに載っているDBだけを渡す。
 */
async function findExistingTables(
  pins: { databaseName: string; tableName: string }[],
): Promise<Set<string> | null> {
  try {
    const [rows] = await getDataPool().query<RowDataPacket[]>(
      `SELECT table_schema AS table_schema, table_name AS table_name
       FROM information_schema.tables
       WHERE table_schema IN (?) AND table_name IN (?)`,
      [[...new Set(pins.map((p) => p.databaseName))], [...new Set(pins.map((p) => p.tableName))]],
    );
    return new Set(rows.map((row) => keyOf(row.table_schema, row.table_name)));
  } catch (error) {
    console.error("ピン留めしたテーブルの実在確認に失敗しました", error);
    return null;
  }
}

/**
 * ユーザーのピン留め一覧（ピン留めした順）。レイアウトとページの両方から呼ぶため、
 * 1リクエストの中では使い回す。ナビゲーションを含む全画面で呼ばれるので、
 * 管理対象DBへ届かないときも例外にせず、リンクのまま返す。
 */
export const listPinnedTables = cache(async (userId: string): Promise<PinnedTableEntry[]> => {
  const pins = await db.pinnedTable.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { databaseName: "asc" }, { tableName: "asc" }],
  });
  if (pins.length === 0) return [];

  const allowed = new Set((await getDatabasesConfig()).map((entry) => entry.name));
  const checkable = pins.filter((pin) => allowed.has(pin.databaseName));
  const existing = checkable.length > 0 ? await findExistingTables(checkable) : null;

  return pins.map(({ databaseName, tableName }) => ({
    databaseName,
    tableName,
    missing:
      !allowed.has(databaseName) ||
      (existing !== null && !existing.has(keyOf(databaseName, tableName))),
  }));
});

/** 許可リストに載っているDBの、実在するテーブル・ビューだけをピン留めする。 */
export async function pinTable(
  userId: string,
  databaseName: string,
  tableName: string,
): Promise<void> {
  const pool = await getPoolForOperation(databaseName, "read-only");
  await assertTableExists(pool, databaseName, tableName);
  await db.pinnedTable.upsert({
    where: { userId_databaseName_tableName: { userId, databaseName, tableName } },
    create: { userId, databaseName, tableName },
    update: {},
  });
}

/** 解除は消えたテーブル・除外したDBにも効く必要があるため、実在を確かめない。 */
export async function unpinTable(
  userId: string,
  databaseName: string,
  tableName: string,
): Promise<void> {
  await db.pinnedTable.deleteMany({ where: { userId, databaseName, tableName } });
}
