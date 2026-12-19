"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { deleteRowsAction } from "@/app/databases/[db]/tables/[table]/actions";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MobileRowCell {
  column: string;
  /** 表示用に文字列化した値。NULL のときは "NULL"。 */
  value: string;
  isNull: boolean;
  /** 外部キーの列なら、参照先テーブルをその値で絞り込んだ一覧へのリンク。 */
  href?: string;
}

export interface MobileRow {
  /** 主キーの値（JSON）。主キーが無い・ビューのときは null（選択・編集・削除を出さない）。 */
  pkJson: string | null;
  /** 行の左に小さく出す主キーの値。複合主キーは ", " 区切り。 */
  pkLabel: string | null;
  /** 行の主表示。表示名になる列の値（無ければ先頭の列の値）。 */
  primary: string;
  cells: MobileRowCell[];
}

/**
 * スマホ（md 未満）のレコード一覧（#269）。
 *
 * 1行 = 選択チェック／主キー／表示名になる列だけにし、行をタップすると全項目を
 * 下からのシートで見せる。チェックは一覧を包む一括削除フォーム（`__pk`）に属するため、
 * このコンポーネントはそのフォームの内側に置く。シートはポータルでフォームの外へ出るので、
 * シートの1件削除は自前の `<form>` を持てる（フォームの入れ子にならない）。
 */
export function MobileRowList({
  db,
  table,
  rows,
  canEditRows,
}: {
  db: string;
  table: string;
  rows: MobileRow[];
  canEditRows: boolean;
}) {
  // 閉じるアニメーションの間も中身を残すため、開閉と表示中の行を分けて持つ。
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const row = selected === null ? null : rows[selected];

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border px-3 py-6 text-center text-sm">
        レコードがありません
      </p>
    );
  }

  return (
    <>
      <ul className="min-w-0 divide-y overflow-hidden rounded-lg border">
        {rows.map((r, i) => (
          <li key={i} className="flex min-h-13 min-w-0 items-stretch has-checked:bg-muted/60">
            {canEditRows && r.pkJson !== null && (
              <label className="flex w-11 shrink-0 items-center justify-center">
                <input
                  type="checkbox"
                  name="__pk"
                  value={r.pkJson}
                  className="h-5 w-5"
                  aria-label={`${r.primary} を選択`}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => {
                setSelected(i);
                setOpen(true);
              }}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 py-2 pr-2 text-left text-sm hover:bg-accent/50",
                !(canEditRows && r.pkJson !== null) && "pl-3",
              )}
            >
              {r.pkLabel !== null && (
                <span className="text-muted-foreground max-w-[40%] shrink-0 truncate font-mono text-xs tabular-nums">
                  {r.pkLabel}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{r.primary}</span>
              <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="bg-background fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl border-t shadow-lg transition-transform duration-200 data-ending-style:translate-y-full data-starting-style:translate-y-full">
            {row && (
              <>
                <div className="bg-muted-foreground/30 mx-auto mt-2 h-1.5 w-10 rounded-full" aria-hidden />
                <div className="flex items-center gap-2 border-b px-4 pt-2 pb-3">
                  <div className="min-w-0 flex-1">
                    <Dialog.Description className="text-muted-foreground truncate font-mono text-xs">
                      {table}
                      {row.pkLabel !== null && ` · ${row.pkLabel}`}
                    </Dialog.Description>
                    <Dialog.Title className="truncate text-lg font-semibold">
                      {row.primary}
                    </Dialog.Title>
                  </div>
                  <Dialog.Close className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-3")}>
                    閉じる
                  </Dialog.Close>
                </div>

                <dl className="min-h-0 flex-1 divide-y overflow-y-auto px-4">
                  {row.cells.map((cell) => (
                    <div key={cell.column} className="flex min-w-0 justify-between gap-3 py-2.5 text-sm">
                      <dt className="text-muted-foreground shrink-0">{cell.column}</dt>
                      <dd className="min-w-0 text-right break-all whitespace-pre-wrap">
                        {cell.href ? (
                          <Link
                            href={cell.href}
                            onClick={() => setOpen(false)}
                            className="text-primary underline underline-offset-2 hover:no-underline"
                          >
                            {cell.value}
                          </Link>
                        ) : (
                          <span className={cn(cell.isNull && "text-muted-foreground italic")}>
                            {cell.value}
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>

                {canEditRows && row.pkJson !== null && (
                  <div className="flex gap-2 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <Link
                      href={`/databases/${db}/tables/${table}/edit?pk=${encodeURIComponent(row.pkJson)}`}
                      className={cn(buttonVariants(), "min-h-11 flex-1")}
                    >
                      編集
                    </Link>
                    <form action={deleteRowsAction} className="flex flex-1">
                      <input type="hidden" name="__db" value={db} />
                      <input type="hidden" name="__table" value={table} />
                      <input type="hidden" name="__pk" value={row.pkJson} />
                      <ConfirmSubmitButton
                        confirmMessage="このレコードを削除しますか？この操作は取り消せません。"
                        className="min-h-11 flex-1 rounded-md border border-red-300 px-3 text-sm text-red-600 hover:bg-red-50"
                      >
                        削除
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                )}
              </>
            )}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
