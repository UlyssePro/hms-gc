import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const classeId = String(sp.get("classeId") ?? "").trim();
    const date = String(sp.get("date") ?? "").trim();
    const positionParam = sp.get("position");

    if (!classeId || !date) {
      return NextResponse.json(
        { error: "classeId et date sont requis." },
        { status: 400 },
      );
    }

    const where: any = { classeId, date };
    if (positionParam && !Number.isNaN(Number(positionParam))) {
      where.position = Number(positionParam);
    }

    const repartitions = await prisma.repartition.findMany({
      where,
      orderBy: { date: "asc" },
    });

    return NextResponse.json(repartitions);
  } catch (error) {
    console.error("Erreur GET /api/repartitions/for-cell :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des répartitions." },
      { status: 500 },
    );
  }
}
