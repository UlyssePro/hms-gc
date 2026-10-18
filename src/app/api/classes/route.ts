import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";

// Liste des classes (sections) avec leur ClasseType
export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    const scope = req.nextUrl.searchParams.get("scope");
    if (scope === "mine" && (!actor || actor.role !== "prof")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    const classes = await prisma.classe.findMany({
      where: scope === "all" ? undefined : actor?.enseignantId
        ? { grillesEmploiTemps: { some: { enseignantId: actor.enseignantId } } }
        : undefined,
      select: {
        id: true,
        label: true,
        classeTypeId: true,
        classeType: { select: { id: true, label: true } },
      },
      orderBy: { label: "asc" },
    });

    return NextResponse.json(classes);
  } catch (error) {
    console.error("Classes error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Création d'une section (Classe)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const label = String(body.label ?? "")
      .trim()
      .toUpperCase();
    if (!label) {
      return NextResponse.json(
        { error: "Le nom de la section est requis." },
        { status: 400 },
      );
    }

    const classeTypeId = body.classeTypeId || null;
    if (classeTypeId) {
      const ct = await prisma.classeType.findUnique({
        where: { id: classeTypeId },
        select: { id: true },
      });
      if (!ct) {
        return NextResponse.json(
          { error: "Classe introuvable." },
          { status: 400 },
        );
      }
    }

    const classe = await prisma.classe.create({
      data: { label, classeTypeId },
      select: {
        id: true,
        label: true,
        classeType: { select: { label: true } },
      },
    });
    return NextResponse.json(classe, { status: 201 });
  } catch (error) {
    console.error("Classes POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
