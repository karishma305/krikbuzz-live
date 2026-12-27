import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { WebSocket } from 'ws';
import { createKrikbuzzServer } from '../server.ts';

let baseUrl = '';
let wsBaseUrl = '';
let tmpFile = '';
let instance: ReturnType<typeof createKrikbuzzServer>;
let adminToken = '';
let fanToken = '';

const ADMIN_EMAIL = 'admin-test@krikbuzz.local';
const ADMIN_PASS = 'AdminTestPass123!';

before(async () => {
  process.env.ADMIN_EMAIL = ADMIN_EMAIL;
  process.env.ADMIN_PASSWORD = ADMIN_PASS;
  // Ensure contract tests run deterministically with local fallbacks
  delete process.env.GEMINI_API_KEY;

  tmpFile = path.join(os.tmpdir(), `krikbuzz_contract_${Date.now()}.json`);
  instance = createKrikbuzzServer({
    dataFilePath: tmpFile,
    autoStartSimulator: false,
    disableVite: true,
  });

  // Seed 2 opening balls in Over 1
  instance.simulator.step('demo');
  instance.simulator.step('demo');

  await new Promise<void>((resolve) => {
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = instance.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

after(async () => {
  await instance.close();
  for (const p of [tmpFile, `${tmpFile}.tmp`]) {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

describe('Krikbuzz Live API & WebSocket Contract', () => {
  it('GET /api/health returns {"status":"ok"}', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('POST /api/auth/signup creates a fan user (ignoring spoofed role) and login works', async () => {
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'fan@krikbuzz.local',
        password: 'FanPassword123!',
        name: 'Aarav Fan',
        role: 'admin',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupData = (await signupRes.json()) as { token: string; user: { role: string; email: string } };
    assert.ok(signupData.token);
    assert.equal(signupData.user.role, 'fan');
    fanToken = signupData.token;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = (await loginRes.json()) as { token: string; user: { role: string } };
    assert.ok(loginData.token);
    assert.equal(loginData.user.role, 'admin');
    adminToken = loginData.token;
  });

  it('GET /api/matches returns demo match with scoreboard', async () => {
    const res = await fetch(`${baseUrl}/api/matches`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { matches: Array<{ id: string; scoreboard: { runs: number; overs: string } }> };
    const demo = data.matches.find((m) => m.id === 'demo');
    assert.ok(demo);
    assert.equal(typeof demo.scoreboard.runs, 'number');
    assert.equal(typeof demo.scoreboard.overs, 'string');
  });

  it('GET /api/matches/:id/balls?since=<seq> returns only balls after seq', async () => {
    const allRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=0`);
    assert.equal(allRes.status, 200);
    const allData = (await allRes.json()) as { balls: Array<{ seq: number }> };
    assert.ok(allData.balls.length >= 2);

    const sinceRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
    const sinceData = (await sinceRes.json()) as { balls: Array<{ seq: number }> };
    assert.ok(sinceData.balls.every((b) => b.seq > 1));
    assert.equal(sinceData.balls.length, allData.balls.length - 1);
  });

  it('POST /api/matches/:id/simulate enforces admin RBAC', async () => {
    const noAuth = await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
    assert.equal(noAuth.status, 401);

    const fanRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    assert.equal(fanRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'step' }),
    });
    assert.equal(adminRes.status, 200);
    const simData = (await adminRes.json()) as { ok: boolean; ball: { type: string; seq: number } };
    assert.equal(simData.ok, true);
    assert.equal(simData.ball.type, 'ball');
    assert.ok(simData.ball.seq >= 3);
  });

  it('WebSocket /ws?matchId=demo&since=1 replays missed balls in order before live balls', async () => {
    const receivedSeqs: number[] = [];

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=1`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WebSocket timeout'));
      }, 4000);

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          receivedSeqs.push(msg.seq);
          if (receivedSeqs.length >= 3) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        } else if (msg.type === 'connected') {
          // Trigger a live ball after missed balls are replayed
          instance.simulator.step('demo');
        }
      });

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    assert.ok(receivedSeqs.length >= 3);
    assert.ok(receivedSeqs.every((s) => s > 1));
    for (let i = 1; i < receivedSeqs.length; i += 1) {
      assert.ok(receivedSeqs[i] > receivedSeqs[i - 1], 'Balls must arrive in strictly increasing seq order');
    }
  });

  it('POST /api/matches/:id/predictions enforces one pick per over, lock rules, and leaderboard exists', async () => {
    // Over 1 already started -> 409 locked
    const lockedRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(lockedRes.status, 409);

    // Over 2 not started -> 201
    const okRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(okRes.status, 201);

    // Duplicate pick for Over 2 -> 409
    const dupRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    assert.equal(dupRes.status, 409);

    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbData = (await lbRes.json()) as { leaderboard: Array<{ name: string; points: number }> };
    assert.ok(Array.isArray(lbData.leaderboard));
    assert.ok(lbData.leaderboard.length >= 1);
  });

  it('POST /api/matches/:id/chat rejects abuse with 422 and enforces 5 msg / 10s limit', async () => {
    const abuseRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ text: 'You are a stupid idiot!' }),
    });
    assert.equal(abuseRes.status, 422);

    // Note: abuse message counted against rate window too, so send 4 allowed then hit 429
    let got429 = false;
    for (let i = 0; i < 6; i += 1) {
      const res = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fanToken}`,
        },
        body: JSON.stringify({ text: `Nice shot ${i}` }),
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
      assert.equal(res.status, 201);
    }
    assert.equal(got429, true);
  });

  it('POST /api/matches/:id/ask returns grounded {"answer"} and refuses unanswerable questions', async () => {
    const res1 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is the current score?' }),
    });
    assert.equal(res1.status, 200);
    const data1 = (await res1.json()) as { answer: string };
    assert.match(data1.answer, /\d+\/\d+/);

    const res2 = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who will win the match tomorrow?' }),
    });
    assert.equal(res2.status, 200);
    const data2 = (await res2.json()) as { answer: string };
    assert.match(data2.answer, /don't have that information/i);
  });

  it('POST /api/matches/:id/summary returns innings summary with 3 highlights', async () => {
    const res = await fetch(`${baseUrl}/api/matches/demo/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ innings: 1 }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as { summary: string; highlights: string[] };
    assert.ok(data.summary.length > 0);
    assert.equal(data.highlights.length, 3);
  });
});
