"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CardView } from "@/lib/service";
import { api, Button, Card, Field, IconBadge, Notice } from "./ui";

type Made = { id: string; url: string; qr: string };
type Msg = { kind: "error" | "ok"; text: string } | null;

function StampGrid({ count, target, done }: { count: number; target: number; done: boolean }) {
  return (
    <ol className="grid grid-cols-5 gap-3" aria-label={`${done ? target : count} of ${target} stamps`}>
      {Array.from({ length: target }, (_, i) => {
        const filled = done || i < count;
        return (
          <li key={i} className={`flex aspect-square items-center justify-center rounded-full border-2 text-lg font-bold ${filled ? "border-brand bg-brand text-brand-ink" : "border-line bg-[#fdf3e7] text-muted"}`}>
            {filled ? "✓" : i + 1}
          </li>
        );
      })}
    </ol>
  );
}

function Progress({ value, max }: { value: number; max: number }) {
  return (
    <div className="h-3 w-full overflow-hidden rounded-full bg-line" role="presentation">
      <div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-soft" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

function fmt(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function CardClient({ initial, staff }: { initial: CardView; staff: boolean }) {
  const [view, setView] = useState(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(initial.reward?.code ? initial.reward.seconds_remaining : 0);
  const deadline = useRef<number>(0);
  const [made, setMade] = useState<Made | null>(null);

  const sync = useCallback((v: CardView) => {
    setView(v);
    const secs = v.reward?.code ? v.reward.seconds_remaining : 0;
    // Countdown is anchored on the server's seconds_remaining, never the device's wall clock.
    deadline.current = performance.now() + secs * 1000;
    setLeft(secs);
  }, []);

  const refresh = useCallback(async () => {
    const r = await api<CardView>(`/api/tokens/${initial.token_id}`, "GET");
    if (r.ok) sync(r.data as CardView);
  }, [initial.token_id, sync]);

  // Anchor the first countdown (state already holds the initial seconds).
  useEffect(() => { deadline.current = performance.now() + (initial.reward?.code ? initial.reward.seconds_remaining : 0) * 1000; }, [initial]);

  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.round((deadline.current - performance.now()) / 1000))), 1000);
    return () => clearInterval(t);
  }, []);

  // While a reward is waiting, re-poll so a redemption or a new code shows up.
  const pending = !!view.reward;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(refresh, 10000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  async function run(fn: () => Promise<{ ok: boolean; data: { error?: string } }>, success?: string) {
    setBusy(true); setMsg(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setMsg({ kind: "error", text: r.data.error ?? "Something went wrong" });
    else if (success) setMsg({ kind: "ok", text: success });
    if (r.ok || r.data.error) await refresh();
    return r;
  }

  const showCode = () => run(() => api(`/api/tokens/${view.token_id}/show-code`, "POST"));

  return (
    <div className={`flex flex-1 flex-col ${staff ? "bg-background" : "bg-gradient-to-b from-[#f7a56b] via-[#fbd3b3] to-background"}`}>
    <header className={staff ? "bg-maroon pb-8 pt-6 text-[#fff8ef] rounded-b-[2rem]" : "pb-14 pt-8"}>
      <div className="mx-auto w-full max-w-md px-4">
        <p className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-widest ${staff ? "bg-brand text-brand-ink" : "bg-white/80 text-brand"}`}>
          {staff ? "Staff view" : "The Trio Joint"}
        </p>
        <h1 className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-4xl">{view.name ? `${view.name}'s card` : "Loyalty card"}</h1>
        <p className={`mt-1 text-sm ${staff ? "text-[#f3d9c8]" : "text-[#5b2d18]"}`}>{staff ? "Tap Add stamp after the order is rung up." : "Every order earns a stamp."}</p>
      </div>
    </header>
    <main className="mx-auto -mt-8 flex w-full max-w-md flex-1 flex-col gap-4 px-4 pb-10">
      <div aria-live="polite" className="space-y-2">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}</div>

      {view.status === "inactive" && (
        <Card>
          <div className="flex items-center gap-3">
            <IconBadge className="bg-[#fdf3e7]">🚫</IconBadge>
            <h2 className="text-lg font-bold">This card is no longer active</h2>
          </div>
          <p className="mt-3 text-muted">Please ask the team at The Trio Joint for your current card.</p>
        </Card>
      )}

      {view.status === "unclaimed" && !staff && (
        <Card>
          <div className="flex items-center gap-3">
            <IconBadge className="bg-[#fdf3e7]">🔖</IconBadge>
            <h2 className="text-lg font-bold">This card is not set up yet</h2>
          </div>
          <p className="mt-3 text-muted">Ask the team at the counter to activate it for you.</p>
          <a href={`/staff?next=/c/${view.token_id}`} className="mt-4 inline-block text-sm font-semibold text-brand underline">Staff? Sign in to activate this tag</a>
        </Card>
      )}

      {staff && view.status === "unclaimed" && <ClaimForm tokenId={view.token_id} busy={busy} run={run} />}

      {view.status === "active" && (
        <Card>
          <StampGrid count={view.count} target={view.target} done={!!view.reward} />
          <p className="mt-4 flex items-center gap-2 text-2xl font-black">
            {view.reward ? <>Free meal unlocked! <span className="inline-block motion-safe:animate-bounce">🎉</span></> : <>{view.count} <span className="text-base font-semibold text-muted">of {view.target} stamps this month</span></>}
          </p>
          <div className="mt-2"><Progress value={view.reward ? view.target : view.count} max={view.target} /></div>
          {!view.reward && <p className="mt-2 text-sm text-muted">{view.target - view.count} more for a free meal.</p>}
          {!view.reward && <p className="text-sm text-muted">Collect {view.target} stamps in a month for a free meal (up to ₹200).</p>}
        </Card>
      )}

      {view.status === "active" && view.reward && (
        <Card tone="peach">
          <div className="flex items-center gap-3">
            <IconBadge>🎟️</IconBadge>
            <h2 className="text-lg font-bold">Your reward code</h2>
          </div>
          {view.reward.code && left > 0 ? (
            <>
              <p className="my-4 motion-safe:animate-[pulse_2.2s_ease-in-out_infinite] rounded-2xl bg-white/70 py-3 text-center font-mono text-5xl font-black tracking-widest text-brand" aria-label={`Code ${view.reward.code.split("").join(" ")}`}>{view.reward.code}</p>
              <p className="text-center text-sm text-[#4a2c10]">Show this to the team. Valid for <strong>{fmt(left)}</strong>.</p>
            </>
          ) : (
            <p className="mt-3 text-[#4a2c10]">{staff ? "No live code. Make one when the customer is ready to redeem." : "Ready to redeem? Tap below when you are at the counter."}</p>
          )}
          <Button className="mt-3 w-full" variant={view.reward.code && left > 0 ? "ghost" : "primary"} disabled={busy || (!!view.reward.code && left > 0)} onClick={showCode}>
            {view.reward.code && left > 0 ? "Code is live" : "Show my code"}
          </Button>
        </Card>
      )}

      {view.status === "active" && view.show_prompts && <Prompts view={view} />}

      {staff && view.status === "active" && <StaffPanel view={view} busy={busy} run={run} refresh={refresh} made={made} setMade={setMade} />}
      {staff && view.status === "inactive" && view.staff?.customer_id && <ReplaceBlock tokenId={view.token_id} busy={busy} run={run} made={made} setMade={setMade} />}
    </main>
    </div>
  );
}

