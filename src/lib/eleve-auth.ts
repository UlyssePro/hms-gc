import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";

export type EleveActor = {
  role: "eleve";
  eleveId: string;
  classeId: string | null;
};

export async function getEleveActor(): Promise<EleveActor | null> {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);
  if (!result) return null;

  const role = normalizeRole(result.user.role);
  if (role !== "eleve") return null;

  const eleveId = result.user.email.replace(/^eleve\./, "").split("@")[0].trim();
  if (!eleveId) return null;

  const eleve = await prisma.eleve.findUnique({
    where: { id: eleveId },
    select: { classeId: true },
  });

  return { role, eleveId, classeId: eleve?.classeId ?? null };
}
