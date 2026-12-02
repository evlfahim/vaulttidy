/**
 * VaultTidy Obsidian plugin: thin adapter over the core engine.
 * Commands + settings panel; all logic lives in @vaulttidy/core.
 */
import { Plugin, Notice, PluginSettingTab, Setting, Modal, App } from 'obsidian';
import { scanVault } from '@vaulttidy/core/src/scanner';
import { buildGraph } from '@vaulttidy/core/src/graph';
import { evaluateRules } from '@vaulttidy/core/src/rules';
import { buildQueue, totalImpact } from '@vaulttidy/core/src/scoring';
import { buildProposals } from '@vaulttidy/core/src/actions';
import { BatchQueue } from '@vaulttidy/core/src/queue';
import { ObsidianVaultFS } from './vault-fs';

export interface VaultTidySettings {
  staleDays: number;
  reviewField: string;
  archiveAfterDays: number;
  hubPath: string;
}

export const DEFAULT_SETTINGS: VaultTidySettings = {
  staleDays: 90,
  reviewField: 'reviewed',
  archiveAfterDays: 180,
  hubPath: '',
};

export class VaultTidySettingTab extends PluginSettingTab {
  plugin: VaultTidyPlugin;
  constructor(app: App, plugin: VaultTidyPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'VaultTidy settings' });

    new Setting(containerEl)
      .setName('Stale threshold (days)')
      .setDesc('Notes with no activity for this many days are flagged stale')
      .addText((t) => t
        .setPlaceholder('90')
        .setValue(String(this.plugin.settings.staleDays))
        .onChange(async (v) => {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) {
            this.plugin.settings.staleDays = n;
            await this.plugin.saveSettings();
          }
        }));

    new Setting(containerEl)
      .setName('Review field')
      .setDesc('Frontmatter field used as the review marker')
      .addText((t) => t
        .setPlaceholder('reviewed')
        .setValue(this.plugin.settings.reviewField)
        .onChange(async (v) => {
          this.plugin.settings.reviewField = v.trim() || 'reviewed';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('Archive threshold (days)')
      .setDesc('Stale notes older than this are proposed for archive')
      .addText((t) => t
        .setPlaceholder('180')
        .setValue(String(this.plugin.settings.archiveAfterDays))
        .onChange(async (v) => {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) {
            this.plugin.settings.archiveAfterDays = n;
            await this.plugin.saveSettings();
          }
        }));

    new Setting(containerEl)
      .setName('Hub note path')
      .setDesc('Optional hub note for link proposals (default: auto-detect index.md/home.md/readme.md)')
      .addText((t) => t
        .setPlaceholder('index.md')
        .setValue(this.plugin.settings.hubPath)
        .onChange(async (v) => {
          this.plugin.settings.hubPath = v.trim();
          await this.plugin.saveSettings();
        }));
  }
}

export class VaultTidyModal extends Modal {
  constructor(app: App, private plugin: VaultTidyPlugin) { super(app); }

  async onOpen(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h2', { text: 'VaultTidy' });
    const status = contentEl.createEl('p');
    status.setText('Scanning…');

    const fs = new ObsidianVaultFS(this.app.vault as never);
    const scan = await scanVault(fs);
    const graph = buildGraph(scan);
    const ruleResult = evaluateRules(scan, graph, {
      staleDays: this.plugin.settings.staleDays,
      reviewField: this.plugin.settings.reviewField,
    });
    const queue = buildQueue(scan, graph, ruleResult);
    const proposals = buildProposals(scan, graph, ruleResult, {
      staleDays: this.plugin.settings.staleDays,
      reviewField: this.plugin.settings.reviewField,
      archiveAfterDays: this.plugin.settings.archiveAfterDays,
      hubPath: this.plugin.settings.hubPath || undefined,
    });

    status.setText(`${scan.total} notes — ${queue.length} flagged, impact ${totalImpact(queue)}`);

    if (proposals.length === 0) {
      contentEl.createEl('p', { text: 'All clear — no proposals.' });
      return;
    }

    const list = contentEl.createEl('ul');
    for (const p of proposals) {
      const li = list.createEl('li');
      li.createEl('strong', { text: `[${p.type}] ` });
      li.appendText(`${p.path} — ${p.description}`);
    }

    const btn = contentEl.createEl('button', { text: 'Apply all' });
    btn.addEventListener('click', async () => {
      const batch = new BatchQueue(fs, proposals);
      await batch.applyAll();
      new Notice(`VaultTidy: applied ${batch.appliedCount} proposals`);
      this.close();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export default class VaultTidyPlugin extends Plugin {
  settings: VaultTidySettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addCommand({
      id: 'vaulttidy-scan',
      name: 'Scan vault and show proposals',
      callback: () => new VaultTidyModal(this.app, this).open(),
    });

    this.addCommand({
      id: 'vaulttidy-apply',
      name: 'Apply all proposals',
      callback: async () => {
        const fs = new ObsidianVaultFS(this.app.vault as never);
        const scan = await scanVault(fs);
        const graph = buildGraph(scan);
        const ruleResult = evaluateRules(scan, graph, {
          staleDays: this.settings.staleDays,
          reviewField: this.settings.reviewField,
        });
        const proposals = buildProposals(scan, graph, ruleResult, {
          staleDays: this.settings.staleDays,
          reviewField: this.settings.reviewField,
          archiveAfterDays: this.settings.archiveAfterDays,
          hubPath: this.settings.hubPath || undefined,
        });
        if (proposals.length === 0) {
          new Notice('VaultTidy: all clear — no proposals');
          return;
        }
        const batch = new BatchQueue(fs, proposals);
        await batch.applyAll();
        new Notice(`VaultTidy: applied ${batch.appliedCount} proposals`);
      },
    });

    this.addSettingTab(new VaultTidySettingTab(this.app, this));
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

export const VERSION = '0.1.0';
