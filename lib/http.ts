import { NextResponse } from "next/server";
import { HttpError, isUuid } from "./errors";

type Ctx = { params: Promise<Record<string, string>> };

/** Wraps a route handler: maps HttpError to JSON, hides everything else behind a 500. */
export function route(fn: (req: Request, params: Record<string, string>) => Promise<Response>) {
  return async (req: Request, ctx: Ctx) => {
    try {
      const params = (await ctx?.params) ?? {};
      for (const [k, v] of Object.entries(params)) {
        if (/id$/i.test(k) && !isUuid(v)) throw new HttpError(404, "Not found");
      }
      return await fn(req, params);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...e.extra }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? b : {};
  } catch {
    return {};
  }
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}
