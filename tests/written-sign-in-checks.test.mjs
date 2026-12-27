// Sign-in checks that are written out rather than named (upstream #244 and #224, and two shapes seen in a real app), and
// the look-alikes that must stay flagged: an optional sign-in or a check that is skipped leaves an endpoint open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProject, scanAndBuild, readGraph, cleanup, openEndpoints } from './helpers.mjs';

const arch = { project: { name: 'P', summary: 'Test fixture.' }, nodes: [{ id: 'a', label: 'A', kind: 'service', summary: 'All.', paths: ['**'] }] };
function graphOf(files) {
  const root = makeProject(files, { repos: ['.'], arch });
  try { scanAndBuild(root); return readGraph(root); } finally { cleanup(root); }
}
const express = (code) => openEndpoints(graphOf({ 'package.json': '{"dependencies":{"express":"5"}}', 'src/app.ts': `import express from 'express'\nconst app = express()\nconst router = express.Router()\n${code}\n` }));
const ROUTE = `router.post('/jobs/run', async (req, res) => { res.json(await start()) })`;
const OPEN = ['POST /jobs/run'];
const protectedBy = (use) => assert.deepEqual(express(`${use}\n${ROUTE}`), [], use);
const openWith = (use) => assert.deepEqual(express(`${use}\n${ROUTE}`), OPEN, use);

test('a middleware written in place that turns strangers away protects the routes after it (#244)', () => {
  protectedBy(`router.use((req, res, next) => {\n  if (req.headers['x-cron-secret'] !== secret) return res.status(401).json({ error: 'No' });\n  next();\n});`);
  protectedBy(`router.use((req, res, next) => {\n  const key = req.get('x-api-key')\n  if (!key || key !== KEY) return res.sendStatus(403)\n  next()\n})`);
  protectedBy(`router.use(async function (req, res, next) {\n  const user = await lookUp(req.cookies.sid);\n  if (!user) { res.status(401).end(); return; }\n  req.user = user;\n  next();\n});`);
  protectedBy(`router.use((req, res, next) => {\n  try {\n    req.user = decode(req.headers.authorization);\n    next();\n  } catch {\n    res.status(401).end();\n  }\n});`);
  protectedBy(`router.use((req, res, next) => {\n  if (!req.session.id) return next(new HttpError(401, 'Unauthorized'));\n  next();\n});`);
  protectedBy(`const gate = (req, res, next) => {\n  if (!req.user) return res.status(401).end()\n  next()\n}\nrouter.use(gate)`);
  protectedBy(`router.use((req, res, next) => {\n  if (req.get('x-api-key') === KEY) return next()\n  res.status(401).end()\n})`);
  protectedBy(`router.use((req, res, next) => {\n  if (valid(req.headers.authorization)) {\n    next();\n  } else {\n    res.status(401).end();\n  }\n});`);
  protectedBy(`router.use((req, res, next) => {\n  const token = req.cookies.sid;\n  jwt.verify(token, key, (err, user) => {\n    if (err) return res.sendStatus(403);\n    req.user = user;\n    next();\n  });\n});`);
});

