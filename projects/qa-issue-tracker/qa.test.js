import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../apps/shipboard/src/server.js';

test('ShipBoard API: authorization, workflow, stale writes and auditability', async t => {
  const app = createApp({ filename: ':memory:' });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}/api`;
  const call = async (path, method = 'GET', data, token) => {
    const response = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status: response.status, body: await response.json() };
  };
  const account = async (name, email) => {
    assert.equal((await call('/register', 'POST', { name, email, password: 'TestPassword123!' })).status, 201);
    return (await call('/login', 'POST', { email, password: 'TestPassword123!' })).body.token;
  };
  const owner = await account('Owner', 'owner@test.local');
  const viewer = await account('Viewer', 'viewer@test.local');
  assert.equal((await call('/projects')).status, 401, 'anonymous users cannot list projects');
  const project = (await call('/projects', 'POST', { name: 'QA Workspace', key: 'QA' }, owner)).body;
  assert.equal((await call(`/projects/${project.id}/members`, 'POST', { email: 'viewer@test.local', role: 'viewer' }, owner)).status, 201);
  const item = (await call(`/projects/${project.id}/issues`, 'POST', { title: 'Investigate payout mismatch', priority: 'high' }, owner)).body;
  assert.equal((await call(`/issues/${item.id}`, 'PATCH', { version: 1, status: 'done' }, owner)).status, 400, 'cannot skip review');
  assert.equal((await call(`/issues/${item.id}`, 'PATCH', { version: 1, status: 'in_progress' }, viewer)).status, 403, 'viewer cannot edit');
  assert.equal((await call(`/issues/${item.id}`, 'PATCH', { version: 1, status: 'in_progress' }, owner)).status, 200);
  assert.equal((await call(`/issues/${item.id}`, 'PATCH', { version: 1, priority: 'critical' }, owner)).status, 409, 'stale version rejected');
  assert.equal((await call(`/issues/${item.id}/comments`, 'POST', { body: 'Reproduced with sample data.' }, owner)).status, 201);
  const detail = await call(`/issues/${item.id}`, 'GET', null, viewer);
  assert.equal(detail.body.comments.length, 1);
  assert.ok(detail.body.activity.some(a => a.action === 'issue.updated'), 'change is recorded in audit trail');
  const filtered = await call(`/projects/${project.id}/issues?search=payout&priority=high`, 'GET', null, viewer);
  assert.equal(filtered.body.total, 1);
});
