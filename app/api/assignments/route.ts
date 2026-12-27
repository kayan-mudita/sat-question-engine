import { NextRequest } from "next/server";
import { editorSession } from "@/lib/auth";
import { getBank } from "@/lib/store";
import { quizToken } from "@/lib/quiz-access";
import { validId } from "@/lib/item-validation";
export async function POST(req: NextRequest) {
  const session = await editorSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!validId(body?.bank_id)) return Response.json({ error: "Invalid bank" }, { status: 400 });
  const bank = await getBank(session.org, body.bank_id);
  if (!bank) return Response.json({ error: "Bank not found" }, { status: 404 });
  const token = await quizToken(bank);
  return Response.json({ url: `/quiz?bank=${encodeURIComponent(bank.id)}&token=${encodeURIComponent(token)}` }, { headers: { "Cache-Control": "no-store" } });
}
