import { NextResponse } from "next/server";
import { HttpError, currentUser, type User } from "./auth";

export function ok(data: unknown = { ok: true }) {
  return NextResponse.json(data);
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Changes are only accepted from the app's own pages. */
function sameSite(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Wrapper of the routes that work without an account (login, register). */
export async function handle(req: Request, fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    if (!sameSite(req)) return fail("This request came from another site.", 403);
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return fail(e.message, e.status);
    if (e instanceof SyntaxError) return fail("The request could not be read.");
    console.error(e);
    return fail("Something went wrong", 500);
  }
}

/** Wrapper of every other route: `fn` gets the logged-in user. */
export function withUser(req: Request, fn: (user: User) => Promise<Response> | Response) {
  return handle(req, async () => {
    const user = await currentUser();
    if (!user) return fail("Please log in again.", 401);
    return fn(user);
  });
}

export function withAdmin(req: Request, fn: (user: User) => Promise<Response> | Response) {
  return withUser(req, (user) => (user.role === "admin" ? fn(user) : fail("Only for admins.", 403)));
}

export type IdParams = { params: Promise<{ id: string }> };
export type NameParams = { params: Promise<{ username: string }> };
