const jstDateTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Tokyo",
});

/** このアプリが記録した日時を `2026/12/19 14:05`（日本時間）で表示する。 */
export function formatJstDateTime(date: Date): string {
  return jstDateTimeFormatter.format(date);
}
