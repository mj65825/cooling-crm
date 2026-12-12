import { Suspense } from "react";
import { BrandMark } from "../../components";
import { InviteForm } from "./invite-form";

async function Form({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  return <InviteForm token={token} />;
}

export default function InvitePage(props: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <BrandMark className="h-10 w-10" />
          <span className="text-lg font-semibold tracking-tight">Cooling CRM</span>
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome</h1>
          <p className="mt-1 text-sm text-ink-3">Set up your account in two short steps. This link works once and expires.</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-card">
          <Suspense fallback={<p className="text-ink-3">Loading...</p>}>
            <Form params={props.params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
