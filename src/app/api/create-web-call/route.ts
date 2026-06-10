export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import Retell from 'retell-sdk';

export async function POST() {
  try {
    const apiKey = process.env.RETELL_API_KEY;
    const agentId = process.env.NEXT_PUBLIC_RETELL_AGENT_ID;

    if (!apiKey) {
      throw new Error('RETELL_API_KEY is not configured on the server.');
    }
    if (!agentId) {
      throw new Error('NEXT_PUBLIC_RETELL_AGENT_ID is not configured on the server.');
    }

    const client = new Retell({ apiKey });
    
    // Request a WebRTC call token from Retell AI
    const webCallResponse = await client.call.createWebCall({
      agent_id: agentId,
    });

    return NextResponse.json({
      access_token: webCallResponse.access_token,
      call_id: webCallResponse.call_id,
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to initialize WebRTC calling session.' },
      { status: 500 }
    );
  }
}
