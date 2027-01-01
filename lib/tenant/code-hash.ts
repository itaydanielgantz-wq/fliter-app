import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Stored as "<salt>:<hash>" in hex. Six digits are few, so what stops guessing is the limit on tries
// (MAX_PHONE_TRIES_PER_HOUR) and that nobody but the server can read the hash.
const BYTES = 32;

function derive(code: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(code, salt, BYTES, (err, key) => (err ? reject(err) : resolve(key))));
}

export async function hashCode(code: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(code, salt)).toString("hex")}`;
}

export async function codeMatches(code: string, stored: string): Promise<boolean> {
  const parts = /^([0-9a-f]{32}):([0-9a-f]{64})$/.exec(stored);
  if (!parts) return false;
  return timingSafeEqual(await derive(code, Buffer.from(parts[1], "hex")), Buffer.from(parts[2], "hex"));
}
