// Creates a staff user (Tal, Li or an admin), or gives an existing one a new password.
//
//   npm run user:set -- <username> --name <name> --role <tal|li|admin> [--allow-remote]
//   npm run user:set -- <username> --google <address> [--allow-remote]
//
// --google sets an existing user's Google address, the only one they can then sign in with through Google
// (lib/google-sign-in.ts). While Google is off they type that address instead of the username, with the same password.
// A new password after that: give the address as the <username>.
// Prints a new random password once. It is not saved anywhere: pass it on, and the user changes it under "החלפת סיסמה".
import { randomInt } from "node:crypto";
import { parseArgs } from "node:util";
import { usernameToEmail } from "../lib/username";
import { serviceClient } from "./lib/service";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: "string" }, role: { type: "string" }, google: { type: "string" }, "allow-remote": { type: "boolean", default: false } },
});
const [username] = positionals;
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const google = values.google?.trim().toLowerCase();
const email = username?.includes("@") ? username.trim().toLowerCase() : username ? usernameToEmail(username) : null;
const complete = google ? ADDRESS.test(google) : values.name && ["tal", "li", "admin"].includes(values.role ?? "");
if (!email || !complete) {
  console.error("usage: npm run user:set -- <username> --name <name> --role <tal|li|admin> [--allow-remote]\n   or: npm run user:set -- <username> --google <address> [--allow-remote]");
  process.exit(2);
}

// No 0/O, 1/l/I: it is read out or typed on a phone. 16 characters of 54 are about 92 bits.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const password = Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("").replace(/(.{4})(?=.)/g, "$1-");

async function main() {
  const { client, url } = serviceClient(values["allow-remote"]!);
  const { data: list, error: listError } = await client.auth.admin.listUsers({ perPage: 1000 });
  if (listError) throw listError;
  const existing = list.users.find((u) => u.email === email);
  if (google) {
    if (!existing) throw new Error(`no user ${username}`);
    const { error } = await client.auth.admin.updateUserById(existing.id, { email: google, email_confirm: true });
    if (error) throw error;
    console.log(`${username} on ${new URL(url).host} now signs in with Google as ${google}`);
    return;
  }
  // Tal and Li are one user each: after --google the old username finds nobody, and must not become a second one.
  if (!existing && values.role !== "admin") {
    const { data: same } = await client.from("app_users").select("user_id").eq("role", values.role!).limit(1);
    if (same?.length) throw new Error(`there is already a user with the role ${values.role}; give its Google address as the username`);
  }
  const { data, error } = existing
    ? await client.auth.admin.updateUserById(existing.id, { password })
    : await client.auth.admin.createUser({ email: email!, password, email_confirm: true });
  if (error) throw error;
  const { error: rowError } = await client
    .from("app_users")
    .upsert({ user_id: data.user!.id, name: values.name, role: values.role });
  if (rowError) throw rowError;
  console.log(`${existing ? "updated" : "created"} on ${new URL(url).host}\nusername: ${username}\npassword: ${password}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
