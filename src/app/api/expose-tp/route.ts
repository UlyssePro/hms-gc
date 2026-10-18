import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { getEleveActor } from "@/lib/eleve-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SELECT = {
  id: true,
  questionId: true,
  numeros: true,
  contenu: true,
  note: true,
  type: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  question: {
    select: {
      id: true,
      label: true,
      classeTypeId: true,
      enseignantId: true,
      sessionId: true,
      date: true,
    },
  },
} as const;

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    const eleve = actor ? null : await getEleveActor();
    const sp = req.nextUrl.searchParams;
    const classeTypeId = sp.get("classeTypeId") || undefined;
    const type = sp.get("type") || undefined;
    const dateFrom = sp.get("dateFrom") || undefined;
    const dateTo = sp.get("dateTo") || undefined;
    const sujetIds = (sp.get("sujetIds") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const where: any = {};
    if (actor?.role === "prof" && actor.enseignantId) {
      where.question = { enseignantId: actor.enseignantId };
    }
    if (eleve) {
      if (!eleve.classeId) {
        return NextResponse.json([]);
      }
      const classe = await prisma.classe.findUnique({
        where: { id: eleve.classeId },
        select: { classeTypeId: true },
      });
      if (!classe?.classeTypeId) return NextResponse.json([]);
      where.question = { classeTypeId: classe.classeTypeId };
    }
    if (classeTypeId) {
      where.question = { ...where.question, classeTypeId };
    }
    if (sujetIds.length > 0) {
      where.questionId = { in: sujetIds };
    }
    if (type && (type === "EXPOS" || type === "TP")) where.type = type;
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = new Date(dateFrom);
      if (dateTo) where.date.lte = new Date(dateTo);
    }

    const items = await prisma.exposeTp.findMany({
      where,
      select: SELECT,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });

    // Résolution des participants : `numeros` contient des ids d'élèves,
    // on renvoie leur prénom et numéro (la modale de lot du prof les
    // affiche directement).
    const idsMembres = [
      ...new Set(
        items.flatMap((item) =>
          Array.isArray(item.numeros) ? item.numeros.map((n) => String(n)) : [],
        ),
      ),
    ];
    const membresDb = idsMembres.length
      ? await prisma.eleve.findMany({
          where: { id: { in: idsMembres } },
          select: { id: true, firstname: true, numero: true },
        })
      : [];
    const membresParId = new Map(membresDb.map((e) => [e.id, e]));

    const itemsAvecMembres = items.map((item) => {
      const numeros = Array.isArray(item.numeros)
        ? item.numeros.map((n) => String(n))
        : [];
      return {
        ...item,
        membres: numeros
          .map((id) => membresParId.get(id))
          .filter(
            (e): e is { id: string; firstname: string; numero: string | null } =>
              Boolean(e),
          )
          .map((e) => ({
            id: e.id,
            prenom: e.firstname ?? "",
            numero: e.numero ?? "",
          })),
      };
    });

    return NextResponse.json(itemsAvecMembres);
  } catch (error) {
    console.error("Erreur GET expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors du chargement des exposés/TP." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const questionLabel = String(body.question ?? "").trim();
    const questionId = body.questionId ? String(body.questionId).trim() : null;
    const numeros = body.numeros ?? [];
    let classeTypeId = String(body.classeTypeId ?? "").trim();
    const sessionId = body.sessionId ? String(body.sessionId).trim() : null;
    const contenu = String(body.contenu ?? "").trim();
    const type = String(body.type ?? "").trim();
    const dateStr = body.date ? String(body.date).trim() : null;

    if (!classeTypeId && questionId) {
      const sj = await prisma.sujetExposeTp.findUnique({
        where: { id: questionId },
        select: { classeTypeId: true },
      });
      if (sj?.classeTypeId) {
        classeTypeId = sj.classeTypeId;
      }
    }

    if (!classeTypeId && body.classeId) {
      const cl = await prisma.classe.findUnique({
        where: { id: String(body.classeId) },
        select: { classeTypeId: true },
      });
      if (cl?.classeTypeId) {
        classeTypeId = cl.classeTypeId;
      }
    }

    if ((!questionLabel && !questionId) || !classeTypeId || !type) {
      return NextResponse.json(
        { error: "Le sujet, le type de classe et le type sont requis." },
        { status: 400 },
      );
    }
    if (type !== "EXPOS" && type !== "TP") {
      return NextResponse.json({ error: "Type invalide." }, { status: 400 });
    }

    const date = dateStr ? new Date(dateStr) : null;
    if (dateStr && !date) {
      return NextResponse.json({ error: "Date invalide." }, { status: 400 });
    }

    // Handle note as a numeric note value
    let noteValue = null;
    if (body.note !== undefined && body.note !== null && body.note !== "") {
      const numericValue = Number(body.note);
      if (!isNaN(numericValue)) {
        noteValue = numericValue;
      }
    }

    if (sessionId) {
      const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { id: true } });
      if (!session) {
        return NextResponse.json({ error: "Session scolaire introuvable." }, { status: 400 });
      }
    }

    // Find or use existing SujetExposeTp
    let sujet: { id: string } | null = null;

    if (questionId) {
      sujet = await prisma.sujetExposeTp.findFirst({
        where: { id: questionId, enseignantId: actor.enseignantId! },
        select: { id: true },
      });
      if (!sujet) {
        return NextResponse.json({ error: "Sujet introuvable." }, { status: 400 });
      }
    } else {
      sujet = await prisma.sujetExposeTp.findFirst({
        where: { label: questionLabel, classeTypeId, enseignantId: actor.enseignantId! },
        select: { id: true },
      });

      if (!sujet) {
        sujet = await prisma.sujetExposeTp.create({
          data: {
            label: questionLabel,
            classeTypeId,
            enseignantId: actor.enseignantId!,
            sessionId: sessionId || undefined,
            date: date || undefined,
          },
          select: { id: true },
        });
      }
    }

    const item = await prisma.exposeTp.create({
      data: {
        questionId: sujet.id,
        numeros: Array.isArray(numeros) ? numeros : [],
        contenu,
        note: noteValue,
        type: type as "EXPOS" | "TP",
        date: date || undefined,
      },
      select: SELECT,
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("Erreur POST expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors de la création de l'exposé/TP." }, { status: 500 });
  }
}