test('a middleware that lets strangers through is not a check', () => {
  openWith(`router.use((req, res, next) => { log(req.headers.authorization); next(); });`);
  // an optional sign-in, four ways
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization;\n  try { if (token) req.user = decode(token); next(); } catch { res.status(401).end(); }\n});`);
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization;\n  try { req.user = token ? decode(token) : null; next(); } catch { res.status(401).end(); }\n});`);
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization;\n  if (token) {\n    if (!valid(token)) return res.status(401).end();\n    next();\n  } else next();\n});`);
  // the credential is only logged or named in the message; something else decides
  openWith(`router.use((req, res, next) => {\n  log(req.user);\n  if (!flags.open) return res.status(403).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  if (!flags.open) return next(new HttpError(403, 'This session is closed'));\n  next();\n});`);
  // some get through first, or the answer is sent and the rest runs anyway
  openWith(`router.use((req, res, next) => {\n  if (isPublic(req)) return next();\n  if (!req.user) return res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  if (DEV) return next()\n  if (!req.user) return res.status(401).end()\n  next()\n})`);
  openWith(`router.use((req, res, next) => {\n  if (!req.user) res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  next();\n  if (!req.user) return res.status(401).end();\n});`);
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization;\n  if (!token) return next();\n  if (!valid(token)) return res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization\n  if (token) {\n    if (!valid(token)) return res.status(401).end()\n  }\n  next()\n})`);
  openWith(`router.use((req, res, next) => {\n  const token = req.headers.authorization;\n  if (token && !valid(token)) return res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  try { req.user = decode(req.headers.authorization); } catch { return next(); }\n  if (!req.user) return res.status(401).end();\n  next();\n});`);
  // only some addresses or methods, another kind of refusal, an error handler, a handler that only answers
  openWith(`router.use((req, res, next) => {\n  if (req.path.startsWith('/jobs')) return next();\n  if (!req.session.id) return res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  if (req.method === 'POST') return next();\n  if (!req.session.id) return res.status(401).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  if (!origins.has(req.headers.origin)) return res.status(403).end();\n  next();\n});`);
  openWith(`router.use((req, res, next) => {\n  if (req.headers['x-csrf-token'] !== expected) return res.status(403).end();\n  next();\n});`);
  openWith(`router.use((err, req, res, next) => { if (!req.user) return res.status(401).end(); next(); });`);
  openWith(`// router.use((req, res, next) => { if (!req.user) return res.status(401).end(); next(); });`);
});

test('a middleware protects only what comes after it', () => {
  const use = `router.use((req, res, next) => {\n  if (!req.session.id) return res.status(401).end();\n  next();\n});`;
  assert.deepEqual(express(`${ROUTE}\nrouter.post('/other', (req, res) => res.end())\n${use}\nrouter.post('/late', (req, res) => res.end())`).includes('POST /jobs/run'), true);
});

test('code written below a route says nothing about the route', () => {
  const post = `router.post('/jobs/run', (req, res) => { res.end() })`;
  assert.deepEqual(express(`${post}\nrouter.use((req, res, next) => { if (!req.headers.authorization) return res.status(401).end(); next() })`), OPEN);
  assert.deepEqual(express(`${post}\nfunction verifyToken(req) { return req.headers.authorization }`), OPEN);
  // its own handler still counts, in place, by name, or by name inside a wrapper
  const check = `if (!req.headers.authorization) return res.status(401).end(); res.end()`;
  assert.deepEqual(express(`router.post('/jobs/run', (req, res) => { ${check} })`), []);
  assert.deepEqual(express(`router.post('/jobs/run', save)\nfunction save(req, res) { ${check} }`), []);
  assert.deepEqual(express(`router.post('/jobs/run', wrap(save))\nfunction save(req, res) { ${check} }`), []);
});

const VERIFY = `async function verify(req: Request): Promise<string> {\n  const token = /^Bearer (.+)$/i.exec(req.get('authorization') ?? '')?.[1]\n  if (!token) throw new ApiError('UNAUTHORIZED', 'Sign in first.')\n  try {\n    return (await decode(token)).sub\n  } catch {\n    throw new ApiError('UNAUTHORIZED', 'Sign in again.')\n  }\n}`;
const handles = (body, helper = VERIFY) => express(`${helper}\napp.delete('/account', async (req, res) => {\n${body}\n})`);
const ACCOUNT = ['DELETE /account'];

test('a handler that first awaits a helper that throws for strangers is protected', () => {
  assert.deepEqual(handles(`  const id = await verify(req)\n  await remove(id)\n  res.end()`), []);
  assert.deepEqual(handles(`  try {\n    const id = await verify(req);\n    await remove(id);\n    res.end();\n  } catch (e) { res.status(500).end(); }`), []);
});

