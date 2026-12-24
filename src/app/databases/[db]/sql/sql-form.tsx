"use client";

import { useActionState, type Ref } from "react";

import { isSchemaChangeSql } from "@/lib/sql-guard";
import { SchemaChangeConfirmButton } from "@/components/schema-change-confirm-button";
import { executeSqlAction, type SqlActionState } from "./actions";

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "object") {
    if ("toISOString" in value && typeof (value as Date).toISOString === "function") {
      return (value as Date).toISOString();
    }
    return JSON.stringify(value);
  }
  return String(value);
}

export function SqlForm({
  db,
  reauthVerified,
  draft,
  onDraftChange,
  textareaRef,
}: {
  db: string;
  reauthVerified: boolean;
  /** 入力欄の中身。保存済み・履歴から呼び出せるよう、親が持つ（#273）。 */
  draft: string;
  onDraftChange: (value: string) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
}) {
  const initialState: SqlActionState = { sql: "" };
  const [state, formAction, isPending] = useActionState(executeSqlAction, initialState);
  // 呼び出したSQLも含め、表示中の内容で送信ボタンを切り替える（構造変更なら確認を挟む）。
  const isSchemaChange = isSchemaChangeSql(draft);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-2">
        <input type="hidden" name="__db" value={db} />
        <textarea
          ref={textareaRef}
          name="sql"
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          required
          rows={6}
          placeholder="SQLを1文入力"
          className="w-full rounded-md border px-3 py-2 font-mono text-sm"
        />
        <div className="flex items-center justify-end gap-3">
          {isSchemaChange ? (
            <SchemaChangeConfirmButton
              title="SQL実行の確認"
              description={`${db} に対してテーブル構造を変更するSQLを実行します。`}
              reauthVerified={reauthVerified}
              fields={[
                { label: "操作", value: "SQLで構造を変更" },
                { label: "データベース", value: db },
                { label: "SQL", field: "sql" },
              ]}
              className="min-h-11 rounded-md border px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
            >
              SQLを実行
            </SchemaChangeConfirmButton>
          ) : (
            <button
              type="submit"
              disabled={isPending}
              className="min-h-11 rounded-md border px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
            >
              {isPending ? "実行中..." : "SQLを実行"}
            </button>
          )}
        </div>
      </form>

      {state.error && (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}

      {state.result && (
        <div className="flex flex-col gap-2">
          <dl className="text-muted-foreground flex flex-wrap gap-x-5 text-sm">
            <div className="flex gap-1.5">
              <dt>種別</dt>
              <dd className="text-foreground">{state.result.queryType}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>実行時間</dt>
              <dd className="text-foreground">{state.result.durationMs}ms</dd>
            </div>
            {state.result.affectedRows !== null && (
              <div className="flex gap-1.5">
                <dt>影響行数</dt>
                <dd className="text-foreground">{state.result.affectedRows}件</dd>
              </div>
            )}
          </dl>
          {state.result.truncated && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              結果が多いため、先頭 {state.result.rows.length} 件で打ち切りました。
              全件が必要な場合は、WHERE や LIMIT で絞り込んでください。
            </p>
          )}
          {state.result.columns.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    {state.result.columns.map((column) => (
                      <th key={column} className="px-3 py-2 text-left font-medium">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.result.rows.map((row, i) => (
                    <tr key={i} className="border-b last:border-0">
                      {state.result!.columns.map((column) => (
                        <td key={column} className="px-3 py-2 whitespace-nowrap">
                          {formatCellValue(row[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {state.result.rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={state.result.columns.length}
                        className="text-muted-foreground px-3 py-6 text-center"
                      >
                        結果がありません
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
