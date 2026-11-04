import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const STATUSES = ['backlog', 'in_progress', 'in_review', 'done'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const TRANSITIONS = {
  backlog: ['in_progress'],
  in_progress: ['backlog', 'in_review'],
  in_review: ['in_progress', 'done'],
  done: ['in_review'],
};

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(':');
  const actual = scryptSync(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
function required(value, label, max = 160) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new AppError(400, `${label} must be 1-${max} characters`);
  return value.trim();
}
function integer(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) throw new AppError(400, `${label} must be a positive integer`);
  return value;
}

export function createStore(filename = ':memory:') {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, owner_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS members(project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')), PRIMARY KEY(project_id,user_id));
    CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, number INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK(status IN ('backlog','in_progress','in_review','done')), priority TEXT NOT NULL CHECK(priority IN ('low','medium','high','critical')), assignee_id INTEGER REFERENCES users(id), reporter_id INTEGER NOT NULL REFERENCES users(id), version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id,number));
    CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, issue_id INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE, author_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, issue_id INTEGER REFERENCES issues(id) ON DELETE CASCADE, actor_id INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS idx_issues_project_status ON issues(project_id,status,priority);
    CREATE INDEX IF NOT EXISTS idx_issues_assignee ON issues(assignee_id);
    CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id,id DESC);
  `);
  const q = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const transaction = fn => { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } };
  const audit = (projectId, issueId, actorId, action, detail) => run('INSERT INTO activity(project_id,issue_id,actor_id,action,detail) VALUES(?,?,?,?,?)', projectId, issueId, actorId, action, detail);
  const member = (projectId, userId, edit = false) => {
    const m = q('SELECT role FROM members WHERE project_id=? AND user_id=?', projectId, userId);
    if (!m || (edit && m.role === 'viewer')) throw new AppError(403, 'Project access denied');
    return m;
  };
  const issue = (id, userId, edit = false) => {
    const item = q('SELECT * FROM issues WHERE id=?', integer(id, 'Issue ID'));
    if (!item) throw new AppError(404, 'Issue not found');
    member(item.project_id, userId, edit);
    return item;
  };
  const publicIssue = id => q(`SELECT i.*, p.key || '-' || i.number AS issue_key, u.name AS assignee_name, r.name AS reporter_name
    FROM issues i JOIN projects p ON p.id=i.project_id LEFT JOIN users u ON u.id=i.assignee_id JOIN users r ON r.id=i.reporter_id WHERE i.id=?`, id);

  return {
    close() { db.close(); },
    register({ name, email, password }) {
      name = required(name, 'Name', 80);
      email = required(email, 'Email', 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, 'Invalid email');
      if (typeof password !== 'string' || password.length < 10 || password.length > 128) throw new AppError(400, 'Password must be 10-128 characters');
      if (q('SELECT id FROM users WHERE email=?', email)) throw new AppError(409, 'Email already registered');
      const id = Number(run('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)', name, email, passwordHash(password)).lastInsertRowid);
      return { id, name, email };
    },
    login({ email, password }) {
      if (typeof email !== 'string' || typeof password !== 'string') throw new AppError(401, 'Invalid credentials');
      const user = q('SELECT * FROM users WHERE email=?', email.toLowerCase());
      if (!user || !verifyPassword(password, user.password_hash)) throw new AppError(401, 'Invalid credentials');
      const token = randomBytes(32).toString('hex');
      run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)', createHash('sha256').update(token).digest('hex'), user.id, Date.now() + 7 * 86400000);
      return { token, user: { id: user.id, name: user.name, email: user.email } };
    },
    session(token) {
      if (!token) throw new AppError(401, 'Sign in required');
      const hash = createHash('sha256').update(token).digest('hex');
      const user = q('SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?', hash, Date.now());
      if (!user) throw new AppError(401, 'Session expired');
      return user;
    },
    logout(token) { run('DELETE FROM sessions WHERE token_hash=?', createHash('sha256').update(token).digest('hex')); },
    createProject(userId, { name, key }) {
      name = required(name, 'Project name', 100);
      key = required(key, 'Project key', 8).toUpperCase();
      if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key)) throw new AppError(400, 'Project key must be 2-8 uppercase letters or digits, starting with a letter');
      if (q('SELECT id FROM projects WHERE key=?', key)) throw new AppError(409, 'Project key already exists');
      return transaction(() => {
        const id = Number(run('INSERT INTO projects(name,key,owner_id) VALUES(?,?,?)', name, key, userId).lastInsertRowid);
        run('INSERT INTO members(project_id,user_id,role) VALUES(?,?,?)', id, userId, 'owner');
        audit(id, null, userId, 'project.created', name);
        return { id, name, key, role: 'owner' };
      });
    },
    listProjects(userId) { return all('SELECT p.id,p.name,p.key,m.role,(SELECT COUNT(*) FROM issues i WHERE i.project_id=p.id) AS issue_count FROM projects p JOIN members m ON m.project_id=p.id WHERE m.user_id=? ORDER BY p.id DESC', userId); },
    addMember(projectId, actorId, { email, role }) {
      projectId = integer(projectId, 'Project ID');
      if (member(projectId, actorId).role !== 'owner') throw new AppError(403, 'Only the owner can manage members');
      if (!['editor', 'viewer'].includes(role)) throw new AppError(400, 'Role must be editor or viewer');
      const user = q('SELECT id,name,email FROM users WHERE email=?', required(email, 'Email', 254).toLowerCase());
      if (!user) throw new AppError(404, 'User not found');
      if (q('SELECT role FROM members WHERE project_id=? AND user_id=?', projectId, user.id)) throw new AppError(409, 'Already a member');
      run('INSERT INTO members(project_id,user_id,role) VALUES(?,?,?)', projectId, user.id, role);
      audit(projectId, null, actorId, 'member.added', `${user.email} as ${role}`);
      return { ...user, role };
    },
    listMembers(projectId, userId) { member(projectId, userId); return all('SELECT u.id,u.name,u.email,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.project_id=? ORDER BY m.role,u.name', projectId); },
    createIssue(projectId, userId, data) {
      projectId = integer(projectId, 'Project ID'); member(projectId, userId, true);
      const title = required(data.title, 'Title');
      const description = typeof data.description === 'string' ? data.description.trim().slice(0, 5000) : '';
      const priority = data.priority ?? 'medium';
      if (!PRIORITIES.includes(priority)) throw new AppError(400, 'Invalid priority');
      const assigneeId = data.assigneeId == null ? null : integer(data.assigneeId, 'Assignee ID');
      if (assigneeId) member(projectId, assigneeId);
      return transaction(() => {
        const number = q('SELECT COALESCE(MAX(number),0)+1 AS next FROM issues WHERE project_id=?', projectId).next;
        const id = Number(run('INSERT INTO issues(project_id,number,title,description,status,priority,assignee_id,reporter_id) VALUES(?,?,?,?,?,?,?,?)', projectId, number, title, description, 'backlog', priority, assigneeId, userId).lastInsertRowid);
        audit(projectId, id, userId, 'issue.created', title);
        return publicIssue(id);
      });
    },
    listIssues(projectId, userId, filters = {}) {
      member(projectId, userId);
      const where = ['i.project_id=?']; const args = [projectId];
      if (filters.status) { if (!STATUSES.includes(filters.status)) throw new AppError(400, 'Invalid status'); where.push('i.status=?'); args.push(filters.status); }
      if (filters.priority) { if (!PRIORITIES.includes(filters.priority)) throw new AppError(400, 'Invalid priority'); where.push('i.priority=?'); args.push(filters.priority); }
      if (filters.search) { where.push("(i.title LIKE ? ESCAPE '!' OR i.description LIKE ? ESCAPE '!')"); const term = `%${String(filters.search).slice(0, 100).replace(/[!%_]/g, '!$&')}%`; args.push(term, term); }
      const limit = Math.min(Math.max(Number.parseInt(filters.limit, 10) || 20, 1), 100);
      const offset = Math.max(Number.parseInt(filters.offset, 10) || 0, 0);
      const clause = where.join(' AND ');
      const total = q(`SELECT COUNT(*) AS n FROM issues i WHERE ${clause}`, ...args).n;
      const items = all(`SELECT i.*,p.key || '-' || i.number AS issue_key,u.name AS assignee_name FROM issues i JOIN projects p ON p.id=i.project_id LEFT JOIN users u ON u.id=i.assignee_id WHERE ${clause} ORDER BY CASE i.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, i.updated_at DESC, i.id DESC LIMIT ? OFFSET ?`, ...args, limit, offset);
      return { items, total, limit, offset };
    },
    getIssue(id, userId) { issue(id, userId); return { ...publicIssue(id), comments: all('SELECT c.*,u.name AS author_name FROM comments c JOIN users u ON u.id=c.author_id WHERE c.issue_id=? ORDER BY c.id', id), activity: all('SELECT a.*,u.name AS actor_name FROM activity a JOIN users u ON u.id=a.actor_id WHERE a.issue_id=? ORDER BY a.id DESC LIMIT 30', id) }; },
    updateIssue(id, userId, data) {
      const current = issue(id, userId, true);
      if (!Number.isSafeInteger(data.version)) throw new AppError(400, 'Version is required');
      if (data.version !== current.version) throw new AppError(409, 'Issue changed since you opened it; refresh and retry');
      const next = { title: current.title, description: current.description, status: current.status, priority: current.priority, assignee_id: current.assignee_id };
      if ('title' in data) next.title = required(data.title, 'Title');
      if ('description' in data) { if (typeof data.description !== 'string' || data.description.length > 5000) throw new AppError(400, 'Description must be at most 5000 characters'); next.description = data.description.trim(); }
      if ('priority' in data) { if (!PRIORITIES.includes(data.priority)) throw new AppError(400, 'Invalid priority'); next.priority = data.priority; }
      if ('status' in data && data.status !== current.status) { if (!TRANSITIONS[current.status].includes(data.status)) throw new AppError(400, `Cannot move from ${current.status} to ${data.status}`); next.status = data.status; }
      if ('assigneeId' in data) { next.assignee_id = data.assigneeId == null ? null : integer(data.assigneeId, 'Assignee ID'); if (next.assignee_id) member(current.project_id, next.assignee_id); }
      const changes = Object.keys(next).filter(k => next[k] !== current[k]).map(k => `${k}: ${String(current[k] ?? 'none')} -> ${String(next[k] ?? 'none')}`);
      if (!changes.length) return publicIssue(id);
      return transaction(() => {
        const result = run('UPDATE issues SET title=?,description=?,status=?,priority=?,assignee_id=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?', next.title, next.description, next.status, next.priority, next.assignee_id, id, data.version);
        if (!result.changes) throw new AppError(409, 'Issue changed since you opened it; refresh and retry');
        audit(current.project_id, id, userId, 'issue.updated', changes.join('; '));
        return publicIssue(id);
      });
    },
    addComment(id, userId, body) {
      const current = issue(id, userId, true);
      body = required(body, 'Comment', 2000);
      return transaction(() => { const commentId = Number(run('INSERT INTO comments(issue_id,author_id,body) VALUES(?,?,?)', id, userId, body).lastInsertRowid); audit(current.project_id, id, userId, 'comment.added', body.slice(0, 120)); return q('SELECT c.*,u.name AS author_name FROM comments c JOIN users u ON u.id=c.author_id WHERE c.id=?', commentId); });
    },
    analytics(projectId, userId) {
      member(projectId, userId);
      return { byStatus: all('SELECT status,COUNT(*) AS count FROM issues WHERE project_id=? GROUP BY status', projectId), byPriority: all('SELECT priority,COUNT(*) AS count FROM issues WHERE project_id=? GROUP BY priority', projectId), recentActivity: all('SELECT a.*,u.name AS actor_name,p.key AS project_key FROM activity a JOIN users u ON u.id=a.actor_id JOIN projects p ON p.id=a.project_id WHERE a.project_id=? ORDER BY a.id DESC LIMIT 15', projectId) };
    },
  };
}
