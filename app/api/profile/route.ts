import { validTraining } from "@/lib/training";
import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { profileKey, sameSite } from "@/lib/customer";
import { store } from "@/lib/atomic-store";
import { loadSpecPack } from "@/lib/specpack";
export async function PUT(req: NextRequest) {
  const s = await getSession();
  if (!s || !sameSite(req)) return Response.json({ error: "Sign in again." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!loadSpecPack(body?.skill) || typeof body.name !== "string" || !body.name.trim() || body.name.length > 60 || !["quiz","print"].includes(body.delivery))
    return Response.json({ error: "Choose a skill and enter your name." }, { status: 400 });
  const {target,testDate,minutes,training,prep,refresher}=body;
  if((training!==undefined&&!validTraining(training,testDate))||
    (prep!==undefined&&!["new","started"].includes(prep))||(refresher!==undefined&&typeof refresher!=="boolean"))
    return Response.json({error:"Check your study days and test date."},{status:400});
  if((target!==undefined&&(!Number.isInteger(target)||target<400||target>1600||target%10))||
    (minutes!==undefined&&![10,15,20,30].includes(minutes))||
    (testDate!==undefined&&(typeof testDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(testDate)||
      !Number.isFinite(Date.parse(testDate))||new Date(testDate).toISOString().slice(0,10)!==testDate)))
    return Response.json({error:"Check your target, date and study time."},{status:400});
  await store("profiles").setJSON(profileKey(s), { name: body.name.trim(), delivery: body.delivery, skill: body.skill, target,testDate,minutes,prep,refresher,training:training&&{days:training.days,longDay:training.longDay,since:training.since},goal: ["drill","full","check"].includes(body.goal)?body.goal:undefined });
  return Response.json({ ok: true });
}
