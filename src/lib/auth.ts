// Password protection for Settings.
//
// The password comes from the SETTINGS_PASSWORD environment variable (set it in Vercel).
// If it isn't set, Settings is open: fine for `npm run dev` on your own machine,
// while on Vercel Settings stay locked until it is set (see requireAuth).
//
// Signing in sets an httpOnly cookie holding HMAC-SHA256(password, "settings"), so
// nothing has to be stored server-side, and changing the password signs everyone out.

import { cookies } from "next/headers";

export const COOKIE = "ledger_settings";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const onVercel = () => !!process.env.VERCEL;
const password = () => process.env.SETTINGS_PASSWORD || undefined;

async function token(pw: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("settings"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sameString(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type AuthState = "open" | "signed-in" | "signed-out" | "not-configured";

export async function authState(): Promise<AuthState> {
  const pw = password();
  if (!pw) return onVercel() ? "not-configured" : "open";
  const got = (await cookies()).get(COOKIE)?.value;
  return got && sameString(got, await token(pw)) ? "signed-in" : "signed-out";
}

/** Returns an error Response if the caller may not touch settings, else null. */
export async function requireAuth(): Promise<Response | null> {
  const s = await authState();
  if (s === "open" || s === "signed-in") return null;
  if (s === "not-configured")
    return Response.json({ error: "SETTINGS_PASSWORD is not set on the server, so settings are locked." }, { status: 503 });
  return Response.json({ error: "Sign in to change settings." }, { status: 401 });
}

/** Checks the password and, if right, sets the sign-in cookie. */
export async function signIn(attempt: string): Promise<boolean> {
  const pw = password();
  if (!pw || !sameString(attempt, pw)) return false;
  (await cookies()).set(COOKIE, await token(pw), {
    httpOnly: true,
    secure: onVercel(),
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE,
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}
