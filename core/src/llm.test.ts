import { describe, it, expect } from 'vitest';
import { OllamaLLM, fallbackRewriteSuggestion, suggestRewrite, enrichRewriteProposals } from './llm';
import type { NoteFile } from './scanner';
import type { ActionProposal } from './actions';

const note: NoteFile = {
  path: 'a/note.md',
  name: 'note',
  content: '# Note\n\nSome body text about the topic.\n',
  frontmatter: { fields: {}, dates: {} },
  wikilinks: [],
  dates: {},
};

describe('fallbackRewriteSuggestion', () => {
  it('produces a suggestion mentioning the note', () => {
    const s = fallbackRewriteSuggestion(note);
    expect(s).toContain('Note');
  });
});

describe('suggestRewrite', () => {
  it('uses LLM when available', async () => {
    const llm = { generate: async () => '- update summary\n- check links' };
    const r = await suggestRewrite(note, llm);
    expect(r.source).toBe('llm');
    expect(r.suggestion).toContain('update summary');
  });

  it('falls back when LLM throws', async () => {
    const llm = { generate: async () => { throw new Error('down'); } };
    const r = await suggestRewrite(note, llm);
    expect(r.source).toBe('fallback');
  });

  it('falls back when no LLM given', async () => {
    const r = await suggestRewrite(note);
    expect(r.source).toBe('fallback');
  });
});

describe('enrichRewriteProposals', () => {
  it('adds suggestions to rewrite proposals only', async () => {
    const proposals: ActionProposal[] = [
      { id: 'rewrite:a/note.md', type: 'rewrite', path: 'a/note.md', title: 't', description: 'd', preview: '', changes: [] },
      { id: 'link:b.md', type: 'link', path: 'b.md', title: 't', description: 'd', preview: '', changes: [] },
    ];
    const out = await enrichRewriteProposals(proposals, [note]);
    expect(out[0].suggestion).toBeTruthy();
    expect(out[0].suggestionSource).toBe('fallback');
    expect(out[1].suggestion).toBeUndefined();
  });
});

describe('OllamaLLM', () => {
  it('throws on non-OK response', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = async () => new Response('err', { status: 500 });
    try {
      await expect(new OllamaLLM({ baseUrl: 'http://x' }).generate('p')).rejects.toThrow();
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('parses response body', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ response: 'hello' }), { status: 200 });
    try {
      const r = await new OllamaLLM({ baseUrl: 'http://x' }).generate('p');
      expect(r).toBe('hello');
    } finally {
      globalThis.fetch = orig;
    }
  });
});
