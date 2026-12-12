"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string };

// The top navigation, with the current section highlighted.
export function Nav({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 text-sm font-medium [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((it) => {
        const active = it.href === "/" ? path === "/" : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition-colors ${
              active ? "bg-brand-soft text-link" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}>
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
