"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState, useTransition } from "react";

import { saveTablePreferenceAction } from "@/app/databases/[db]/tables/[table]/preference-actions";
import { buttonVariants } from "@/components/ui/button";
import type { ColumnSetting } from "@/lib/column-preference";
import { cn } from "@/lib/utils";

export interface ColumnSettingItem extends ColumnSetting {
  type: string;
  isPrimaryKey: boolean;
}

/** テーブル画面の「カラム」ボタンと、表示する列・並び順・主な列を選ぶダイアログ（#271）。 */
export function ColumnSettingsDialog({
  db,
  table,
  columns,
  summaryColumn,
  autoSummaryColumn,
}: {
  db: string;
  table: string;
  columns: ColumnSettingItem[];
  /** 保存してある主な列。null は自動。 */
  summaryColumn: string | null;
  autoSummaryColumn: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(columns);
  const [summary, setSummary] = useState(summaryColumn ?? "");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const hiddenCount = columns.filter((column) => !column.visible).length;

  /** 開くたびに保存済みの内容から始める（キャンセルした変更を持ち越さない）。 */
  function handleOpenChange(next: boolean) {
    if (next) {
      setItems(columns);
      setSummary(summaryColumn ?? "");
      setError(undefined);
    }
    setOpen(next);
  }

  function move(index: number, offset: -1 | 1) {
    const next = [...items];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setItems(next);
  }

  function submit(reset: boolean) {
    const formData = new FormData();
    formData.set("__db", db);
    formData.set("__table", table);
    if (!reset) {
      formData.set(
        "__columns",
        JSON.stringify(items.map(({ name, visible }) => ({ name, visible }))),
      );
      formData.set("__summary", summary);
    }
    startTransition(async () => {
      const result = await saveTablePreferenceAction(formData);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  }

  const moveClass = cn(buttonVariants({ variant: "outline" }), "h-10 w-10 px-0");

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger className="flex min-h-11 items-center gap-1.5 rounded-md border px-4 py-2 text-sm whitespace-nowrap hover:bg-accent">
        カラム
        {hiddenCount > 0 && (
          <span className="bg-primary text-primary-foreground rounded-full px-2 text-xs md:hidden">
            {hiddenCount}件非表示
          </span>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Popup className="bg-background fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl border-t shadow-lg md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-[min(28rem,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-xl md:border">
          <div className="border-b px-4 py-3">
            <Dialog.Title className="text-lg font-semibold break-all">
              {table} の表示するカラム
            </Dialog.Title>
            <Dialog.Description className="text-muted-foreground text-xs">
              設定は自分だけに保存されます
            </Dialog.Description>
          </div>

          <ul className="min-h-0 flex-1 divide-y overflow-y-auto px-4">
            {items.map((item, i) => (
              <li key={item.name} className="flex min-h-12 items-center gap-2 py-1">
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0"
                    checked={item.visible}
                    onChange={(event) =>
                      setItems(
                        items.map((other, j) =>
                          j === i ? { ...other, visible: event.target.checked } : other,
                        ),
                      )
                    }
                  />
                  <span className={cn("min-w-0", !item.visible && "text-muted-foreground")}>
                    <span className="block truncate font-mono text-sm">{item.name}</span>
                    <span className="text-muted-foreground flex gap-3 text-xs">
                      <span className="min-w-0 truncate">{item.type}</span>
                      {item.isPrimaryKey && <span className="shrink-0">主キー</span>}
                    </span>
                  </span>
                </label>
                <button
                  type="button"
                  className={moveClass}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label={`${item.name} を上へ`}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  type="button"
                  className={moveClass}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={`${item.name} を下へ`}
                >
                  <ArrowDown aria-hidden />
                </button>
              </li>
            ))}
          </ul>

          <label className="block border-t px-4 py-3 text-sm">
            スマホの一覧に出す主なカラム
            <select
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="bg-background mt-1.5 min-h-11 w-full rounded-md border px-3"
            >
              <option value="">
                自動{autoSummaryColumn !== null && `（${autoSummaryColumn}）`}
              </option>
              {items.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p role="alert" className="px-4 pb-2 text-sm text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              disabled={pending}
              onClick={() => submit(true)}
              className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-3")}
            >
              初期状態に戻す
            </button>
            <div className="ml-auto flex gap-2">
              <Dialog.Close className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-3")}>
                キャンセル
              </Dialog.Close>
              <button
                type="button"
                disabled={pending || !items.some((item) => item.visible)}
                onClick={() => submit(false)}
                className={cn(buttonVariants(), "min-h-11 px-4")}
              >
                表示を保存
              </button>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
