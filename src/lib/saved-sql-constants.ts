// クライアント部品からも読むため、サーバー専用の依存（Prisma）を持ち込まない。
export const SAVED_SQL_NAME_MAX = 100;

export interface SavedSqlEntry {
  id: string;
  name: string;
  sqlText: string;
}
