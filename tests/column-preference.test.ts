import { describe, expect, it } from "vitest";

import {
  isDefaultPreference,
  parseColumnSettings,
  resolveColumnPreference,
  type ColumnPreference,
} from "@/lib/column-preference";

const saved: ColumnPreference = {
  columns: [
    { name: "title", visible: true },
    { name: "id", visible: true },
    { name: "created_at", visible: false },
  ],
  summaryColumn: "title",
};

describe("resolveColumnPreference", () => {
  it("設定が無ければ全列を定義順に表示する", () => {
    const view = resolveColumnPreference(["id", "title"], null);
    expect(view.visible).toEqual(["id", "title"]);
    expect(view.summaryColumn).toBeNull();
  });

  it("保存した順番と表示・非表示を反映する", () => {
    const view = resolveColumnPreference(["id", "title", "created_at"], saved);
    expect(view.ordered).toEqual(["title", "id", "created_at"]);
    expect(view.visible).toEqual(["title", "id"]);
    expect(view.summaryColumn).toBe("title");
  });

  it("追加された列は末尾に表示し、削除された列と主な列は無視する", () => {
    const view = resolveColumnPreference(["id", "created_at", "memo"], saved);
    expect(view.ordered).toEqual(["id", "created_at", "memo"]);
    expect(view.visible).toEqual(["id", "memo"]);
    expect(view.summaryColumn).toBeNull();
  });

  it("表示する列が残らなければ全列を表示する", () => {
    expect(resolveColumnPreference(["created_at"], saved).visible).toEqual(["created_at"]);
  });
});

describe("parseColumnSettings", () => {
  it("形が違えば null", () => {
    expect(parseColumnSettings("{")).toBeNull();
    expect(parseColumnSettings('{"name":"id"}')).toBeNull();
    expect(parseColumnSettings('[{"name":"id"}]')).toBeNull();
    expect(parseColumnSettings("[null]")).toBeNull();
  });
});

describe("isDefaultPreference", () => {
  it("全列を定義順に表示し主な列が自動なら既定", () => {
    const columns = [{ name: "id", visible: true }];
    expect(isDefaultPreference(["id"], { columns, summaryColumn: null })).toBe(true);
    expect(isDefaultPreference(["id"], { columns, summaryColumn: "id" })).toBe(false);
    expect(isDefaultPreference(["id", "title", "created_at"], saved)).toBe(false);
  });
});
