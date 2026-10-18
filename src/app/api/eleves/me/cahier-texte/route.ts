import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers.get("cookie")?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }

    return NextResponse.json([]);
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/cahier-texte :", error);
    return NextResponse.json({ error: "Erreur lors du chargement du cahier de texte." }, { status: 500 });
  }
}
