/**
 * 子代理页：列表、新建、编辑改名、删除。
 */
import { api, ckAlert, ckConfirm, escapeHtml, escapeAttr } from '../shared.js';
import { addRecent } from '../recent.js';

export async function loadAgents(): Promise<void> {
  const listEl = document.getElementById('agent-list');
  if (!listEl || !api.listAgents) return;
  try {
    const r = await api.listAgents();
    const agents = (r && r.success) ? r.agents : [];
    if (!agents || agents.length === 0) {
      listEl.innerHTML = '<div class="ck-list-empty">No subagents found<br>(.cuckoo/agents/ or ~/.cuckoo/agents/)</div>';
      return;
    }
    const agentCard = (a: any) =>
      '<div class="ck-skill-item ck-agent-item" data-name="' + escapeHtml(a.name) + '" data-path="' + escapeAttr(a.agentPath) + '"><div class="ck-skill-top"><span class="ck-skill-name">' + escapeHtml(a.name) + '</span><div class="ck-agent-actions"><button class="ck-snip-icon-btn" data-edit-agent="' + escapeAttr(a.agentPath) + '" title="Edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button><button class="ck-snip-icon-btn danger" data-del-agent="' + escapeAttr(a.agentPath) + '" title="Delete"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button></div></div><div class="ck-skill-desc">' + escapeHtml(a.description || '(No description)') + '</div></div>';
    const userAgents = agents.filter((a: any) => a.source !== 'project');
    const projAgents = agents.filter((a: any) => a.source === 'project');
    let html = '';
    if (userAgents.length) html += '<div class="ck-mcp-group-title">User level</div>' + userAgents.map(agentCard).join('');
    if (projAgents.length) html += '<div class="ck-mcp-group-title">Project level</div>' + projAgents.map(agentCard).join('');
    listEl.innerHTML = html;
    listEl.querySelectorAll('.ck-skill-item').forEach((el: any) => {
      el.addEventListener('click', async (e: any) => {
        if (e.target.closest('[data-edit-agent]') || e.target.closest('[data-del-agent]')) return;
        if (api.appendSnippet) {
          try { await api.appendSnippet('Please use ' + el.dataset.name + ' subagent'); } catch (_) { /* ignore */ }
        }
        addRecent('agent', el.dataset.name);
      });
    });
    listEl.querySelectorAll('[data-edit-agent]').forEach((btn: any) => {
      btn.addEventListener('click', (e: any) => {
        e.stopPropagation();
        const cardEl = btn.closest('.ck-agent-item');
        openAgentEditModal(btn.dataset.editAgent, cardEl ? cardEl.dataset.name : '');
      });
    });
    listEl.querySelectorAll('[data-del-agent]').forEach((btn: any) => {
      btn.addEventListener('click', async (e: any) => {
        e.stopPropagation();
        if (!(await ckConfirm('Are you sure you want to delete this subagent file? This action cannot be undone.'))) return;
        if (!api.deleteAgentFile) return;
        try {
          const r = await api.deleteAgentFile(btn.dataset.delAgent);
          if (r && r.success) loadAgents();
          else await ckAlert((r && r.error) || 'Delete failed');
        } catch (err: any) { await ckAlert('Delete failed: ' + (err.message || err)); }
      });
    });
  } catch (_) {
    listEl.innerHTML = '<div class="ck-list-empty">failed to load</div>';
  }
}

// ===== 新建 / 编辑 弹窗 =====
let agentEditPath = '';

function openAgentModal(): void {
  const modal = document.getElementById('agent-modal');
  if (!modal) return;
  agentEditPath = '';
  const title = document.getElementById('agent-modal-title');
  if (title) title.textContent = 'New Subagent';
  const nameEl = document.getElementById('agent-name') as any;
  if (nameEl) nameEl.value = '';
  const scopeField = document.getElementById('agent-scope-field');
  if (scopeField) scopeField.style.display = '';
  const tip = document.getElementById('agent-modal-tip');
  if (tip) tip.textContent = 'After generating the template, it will be opened with the system default program. You can edit and save it directly.';
  const createBtn = document.getElementById('agent-create');
  if (createBtn) createBtn.textContent = 'Create and Open';
  document.getElementById('agent-open-file')?.classList.add('cuckoo-hidden');
  modal.classList.remove('cuckoo-hidden');
  nameEl?.focus();
}

function openAgentEditModal(agentPath: string, curName: string): void {
  const modal = document.getElementById('agent-modal');
  if (!modal) return;
  agentEditPath = agentPath || '';
  const title = document.getElementById('agent-modal-title');
  if (title) title.textContent = 'Edit subagent';
  const nameEl = document.getElementById('agent-name') as any;
  if (nameEl) nameEl.value = curName || '';
  const scopeField = document.getElementById('agent-scope-field');
  if (scopeField) scopeField.style.display = 'none';
  const tip = document.getElementById('agent-modal-tip');
  if (tip) tip.textContent = 'Renaming will rename the file; Open Content edits the prompt with the system app.';
  const createBtn = document.getElementById('agent-create');
  if (createBtn) createBtn.textContent = 'Save name';
  document.getElementById('agent-open-file')?.classList.remove('cuckoo-hidden');
  modal.classList.remove('cuckoo-hidden');
  nameEl?.focus();
}

function closeAgentModal(): void {
  document.getElementById('agent-modal')?.classList.add('cuckoo-hidden');
}

document.getElementById('agent-new')?.addEventListener('click', openAgentModal);
document.getElementById('agent-cancel')?.addEventListener('click', closeAgentModal);
document.getElementById('agent-refresh')?.addEventListener('click', loadAgents);

document.getElementById('agent-open-file')?.addEventListener('click', async () => {
  if (!agentEditPath || !api.openAgentFile) return;
  try {
    const r = await api.openAgentFile(agentEditPath);
    if (r && !r.success) await ckAlert((r && r.error) || 'Failed to open');
  } catch (err: any) { await ckAlert('Failed to open: ' + (err.message || err)); }
});

document.getElementById('agent-create')?.addEventListener('click', async (e: any) => {
  const btn = e.currentTarget;
  const name = ((document.getElementById('agent-name') as any) || {}).value || '';
  if (!name.trim()) { await ckAlert('Please enter a name'); return; }
  btn.disabled = true;
  try {
    if (agentEditPath) {
      if (!api.renameAgent) return;
      const rr = await api.renameAgent(agentEditPath, name.trim());
      if (rr && rr.success) { closeAgentModal(); loadAgents(); }
      else await ckAlert((rr && rr.error) || 'Save failed');
    } else {
      if (!api.createAgentFile) return;
      const scope = ((document.getElementById('agent-scope') as any) || {}).value || 'project';
      const r = await api.createAgentFile(name.trim(), scope);
      if (r && r.success) {
        closeAgentModal();
        await ckAlert('Created: ' + r.name + '.md\n(Opened with system default app, click Refresh after editing and saving to see it)');
        loadAgents();
      } else {
        await ckAlert((r && r.error) || 'Failed to create');
      }
    }
  } catch (e2: any) {
    await ckAlert('Operation failed: ' + (e2.message || e2));
  }
  btn.disabled = false;
});
