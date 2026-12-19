import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildKeysetCondition, buildKeysetParams, streamTableCsvRows } from "@/lib/export";

const query = vi.fn();
vi.mock("@/lib/target-db", () => ({
  getPoolForOperation: async () => ({ query }),
  DatabaseNotAllowedError: class extends Error {},
}));
vi.mock("@/lib/introspection", () => ({
  getTableColumns: async () => [
    { name: "id", dataType: "int" },
    { name: "title", dataType: "varchar" },
  ],
  getPrimaryKeyColumns: async () => ["id"],
}));

describe("streamTableCsvRows の絞り込み", () => {
  beforeEach(() => {
    query.mockReset().mockResolvedValue([[{ id: 2, title: "b" }]]);
  });

  it("条件と検索を値のプレースホルダー付きで読み出しに使う", async () => {
    const chunks: string[] = [];
    for await (const chunk of streamTableCsvRows("app_demo", "books", {
      search: "b",
      filters: [{ column: "id", operator: "gt", value: "1" }],
    })) {
      chunks.push(chunk);
    }
    expect(chunks).toEqual(["id,title\r\n", "2,b\r\n"]);
    const [{ sql }, params] = query.mock.calls[0];
    expect(sql).toContain("WHERE (`id` > ? AND (`title` LIKE ? ESCAPE '!'))");
    expect(params).toEqual(["1", "%b%", 500]);
  });

  it("条件が誤っていればヘッダー行を返す前に失敗し、何も読まない", async () => {
    const generator = streamTableCsvRows("app_demo", "books", {
      filters: [{ column: "nope", operator: "eq", value: "1" }],
    });
    await expect(generator.next()).rejects.toThrow("カラムが見つかりません");
    expect(query).not.toHaveBeenCalled();
  });
});

describe("buildKeysetCondition / buildKeysetParams", () => {
  it("単一カラムの主キーは `k > ?` だけになる", () => {
    expect(buildKeysetCondition(["id"])).toBe("(`id` > ?)");
    expect(buildKeysetParams([10])).toEqual([10]);
  });

  it("複合主キーは前のカラムが等しい場合に次のカラムで比べる形へ展開する", () => {
    expect(buildKeysetCondition(["a", "b", "c"])).toBe(
      "(`a` > ?) OR (`a` = ? AND `b` > ?) OR (`a` = ? AND `b` = ? AND `c` > ?)",
    );
    expect(buildKeysetParams([1, "x", BigInt(3)])).toEqual([1, 1, "x", 1, "x", BigInt(3)]);
  });

  it("プレースホルダーの数と値の数が一致する", () => {
    const keys = ["a", "b", "c", "d"];
    const placeholders = buildKeysetCondition(keys).match(/\?/g)?.length;
    expect(buildKeysetParams(keys.map((_, i) => i))).toHaveLength(placeholders!);
  });
});
