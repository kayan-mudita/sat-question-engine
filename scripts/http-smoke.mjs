import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import assert from "node:assert/strict";
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  env: { ...process.env, AUTH_SECRET: randomBytes(32).toString("hex"), ACCESS_CODES: "local-smoke:smoke:teacher:owner:100", OPENROUTER_API_KEY: "", STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "" },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
server.stdout.on("data", (d) => { logs += d; });
server.stderr.on("data", (d) => { logs += d; });
const origin = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${origin}/api/health`)).ok) { ready = true; break; } } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "production server did not start");
  assert.equal((await fetch(`${origin}/api/banks`)).status, 401);
  assert.equal((await fetch(`${origin}/signup`)).status, 200);
  assert.equal((await fetch(`${origin}/api/quiz?bank=bank-1&token=invalid`)).status, 401);
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", body: new URLSearchParams({ code: "local-smoke" }), redirect: "manual" });
  assert.equal(login.status, 303);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "missing session cookie");
  const specs = await fetch(`${origin}/api/specs`, { headers: { cookie } });
  assert.equal(specs.status, 200); assert.equal((await specs.json()).specs.length, 29);
  const generation = await fetch(`${origin}/api/generate`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ subsection_id: "alg-linear-eq-one-var", count: 1 }) });
  assert.equal(generation.status, 503, "missing provider must not appear as successful generation");
  const logout = await fetch(`${origin}/api/auth/logout`, { method: "POST", headers: { cookie }, redirect: "manual" });
  assert.equal(logout.status, 303);
  console.log("Production HTTP smoke: 7 checks passed; no external writes or provider calls");
} catch (error) {
  console.error(error.message);
  console.error(logs.slice(-1500));
  process.exitCode = 1;
} finally { server.kill("SIGTERM"); }
