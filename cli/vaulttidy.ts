#!/usr/bin/env node
/**
 * VaultTidy CLI: scan/apply against a local vault directory.
 * Usage:
 *   vaulttidy scan <vaultPath> [--stale-days N] [--json]
 *   vaulttidy apply <vaultPath> [--stale-days N] [--dry-run] [--yes]
 */
import path from 'node:path';
import { promises as nodeFs } from 'node:fs';
import readline from 'node:readline';
import {
  scanVault, buildGraph, evaluateRules, buildQueue, buildProposals,
  BatchQueue, totalImpact, VERSION,
} from '@vaulttidy/core';
import { NodeVaultFS } from '@vaulttidy/core/src/node-fs';

export interface CliOptions {
  command: 'scan' | 'apply' | 'help' | 'version';
  vaultPath?: string;
  staleDays: number;
  json: boolean;
  dryRun: boolean;
  yes: boolean;
  staleDaysError?: string;
}

export function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { command: 'help', staleDays: 90, json: false, dryRun: false, yes: false };
  let staleDaysRaw: string | undefined;
  const args = [...argv];
  const cmd = args.shift();
  if (cmd === 'scan' || cmd === 'apply') opts.command = cmd;
  else if (cmd === '--version' || cmd === '-v' || cmd === 'version') opts.command = 'version';
  else if (cmd === '--help' || cmd === '-h' || cmd === 'help' || cmd === undefined) opts.command = 'help';
  else { opts.command = 'help'; }
  while (args.length) {
    const a = args.shift()!;
    if (a === '--stale-days' || a === '-s') { staleDaysRaw = args.shift(); opts.staleDays = Number(staleDaysRaw); }
    else if (a.startsWith('--stale-days=')) { staleDaysRaw = a.slice('--stale-days='.length); opts.staleDays = Number(staleDaysRaw); }
    else if (a === '--json') opts.json = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if (!a.startsWith('-') && !opts.vaultPath) opts.vaultPath = a;
  }
  if (staleDaysRaw !== undefined) {
    const n = Number(staleDaysRaw);
    if (staleDaysRaw.trim() === '' || !Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
      opts.staleDaysError = `invalid --stale-days value: "${staleDaysRaw}" (expected a non-negative integer)`;
      opts.staleDays = 90;
    }
  }
  return opts;
}

const HELP = `VaultTidy v${VERSION} — local-first vault tidy

Usage:
  vaulttidy scan <vaultPath> [--stale-days N] [--json]
  vaulttidy apply <vaultPath> [--stale-days N] [--dry-run] [--yes]

Commands:
  scan    Report flagged notes, impact score and proposals
  apply   Apply proposals (writes to the vault; use --dry-run to preview)

Options:
  --stale-days N   Days after which a note is stale (default 90)
  --json           Machine-readable output
  --dry-run        Record without writing (apply)
  --yes, -y        Apply without prompting
  --help, -h       Show this help
  --version, -v    Show version
`;

export async function run(
  argv: string[],
  out: (s: string) => void = (s) => console.log(s),
  ask: (question: string) => Promise<boolean> = defaultAsk,
): Promise<number> {
  const opts = parseArgs(argv);
  if (opts.command === 'help') { out(HELP); return 0; }
  if (opts.command === 'version') { out(VERSION); return 0; }
  if (opts.staleDaysError) { out(`Error: ${opts.staleDaysError}`); return 2; }
  if (!opts.vaultPath) { out('Error: vault path required\n\n' + HELP); return 2; }

  const vaultPath = path.resolve(opts.vaultPath);
  try {
    const st = await nodeFs.stat(vaultPath);
    if (!st.isDirectory()) throw new Error('not a directory');
  } catch {
    out(`Error: vault not found: ${vaultPath}`);
    return 2;
  }

  const fs = new NodeVaultFS(vaultPath);
  const scan = await scanVault(fs);
  const graph = buildGraph(scan);
  const ruleResult = evaluateRules(scan, graph, { staleDays: opts.staleDays });
  const queue = buildQueue(scan, graph, ruleResult);
  const proposals = buildProposals(scan, graph, ruleResult, { staleDays: opts.staleDays });
  const impact = totalImpact(queue);

  if (opts.json) {
    out(JSON.stringify({
      vault: vaultPath,
      total: scan.total,
      errors: scan.errors,
      flagged: queue.length,
      impact,
      proposals: proposals.map((p) => ({ id: p.id, type: p.type, path: p.path, title: p.title, description: p.description })),
    }, null, 2));
    return 0;
  }

  out(`VaultTidy v${VERSION} — ${vaultPath}`);
  out(`Scanned ${scan.total} notes (${scan.errors.length} errors)`);
  out(`Flagged ${queue.length} notes — impact score ${impact}`);
  for (const n of queue) {
    out(`  [${n.score}] ${n.path} — ${n.findings.map((f) => f.rule).join(', ')}`);
  }
  if (proposals.length === 0) { out('All clear — no proposals.'); return 0; }
  out('');
  out('Proposals:');
  for (const p of proposals) out(`  ${p.type.padEnd(14)} ${p.path} — ${p.description}`);

  if (opts.command === 'scan') return 0;

  // apply
  if (proposals.length === 0) return 0;
  if (!opts.yes && !opts.dryRun) {
    const ok = await ask(`Apply ${proposals.length} proposal(s) to ${vaultPath}? [y/N] `);
    if (!ok) { out('Aborted — no changes written.'); return 0; }
  }
  const batch = new BatchQueue(fs, proposals);
  batch.dryRun = opts.dryRun;
  await batch.applyAll();
  out('');
  out(opts.dryRun ? `Dry-run: ${batch.appliedCount} proposals recorded (no changes written).` : `Applied ${batch.appliedCount} proposals.`);
  return 0;
}

async function defaultAsk(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise<string>((resolve) => rl.question(question, resolve));
    return /^(y|yes)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;
if (isMain) {
  run(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}
