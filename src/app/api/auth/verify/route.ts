import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.actions';
import { cookies } from 'next/headers';

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_session')?.value;

    const result = await getCurrentUser(token);

    if (!result) {
      return new NextResponse(null, { status: 401 });
    }

    // Return 200 OK with empty body or minimal body
    return NextResponse.json({});
  } catch (error) {
    console.error('Verify error:', error);
    return new NextResponse(null, { status: 500 });
  }
}