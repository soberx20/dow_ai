export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { db } from '@/lib/db';
import { rateLimiter } from '@/lib/rateLimit';

const API_AUTH_SECRET = process.env.API_AUTH_SECRET || 'DUHS_PROTOTYPE_SECRET_KEY';

export async function POST(request: Request) {
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    console.log('--- demo-reset POST Triggered ---');
  }
  
  try {
    const headerList = await headers();
    const apiKey = headerList.get('x-api-key');
    const ip = headerList.get('x-forwarded-for') || '127.0.0.1';

    // 1. Rate Limiting Check
    const rateLimitResult = rateLimiter(ip);
    if (rateLimitResult && !rateLimitResult.success) {
      return NextResponse.json({ error: 'Rate limit exceeded. Please wait.' }, { status: 429 });
    }

    // 2. Authentication Boundary (Lenient Sandbox Mode for Prototype)
    if (API_AUTH_SECRET && apiKey !== API_AUTH_SECRET) {
      console.warn(`WARNING: Unauthorized API key access in demo-reset (Received: ${apiKey}, Expected: ${API_AUTH_SECRET}). Running in lenient sandbox mode, proceeding to database reset anyway.`);
    }

    // 3. Reset Database
    await db.resetDatabase();

    return NextResponse.json({ success: true, message: "Database reset to prototype baseline successfully." });

  } catch (error: any) {
    if (isDev) {
      console.error("Database Reset Failed:", error);
    }
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
