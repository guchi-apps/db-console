import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  create: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
  getDatabaseEntry: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    savedSql: {
      findMany: mocks.findMany,
      create: mocks.create,
      upsert: mocks.upsert,
      deleteMany: mocks.deleteMany,
    },
  },
}));
vi.mock("@/lib/config", () => ({ getDatabaseEntry: mocks.getDatabaseEntry }));

import { deleteSavedSql, listSavedSql, saveSql } from "@/lib/saved-sql";
import { formatJstDateTime } from "@/lib/format-date";

const input = {
  userId: "u1",
  databaseName: "app_shop",
  name: " 今日の注文 ",
  sqlText: "SELECT * FROM orders",
  overwrite: false,
};

const duplicateError = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
  code: "P2002",
  clientVersion: "test",
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getDatabaseEntry.mockResolvedValue({ name: "app_shop" });
});

describe("保存したSQL", () => {
  it("一覧と削除は本人の行だけを対象にする", async () => {
    await listSavedSql("u1", "app_shop");
    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      userId: "u1",
      databaseName: "app_shop",
    });

    await deleteSavedSql("u1", "app_shop", "s1");
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { id: "s1", userId: "u1", databaseName: "app_shop" },
    });
  });

  it("名前の前後の空白を除いて保存する", async () => {
    await expect(saveSql(input)).resolves.toEqual({ status: "saved" });
    expect(mocks.create.mock.calls[0][0].data).toMatchObject({ name: "今日の注文" });
  });

  it("同じ名前は黙って上書きせず、選ばれたときだけ上書きする", async () => {
    mocks.create.mockRejectedValue(duplicateError);
    await expect(saveSql(input)).resolves.toEqual({ status: "duplicate" });
    expect(mocks.upsert).not.toHaveBeenCalled();

    await expect(saveSql({ ...input, overwrite: true })).resolves.toEqual({ status: "saved" });
    expect(mocks.upsert.mock.calls[0][0].where.userId_databaseName_name.userId).toBe("u1");
  });

  it.each([
    ["空の名前", { name: "  " }],
    ["長すぎる名前", { name: "a".repeat(101) }],
    ["空のSQL", { sqlText: "  " }],
    ["TEXTに入らないSQL", { sqlText: "あ".repeat(30000) }],
  ])("%s は保存しない", async (_label, override) => {
    await expect(saveSql({ ...input, ...override })).resolves.toMatchObject({ status: "error" });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("管理対象外のDBには保存しない", async () => {
    mocks.getDatabaseEntry.mockResolvedValue(undefined);
    await expect(saveSql(input)).resolves.toMatchObject({ status: "error" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("formatJstDateTime", () => {
  it("日本時間で表示する", () => {
    expect(formatJstDateTime(new Date("2026-12-18T15:05:00Z"))).toBe("2026/12/19 00:05");
  });
});
