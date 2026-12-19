import { describe, expect, it } from "vitest";

import { pickSummaryColumn } from "@/lib/row-summary";

const col = (name: string, dataType = "varchar") => ({ name, dataType });

describe("pickSummaryColumn", () => {
  it("名前らしい列名を優先する（列の順序より優先度が勝つ）", () => {
    const columns = [col("id", "int"), col("email"), col("name"), col("note", "text")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("name");
  });

  it("列名の大文字小文字を区別しない", () => {
    const columns = [col("ID", "int"), col("Title")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["ID"], foreignKeyColumns: [] }),
    ).toBe("Title");
  });

  it("末尾が _name の文字列列を拾う", () => {
    const columns = [col("id", "int"), col("status"), col("product_name")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("product_name");
  });

  it("名前らしい列が無ければ最初の文字列型の列を使う", () => {
    const columns = [col("id", "int"), col("price", "decimal"), col("status"), col("memo")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("status");
  });

  it("長文型（text・JSON）より短い文字列型を優先する", () => {
    const columns = [col("id", "int"), col("body", "longtext"), col("payload", "json"), col("status")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("status");
  });

  it("短い文字列型が無ければ長文型を使う", () => {
    const columns = [col("id", "int"), col("price", "decimal"), col("body", "text")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("body");
  });

  it("主キー・外部キーの列は選ばない", () => {
    const columns = [col("code"), col("owner_name"), col("price", "decimal")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["code"], foreignKeyColumns: ["owner_name"] }),
    ).toBe("price");
  });

  it("文字列型が無ければ主キー以外の最初の列を使う", () => {
    const columns = [col("id", "int"), col("amount", "int"), col("at", "datetime")];
    expect(
      pickSummaryColumn(columns, { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBe("amount");
  });

  it("主キーしか無ければ null", () => {
    expect(
      pickSummaryColumn([col("id", "int")], { primaryKeyColumns: ["id"], foreignKeyColumns: [] }),
    ).toBeNull();
  });
});
