import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export async function GET(_req: NextRequest) {
  try {
    const cookieStore = _req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    const state = await prisma.statePage.findUnique({
      where: { userId: result.user.id },
      select: { activeTab: true, edtModal: true },
    });

    return NextResponse.json({
      activeTab: state?.activeTab ?? "dashboard",
      edtModal: state?.edtModal ?? null,
      role,
    });
  } catch (error) {
    console.error("State page GET error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(_req: NextRequest) {
  try {
    const cookieStore = _req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    const body = (await _req.json().catch(() => ({}))) as {
      activeTab?: string;
      edtModal?: string | null;
    };
    const activeTab = typeof body.activeTab === "string" ? body.activeTab : "dashboard";

    await prisma.statePage.upsert({
      where: { userId: result.user.id },
      update: {
        activeTab,
        edtModal: body.edtModal ?? undefined,
        updatedAt: new Date(),
      },
      create: {
        userId: result.user.id,
        role,
        activeTab,
        edtModal: body.edtModal ?? null,
      },
    });

    return NextResponse.json({ activeTab });
  } catch (error) {
    console.error("State page POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: NextRequest) {
  try {
    const cookieStore = _req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await prisma.statePage.deleteMany({
      where: { userId: result.user.id },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("State page DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
