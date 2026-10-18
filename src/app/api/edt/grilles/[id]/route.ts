import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import {
  GRILLE_SELECT,
  positionInexploitable,
  verifierCreneauLibre,
} from "@/lib/edt-queries";
import { assurerSemainesEdt } from "@/lib/edt-semaines";

type Ctx = { params: Promise<{ id: string }> };

const STATUTS = ["NON_FAIT", "FAIT", "VERROUILLE"] as const;

async function autoriserModification(enseignantId: string): Promise<boolean> {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);
  if (!result) return false;

  const role = normalizeRole(result.user.role);
  if (role === "admin") return true;
  if (role !== "prof") return false;

  const nomCompte = result.user.name.trim().toLowerCase();
  const profils = await prisma.enseignant.findMany({
    select: { id: true, nom: true, prenom: true },
  });
  const profil = profils.find(
    (item) => `${item.prenom} ${item.nom}`.trim().toLowerCase() === nomCompte,
  );
  return profil?.id === enseignantId;
}

// PATCH /api/edt/grilles/:id — déplacer ou modifier un cours
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existante = await prisma.grilleEmploiTemps.findUnique({
      where: { id },
    });
    if (!existante) {
      return NextResponse.json(
        { error: "Cours introuvable." },
        { status: 404 },
      );
    }
    if (!(await autoriserModification(existante.enseignantId))) {
      return NextResponse.json({ error: "Vous ne pouvez modifier que vos propres cours." }, { status: 403 });
    }

    // Une ligne verrouillée ne peut être modifiée que pour changer son statut,
    // sauf si on la déverrouille en changeant la situation.
    const verrouillee = existante.statut === "VERROUILLE";
    const enCoursDeDeVerrouillage =
      body.statut !== undefined && body.statut !== "VERROUILLE";
    const champsHorsStatut = Object.keys(body).filter((k) => k !== "statut");
    if (verrouillee && !enCoursDeDeVerrouillage && champsHorsStatut.length > 0) {
      return NextResponse.json(
        {
          error:
            "Ce cours est verrouillé. Déverrouillez-le avant de le modifier.",
        },
        { status: 409 },
      );
    }

    if (body.statut !== undefined && !STATUTS.includes(body.statut)) {
      return NextResponse.json(
        { error: `Statut invalide : ${STATUTS.join(", ")}.` },
        { status: 400 },
      );
    }

    // Valeurs fusionnées : un champ absent conserve sa valeur actuelle.
    const jour = body.jour !== undefined ? Number(body.jour) : existante.jour;
    const position =
      body.position !== undefined ? Number(body.position) : existante.position;
    const classeId =
      body.classeId !== undefined
        ? String(body.classeId).trim()
        : existante.classeId;
    const enseignantId =
      body.enseignantId !== undefined
        ? String(body.enseignantId).trim()
        : existante.enseignantId;
    const matiereId =
      body.matiereId !== undefined
        ? String(body.matiereId).trim()
        : (existante.matiereId ?? "");
    const lieuId =
      body.lieuId !== undefined
        ? String(body.lieuId).trim()
        : (existante.lieuId ?? "");
    const edtSemaineId =
      body.edtSemaineId !== undefined
        ? String(body.edtSemaineId).trim()
        : (existante.edtSemaineId ?? "");
    const semaines = await assurerSemainesEdt();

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
      saufId: id,
    });
    if (conflits.length > 0) {
      return NextResponse.json(
        { error: conflits[0], conflits, avertissements },
        { status: 409 },
      );
    }

    const data: Record<string, unknown> = {
      edtSemaineId,
      jour,
      position,
      classeId,
      enseignantId,
      matiereId,
      lieuId: lieuId || null,
    };
    if (body.task !== undefined) {
      const raw = String(body.task).trim();
      if (raw === "") {
        data.task = null;
      } else {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            data.task = raw;
          } else {
            data.task = raw;
          }
        } catch {
          data.task = raw;
        }
      }
    }
    if (body.statut !== undefined) data.statut = body.statut;
    if (body.date !== undefined) {
      const raw = String(body.date).trim();
      data.date = raw ? new Date(raw) : null;
    }
    if (body.annee !== undefined) {
      const raw = String(body.annee).trim();
      data.annee = raw || null;
    }
    if (body.horaireId !== undefined) {
      const raw = String(body.horaireId).trim();
      data.horaireId = raw || null;
    }

    const ligne = await prisma.grilleEmploiTemps.update({
      where: { id },
      data,
      select: GRILLE_SELECT,
    });

    return NextResponse.json({ ...ligne, avertissements });
  } catch (error) {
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
    console.error("Erreur PATCH grille :", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour du cours." },
      { status: 500 },
    );
  }
}

// DELETE /api/edt/grilles/:id — retire le cours et ses publications élèves
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const existante = await prisma.grilleEmploiTemps.findUnique({
      where: { id },
      include: { _count: { select: { emploiDuTempsEleves: true } } },
    });
    if (!existante) {
      return NextResponse.json(
        { error: "Cours introuvable." },
        { status: 404 },
      );
    }
    if (!(await autoriserModification(existante.enseignantId))) {
      return NextResponse.json({ error: "Vous ne pouvez supprimer que vos propres cours." }, { status: 403 });
    }
    if (existante.statut === "VERROUILLE") {
      return NextResponse.json(
        {
          error:
            "Ce cours est verrouillé. Déverrouillez-le avant de le supprimer.",
        },
        { status: 409 },
      );
    }

    // Les lignes élèves publiées depuis cette grille sont retirées avec elle.
    await prisma.$transaction([
      prisma.emploiDuTempsEleve.deleteMany({ where: { sourceGrilleId: id } }),
      prisma.grilleEmploiTemps.delete({ where: { id } }),
    ]);

    return NextResponse.json({
      ok: true,
      publicationsRetirees: existante._count.emploiDuTempsEleves,
    });
  } catch (error) {
    console.error("Erreur DELETE grille :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression du cours." },
      { status: 500 },
    );
  }
}
