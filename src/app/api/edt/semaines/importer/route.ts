import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { assurerSemainesEdt } from "@/lib/edt-semaines";
import { normalizeRole } from "@/lib/role";

export async function POST(req: NextRequest) {
  try {
    const token = (await cookies()).get("auth_session")?.value;
    const result = await getCurrentUser(token);
    const role = result ? normalizeRole(result.user.role) : null;
    if (role !== "admin" && role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const cibleId = String(body.edtSemaineId ?? "").trim();
    if (!cibleId) {
      return NextResponse.json(
        { error: "La semaine cible est requise." },
        { status: 400 },
      );
    }

    const semaines = await assurerSemainesEdt();
    const cible = semaines.find((s) => s.id === cibleId);
    const reference = semaines.find((s) => s.reference);
    if (!cible || !reference) {
      return NextResponse.json(
        { error: "La semaine cible ou la grille de référence est introuvable." },
        { status: 404 },
      );
    }
    if (cible.id === reference.id) {
      return NextResponse.json(
        { error: "La grille de référence ne peut pas être importée sur elle-même." },
        { status: 400 },
      );
    }

    const [sources, existantes] = await Promise.all([
      prisma.grilleEmploiTemps.findMany({
        where: { edtSemaineId: reference.id },
        select: {
          jour: true,
          position: true,
          task: true,
          statut: true,
          enseignantId: true,
          matiereId: true,
          classeId: true,
          lieuId: true,
        },
        orderBy: [{ jour: "asc" }, { position: "asc" }],
      }),
      prisma.grilleEmploiTemps.findMany({
        where: { edtSemaineId: cible.id },
        select: { classeId: true, jour: true, position: true, enseignantId: true },
      }),
    ]);

    const cellules = new Set(
      existantes.map((ligne) => `${ligne.classeId}|${ligne.jour}|${ligne.position}`),
    );
    const enseignants = new Set(
      existantes.map((ligne) => `${ligne.enseignantId}|${ligne.jour}|${ligne.position}`),
    );
    const conflits: string[] = [];
    const operations = [];
    let ignorees = 0;

    for (const source of sources) {
      const cellule = `${source.classeId}|${source.jour}|${source.position}`;
      const enseignant = `${source.enseignantId}|${source.jour}|${source.position}`;
      if (cellules.has(cellule) || enseignants.has(enseignant)) {
        ignorees++;
        continue;
      }
      cellules.add(cellule);
      enseignants.add(enseignant);
      operations.push(
        prisma.grilleEmploiTemps.create({
          data: {
            edtSemaineId: cible.id,
            jour: source.jour,
            position: source.position,
            task: source.task,
            statut: "NON_FAIT",
            enseignantId: source.enseignantId,
            matiereId: source.matiereId,
            classeId: source.classeId,
            lieuId: source.lieuId,
          },
        }),
      );
    }

    await prisma.$transaction(operations);
    return NextResponse.json({
      ok: true,
      importees: operations.length,
      ignorees,
      conflits,
      source: { debut: reference.debut, fin: reference.fin },
      cible: { numero: cible.numero, debut: cible.debut, fin: cible.fin },
    });
  } catch (error) {
    console.error("Erreur POST edt/semaines/importer :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'importation de la grille de référence." },
      { status: 500 },
    );
  }
}
