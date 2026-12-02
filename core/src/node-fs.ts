import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { VaultFS } from './scanner';

/** Node-backed VaultFS rooted at a vault directory. */
export class NodeVaultFS implements VaultFS {
  constructor(private root: string) {}
  async list(dir: string) {
    const abs = path.join(this.root, dir);
    const dirents = await fs.readdir(abs, { withFileTypes: true });
    return dirents.map((d) => ({ name: d.name, isDirectory: d.isDirectory() }));
  }
  async readFile(filePath: string) {
    return fs.readFile(path.join(this.root, filePath), 'utf8');
  }
}
