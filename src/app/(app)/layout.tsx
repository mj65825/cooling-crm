import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { logoutAction } from "../login/actions";
import { Avatar, BrandMark } from "../components";
import { Nav } from "./nav";
import { btnGhostCls } from "../ui";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const me = getDb().prepare("select full_name from users where id = ?").get(user.id) as { full_name: string };
  const items = [
    { href: "/", label: "Pipeline" },
    { href: "/companies", label: "Companies" },
    { href: "/deals", label: "Deals" },
    ...(user.role === "admin"
      ? [{ href: "/admin/users", label: "People" }, { href: "/admin/privacy", label: "Privacy" }]
      : []),
  ];
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-base font-semibold tracking-tight text-ink">Cooling CRM</span>
          </Link>
          <div className="order-3 w-full sm:order-none sm:w-auto sm:flex-1"><Nav items={items} /></div>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden items-center gap-2.5 sm:flex">
              <Avatar name={me.full_name} />
              <div className="leading-tight">
                <p className="text-sm font-medium text-ink">{me.full_name}</p>
                <p className="text-xs capitalize text-ink-3">{user.role}</p>
              </div>
            </div>
            <Avatar name={me.full_name} className="h-8 w-8 text-xs sm:hidden" />
            <form action={logoutAction}><button className={btnGhostCls}>Sign out</button></form>
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</div>
    </div>
  );
}
