import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createSessionCookie, COOKIE_NAME } from '@/lib/auth';
import bcrypt from 'bcryptjs';

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Find user in Prisma DB (case-insensitive)
    const user = await db.user.findFirst({ 
      where: { 
        email: {
          equals: normalizedEmail,
          mode: 'insensitive'
        }
      } 
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    if (!user.isActive) {
       return NextResponse.json(
        { error: 'Your account is inactive. Please contact administration.' },
        { status: 403 }
      );
    }

    if (user.passwordHash === 'reset_pending') {
      return NextResponse.json(
        { error: 'A password reset is currently pending for this account. Please use the reset link sent to your email to set a new password.' },
        { status: 401 }
      );
    }

    if (!user.passwordHash || user.passwordHash === 'pending_activation') {
      return NextResponse.json(
        { error: 'Your account has not been activated yet. Please use the activation link sent to your email to set up your password.' },
        { status: 401 }
      );
    }

    // Compare passwords
    let isValidPassword = false;
    let needsRehash = false;
    
    // Check if the hash starts with $2 (bcrypt standard format)
    if (user.passwordHash && user.passwordHash.startsWith('$2')) {
       isValidPassword = await bcrypt.compare(password, user.passwordHash);
    } else if (user.passwordHash) {
       // Support raw password check for manually seeded users, then schedule rehashing
       isValidPassword = password === user.passwordHash;
       if (isValidPassword) {
         needsRehash = true;
       }
    }

    if (!isValidPassword) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    // Update lastLoginAt and rehash legacy password if needed
    try {
      const updateData: any = { lastLoginAt: new Date() };
      if (needsRehash) {
        updateData.passwordHash = await bcrypt.hash(password, 10);
      }
      await db.user.update({
        where: { id: user.id },
        data: updateData
      });
    } catch (updateErr) {
      console.warn('Failed to update user login details:', updateErr);
    }

    // Generate JWT Session Cookie
    const payload = {
      id: user.id,
      email: user.email,
      role: user.role,
    };
    
    const sessionCookie = await createSessionCookie(payload);

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isSuperAdmin: Boolean(user.isSuperAdmin === true || (user.id === 'usr_admin' && user.isSuperAdmin !== false)),
        isActive: user.isActive,
      }
    });

    // Set cookie headers
    response.cookies.set({
      name: COOKIE_NAME,
      value: sessionCookie,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 1, // 1 hour maximum session lifetime
    });

    // Signal client-side SessionTimeout that a fresh login just occurred
    response.cookies.set({
      name: 'savvey_just_logged_in',
      value: '1',
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60,
    });

    // Record login audit event
    try {
      await db.auditLog.create({
        data: {
          action: 'USER_LOGIN',
          details: `User ${user.email} logged in.`,
          userId: user.id
        }
      });
    } catch (auditErr) {
      console.warn('Login audit log non-blocking notice:', auditErr);
    }

    return response;
  } catch (err: any) {
    console.error('Login API error:', err);
    return NextResponse.json(
      { error: err?.message || 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    );
  }
}
