"use server";

import { revalidatePath } from "next/cache";

import { parseColumnSettings } from "@/lib/column-preference";
import { getTableColumns } from "@/lib/introspection";
import { requireUserId } from "@/lib/session";
import { deleteTablePreference, saveTablePreference } from "@/lib/table-preference";

export interface PreferenceActionResult {
  error?: string;
}

/**
 * 表示列の設定を保存する（#271）。`__columns` が無ければ設定を消して初期状態に戻す。
 * `getTableColumns()` が許可リストとテーブルの実在を確かめる。
 */
export async function saveTablePreferenceAction(
  formData: FormData,
): Promise<PreferenceActionResult> {
  const userId = await requireUserId();
  const db = String(formData.get("__db") ?? "");
  const table = String(formData.get("__table") ?? "");
  const columnsJson = formData.get("__columns");

  try {
    const actualColumns = (await getTableColumns(db, table)).map((column) => column.name);
    if (columnsJson === null) {
      await deleteTablePreference(userId, db, table);
    } else {
      const columns = parseColumnSettings(String(columnsJson));
      if (!columns?.some((c) => c.visible && actualColumns.includes(c.name))) {
        return { error: "表示するカラムを1つ以上選んでください" };
      }
      await saveTablePreference(userId, db, table, actualColumns, {
        columns,
        summaryColumn: String(formData.get("__summary") ?? "") || null,
      });
    }
  } catch (error) {
    console.error("表示列の設定の保存に失敗しました", error);
    return { error: "設定を保存できませんでした" };
  }
  revalidatePath(`/databases/${db}/tables/${table}`);
  return {};
}
