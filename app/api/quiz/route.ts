import { NextRequest } from "next/server";
import { editorSession } from "@/lib/auth";
import { getBank } from "@/lib/store";
import { readQuizToken, studentBank } from "@/lib/quiz-access";
import { studentReady, validId } from "@/lib/item-validation";
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("bank");
  if (!validId(id)) return Response.json({ error: "Invalid bank" }, { status: 400 });
  const token = req.nextUrl.searchParams.get("token");
  const grant = token ? await readQuizToken(token) : null;
  const session = token ? null : await editorSession();
  if (!grant && !session || grant && grant.bank !== id) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const bank = await getBank(grant?.org ?? session!.org, id);
  if (!bank || grant && grant.revision !== bank.created_at) return Response.json({ error: "Quiz not found or link expired" }, { status: 404 });
  // Links made before this rule existed stop working too; editors can still preview the set.
  if (grant && !bank.items.every(studentReady)) return Response.json({ error: "This quiz has questions that haven't been confirmed" }, { status: 409 });
  return Response.json({ bank: studentBank(bank) }, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
