import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const classeTypeParam = (sp.get("classeTypeId") ?? "").trim();
    const classeTypeId = classeTypeParam || undefined;
    const semaineParam = sp.get("semaine");
const periodeParam = (sp.get("periode") ?? "").trim();

    const [{ calendrier, semaine: semaineEnCours }, classeTypesAutorisees] = await Promise.all([
      calendrierEtSemaineCourante(),
      prisma.classeType.findMany({
        where: {
          classes: {
            some: {
              grillesEmploiTemps: {
                some: {
                  enseignantId: actor.enseignantId!,
                },
              },
            },
          },
        },
        select: { id: true, label: true, order: true },
        orderBy: { order: "asc" },
      }),
    ]);

    if (classeTypesAutorisees.length === 0) {
      return NextResponse.json({ classeTypes: [], examens: [], calendrier, semaineCourante: semaineEnCours });
    }

    const classeTypeIds = new Set(classeTypesAutorisees.map((c) => c.id));
    const filtreClasseTypeId = classeTypeId && classeTypeIds.has(classeTypeId) ? classeTypeId : undefined;

    // Le filtre par semaine ne s'applique que si l'utilisateur l'a
    // explicitement demandé. Sans paramètre, aucune restriction de date : la
    // banque d'examens s'affiche entière et le sélecteur de niveau fonctionne
    // alors comme attendu (sinon la semaine courante vide masquait tout).
    const semaineSelectionnee = semaineParam ? Number(semaineParam) : null;
    const lundiSemaine =
      semaineSelectionnee != null
        ? calendrier?.semaines.find((s) => s.n === semaineSelectionnee)?.lundi
        : undefined;
    const lundiDate = lundiSemaine ? new Date(lundiSemaine) : null;
    const dimancheDate = lundiDate
      ? new Date(lundiDate.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    const where: Record<string, unknown> = {
      ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
      ...(periodeParam && /^\d+$/.test(periodeParam)
        ? { periode: Number(periodeParam) }
        : {}),
      ...(lundiDate && dimancheDate
        ? {
            date: {
              gte: lundiDate,
              lte: dimancheDate,
            },
          }
        : {}),
    };

    const [examens, classeTypes] = await Promise.all([
      prisma.examen.findMany({
        where,
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          periode: true,
          categorie: true,
          titre: true,
          reponse: true,
          date: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
      prisma.classeType.findMany({
        where: {
          id: { in: Array.from(classeTypeIds) },
        },
        select: { id: true, label: true, order: true },
        orderBy: { order: "asc" },
      }),
    ]);

    return NextResponse.json({
      classeTypes,
      examens: examens.map((examen) => ({
        ...examen,
        date: examen.date ? examen.date.toISOString() : null,
      })),
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET examens:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des examens." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = (await req.cookies).get("auth_session")?.value;
    const result = token ? await getCurrentUser(token) : null;
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const ordre = Number(body.ordre ?? 0);
    const niveau = String(body.niveau ?? "").trim();
    const classeTypeId = String(body.classeTypeId ?? "").trim() || null;
    const periode = Number(body.periode ?? 0);
    const categorie = String(body.categorie ?? "").trim();
    const titre = String(body.titre ?? "").trim();
    const reponse = String(body.reponse ?? "").trim();

    if (!titre || !classeTypeId) {
      return NextResponse.json(
        { error: "Le titre et le niveau sont requis." },
        { status: 400 },
      );
    }

    const examen = await prisma.examen.create({
      data: {
        id: crypto.randomUUID(),
        ordre,
        niveau: niveau || "N/A",
        classeTypeId: classeTypeId || "",
        periode,
        categorie,
        titre: titre || "Examen sans titre",
        reponse,
      },
      select: {
        id: true,
        ordre: true,
        niveau: true,
        classeTypeId: true,
        periode: true,
        categorie: true,
        titre: true,
        reponse: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(examen, { status: 201 });
  } catch (error) {
    console.error("Erreur POST examen:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de l'examen." },
      { status: 500 },
    );
  }
}
