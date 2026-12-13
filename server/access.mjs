import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const lifetime = 8 * 60 * 60;
const cookieName = "__Host-minute-session";

export function accessControl(origin, digest) {
  const sessions = new Map();
  const expected = Buffer.from(digest ?? "", "hex");
  const required = new URL(origin).protocol === "https:" || !!digest;
  const configured = !required || expected.length === 32;
  const cookie = (token, age) =>
    cookieName +
    "=" +
    token +
    "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" +
    age;
  function session(req) {
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((part) => part.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1);
    return sessions.get(token);
  }
  function authenticate(req) {
    return !required || !!session(req);
  }
  function revoke(record) {
    if (!record) return;
    sessions.delete(record.token);
    clearTimeout(record.timer);
    for (const peer of record.connections) peer.close(4001);
  }
  function attach(req, peer) {
    if (!required) return;
    const record = session(req);
    if (!record) return peer.close(4001);
    record.connections.add(peer);
    peer.once("close", () => record.connections.delete(peer));
  }
  async function login(req, res) {
    if (req.headers.origin !== origin || !required || !configured) return 403;
    if (req.method === "DELETE") {
      revoke(session(req));
      res.setHeader("Set-Cookie", cookie("", 0));
      return 204;
    }
    if (req.method !== "POST" || req.headers["content-type"] !== "text/plain")
      return 400;
    let value = "";
    for await (const chunk of req) {
      value += chunk;
      if (value.length > 128) return 400;
    }
    if (!timingSafeEqual(createHash("sha256").update(value).digest(), expected))
      return 401;
    revoke(session(req));
    if (sessions.size >= 32) revoke(sessions.values().next().value);
    const token = randomBytes(32).toString("hex");
    const record = { token, connections: new Set() };
    record.timer = setTimeout(() => revoke(record), lifetime * 1000);
    record.timer.unref();
    sessions.set(token, record);
    res.setHeader("Set-Cookie", cookie(token, lifetime));
    return 204;
  }
  return { configured, required, authenticate, attach, login };
}
