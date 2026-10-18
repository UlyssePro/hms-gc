import { NextRequest, NextResponse } from "next/server";

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { type, id, sequenceId } = body as {
      type?: string;
      id?: string;
      sequenceId?: string | null;
    };

    if (type !== "examen" || !id) {
      return NextResponse.json(
        { error: "Paramètres invalides." },
        { status: 400 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Affectation ignorée : modèle Sequence absent.",
    });
  } catch (error) {
    console.error("Erreur PATCH /api/enseignant/sequences/assign :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'affectation." },
      { status: 500 },
    );
  }
}
