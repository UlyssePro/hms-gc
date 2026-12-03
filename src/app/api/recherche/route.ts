import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

type SearchResult = {
  table: string;
  id: string;
  titre?: string | null;
  contenu?: string | null;
  reponse?: string | null;
  choix?: string | null;
  question?: string | null;
  abrev?: string | null;
  def_us?: string | null;
  def_fr?: string | null;
  date?: string | null;
  categorie?: string | null;
  niveau?: string | null;
};

export const dynamic = "force-dynamic";

async function getActor(req: NextRequest) {
  const token = req.headers.get("cookie")?.match(/auth_session=([^;]+)/)?.[1];
  if (!token) return null;

  const edtActor = await getEdtActor();
  if (edtActor) return { role: edtActor.role as string };

  const userResult = await getCurrentUser(token);
  if (!userResult) return null;

  const role = normalizeRole(userResult.user.role);
  return { role };
}

export async function GET(req: NextRequest) {
  try {
    const actor = await getActor(req);
    if (!actor) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    if (!q) {
      return NextResponse.json([]);
    }

    const isProf = actor.role === "prof";

    const term = `%${q}%`;
    const results: SearchResult[] = [];

    const lecons = await prisma.lecon.findMany({
      where: {
        OR: [
          { titre: { contains: q } },
          { explication: { contains: q } },
          { categorie: { contains: q } },
          { niveau: { contains: q } },
        ],
      },
      select: {
        id: true,
        titre: true,
        explication: true,
        categorie: true,
        niveau: true,
        date: true,
      },
      take: 20,
    });

    for (const l of lecons) {
      results.push({
        table: "Leçon",
        id: l.id,
        titre: l.titre,
        contenu: l.explication,
        date: l.date ? l.date.toISOString().slice(0, 10) : null,
        categorie: l.categorie,
        niveau: l.niveau,
      });
    }

    const exercices = await prisma.exercice.findMany({
      where: {
        OR: [
          { titre: { contains: q } },
          { reponse: { contains: q } },
          { categorie: { contains: q } },
          { niveau: { contains: q } },
        ],
      },
      select: {
        id: true,
        titre: true,
        reponse: true,
        categorie: true,
        niveau: true,
        date: true,
      },
      take: 20,
    });

    for (const e of exercices) {
      results.push({
        table: "Exercice",
        id: e.id,
        titre: e.titre,
        reponse: e.reponse,
        date: e.date ? e.date.toISOString().slice(0, 10) : null,
        categorie: e.categorie,
        niveau: e.niveau,
      });
    }

    const quiz = await prisma.quiz.findMany({
      where: {
        OR: [
          { titre: { contains: q } },
          { reponse: { contains: q } },
          { categorie: { contains: q } },
          { niveau: { contains: q } },
        ],
      },
      select: {
        id: true,
        titre: true,
        reponse: true,
        choix: true,
        categorie: true,
        niveau: true,
        date: true,
      },
      take: 20,
    });

    for (const qu of quiz) {
      results.push({
        table: "Quiz",
        id: qu.id,
        titre: qu.titre,
        reponse: qu.reponse,
        choix: qu.choix ? JSON.stringify(qu.choix) : null,
        date: qu.date ? qu.date.toISOString().slice(0, 10) : null,
        categorie: qu.categorie,
        niveau: qu.niveau,
      });
    }

    if (isProf) {
      const examens = await prisma.examen.findMany({
        where: {
          OR: [
            { titre: { contains: q } },
            { reponse: { contains: q } },
            { categorie: { contains: q } },
            { niveau: { contains: q } },
          ],
        },
        select: {
          id: true,
          titre: true,
          reponse: true,
          categorie: true,
          niveau: true,
          periode: true,
          date: true,
        },
        take: 20,
      });

      for (const ex of examens) {
        results.push({
          table: "Examen",
          id: ex.id,
          titre: ex.titre,
          reponse: ex.reponse,
          date: ex.date ? ex.date.toISOString().slice(0, 10) : null,
          categorie: ex.categorie,
          niveau: ex.niveau,
        });
      }
    }

    const exposes = await prisma.exposeTp.findMany({
      where: {
        OR: [
          { question: { label: { contains: q } } },
          { contenu: { contains: q } },
        ],
      },
      select: {
        id: true,
        question: { select: { label: true } },
        contenu: true,
        type: true,
        date: true,
      },
      take: 20,
    });

    for (const ex of exposes) {
      results.push({
        table: "Exposé/TP",
        id: ex.id,
        question: ex.question?.label ?? "",
        contenu: ex.contenu,
        date: ex.date ? ex.date.toISOString().slice(0, 10) : null,
      });
    }

    const repartitions = await prisma.repartition.findMany({
      where: {
        OR: [
          { contenu: { contains: q } },
          { leconId: { contains: q } },
          { exerciceId: { contains: q } },
          { quizId: { contains: q } },
          { examenId: { contains: q } },
        ],
      },
      select: {
        id: true,
        contenu: true,
        date: true,
        classeId: true,
        position: true,
      },
      take: 20,
    });

    const classeLabels = new Map(
      (
        await prisma.classe.findMany({
          select: { id: true, label: true },
        })
      ).map((c) => [c.id, c.label]),
    );

    for (const r of repartitions) {
      results.push({
        table: "Répartition",
        id: r.id,
        contenu: r.contenu ?? null,
        date: r.date,
        categorie: classeLabels.get(r.classeId) ?? r.classeId,
      });
    }

    const abreviations = await prisma.abreviation.findMany({
      where: {
        OR: [
          { abrev: { contains: q } },
          { def_us: { contains: q } },
          { def_fr: { contains: q } },
        ],
      },
      select: {
        id: true,
        abrev: true,
        def_us: true,
        def_fr: true,
      },
      take: 20,
    });

    for (const a of abreviations) {
      results.push({
        table: "Abréviation",
        id: a.id,
        abrev: a.abrev,
        def_us: a.def_us,
        def_fr: a.def_fr,
      });
    }

    const VIDEO_EXTS = new Set([".mp4", ".webm", ".ogg", ".mov", ".m4a", ".mp3", ".wav"]);
    const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"]);

    function parseImageFilename(filename: string): { category: string; title: string } | null {
      const lower = filename.toLowerCase();
      if (!IMAGE_EXTS.has(`.${lower.split(".").pop()}`)) return null;
      const withoutExt = filename.slice(0, filename.lastIndexOf("."));
      const firstDash = withoutExt.indexOf("-");
      if (firstDash === -1) return null;
      const afterNumber = withoutExt.slice(firstDash + 1);
      const secondDash = afterNumber.indexOf("-");
      if (secondDash === -1) return null;
      const category = afterNumber.slice(0, secondDash);
      const title = afterNumber.slice(secondDash + 1).replace(/_/g, " ");
      return { category, title };
    }

    function parseVideoFilename(filename: string): string | null {
      const ext = `.${filename.toLowerCase().split(".").pop()}`;
      if (!VIDEO_EXTS.has(ext)) return null;
      return filename.slice(0, filename.lastIndexOf(".")).replace(/[_-]/g, " ");
    }

    const fs = await import("fs/promises");
    const path = await import("path");

    const uploadDirs: Array<{ label: string; dir: string; base: string }> = [
      { label: "Média", dir: path.join(process.cwd(), "public", "uploads", "medias"), base: "/uploads/medias" },
      { label: "Image leçon", dir: path.join(process.cwd(), "public", "uploads", "images-lecon"), base: "/uploads/images-lecon" },
    ];

    const lowerQ = q.toLowerCase();

    for (const uploadDir of uploadDirs) {
      let entries: Array<{ name: string; isDir?: boolean }> = [];
      try {
        const raw = await fs.readdir(/*turbopackIgnore: true*/ uploadDir.dir, {
          withFileTypes: true,
        });
        entries = raw.map((entry) => ({ name: entry.name, isDir: entry.isDirectory() }));
      } catch {
        continue;
      }

      if (uploadDir.label === "Média") {
        for (const entry of entries) {
          if (entry.isDir) {
            const catDir = path.join(
              /*turbopackIgnore: true*/ uploadDir.dir,
              entry.name,
            );
            let files: string[] = [];
            try {
              files = await fs.readdir(/*turbopackIgnore: true*/ catDir);
            } catch {
              continue;
            }
            for (const file of files) {
              const title = parseVideoFilename(file);
              if (!title) continue;
              if (!file.toLowerCase().includes(lowerQ)) continue;
              results.push({
                table: `Fichier ${uploadDir.label}`,
                id: `${uploadDir.base}/${entry.name}/${file}`.replace(/\\/g, "/"),
                titre: `${entry.name} / ${title}`,
                categorie: entry.name,
              });
            }
          } else {
            const title = parseVideoFilename(entry.name);
            if (!title) continue;
            if (!entry.name.toLowerCase().includes(lowerQ)) continue;
            results.push({
              table: `Fichier ${uploadDir.label}`,
              id: `${uploadDir.base}/${entry.name}`.replace(/\\/g, "/"),
              titre: title,
              categorie: "Général",
            });
          }
        }
      } else {
        for (const file of entries) {
          const parsed = parseImageFilename(file.name);
          if (!parsed) continue;
          if (!file.name.toLowerCase().includes(lowerQ)) continue;
          results.push({
            table: `Fichier ${uploadDir.label}`,
            id: `${uploadDir.base}/${file.name}`.replace(/\\/g, "/"),
            titre: parsed.title,
            categorie: parsed.category,
          });
        }
      }
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error("Recherche error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
