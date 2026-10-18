import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";

export async function GET(_req: NextRequest) {
  const actor = await getEdtActor();
  if (!actor) {
    return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
  }
  return NextResponse.json([]);
}

export async function POST(_req: NextRequest) {
  return NextResponse.json({ error: "Cahier de texte supprimé." }, { status: 410 });
}
