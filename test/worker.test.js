import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const TOKEN_A = 'tokenAAAA1111secret';
const TOKEN_B = 'tokenBBBB2222secret';
const env = { TOKEN_TV: TOKEN_A, ' TOKEN_TV5': TOKEN_B, TOKEN_TV6: '  ', TOKEN_TV7: {}, OTHER: 'x' };
const event = { scheduledTime: 0 };

// fetch and console.log are replaced per test; t.mock restores them afterwards.
function setup(t, answerFor) {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    urls.push(String(url));
    return answerFor(String(url), init, urls.length);
  });
  const logs = [];
  t.mock.method(console, 'log', line => logs.push(String(line)));
  return { urls, logs };
}

const lgSuccess = () => Response.json({ result: 'success', errorCode: '200', errorMsg: '' });

function assertNoToken(text) {
  for (const token of [TOKEN_A, TOKEN_B]) {
    assert.ok(!text.includes(token), 'token must not appear in logs or errors');
  }
}

test('fetch reports configuration and never calls LG', async t => {
  const { urls } = setup(t, lgSuccess);
  const response = await worker.fetch(new Request('https://example.com/'), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ok: true, configured_tvs: 2, reset_performed: false });
  assert.equal(urls.length, 0);
});

test('renews every TV, including a name with a leading space', async t => {
  const { urls, logs } = setup(t, lgSuccess);
  await worker.scheduled(event, env);
  assert.equal(urls.length, 2);
  assert.ok(urls.every(url => url.startsWith('https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=')));
  assert.deepEqual(JSON.parse(logs[0]).results, [
    { tv: 'TOKEN_TV', status: 200, success: true },
    { tv: 'TOKEN_TV5', status: 200, success: true },
  ]);
  assertNoToken(logs.join('\n'));
});

test('fails when no tokens are configured', async t => {
  const { urls } = setup(t, lgSuccess);
  await assert.rejects(worker.scheduled(event, { OTHER: 'x' }), /No TOKEN_TV/);
  assert.equal(urls.length, 0);
});

test('one rejected TV fails the run; the token echoed by LG is not logged', async t => {
  const { logs } = setup(t, url =>
    url.includes(TOKEN_A)
      ? lgSuccess()
      : Response.json({ result: 'fail', errorCode: '401', errorMsg: `bad session ${TOKEN_B}` })
  );
  const failure = await worker.scheduled(event, env).catch(error => error);
  assert.match(failure.message, /1 of 2/);
  const results = JSON.parse(logs[0]).results;
  assert.deepEqual(results[1], { tv: 'TOKEN_TV5', status: 200, success: false, error: 'lg_rejected', errorCode: '401' });
  assertNoToken(logs.join('\n') + failure.message);
});

test('a short token echoed as errorCode is dropped', async t => {
  const { logs } = setup(t, () => Response.json({ result: 'fail', errorCode: 'shortTok1' }));
  await assert.rejects(worker.scheduled(event, { TOKEN_TV: 'shortTok1' }));
  assert.equal(JSON.parse(logs[0]).results[0].errorCode, null);
  assert.ok(!logs.join('\n').includes('shortTok1'));
});

test('a timeout while reading the body is a timeout, not invalid_json', async t => {
  const { logs } = setup(t, () => new Response(new ReadableStream({
    start(controller) {
      controller.error(new DOMException('The operation timed out', 'TimeoutError'));
    },
  })));
  await assert.rejects(worker.scheduled(event, { TOKEN_TV: TOKEN_A }));
  assert.equal(JSON.parse(logs[0]).results[0].error, 'timeout');
});

test('redirects are not followed', async t => {
  const { logs } = setup(t, (url, init) => {
    assert.equal(init.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://example.com/login' } });
  });
  await assert.rejects(worker.scheduled(event, { TOKEN_TV: TOKEN_A }));
  assert.deepEqual(JSON.parse(logs[0]).results[0], { tv: 'TOKEN_TV', status: 302, success: false, error: 'invalid_json' });
});

test('HTTP 500 with result success is a failure', async t => {
  setup(t, () => Response.json({ result: 'success' }, { status: 500 }));
  await assert.rejects(worker.scheduled(event, env), /2 of 2/);
});

test('non-JSON answer, network error and timeout are logged as categories only', async t => {
  const { logs } = setup(t, (url, init, callNumber) => {
    assert.ok(init.signal instanceof AbortSignal, 'request must have a timeout signal');
    if (callNumber === 1) return new Response(`<html>${url}</html>`, { status: 502 });
    throw new TypeError(`fetch failed: ${url}`);
  });
  await assert.rejects(worker.scheduled(event, env), /2 of 2/);
  const results = JSON.parse(logs[0]).results;
  assert.deepEqual(results.map(result => result.error).sort(), ['invalid_json', 'network']);
  assertNoToken(logs.join('\n'));

  setup(t, () => {
    throw new DOMException('The operation timed out', 'TimeoutError');
  });
  await assert.rejects(worker.scheduled(event, { TOKEN_TV: TOKEN_A }));
  assert.equal(JSON.parse(console.log.mock.calls.at(-1).arguments[0]).results[0].error, 'timeout');
});

test('token is URL-encoded', async t => {
  const { urls } = setup(t, lgSuccess);
  await worker.scheduled(event, { TOKEN_TV: 'a+b/c=' });
  assert.ok(urls[0].endsWith('sessionToken=a%2Bb%2Fc%3D'));
});
