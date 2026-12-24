import Link from "next/link";
import { notFound } from "next/navigation";
import { Pin } from "lucide-react";

import { describeCell, formatRawValue } from "@/lib/cell-display";
import { resolveColumnPreference, type ColumnPreference } from "@/lib/column-preference";
import { getDatabaseEntry } from "@/lib/config";
import {
  getPrimaryKeyColumns,
  getTableColumns,
  getTableForeignKeys,
  getTableKind,
  getTableRows,
  type ColumnInfo,
  type ForeignKeyInfo,
  type TableKind,
} from "@/lib/introspection";
import { IdentifierNotFoundError } from "@/lib/identifier";
import { listPinnedTables } from "@/lib/pinned-table";
import { requireSessionForPage } from "@/lib/session";
import {
  appendRowFilters,
  describeRowFilter,
  parseRowFilters,
  RowFilterError,
  RowSortError,
  type RowFilterCondition,
} from "@/lib/row-filter";
import { getTablePreference } from "@/lib/table-preference";
import { pickSummaryColumn } from "@/lib/row-summary";
import { CellValue } from "@/components/cell-value";
import { ColumnSettingsDialog } from "@/components/column-settings-dialog";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { MobileRowList, type MobileRow } from "@/components/mobile-row-list";
import { RowFilterToolbar } from "@/components/row-filter-panel";
import { deleteRowsAction } from "./actions";
import { pinTableAction, unpinTableAction } from "./pin-actions";

function foreignKeyHref(db: string, foreignKey: ForeignKeyInfo, formatted: string): string {
  return `/databases/${db}/tables/${foreignKey.referencedTable}?filterColumn=${encodeURIComponent(foreignKey.referencedColumn)}&filterValue=${encodeURIComponent(formatted)}`;
}

