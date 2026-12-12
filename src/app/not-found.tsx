import Link from "next/link";

// Custom 404 (the default one uses an inline style our security policy blocks).
// Also what a user sees for a record they are not allowed to open: it looks
// exactly like a record that does not exist, so nothing is revealed.
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-12 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-ink-3">This page does not exist, or you do not have access to it.</p>
      <Link href="/" className="mt-6 text-sm font-medium text-link hover:underline">Back to the pipeline</Link>
    </main>
  );
}
