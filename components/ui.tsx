import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const v = {
    primary: "bg-brand text-brand-ink shadow-sm",
    ghost: "bg-white text-foreground border-2 border-line",
    danger: "bg-bad text-white",
  }[variant];
  return (
    <button
      {...p}
      className={`min-h-12 rounded-full px-6 text-base font-semibold disabled:opacity-50 ${v} ${className}`}
    />
  );
}

const TONES = {
  white: "bg-card border border-line",
  lavender: "bg-lavender",
  peach: "bg-peach",
  sage: "bg-sage",
  blush: "bg-blush",
} as const;

export function Card({ children, className = "", tone = "white" }: { children: ReactNode; className?: string; tone?: keyof typeof TONES }) {
  return <section className={`rounded-3xl p-5 shadow-sm ${TONES[tone]} ${className}`}>{children}</section>;
}

export function Field({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input {...p} className="mt-1 block min-h-12 w-full rounded-full border-2 border-line bg-white px-5 text-base" />
    </label>
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-2xl px-4 py-3 text-sm font-medium ${kind === "error" ? "bg-red-50 text-bad" : "bg-green-50 text-good"}`}>
      {children}
    </p>
  );
}

export async function api<T = Record<string, unknown>>(path: string, method: string, body?: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const r = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, data };
}
