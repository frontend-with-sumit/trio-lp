import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-gradient-to-b from-[#f7a56b] via-[#fbd3b3] to-background p-6 text-center">
      <div className="mx-auto w-full max-w-md">
        <span className="inline-flex h-20 w-20 items-center justify-center rounded-full bg-white/80 text-4xl shadow-[0_6px_20px_-4px_rgba(46,10,6,0.25)]">🥢</span>
        <h1 className="mt-5 text-5xl font-black tracking-tight">The Trio Joint</h1>
        <p className="mt-2 text-[#5b2d18]">Tap or scan your keychain to see your stamp card.</p>
        <Link href="/staff" className="mt-6 inline-block text-sm font-semibold text-brand underline underline-offset-4">Staff sign in</Link>
      </div>
    </main>
  );
}
