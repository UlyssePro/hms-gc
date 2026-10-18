import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { assurerSemainesEdt } from "@/lib/edt-semaines";
import { cookies } from "next/headers";
import { getEdtActor } from "@/lib/enseignant-auth";

function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function POST(req: NextRequest) {
  try {
    const token = (await cookies()).get("auth_session")?.value;
    const result = await getCurrentUser(token);
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || (role !== "admin" && role !== "prof")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const cibleId = String(body.edtSemaineId ?? "").trim();
    if (!cibleId) {
      return NextResponse.json(
        { error: "La semaine cible est requise." },
        { status: 400 },
      );
    }

    const semaines = await assurerSemainesEdt();
    const cibleRef = semaines.find((s) => s.id === cibleId);
    const referenceRef = semaines.find((s) => s.reference);
    if (!cibleRef || !referenceRef) {
      return NextResponse.json(
        { error: "La semaine cible ou la grille de référence est introuvable." },
        { status: 404 },
      );
    }

    const edtActor = await getEdtActor();
    const currentEnseignantId = edtActor?.enseignantId ?? null;

    const [cible, reference] = await Promise.all([
      prisma.edtSemaine.findUnique({
        where: { id: cibleRef.id },
        include: { session: { select: { id: true, label: true } } },
      }),
      prisma.edtSemaine.findUnique({
        where: { id: referenceRef.id },
      }),
    ]);

    if (!cible || !reference) {
      return NextResponse.json(
        { error: "La semaine cible ou la session est introuvable." },
        { status: 404 },
      );
    }

    const primitives = await prisma.edtPrimitif.findMany({
      where: { edtSemaineId: reference.id },
      include: {
        classe: { select: { id: true, label: true } },
        matiere: { select: { id: true, label: true } },
        enseignant: { select: { id: true, nom: true, prenom: true } },
        lieuEcole: { select: { id: true, label: true } },
      },
      orderBy: [{ jour: "asc" }, { position: "asc" }],
    });

    if (!primitives.length) {
      return NextResponse.json({
        ok: true,
        importees: 0,
        ignorees: 0,
        primitives: 0,
        existantes: 0,
        source: { debut: reference.debut.toISOString(), fin: reference.fin.toISOString() },
        cible: { numero: cible.numero, debut: cible.debut.toISOString(), fin: cible.fin.toISOString() },
        message: "Aucune donnée EDT primitif pour la semaine de référence.",
      });
    }

    const existantes = await prisma.grilleEmploiTemps.findMany({
      where: { edtSemaineId: cible.id },
      select: {
        id: true,
        date: true,
        jour: true,
        position: true,
        enseignantId: true,
      },
      orderBy: [{ jour: "asc" }, { position: "asc" }],
    });

    const parCle = new Map<string, (typeof existantes)[number]>();
    for (const ligne of existantes) {
      const key = `${ligne.jour}-${ligne.position}-${ligne.enseignantId}`;
      parCle.set(key, ligne);
    }

    const operations = [];
    let importees = 0;
    let ignorees = 0;

    for (const item of primitives) {
      const date = new Date(cible.debut);
      date.setDate(date.getDate() + item.jour - 1);
      const annee = String(date.getFullYear());

      const enseignantId = item.enseignant?.id ?? currentEnseignantId ?? null;
      const matiereId = item.matiereId ?? null;
      const horaireId = item.horaireId ?? null;

      if (!item.classeId || !enseignantId) {
        ignorees++;
        continue;
      }

      const cle = `${item.jour}-${item.position}-${enseignantId}`;
      const existante = parCle.get(cle);

      const createData = {
        edtSemaineId: cible.id,
        jour: item.jour,
        position: item.position,
        classeId: item.classeId,
        matiereId: matiereId,
        enseignantId: enseignantId,
        lieuId: item.lieuId,
        horaireId: horaireId,
        annee: annee,
        date: date,
        task: null,
        statut: "NON_FAIT" as const,
      };

      if (existante) {
        operations.push(
          prisma.grilleEmploiTemps.update({
            where: { id: existante.id },
            data: createData,
          }),
        );
        importees++;
      } else {
        operations.push(
          prisma.grilleEmploiTemps.create({
            data: createData,
          }),
        );
        importees++;
      }
    }

    await prisma.$transaction(operations, { timeout: 120_000 });

    return NextResponse.json({
      ok: true,
      importees,
      ignorees,
      primitives: primitives.length,
      existantes: existantes.length,
      source: { debut: reference.debut.toISOString(), fin: reference.fin.toISOString() },
      cible: { numero: cible.numero, debut: cible.debut.toISOString(), fin: cible.fin.toISOString() },
    });
  } catch (error) {
    console.error("Erreur POST edt/reference/import :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'importation de l'EDT primitif." },
      { status: 500 },
    );
  }
}
