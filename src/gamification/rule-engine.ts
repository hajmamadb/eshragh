import { getFieldLabel, getOperatorLabel } from './field-catalog';
import {
  ConditionEvaluationTrace,
  RuleCondition,
  RuleGroup,
  RuleOperator,
} from './types';

// ============================================================================
// Pure Recursive Rule Engine
// Supports arbitrary nested AND / OR groups + all 15 required operators
// Returns boolean result AND structured Persian explainability trace.
// ============================================================================

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return NaN;
}

function toBoolean(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'verified' || s === 'completed';
  }
  return Boolean(v);
}

function normalizeStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim().toLowerCase();
}

function evaluateOperator(
  actual: unknown,
  operator: RuleOperator,
  expected: unknown,
  expectedTo?: unknown
): boolean {
  switch (operator) {
    case 'eq': {
      if (typeof actual === 'boolean' || expected === 'true' || expected === 'false') {
        return toBoolean(actual) === toBoolean(expected);
      }
      const nA = toNumber(actual);
      const nE = toNumber(expected);
      if (Number.isFinite(nA) && Number.isFinite(nE) && actual !== '' && expected !== '') {
        return nA === nE;
      }
      return normalizeStr(actual) === normalizeStr(expected);
    }

    case 'neq': {
      return !evaluateOperator(actual, 'eq', expected, expectedTo);
    }

    case 'gt': {
      const nA = toNumber(actual);
      const nE = toNumber(expected);
      return Number.isFinite(nA) && Number.isFinite(nE) && nA > nE;
    }

    case 'lt': {
      const nA = toNumber(actual);
      const nE = toNumber(expected);
      return Number.isFinite(nA) && Number.isFinite(nE) && nA < nE;
    }

    case 'gte': {
      const nA = toNumber(actual);
      const nE = toNumber(expected);
      return Number.isFinite(nA) && Number.isFinite(nE) && nA >= nE;
    }

    case 'lte': {
      const nA = toNumber(actual);
      const nE = toNumber(expected);
      return Number.isFinite(nA) && Number.isFinite(nE) && nA <= nE;
    }

    case 'contains': {
      if (Array.isArray(actual)) {
        const needle = normalizeStr(expected);
        return actual.some((item) => normalizeStr(item).includes(needle) || normalizeStr(item) === needle);
      }
      return normalizeStr(actual).includes(normalizeStr(expected));
    }

    case 'not_contains': {
      return !evaluateOperator(actual, 'contains', expected, expectedTo);
    }

    case 'exists': {
      if (actual === null || actual === undefined) return false;
      if (Array.isArray(actual)) return actual.length > 0;
      if (typeof actual === 'string') return actual.trim().length > 0 && actual !== 'not_submitted' && actual !== 'none';
      if (typeof actual === 'number') return actual > 0;
      if (typeof actual === 'boolean') return actual;
      return true;
    }

    case 'not_exists': {
      return !evaluateOperator(actual, 'exists', expected, expectedTo);
    }

    case 'count_min': {
      const min = toNumber(expected);
      if (!Number.isFinite(min)) return false;
      if (Array.isArray(actual)) return actual.length >= min;
      const nA = toNumber(actual);
      return Number.isFinite(nA) && nA >= min;
    }

    case 'count_max': {
      const max = toNumber(expected);
      if (!Number.isFinite(max)) return false;
      if (Array.isArray(actual)) return actual.length <= max;
      const nA = toNumber(actual);
      return Number.isFinite(nA) && nA <= max;
    }

    case 'in_time_range': {
      const actualMs = new Date(String(actual || '')).getTime();
      if (!Number.isFinite(actualMs)) return false;
      const startMs = expected ? new Date(String(expected)).getTime() : -Infinity;
      const endMs = expectedTo ? new Date(String(expectedTo)).getTime() : Infinity;
      const minBound = Number.isFinite(startMs) ? startMs : -Infinity;
      const maxBound = Number.isFinite(endMs) ? endMs : Infinity;
      return actualMs >= minBound && actualMs <= maxBound;
    }

    case 'is_completed': {
      if (typeof actual === 'boolean') return actual;
      if (Array.isArray(actual)) {
        if (expected && String(expected).trim()) {
          return actual.some((item) => normalizeStr(item) === normalizeStr(expected));
        }
        return actual.length > 0;
      }
      const norm = normalizeStr(actual);
      return norm === 'completed' || norm === 'verified' || norm === 'submitted' || norm === 'true';
    }

    case 'is_verified': {
      if (typeof actual === 'boolean') return actual;
      const norm = normalizeStr(actual);
      return norm === 'verified' || norm === 'mutually_verified' || norm === 'true';
    }

    default:
      return false;
  }
}

export function evaluateCondition(
  condition: RuleCondition,
  facts: Record<string, unknown>
): ConditionEvaluationTrace {
  const actualValue = facts[condition.field];
  const passed = evaluateOperator(
    actualValue,
    condition.operator,
    condition.value,
    condition.valueTo
  );

  const fieldLabel = condition.label || getFieldLabel(condition.field);
  const opLabel = getOperatorLabel(condition.operator);
  const expectedText =
    condition.operator === 'exists' ||
    condition.operator === 'not_exists' ||
    condition.operator === 'is_verified' ||
    condition.operator === 'is_completed'
      ? ''
      : condition.operator === 'in_time_range'
      ? ` [${String(condition.value ?? '')} تا ${String(condition.valueTo ?? '')}]`
      : ` «${String(condition.value ?? '')}»`;

  return {
    nodeId: condition.id,
    kind: 'condition',
    passed,
    label: `${fieldLabel} ${opLabel}${expectedText}`,
    actualValue,
    expectedValue: condition.value,
    operator: condition.operator,
  };
}

export function evaluateRuleGroup(
  group: RuleGroup | null | undefined,
  facts: Record<string, unknown>
): ConditionEvaluationTrace {
  if (!group || !Array.isArray(group.children) || group.children.length === 0) {
    return {
      nodeId: group?.id || 'empty-group',
      kind: 'group',
      passed: true,
      combinator: group?.combinator || 'AND',
      label: 'بدون شرط محدودکننده (همواره برقرار)',
      children: [],
    };
  }

  const childTraces: ConditionEvaluationTrace[] = group.children.map((node) => {
    if (node.kind === 'group') {
      return evaluateRuleGroup(node, facts);
    }
    return evaluateCondition(node, facts);
  });

  const passed =
    group.combinator === 'AND'
      ? childTraces.every((c) => c.passed)
      : childTraces.some((c) => c.passed);

  return {
    nodeId: group.id,
    kind: 'group',
    passed,
    combinator: group.combinator,
    label:
      group.combinator === 'AND'
        ? 'تمام شروط زیر باید برقرار باشند (AND)'
        : 'حداقل یکی از شروط زیر باید برقرار باشد (OR)',
    children: childTraces,
  };
}

export function summarizeFailedReasons(trace: ConditionEvaluationTrace): string[] {
  if (trace.passed) return [];
  if (trace.kind === 'condition') {
    return [trace.label];
  }
  const reasons: string[] = [];
  for (const child of trace.children || []) {
    if (!child.passed) {
      reasons.push(...summarizeFailedReasons(child));
    }
  }
  return reasons;
}

export function createEmptyRuleGroup(combinator: 'AND' | 'OR' = 'AND'): RuleGroup {
  return {
    id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'group',
    combinator,
    children: [],
  };
}

export function createEmptyRuleCondition(): RuleCondition {
  return {
    id: `cond-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'condition',
    field: 'identity.personalStatus',
    operator: 'eq',
    value: 'verified',
  };
}
