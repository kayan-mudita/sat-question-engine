import { NextRequest,NextResponse } from "next/server";
import { redeem, RosterError } from "@/lib/roster";
import { mintSession } from "@/lib/auth";
import { sameSite,cookieConfig } from "@/lib/customer";
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>null);
  const invalid=()=>NextResponse.json({error:"Ask for a new invitation. This one is invalid, expired or already used."},{status:400});
  if(!sameSite(req)||body?.accept!==true||typeof body.code!=="string"||body.code.length>220)return invalid();
  try{
    const s=await redeem(body.code);
    if(!s)return invalid();
    const res=NextResponse.json({ok:true});
    res.cookies.delete("sat_identity");
    res.cookies.set("sat_session",await mintSession(s),cookieConfig);
    return res;
  }catch(e){if(e instanceof RosterError)return invalid();throw e;}
}
