import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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

// GET /api/enseignants — liste complète (avec matière + session)
export async function GET() {
  try {
    const enseignants = await prisma.enseignant.findMany({
      select: ENSEIGNANT_SELECT,
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    });
    return NextResponse.json(enseignants);
  } catch (error) {
    console.error("Erreur GET enseignants:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des enseignants." },
      { status: 500 },
    );
  }
}

// POST /api/enseignants — création
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const nom = String(body.nom ?? "").trim();
    const prenom = String(body.prenom ?? "").trim();
    if (!nom || !prenom) {
      return NextResponse.json(
        { error: "Le nom et le prénom sont requis." },
        { status: 400 },
      );
    }

    const enseignant = await prisma.enseignant.create({
      data: {
        nom,
        prenom,
        contact: body.contact ? String(body.contact).trim() : null,
        adresse: body.adresse ? String(body.adresse).trim() : null,
        dpservice: body.dpservice ? String(body.dpservice).trim() : null,
        profSess: body.profSess ? String(body.profSess).trim() : null,
        photo: body.photo ? String(body.photo).trim() : null,
        genre: body.genre === "f" || body.genre === "m" ? body.genre : null,
        matiereId: body.matiereId ? String(body.matiereId).trim() : null,
        sessionId: body.sessionId ? String(body.sessionId).trim() : null,
      },
      select: ENSEIGNANT_SELECT,
    });
    return NextResponse.json(enseignant, { status: 201 });
  } catch (error) {
    console.error("Erreur POST enseignants:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de l'enseignant." },
      { status: 500 },
    );
  }
}
