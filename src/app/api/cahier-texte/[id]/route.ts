import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(_req: NextRequest, _ctx: Ctx) {
  return NextResponse.json({ error: "Cahier de texte supprimé." }, { status: 410 });
}

export async function DELETE(_req: NextRequest, _ctx: Ctx) {
  return NextResponse.json({ error: "Cahier de texte supprimé." }, { status: 410 });
}
