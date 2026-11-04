const $ = id => document.getElementById(id);
const state = { token: localStorage.getItem('shipboard_token'), user: null, projects: [], project: null, members: [], issues: [], total: 0, offset: 0, analytics: null, authMode: 'login', modalSave: null };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const label = value => ({ backlog: 'Backlog', in_progress: 'In progress', in_review: 'In review', done: 'Done' })[value] ?? value;
const date = value => value ? new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString() : '';
let toastTimer;
function toast(message) { const el = $('toast'); el.textContent = message; el.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.display = 'none', 4000); }
async function api(path, method = 'GET', payload) {
  const response = await fetch('/api' + path, { method, headers: { ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}) }, body: payload ? JSON.stringify(payload) : undefined });
  const data = await response.json();
  if (!response.ok) { if (response.status === 401 && path !== '/login') signOut(); throw new Error(data.error || 'Request failed'); }
  return data;
}
function signOut() { state.token = null; state.user = null; localStorage.removeItem('shipboard_token'); $('workspace').hidden = true; $('auth').hidden = false; $('account').textContent = ''; }
function openModal({ eyebrow = '', title, fields, submit = 'Save', onSave }) { $('modalEyebrow').textContent = eyebrow; $('modalTitle').textContent = title; $('modalFields').innerHTML = fields; $('modalSubmit').textContent = submit; state.modalSave = onSave; $('modal').showModal(); }
function closeModal() { $('modal').close(); state.modalSave = null; }
function field(name, title, value = '', options = {}) {
  if (options.type === 'select') return `<label>${esc(title)}<select name="${esc(name)}">${options.choices.map(([key, text]) => `<option value="${esc(key)}" ${String(key) === String(value) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
  if (options.type === 'textarea') return `<label>${esc(title)}<textarea name="${esc(name)}" maxlength="5000">${esc(value)}</textarea></label>`;
  return `<label>${esc(title)}<input name="${esc(name)}" value="${esc(value)}" ${options.required === false ? '' : 'required'} maxlength="${options.max ?? 160}"></label>`;
}
function formData() { return Object.fromEntries(new FormData($('modalForm'))); }
async function loadProjects() {
  state.projects = await api('/projects');
  if (state.project) state.project = state.projects.find(x => x.id === state.project.id) || null;
  $('projectList').innerHTML = state.projects.map(p => `<button class="project-link ${state.project?.id === p.id ? 'active' : ''}" data-project="${p.id}"><span>${esc(p.name)}</span><small>${p.issue_count}</small></button>`).join('') || '<p class="muted">No projects yet.</p>';
  $('emptyState').hidden = !!state.project;
  $('projectView').hidden = !state.project;
  $('manageMembers').hidden = !state.project || state.project.role !== 'owner';
  $('newIssue').hidden = !state.project || state.project.role === 'viewer';
  $('projectHeading').textContent = state.project?.name || 'Projects';
  $('projectSub').textContent = state.project ? `${state.project.key} · ${state.project.role} access` : 'Choose or create a project to organize your work.';
  if (state.project) await loadBoard();
}
async function loadBoard() {
  const id = state.project.id;
  const params = new URLSearchParams({ limit: '40', offset: String(state.offset) });
  for (const [key, el] of [['search', $('search')], ['status', $('statusFilter')], ['priority', $('priorityFilter')]]) if (el.value) params.set(key, el.value);
  const [page, analytics, members] = await Promise.all([api(`/projects/${id}/issues?${params}`), api(`/projects/${id}/analytics`), api(`/projects/${id}/members`)]);
  state.issues = page.items; state.total = page.total; state.analytics = analytics; state.members = members;
  const counts = Object.fromEntries(analytics.byStatus.map(x => [x.status, x.count]));
  $('stats').innerHTML = [['Total issues', Object.values(counts).reduce((a, b) => a + b, 0)], ['In progress', counts.in_progress || 0], ['In review', counts.in_review || 0], ['Completed', counts.done || 0]].map(([name, number]) => `<div class="stat card"><strong>${number}</strong><span>${name}</span></div>`).join('');
  $('board').innerHTML = ['backlog', 'in_progress', 'in_review', 'done'].map(status => `<div class="column"><div class="column-head"><span>${label(status)}</span><span>${state.issues.filter(x => x.status === status).length}</span></div>${state.issues.filter(x => x.status === status).map(x => `<button class="issue-card" data-issue="${x.id}"><span class="issue-key">${esc(x.issue_key)}</span><strong>${esc(x.title)}</strong><span class="issue-meta"><span class="pill ${esc(x.priority)}">${esc(x.priority)}</span><span class="avatar" title="${esc(x.assignee_name || 'Unassigned')}">${esc((x.assignee_name || '?').slice(0, 2).toUpperCase())}</span></span></button>`).join('') || '<p class="muted">No issues</p>'}</div>`).join('');
  $('issueCount').textContent = `${state.total} issues · showing ${state.total ? state.offset + 1 : 0}-${Math.min(state.offset + 40, state.total)}`;
  $('prevPage').disabled = state.offset === 0;
  $('nextPage').disabled = state.offset + 40 >= state.total;
  $('activity').innerHTML = analytics.recentActivity.map(x => `<div class="activity-row"><b>${esc(x.actor_name)}</b> ${esc(x.action.replaceAll('.', ' '))} <span>${esc(x.detail)}</span><small>${date(x.created_at)}</small></div>`).join('') || '<p class="muted">No activity yet.</p>';
}
async function showIssue(id) {
  const item = await api(`/issues/${id}`);
  const canEdit = state.project.role !== 'viewer';
  const nextStatuses = { backlog: ['in_progress'], in_progress: ['backlog', 'in_review'], in_review: ['in_progress', 'done'], done: ['in_review'] }[item.status];
  const detail = `<div class="detail-meta"><span>Reporter: ${esc(item.reporter_name)}</span><span>Created: ${date(item.created_at)}</span></div><div class="detail-block"><h3>Description</h3><p>${esc(item.description || 'No description')}</p></div><div class="field-row">${field('status', 'Status', item.status, { type: 'select', choices: [[item.status, label(item.status)], ...nextStatuses.map(x => [x, label(x)])] })}${field('priority', 'Priority', item.priority, { type: 'select', choices: ['low', 'medium', 'high', 'critical'].map(x => [x, x[0].toUpperCase() + x.slice(1)]) })}</div>${field('assigneeId', 'Assignee', item.assignee_id ?? '', { type: 'select', choices: [['', 'Unassigned'], ...state.members.map(m => [m.id, m.name])] })}<div class="detail-block"><h3>Comments</h3>${item.comments.map(c => `<div class="comment"><b>${esc(c.author_name)}</b> · ${date(c.created_at)}<p>${esc(c.body)}</p></div>`).join('') || '<p class="muted">No comments yet.</p>'}${canEdit ? '<label>Add comment<textarea name="comment" maxlength="2000"></textarea></label>' : ''}</div><div class="detail-block"><h3>Activity trail</h3>${item.activity.map(a => `<div class="activity-row"><b>${esc(a.actor_name)}</b> ${esc(a.action.replaceAll('.', ' '))}: ${esc(a.detail)}</div>`).join('')}</div>`;
  openModal({ eyebrow: item.issue_key, title: item.title, fields: detail, submit: canEdit ? 'Save changes' : 'Close', onSave: async () => { if (!canEdit) return; const data = formData(); const payload = { version: item.version, status: data.status, priority: data.priority, assigneeId: data.assigneeId ? Number(data.assigneeId) : null }; if (data.status !== item.status || data.priority !== item.priority || payload.assigneeId !== item.assignee_id) await api(`/issues/${id}`, 'PATCH', payload); if (data.comment?.trim()) await api(`/issues/${id}/comments`, 'POST', { body: data.comment.trim() }); await loadBoard(); toast('Issue updated'); } });
}
async function signedIn(user) { state.user = user; $('auth').hidden = true; $('workspace').hidden = false; $('account').innerHTML = `<div class="account"><span>${esc(user.name)}</span><button id="signOut" class="quiet">Sign out</button></div>`; await loadProjects(); }

$('loginTab').onclick = () => { state.authMode = 'login'; $('nameWrap').hidden = true; $('loginTab').classList.add('selected'); $('registerTab').classList.remove('selected'); };
$('registerTab').onclick = () => { state.authMode = 'register'; $('nameWrap').hidden = false; $('registerTab').classList.add('selected'); $('loginTab').classList.remove('selected'); };
$('authForm').onsubmit = async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.target)); try { if (state.authMode === 'register') await api('/register', 'POST', data); const login = await api('/login', 'POST', data); state.token = login.token; localStorage.setItem('shipboard_token', state.token); await signedIn(login.user); toast('Welcome to ShipBoard'); } catch (error) { toast(error.message); } };
$('account').onclick = event => { if (event.target.id === 'signOut') { api('/logout', 'POST').catch(() => {}); signOut(); } };
$('projectList').onclick = async event => { const button = event.target.closest('[data-project]'); if (!button) return; state.project = state.projects.find(x => x.id === Number(button.dataset.project)); state.offset = 0; try { await loadProjects(); } catch (error) { toast(error.message); } };
$('newProject').onclick = () => openModal({ eyebrow: 'NEW PROJECT', title: 'Create a workspace', fields: field('name', 'Project name') + field('key', 'Short key (2-8 letters or digits)', '', { max: 8 }), submit: 'Create project', onSave: async () => { const project = await api('/projects', 'POST', formData()); state.project = project; await loadProjects(); toast('Project created'); } });
$('newIssue').onclick = () => openModal({ eyebrow: state.project.key, title: 'Create an issue', fields: field('title', 'Title') + field('description', 'Description', '', { type: 'textarea' }) + `<div class="field-row">${field('priority', 'Priority', 'medium', { type: 'select', choices: ['low', 'medium', 'high', 'critical'].map(x => [x, x]) })}${field('assigneeId', 'Assignee', '', { type: 'select', choices: [['', 'Unassigned'], ...state.members.map(m => [m.id, m.name])] })}</div>`, submit: 'Create issue', onSave: async () => { const data = formData(); await api(`/projects/${state.project.id}/issues`, 'POST', { ...data, assigneeId: data.assigneeId ? Number(data.assigneeId) : null }); await loadProjects(); toast('Issue created'); } });
$('manageMembers').onclick = () => openModal({ eyebrow: state.project.key, title: 'Add a teammate', fields: field('email', 'Registered email') + field('role', 'Role', 'editor', { type: 'select', choices: [['editor', 'Editor'], ['viewer', 'Viewer']] }) + `<div class="detail-block"><h3>Current members</h3>${state.members.map(m => `<div class="activity-row"><b>${esc(m.name)}</b> · ${esc(m.email)} <small>${esc(m.role)}</small></div>`).join('')}</div>`, submit: 'Add member', onSave: async () => { await api(`/projects/${state.project.id}/members`, 'POST', formData()); await loadBoard(); toast('Member added'); } });
$('board').onclick = event => { const button = event.target.closest('[data-issue]'); if (button) showIssue(Number(button.dataset.issue)).catch(error => toast(error.message)); };
let searchTimer;
$('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.offset = 0; loadBoard().catch(error => toast(error.message)); }, 250); };
for (const id of ['statusFilter', 'priorityFilter']) $(id).onchange = () => { state.offset = 0; loadBoard().catch(error => toast(error.message)); };
$('prevPage').onclick = () => { state.offset = Math.max(0, state.offset - 40); loadBoard().catch(error => toast(error.message)); };
$('nextPage').onclick = () => { state.offset += 40; loadBoard().catch(error => toast(error.message)); };
$('closeModal').onclick = closeModal; $('cancelModal').onclick = closeModal;
$('modalForm').onsubmit = async event => { event.preventDefault(); if (!state.modalSave) return; const button = $('modalSubmit'); button.disabled = true; try { await state.modalSave(); closeModal(); } catch (error) { toast(error.message); } finally { button.disabled = false; } };
if (state.token) api('/me').then(signedIn).catch(() => signOut());