test('a helper that is skipped, ignored or never refuses protects nothing', () => {
  assert.deepEqual(handles(`  const id = verify(req)\n  await remove(id)\n  res.end()`), ACCOUNT, 'not awaited');
  assert.deepEqual(handles(`  let id\n  try { id = await verify(req) } catch {}\n  await remove(req.body.id)\n  res.end()`), ACCOUNT, 'the error is swallowed');
  assert.deepEqual(handles(`  let user\n  try { const id = await verify(req); user = await load(id) } catch {}\n  await remove(req.body.id)\n  res.end()`), ACCOUNT, 'the error is swallowed after more work');
  assert.deepEqual(handles(`  await verify(req)\n  await remove(req.body.id)\n  res.end()`, `async function verify(req) {\n  if (!isOpen(req.params.id)) throw new ApiError(403, 'This session is closed')\n}`), ACCOUNT, 'the message names a session, the check does not');
  assert.deepEqual(handles(`  await verify(req)\n  await remove(req.body.id)\n  res.end()`, `async function verify(req) {\n  if (DEV) return 'dev'\n  if (!req.get('authorization')) throw new Error('Unauthorized')\n  return 'x'\n}`), ACCOUNT, 'a way round the check');
  assert.deepEqual(handles(`  const id = await verify(req).catch(() => null)\n  await remove(req.body.id)\n  res.end()`), ACCOUNT, 'the error is caught');
  assert.deepEqual(handles(`  if (req.body.mine) await verify(req)\n  await remove(req.body.id)\n  res.end()`), ACCOUNT, 'only sometimes');
  assert.deepEqual(handles(`  const id = req.body.mine ? await verify(req) : null\n  await remove(req.body.id)\n  res.end()`), ACCOUNT, 'only sometimes');
  assert.deepEqual(handles(`  await remove(req.body.id)\n  await verify(req)\n  res.end()`), ACCOUNT, 'too late');
  assert.deepEqual(handles(`  const id = await verify(req)\n  await remove(req.body.id)\n  res.end()`, `async function verify(req) {\n  const token = req.get('authorization')\n  if (!token) return null\n  if (!valid(token)) throw new Error('Unauthorized')\n  return token\n}`), ACCOUNT, 'no token gets null');
  assert.deepEqual(handles(`  await verify(req)\n  await remove(req.body.id)\n  res.end()`, `async function verify(req) {\n  if (!req.body.id) throw new Error('Missing id, see the login page')\n}`), ACCOUNT, 'checks the body, not the caller');
  assert.deepEqual(handles(`  await verify(req)\n  await remove(req.body.id)\n  res.end()`, `async function verify(req) {\n  try { if (!req.user) throw new Error('Unauthorized') } catch (e) { log(e) }\n}`), ACCOUNT, 'the helper catches its own error');
});

test('a function that gives back a checked handler protects the route', () => {
  const wrap = `${VERIFY}\nconst wrap = (handler: Handler, rate?: [name: string, max: number]): RequestHandler =>\n  async (req, res) => {\n    const id = await verify(req)\n    res.json(await handler(id, req))\n  }\nconst invite = (home: (req: Request) => string | null): RequestHandler =>\n  wrap(async (id, req) => {\n    return add(id, home(req))\n  }, ['invite', 10])\nfunction remove(kind) {\n  return wrap(async (id) => drop(kind, id))\n}`;
  assert.deepEqual(express(`${wrap}\napp.post('/a', wrap(async (id) => id))\napp.post('/b', invite(() => null))\napp.delete('/c', remove('x'))`), []);
  // one that wraps without checking, or hands the request to a check it doesn't wait for
  const loose = `${VERIFY}\nconst wrap = (handler) => async (req, res) => { res.json(await handler(req)) }\nconst lazy = (handler) => async (req, res) => { verify(req); res.json(await handler(req)) }`;
  assert.deepEqual(express(`${loose}\napp.post('/a', wrap(async (id) => id))\napp.post('/b', lazy(async (id) => id))`), ['POST /a', 'POST /b']);
  // a name that sounds like a check proves nothing here
  assert.deepEqual(express(`const save = (o) => issueToken(o)\napp.post('/x', save())`), ['POST /x']);
});

