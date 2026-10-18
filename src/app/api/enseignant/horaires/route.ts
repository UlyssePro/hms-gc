import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const cookieStore = req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const saisonId = searchParams.get("saisonId");

    const where: Record<string, unknown> = {};
    if (saisonId) {
      where.saisonId = saisonId;
    }

    const horaires = await prisma.horaire.findMany({
      where,
      orderBy: { position: "asc" },
      select: {
        id: true,
        saisonId: true,
        position: true,
        debut: true,
        fin: true,
        type: true,
        section: true,
      },
    });

    return NextResponse.json({ horaires });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/horaires :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des horaires." }, { status: 500 });
  }
}