function Prompts({ view }: { view: CardView }) {
  return (
    <div className="grid gap-3">
      {view.review_url && (
        <a href={view.review_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 rounded-3xl bg-sage p-5 shadow-[0_4px_20px_-6px_rgba(46,10,6,0.12)] transition-transform active:scale-[0.98]">
          <IconBadge>⭐</IconBadge>
          <span>
            <span className="block text-lg font-bold">Enjoying The Trio Joint?</span>
            <span className="text-sm text-[#3b4a12]">Leave us a Google review. It really helps.</span>
          </span>
        </a>
      )}
      {view.instagram_handle && (
        <a href={`https://instagram.com/${view.instagram_handle}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 rounded-3xl bg-lavender p-5 shadow-[0_4px_20px_-6px_rgba(46,10,6,0.12)] transition-transform active:scale-[0.98]">
          <IconBadge>📸</IconBadge>
          <span>
            <span className="block text-lg font-bold">Follow @{view.instagram_handle}</span>
            <span className="text-sm text-[#3a2a63]">See what is new on Instagram.</span>
          </span>
        </a>
      )}
    </div>
  );
}

type Run = (fn: () => Promise<{ ok: boolean; data: { error?: string } }>, success?: string) => Promise<{ ok: boolean; data: { error?: string } }>;

function ClaimForm({ tokenId, busy, run }: { tokenId: string; busy: boolean; run: Run }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <Card>
      <div className="flex items-center gap-3">
        <IconBadge className="bg-[#fdf3e7]">✨</IconBadge>
        <h2 className="text-lg font-bold">Hand this tag to a new customer</h2>
      </div>
      <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/api/staff/tokens/${tokenId}/claim`, "POST", { display_name: name, phone }), "Tag claimed."); }}>
        <Field label="Name (optional)" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <Field label="Mobile number (optional)" value={phone} inputMode="numeric" maxLength={10} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} autoComplete="off" />
        <Button type="submit" disabled={busy}>Claim tag</Button>
      </form>
    </Card>
  );
}

