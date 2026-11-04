import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createStore, AppError } from './store.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const files = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'] };
const json = (response, status, payload) => { response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); response.end(JSON.stringify(payload)); };
async function body(request) {
  let text = '';
  for await (const chunk of request) { text += chunk; if (text.length > 100_000) throw new AppError(413, 'Request too large'); }
  if (!text) return {};
  try { const data = JSON.parse(text); if (!data || typeof data !== 'object' || Array.isArray(data)) throw 0; return data; }
  catch { throw new AppError(400, 'Expected a JSON object'); }
}
function token(request) { const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.authorization ?? ''); return match?.[1] ?? null; }

export function createApp({ filename = join(root, 'data', 'shipboard.sqlite') } = {}) {
  const store = createStore(filename);
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const path = url.pathname;
      if ((request.method === 'GET' || request.method === 'HEAD') && files[path]) {
        const [name, type] = files[path];
        response.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'" });
        response.end(request.method === 'HEAD' ? undefined : await readFile(join(root, 'public', name)));
        return;
      }
      if (!path.startsWith('/api/')) { json(response, 404, { error: 'Not found' }); return; }
      if (request.method === 'POST' && path === '/api/register') return json(response, 201, store.register(await body(request)));
      if (request.method === 'POST' && path === '/api/login') return json(response, 200, store.login(await body(request)));
      const authToken = token(request);
      const user = store.session(authToken);
      if (request.method === 'GET' && path === '/api/me') return json(response, 200, user);
      if (request.method === 'POST' && path === '/api/logout') { store.logout(authToken); return json(response, 200, { ok: true }); }
      if (request.method === 'GET' && path === '/api/projects') return json(response, 200, store.listProjects(user.id));
      if (request.method === 'POST' && path === '/api/projects') return json(response, 201, store.createProject(user.id, await body(request)));
      const members = /^\/api\/projects\/(\d+)\/members$/.exec(path);
      if (members && request.method === 'GET') return json(response, 200, store.listMembers(Number(members[1]), user.id));
      if (members && request.method === 'POST') return json(response, 201, store.addMember(Number(members[1]), user.id, await body(request)));
      const issues = /^\/api\/projects\/(\d+)\/issues$/.exec(path);
      if (issues && request.method === 'GET') return json(response, 200, store.listIssues(Number(issues[1]), user.id, Object.fromEntries(url.searchParams)));
      if (issues && request.method === 'POST') return json(response, 201, store.createIssue(Number(issues[1]), user.id, await body(request)));
      const analytics = /^\/api\/projects\/(\d+)\/analytics$/.exec(path);
      if (analytics && request.method === 'GET') return json(response, 200, store.analytics(Number(analytics[1]), user.id));
      const issue = /^\/api\/issues\/(\d+)$/.exec(path);
      if (issue && request.method === 'GET') return json(response, 200, store.getIssue(Number(issue[1]), user.id));
      if (issue && request.method === 'PATCH') return json(response, 200, store.updateIssue(Number(issue[1]), user.id, await body(request)));
      const comments = /^\/api\/issues\/(\d+)\/comments$/.exec(path);
      if (comments && request.method === 'POST') return json(response, 201, store.addComment(Number(comments[1]), user.id, (await body(request)).body));
      json(response, 404, { error: 'Not found' });
    } catch (error) { json(response, error.status ?? 500, { error: error.status ? error.message : 'Internal server error' }); if (!error.status) console.error(error); }
  });
  return { server, store, close: () => new Promise(resolve => server.close(() => { store.close(); resolve(); })) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = Number(process.env.PORT || 4322);
  app.server.listen(port, '127.0.0.1', () => console.log(`ShipBoard running at http://127.0.0.1:${port}`));
}