export default async function TableRowsPage({
  params,
  searchParams,
}: {
  params: Promise<{ db: string; table: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireSessionForPage();
  const { db, table } = await params;
  const rawParams = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of [value ?? []].flat()) rawParams.append(key, item);
  }
  const query = {
    page: rawParams.get("page") ?? undefined,
    sortColumn: rawParams.get("sortColumn") ?? undefined,
    sortDirection: rawParams.get("sortDirection") ?? undefined,
    search: rawParams.get("search") ?? undefined,
    error: rawParams.get("error") ?? undefined,
    /** "1" なら、隠した列もこの表示だけ出す（#271）。 */
    all: rawParams.get("all") ?? undefined,
  };

  const entry = await getDatabaseEntry(db);
  if (!entry) {
    notFound();
  }

  const page = Number(query.page ?? "1") || 1;
  const sortDirection = query.sortDirection === "desc" ? "desc" : "asc";

  let result;
  let kind: TableKind = "table";
  let pkColumns: string[] = [];
  let foreignKeys: ForeignKeyInfo[] = [];
  let autoSummaryColumn: string | null = null;
  let preference: ColumnPreference | null = null;
  let columnInfos: ColumnInfo[] = [];
  let filters: RowFilterCondition[] = [];
  let filterError: string | null = null;
  let sortError: string | null = null;
  let sortColumn = query.sortColumn;
  try {
    kind = await getTableKind(db, table);
    columnInfos = await getTableColumns(db, table);
    try {
      filters = parseRowFilters(rawParams);
      const options = { page, sortDirection, search: query.search, filters } as const;
      try {
        result = await getTableRows(db, table, { ...options, sortColumn });
      } catch (error) {
        if (!(error instanceof RowSortError)) throw error;
        // 並び順は結果の中身を変えないので、並び替えだけを外して一覧を出し、理由を伝える。
        sortError = error.message;
        sortColumn = undefined;
        result = await getTableRows(db, table, options);
      }
    } catch (error) {
      if (!(error instanceof RowFilterError)) throw error;
      // 条件を外して全件を出すと絞り込んだ結果に見えるため、1件も出さずに理由を伝える。
      filterError = error.message;
      result = {
        columns: columnInfos.map((column) => column.name),
        rows: [],
        total: 0,
        page: 1,
        pageSize: 50,
      };
    }
    pkColumns = await getPrimaryKeyColumns(db, table);
    foreignKeys = await getTableForeignKeys(db, table);
    autoSummaryColumn = pickSummaryColumn(columnInfos, {
      primaryKeyColumns: pkColumns,
      foreignKeyColumns: foreignKeys.map((fk) => fk.columnName),
    });
    preference = await getTablePreference(session.user.id, db, table);
  } catch (error) {
    if (error instanceof IdentifierNotFoundError) {
      notFound();
    }
    throw error;
  }
  const pinned = (await listPinnedTables(session.user.id)).some(
    (pin) => pin.databaseName === db && pin.tableName === table,
  );
  const fkByColumn = new Map(foreignKeys.map((fk) => [fk.columnName, fk]));
  const columnByName = new Map(columnInfos.map((column) => [column.name, column]));

  // 表示する列と順番（#271）。隠すのは一覧の表だけで、詳細シートと編集画面は全列を出す。
  const columnView = resolveColumnPreference(result.columns, preference);
  const showAll = query.all === "1";
  const tableColumns = showAll ? columnView.ordered : columnView.visible;
  const hiddenCount = columnView.ordered.length - columnView.visible.length;
  const summaryColumn = columnView.summaryColumn ?? autoSummaryColumn;
  // 主な列が主キーそのもののときは、同じ値を2つ並べない。
  const summaryIsPk = pkColumns.length === 1 && pkColumns[0] === summaryColumn;

  /** 表の1セル・詳細シートの1項目ぶんの表示内容。外部キーの値は参照先の絞り込み一覧へのリンクにする。 */
  function toCell(row: Record<string, unknown>, column: string) {
    const value = row[column];
    const foreignKey = fkByColumn.get(column);
    return {
      column,
      display: describeCell(value, columnByName.get(column)),
      href:
        foreignKey && value !== null && value !== undefined
          ? foreignKeyHref(db, foreignKey, formatRawValue(value))
          : undefined,
    };
  }

  // ビューは主キーを持たないため書き込み経路が成立しない。導線自体を出さない。
  const isView = kind === "view";
  const canWrite = !isView;
  const canEditRows = canWrite && pkColumns.length > 0;
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  // スマホの一覧（#269）へ渡す表示用の値。主キー＋表示名になる列だけを1行に出し、全項目は詳細シートで見せる。
  const mobileRows: MobileRow[] = result.rows.map((row) => {
    const pkFormatted = pkColumns.map((col) => formatRawValue(row[col]));
    const pkLabel = pkColumns.length > 0 ? pkFormatted.join(", ") : null;
    // 表示名になる列が無い（主キーしか無い等）ときは、主キーを主表示へ回して左の小さな表示は出さない。
    const primaryColumn = summaryColumn ?? (pkLabel === null ? result.columns[0] : null);
    const primary =
      primaryColumn !== null ? formatRawValue(row[primaryColumn]) : (pkLabel ?? "");
    return {
      pkJson: canEditRows
        ? JSON.stringify(Object.fromEntries(pkColumns.map((col, i) => [col, pkFormatted[i]])))
        : null,
      pkLabel: summaryColumn !== null && !summaryIsPk ? pkLabel : null,
      primary,
      primaryDisplay:
        primaryColumn !== null
          ? toCell(row, primaryColumn).display
          : { kind: "text", text: primary, long: false },
      cells: columnView.ordered.map((column) => toCell(row, column)),
    };
  });

  // 画面内のリンク・フォームが引き継ぐクエリ。旧形式の filterColumn はここで fc/fo/fv にそろう。
  const baseParams = new URLSearchParams();
  // 使えなかった並び替えは、画面内のリンク・フォームへ引き継がない。
  for (const key of ["search", "sortColumn", "sortDirection", "page"] as const) {
    const value = key === "sortColumn" ? sortColumn : query[key];
    if (value) baseParams.set(key, value);
  }
  appendRowFilters(baseParams, filters);

  function buildQuery(
    overrides: Record<string, string | undefined>,
    nextFilters: RowFilterCondition[] = filters,
  ): string {
    const params = new URLSearchParams(baseParams);
    for (const key of ["fc", "fo", "fv"]) params.delete(key);
    appendRowFilters(params, nextFilters);
    for (const [key, value] of Object.entries(overrides)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const qs = params.toString();
    return `/databases/${db}/tables/${table}${qs ? `?${qs}` : ""}`;
  }

  const exportParams = new URLSearchParams();
  if (query.search) exportParams.set("search", query.search);
  appendRowFilters(exportParams, filters);
  const exportQuery = exportParams.toString();

  /** GETフォームの送信で消えないよう、指定したキー以外を hidden で持ち回る。 */
  function hiddenParams(...exclude: string[]) {
    return Array.from(baseParams)
      .filter(([key]) => !exclude.includes(key))
      .map(([key, value], i) => <input key={i} type="hidden" name={key} value={value} />);
  }

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-5xl flex-1 flex-col gap-4 p-6 md:max-w-none md:gap-5 md:p-8">
      <div className="flex flex-col md:border-b md:pb-4">
        <Link
          href={`/databases/${db}/tables`}
          className="text-muted-foreground text-sm hover:underline"
        >
          ← {entry.name} のテーブル一覧
        </Link>
        <div className="flex items-center justify-between gap-2">
          <h1 className="flex min-w-0 items-center gap-2 text-xl font-semibold md:text-2xl">
            <span className="truncate">{table}</span>
            {isView && (
              <span className="shrink-0 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-xs font-normal text-sky-700">
                ビュー
              </span>
            )}
          </h1>
          <form action={pinned ? unpinTableAction : pinTableAction} className="mr-auto shrink-0">
            <input type="hidden" name="__db" value={db} />
            <input type="hidden" name="__table" value={table} />
            {/* スマホはアイコンだけにするため、読み上げ用の名前は aria-label で持たせる。 */}
            <button
              type="submit"
              aria-label={pinned ? "ピン留めを解除" : "ピン留めする"}
              className={`flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border text-sm md:px-3 ${
                pinned ? "bg-primary text-primary-foreground border-primary" : "hover:bg-accent"
              }`}
            >
              <Pin className="h-4 w-4" aria-hidden />
              <span className="hidden md:inline">{pinned ? "ピン留め中" : "ピン留め"}</span>
            </button>
          </form>
          <Link
            href={`/databases/${db}/tables/${table}/structure`}
            className="text-primary shrink-0 text-sm underline underline-offset-2 hover:no-underline"
          >
            {isView ? "ビュー定義を見る" : "テーブル構造を見る"}
          </Link>
        </div>
      </div>

      {(query.error || filterError || sortError) && (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {filterError ?? sortError ?? query.error}
        </p>
      )}
      {isView && (
        <p className="text-muted-foreground rounded-md border px-3 py-2 text-sm">
          ビューは閲覧のみです。
        </p>
      )}

      {canWrite && !canEditRows && (
        <p className="text-muted-foreground rounded-md border px-3 py-2 text-sm">
          このテーブルには主キーがないため、個別のレコード編集・削除はできません。
        </p>
      )}

      <RowFilterToolbar
        // 札のリンクはクライアント遷移になるため、条件が変わったら入力欄を作り直す。
        key={exportQuery}
        columns={columnInfos.map(({ name, dataType }) => ({ name, dataType }))}
        filters={filters}
        chips={filters.map((filter, i) => ({
          label: describeRowFilter(filter),
          href: buildQuery(
            { page: undefined },
            filters.filter((_, index) => index !== i),
          ),
        }))}
        clearHref={buildQuery({ page: undefined }, [])}
        defaultOpen={filterError !== null}
        hidden={hiddenParams("fc", "fo", "fv", "page")}
        search={
          <form className="flex min-w-0 gap-2 md:max-w-md md:flex-1" action="" method="get">
            {hiddenParams("search", "page")}
            <input
              type="text"
              name="search"
              defaultValue={query.search ?? ""}
              placeholder="キーワード検索"
              className="min-h-11 min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="min-h-11 rounded-md border px-4 py-2 text-sm hover:bg-accent"
            >
              検索
            </button>
          </form>
        }
        actions={
          <>
            <ColumnSettingsDialog
              db={db}
              table={table}
              columns={columnView.settings.map((setting) => ({
                ...setting,
                type: columnByName.get(setting.name)?.dataType ?? "",
                isPrimaryKey: pkColumns.includes(setting.name),
              }))}
              summaryColumn={columnView.summaryColumn}
              autoSummaryColumn={autoSummaryColumn}
            />
            {/* 条件を解釈できないときは、絞り込みの無い全件が出力されるため導線を出さない。 */}
            {filterError === null && (
              <Link
                href={`/api/databases/${db}/tables/${table}/export/csv${
                  exportQuery ? `?${exportQuery}` : ""
                }`}
                // ダウンロードのURLなので先読みさせない。
                prefetch={false}
                className="flex min-h-11 items-center rounded-md border px-4 py-2 text-sm whitespace-nowrap hover:bg-accent"
              >
                CSV出力
              </Link>
            )}
            {canWrite && (
              <Link
                href={`/databases/${db}/tables/${table}/new`}
                className="flex min-h-11 items-center rounded-md border px-4 py-2 text-sm whitespace-nowrap hover:bg-accent"
              >
                レコードを追加
              </Link>
            )}
          </>
        }
      />

      {hiddenCount > 0 && (
        <p className="text-muted-foreground hidden gap-4 text-sm md:flex">
          <span>
            {showAll
              ? "一時的にすべてのカラムを表示しています"
              : `${hiddenCount}カラムを非表示にしています`}
          </span>
          <Link
            href={buildQuery({ all: showAll ? undefined : "1" })}
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            {showAll ? "設定どおりに戻す" : "一時的にすべて表示"}
          </Link>
        </p>
      )}

      <form action="" method="get" className="flex items-center gap-2 md:hidden">
        {hiddenParams("sortColumn", "sortDirection", "page")}
        <select
          defaultValue={sortColumn ?? ""}
          name="sortColumn"
          className="min-h-11 min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
        >
          <option value="">並び替えなし</option>
          {result.columns.map((column) => (
            <option key={column} value={column}>
              {column}
            </option>
          ))}
        </select>
        <input type="hidden" name="sortDirection" value={sortDirection} />
        <button
          type="submit"
          className="flex min-h-11 items-center rounded-md border px-3 py-2 text-sm whitespace-nowrap hover:bg-accent"
        >
          並び替える
        </button>
        <Link
          href={buildQuery({
            sortDirection: sortDirection === "asc" ? "desc" : "asc",
            page: undefined,
          })}
          className="flex min-h-11 items-center rounded-md border px-3 py-2 text-sm whitespace-nowrap hover:bg-accent"
        >
          {sortDirection === "asc" ? "昇順 ▲" : "降順 ▼"}
        </Link>
      </form>

      <form action={deleteRowsAction} className="min-w-0">
        <input type="hidden" name="__db" value={db} />
        <input type="hidden" name="__table" value={table} />

        {canEditRows && (
          <div className="mb-2 flex justify-end">
            <ConfirmSubmitButton
              confirmMessage="選択したレコードを削除しますか？この操作は取り消せません。"
              className="min-h-11 rounded-md border border-red-300 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
            >
              選択したレコードを削除
            </ConfirmSubmitButton>
          </div>
        )}

        {/* デスクトップ: 表形式。高さを抑えて表の中だけを縦スクロールさせ、見出し行を固定する。 */}
        <div className="hidden max-h-[70vh] overflow-auto rounded-lg border md:block">
          <table className="w-full text-sm">
            {/* 縦スクロールしても列名が見えるよう固定する。tr の背景はセルの下に隠れるため th に塗る。 */}
            <thead className="sticky top-0 z-10">
              <tr className="[&>th]:bg-muted [&>th]:shadow-[inset_0_-1px_0_var(--border)]">
                {canEditRows && <th className="px-3 py-2" />}
                {tableColumns.map((column) => {
                  const isSorted = sortColumn === column;
                  const nextDirection =
                    isSorted && sortDirection === "asc" ? "desc" : "asc";
                  return (
                    <th key={column} className="px-3 py-2 text-left font-medium">
                      <Link
                        href={buildQuery({
                          sortColumn: column,
                          sortDirection: nextDirection,
                          page: undefined,
                        })}
                        className="hover:underline"
                      >
                        {column}
                        {isSorted ? (sortDirection === "asc" ? " ▲" : " ▼") : ""}
                      </Link>
                    </th>
                  );
                })}
                {canEditRows && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => {
                const pkValues = Object.fromEntries(
                  pkColumns.map((col) => [col, formatRawValue(row[col])]),
                );
                const pkJson = JSON.stringify(pkValues);
                return (
                  <tr key={i} className="border-b last:border-0 hover:bg-accent/50">
                    {canEditRows && (
                      <td className="px-3 py-2">
                        <input type="checkbox" name="__pk" value={pkJson} />
                      </td>
                    )}
                    {tableColumns.map((column) => (
                      <td key={column} className="px-3 py-2 whitespace-nowrap">
                        <CellValue variant="table" {...toCell(row, column)} />
                      </td>
                    ))}
                    {canEditRows && (
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Link
                          href={`/databases/${db}/tables/${table}/edit?pk=${encodeURIComponent(pkJson)}`}
                          className="text-sm hover:underline"
                        >
                          編集
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
              {result.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={tableColumns.length + (canEditRows ? 2 : 0) || 1}
                    className="text-muted-foreground px-3 py-6 text-center"
                  >
                    レコードがありません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* モバイル: 主キー＋表示名の1行リスト。行をタップすると全項目の詳細シートを開く（#269）。 */}
        <div className="md:hidden">
          <MobileRowList db={db} table={table} rows={mobileRows} canEditRows={canEditRows} />
        </div>
      </form>

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          全 {result.total} 件中 {Math.min((page - 1) * result.pageSize + 1, result.total)}
          〜{Math.min(page * result.pageSize, result.total)} 件
        </span>
        <div className="flex items-center gap-2">
          <Link
            href={buildQuery({ page: String(Math.max(1, page - 1)) })}
            aria-disabled={page <= 1}
            className="flex min-h-11 items-center rounded-md border px-3 hover:bg-accent aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            前へ
          </Link>
          <span className="text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Link
            href={buildQuery({ page: String(Math.min(totalPages, page + 1)) })}
            aria-disabled={page >= totalPages}
            className="flex min-h-11 items-center rounded-md border px-3 hover:bg-accent aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            次へ
          </Link>
        </div>
      </div>
    </main>
  );
}
