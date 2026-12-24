"use client";

import { useRef, useState, useTransition } from "react";

import { SAVED_SQL_NAME_MAX, type SavedSqlEntry } from "@/lib/saved-sql-constants";
import { wouldDiscardDraft } from "@/lib/sql-draft";
import { deleteSavedSqlAction, saveSqlAction } from "./actions";
import { SqlForm } from "./sql-form";

export interface SqlHistoryEntry {
  id: string;
  executedAt: string;
  queryType: string;
  sqlText: string;
  succeeded: boolean;
  errorMessage: string | null;
  durationMs: number;
}

const BUTTON = "min-h-11 rounded-md border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50";

/**
 * SQL実行画面の操作部（#273）。入力欄の中身をここで持ち、保存したSQL・実行履歴から差し込む。
 * **差し込むだけで実行はしない。** 実行は常に入力欄の「SQLを実行」ボタンから行う。
 */
export function SqlWorkspace({
  db,
  reauthVerified,
  savedSqls,
  history,
}: {
  db: string;
  reauthVerified: boolean;
  savedSqls: SavedSqlEntry[];
  history: SqlHistoryEntry[];
}) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  function load(sql: string) {
    const recoverable = [...savedSqls, ...history].map((entry) => entry.sqlText);
    if (
      wouldDiscardDraft(draft, sql, recoverable) &&
      !window.confirm("入力中のSQLは保存されていません。呼び出したSQLに置き換えますか？")
    ) {
      return;
    }
    setDraft(sql);
    // スマホでキーボードが勝手に開かないよう、フォーカスはせず入力欄まで移動するだけにする。
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <>
      <SqlForm
        db={db}
        reauthVerified={reauthVerified}
        draft={draft}
        onDraftChange={setDraft}
        textareaRef={textareaRef}
      />
      <SavedSqlSection
        db={db}
        draft={draft}
        savedSqls={savedSqls}
        expanded={expanded}
        onToggle={toggle}
        onLoad={load}
      />
      <HistorySection history={history} expanded={expanded} onToggle={toggle} onLoad={load} />
    </>
  );
}

interface ListProps {
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onLoad: (sql: string) => void;
}

function FullTextToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="text-muted-foreground min-h-11 shrink-0 rounded-md px-2 text-xs whitespace-nowrap underline md:min-h-8"
    >
      {open ? "閉じる" : "全文を表示"}
    </button>
  );
}

function FullSql({ sql }: { sql: string }) {
  return (
    <pre className="bg-muted/50 max-h-80 overflow-auto rounded-md px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap">
      {sql}
    </pre>
  );
}

