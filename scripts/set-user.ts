// Creates a staff user (Tal, Li or an admin), or gives an existing one a new password.
//
//   npm run user:set -- <username> --name <name> --role <tal|li|admin> [--allow-remote]
//
// Prints a new random password once. It is not saved anywhere: pass it on, and the user changes it under "החלפת סיסמה".
import { randomInt } from "node:crypto";
import { parseArgs } from "node:util";
import { usernameToEmail } from "../lib/username";
import { serviceClient } from "./lib/service";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: "string" }, role: { type: "string" }, "allow-remote": { type: "boolean", default: false } },
});
const [username] = positionals;
const email = username ? usernameToEmail(username) : null;
if (!email || !values.name || !["tal", "li", "admin"].includes(values.role ?? "")) {
  console.error("usage: npm run user:set -- <username> --name <name> --role <tal|li|admin> [--allow-remote]");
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
