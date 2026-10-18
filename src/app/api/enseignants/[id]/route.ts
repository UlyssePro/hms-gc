import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ id: string }> };

const ENSEIGNANT_SELECT = {
  id: true,
  nom: true,
  prenom: true,
  contact: true,
  adresse: true,
  dpservice: true,
  profSess: true,
  photo: true,
  genre: true,
  matiereId: true,
  matiere: { select: { id: true, label: true, abrev: true } },
  sessionId: true,
  session: { select: { id: true, label: true } },
} as const;

// PATCH /api/enseignants/:id — mise à jour partielle
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await prisma.enseignant.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Enseignant introuvable." },
        { status: 404 },
      );
    }

    const nom = body.nom !== undefined ? String(body.nom).trim() : undefined;
    const prenom =
      body.prenom !== undefined ? String(body.prenom).trim() : undefined;
    if (nom !== undefined && !nom) {
      return NextResponse.json({ error: "Le nom est requis." }, { status: 400 });
    }
    if (prenom !== undefined && !prenom) {
      return NextResponse.json(
        { error: "Le prénom est requis." },
        { status: 400 },
      );
    }

    const nullable = (raw: unknown) => {
      if (raw === undefined) return undefined;
      const s = String(raw).trim();
      return s === "" ? null : s;
    };

    const enseignant = await prisma.enseignant.update({
      where: { id },
      data: {
        ...(nom !== undefined && { nom }),
        ...(prenom !== undefined && { prenom }),
        ...(body.contact !== undefined && { contact: nullable(body.contact) }),
        ...(body.adresse !== undefined && { adresse: nullable(body.adresse) }),
        ...(body.dpservice !== undefined && {
          dpservice: nullable(body.dpservice),
        }),
        ...(body.profSess !== undefined && { profSess: nullable(body.profSess) }),
        ...(body.photo !== undefined && { photo: nullable(body.photo) }),
        ...(body.genre !== undefined && {
          genre: body.genre === "f" || body.genre === "m" ? body.genre : null,
        }),
        ...(body.matiereId !== undefined && {
          matiereId: nullable(body.matiereId),
        }),
        ...(body.sessionId !== undefined && {
          sessionId: nullable(body.sessionId),
        }),
      },
      select: ENSEIGNANT_SELECT,
    });
    return NextResponse.json(enseignant);
  } catch (error) {
    console.error("Erreur PATCH enseignant:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de l'enseignant." },
      { status: 500 },
    );
  }
}

// DELETE /api/enseignants/:id
// Note.profId / GrilleEmploiTemps / Repartition sont des relations optionnelles
// (onDelete: SetNull) : la suppression est donc possible sans blocage.
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const existing = await prisma.enseignant.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Enseignant introuvable." },
        { status: 404 },
      );
    }

    await prisma.enseignant.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE enseignant:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de l'enseignant." },
      { status: 500 },
    );
  }
}
