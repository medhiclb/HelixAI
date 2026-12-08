import test from "node:test";
import assert from "node:assert/strict";
import { encrypt } from "../lib/server.mjs";
import { googleOffline, googleOfflineReady } from "../lib/google-offline.mjs";

const user = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com" };
const cookieName = "__Host-helix-offline-gmail";

function response() {
  const res = { headers: {}, body: null };
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value; };
  res.json = value => { res.body = value; return res; };
  return res;
}

function request(body, headers = { "x-requested-with": "HelixCRM" }) {
  return { body, headers };
}

function withEnv(t, values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("Google durable : en-tête exigé, rien sans configuration serveur", async t => {
  withEnv(t, { CRM_GOOGLE_LOGIN_CLIENT_ID: "client", CRM_GOOGLE_LOGIN_CLIENT_SECRET: undefined,
    TOKEN_ENCRYPTION_KEY: undefined });
  t.mock.method(globalThis, "fetch", async () => assert.fail("Aucun appel à Google sans configuration."));
  await assert.rejects(googleOffline(request({ service: "gmail", action: "google_offline_refresh" }, {}),
    response(), user), /Requête refusée/);
  await assert.rejects(googleOffline(request({ service: "autre", action: "google_offline_refresh" }),
    response(), user), /Service Google inconnu/);
  assert.equal(googleOfflineReady(), false);
  const res = response();
  await googleOffline(request({ service: "gmail", action: "google_offline_exchange", code: "x" }), res, user);
  assert.deepEqual(res.body, { credential: null });
  assert.equal(res.headers["set-cookie"], undefined);
});

test("Google durable : le cookie ne sert qu’à son utilisateur et à son service", async t => {
  withEnv(t, { CRM_GOOGLE_LOGIN_CLIENT_ID: "client", CRM_GOOGLE_LOGIN_CLIENT_SECRET: "secret",
    TOKEN_ENCRYPTION_KEY: "a".repeat(64) });
  assert.equal(googleOfflineReady(), true);
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    sent.push(Object.fromEntries(options.body));
    return Response.json({ access_token: "access", expires_in: 3600,
      scope: "https://www.googleapis.com/auth/gmail.readonly" });
  });
  const refresh = async (stored, owner = user) => {
    const req = request({ service: "gmail", action: "google_offline_refresh" });
    req.headers.cookie = cookieName + "=" + stored;
    const res = response();
    await googleOffline(req, res, owner);
    return res.body.credential;
  };

  const other = encrypt({ userId: "22222222-2222-4222-8222-222222222222", service: "gmail", refreshToken: "r" });
  assert.equal(await refresh(other), null);
  const drive = encrypt({ userId: user.id, service: "drive", refreshToken: "r" });
  assert.equal(await refresh(drive), null);
  assert.equal(await refresh("illisible"), null);
  assert.equal(sent.length, 0);

  const own = encrypt({ userId: user.id, service: "gmail", refreshToken: "r" });
  const credential = await refresh(own);
  assert.equal(credential.userId, user.id);
  assert.equal(credential.token, "access");
  assert.ok(credential.expiresAt > Date.now());
  assert.equal(sent.length, 1);
  assert.equal(sent[0].grant_type, "refresh_token");
  assert.equal(sent[0].refresh_token, "r");
});
