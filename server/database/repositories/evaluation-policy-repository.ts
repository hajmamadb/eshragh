import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
  DEFAULT_EVALUATION_POLICY_CONFIG,
} from '../../../src/lib/evaluation-engines';
import type {
  DistributorEvalConfig,
  EvaluationPolicyConfig,
} from '../../../src/types/evaluation-policy';

export class EvaluationPolicyRepository {
  constructor(private readonly db: DatabaseSync) {}

  public getEvaluationPolicyConfig(): EvaluationPolicyConfig {
    const row = this.db
      .prepare(
        'SELECT payload_json, version, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?'
      )
      .get('amin_1405') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') {
      return { ...DEFAULT_EVALUATION_POLICY_CONFIG };
    }
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<EvaluationPolicyConfig>;
      return {
        ...DEFAULT_EVALUATION_POLICY_CONFIG,
        ...parsed,
        version: Number(row.version || parsed.version || 1),
        updatedBy: String(row.updated_by || parsed.updatedBy || 'system'),
        updatedAt: String(row.updated_at || parsed.updatedAt || new Date().toISOString()),
        gradeThresholds: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.gradeThresholds,
          ...(parsed.gradeThresholds || {}),
        },
        timeTiers:
          Array.isArray(parsed.timeTiers) && parsed.timeTiers.length > 0
            ? parsed.timeTiers
            : DEFAULT_EVALUATION_POLICY_CONFIG.timeTiers,
        roleValidityDays: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.roleValidityDays,
          ...(parsed.roleValidityDays || {}),
        },
        skillTimeTierMap: {
          ...DEFAULT_EVALUATION_POLICY_CONFIG.skillTimeTierMap,
          ...(parsed.skillTimeTierMap || {}),
        },
      };
    } catch {
      return { ...DEFAULT_EVALUATION_POLICY_CONFIG };
    }
  }

  public saveEvaluationPolicyConfig(
    input: Partial<EvaluationPolicyConfig>,
    updatedBy: string
  ): EvaluationPolicyConfig {
    const current = this.getEvaluationPolicyConfig();
    const now = new Date().toISOString();
    const nextVersion = (current.version || 1) + 1;
    const merged: EvaluationPolicyConfig = {
      ...current,
      ...input,
      version: nextVersion,
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
      gradeThresholds: {
        ...current.gradeThresholds,
        ...(input.gradeThresholds || {}),
      },
      timeTiers:
        Array.isArray(input.timeTiers) && input.timeTiers.length > 0
          ? input.timeTiers
          : current.timeTiers,
      roleValidityDays: {
        ...current.roleValidityDays,
        ...(input.roleValidityDays || {}),
      },
      skillTimeTierMap:
        input.skillTimeTierMap !== undefined
          ? { ...input.skillTimeTierMap }
          : current.skillTimeTierMap,
    };

    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = excluded.version,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run('amin_1405', nextVersion, JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public getDistributorEvalConfig(): DistributorEvalConfig {
    const row = this.db
      .prepare(
        'SELECT payload_json, version, updated_by, updated_at FROM evaluation_policy_store WHERE policy_key = ?'
      )
      .get('distributor_env') as Record<string, unknown> | undefined;
    if (!row || typeof row.payload_json !== 'string') {
      return { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG };
    }
    try {
      const parsed = JSON.parse(row.payload_json) as Partial<DistributorEvalConfig>;
      return {
        ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
        ...parsed,
        version: Number(row.version || parsed.version || 1),
        updatedBy: String(row.updated_by || parsed.updatedBy || 'system'),
        updatedAt: String(row.updated_at || parsed.updatedAt || new Date().toISOString()),
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.categories,
        parameters:
          Array.isArray(parsed.parameters) && parsed.parameters.length > 0
            ? parsed.parameters
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.parameters,
        memberTiers:
          Array.isArray(parsed.memberTiers) && parsed.memberTiers.length > 0
            ? parsed.memberTiers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.memberTiers,
        viewTiers:
          Array.isArray(parsed.viewTiers) && parsed.viewTiers.length > 0
            ? parsed.viewTiers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.viewTiers,
        platformMultipliers:
          Array.isArray(parsed.platformMultipliers) && parsed.platformMultipliers.length > 0
            ? parsed.platformMultipliers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.platformMultipliers,
        topicMultipliers:
          Array.isArray(parsed.topicMultipliers) && parsed.topicMultipliers.length > 0
            ? parsed.topicMultipliers
            : DEFAULT_DISTRIBUTOR_EVAL_CONFIG.topicMultipliers,
        levelThresholds: {
          ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG.levelThresholds,
          ...(parsed.levelThresholds || {}),
        },
        aminDaysPerReportByGrade: {
          ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG.aminDaysPerReportByGrade,
          ...(parsed.aminDaysPerReportByGrade || {}),
        },
      };
    } catch {
      return { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG };
    }
  }

  public saveDistributorEvalConfig(
    input: Partial<DistributorEvalConfig>,
    updatedBy: string
  ): DistributorEvalConfig {
    const current = this.getDistributorEvalConfig();
    const now = new Date().toISOString();
    const nextVersion = (current.version || 1) + 1;
    const merged: DistributorEvalConfig = {
      ...current,
      ...input,
      version: nextVersion,
      updatedBy: updatedBy || 'سوپرادمین',
      updatedAt: now,
      aminDaysPerReportByGrade: {
        ...current.aminDaysPerReportByGrade,
        ...(input.aminDaysPerReportByGrade || {}),
      },
      levelThresholds: {
        ...current.levelThresholds,
        ...(input.levelThresholds || {}),
      },
    };
    this.db
      .prepare(
        `INSERT INTO evaluation_policy_store (policy_key, version, payload_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(policy_key) DO UPDATE SET
           version = excluded.version,
           payload_json = excluded.payload_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at`
      )
      .run('distributor_env', nextVersion, JSON.stringify(merged), merged.updatedBy, now);
    return merged;
  }

  public resetEvaluationPoliciesToDefaults(updatedBy: string): {
    aminPolicy: EvaluationPolicyConfig;
    distributorPolicy: DistributorEvalConfig;
  } {
    const aminPolicy = this.saveEvaluationPolicyConfig(
      { ...DEFAULT_EVALUATION_POLICY_CONFIG },
      updatedBy
    );
    const distributorPolicy = this.saveDistributorEvalConfig(
      { ...DEFAULT_DISTRIBUTOR_EVAL_CONFIG },
      updatedBy
    );
    return { aminPolicy, distributorPolicy };
  }
}
