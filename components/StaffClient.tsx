"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, Card, Field, IconBadge, Notice } from "./ui";

type Tag = { id: string; url: string; qr: string };

export function StaffClient({ loggedIn, next: returnTo }: { loggedIn: boolean; next: string | null }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [count, setCount] = useState("10");
  const [tags, setTags] = useState<Tag[]>([]);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(fn: () => Promise<{ ok: boolean; data: { error?: string } }>, ok?: string) {
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? (ok ? { kind: "ok", text: ok } : null) : { kind: "error", text: r.data.error ?? "Something went wrong" });
    return r;
  }

  if (!loggedIn) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
        <div className="text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand text-2xl shadow-[0_6px_16px_-4px_rgba(196,80,27,0.45)]">🔑</span>
          <h1 className="mt-4 text-4xl font-black tracking-tight">Staff sign in</h1>
          <p className="mt-1 text-sm text-muted">The Trio Joint counter desk</p>
        </div>
        <div aria-live="polite">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}</div>
        <Card className="mt-2">
          <form className="grid gap-3" onSubmit={async (e) => {
            e.preventDefault();
            const r = await go(() => api("/api/staff/login", "POST", { pin }));
            if (r.ok) { if (returnTo) router.push(returnTo); else router.refresh(); }
          }}>
            <Field label="Shop PIN" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            <Button type="submit" disabled={busy || pin.length < 4}>Sign in</Button>
          </form>
        </Card>
      </main>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
    <header className="no-print rounded-b-[2rem] bg-maroon pb-8 pt-6 text-[#fff8ef]">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="inline-block rounded-full bg-brand px-3 py-1 text-xs font-bold uppercase tracking-widest text-brand-ink">The Trio Joint</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight">Staff desk</h1>
          <p className="mt-1 text-sm text-[#f3d9c8]">Prepare tags, then tap them to stamp.</p>
        </div>
        <Button variant="ghost" className="self-start" disabled={busy} onClick={async () => { await go(() => api("/api/staff/logout", "POST")); router.refresh(); }}>Sign out</Button>
      </div>
    </header>
    <main className="mx-auto -mt-4 flex w-full max-w-2xl flex-1 flex-col gap-4 p-4 pb-10">
      <div aria-live="polite" className="no-print">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}</div>

      <Card tone="peach" className="no-print">
        <div className="flex items-center gap-3">
          <IconBadge>🏷️</IconBadge>
          <h2 className="text-xl font-black">Prepare blank tags</h2>
        </div>
        <p className="mt-2 text-sm text-[#4a2c10]">
          Make a batch, then write each link onto an NFC tag (NFC Tools app) and print its QR. When you hand a tag
          to a customer, tap it with this phone to claim it for them.
        </p>
        <form className="mt-4 flex items-end gap-3" onSubmit={async (e) => {
          e.preventDefault();
          const r = await go(() => api<{ tokens: Tag[] }>("/api/staff/tokens/batch", "POST", { count: Number(count) }));
          if (r.ok) setTags((r.data as unknown as { tokens: Tag[] }).tokens);
        }}>
          <div className="w-28"><Field label="How many" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <Button type="submit" disabled={busy}>Generate</Button>
        </form>
      </Card>

      {tags.length > 0 && (
        <section aria-label="New tags">
          <div className="no-print mb-3 flex items-center justify-between">
            <p className="font-medium">{tags.length} new tags. Save this page now, the list is not kept.</p>
            <Button variant="ghost" onClick={() => window.print()}>Print</Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {tags.map((t) => (
              <li key={t.id} className="break-inside-avoid rounded-xl border border-line bg-white p-3 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.qr} alt={`QR code for ${t.url}`} width={160} height={160} className="mx-auto" />
                <p className="mt-1 break-all font-mono text-[10px]">{t.url}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card tone="lavender" className="no-print">
        <div className="flex items-center gap-3">
          <IconBadge>🔐</IconBadge>
          <h2 className="text-xl font-black">Change shop PIN</h2>
        </div>
        <p className="mt-2 text-sm text-[#3a2a63]">Everyone else is signed out straight away. You stay signed in.</p>
        <form className="mt-4 grid gap-3" onSubmit={async (e) => {
          e.preventDefault();
          const r = await go(() => api("/api/staff/pin/rotate", "POST", { current_pin: cur, new_pin: next }), "PIN changed.");
          if (r.ok) { setCur(""); setNext(""); }
        }}>
          <Field label="Current PIN" type="password" inputMode="numeric" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value.replace(/\D/g, ""))} />
          <Field label="New PIN (4 to 12 digits)" type="password" inputMode="numeric" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value.replace(/\D/g, ""))} />
          <Button type="submit" disabled={busy || cur.length < 4 || next.length < 4}>Change PIN</Button>
        </form>
      </Card>
    </main>
    </div>
  );
}
