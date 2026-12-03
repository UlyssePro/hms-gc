import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const root = process.cwd();
    const dbPath = path.join(root, "dev.db");
    if (!fs.existsSync(dbPath)) {
      return NextResponse.json({ ok: false, error: "Base de données introuvable" }, { status: 404 });
    }

    const backupsDir = path.join(root, "_backups");
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });

    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const fileName = `hms-gc-${ts}.db`;
    const localPath = path.join(backupsDir, fileName);
    fs.copyFileSync(dbPath, localPath);

    let drivePath: string | null = null;
    const driveDir = process.env.GOOGLE_DRIVE_BACKUP_PATH;
    if (driveDir && fs.existsSync(driveDir)) {
      drivePath = path.join(driveDir, fileName);
      fs.copyFileSync(dbPath, drivePath);
    }

    return NextResponse.json({ ok: true, localPath, drivePath });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "Erreur de sauvegarde" }, { status: 500 });
  }
}
