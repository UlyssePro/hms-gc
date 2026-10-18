import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import {
  JOURS_EDT,
  libellePeriode,
  saisonActiveId,
  detecterConflits,
  detecterSurcapacite,
  mapVersObjet,
  type GrilleLigne,
} from "@/lib/edt";
import { GRILLE_SELECT, effectifsParClasse } from "@/lib/edt-queries";

export async function GET(_req: NextRequest) {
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

    const email = result.user.email;
    const eleveId = email.replace(/^eleve\./, "").split("@")[0].trim();
    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true, classeId: true },
    });

    if (!eleve) {
      return NextResponse.json(
        { error: "Élève introuvable." },
        { status: 404 },
      );
    }

    const [
      saisons,
      tousHoraires,
      lieux,
      classes,
      matieres,
      enseignants,
      edtPrimitifs,
    ] = await Promise.all([
      prisma.saisonHoraire.findMany({
        orderBy: [{ ordre: "asc" }, { moisDebut: "asc" }],
      }),
      prisma.horaire.findMany({
        orderBy: [{ saisonId: "asc" }, { position: "asc" }],
      }),
      prisma.lieuEcole.findMany({
        select: { id: true, label: true, taux: true },
        orderBy: { label: "asc" },
      }),
      prisma.classe.findMany({
        select: {
          id: true,
          label: true,
          lieuId: true,
          classeType: {
            select: {
              id: true,
              label: true,
              order: true,
              levelClasse: { select: { id: true, label: true } },
            },
          },
          _count: { select: { eleves: true } },
        },
        orderBy: { label: "asc" },
      }),
      prisma.matiere.findMany({
        select: { id: true, label: true, abrev: true, coeff: true },
        orderBy: { label: "asc" },
      }),
      prisma.enseignant.findMany({
        select: {
          id: true,
          nom: true,
          prenom: true,
          matiere: { select: { id: true, label: true, abrev: true } },
        },
        orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      }),
      prisma.edtPrimitif.findMany({
        where: {
          classeId: eleve?.classeId ?? "",
        },
        select: {
          id: true,
          edtSemaineId: true,
          jour: true,
          position: true,
          classeId: true,
          matiereId: true,
          enseignantId: true,
          lieuId: true,
          horaireId: true,
          enseignant: { select: { id: true, nom: true, prenom: true } },
          matiere: { select: { id: true, label: true, abrev: true } },
          lieuEcole: { select: { id: true, label: true, taux: true } },
          horaire: { select: { id: true, saisonId: true, debut: true, fin: true, position: true, section: true, type: true } },
        },
        orderBy: [{ jour: "asc" }, { position: "asc" }],
      }),
    ]);

    const semainesReference = await prisma.edtSemaine.findMany({
      where: { reference: true },
      select: { id: true },
    });
    const semainesReferenceIds = new Set(semainesReference.map((s) => s.id));
    const edtPrimitifsFiltres = semainesReferenceIds.size === 0
      ? []
      : edtPrimitifs.filter((item) => semainesReferenceIds.has(item.edtSemaineId));

    console.log("[eleve edt] eleveId", eleveId, "classeId", eleve?.classeId, "edtPrimitifs", edtPrimitifsFiltres.length);

    const classesMap = new Map(classes.map((c) => [c.id, { id: c.id, label: c.label }]));

    const grillesClasse = edtPrimitifsFiltres.map((item) => ({
      id: item.id,
      edtSemaineId: item.edtSemaineId,
      jour: item.jour,
      position: item.position,
      statut: "NON_FAIT",
      task: null,
      annee: null,
      date: null,
      classeId: item.classeId,
      classe: item.classeId ? classesMap.get(item.classeId) ?? null : null,
      enseignantId: item.enseignantId,
      enseignant: item.enseignant,
      matiereId: item.matiereId,
      matiere: item.matiere,
      lieuId: item.lieuId,
      lieuEcole: item.lieuEcole,
      horaireId: item.horaireId,
      sourceGrilleId: null,
      sourceGrille: null,
    }));

    const activeId = saisonActiveId(saisons);
    const saisonId = activeId;

    const horaires = saisonId
      ? tousHoraires.filter((h) => h.saisonId === saisonId)
      : [];

    const conflits = detecterConflits(
      grillesClasse as unknown as GrilleLigne[],
    );
    const [effectifs] = await Promise.all([effectifsParClasse()]);
    const surcapacites = detecterSurcapacite(
      grillesClasse as unknown as GrilleLigne[],
      lieux,
      effectifs,
    );

    return NextResponse.json({
      jours: JOURS_EDT.map((j) => ({
        valeur: j.valeur,
        label: j.label,
        court: j.court,
      })),
      saisons: saisons.map((s) => ({
        id: s.id,
        code: s.code,
        label: s.label,
        moisDebut: s.moisDebut,
        jourDebut: s.jourDebut,
        ordre: s.ordre,
        periode: libellePeriode(s, saisons),
      })),
      saisonActiveId: activeId,
      saisonId,
      horaires,
      tousHoraires,
      alertesParite: [],
      lieux,
      classes,
      matieres,
      enseignants,
      grilles: grillesClasse,
      effectifs,
      conflits: mapVersObjet(conflits),
      surcapacites: mapVersObjet(surcapacites),
    });
  } catch (error) {
    console.error("Erreur GET eleve edt :", error);
    const message =
      error instanceof Error ? error.message : "Erreur lors du chargement de l'emploi du temps.";
    return NextResponse.json(
      { error: message, stack: error instanceof Error ? error.stack : undefined },
      { status: 500 },
    );
  }
}
