/**
 * 保存したSQL・実行履歴を入力欄へ呼び出すとき、確認が要るかを判定する（#292）。
 * 今の内容が空・呼び出すSQLと同じ・保存済みや履歴にそのまま残っているなら、置き換えても失われない。
 */
export function wouldDiscardDraft(
  draft: string,
  next: string,
  recoverable: readonly string[],
): boolean {
  if (!draft.trim() || draft === next) return false;
  return !recoverable.includes(draft);
}
