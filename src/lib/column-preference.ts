/**
 * テーブル画面の表示列の設定（#271）。保存値と実際の列を突き合わせる純関数。
 *
 * 保存したあとに列が追加・削除されても画面が壊れないよう、保存値はそのまま使わず、
 * 必ず現在の列に合わせて解決する。
 * - 削除された列は無視する
 * - 追加された列（保存値に無い列）は、表示する列として末尾に足す
 * - 表示する列が1つも残らなければ、全列を表示する
 * - 主な列が削除されていたら、自動（`pickSummaryColumn()`）へ戻す
 */

export interface ColumnSetting {
  name: string;
  visible: boolean;
}

export interface ColumnPreference {
  /** 表示順に並べた列の設定。 */
  columns: ColumnSetting[];
  /** スマホの一覧に出す主な列。null は自動。 */
  summaryColumn: string | null;
}

export interface ResolvedColumnPreference {
  /** 現在の全列の設定（表示順）。 */
  settings: ColumnSetting[];
  /** 全列の名前（表示順）。 */
  ordered: string[];
  /** 一覧の表に出す列の名前（表示順）。 */
  visible: string[];
  summaryColumn: string | null;
}

export function resolveColumnPreference(
  actualColumns: string[],
  preference: ColumnPreference | null,
): ResolvedColumnPreference {
  const remaining = new Set(actualColumns);
  const settings: ColumnSetting[] = [];
  for (const { name, visible } of preference?.columns ?? []) {
    // delete が false なら、実在しないか重複している。
    if (remaining.delete(name)) settings.push({ name, visible });
  }
  for (const name of remaining) settings.push({ name, visible: true });

  if (!settings.some((setting) => setting.visible)) {
    for (const setting of settings) setting.visible = true;
  }

  const summaryColumn = preference?.summaryColumn ?? null;
  return {
    settings,
    ordered: settings.map((setting) => setting.name),
    visible: settings.filter((setting) => setting.visible).map((setting) => setting.name),
    summaryColumn:
      summaryColumn !== null && actualColumns.includes(summaryColumn) ? summaryColumn : null,
  };
}

/** 保存値・送信値のJSONを列の設定として読む。形が違えば null。 */
export function parseColumnSettings(json: string): ColumnSetting[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const settings: ColumnSetting[] = [];
  for (const item of parsed) {
    if (typeof item?.name !== "string" || typeof item?.visible !== "boolean") return null;
    settings.push({ name: item.name, visible: item.visible });
  }
  return settings;
}

/** 設定が何もしていないのと同じか（全列を定義順に表示し、主な列は自動）。 */
export function isDefaultPreference(
  actualColumns: string[],
  preference: ColumnPreference,
): boolean {
  const { ordered, visible, summaryColumn } = resolveColumnPreference(actualColumns, preference);
  return (
    summaryColumn === null &&
    visible.length === actualColumns.length &&
    ordered.every((name, i) => name === actualColumns[i])
  );
}