const PY = `from fastapi import FastAPI, APIRouter, Depends, HTTPException, Request\ndef require_admin(request: Request):\n    if not request.headers.get('authorization'):\n        raise HTTPException(status_code=401)\ndef settle(request: Request):\n    if not request.headers.get('authorization'):\n        raise HTTPException(status_code=401)\ndef get_db():\n    return 1\napp = FastAPI()\n`;
const fastapi = (code) => { const g = graphOf({ 'app.py': PY + code }); return { open: openEndpoints(g), paths: g.routes.map((r) => `${r.m} ${r.p}`) }; };
const CHILD = `@child.post('/things')\ndef make():\n    return 1\n`;

test('FastAPI: a router included into a guarded one is behind its check and under its prefix (#224)', () => {
  const r = fastapi(`parent = APIRouter(dependencies=[Depends(require_admin)], prefix='/admin')\nchild = APIRouter(prefix='/v1')\n${CHILD}parent.include_router(child)\napp.include_router(parent, prefix='/api')\n`);
  assert.deepEqual(r, { open: [], paths: ['POST /api/admin/v1/things'] });
  // judged by what it does when its name says nothing
  assert.deepEqual(fastapi(`parent = APIRouter(dependencies=[Depends(settle)])\nchild = APIRouter()\n${CHILD}parent.include_router(child)\napp.include_router(parent)\n`).open, []);
  // two levels up, and built in a function
  assert.deepEqual(fastapi(`top = APIRouter(dependencies=[Depends(require_admin)])\nmid = APIRouter()\nchild = APIRouter()\n${CHILD}mid.include_router(child)\ntop.include_router(mid)\napp.include_router(top)\n`).open, []);
  assert.deepEqual(fastapi(`def build():\n    parent = APIRouter(dependencies=[Depends(require_admin)])\n    child = APIRouter(prefix='/items')\n    @child.post('')\n    def make():\n        return 1\n    parent.include_router(child)\n    return parent\napp.include_router(build())\n`).open, []);
});

test('FastAPI: a sibling, a second way in or a database session leaves the route open', () => {
  assert.deepEqual(fastapi(`parent = APIRouter(dependencies=[Depends(require_admin)])\nchild = APIRouter()\n${CHILD}app.include_router(child)\napp.include_router(parent)\n`).open, ['POST /things']);
  assert.deepEqual(fastapi(`parent = APIRouter(dependencies=[Depends(get_db)])\nchild = APIRouter()\n${CHILD}parent.include_router(child)\napp.include_router(parent)\n`).open, ['POST /things']);
  assert.equal(fastapi(`parent = APIRouter(dependencies=[Depends(require_admin)])\nchild = APIRouter()\n${CHILD}parent.include_router(child)\napp.include_router(parent)\napp.include_router(child, prefix='/open')\n`).open.length > 0, true);
});

test('FastAPI: a router built in another file keeps the prefix and the check of where it is included', () => {
  const g = graphOf({
    'child.py': `from fastapi import APIRouter\nchild = APIRouter()\n${CHILD}`,
    'build.py': `from fastapi import APIRouter\nfrom child import child\ndef build_router():\n    parent = APIRouter(prefix='/v1')\n    parent.include_router(child)\n    return parent\n`,
    'main.py': PY + `from build import build_router\napp.include_router(build_router(), prefix='/admin', dependencies=[Depends(require_admin)])\n`,
  });
  assert.deepEqual({ open: openEndpoints(g), paths: g.routes.map((r) => `${r.m} ${r.p}`) }, { open: [], paths: ['POST /admin/v1/things'] });
});
