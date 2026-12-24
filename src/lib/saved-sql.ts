import { Prisma } from "@prisma/client";

import { getDatabaseEntry } from "@/lib/config";
import { db } from "@/lib/db";
import { SAVED_SQL_NAME_MAX, type SavedSqlEntry } from "@/lib/saved-sql-constants";

// SQL実行画面で名前を付けて保存したSQL（#273）。読み書きはすべて userId で絞り、本人にだけ見せる。
// ここは文字列を保管するだけで、実行はしない。呼び出したSQLは入力欄へ戻り、
// 通常の実行経路（SQLガード・構造変更の確認と再認証）を通る。

/** MariaDBの TEXT 型に入るバイト数。 */
const SAVED_SQL_MAX_BYTES = 65535;

export type SaveSqlResult =
  | { status: "saved" }
  /** 同じ名前がある。上書きは利用者が選んだときだけ行う。 */
  | { status: "duplicate" }
  | { status: "error"; message: string };

export async function listSavedSql(
  userId: string,
  databaseName: string,
): Promise<SavedSqlEntry[]> {
  return db.savedSql.findMany({
    where: { userId, databaseName },
    orderBy: { name: "asc" },
    select: { id: true, name: true, sqlText: true },
  });
}

export async function saveSql({
  userId,
  databaseName,
  name,
  sqlText,
  overwrite,
}: {
  userId: string;
  databaseName: string;
  name: string;
  sqlText: string;
  overwrite: boolean;
}): Promise<SaveSqlResult> {
  const trimmedName = name.trim();
  if (!trimmedName) return { status: "error", message: "保存名を入力してください" };
  if (trimmedName.length > SAVED_SQL_NAME_MAX) {
    return { status: "error", message: `保存名は${SAVED_SQL_NAME_MAX}文字までです` };
  }
  if (!sqlText.trim()) return { status: "error", message: "保存するSQLを入力してください" };
  if (Buffer.byteLength(sqlText, "utf8") > SAVED_SQL_MAX_BYTES) {
    return { status: "error", message: "SQLが長すぎて保存できません（64KBまで）" };
  }
  if (!(await getDatabaseEntry(databaseName))) {
    return { status: "error", message: "このデータベースは管理対象ではありません" };
  }

  const data = { userId, databaseName, name: trimmedName, sqlText };
  if (overwrite) {
    await db.savedSql.upsert({
      where: {
        userId_databaseName_name: { userId, databaseName, name: trimmedName },
      },
      create: data,
      update: { sqlText },
    });
    return { status: "saved" };
  }

  try {
    await db.savedSql.create({ data });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "duplicate" };
    }
    throw error;
  }
  return { status: "saved" };
}

export async function deleteSavedSql(
  userId: string,
  databaseName: string,
  id: string,
): Promise<void> {
  // id だけで消すと他人の行に届くため、必ず userId も条件にする。
  await db.savedSql.deleteMany({ where: { id, userId, databaseName } });
}
