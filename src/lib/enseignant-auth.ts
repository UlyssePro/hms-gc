import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";

export async function getEdtActor(): Promise<{
  role: "admin" | "prof";
  enseignantId: string | null;
} | null> {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);
  if (!result) return null;

  const role = normalizeRole(result.user.role);
  if (role === "admin") return { role, enseignantId: null };
  if (role !== "prof") return null;

  const nomCompte = result.user.name.trim().toLowerCase();
  const profils = await prisma.enseignant.findMany({
    select: { id: true, nom: true, prenom: true },
  });
  const correspondances = profils.filter(
    (profil) => `${profil.prenom} ${profil.nom}`.trim().toLowerCase() === nomCompte,
  );
  return correspondances.length === 1
    ? { role, enseignantId: correspondances[0].id }
    : null;
}
