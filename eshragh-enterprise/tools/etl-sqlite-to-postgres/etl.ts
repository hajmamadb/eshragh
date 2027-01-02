import { runEtlMigration as runJs } from './etl-runner.mjs';

export interface TableManifestEntry {
  domain: string;
  sourceDb: string;
  sourceTable: string;
  targetDb: string;
  targetTable: string;
  sourceCount: number;
  exportedCount: number;
  skippedCount: number;
  rowCount: number;
  sha256: string;
  sqlFile?: string;
}

export interface EtlInvariants {
  users: number;
  activityCards: number;
  roleSkills: number;
  dossiers: number;
  points: number;
  notifications: number;
  tickets: number;
  documents: number;
}

export interface EtlConflict {
  domain: string;
  id: string;
  reason: string;
}

export interface EtlManifest {
  dryRun: boolean;
  dataDir: string;
  outDir?: string;
  backups: string[];
  generatedAtUtc: string;
  invariants: EtlInvariants;
  conflicts: EtlConflict[];
  rollbackFiles: string[];
  secretsStripped: boolean;
  tables: TableManifestEntry[];
}

export function runEtlMigration(options: {
  dataDir: string;
  outDir?: string;
  backupDir?: string;
  catalogJsonPath?: string;
  dryRun?: boolean;
}): EtlManifest {
  return runJs(options) as EtlManifest;
}
