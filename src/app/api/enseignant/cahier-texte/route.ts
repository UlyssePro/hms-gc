import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers.get("cookie")?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json([]);
  } catch (error) {
    console.error("Erreur GET /api/enseignant/cahier-texte :", error);
    return NextResponse.json({ error: "Erreur lors du chargement du cahier de texte." }, { status: 500 });
  }
}

export async function POST(_req: NextRequest) {
  return NextResponse.json({ error: "Cahier de texte supprimé." }, { status: 410 });
}
