import { NextRequest, NextResponse } from 'next/server';
import https from 'https';

export async function POST(request: NextRequest) {
  try {
    const { host, apiKey } = await request.json();

    if (!host || !apiKey) {
      return NextResponse.json(
        { error: 'Host and API key are required' },
        { status: 400 }
      );
    }

    // Test connection to FortiGate
    const testUrl = `https://${host}/api/v2/monitor/system/status`;
    
    // Use node's native https to handle self-signed certs
    const response = await new Promise<{ ok: boolean; status: number; data: any }>((resolve, reject) => {
      const url = new URL(testUrl);
      
      const options = {
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        rejectUnauthorized: false, // Allow self-signed certificates
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const jsonData = JSON.parse(data);
            resolve({ ok: res.statusCode === 200, status: res.statusCode || 0, data: jsonData });
          } catch {
            resolve({ ok: false, status: res.statusCode || 0, data: null });
          }
        });
      });

      req.on('error', (err) => reject(err));
      req.setTimeout(10000, () => {
        req.destroy();
        reject(new Error('Connection timeout'));
      });
      req.end();
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return NextResponse.json({
          success: false,
          error: 'Invalid API key or insufficient permissions',
        });
      }
      return NextResponse.json({
        success: false,
        error: `Connection failed with status ${response.status}`,
      });
    }

    const data = response.data;
    
    return NextResponse.json({
      success: true,
      hostname: data?.results?.hostname || 'Unknown',
      model: data?.results?.model || 'Unknown',
      version: data?.version || 'Unknown',
    });
  } catch (error) {
    console.error('Test connection error:', error);
    
    // Check for common errors
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    if (errorMessage.includes('ECONNREFUSED')) {
      return NextResponse.json({
        success: false,
        error: 'Connection refused. Check if the host is correct and accessible.',
      });
    }
    
    if (errorMessage.includes('ENOTFOUND')) {
      return NextResponse.json({
        success: false,
        error: 'Host not found. Check the hostname or IP address.',
      });
    }

    if (errorMessage.includes('certificate')) {
      return NextResponse.json({
        success: false,
        error: 'SSL certificate error. This may be expected for self-signed certificates.',
      });
    }

    if (errorMessage.includes('timeout') || errorMessage.includes('Timeout')) {
      return NextResponse.json({
        success: false,
        error: 'Connection timed out. Check if the host is reachable.',
      });
    }

    return NextResponse.json({
      success: false,
      error: `Connection failed: ${errorMessage}`,
    });
  }
}

export const dynamic = 'force-dynamic';

