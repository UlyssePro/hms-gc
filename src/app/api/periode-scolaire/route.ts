import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const periodes = await prisma.periodeScolaire.findMany({
      select: {
        id: true,
        code: true,
        nom: true,
        debut: true,
        fin: true,
        sessionId: true,
        ordre: true,
      },
      orderBy: [{ sessionId: "asc" }, { ordre: "asc" }],
    });

    const periodeIds = periodes.map((p) => p.id);

    const vacances = await prisma.vacanceScolaire.findMany({
      where: {
        ...(periodeIds.length > 0 ? { periodeId: { in: periodeIds } } : {}),
      },
      select: {
        id: true,
        label: true,
        debut: true,
        fin: true,
        ordre: true,
        periodeId: true,
      },
      orderBy: { ordre: "asc" },
    });

    return NextResponse.json({ periodes, vacances });
  } catch (error) {
    console.error("Erreur GET /api/periode-scolaire :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des périodes scolaires." }, { status: 500 });
  }
}
