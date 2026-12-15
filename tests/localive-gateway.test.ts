import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { WebSocketServer } from 'ws';
import {
  createLiveGateway,
  type LiveConnection,
  type LiveHandlers,
} from '../server/live/gateway.js';

function openSocket(t: TestContext, connect: (handlers: LiveHandlers) => LiveConnection) {
  return new Promise<void>((resolve, reject) => {
    const connection = connect({
      open: resolve,
      event() {},
      failure: () => reject(new Error('Connexion WebSocket simulée en échec.')),
    });
    t.after(() => connection.dispose());
  });
}

for (const [voice, token] of [
  ['female', undefined],
  ['male', 'jeton-localive'],
] as const) {
  test(
    'Passerelle Localive HTTP et WebSocket isolée des identifiants OpenAI ' +
      (token ? 'avec jeton dédié' : 'sans jeton'),
    { timeout: 10_000 },
    async (t) => {
      const saved = process.env;
      process.env = {
        ...saved,
        OPENAI_API_KEY: 'cle-openai-fictive',
        OPENAI_CUSTOM_HEADERS: 'X-Cornelius-Secret: entete-openai-fictif',
        OPENAI_ORG_ID: 'organisation-openai-fictive',
        OPENAI_PROJECT_ID: 'projet-openai-fictif',
      };
      t.after(() => {
        process.env = saved;
      });

      const requests: IncomingMessage[] = [];
      let offer: unknown;
      const server = createServer((req, res) => {
        requests.push(req);
        res.setHeader('content-type', 'application/json');
        if (req.url === '/proxy/v1/live/sessions') {
          let body = '';
          req.setEncoding('utf8');
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            offer = JSON.parse(body);
            res.end(
              JSON.stringify({
                session: { id: 'local-1', model: 'localive' },
                transport: { type: 'webrtc', sdp: 'reponse' },
              }),
            );
          });
        } else res.end('{}');
      });
      const sockets = new WebSocketServer({ server });
      const start = new Promise<unknown>((resolve) => {
        sockets.on('connection', (socket, req) => {
          requests.push(req);
          if (req.url === '/proxy/v1/live/sessions')
            socket.once('message', (message) => resolve(JSON.parse(message.toString())));
        });
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      t.after(() => {
        for (const socket of sockets.clients) socket.terminate();
        sockets.close();
        server.close();
        server.closeAllConnections();
      });
      const endpoint = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/proxy/v1';
      const gateway = createLiveGateway(token, undefined, endpoint, voice);
      assert.equal(gateway.provider, 'localive');
      assert.equal(gateway.localiveVoice, voice);
      assert.equal(gateway.conversationModel, 'gpt-live-1');
      const session = {
        model: gateway.conversationModel,
        audio: { output: { voice: gateway.localiveVoice } },
      };
      await gateway.prewarm!();
      const answer = await gateway.create(session, 'offre');
      assert.deepEqual(offer, { session, transport: { type: 'webrtc', sdp: 'offre' } });
      assert.equal(answer.transport.sdp, 'reponse');
      await openSocket(t, (handlers) => gateway.attach(answer.session.id, handlers));
      await openSocket(t, (handlers) => gateway.connect!(session, handlers));
      assert.deepEqual(await start, { type: 'session.start', session });
      await gateway.hangup!(answer.session.id);

      assert.deepEqual(
        requests.map((req) => (req.headers.upgrade ? 'WS' : req.method) + ' ' + req.url),
        [
          'GET /proxy/v1/models/gpt-live-1',
          'POST /proxy/v1/live/sessions',
          'WS /proxy/v1/live/sessions/local-1/attach',
          'WS /proxy/v1/live/sessions',
          'POST /proxy/v1/live/sessions/local-1/hangup',
        ],
      );
      for (const { headers, url } of requests) {
        assert.equal(headers.authorization, token ? 'Bearer ' + token : undefined, url);
        assert.equal(headers['openai-organization'], undefined, url);
        assert.equal(headers['openai-project'], undefined, url);
        assert.equal(headers['x-cornelius-secret'], undefined, url);
        assert.doesNotMatch(JSON.stringify(headers), /openai-ficti/u);
      }
    },
  );
}
