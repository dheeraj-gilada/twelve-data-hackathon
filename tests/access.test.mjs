import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { accessControl } from "../server/access.mjs";
test("hosted live requires a private session and revokes open feeds on logout", async () => {
  const origin = "https://example.org";
  assert.equal(accessControl(origin).configured, false);
  const code = randomBytes(24).toString("hex");
  const access = accessControl(
    origin,
    createHash("sha256").update(code).digest("hex"),
  );
  let cookie;
  const response = {
    setHeader(name, value) {
      if (name === "Set-Cookie") cookie = value;
    },
  };
  const request = (value, source = origin) =>
    Object.assign(Readable.from([value]), {
      headers: { origin: source, "content-type": "text/plain" },
      method: "POST",
    });
  assert.equal(access.authenticate(request("")), false);
  assert.equal(
    await access.login(request(code, "https://untrusted.example"), response),
    403,
  );
  assert.equal(await access.login(request("wrong"), response), 401);
  assert.equal(await access.login(request(code), response), 204);
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  const req = {
    headers: { cookie: cookie.split(";")[0], origin },
    method: "DELETE",
  };
  assert.equal(access.authenticate(req), true);
  let closed = false;
  const peer = new EventEmitter();
  peer.close = () => {
    closed = true;
  };
  access.attach(req, peer);
  assert.equal(await access.login(req, response), 204);
  assert.equal(closed, true);
  assert.equal(access.authenticate(req), false);
});
