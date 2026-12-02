export const VERSION = '0.1.0';

export interface VaultTidyConfig {
  staleDays: number;
}

export const DEFAULT_CONFIG: VaultTidyConfig = {
  staleDays: 90,
};

export * from './scanner';
export * from './graph';
export * from './rules';
export * from './scoring';
export * from './actions';
export * from './queue';
export * from './llm';
export * from './node-fs';
