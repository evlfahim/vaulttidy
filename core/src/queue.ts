/**
 * Batch queue: applies action proposals with undo and dry-run support.
 * Pure TypeScript, no UI imports.
 */
import type { VaultFS } from './scanner';
import type { ActionProposal } from './actions';
import { applyProposal } from './actions';

export interface AppliedRecord {
  proposalId: string;
  /** path -> previous content (undefined = file did not exist) */
  previous: Map<string, string | undefined>;
  dryRun: boolean;
}

export class BatchQueue {
  private fs: VaultFS;
  private proposals: ActionProposal[];
  private appliedIds = new Set<string>();
  private undoStack: AppliedRecord[] = [];
  dryRun = false;

  constructor(fs: VaultFS, proposals: ActionProposal[]) {
    this.fs = fs;
    this.proposals = proposals;
  }

  get all(): ActionProposal[] {
    return this.proposals;
  }

  isApplied(id: string): boolean {
    return this.appliedIds.has(id);
  }

  get appliedCount(): number {
    return this.appliedIds.size;
  }

  get pendingCount(): number {
    return this.proposals.length - this.appliedIds.size;
  }

  /** Snapshot previous content for every path touched by the proposal. */
  private async snapshot(proposal: ActionProposal): Promise<Map<string, string | undefined>> {
    const previous = new Map<string, string | undefined>();
    for (const change of proposal.changes) {
      if (previous.has(change.path)) continue;
      try {
        previous.set(change.path, await this.fs.readFile(change.path));
      } catch {
        previous.set(change.path, undefined);
      }
    }
    return previous;
  }

  /** Apply a single proposal. In dry-run mode, records without writing. */
  async apply(id: string): Promise<void> {
    if (this.appliedIds.has(id)) return;
    const proposal = this.proposals.find((p) => p.id === id);
    if (!proposal) throw new Error(`Unknown proposal: ${id}`);
    const previous = await this.snapshot(proposal);
    if (!this.dryRun) {
      await applyProposal(this.fs, proposal);
    }
    this.appliedIds.add(id);
    this.undoStack.push({ proposalId: id, previous, dryRun: this.dryRun });
  }

  /** Apply all pending proposals in order. */
  async applyAll(): Promise<void> {
    for (const p of this.proposals) {
      if (!this.appliedIds.has(p.id)) await this.apply(p.id);
    }
  }

  /** Undo the most recent apply (or all applies in dry-run mode). */
  async undo(): Promise<boolean> {
    const record = this.undoStack.pop();
    if (!record) return false;
    if (!record.dryRun) {
      for (const [path, content] of record.previous) {
        if (content === undefined) {
          await this.fs.deleteFile?.(path);
        } else {
          await this.fs.writeFile?.(path, content);
        }
      }
    }
    this.appliedIds.delete(record.proposalId);
    return true;
  }
}
