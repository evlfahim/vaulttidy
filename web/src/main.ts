import { VERSION, scanVault, buildGraph, evaluateRules, buildQueue, buildProposals, BatchQueue, MemoryVaultFS, enrichRewriteProposals, OllamaLLM } from '@vaulttidy/core';

const SAMPLE: Record<string, string> = {
  'index.md': '# Home\n\n## Linked notes\n- [[Project Alpha]]\n',
  'Project Alpha.md': '---\ncreated: 2025-01-10\n---\n# Project Alpha\n\nLinks to [[Beta]].\n',
  'Beta.md': '---\nreviewed: 2025-06-01\n---\n# Beta\n\nNo links here.\n',
  'Old Note.md': '---\nupdated: 2024-01-01\n---\n# Old Note\n\nStale content.\n',
  'Orphan.md': '# Orphan\n\nNo frontmatter, no links.\n',
};

const app = document.getElementById('app')!;

function sampleVault(): MemoryVaultFS {
  return new MemoryVaultFS(SAMPLE);
}

interface State {
  fs: MemoryVaultFS;
  queue: BatchQueue | null;
  proposals: ReturnType<typeof buildProposals>;
  queueScored: ReturnType<typeof buildQueue>;
  dryRun: boolean;
  busy: boolean;
}

const state: State = { fs: sampleVault(), queue: null, proposals: [], queueScored: [], dryRun: false, busy: false };

async function refresh() {
  const scan = await scanVault(state.fs);
  const graph = buildGraph(scan);
  const ruleResult = evaluateRules(scan, graph, { staleDays: 90 });
  state.queueScored = buildQueue(scan, graph, ruleResult);
  const raw = buildProposals(scan, graph, ruleResult, { staleDays: 90 });
  state.proposals = await enrichRewriteProposals(raw, scan.notes, new OllamaLLM());
  state.queue = new BatchQueue(state.fs, state.proposals);
  state.queue.dryRun = state.dryRun;
  render();
}

function typeBadge(t: string): string {
  return `<span class="badge badge-${t}">${t}</span>`;
}

function render() {
  const q = state.queue;
  const total = state.queueScored.reduce((s, n) => s + n.score, 0);
  const applied = q?.appliedCount ?? 0;
  const pending = q?.pendingCount ?? 0;
  app.innerHTML = `
    <main class="wrap">
      <header>
        <h1>VaultTidy <span class="ver">v${VERSION}</span></h1>
        <p class="tag">Local-first vault tidy — flags stale, unlinked or unreviewed notes and proposes one-click fixes.</p>
        <div class="stats">
          <div class="stat"><b>${state.queueScored.length}</b><span>flagged notes</span></div>
          <div class="stat"><b>${total}</b><span>impact score</span></div>
          <div class="stat"><b>${applied}</b><span>applied</span></div>
          <div class="stat"><b>${pending}</b><span>pending</span></div>
        </div>
        <div class="controls">
          <label class="switch"><input type="checkbox" id="dryrun" ${state.dryRun ? 'checked' : ''}/> Dry-run mode</label>
          <button id="apply-all" class="btn primary">Apply all</button>
          <button id="undo" class="btn">Undo last</button>
          <button id="reset" class="btn ghost">Reset vault</button>
        </div>
      </header>
      <section class="queue">
        ${state.proposals.length === 0 ? '<p class="empty">All clear — no proposals.</p>' : state.proposals.map((p) => {
          const applied = q?.isApplied(p.id);
          const scored = state.queueScored.find((n) => n.path === p.path);
          return `
            <article class="card ${applied ? 'done' : ''}">
              <div class="card-head">
                ${typeBadge(p.type)}
                <h2>${escapeHtml(p.title)}</h2>
                ${scored ? `<span class="score">${scored.score} pts</span>` : ''}
              </div>
              <p class="desc">${escapeHtml(p.description)}</p>
              ${p.suggestion ? `<div class="suggestion"><span class="sug-src">${p.suggestionSource === 'llm' ? 'LLM' : 'rule-based'}</span>${escapeHtml(p.suggestion)}</div>` : ''}
              <pre class="diff">${escapeHtml(p.preview)}</pre>
              <div class="card-foot">
                <span class="path">${escapeHtml(p.path)}</span>
                <button class="btn small" data-apply="${escapeHtml(p.id)}" ${applied ? 'disabled' : ''}>${applied ? 'Applied ✓' : 'Apply'}</button>
              </div>
            </article>`;
        }).join('')}
      </section>
    </main>`;

  app.querySelector('#dryrun')?.addEventListener('change', (e) => {
    state.dryRun = (e.target as HTMLInputElement).checked;
    if (state.queue) state.queue.dryRun = state.dryRun;
    render();
  });
  app.querySelector('#apply-all')?.addEventListener('click', async () => {
    if (!state.queue) return;
    await state.queue.applyAll();
    render();
  });
  app.querySelector('#undo')?.addEventListener('click', async () => {
    if (!state.queue) return;
    await state.queue.undo();
    render();
  });
  app.querySelector('#reset')?.addEventListener('click', async () => {
    state.fs = sampleVault();
    await refresh();
  });
  app.querySelectorAll('[data-apply]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = (btn as HTMLElement).dataset.apply!;
      if (!state.queue) return;
      await state.queue.apply(id);
      render();
    });
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

refresh();
