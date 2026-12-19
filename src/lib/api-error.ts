import { NextResponse } from "next/server";

import {
  IdentifierNotFoundError,
  InvalidIdentifierError,
  ViewNotModifiableError,
} from "@/lib/identifier";
import { RowFilterError, RowSortError } from "@/lib/row-filter";
import { DatabaseNotAllowedError } from "@/lib/target-db";

/** ルートハンドラ共通のエラーハンドリング。既知のドメインエラーは適切なHTTPステータスへ変換する。 */
export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof DatabaseNotAllowedError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }
  if (error instanceof IdentifierNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (
    error instanceof InvalidIdentifierError ||
    error instanceof ViewNotModifiableError ||
    error instanceof RowFilterError ||
    error instanceof RowSortError
  ) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  console.error(error);
  return NextResponse.json({ error: "内部エラーが発生しました" }, { status: 500 });
}
