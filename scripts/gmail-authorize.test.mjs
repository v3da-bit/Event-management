import { test } from "node:test";
import assert from "node:assert/strict";
import { callbackHandler } from "./gmail-authorize.mjs";

function fixture({
  email = "sender@gmail.com",
  scope = "https://www.googleapis.com/auth/gmail.send",
  refresh = "secret-token",
} = {}) {
  const saved = [];
  const finished = [];
  const exchanged = [];
  const handler = callbackHandler({
    state: "expected-state",
    codeVerifier: "pkce-secret",
    clientId: "client-id",
    sender: "sender@gmail.com",
    oauth: {
      getToken: async (args) => {
        exchanged.push(args);
        return {
          tokens: { refresh_token: refresh, id_token: "identity", scope },
        };
      },
      verifyIdToken: async (args) => {
        assert.deepEqual(args, { idToken: "identity", audience: "client-id" });
        return { getPayload: () => ({ email, email_verified: true }) };
      },
    },
    save: async (token) => saved.push(token),
    finish: (ok) => finished.push(ok),
  });
  const request = async (query = "state=expected-state&code=auth-code") => {
    const res = {
      status: 200,
      body: "",
      setHeader() {},
      writeHead(status) {
        this.status = status;
        return this;
      },
      end(body) {
        this.body = body;
      },
    };
    await handler({ method: "GET", url: `/oauth2/callback?${query}` }, res);
    assert.ok(!res.body.includes("secret-token"));
    return res;
  };
  return { saved, finished, exchanged, request };
}

test("rejects wrong state before exchanging authorization code", async () => {
  const f = fixture();
  assert.equal((await f.request("state=wrong&code=auth-code")).status, 400);
  assert.equal(f.exchanged.length, 0);
  assert.equal(f.saved.length, 0);
});
test("uses PKCE, verifies sender identity and only saves once", async () => {
  const f = fixture();
  assert.equal((await f.request()).status, 200);
  assert.deepEqual(f.exchanged, [
    { code: "auth-code", codeVerifier: "pkce-secret" },
  ]);
  assert.deepEqual(f.saved, ["secret-token"]);
  assert.equal((await f.request()).status, 400);
  assert.equal(f.saved.length, 1);
});
for (const [label, values] of [
  ["wrong account", { email: "other@gmail.com" }],
  ["missing send scope", { scope: "openid email" }],
  ["missing refresh token", { refresh: "" }],
])
  test(`rejects ${label}`, async () => {
    const f = fixture(values);
    assert.equal((await f.request()).status, 400);
    assert.deepEqual(f.saved, []);
    assert.deepEqual(f.finished, [false]);
  });
test("handles denied consent without exchanging a token", async () => {
  const f = fixture();
  assert.equal(
    (await f.request("state=expected-state&error=access_denied")).status,
    400,
  );
  assert.deepEqual(f.exchanged, []);
  assert.deepEqual(f.finished, [false]);
});
