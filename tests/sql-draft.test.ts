import { describe, expect, it } from "vitest";

import { wouldDiscardDraft } from "@/lib/sql-draft";

describe("wouldDiscardDraft", () => {
  const recoverable = ["SELECT 1", "SELECT * FROM items"];

  it("入力欄が空（空白だけ）なら確認しない", () => {
    expect(wouldDiscardDraft("", "SELECT 1", recoverable)).toBe(false);
    expect(wouldDiscardDraft("  \n", "SELECT 1", recoverable)).toBe(false);
  });

  it("呼び出すSQLと同じなら確認しない", () => {
    expect(wouldDiscardDraft("SELECT 2", "SELECT 2", recoverable)).toBe(false);
  });

  it("保存済み・履歴に残っている内容なら確認しない", () => {
    expect(wouldDiscardDraft("SELECT 1", "SELECT * FROM items", recoverable)).toBe(false);
  });

  it("改行コードだけが違う内容は確認しない（履歴はCRLF、手入力はLF）", () => {
    const history = ["SELECT *\r\nFROM items"];
    expect(wouldDiscardDraft("SELECT *\nFROM items", "SELECT 1", history)).toBe(false);
    expect(wouldDiscardDraft("SELECT *\nFROM items", "SELECT *\r\nFROM items", [])).toBe(false);
  });

  it("どこにも残っていない入力は確認する", () => {
    expect(wouldDiscardDraft("SELECT * FROM items WHERE id = 1", "SELECT 1", recoverable)).toBe(
      true,
    );
  });
});
