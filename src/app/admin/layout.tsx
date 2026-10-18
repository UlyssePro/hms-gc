import "@/styles/glass-dark-theme.css";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get("auth_session")?.value;
  const result = await getCurrentUser(token);

  if (!result) {
    redirect("/login");
  }

  const role = normalizeRole(result.user.role);
  if (role === "prof") {
    redirect("/enseignant");
  }

  const user = {
    id: result.user.id,
    name: result.user.name,
    role,
    photo: result.user.photo,
  };

  let state: { activeTab: string } | null = null;
  try {
    state = await (prisma as any).statePage.findUnique({
      where: { userId: result.user.id },
      select: { activeTab: true },
    });
  } catch {
    // fallback si la table/état n'est pas encore disponible
  }

  return (
    <AdminShell
      user={user}
      initialActiveTab={state?.activeTab ?? "dashboard"}
    >
      {children}
    </AdminShell>
  );
}
