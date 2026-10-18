import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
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
import {
  GRILLE_SELECT,
  alertesParite,
  effectifsParClasse,
} from "@/lib/edt-queries";
import { assurerSemainesEdt } from "@/lib/edt-semaines";

/**
 * GET /api/edt — tout ce dont la grille a besoin, en un seul appel.
 *
 * `?saisonId=` force un jeu de créneaux (défaut : saison active, déterminée
 * par la date du jour) et `?edtSemaineId=` sélectionne le snapshot EDT affiché.
 * Les lignes de la semaine sont renvoyées en totalité : le filtrage par classe /
 * enseignant / salle se fait côté client, ce qui rend la perspective instantanée.
 */
export async function GET(req: NextRequest) {
  try {
    const scope = req.nextUrl.searchParams.get("scope");
    const saisonDemandee = req.nextUrl.searchParams.get("saisonId");
    const semaineDemandee = req.nextUrl.searchParams.get("edtSemaineId");

    const token = (await cookies()).get("auth_session")?.value;
    const result = await getCurrentUser(token);
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || (role !== "admin" && role !== "prof")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    if (role === "prof" && scope !== "mine") {
      return NextResponse.json({ error: "Un enseignant ne peut consulter que son propre emploi du temps." }, { status: 403 });
    }

    let enseignantId: string | null = null;
    if (scope === "mine") {
      if (role !== "prof") {
        return NextResponse.json({ error: "Le mode personnel est réservé aux enseignants." }, { status: 403 });
      }

      const nomCompte = result.user.name.trim().toLowerCase();
      const profils = await prisma.enseignant.findMany({
        select: { id: true, nom: true, prenom: true },
      });
      const correspondances = profils.filter(
        (profil) => `${profil.prenom} ${profil.nom}`.trim().toLowerCase() === nomCompte,
      );
      if (correspondances.length !== 1) {
        return NextResponse.json(
          { error: "Profil enseignant introuvable ou ambigu." },
          { status: 403 },
        );
      }
      enseignantId = correspondances[0].id;
    }

    const semainesEdt = await assurerSemainesEdt();
    const semaineEdt =
      semainesEdt.find((s) => s.id === semaineDemandee) ??
      semainesEdt.find((s) => s.reference) ??
      semainesEdt[0] ??
      null;

    const [saisons, tousHoraires, lieux, classes, matieres, enseignants, grilles] =
      await Promise.all([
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
            contact: true,
            matiere: { select: { id: true, label: true, abrev: true } },
          },
          orderBy: [{ nom: "asc" }, { prenom: "asc" }],
        }),
        prisma.grilleEmploiTemps.findMany({
          where: {
            ...(semaineEdt ? { edtSemaineId: semaineEdt.id } : {}),
            ...(enseignantId ? { enseignantId } : {}),
          },
          select: GRILLE_SELECT,
          orderBy: [{ jour: "asc" }, { position: "asc" }],
        }),
      ]);

    const activeId = saisonActiveId(saisons);
    const saisonId =
      saisonDemandee && saisons.some((s) => s.id === saisonDemandee)
        ? saisonDemandee
        : activeId;

    const horaires = saisonId
      ? tousHoraires.filter((h) => h.saisonId === saisonId)
      : [];

    const grillesAvecProgramme = grilles.map((grille) => ({
      ...grille,
      repartitions: [],
    }));

    const conflits = scope === "mine" ? ({} as Record<string, string[]>) : mapVersObjet(detecterConflits(grilles as unknown as GrilleLigne[]));
    const [effectifs, alertes] =
      scope === "mine"
        ? [{} as Record<string, number>, []]
        : await Promise.all([effectifsParClasse(), alertesParite()]);
    const surcapacites =
      scope === "mine" ? ({} as Record<string, string[]>) : mapVersObjet(detecterSurcapacite(grilles as unknown as GrilleLigne[], lieux, effectifs));

    const classesVisibles = enseignantId
      ? classes.filter((classe) => grilles.some((grille) => grille.classeId === classe.id))
      : classes;
    const matieresVisibles = enseignantId
      ? matieres.filter((matiere) => grilles.some((grille) => grille.matiereId === matiere.id))
      : matieres;
    const lieuxVisibles = enseignantId
      ? lieux.filter((lieu) => grilles.some((grille) => grille.lieuId === lieu.id))
      : lieux;
    const effectifsVisibles = enseignantId
      ? Object.fromEntries(
          classesVisibles.map((classe) => [classe.id, effectifs[classe.id] ?? 0]),
        )
      : effectifs;
    const enseignantsVisibles = enseignantId
      ? enseignants.filter((enseignant) => enseignant.id === enseignantId)
      : enseignants;

    // Nombre de cours par semaine : permet au client de repérer les semaines
    // réellement remplies et de se replier sur la plus proche si la semaine
    // courante est vide.
    const coursParSemaine = await prisma.grilleEmploiTemps.groupBy({
      by: ["edtSemaineId"],
      where: { ...(enseignantId ? { enseignantId } : {}) },
      _count: true,
    });
    const nbCoursParSemaine = Object.fromEntries(
      coursParSemaine.map((g) => [g.edtSemaineId, g._count]),
    );

    const semainesEdtAvecCours = semainesEdt.map((s) => ({
      ...s,
      nbCours: nbCoursParSemaine[s.id] ?? 0,
    }));

    return NextResponse.json({
      jours: JOURS_EDT.map((j) => ({ valeur: j.valeur, label: j.label, court: j.court })),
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
      semainesEdt: semainesEdtAvecCours,
      edtSemaineId: semaineEdt?.id ?? null,
      horaires,
      tousHoraires,
      alertesParite: alertes,
      lieux: lieuxVisibles,
      classes: classesVisibles,
      matieres: matieresVisibles,
      enseignants: enseignantsVisibles,
      grilles: grillesAvecProgramme,
      effectifs: effectifsVisibles,
      conflits,
      surcapacites,
    });
  } catch (error) {
    console.error("Erreur GET edt :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de l'emploi du temps." },
      { status: 500 },
    );
  }
}
