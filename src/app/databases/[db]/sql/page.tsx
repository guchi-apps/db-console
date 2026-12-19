import Link from "next/link";
import { notFound } from "next/navigation";

import { getDatabaseEntry } from "@/lib/config";
import { requireSessionForPage } from "@/lib/session";
import { isReauthValid } from "@/lib/reauth";
import { db as prismaDb } from "@/lib/db";
import { SchemaChangeNotice } from "@/components/schema-change-notice";
import { MAX_RESULT_ROWS } from "@/lib/sql-execute";
import { listSavedSql } from "@/lib/saved-sql";
import { formatJstDateTime } from "@/lib/format-date";
import { SqlWorkspace } from "./sql-workspace";

export default async function SqlPage({ params }: { params: Promise<{ db: string }> }) {
  const session = await requireSessionForPage();
  const { db } = await params;

  const entry = await getDatabaseEntry(db);
  if (!entry) {
    notFound();
  }

  const reauthVerified = await isReauthValid();
  const history = await prismaDb.sqlHistory.findMany({
    where: { userId: session.user.id, databaseName: db },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const savedSqls = await listSavedSql(session.user.id, db);

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-4xl flex-1 flex-col gap-6 p-6 md:max-w-6xl md:p-8">
      <div className="flex flex-col md:border-b md:pb-4">
        <Link
          href={`/databases/${db}/tables`}
          className="text-muted-foreground text-sm hover:underline"
        >
          ← {entry.name} のテーブル一覧
        </Link>
        <h1 className="text-xl font-semibold md:text-2xl">SQL実行</h1>
        <p className="text-muted-foreground text-sm">
          1文のみ実行できます。SELECT/INSERT/UPDATE/DELETE/CREATE TABLE/ALTER TABLEに加えて、
          SHOW CREATE TABLE・SHOW INDEX・SHOW TABLE STATUS・DESCRIBE・EXPLAIN
          などの読み取り専用SQLを実行できます。GRANT/REVOKE/SET GLOBAL等の禁止SQL、
          DROP/TRUNCATEを含むSQL、条件（WHERE句）のないUPDATE/DELETE、
          SHOW GRANTS・SHOW PROCESSLIST・SHOW VARIABLESなどサーバー全体の情報を返すSQLは実行できません。
          開いているDB以外を指すSQL（`他のDB名.テーブル名` など）も実行できません。
          CREATE TABLE / ALTER TABLE は構造変更のため、実行前に確認と本人確認を求めます。
          結果は先頭 {MAX_RESULT_ROWS} 件までを表示し、それを超える分は読み込まずに打ち切ります。
        </p>
      </div>

      <SchemaChangeNotice verified={reauthVerified} returnTo={`/databases/${db}/sql`} />

      <SqlWorkspace
        db={db}
        reauthVerified={reauthVerified}
        savedSqls={savedSqls}
        history={history.map((h) => ({
          id: h.id,
          executedAt: formatJstDateTime(h.createdAt),
          queryType: h.queryType,
          sqlText: h.sqlText,
          succeeded: h.status === "SUCCESS",
          errorMessage: h.errorMessage,
          durationMs: h.durationMs,
        }))}
      />
    </main>
  );
}
