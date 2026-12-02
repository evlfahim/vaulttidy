import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, run } from './vaulttidy';

describe('parseArgs', () => {
  it('parses scan command with options', () => {
    const o = parseArgs(['scan', '/tmp/vault', '--stale-days', '30', '--json']);
    expect(o.command).toBe('scan');
    expect(o.vaultPath).toBe('/tmp/vault');
    expect(o.staleDays).toBe(30);
    expect(o.json).toBe(true);
  });
  it('parses apply with dry-run and yes', () => {
    const o = parseArgs(['apply', '/tmp/v', '--dry-run', '-y']);
    expect(o.command).toBe('apply');
    expect(o.dryRun).toBe(true);
    expect(o.yes).toBe(true);
  });
  it('defaults to help', () => {
    expect(parseArgs([]).command).toBe('help');
  });
});

describe('run', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vaulttidy-cli-'));
    await fs.writeFile(path.join(dir, 'index.md'), '# Home\n');
    await fs.writeFile(path.join(dir, 'Old.md'), '---\nupdated: 2020-01-01\n---\n# Old\n');
  });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('scan prints report', async () => {
    const lines: string[] = [];
    const code = await run(['scan', dir], (s) => lines.push(s));
    expect(code).toBe(0);
    expect(lines.join('\n')).toContain('Flagged');
  });

  it('scan --json outputs parseable JSON', async () => {
    const lines: string[] = [];
    await run(['scan', dir, '--json'], (s) => lines.push(s));
    const data = JSON.parse(lines.join('\n'));
    expect(data.total).toBe(2);
    expect(Array.isArray(data.proposals)).toBe(true);
  });

  it('apply writes changes', async () => {
    const lines: string[] = [];
    const code = await run(['apply', dir, '--yes'], (s) => lines.push(s));
    expect(code).toBe(0);
    const archived = await fs.readFile(path.join(dir, 'archive', 'Old.md'), 'utf8');
    expect(archived).toContain('# Old');
    await expect(fs.access(path.join(dir, 'Old.md'))).rejects.toThrow();
  });

  it('apply --dry-run does not write', async () => {
    const before = await fs.readFile(path.join(dir, 'Old.md'), 'utf8');
    await run(['apply', dir, '--dry-run'], () => {});
    const after = await fs.readFile(path.join(dir, 'Old.md'), 'utf8');
    expect(after).toBe(before);
  });
});
