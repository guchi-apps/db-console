import Link from "next/link";
import { Pin, TriangleAlert, X } from "lucide-react";

import { unpinTableAction } from "@/app/databases/[db]/tables/[table]/pin-actions";
import type { PinnedTableEntry } from "@/lib/pinned-table";
import { cn } from "@/lib/utils";

/**
 * ピン留めしたテーブルの一覧。ホーム（サーバー）とスマホの下タブのシート（クライアント）で使う。
 * 見つからないテーブルはリンクにせず、「外す」だけを出す。
 */
export function PinnedTableList({
  pins,
  className,
  onNavigate,
}: {
  pins: PinnedTableEntry[];
  className?: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className={cn("flex flex-col gap-2", className)}>
      {pins.map((pin) => (
        <li key={`${pin.databaseName}/${pin.tableName}`} className="min-w-0">
          {pin.missing ? (
            <div className="text-muted-foreground flex min-h-14 items-center gap-3 rounded-lg border border-dashed py-1.5 pr-1.5 pl-3">
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm">{pin.tableName}</p>
                <p className="flex gap-3 text-xs">
                  <span className="min-w-0 truncate">{pin.databaseName}</span>
                  <span className="shrink-0">見つかりません</span>
                </p>
              </div>
              <form action={unpinTableAction}>
                <input type="hidden" name="__db" value={pin.databaseName} />
                <input type="hidden" name="__table" value={pin.tableName} />
                <button
                  type="submit"
                  className="hover:bg-accent flex min-h-11 items-center gap-1 rounded-md border px-3 text-sm whitespace-nowrap"
                  aria-label={`${pin.databaseName} の ${pin.tableName} のピン留めを外す`}
                >
                  <X className="h-4 w-4" aria-hidden />
                  外す
                </button>
              </form>
            </div>
          ) : (
            <Link
              href={`/databases/${pin.databaseName}/tables/${pin.tableName}`}
              onClick={onNavigate}
              className="hover:bg-accent flex min-h-14 items-center gap-3 rounded-lg border px-3 py-1.5"
            >
              <Pin className="text-muted-foreground h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-sm font-medium">{pin.tableName}</span>
                <span className="text-muted-foreground block truncate text-xs">{pin.databaseName}</span>
              </span>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
