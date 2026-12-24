"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";

import {
  FILTER_OPERATORS,
  MAX_FILTER_CONDITIONS,
  operatorNeedsValue,
  type FilterOperator,
  type RowFilterColumn,
  type RowFilterCondition,
} from "@/lib/row-filter";
import { cn } from "@/lib/utils";

interface DraftCondition extends RowFilterCondition {
  id: number;
  /** URLで空文字が指定されていた条件だけ、値の未入力を許す。 */
  allowEmpty: boolean;
}

const FIELD = "bg-background min-h-11 min-w-0 rounded-md border px-3 text-sm";
const BUTTON =
  "flex min-h-11 items-center justify-center rounded-md border px-4 py-2 text-sm whitespace-nowrap hover:bg-accent disabled:opacity-50";

function placeholderFor(dataType: string): string {
  if (dataType === "date") return "YYYY-MM-DD";
  if (dataType === "datetime" || dataType === "timestamp") return "YYYY-MM-DD HH:MM:SS";
  return "値";
}

/**
 * レコード一覧のツールバーと絞り込み条件欄（#272）。
 *
 * 条件欄は素の GET フォームで、「絞り込む」を押すと条件が `fc` / `fo` / `fv` としてURLへ入る。
 * 適用中の条件は、欄を閉じている間は札で出す。
 */
export function RowFilterToolbar({
  columns,
  filters,
  chips,
  clearHref,
  defaultOpen,
  hidden,
  search,
  actions,
}: {
  columns: RowFilterColumn[];
  filters: RowFilterCondition[];
  chips: { label: string; href: string }[];
  clearHref: string;
  defaultOpen: boolean;
  /** 適用しても引き継ぐクエリ（検索語・並び順）の hidden 入力。 */
  hidden: ReactNode;
  search: ReactNode;
  actions: ReactNode;
}) {
  const nextId = useRef(filters.length + 1);
  const blank = (id: number): DraftCondition => ({
    id,
    column: columns[0]?.name ?? "",
    operator: "eq",
    value: "",
    allowEmpty: false,
  });
  const initial = () =>
    filters.length > 0
      ? filters.map((f, id) => ({ ...f, id, allowEmpty: f.value === "" }))
      : [blank(0)];

  const [open, setOpen] = useState(defaultOpen);
  const [drafts, setDrafts] = useState<DraftCondition[]>(initial);

  function update(id: number, patch: Partial<DraftCondition>) {
    setDrafts((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 md:gap-3">
      {/* md以上は検索と操作ボタンを1行のツールバーにまとめる。 */}
      <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center md:gap-3">
        {search}
        <div className="flex flex-wrap gap-2 md:ml-auto md:shrink-0">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={cn(BUTTON, open && "bg-primary text-primary-foreground hover:bg-primary/90")}
          >
            絞り込み
            {chips.length > 0 && (
              <span
                className={cn(
                  "ml-1.5 rounded-full px-1.5 text-xs",
                  open ? "bg-background text-foreground" : "bg-primary text-primary-foreground",
                )}
              >
                {chips.length}
              </span>
            )}
          </button>
          {actions}
        </div>
      </div>

      {open && (
        <form
          action=""
          method="get"
          className="bg-muted/40 flex min-w-0 flex-col gap-2 rounded-lg border p-3"
        >
          {hidden}
          {drafts.map((draft, i) => {
            const needsValue = operatorNeedsValue(draft.operator);
            const column = columns.find((c) => c.name === draft.column);
            return (
              <div
                key={draft.id}
                className="bg-background grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] gap-2 rounded-lg border p-2 md:flex md:items-center md:border-0 md:bg-transparent md:p-0"
              >
                <span className="text-muted-foreground hidden w-10 shrink-0 text-xs md:block">
                  {i === 0 ? "条件" : "かつ"}
                </span>
                <select
                  name="fc"
                  aria-label={`条件${i + 1}のカラム`}
                  value={draft.column}
                  onChange={(e) => update(draft.id, { column: e.target.value })}
                  className={cn(FIELD, "col-span-2 md:w-48")}
                >
                  {/* URLに実在しない列があるときも、別の列へ化けさせずに見せる。 */}
                  {!column && <option value={draft.column}>{draft.column}</option>}
                  {columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  name="fo"
                  aria-label={`条件${i + 1}の演算子`}
                  value={draft.operator}
                  onChange={(e) =>
                    update(draft.id, { operator: e.target.value as FilterOperator })
                  }
                  className={cn(FIELD, "order-1 md:order-none md:w-40")}
                >
                  {FILTER_OPERATORS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
                {/* disabled にすると送信されず fc/fo/fv の組がずれるため、readOnly で空を送る。 */}
                <input
                  type="text"
                  name="fv"
                  aria-label={`条件${i + 1}の値`}
                  value={needsValue ? draft.value : ""}
                  readOnly={!needsValue}
                  required={needsValue && !draft.allowEmpty}
                  placeholder={needsValue ? placeholderFor(column?.dataType ?? "") : "値は不要"}
                  onChange={(e) => update(draft.id, { value: e.target.value })}
                  className={cn(
                    FIELD,
                    "order-1 col-span-2 md:order-none md:w-72",
                    !needsValue && "bg-muted",
                  )}
                />
                <button
                  type="button"
                  onClick={() => setDrafts((list) => list.filter((d) => d.id !== draft.id))}
                  aria-label={`条件${i + 1}を削除`}
                  className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-md border hover:bg-accent"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            );
          })}
          <div className="flex flex-wrap justify-between gap-2">
            <button
              type="button"
              disabled={drafts.length >= MAX_FILTER_CONDITIONS}
              onClick={() => setDrafts((list) => [...list, blank(nextId.current++)])}
              className={cn(BUTTON, "bg-background w-full md:w-auto")}
            >
              + 条件を追加
            </button>
            <div className="flex w-full gap-2 md:w-auto">
              <Link
                href={clearHref}
                onClick={() => {
                  // 何も適用していないと遷移先が同じになるため、入力欄はここで戻す。
                  setDrafts([blank(nextId.current++)]);
                  setOpen(false);
                }}
                className={cn(BUTTON, "bg-background")}
              >
                すべて解除
              </Link>
              <button
                type="submit"
                className={cn(
                  BUTTON,
                  "bg-primary text-primary-foreground hover:bg-primary/90 flex-1 md:flex-none",
                )}
              >
                絞り込む
              </button>
            </div>
          </div>
        </form>
      )}

      {!open && chips.length > 0 && (
        <ul className="flex min-w-0 flex-wrap gap-2" aria-label="適用中の絞り込み">
          {chips.map((chip, i) => (
            <li
              key={i}
              className="bg-muted flex min-h-11 max-w-full items-center rounded-full border pl-3.5 text-sm"
            >
              <span className="truncate">{chip.label}</span>
              <Link
                href={chip.href}
                aria-label={`条件「${chip.label}」を外す`}
                className="text-muted-foreground hover:text-foreground flex min-h-11 w-11 shrink-0 items-center justify-center"
              >
                <X className="h-4 w-4" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
