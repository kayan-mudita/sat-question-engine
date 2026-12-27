import { editorSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { listSpecPacks, loadSpecPack } from "@/lib/specpack";

export async function GET(req: NextRequest) {
  if(!await editorSession())return Response.json({error:"Private engine"},{status:403});
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const sp = loadSpecPack(id);
    if (!sp) return NextResponse.json({ error: `unknown subsection '${id}'` }, { status: 404 });
    // Lightweight detail for the generate UI's attribute filters (item-type chips).
    return NextResponse.json({
      id: sp.meta.id,
      subsection: sp.meta.subsection,
      domain: sp.meta.domain,
      type_tags: sp.type_taxonomy.map((t) => ({ tag: t.tag, definition: t.definition })),
    });
  }
  return NextResponse.json({ specs: listSpecPacks() });
}
