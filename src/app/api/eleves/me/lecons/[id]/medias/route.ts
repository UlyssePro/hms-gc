import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const token = _req.headers
      .get("cookie")
      ?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const { id } = await params;

    const rows = await prisma.leconMedia.findMany({
      where: { leconId: id },
      orderBy: { createdAt: "asc" },
      select: { mediaSrc: true, mediaTitle: true, mediaType: true },
    });

    return NextResponse.json({
      medias: rows.map((r) => ({
        src: r.mediaSrc,
        title: r.mediaTitle,
        type: r.mediaType,
      })),
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/lecons/[id]/medias :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des médias." },
      { status: 500 },
    );
  }
}
