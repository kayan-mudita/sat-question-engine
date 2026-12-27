import { redirect } from "next/navigation";
import { editorSession } from "@/lib/auth";
import { Gate } from "@/components/Brand";
export default async function EngineLogin(){
  if(await editorSession())redirect("/dashboard");
  return <Gate><form className="narrow paper stack" action="/api/auth/login" method="post">
    <div className="eyebrow">Private · Editor access</div><h1>Question engine</h1>
    <label>Editor code<input name="code" type="password" autoComplete="current-password" required/></label>
    <button className="btn">Open engine</button></form></Gate>;
}
