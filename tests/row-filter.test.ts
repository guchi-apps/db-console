import { describe, expect, it } from "vitest";

import {
  appendRowFilters,
  buildRowWhere,
  parseRowFilters,
  RowFilterError,
  type RowFilterCondition,
} from "@/lib/row-filter";

const columns = [
  { name: "id", dataType: "int" },
  { name: "title", dataType: "varchar" },
  { name: "note", dataType: "text" },
  { name: "returned_at", dataType: "datetime" },
];

const condition = (
  column: string,
  operator: RowFilterCondition["operator"],
  value = "",
): RowFilterCondition => ({ column, operator, value });

describe("parseRowFilters / appendRowFilters", () => {
  it("URLへ書いた条件を同じ順で読み戻せる", () => {
    const filters = [
      condition("title", "contains", "a&b=c"),
      condition("returned_at", "null"),
      condition("id", "ge", "10"),
    ];
    const params = new URLSearchParams();
    appendRowFilters(params, filters);
    expect(parseRowFilters(new URLSearchParams(params.toString()))).toEqual(filters);
  });

  it("旧形式の filterColumn / filterValue は先頭の「＝」条件になる", () => {
    const params = new URLSearchParams("filterColumn=id&filterValue=3&fc=title&fo=ne&fv=x");
    expect(parseRowFilters(params)).toEqual([
      condition("id", "eq", "3"),
      condition("title", "ne", "x"),
    ]);
  });

  it("組が欠けている・演算子が不明・多すぎる指定は拒否する", () => {
    expect(() => parseRowFilters(new URLSearchParams("fc=id&fo=eq"))).toThrow(RowFilterError);
    expect(() => parseRowFilters(new URLSearchParams("fc=id&fo=or+1%3D1&fv=1"))).toThrow(
      "不明な演算子",
    );
    const many = new URLSearchParams();
    appendRowFilters(many, Array(21).fill(condition("id", "eq", "1")));
    expect(() => parseRowFilters(many)).toThrow("20個まで");
  });
});

describe("buildRowWhere", () => {
  it("条件を AND でつなぎ、値はすべてプレースホルダーで渡す", () => {
    const where = buildRowWhere(columns, [
      condition("id", "eq", "1' OR '1'='1"),
      condition("id", "ne", "2"),
      condition("id", "gt", "3"),
      condition("id", "ge", "4"),
      condition("id", "lt", "5"),
      condition("id", "le", "6"),
      condition("returned_at", "null"),
      condition("returned_at", "notnull"),
    ]);
    expect(where?.sql).toBe(
      "`id` = ? AND `id` <> ? AND `id` > ? AND `id` >= ? AND `id` < ? AND `id` <= ?" +
        " AND `returned_at` IS NULL AND `returned_at` IS NOT NULL",
    );
    expect(where?.params).toEqual(["1' OR '1'='1", "2", "3", "4", "5", "6"]);
  });

  it("含む・含まないの % _ ! はワイルドカードにしない", () => {
    const where = buildRowWhere(columns, [
      condition("title", "contains", "50%_!"),
      condition("title", "notcontains", "_"),
    ]);
    expect(where?.sql).toBe("`title` LIKE ? ESCAPE '!' AND `title` NOT LIKE ? ESCAPE '!'");
    expect(where?.params).toEqual(["%50!%!_!!%", "%!_%"]);
  });

  it("検索は文字列の列を OR でまとめて条件と AND にする", () => {
    const where = buildRowWhere(columns, [condition("id", "gt", "1")], "a_b");
    expect(where?.sql).toBe(
      "`id` > ? AND (`title` LIKE ? ESCAPE '!' OR `note` LIKE ? ESCAPE '!')",
    );
    expect(where?.params).toEqual(["1", "%a!_b%", "%a!_b%"]);
  });

  it("絞り込みが無ければ undefined", () => {
    expect(buildRowWhere(columns, [])).toBeUndefined();
  });

  it("実在しない列は拒否し、大文字小文字の違いは実際の列名にそろえる", () => {
    expect(() => buildRowWhere(columns, [condition("id` = 1 --", "eq", "1")])).toThrow(
      RowFilterError,
    );
    expect(buildRowWhere(columns, [condition("TITLE", "eq", "x")])?.sql).toBe("`title` = ?");
  });

  it("空の値は文字列型の ＝・≠ だけ許す", () => {
    expect(buildRowWhere(columns, [condition("title", "eq")])?.params).toEqual([""]);
    expect(() => buildRowWhere(columns, [condition("id", "eq")])).toThrow("値を入力");
    expect(() => buildRowWhere(columns, [condition("title", "contains")])).toThrow("値を入力");
  });

  it("識別子にできない文字を含む列は、条件でも検索でも RowFilterError にする", () => {
    const japanese = [...columns, { name: "備考", dataType: "varchar" }];
    expect(() => buildRowWhere(japanese, [condition("備考", "eq", "x")])).toThrow(RowFilterError);
    expect(() => buildRowWhere(japanese, [], "x")).toThrow(RowFilterError);
    expect(buildRowWhere(japanese, [condition("id", "eq", "1")])?.sql).toBe("`id` = ?");
  });
});
