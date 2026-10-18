import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';
import { signOut } from '@/lib/auth.actions';
import { cookies } from 'next/headers';

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_session')?.value;

    if (token) {
      await signOut(token);
    }

    // Clear the cookie
    cookieStore.set('auth_session', '', {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: 0, // expire immediately
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}