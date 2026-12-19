import { beforeEach, describe, expect, it, vi } from "vitest";

import { toErrorResponse } from "@/lib/api-error";
import { getTableRows } from "@/lib/introspection";
import { RowSortError } from "@/lib/row-filter";

const query = vi.fn();
vi.mock("@/lib/target-db", () => ({
  getPoolForOperation: async () => ({ query }),
  DatabaseNotAllowedError: class extends Error {},
}));

/** information_schema への問い合わせに答える。`price-usd` のように記号を含む列を持つテーブル。 */
function answer(sql: string) {
  if (sql.includes("information_schema.tables")) return [[{ table_type: "BASE TABLE" }]];
  if (sql.startsWith("SELECT 1 FROM information_schema.columns")) return [[{ 1: 1 }]];
  if (sql.includes("information_schema.columns")) {
    return [[{ column_name: "id" }, { column_name: "price-usd" }]];
  }
  if (sql.includes("COUNT(*)")) return [[{ total: 0 }]];
  return [[]];
}

describe("getTableRows の並び替え（#286）", () => {
  beforeEach(() => {
    query.mockReset().mockImplementation(async (sql: string) => answer(sql));
  });

  it.each(["price-usd", "値段", "a`b"])(
    "英数字と _ 以外を含む列（%s）は、SQLへ入れずに RowSortError にする",
    async (sortColumn) => {
      const promise = getTableRows("app_demo", "books", { sortColumn });
      await expect(promise).rejects.toBeInstanceOf(RowSortError);
      await expect(promise).rejects.toThrow(`並び替えに使えません: ${sortColumn}`);
      expect(query.mock.calls.some(([sql]) => String(sql).includes("ORDER BY `"))).toBe(false);
    },
  );

  it("使える列は ORDER BY に入る", async () => {
    await getTableRows("app_demo", "books", { sortColumn: "id", sortDirection: "desc" });
    expect(query.mock.calls.at(-1)?.[0]).toContain("ORDER BY `id` DESC");
  });

  it("APIでは 400 になる", () => {
    expect(toErrorResponse(new RowSortError("x")).status).toBe(400);
  });
});
