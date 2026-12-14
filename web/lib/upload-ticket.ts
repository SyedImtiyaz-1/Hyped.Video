// An upload's ticket: proof that the signed-in owner started this upload, for its parts and its finish.
// Why not the Clerk session: Cloudflare hands a request to the Worker only once its whole body has arrived, and an 8 MB
// part on a slow line takes minutes, by which time the session token it was sent with (60 s) has expired, so Clerk
// turns the part away as signed out. The ticket is an HMAC of the key and upload id, good for TICKET_HOURS.
import { ownsUploadKey } from "./reel-uploads";

const TICKET_HOURS = 12;
const enc = new TextEncoder();

/** The signing key: derived from the Worker's Clerk secret (no new secret to manage); a fixed one in local development. */
async function signingKey(): Promise<CryptoKey> {
  const secret = process.env.CLERK_SECRET_KEY || (process.env.NODE_ENV === "development" ? `dev-upload-tickets:${process.env.DEV_START_TOKEN ?? ""}` : "");
  if (!secret) throw new Error("CLERK_SECRET_KEY isn't set, so uploads can't be signed");
  return crypto.subtle.importKey("raw", enc.encode(`hyped-upload-ticket:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

const message = (key: string, uploadId: string, expires: number) => enc.encode(`${key}\n${uploadId}\n${expires}`);
const b64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** A ticket for an upload just started by its owner. */
export async function uploadTicket(key: string, uploadId: string): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + TICKET_HOURS * 3600;
  return `${expires}.${b64url(await crypto.subtle.sign("HMAC", await signingKey(), message(key, uploadId, expires)))}`;
}

/** Whether the ticket is this upload's and still good. The key is checked too, so it must be an uploads/<user>/ key. */
export async function checkUploadTicket(key: string, uploadId: string, ticket: string | null): Promise<boolean> {
  const [owner] = key.split("/").slice(1, 2);
  const [expiresText, signature, ...rest] = (ticket ?? "").split(".");
  const expires = Number(expiresText);
  if (!owner || !ownsUploadKey(owner, key) || !uploadId || !signature || rest.length || !Number.isInteger(expires) || expires < Date.now() / 1000) return false;
  try {
    return await crypto.subtle.verify("HMAC", await signingKey(), fromB64url(signature), message(key, uploadId, expires));
  } catch {
    return false;
  }
}
