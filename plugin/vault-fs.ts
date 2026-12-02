/**
 * Obsidian-backed VaultFS adapter.
 * Implements the core VaultFS interface over an Obsidian Vault.
 */
import type { VaultFS } from '@vaulttidy/core';

/** Minimal structural type for the Obsidian Vault (avoids hard dependency for tests). */
export interface ObsidianVaultLike {
  getFiles(): { path: string; name: string; extension: string }[];
  read(file: { path: string }): Promise<string>;
  modify(file: { path: string }, content: string): Promise<void>;
  delete(file: { path: string }): Promise<void>;
  create?(path: string, content: string): Promise<unknown>;
}

export class ObsidianVaultFS implements VaultFS {
  constructor(private vault: ObsidianVaultLike) {}

  async list(dir: string) {
    const prefix = dir ? dir.replace(/\/+$/, '') + '/' : '';
    const entries = new Map<string, boolean>(); // name -> isDirectory
    for (const file of this.vault.getFiles()) {
      if (!file.path.startsWith(prefix)) continue;
      const rest = file.path.slice(prefix.length);
      const slash = rest.indexOf('/');
      if (slash === -1) {
        if (file.path.toLowerCase().endsWith('.md')) entries.set(file.name, false);
      } else {
        entries.set(rest.slice(0, slash), true);
      }
    }
    return [...entries.entries()].map(([name, isDirectory]) => ({ name, isDirectory }));
  }

  async readFile(path: string) {
    const file = this.vault.getFiles().find((f) => f.path === path);
    if (!file) throw new Error(`File not found: ${path}`);
    return this.vault.read(file);
  }

  async writeFile(path: string, content: string) {
    const file = this.vault.getFiles().find((f) => f.path === path);
    if (file) {
      await this.vault.modify(file, content);
    } else {
      if (!this.vault.create) throw new Error(`Cannot create file: ${path}`);
      await this.vault.create(path, content);
    }
  }

  async deleteFile(path: string) {
    const file = this.vault.getFiles().find((f) => f.path === path);
    if (!file) throw new Error(`File not found: ${path}`);
    await this.vault.delete(file);
  }
}
