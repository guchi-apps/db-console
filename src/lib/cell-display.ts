/**
 * レコードの値を列の型に合わせてどう見せるかを決める（#270）。
 *
 * **表示専用。** 編集フォームの初期値・主キー・絞り込みURLには `formatRawValue()` の生の文字列を使う。
 * 結果はそのまま Client Component へ渡せる（シリアライズ可能な値だけにする）。
 */

/** information_schema.columns のうち、表示の判定に使う部分。 */
export interface CellColumn {
  dataType: string;
  columnType: string;
}

export type CellDisplay =
  | { kind: "null" }
  | { kind: "empty" }
  | { kind: "boolean"; checked: boolean }
  /** ENUM / SET。color は定義内の並び順（定義に無い値は null）。 */
  | { kind: "tags"; tags: { label: string; color: number | null }[] }
  | {
      kind: "text";
      text: string;
      /** 一覧では省略し、全文を別に見せる値。 */
      long: boolean;
      /** 全文表示で使う整形済みの文字列（JSONのみ）。 */
      pretty?: string;
    };

/** これを超える文字数（または改行を含む値）は、一覧では省略する。 */
export const LONG_TEXT_THRESHOLD = 60;

export const TAG_COLOR_COUNT = 6;

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** 値を生の文字列にする（型による装飾をしない）。 */
export function formatRawValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `0x${value.toString("hex")}`;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * DBが返した日付・日時の文字列を `2026/03/05(木) 14:03:09` にする。
 * タイムゾーンの変換はしない（#131）。曜日は年月日だけから UTC 上で計算するため、実行環境のTZに依らない。
 * `0000-00-00` のように実在しない日付は null（呼び出し側で生の値を出す）。
 */
export function formatDateString(raw: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}:\d{2}(?:\.\d+)?))?$/.exec(raw);
  if (!match) return null;
  const [, year, month, day, time] = match;

  const date = new Date(0);
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  const isReal =
    Number(year) > 0 &&
    date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day);
  if (!isReal) return null;

  const formatted = `${year}/${month}/${day}(${WEEKDAYS[date.getUTCDay()]})`;
  return time ? `${formatted} ${time}` : formatted;
}

/** `enum('a','it''s')` / `set(...)` の定義から値の一覧を取り出す。 */
export function parseEnumValues(columnType: string): string[] {
  const body = /^(?:enum|set)\(([\s\S]*)\)$/i.exec(columnType)?.[1];
  if (body === undefined) return [];
  return Array.from(body.matchAll(/'((?:[^'\\]|''|\\.)*)'/g), (match) =>
    match[1].replace(/''|\\(.)/g, (_, escaped: string | undefined) => escaped ?? "'"),
  );
}

/** 中身がJSONのオブジェクト・配列なら整形した文字列を返す。MariaDBの JSON は longtext なので型では判定しない。 */
function prettyJson(text: string): string | undefined {
  if (!/^\s*[[{]/.test(text)) return undefined;
  try {
    JSON.parse(text);
  } catch {
    return undefined;
  }
  // parse した結果の stringify は大きい整数の桁を落とすため、元の文字列の空白だけを入れ直す。
  return indentJson(text);
}

/** 正しいJSON文字列の字下げだけを整える。数値や文字列の表記は元のまま残す。 */
function indentJson(json: string): string {
  const tokens = json.match(/"(?:[^"\\]|\\.)*"|[[\]{},:]|[^\s[\]{},:"]+/g) ?? [];
  let depth = 0;
  let out = "";
  const newline = () => "\n" + "  ".repeat(depth);
  tokens.forEach((token, i) => {
    if (token === "{" || token === "[") {
      depth += 1;
      const next = tokens[i + 1];
      out += next === "}" || next === "]" ? token : token + newline();
    } else if (token === "}" || token === "]") {
      depth -= 1;
      const previous = tokens[i - 1];
      out += previous === "{" || previous === "[" ? token : newline() + token;
    } else if (token === ",") {
      out += token + newline();
    } else if (token === ":") {
      out += ": ";
    } else {
      out += token;
    }
  });
  return out;
}

export function describeCell(value: unknown, column?: CellColumn): CellDisplay {
  if (value === null || value === undefined) return { kind: "null" };
  const raw = formatRawValue(value);
  if (raw === "") return { kind: "empty" };

  const dataType = column?.dataType.toLowerCase() ?? "";
  const columnType = column?.columnType ?? "";

  // tinyint(1) には 0・1 以外も入る。その値は意味を作らず数字のまま出す。
  if (columnType.toLowerCase().startsWith("tinyint(1)") && (raw === "0" || raw === "1")) {
    return { kind: "boolean", checked: raw === "1" };
  }

  if (dataType === "enum" || dataType === "set") {
    const defined = parseEnumValues(columnType);
    const labels = dataType === "set" ? raw.split(",") : [raw];
    return {
      kind: "tags",
      tags: labels.map((label) => {
        const index = defined.indexOf(label);
        return { label, color: index < 0 ? null : index % TAG_COLOR_COUNT };
      }),
    };
  }

  if (dataType === "date" || dataType === "datetime" || dataType === "timestamp") {
    const formatted = formatDateString(raw);
    if (formatted !== null) return { kind: "text", text: formatted, long: false };
  }

  const pretty = prettyJson(raw);
  return {
    kind: "text",
    text: raw,
    long: raw.length > LONG_TEXT_THRESHOLD || /[\r\n]/.test(raw),
    ...(pretty === undefined ? {} : { pretty }),
  };
}
