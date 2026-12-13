import http from 'http';

const PORT = Number(process.env.PORT || 4000);
const GOOGLE_CLIENT_ID =
  process.env.GOOGLE_CLIENT_ID ||
  '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';

interface ExchangeBody {
  code?: string;
  codeVerifier?: string;
  redirectUri?: string;
  clientId?: string;
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: http.IncomingMessage): Promise<ExchangeBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as ExchangeBody) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    sendJson(res, 200, {
      ok: true,
      oauthConfigured: Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/auth/google/exchange') {
    if (!GOOGLE_CLIENT_SECRET || GOOGLE_CLIENT_SECRET.startsWith('REPLACE_WITH_')) {
      sendJson(res, 500, {
        error: 'Server GOOGLE_CLIENT_SECRET environment variable is not configured.',
      });
      return;
    }

    try {
      const body = await readJsonBody(req);
      if (!body.code || !body.redirectUri) {
        sendJson(res, 400, { error: 'Missing required fields: code and redirectUri.' });
        return;
      }

      if (body.clientId && body.clientId !== GOOGLE_CLIENT_ID) {
        sendJson(res, 403, { error: 'Client ID mismatch.' });
        return;
      }

      const form = new URLSearchParams({
        code: body.code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: body.redirectUri,
        grant_type: 'authorization_code',
      });

      if (body.codeVerifier) {
        form.set('code_verifier', body.codeVerifier);
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenJson.access_token) {
        sendJson(res, 401, {
          error: tokenJson.error || 'token_exchange_failed',
          description: tokenJson.error_description,
        });
        return;
      }

      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });

      if (!userRes.ok) {
        sendJson(res, 502, { error: 'Failed to load verified Google profile.' });
        return;
      }

      const user = (await userRes.json()) as {
        sub: string;
        email: string;
        name: string;
        picture?: string;
      };

      sendJson(res, 200, {
        user: {
          sub: user.sub,
          email: user.email,
          name: user.name,
          picture: user.picture,
        },
      });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Unexpected server error',
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`Pill Reminder OAuth server listening on http://localhost:${PORT}`);
});
