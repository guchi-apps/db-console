"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { pinTable, unpinTable } from "@/lib/pinned-table";
import { requireUserId } from "@/lib/session";

function target(formData: FormData): { db: string; table: string } {
  return { db: String(formData.get("__db") ?? ""), table: String(formData.get("__table") ?? "") };
}

export async function pinTableAction(formData: FormData): Promise<void> {
  const userId = await requireUserId();
  const { db, table } = target(formData);
  try {
    await pinTable(userId, db, table);
  } catch (error) {
    const message = error instanceof Error ? error.message : "ピン留めに失敗しました";
    redirect(`/databases/${db}/tables/${table}?error=${encodeURIComponent(message)}`);
  }
  // サイドバー・下タブの一覧はルートレイアウトが持つため、レイアウトごと作り直す。
  revalidatePath("/", "layout");
}

export async function unpinTableAction(formData: FormData): Promise<void> {
  const userId = await requireUserId();
  const { db, table } = target(formData);
  await unpinTable(userId, db, table);
  revalidatePath("/", "layout");
}
