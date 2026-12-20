/**
 * 保存したSQL・実行履歴を入力欄へ呼び出すとき、確認が要るかを判定する（#292）。
 * 今の内容が空・呼び出すSQLと同じ・保存済みや履歴にそのまま残っているなら、置き換えても失われない。
 * 改行コードの違いは同じ内容とみなす。実行履歴はフォーム送信した値なのでCRLF、手入力の下書きはLFになる（#297）。
 */
export function wouldDiscardDraft(
  draft: string,
  next: string,
  recoverable: readonly string[],
): boolean {
  if (!draft.trim()) return false;
  const current = toLf(draft);
  return ![next, ...recoverable].some((sql) => toLf(sql) === current);
}

function toLf(sql: string): string {
  return sql.replace(/\r\n?/g, "\n");
}
