import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const entity = String(body.entity ?? "").trim();

    if (entity === "periodes") {
      const programmeClasseId = String(body.programmeClasseId ?? "").trim();
      const code = String(body.code ?? "").trim();
      const nom = String(body.nom ?? "").trim();
      if (!programmeClasseId || !code || !nom)
        return bad("La classe, le code et le nom sont requis.");
      const dup = await prisma.periode.findUnique({
        where: { programmeClasseId_code: { programmeClasseId, code } },
      });
      if (dup)
        return NextResponse.json(
          { error: `La période « ${code} » existe déjà pour cette classe.` },
          { status: 409 },
        );
      const periode = await prisma.periode.create({
        data: {
          code,
          nom,
          dates: String(body.dates ?? ""),
          orientation: String(body.orientation ?? ""),
          programmeClasseId,
        },
      });
      return NextResponse.json(periode, { status: 201 });
    }

    if (entity === "exercices") {
      const titre = String(body.titre ?? "").trim();
      const categorie = String(body.categorie ?? "").trim();
      const niveau = String(body.niveau ?? "").trim();
      const reponse = String(body.reponse ?? "").trim();
      const classeTypeId = body.classeTypeId ? String(body.classeTypeId) : "";
      const ordre = Number(body.ordre ?? 0);
      if (!titre || !categorie || !niveau || !classeTypeId)
        return bad("Le titre, la catégorie, le niveau et la classe sont requis.");
      const exercice = await prisma.exercice.create({
        data: {
          id: crypto.randomUUID(),
          titre,
          categorie,
          niveau,
          reponse,
          classeTypeId,
          ordre,
        },
      });
      return NextResponse.json(exercice, { status: 201 });
    }

    return bad("Entité inconnue.");
  } catch (error) {
    console.error("Erreur POST curriculum:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création." },
      { status: 500 },
    );
  }
}
