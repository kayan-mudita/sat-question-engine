import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { BlobsServer } from "@netlify/blobs/server";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const directory = await mkdtemp(join(tmpdir(),"setwise-smoke-"));
const token = randomBytes(32).toString("hex");
const blobs = new BlobsServer({directory,token});
const edgeURL = "http://localhost:" + (await blobs.start()).port;
const NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({edgeURL,uncachedEdgeURL:edgeURL,siteID:"smoke",token})).toString("base64");
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  env: { ...process.env, NETLIFY_BLOBS_CONTEXT, RESEND_API_KEY:"", AUTH_FROM_EMAIL:"", AUTH_SECRET: randomBytes(32).toString("hex"), ENGINE_OWNER:"teacher", ACCESS_CODES: "local-smoke:smoke:teacher:owner:100,local-learner:class:student:member:100", OPENROUTER_API_KEY: "", STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "" },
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
  assert.match(await (await fetch(origin)).text(),/SAT practice/);
  assert.equal((await fetch(origin+"/plans",{redirect:"manual"})).status,307);
  assert.equal((await fetch(origin+"/api/stripe/checkout",{method:"POST",headers:{origin}})).status,401);
  const login = await fetch(`${origin}/api/auth/login`, { method: "POST", body: new URLSearchParams({ code: "local-smoke" }), redirect: "manual" });
  assert.equal(login.status, 303);
  const sessionCookie = response=>response.headers.getSetCookie().find(c=>c.startsWith("sat_session="))?.split(";")[0];
  const cookie = sessionCookie(login);
  assert.ok(cookie, "missing session cookie");
  const specs = await fetch(`${origin}/api/specs`, { headers: { cookie } });
  assert.equal(specs.status, 200); assert.equal((await specs.json()).specs.length, 29);
  const generation = await fetch(`${origin}/api/generate`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ subsection_id: "alg-linear-eq-one-var", count: 1 }) });
  assert.equal(generation.status, 503, "missing provider must not appear as successful generation");
  const send=(path,data,withSession=true,method="POST")=>fetch(origin+path,{method,body:JSON.stringify(data),headers:{origin,"content-type":"application/json",...(withSession?{cookie}:{})}});
  const skill = "alg-linear-eq-one-var";
  const profile = await send("/api/profile",{name:"Tutor",skill,delivery:"quiz"},true,"PUT");
  assert.equal(profile.status,200);
  assert.match(await (await fetch(origin+"/dashboard",{headers:{cookie}})).text(),/Welcome, Tutor/);
  const item={item_id:"q1",type_tag:"solve-basic",subsection_id:skill,tier:"Medium",format:"MC",stem:"What value of $x$ satisfies $x+1=3$?",options:{A:"1",B:"2",C:"3",D:"4"},key:"B"};
  const saved=await send("/api/banks",{name:"First set",items:[item],subsection_id:skill});
  const {id}=await saved.json();
  assert.ok(id);
  const list=await (await fetch(origin+"/api/banks",{headers:{cookie}})).json();
  assert.equal(list.banks[0].id,id);
  const share=await (await send("/api/assignments",{bank_id:id})).json();
  const url=new URL(share.url,origin);
  const query=url.search;
  const quiz=await (await fetch(origin+"/api/quiz"+query)).json();
  assert.equal(quiz.bank.items[0].key,undefined);
  const answers=await send("/api/attempts",{token:url.searchParams.get("token"),student:"Learner",bank_id:id,answers:{q1:"B"}},false);
  assert.equal((await answers.json()).correct,1);
  const results=await (await fetch(origin+"/api/analytics",{headers:{cookie}})).json();
  assert.equal(results.recent[0].student,"Learner");
  assert.equal(results.overall.accuracy,100);
  const catalogPath=origin+"/api/catalog?bank="+id;
  const {revision}=await (await fetch(catalogPath,{headers:{cookie}})).json();
  assert.equal((await send("/api/catalog",{bank:id,id:"q1",tier:"Medium",revision})).status,200);
  const csv=await (await fetch(catalogPath+"&download=1",{headers:{cookie}})).text();
  assert.equal((await send("/api/catalog",{csv})).status,200);
  const learner=sessionCookie(await fetch(origin+"/api/auth/login",{method:"POST",body:new URLSearchParams({code:"local-learner"}),redirect:"manual"}));
  assert.ok(learner);
  const headers={cookie:learner,origin,"content-type":"application/json"};
  assert.equal((await fetch(catalogPath,{headers})).status,403);
  assert.equal((await fetch(origin+"/api/banks",{headers})).status,401);
  assert.equal((await fetch(origin+"/api/exams",{headers:{cookie}})).status,401);
  const exams=body=>fetch(origin+"/api/exams",{headers,method:"POST",body:JSON.stringify(body)}).then(r=>r.json());
  const {id:exam}=await exams({mode:"drill",skill,count:1,tier:"Medium"});
  assert.ok(exam);
  const data=await (await fetch(origin+"/api/exams?id="+exam,{headers})).json();
  assert.equal(data.active.questions[0].key,undefined);
  assert.equal(data.active.questions[0].stem,item.stem);
  const response={...data.active.responses[0],answer:"B"};
  const changed=await exams({id:exam,module:1,version:0,index:0,response});
  assert.equal(changed.active.responses[0].answer,"B");
  const report=await exams({id:exam,module:1,version:changed.version,finish:true});
  assert.equal(report.results[0].correct,1);
  const logout = await fetch(`${origin}/api/auth/logout`, { method: "POST", headers: { cookie }, redirect: "manual" });
  assert.equal(logout.status, 303);
  console.log("Production HTTP smoke: customer journey passed with local blobs and no provider calls");
} catch (error) {
  console.error(error.message);
  console.error(logs.slice(-1500));
  process.exitCode = 1;
} finally { server.kill("SIGTERM"); await blobs.stop(); await rm(directory,{recursive:true,force:true}); }
