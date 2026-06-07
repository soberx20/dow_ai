export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import Retell from 'retell-sdk';

export async function POST(request: Request) {
  const isDev = process.env.NODE_ENV !== 'production';
  try {
    let body: any = {};
    try {
      body = await request.json();
    } catch (e) {
      // Body is optional
    }

    const { agent_id } = body;
    const defaultAgentId = process.env.NEXT_PUBLIC_RETELL_AGENT_ID || 'dummy-agent-id';
    const finalAgentId = agent_id || defaultAgentId;
    const apiKey = process.env.RETELL_API_KEY;

    // Zero-Trust Fallback: If no Retell API Key is set, return mock token for sandbox simulation
    if (!apiKey || apiKey.startsWith('placeholder') || apiKey === '') {
      if (isDev) {
        console.warn('RETELL_API_KEY is not set. API is returning a mock WebRTC access token.');
      }
      return NextResponse.json({
        access_token: 'mock_webrtc_access_token_for_prototype_testing',
        call_id: 'mock_call_id_12345',
        agent_id: finalAgentId,
        _mock: true
      });
    }

    const client = new Retell({ apiKey });
    
    // Request a WebRTC call token from Retell AI
    const webCallResponse = await client.call.createWebCall({
      agent_id: finalAgentId,
    });

    return NextResponse.json({
      access_token: webCallResponse.access_token,
      call_id: webCallResponse.call_id,
      _mock: false
    });

  } catch (error: any) {
    if (isDev) {
      console.error('Retell AI proxy error:', error);
    }
    return NextResponse.json(
      { error: error.message || 'Failed to initialize WebRTC calling session.' },
      { status: 500 }
    );
  }
}
