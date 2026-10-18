import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';
import { normalizeRole } from '@/lib/role';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const roleParam = searchParams.get('role');

    let whereClause = undefined;
    if (roleParam) {
      // Normalize the incoming role string (e.g., "Admin" -> "admin", "Enseignant" -> "prof")
      const normalizedInput = roleParam.toLowerCase();
      let dbRole: string | undefined;
      if (normalizedInput === 'admin') {
        dbRole = 'admin';
      } else if (normalizedInput === 'enseignant') {
        dbRole = 'prof';
      }
      // If dbRole is defined, filter by role; otherwise, return all (ignore invalid param)
      if (dbRole) {
        whereClause = { role: dbRole };
      }
    }

    const users = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Map to { id, username } where username is name
    const result = users.map((u) => ({
      id: u.id,
      username: u.name,
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error('Users error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}