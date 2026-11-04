import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

async function fixture(t) {
  const app = createApp({ filename: ':memory:' });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const request = async (path, method = 'GET', payload, token) => {
    const response = await fetch(base + '/api' + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}) }, body: payload ? JSON.stringify(payload) : undefined });
    return { status: response.status, body: await response.json() };
  };
  const account = async (name, email) => {
    assert.equal((await request('/register', 'POST', { name, email, password: 'secure-password-123' })).status, 201);
    const login = await request('/login', 'POST', { email, password: 'secure-password-123' });
    assert.equal(login.status, 200);
    return login.body.token;
  };
  return { request, account };
}

test('authentication protects routes and rejects invalid credentials', async t => {
  const { request, account } = await fixture(t);
  assert.equal((await request('/projects')).status, 401);
  const token = await account('Ada', 'ada@example.com');
  assert.equal((await request('/register', 'POST', { name: 'Ada', email: 'ada@example.com', password: 'secure-password-123' })).status, 409);
  assert.equal((await request('/login', 'POST', { email: 'ada@example.com', password: 'incorrect-password' })).status, 401);
  assert.equal((await request('/me', 'GET', null, token)).body.name, 'Ada');
  assert.equal((await request('/logout', 'POST', null, token)).status, 200);
  assert.equal((await request('/me', 'GET', null, token)).status, 401);
});

test('roles, workflow, comments, optimistic locking, search and analytics', async t => {
  const { request, account } = await fixture(t);
  const owner = await account('Owner', 'owner@example.com');
  const editor = await account('Editor', 'editor@example.com');
  const viewer = await account('Viewer', 'viewer@example.com');
  const outsider = await account('Outsider', 'outsider@example.com');
  const project = (await request('/projects', 'POST', { name: 'Core Platform', key: 'CORE' }, owner)).body;
  assert.equal(project.key, 'CORE');
  assert.equal((await request(`/projects/${project.id}/members`, 'POST', { email: 'editor@example.com', role: 'editor' }, owner)).status, 201);
  assert.equal((await request(`/projects/${project.id}/members`, 'POST', { email: 'viewer@example.com', role: 'viewer' }, owner)).status, 201);
  assert.equal((await request(`/projects/${project.id}/issues`, 'GET', null, outsider)).status, 403);
  assert.equal((await request(`/projects/${project.id}/members`, 'POST', { email: 'outsider@example.com', role: 'editor' }, editor)).status, 403);
  const created = await request(`/projects/${project.id}/issues`, 'POST', { title: 'Add audit logging', description: 'Track changes across issues', priority: 'high' }, editor);
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.equal(created.body.issue_key, 'CORE-1');
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 1, status: 'done' }, editor)).status, 400);
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 1, status: 'in_progress' }, viewer)).status, 403);
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 1, status: 'in_progress' }, editor)).status, 200);
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 1, priority: 'critical' }, owner)).status, 409);
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 2, status: 'in_review' }, owner)).status, 200);
  assert.equal((await request(`/issues/${id}`, 'PATCH', { version: 3, status: 'done' }, owner)).status, 200);
  assert.equal((await request(`/issues/${id}/comments`, 'POST', { body: 'Verified in staging.' }, editor)).status, 201);
  assert.equal((await request(`/issues/${id}/comments`, 'POST', { body: 'Cannot edit' }, viewer)).status, 403);
  const detail = await request(`/issues/${id}`, 'GET', null, viewer);
  assert.equal(detail.body.comments[0].body, 'Verified in staging.');
  assert.ok(detail.body.activity.length >= 5);
  const search = await request(`/projects/${project.id}/issues?search=audit&status=done`, 'GET', null, viewer);
  assert.equal(search.body.total, 1);
  assert.equal((await request(`/projects/${project.id}/issues?search=missing`, 'GET', null, viewer)).body.total, 0);
  const analytics = await request(`/projects/${project.id}/analytics`, 'GET', null, viewer);
  assert.equal(analytics.body.byStatus[0].status, 'done');
  assert.equal(analytics.body.byStatus[0].count, 1);
});

test('validation rejects bad payloads and assignees outside a project', async t => {
  const { request, account } = await fixture(t);
  const owner = await account('Owner', 'owner@example.com');
  await account('Other', 'other@example.com');
  const project = (await request('/projects', 'POST', { name: 'Demo', key: 'DEMO' }, owner)).body;
  assert.equal((await request(`/projects/${project.id}/issues`, 'POST', { title: '', priority: 'high' }, owner)).status, 400);
  assert.equal((await request(`/projects/${project.id}/issues`, 'POST', { title: 'Valid', priority: 'urgent' }, owner)).status, 400);
  assert.equal((await request(`/projects/${project.id}/issues`, 'POST', { title: 'Valid', assigneeId: 2 }, owner)).status, 403);
  assert.equal((await request(`/projects/${project.id}/issues`, 'POST', { title: 'Valid' }, owner)).status, 201);
  assert.equal((await request(`/projects/${project.id}/issues`, 'GET', null, owner)).body.total, 1);
});
