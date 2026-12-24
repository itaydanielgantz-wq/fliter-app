# Drive trial (stage 2 of the "contracts only in Drive" plan)

A standalone page that checks the Google part with a **made-up contract**: temporary consent, upload from the browser
straight to Drive, one in-memory read by the server, ID numbers taken out of a Word file's text, opening the file in
Drive, and cancelling. It does not touch Supabase, Vercel or the app, and it is never deployed.

1. In the office Google account's Cloud project: Drive API enabled, a Web OAuth client with the JavaScript origins
   `http://localhost` and `http://localhost:3210`, and the trying accounts listed as test users.
2. `GOOGLE_CLIENT_ID=<client id> npm run trial:drive` (PowerShell: `$env:GOOGLE_CLIENT_ID="<client id>"; npm run trial:drive`)
3. Open http://localhost:3210 (not 127.0.0.1: Google checks the address).

Not covered yet: reading a PDF or a scan with Claude (a real API call), and a phone (needs an https address).
