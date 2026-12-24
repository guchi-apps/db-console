import Link from "next/link";

import { APP_VERSION } from "@/lib/app-version";
import { MANAGED_NAME_PREFIX, getDatabasesConfig } from "@/lib/config";
import { isAdminRoleConfigured } from "@/lib/admin-db";
import { syncManagedAppDatabases } from "@/lib/managed-db-sync";
import { requireSessionForPage } from "@/lib/session";
import { listRegistrableDatabaseNames } from "@/lib/target-db";
import { ChangelogDialog } from "@/components/changelog-dialog";
import { DeleteManagedDatabaseCard } from "@/components/delete-managed-database-button";
import {
  createDatabaseAction,
  createManagedDatabaseAction,
  deleteManagedDatabaseAction,
} from "./actions";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireSessionForPage();
  const { error } = await searchParams;
  const adminConfigured = isAdminRoleConfigured();
  // app_ で始まるDBは登録操作なしで管理対象に取り込む（#97）。
  await syncManagedAppDatabases(session.user.id);
  const databases = await getDatabasesConfig();
  const registeredNames = new Set(databases.map((entry) => entry.name));
  const registrableNames = (await listRegistrableDatabaseNames()).filter(
    (name) => !registeredNames.has(name),
  );

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-2xl flex-1 flex-col gap-6 p-6 md:max-w-6xl md:p-8">
      <div className="flex flex-col gap-1 md:border-b md:pb-4">
        {/* md以上はサイドバーに同じ導線があるため出さない。 */}
        <div className="flex items-center justify-between md:hidden">
          <Link href="/" className="text-muted-foreground text-sm hover:underline">
            ← データベース一覧
          </Link>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              className="text-muted-foreground min-h-11 text-sm hover:underline"
            >
              ログアウト
            </button>
          </form>
        </div>
        <h1 className="text-xl font-semibold md:text-2xl">設定</h1>
        {/* md以上はサイドバーにメールアドレスを出している。 */}
        <p className="text-muted-foreground text-sm md:hidden">{session.user.email} でログイン中</p>
        <details className="text-sm">
          <summary className="cursor-pointer py-2.5">データベースの登録について</summary>
          <p className="text-muted-foreground">
            管理用の接続を設定したサーバーでは、「{MANAGED_NAME_PREFIX}
            」で始まるデータベースが自動で登録されます。それ以外は、MariaDB側で接続ユーザー（db_console_data
            と db_console_schema）に権限を付けると「既存のデータベースを登録」で選べます。
          </p>
        </details>
      </div>

      {error && (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* lg以上は「登録済みDBの編集」と「追加・アプリ情報」を左右に分ける。 */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 className="font-medium">管理対象データベース</h2>
            <ul className="flex flex-col">
              {databases.map((entry) => (
                <li
                  key={entry.name}
                  className="min-w-0 truncate border-t py-3 text-sm font-medium first:border-t-0"
                >
                  {entry.name}
                </li>
              ))}
              {databases.length === 0 && (
                <li className="text-muted-foreground text-sm">
                  管理対象データベースが登録されていません
                </li>
              )}
            </ul>
          </section>

          <DeleteManagedDatabaseCard
            action={deleteManagedDatabaseAction}
            names={databases.map((entry) => entry.name)}
          />
        </div>

        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 className="font-medium">データベースを作成</h2>
            {adminConfigured ? (
              <form action={createDatabaseAction} className="flex flex-col gap-2">
                <input
                  name="name"
                  defaultValue={MANAGED_NAME_PREFIX}
                  required
                  placeholder={`${MANAGED_NAME_PREFIX}myapp`}
                  aria-label="データベース名"
                  className="rounded-md border px-3 py-2 font-mono text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="hover:bg-accent min-h-11 rounded-md border px-3 text-sm"
                  >
                    データベースを作成
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-muted-foreground text-sm">
                管理用の接続（DB_CONSOLE_ADMIN_USER と
                DB_CONSOLE_ADMIN_PASSWORD）が未設定のため、作成できません。
              </p>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 className="font-medium">既存のデータベースを登録</h2>
            {registrableNames.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                登録できるデータベースはありません
              </p>
            ) : (
              <form action={createManagedDatabaseAction} className="flex flex-col gap-2">
                <select
                  name="name"
                  required
                  defaultValue=""
                  className="rounded-md border px-3 py-2 text-sm"
                  aria-label="データベース名"
                >
                  <option value="" disabled>
                    データベースを選択
                  </option>
                  {registrableNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-11 rounded-md border px-3 text-sm hover:bg-accent"
                  >
                    データベースを登録
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border p-4">
            <h2 className="font-medium">DBユーザー</h2>
            <p className="text-muted-foreground text-sm">
              「{MANAGED_NAME_PREFIX}」で始まるDBユーザーの作成・権限変更・削除を行います。
            </p>
            <div className="flex justify-end">
              <Link
                href="/settings/users"
                className="hover:bg-accent min-h-11 rounded-md border px-3 py-2 text-sm"
              >
                DBユーザーを管理
              </Link>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-lg border p-4">
            <h2 className="font-medium">アプリ情報</h2>
            <div className="flex items-center justify-between gap-3">
              <p className="text-muted-foreground text-sm">
                バージョン <span className="tabular-nums">v{APP_VERSION}</span>
              </p>
              <ChangelogDialog currentVersion={APP_VERSION} />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
