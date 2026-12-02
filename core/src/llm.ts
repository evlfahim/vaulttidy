/**
 * Optional local LLM (Ollama) for rewrite suggestions, with rule-based fallback.
 * Pure TypeScript, no UI imports. Uses global fetch (Node 18+ / browsers).
 */
import type { NoteFile } from './scanner';
import type { ActionProposal } from './actions';

export interface LLMClient {
  /** Generate a completion for a prompt. Throws on failure. */
  generate(prompt: string): Promise<string>;
}

export interface OllamaConfig {
  /** Base URL of the Ollama server (default http://localhost:11434). */
  baseUrl?: string;
  /** Model name (default 'llama3.2'). */
  model?: string;
  /** Request timeout in ms (default 30000). */
  timeoutMs?: number;
}

/** Minimal Ollama /api/generate client. */
export class OllamaLLM implements LLMClient {
  constructor(private config: OllamaConfig = {}) {}

  async generate(prompt: string): Promise<string> {
    const baseUrl = (this.config.baseUrl ?? 'http://localhost:11434').replace(/\/$/, '');
    const model = this.config.model ?? 'llama3.2';
    const timeoutMs = this.config.timeoutMs ?? 30000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt, stream: false }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Ollama responded ${res.status}`);
      const data = (await res.json()) as { response?: string };
      const text = (data.response ?? '').trim();
      if (!text) throw new Error('Ollama returned empty response');
      return text;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Rule-based fallback suggestion (no LLM needed). */
export function fallbackRewriteSuggestion(note: NoteFile): string {
  const heading = note.content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const firstPara = note.content
    .split(/\r?\n\r?\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('---') && !p.startsWith('-'));
  const summary = firstPara ? firstPara.slice(0, 160) : 'No body content found';
  return `Rewrite "${heading ?? note.name}": refresh the summary ("${summary}"), re-check links and dates, and mark reviewed.`;
}

function buildPrompt(note: NoteFile): string {
  const body = note.content.slice(0, 4000);
  return [
    'You are a vault hygiene assistant. Suggest a short rewrite plan for this stale note.',
    'Reply with 2-4 bullet points: what to update, what to verify, what to archive.',
    '',
    `Note: ${note.path}`,
    '---',
    body,
  ].join('\n');
}

/**
 * Get a rewrite suggestion for a note. Uses the LLM when available,
 * otherwise falls back to a rule-based suggestion. Never throws.
 */
export async function suggestRewrite(
  note: NoteFile,
  llm?: LLMClient,
): Promise<{ suggestion: string; source: 'llm' | 'fallback' }> {
  if (llm) {
    try {
      const text = await llm.generate(buildPrompt(note));
      return { suggestion: text, source: 'llm' };
    } catch {
      // fall through to rule-based
    }
  }
  return { suggestion: fallbackRewriteSuggestion(note), source: 'fallback' };
}

/**
 * Enrich rewrite proposals with LLM/fallback suggestions.
 * Mutates a copy of the proposals; original objects are untouched.
 */
export async function enrichRewriteProposals(
  proposals: ActionProposal[],
  notes: NoteFile[],
  llm?: LLMClient,
): Promise<ActionProposal[]> {
  const notesByPath = new Map(notes.map((n) => [n.path, n]));
  const out: ActionProposal[] = [];
  for (const p of proposals) {
    if (p.type !== 'rewrite') {
      out.push(p);
      continue;
    }
    const note = notesByPath.get(p.path);
    if (!note) {
      out.push(p);
      continue;
    }
    const { suggestion, source } = await suggestRewrite(note, llm);
    out.push({ ...p, suggestion, suggestionSource: source });
  }
  return out;
}
