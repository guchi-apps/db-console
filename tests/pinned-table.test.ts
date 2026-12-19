import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  getDatabasesConfig: vi.fn(),
  getDatabaseEntry: vi.fn(),
  query: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    pinnedTable: { findMany: mocks.findMany, upsert: mocks.upsert, deleteMany: mocks.deleteMany },
  },
}));
vi.mock("@/lib/config", () => ({
  getDatabasesConfig: mocks.getDatabasesConfig,
  getDatabaseEntry: mocks.getDatabaseEntry,
}));
vi.mock("@/lib/target-db", () => ({
  getDataPool: () => ({ query: mocks.query }),
  getPoolForOperation: async (name: string) => {
    if (!(await mocks.getDatabaseEntry(name))) throw new Error("許可されていないDBです");
    return { query: mocks.query };
  },
}));

import { listPinnedTables, pinTable, unpinTable } from "@/lib/pinned-table";

const pin = (databaseName: string, tableName: string) => ({ databaseName, tableName });

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getDatabasesConfig.mockResolvedValue([{ name: "app_shop" }, { name: "app_blog" }]);
});

describe("listPinnedTables", () => {
  it("消えたテーブルと管理対象外のDBを missing にし、順番は保つ", async () => {
    mocks.findMany.mockResolvedValue([
      pin("app_shop", "orders"),
      pin("app_blog", "old_logs"),
      pin("app_gone", "users"),
    ]);
    // 別DBの同名テーブルがあっても、DBとテーブルの組で一致しなければ missing。
    mocks.query.mockResolvedValue([
      [
        { table_schema: "app_shop", table_name: "orders" },
        { table_schema: "app_shop", table_name: "old_logs" },
      ],
    ]);

    await expect(listPinnedTables("u1")).resolves.toEqual([
      { ...pin("app_shop", "orders"), missing: false },
      { ...pin("app_blog", "old_logs"), missing: true },
      { ...pin("app_gone", "users"), missing: true },
    ]);
    // 許可リストに無いDB名は問い合わせに含めない。
    expect(mocks.query.mock.calls[0][1][0]).toEqual(["app_shop", "app_blog"]);
  });

  it("実在確認に失敗しても例外にせず、リンクのまま返す", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.findMany.mockResolvedValue([pin("app_shop", "orders")]);
    mocks.query.mockRejectedValue(new Error("connect ECONNREFUSED"));

    await expect(listPinnedTables("u1")).resolves.toEqual([
      { ...pin("app_shop", "orders"), missing: false },
    ]);
  });

  it("ピンが無ければ管理対象DBへ問い合わせない", async () => {
    mocks.findMany.mockResolvedValue([]);
    await expect(listPinnedTables("u1")).resolves.toEqual([]);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});

describe("pinTable / unpinTable", () => {
  it("許可リストに無いDBは保存しない", async () => {
    mocks.getDatabaseEntry.mockResolvedValue(undefined);
    await expect(pinTable("u1", "app_gone", "users")).rejects.toThrow("許可されていない");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("実在しないテーブルは保存しない", async () => {
    mocks.getDatabaseEntry.mockResolvedValue({ name: "app_shop" });
    mocks.query.mockResolvedValue([[]]);
    await expect(pinTable("u1", "app_shop", "nothing")).rejects.toThrow("見つかりません");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("解除は自分の行だけを、実在を確かめずに消す", async () => {
    await unpinTable("u1", "app_gone", "users");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", databaseName: "app_gone", tableName: "users" },
    });
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
