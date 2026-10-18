import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  GRILLE_SELECT,
  positionInexploitable,
  verifierCreneauLibre,
} from "@/lib/edt-queries";
import { assurerSemainesEdt } from "@/lib/edt-semaines";

/**
 * POST /api/edt/grilles — placer un cours dans la grille.
 *
 * Une ligne est identifiée par (classeId, jour, position) : la grille est
 * commune aux deux saisons, ce sont les créneaux horaires qui donnent les
 * heures selon la saison active.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const jour = Number(body.jour);
    const position = Number(body.position);
    const classeId = String(body.classeId ?? "").trim();
    const enseignantId = String(body.enseignantId ?? "").trim();
    const matiereId = String(body.matiereId ?? "").trim();
    const lieuId = String(body.lieuId ?? "").trim();
    let task: string | null = null;
    if (body.task !== undefined && body.task !== null) {
      const raw = String(body.task).trim();
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            task = raw;
          } else {
            task = raw;
          }
        } catch {
          task = raw;
        }
      }
    }
    const semaines = await assurerSemainesEdt();
    const edtSemaineId = String(body.edtSemaineId ?? "").trim() || semaines.find((s) => s.reference)?.id;

    if (!Number.isInteger(jour) || jour < 1 || jour > 6) {
      return NextResponse.json(
        { error: "Le jour doit être compris entre 1 (lundi) et 6 (samedi)." },
        { status: 400 },
      );
    }
    if (!Number.isInteger(position) || position < 1) {
      return NextResponse.json(
        { error: "La position doit être un entier supérieur ou égal à 1." },
        { status: 400 },
      );
    }
    if (!classeId || !enseignantId || !matiereId || !edtSemaineId) {
      return NextResponse.json(
        { error: "La semaine EDT, la classe, l'enseignant et la matière sont requis." },
        { status: 400 },
      );
    }

    const [classe, enseignant, matiere] = await Promise.all([
      prisma.classe.findUnique({ where: { id: classeId }, select: { label: true } }),
      prisma.enseignant.findUnique({
        where: { id: enseignantId },
        select: { nom: true, prenom: true },
      }),
      prisma.matiere.findUnique({ where: { id: matiereId }, select: { label: true } }),
    ]);
    if (!classe) {
      return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
    }
    if (!enseignant) {
      return NextResponse.json({ error: "Enseignant introuvable." }, { status: 404 });
    }
    if (!matiere) {
      return NextResponse.json({ error: "Matière introuvable." }, { status: 404 });
    }

    if (lieuId) {
      const lieu = await prisma.lieuEcole.findUnique({
        where: { id: lieuId },
        select: { id: true },
      });
      if (!lieu) {
        return NextResponse.json({ error: "Salle introuvable." }, { status: 404 });
      }
    }

    const inexploitable = await positionInexploitable(position);
    if (inexploitable) {
      return NextResponse.json({ error: inexploitable }, { status: 400 });
    }

    const { conflits, avertissements } = await verifierCreneauLibre({
      edtSemaineId,
      jour,
      position,
      classeId,
      enseignantId,
      lieuId: lieuId || null,
    });
    if (conflits.length > 0) {
      return NextResponse.json(
        { error: conflits[0], conflits, avertissements },
        { status: 409 },
      );
    }

    const ligne = await prisma.grilleEmploiTemps.create({
      data: {
        edtSemaineId,
        jour,
        position,
        classeId,
        enseignantId,
        matiereId,
        lieuId: lieuId || null,
        task: task || null,
        statut: "NON_FAIT",
      },
      select: GRILLE_SELECT,
    });

    return NextResponse.json(
      { ...ligne, avertissements },
      { status: 201 },
    );
  } catch (error) {
    // P2002 = violation de contrainte unique (classe ou enseignant déjà placé).
    const code = (error as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Ce créneau est déjà occupé : une classe ou un enseignant ne peut pas être à deux endroits au même moment.",
        },
        { status: 409 },
      );
    }
    console.error("Erreur POST grilles :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'ajout du cours." },
      { status: 500 },
    );
  }
}