function StaffPanel({ view, busy, run, refresh, made, setMade }: { view: CardView; busy: boolean; run: Run; refresh: () => Promise<void>; made: Made | null; setMade: (m: Made) => void }) {
  const [confirming, setConfirming] = useState<string | null>(null); // request_id for this confirm
  const [code, setCode] = useState("");
  const [sure, setSure] = useState<"deactivate" | null>(null);
  const name = view.name ?? "this customer";
  const id = view.token_id;

  return (
    <>
      <Card tone="lavender">
        <div className="flex items-center gap-3">
          <IconBadge>🧾</IconBadge>
          <h2 className="text-xl font-black">Staff actions</h2>
        </div>
        {view.staff?.phone && <p className="mt-1 text-sm text-[#3a2a63]">Phone: {view.staff.phone}</p>}

        {confirming ? (
          <div role="alertdialog" aria-label="Confirm stamp" className="mt-3 rounded-2xl border-2 border-brand bg-white p-4">
            <p className="text-lg font-semibold">Add stamp for {name}?</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>No</Button>
              <Button disabled={busy} onClick={async () => {
                // Same request_id is kept until success, so a retry or double tap can never stamp twice.
                const r = await run(() => api(`/api/staff/tokens/${id}/stamp`, "POST", { confirmed: true, request_id: confirming }), "Stamp added.");
                if (r.ok || r.data.error) setConfirming(null);
              }}>Yes</Button>
            </div>
          </div>
        ) : (
          <Button className="mt-3 w-full" disabled={busy || !!view.reward} onClick={() => setConfirming(crypto.randomUUID())}>
            {view.reward ? "Reward waiting, redeem first" : "Add stamp"}
          </Button>
        )}
      </Card>

      {view.reward && (
        <Card tone="peach">
          <div className="flex items-center gap-3">
            <IconBadge>🔑</IconBadge>
            <h2 className="text-xl font-black">Redeem reward</h2>
          </div>
          <p className="mt-1 text-sm text-[#4a2c10]">Enter the 6 digit code from the customer&apos;s screen.</p>
          <form className="mt-3 grid gap-3" onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => api(`/api/staff/tokens/${id}/redeem`, "POST", { code }), "Redeemed. Enjoy the free meal!");
            if (r.ok) setCode("");
          }}>
            <Field label="Code" value={code} inputMode="numeric" maxLength={6} autoComplete="one-time-code" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <Button type="submit" disabled={busy || code.length !== 6}>Redeem</Button>
          </form>
        </Card>
      )}

      <Card tone="sage">
        <div className="flex items-center gap-3">
          <IconBadge>📋</IconBadge>
          <h2 className="text-xl font-black">Recent activity</h2>
        </div>
        {view.staff?.recent.length ? (
          <ul className="mt-2 divide-y divide-black/10 text-sm">
            {view.staff.recent.map((r, i) => (
              <li key={i} className="flex justify-between py-2">
                <span>{r.kind === "stamp" ? "Stamp" : "Reward redeemed"}</span>
                <time className="text-[#3b4a12]" dateTime={r.at}>{new Date(r.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</time>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-sm text-muted">Nothing yet.</p>}
      </Card>

      <Card tone="blush">
        <div className="flex items-center gap-3">
          <IconBadge>🏷️</IconBadge>
          <h2 className="text-xl font-black">Lost or damaged tag?</h2>
        </div>
        {sure === "deactivate" ? (
          <div className="mt-3">
            <p className="font-medium">Deactivate this tag? It will stop working straight away.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button variant="ghost" onClick={() => setSure(null)}>Cancel</Button>
              <Button variant="danger" disabled={busy} onClick={async () => { await run(() => api(`/api/staff/tokens/${id}/deactivate`, "POST")); setSure(null); await refresh(); }}>Deactivate</Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="mt-3 w-full" onClick={() => setSure("deactivate")}>Deactivate this tag</Button>
        )}
        <div className="my-4 h-px bg-black/10" />
        <ReplaceBlock tokenId={id} busy={busy} run={run} made={made} setMade={setMade} bare />
      </Card>
    </>
  );
}

function ReplaceBlock({ tokenId, busy, run, made, setMade, bare }: { tokenId: string; busy: boolean; run: Run; made: Made | null; setMade: (m: Made) => void; bare?: boolean }) {
  const body = (
    <>
      {made ? (
        <div className="mt-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={made.qr} alt="QR code for the replacement tag" width={200} height={200} className="mx-auto rounded-xl border border-line p-2" />
          <p className="mt-2 break-all text-xs">{made.url}</p>
          <p className="mt-2 text-sm text-muted">Write this link onto the new tag. The customer keeps all their stamps.</p>
        </div>
      ) : (
        <Button variant="ghost" className="mt-3 w-full" disabled={busy} onClick={async () => {
          const r = await run(() => api<{ id: string; url: string; qr: string }>(`/api/staff/tokens/${tokenId}/replace`, "POST"));
          if (r.ok) setMade(r.data as unknown as Made);
        }}>Issue replacement tag</Button>
      )}
    </>
  );
  return bare ? body : (
    <Card>
      <div className="flex items-center gap-3">
        <IconBadge className="bg-[#fdf3e7]">♻️</IconBadge>
        <h2 className="text-lg font-bold">Replace this tag</h2>
      </div>
      {body}
    </Card>
  );
}
