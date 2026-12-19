import { describe, expect, it, vi } from "vitest";

import { describeCell, formatDateString, parseEnumValues } from "@/lib/cell-display";

const column = (dataType: string, columnType = dataType) => ({ dataType, columnType });

describe("describeCell", () => {
  it("NULL と空文字と文字列の 'NULL' を区別する", () => {
    expect(describeCell(null)).toEqual({ kind: "null" });
    expect(describeCell("")).toEqual({ kind: "empty" });
    expect(describeCell("NULL")).toEqual({ kind: "text", text: "NULL", long: false });
  });

  it("tinyint(1) の 0/1 だけを真偽値にする", () => {
    const boolean = column("tinyint", "tinyint(1)");
    expect(describeCell(1, boolean)).toEqual({ kind: "boolean", checked: true });
    expect(describeCell(0, boolean)).toEqual({ kind: "boolean", checked: false });
    expect(describeCell(2, boolean)).toMatchObject({ kind: "text", text: "2" });
    expect(describeCell(1, column("tinyint", "tinyint(4)"))).toMatchObject({ kind: "text" });
  });

  it("ENUM の色は定義の並び順で決まる", () => {
    const status = column("enum", "enum('draft','public')");
    expect(describeCell("public", status)).toEqual({
      kind: "tags",
      tags: [{ label: "public", color: 1 }],
    });
  });

  it("SET はカンマで分け、定義に無い値は色を付けない", () => {
    expect(describeCell("a,x", column("set", "set('a','b')"))).toEqual({
      kind: "tags",
      tags: [
        { label: "a", color: 0 },
        { label: "x", color: null },
      ],
    });
  });

  it("長い値と改行を含む値は省略対象にする", () => {
    expect(describeCell("あ".repeat(60))).toMatchObject({ long: false });
    expect(describeCell("あ".repeat(61))).toMatchObject({ long: true });
    expect(describeCell("a\nb")).toMatchObject({ long: true });
  });

  it("JSON は数値の表記を変えずに整形する", () => {
    expect(describeCell('{"id":12345678901234567890,"tags":[],"s":"a,b"}')).toMatchObject({
      pretty: '{\n  "id": 12345678901234567890,\n  "tags": [],\n  "s": "a,b"\n}',
    });
    expect(describeCell("{not json")).not.toHaveProperty("pretty");
  });
});

describe("formatDateString", () => {
  it("曜日を付け、時刻は変換しない", () => {
    expect(formatDateString("2026-03-05")).toBe("2026/03/05(木)");
    expect(formatDateString("2026-03-05 14:03:09")).toBe("2026/03/05(木) 14:03:09");
  });

  it("うるう日・月末も実行環境のTZに依らず同じ曜日になる", () => {
    for (const tz of ["Asia/Tokyo", "America/Los_Angeles"]) {
      vi.stubEnv("TZ", tz);
      expect(formatDateString("2024-02-29 00:00:00")).toBe("2024/02/29(木) 00:00:00");
      expect(formatDateString("2026-01-31 23:59:59")).toBe("2026/01/31(土) 23:59:59");
    }
    vi.unstubAllEnvs();
  });

  it("実在しない日付は書式化しない", () => {
    expect(formatDateString("0000-00-00")).toBeNull();
    expect(formatDateString("2026-02-30")).toBeNull();
    expect(formatDateString("2026-00-10 00:00:00")).toBeNull();
  });
});

describe("parseEnumValues", () => {
  it("引用符のエスケープを戻す", () => {
    expect(parseEnumValues("enum('it''s','a,b','')")).toEqual(["it's", "a,b", ""]);
  });
});
