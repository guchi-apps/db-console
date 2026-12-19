/**
 * スマホのレコード一覧で、主キーの横に出す「表示名になる列」を選ぶ（#269）。
 *
 * 利用者が列を指定していないとき（column-preference.ts）は、列名と型から推測する。
 * 優先順は次のとおり。どれにも当たらなければ null（主キーだけを出す）。
 *
 * 1. 主キー・外部キー以外で、名前らしい列名（`name`・`title`・`label` など）
 * 2. 主キー・外部キー以外で、最初の短い文字列型（`char`・`varchar`）の列
 * 3. 主キー・外部キー以外で、最初の長文型（`text` 系。MariaDBの `JSON` は `longtext`）の列
 * 4. 主キー・外部キー以外で、最初の列
 *
 * 長文型を後回しにするのは、本文・JSONが1行目に出ても一覧の見出しにならないため。
 */

export interface SummaryColumnCandidate {
  name: string;
  /** information_schema.columns.data_type（小文字・大文字どちらでもよい）。 */
  dataType: string;
}

/** 完全一致（大文字小文字を無視）で表示名とみなす列名。先にあるものほど優先する。 */
const NAME_LIKE_COLUMNS = [
  "name",
  "title",
  "display_name",
  "full_name",
  "label",
  "subject",
  "username",
  "user_name",
  "nickname",
  "email",
  "slug",
  "code",
];

/** 列名の末尾がこれなら名前らしいとみなす（`product_name`・`page_title` など）。 */
const NAME_LIKE_SUFFIXES = ["_name", "_title", "name", "title"];

const SHORT_STRING_TYPES = new Set(["char", "varchar"]);
const LONG_STRING_TYPES = new Set(["tinytext", "text", "mediumtext", "longtext"]);

export function pickSummaryColumn(
  columns: SummaryColumnCandidate[],
  options: { primaryKeyColumns: string[]; foreignKeyColumns: string[] },
): string | null {
  const excluded = new Set([...options.primaryKeyColumns, ...options.foreignKeyColumns]);
  const candidates = columns.filter((column) => !excluded.has(column.name));
  if (candidates.length === 0) return null;

  for (const preferred of NAME_LIKE_COLUMNS) {
    const hit = candidates.find((column) => column.name.toLowerCase() === preferred);
    if (hit) return hit.name;
  }

  const isShortString = (column: SummaryColumnCandidate) =>
    SHORT_STRING_TYPES.has(column.dataType.toLowerCase());
  const isLongString = (column: SummaryColumnCandidate) =>
    LONG_STRING_TYPES.has(column.dataType.toLowerCase());

  const suffixHit = candidates.find(
    (column) =>
      isShortString(column) &&
      NAME_LIKE_SUFFIXES.some((suffix) => column.name.toLowerCase().endsWith(suffix)),
  );
  if (suffixHit) return suffixHit.name;

  const firstShortString = candidates.find(isShortString);
  if (firstShortString) return firstShortString.name;

  const firstLongString = candidates.find(isLongString);
  if (firstLongString) return firstLongString.name;

  return candidates[0].name;
}
