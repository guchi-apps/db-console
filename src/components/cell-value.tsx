"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Check, X } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { CellDisplay } from "@/lib/cell-display";
import { cn } from "@/lib/utils";

/** ENUM / SET のタグの色。添字は定義内の並び順（`TAG_COLOR_COUNT` と数を揃える）。 */
const TAG_COLORS = [
  "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
];

const LINK_CLASS = "text-primary underline underline-offset-2 hover:no-underline";

/**
 * レコードの値の表示（#270）。PCの表・スマホの1行表示・詳細シートで同じ見た目にする。
 *
 * - `table`: 長い値は1行に省略し、押すと全文をダイアログで出す
 * - `line`: 1行に省略するだけ（ボタンの中に置くため操作を持たない）
 * - `detail`: 全文を出す
 */
export function CellValue({
  display,
  variant,
  column,
  href,
  onNavigate,
}: {
  display: CellDisplay;
  variant: "table" | "line" | "detail";
  /** 全文ダイアログの見出し。`table` で使う。 */
  column?: string;
  /** 外部キーの参照先へのリンク。 */
  href?: string;
  onNavigate?: () => void;
}) {
  if (variant === "table" && display.kind === "text" && display.long) {
    return <LongValue column={column ?? ""} display={display} href={href} />;
  }

  const content = renderContent(display, variant);
  if (!href) return content;
  return (
    <Link href={href} onClick={onNavigate} className={LINK_CLASS}>
      {content}
    </Link>
  );
}

function renderContent(display: CellDisplay, variant: "table" | "line" | "detail") {
  switch (display.kind) {
    case "null":
      return <span className="text-muted-foreground font-mono text-xs italic">NULL</span>;
    case "empty":
      return (
        <span className="text-muted-foreground rounded border border-dashed px-1 text-xs">
          空文字
        </span>
      );
    case "boolean":
      return display.checked ? (
        <span
          role="img"
          aria-label="はい（1）"
          title="1"
          className="inline-flex h-5 w-5 items-center justify-center rounded bg-green-100 align-middle text-green-700 dark:bg-green-950 dark:text-green-300"
        >
          <Check className="h-3.5 w-3.5" aria-hidden />
        </span>
      ) : (
        <span
          role="img"
          aria-label="いいえ（0）"
          title="0"
          className="text-muted-foreground inline-flex h-5 w-5 items-center justify-center rounded border align-middle"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </span>
      );
    case "tags":
      return (
        <span className={cn("inline-flex gap-1", variant === "detail" && "flex-wrap justify-end")}>
          {display.tags.map((tag) => (
            <span
              key={tag.label}
              className={cn(
                "rounded-full px-2 text-xs whitespace-nowrap",
                tag.color === null ? "bg-muted" : TAG_COLORS[tag.color],
              )}
            >
              {tag.label}
            </span>
          ))}
        </span>
      );
    case "text":
      if (variant !== "detail") return <>{display.text}</>;
      return display.pretty === undefined ? (
        <>{display.text}</>
      ) : (
        <span className="bg-muted block rounded-md p-2 text-left font-mono text-xs">
          {display.pretty}
        </span>
      );
  }
}

function LongValue({
  column,
  display,
  href,
}: {
  column: string;
  display: Extract<CellDisplay, { kind: "text" }>;
  href?: string;
}) {
  return (
    <Dialog.Root>
      {/* 一括削除の <form> の内側に置くため、type="button" を外さない。 */}
      <Dialog.Trigger
        type="button"
        title="全文を表示"
        className="block max-w-64 cursor-pointer truncate text-left underline decoration-dotted underline-offset-4"
      >
        {display.text.slice(0, 120)}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Popup className="bg-background fixed top-1/2 left-1/2 z-50 flex max-h-[80dvh] w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border p-4 text-left whitespace-normal shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="min-w-0 truncate font-semibold">{column}</Dialog.Title>
            <Dialog.Close className={buttonVariants({ variant: "outline" })}>閉じる</Dialog.Close>
          </div>
          <pre className="bg-muted min-h-0 overflow-auto rounded-md p-3 font-mono text-xs break-all whitespace-pre-wrap">
            {display.pretty ?? display.text}
          </pre>
          {href && (
            <Link href={href} className={LINK_CLASS}>
              参照先を開く
            </Link>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
