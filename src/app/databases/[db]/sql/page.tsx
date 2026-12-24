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
        <details className="text-sm">
          <summary className="cursor-pointer py-2.5">実行できるSQL</summary>
          <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5">
            <li>1回に実行できるのは1文です。結果は先頭{MAX_RESULT_ROWS}件まで表示します。</li>
            <li>
              使える文: SELECT、INSERT、UPDATE、DELETE、CREATE TABLE、ALTER
              TABLE、DESCRIBE、EXPLAIN、テーブルの情報を返すSHOW（SHOW CREATE TABLE、SHOW INDEX、SHOW
              TABLE STATUS など）
            </li>
            <li>
              使えない文: DROPやTRUNCATEを含む文、WHEREの無いUPDATEとDELETE、GRANT、REVOKE、SET
              GLOBAL、サーバー全体の情報を返すSHOW（SHOW GRANTS、SHOW PROCESSLIST、SHOW
              VARIABLES など）、他のデータベースを指す文
            </li>
          </ul>
        </details>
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
