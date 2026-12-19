"use client";

import { Dialog } from "@base-ui/react/dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Home, Pin, Settings } from "lucide-react";

import { PinnedTableList } from "@/components/pinned-table-list";
import { buttonVariants } from "@/components/ui/button";
import type { PinnedTableEntry } from "@/lib/pinned-table";
import { cn } from "@/lib/utils";

const ITEM_CLASS = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs";

export function BottomNav({ pins }: { pins: PinnedTableEntry[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  function navLink(href: string, label: string, Icon: typeof Home) {
    const active = !open && (href === "/" ? pathname === "/" : pathname.startsWith(href));
    return (
      <Link
        href={href}
        className={cn(ITEM_CLASS, active ? "text-foreground font-medium" : "text-muted-foreground")}
      >
        <Icon className="h-5 w-5" />
        {label}
      </Link>
    );
  }

  return (
    <nav
      // md以上では左サイドバー（SideNav）が同じ役割を担うため出さない。
      className="bg-background/95 fixed inset-x-0 bottom-0 z-40 flex border-t backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {navLink("/", "ホーム", Home)}

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger
          className={cn(ITEM_CLASS, open ? "text-foreground font-medium" : "text-muted-foreground")}
        >
          <Pin className="h-5 w-5" />
          ピン留め
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
          <Dialog.Popup className="bg-background fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl border-t shadow-lg transition-transform duration-200 data-ending-style:translate-y-full data-starting-style:translate-y-full">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <Dialog.Title className="text-lg font-semibold">ピン留め</Dialog.Title>
              <Dialog.Close className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-3")}>
                閉じる
              </Dialog.Close>
            </div>
            <div className="min-h-0 overflow-y-auto px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {pins.length > 0 ? (
                <PinnedTableList pins={pins} onNavigate={() => setOpen(false)} />
              ) : (
                <p className="text-muted-foreground py-4 text-center text-sm">
                  テーブル画面の見出し横にあるピンのボタンで追加できます
                </p>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      {navLink("/settings", "設定", Settings)}
    </nav>
  );
}
