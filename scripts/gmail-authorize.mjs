import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { google } from "googleapis";
import dotenv from "dotenv";

const redirectUri = "http://127.0.0.1:53682/oauth2/callback";
const sendScope = "https://www.googleapis.com/auth/gmail.send";

// Exported so callback security can be checked without Google credentials or email sends.
export function callbackHandler({
  oauth,
  state,
  codeVerifier,
  clientId,
  sender,
  save,
  finish,
}) {
  let used = false;
  return async (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const url = new URL(req.url, redirectUri);
    if (req.method !== "GET" || url.pathname !== "/oauth2/callback") {
      res.writeHead(404).end("Not found");
      return;
    }
    if (url.searchParams.get("state") !== state || used) {
      res.writeHead(400).end("Invalid or already used authorization.");
      return;
    }
    used = true;
    try {
      const code = url.searchParams.get("code");
      if (url.searchParams.has("error") || !code)
        throw new Error("Authorization denied");
      const { tokens } = await oauth.getToken({ code, codeVerifier });
      if (
        !tokens.refresh_token ||
        !tokens.id_token ||
        !tokens.scope?.split(" ").includes(sendScope)
      )
        throw new Error("Missing offline send permission");
      const ticket = await oauth.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
      });
      const identity = ticket.getPayload();
      if (
        !identity?.email_verified ||
        identity.email?.toLowerCase() !== sender.toLowerCase()
      )
        throw new Error("Wrong sender account");
      await save(tokens.refresh_token);
      res.end(
        "Gmail authorization saved. You can close this tab and return to the terminal.",
      );
      finish(true);
    } catch {
      res
        .writeHead(400)
        .end(
          "Authorization failed. Use the configured Gmail account and grant send permission, then rerun the helper.",
        );
      finish(false);
    }
  };
}

async function main() {
  const root = fileURLToPath(new URL("../", import.meta.url));
  dotenv.config({ path: resolve(root, "apps/backend/.env"), quiet: true });
  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  const sender = process.env.GMAIL_FROM?.trim();
  if (
    !clientId ||
    !clientSecret ||
    !sender ||
    !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(sender)
  )
    throw new Error(
      "Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_FROM (plain email address) in apps/backend/.env first.",
    );
  const oauth = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  const { codeVerifier, codeChallenge } =
    await oauth.generateCodeVerifierAsync();
  const state = randomBytes(32).toString("hex");
  const output = resolve(root, ".local/gmail.env");
  let timer;
  const server = createServer(
    callbackHandler({
      oauth,
      state,
      codeVerifier,
      clientId,
      sender,
      save: async (refreshToken) => {
        await mkdir(resolve(root, ".local"), { recursive: true, mode: 0o700 });
        // Exclusive creation prevents overwriting an existing authorization or following a symlink.
        await writeFile(
          output,
          `GMAIL_REFRESH_TOKEN=${refreshToken}\nGMAIL_FROM=${sender}\n`,
          { mode: 0o600, flag: "wx" },
        );
      },
      finish: (success) => {
        clearTimeout(timer);
        server.close();
        process.exitCode = success ? 0 : 1;
        console.log(
          success
            ? `Saved credentials to ${output}. Copy them privately to Render; do not commit or share this file.`
            : "Authorization failed. Check the account, permissions and whether .local/gmail.env already exists. No credentials were printed.",
        );
      },
    }),
  );
  server.on("error", () => {
    clearTimeout(timer);
    console.error(
      "Cannot start local callback listener on 127.0.0.1:53682. Close any existing helper and retry.",
    );
    process.exitCode = 1;
  });
  server.listen(53682, "127.0.0.1", () => {
    console.log(
      `In Google Cloud, add this authorized redirect URI to your Web application OAuth client: ${redirectUri}`,
    );
    console.log(
      "Open this URL in a browser on this computer and authorize the configured Gmail account:",
    );
    console.log(
      oauth.generateAuthUrl({
        access_type: "offline",
        prompt: "consent",
        scope: [sendScope, "openid", "email"],
        login_hint: sender,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      }),
    );
    timer = setTimeout(
      () => {
        console.error("Authorization timed out. Run the helper again.");
        server.close();
        process.exitCode = 1;
      },
      5 * 60 * 1000,
    );
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    // Only local configuration errors reach here, not Google responses.
    console.error(error.message);
    process.exitCode = 1;
  });
}