function SavedSqlSection({
  db,
  draft,
  savedSqls,
  expanded,
  onToggle,
  onLoad,
}: ListProps & { db: string; draft: string; savedSqls: SavedSqlEntry[] }) {
  const [name, setName] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(overwrite: boolean) {
    startTransition(async () => {
      const result = await saveSqlAction(db, name, draft, overwrite);
      setDuplicate(result.status === "duplicate");
      if (result.status === "saved") {
        setMessage({ error: false, text: `「${name.trim()}」を保存しました` });
        setName("");
      } else if (result.status === "duplicate") {
        setMessage({ error: true, text: `「${name.trim()}」はすでに保存されています` });
      } else {
        setMessage({ error: true, text: result.message });
      }
    });
  }

  function remove(entry: SavedSqlEntry) {
    if (!window.confirm(`保存したSQL「${entry.name}」を削除しますか？`)) return;
    startTransition(async () => {
      const result = await deleteSavedSqlAction(db, entry.id);
      setMessage(result.error ? { error: true, text: result.error } : null);
    });
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">保存したSQL</h2>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        <input
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setDuplicate(false);
            setMessage(null);
          }}
          required
          maxLength={SAVED_SQL_NAME_MAX}
          aria-label="保存名"
          placeholder="名前を付けて入力中のSQLを保存"
          className="min-h-11 min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
        />
        <button type="submit" disabled={isPending || !draft.trim()} className={BUTTON}>
          SQLを保存
        </button>
      </form>
      {message && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          <p className={message.error ? "text-red-700" : "text-green-700"}>{message.text}</p>
          {duplicate && (
            <button
              type="button"
              disabled={isPending || !draft.trim()}
              onClick={() => save(true)}
              className={BUTTON}
            >
              上書き保存
            </button>
          )}
        </div>
      )}
      {savedSqls.length === 0 ? (
        <p className="text-muted-foreground text-sm">保存したSQLはありません</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {savedSqls.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-1 px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onLoad(entry.sqlText)}
                  className="hover:bg-accent/50 flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md text-left"
                >
                  <span className="w-full truncate text-sm font-medium">{entry.name}</span>
                  <span className="text-muted-foreground w-full truncate font-mono text-xs">
                    {entry.sqlText}
                  </span>
                </button>
                <FullTextToggle open={expanded.has(entry.id)} onClick={() => onToggle(entry.id)} />
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => remove(entry)}
                  className="min-h-11 shrink-0 rounded-md px-2 text-xs text-red-700 underline disabled:opacity-50 md:min-h-8"
                >
                  削除
                </button>
              </div>
              {expanded.has(entry.id) && <FullSql sql={entry.sqlText} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Status({ succeeded }: { succeeded: boolean }) {
  return succeeded ? (
    <span className="text-green-700">成功</span>
  ) : (
    <span className="text-red-700">失敗</span>
  );
}

function HistoryDetail({ entry }: { entry: SqlHistoryEntry }) {
  return (
    <div className="flex flex-col gap-1">
      <FullSql sql={entry.sqlText} />
      {entry.errorMessage && (
        <p className="text-xs break-all text-red-700">{entry.errorMessage}</p>
      )}
    </div>
  );
}

function HistorySection({
  history,
  expanded,
  onToggle,
  onLoad,
}: ListProps & { history: SqlHistoryEntry[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">実行履歴（直近20件）</h2>
      {history.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border px-3 py-6 text-center text-sm">
          実行履歴がありません
        </p>
      ) : (
        <>
          <ul className="divide-y rounded-lg border md:hidden">
            {history.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 px-3 py-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onLoad(h.sqlText)}
                    className="flex min-h-11 min-w-0 flex-1 flex-col gap-1 text-left"
                  >
                    <span className="text-muted-foreground flex w-full justify-between gap-3 text-xs">
                      <span>{h.executedAt}</span>
                      <Status succeeded={h.succeeded} />
                    </span>
                    <span className="line-clamp-2 w-full font-mono text-xs break-all">
                      {h.sqlText}
                    </span>
                    <span className="text-muted-foreground flex gap-3 text-xs">
                      <span>{h.queryType}</span>
                      <span>{h.durationMs}ms</span>
                    </span>
                  </button>
                  <FullTextToggle open={expanded.has(h.id)} onClick={() => onToggle(h.id)} />
                </div>
                {expanded.has(h.id) && <HistoryDetail entry={h} />}
              </li>
            ))}
          </ul>

          <div className="hidden max-h-[60vh] overflow-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              {/* 縦スクロールしても列名が見えるよう固定する。tr の背景はセルの下に隠れるため th に塗る。 */}
              <thead className="sticky top-0 z-10">
                <tr className="[&>th]:bg-muted [&>th]:shadow-[inset_0_-1px_0_var(--border)]">
                  <th className="px-3 py-2 text-left font-medium">日時</th>
                  <th className="px-3 py-2 text-left font-medium">種別</th>
                  <th className="px-3 py-2 text-left font-medium">SQL</th>
                  <th className="px-3 py-2 text-left font-medium">結果</th>
                  <th className="px-3 py-2 text-left font-medium">実行時間</th>
                </tr>
              </thead>
              {history.map((h) => (
                <tbody key={h.id} className="border-b last:border-0">
                  <tr onClick={() => onLoad(h.sqlText)} className="hover:bg-accent/50 cursor-pointer">
                    <td className="px-3 py-2 whitespace-nowrap">{h.executedAt}</td>
                    <td className="px-3 py-2">{h.queryType}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {/* クリックは行が受ける。ボタンはキーボードで選べるようにするためのもの。 */}
                        <button
                          type="button"
                          className="max-w-xs truncate text-left font-mono text-xs lg:max-w-lg"
                        >
                          {h.sqlText}
                        </button>
                        <FullTextToggle open={expanded.has(h.id)} onClick={() => onToggle(h.id)} />
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Status succeeded={h.succeeded} />
                    </td>
                    <td className="px-3 py-2">{h.durationMs}ms</td>
                  </tr>
                  {expanded.has(h.id) && (
                    <tr>
                      <td colSpan={5} className="max-w-0 px-3 pb-2">
                        <HistoryDetail entry={h} />
                      </td>
                    </tr>
                  )}
                </tbody>
              ))}
            </table>
          </div>
        </>
      )}
    </section>
  );
}
