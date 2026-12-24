/**
 * レコード一覧の絞り込み条件（#272）。URLの解析と WHERE 句の組み立てを、一覧とCSV出力で共用する。
 *
 * URLは `fc`（列）・`fo`（演算子）・`fv`（値）の組を条件の数だけ繰り返す。条件どうしは AND。
 * ブラウザ標準の GET フォームがそのまま作れる形にしている（値の要らない演算子でも空の `fv` を送る）。
 *
 * **解釈できない条件は黙って捨てずに `RowFilterError` にする。** 捨てると絞り込みが外れて結果が広がる。
 */
import { InvalidIdentifierError, quoteColumn } from "@/lib/identifier";

export const FILTER_OPERATORS = [
  { value: "eq", label: "＝（等しい）" },
  { value: "ne", label: "≠（等しくない）" },
  { value: "contains", label: "含む" },
  { value: "notcontains", label: "含まない" },
  { value: "gt", label: "＞（より大きい）" },
  { value: "ge", label: "≧（以上）" },
  { value: "lt", label: "＜（より小さい）" },
  { value: "le", label: "≦（以下）" },
  { value: "null", label: "NULLである" },
  { value: "notnull", label: "NULLでない" },
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number]["value"];

export interface RowFilterCondition {
  column: string;
  operator: FilterOperator;
  /** NULL系の演算子では空文字。 */
  value: string;
}

export interface RowFilterColumn {
  name: string;
  dataType: string;
}

export interface RowWhere {
  /** WHERE の中身（`WHERE` は含まない）。 */
  sql: string;
  params: unknown[];
}

export const MAX_FILTER_CONDITIONS = 20;

/** `''` との比較に意味がある型。数値・日付で空の値を渡すと 0 などに化けるため拒否する。 */
const STRING_TYPES = /char|text|enum|set/i;

export class RowFilterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RowFilterError";
  }
}

/** 並び替えに使えない列を指定されたときのエラー（#286）。 */
export class RowSortError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RowSortError";
  }
}

export function operatorNeedsValue(operator: FilterOperator): boolean {
  return operator !== "null" && operator !== "notnull";
}

function isFilterOperator(value: string): value is FilterOperator {
  return FILTER_OPERATORS.some((op) => op.value === value);
}

/**
 * URLのクエリから条件を読む。外部キーのリンクや保存済みURLの `filterColumn` / `filterValue` は、
 * 先頭の「列 ＝ 値」の条件として読み替える。
 */
export function parseRowFilters(params: URLSearchParams): RowFilterCondition[] {
  const conditions: RowFilterCondition[] = [];

  const legacyColumn = params.get("filterColumn");
  if (legacyColumn) {
    conditions.push({ column: legacyColumn, operator: "eq", value: params.get("filterValue") ?? "" });
  }

  const columns = params.getAll("fc");
  const operators = params.getAll("fo");
  const values = params.getAll("fv");
  if (columns.length !== operators.length || columns.length !== values.length) {
    throw new RowFilterError("絞り込み条件の指定が不完全です");
  }
  columns.forEach((column, i) => {
    const operator = operators[i];
    if (!isFilterOperator(operator)) {
      throw new RowFilterError(`不明な演算子です: ${operator}`);
    }
    conditions.push({ column, operator, value: operatorNeedsValue(operator) ? values[i] : "" });
  });

  if (conditions.length > MAX_FILTER_CONDITIONS) {
    throw new RowFilterError(`絞り込み条件は${MAX_FILTER_CONDITIONS}個までです`);
  }
  return conditions;
}

export function appendRowFilters(params: URLSearchParams, filters: RowFilterCondition[]): void {
  for (const filter of filters) {
    params.append("fc", filter.column);
    params.append("fo", filter.operator);
    params.append("fv", filter.value);
  }
}

/** `LIKE` の特別な文字を打ち消す。エスケープ文字は sql_mode に左右されない `!` を使う。 */
function likePattern(value: string): string {
  return `%${value.replace(/[!%_]/g, "!$&")}%`;
}

const COMPARISONS = { eq: "=", ne: "<>", gt: ">", ge: ">=", lt: "<", le: "<=" } as const;

/**
 * 実在する列名でも、識別子として扱えない文字（英数字と `_` 以外）を含むものは SQL へ入れない。
 * 画面全体のエラーにせず、条件の誤りと同じ形で伝える。
 */
function quoteFilterColumn(name: string): string {
  try {
    return quoteColumn(name);
  } catch (error) {
    if (!(error instanceof InvalidIdentifierError)) throw error;
    throw new RowFilterError(
      `カラム名に英数字と _ 以外を含むため、絞り込み・キーワード検索に使えません: ${name}`,
    );
  }
}

function buildCondition(columns: RowFilterColumn[], filter: RowFilterCondition): RowWhere {
  // 列名はURL由来なので、information_schema から読んだ実在の列名に置き換えて使う
  // （MariaDBの列名は大文字小文字を区別しない）。
  const column =
    columns.find((c) => c.name === filter.column) ??
    columns.find((c) => c.name.toLowerCase() === filter.column.toLowerCase());
  if (!column) {
    throw new RowFilterError(`カラムが見つかりません: ${filter.column}`);
  }
  const name = quoteFilterColumn(column.name);

  if (filter.operator === "null") return { sql: `${name} IS NULL`, params: [] };
  if (filter.operator === "notnull") return { sql: `${name} IS NOT NULL`, params: [] };

  const emptyAllowed =
    (filter.operator === "eq" || filter.operator === "ne") && STRING_TYPES.test(column.dataType);
  if (filter.value === "" && !emptyAllowed) {
    throw new RowFilterError(`${column.name} の条件に値を入力してください`);
  }

  if (filter.operator === "contains") {
    return { sql: `${name} LIKE ? ESCAPE '!'`, params: [likePattern(filter.value)] };
  }
  if (filter.operator === "notcontains") {
    return { sql: `${name} NOT LIKE ? ESCAPE '!'`, params: [likePattern(filter.value)] };
  }
  return { sql: `${name} ${COMPARISONS[filter.operator]} ?`, params: [filter.value] };
}

/** 条件とキーワード検索から WHERE を組み立てる。絞り込みが無ければ undefined。 */
export function buildRowWhere(
  columns: RowFilterColumn[],
  filters: RowFilterCondition[],
  search?: string,
): RowWhere | undefined {
  const parts = filters.map((filter) => buildCondition(columns, filter));

  if (search) {
    const searchable = columns.filter((c) => /char|text/i.test(c.dataType));
    if (searchable.length > 0) {
      parts.push({
        sql: `(${searchable.map((c) => `${quoteFilterColumn(c.name)} LIKE ? ESCAPE '!'`).join(" OR ")})`,
        params: searchable.map(() => likePattern(search)),
      });
    }
  }

  if (parts.length === 0) return undefined;
  return {
    sql: parts.map((p) => p.sql).join(" AND "),
    params: parts.flatMap((p) => p.params),
  };
}

/** 適用中の条件の札に出す文言。 */
export function describeRowFilter({ column, operator, value }: RowFilterCondition): string {
  const shown = value === "" ? "（空文字）" : value;
  switch (operator) {
    case "null":
      return `${column} が NULL`;
    case "notnull":
      return `${column} が NULL でない`;
    case "contains":
      return `${column} に ${shown} を含む`;
    case "notcontains":
      return `${column} に ${shown} を含まない`;
    default: {
      const symbol = { eq: "＝", ne: "≠", gt: "＞", ge: "≧", lt: "＜", le: "≦" }[operator];
      return `${column} ${symbol} ${shown}`;
    }
  }
}
