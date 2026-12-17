import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-5xl font-black tracking-tight">The Trio Joint</h1>
      <p className="text-muted">Tap or scan your keychain to see your stamp card.</p>
      <Link href="/staff" className="mx-auto mt-4 text-sm font-medium text-brand underline">Staff sign in</Link>
    </main>
  );
}
