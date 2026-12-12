import React from 'react';
import { FolderPlus, Plus, Trash2 } from 'lucide-react';
import {
  ENGINE_META,
  RULE_FIELD_CATALOG,
  RULE_OPERATORS,
} from '../../../gamification/field-catalog';
import {
  createEmptyRuleCondition,
  createEmptyRuleGroup,
} from '../../../gamification/rule-engine';
import {
  LogicalCombinator,
  RuleCondition,
  RuleGroup,
  RuleOperator,
} from '../../../gamification/types';

interface RuleBuilderVisualProps {
  value: RuleGroup;
  onChange: (next: RuleGroup) => void;
  title?: string;
  compact?: boolean;
}

const GROUP_LABELS: Record<string, string> = {
  identity: ENGINE_META.identity.label,
  skill: ENGINE_META.skill.label,
  presence: ENGINE_META.presence.label,
  social: ENGINE_META.social.label,
  collaboration: ENGINE_META.collaboration.label,
  gamification: 'امتیازها، نشان‌ها و رویدادها',
};

const GROUP_ORDER = ['identity', 'skill', 'presence', 'social', 'collaboration', 'gamification'];

const GroupNodeEditor: React.FC<{
  group: RuleGroup;
  depth: number;
  onChange: (next: RuleGroup) => void;
  onRemove?: () => void;
}> = ({ group, depth, onChange, onRemove }) => {
  const setCombinator = (combinator: LogicalCombinator) => {
    onChange({ ...group, combinator });
  };

  const addCondition = () => {
    onChange({
      ...group,
      children: [...group.children, createEmptyRuleCondition()],
    });
  };

  const addSubGroup = () => {
    onChange({
      ...group,
      children: [
        ...group.children,
        createEmptyRuleGroup(group.combinator === 'AND' ? 'OR' : 'AND'),
      ],
    });
  };

  const updateChild = (idx: number, nextChild: RuleCondition | RuleGroup) => {
    const nextChildren = [...group.children];
    nextChildren[idx] = nextChild;
    onChange({ ...group, children: nextChildren });
  };

  const removeChild = (idx: number) => {
    onChange({
      ...group,
      children: group.children.filter((_, i) => i !== idx),
    });
  };

  return (
    <div
      className={`rounded-[12px] border p-3 space-y-2.5 ${
        depth === 0
          ? 'border-ui-border-strong bg-ui-subtle/50'
          : depth % 2 === 1
          ? 'border-brand-tertiary/40 bg-brand-surface'
          : 'border-brand-gold-light/60 bg-ui-gold-soft/30'
      }`}
    >
      {/* Group Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold text-status-gray">عملگر منطقی گروه:</span>
          <div className="inline-flex rounded-[8px] border border-ui-border bg-brand-surface p-0.5">
            <button
              type="button"
              onClick={() => setCombinator('AND')}
              className={`rounded-[6px] px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                group.combinator === 'AND'
                  ? 'bg-brand-primary text-brand-surface'
                  : 'text-status-gray hover:text-brand-primary'
              }`}
            >
              AND (همه شروط)
            </button>
            <button
              type="button"
              onClick={() => setCombinator('OR')}
              className={`rounded-[6px] px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                group.combinator === 'OR'
                  ? 'bg-brand-tertiary text-brand-surface'
                  : 'text-status-gray hover:text-brand-primary'
              }`}
            >
              OR (حداقل یک شرط)
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={addCondition}
            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>افزودن شرط</span>
          </button>
          {depth < 3 && (
            <button
              type="button"
              onClick={addSubGroup}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-brand-tertiary/40 bg-ui-tertiary-soft px-2.5 text-[11px] font-bold text-brand-primary hover:opacity-90"
            >
              <FolderPlus className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>زیرگروه تو در تو</span>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="حذف گروه شرط"
              className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Children */}
      {group.children.length === 0 ? (
        <div className="rounded-[8px] border border-dashed border-ui-border bg-brand-surface/80 px-3 py-2.5 text-[11px] text-status-gray">
          شرطی تعریف نشده است (همواره برقرار). برای محدودسازی، روی «افزودن شرط» کلیک کنید.
        </div>
      ) : (
        <div className="space-y-2">
          {group.children.map((child, idx) => {
            if (child.kind === 'group') {
              return (
                <div key={child.id} className="ps-3 border-s-2 border-brand-tertiary/50">
                  <GroupNodeEditor
                    group={child}
                    depth={depth + 1}
                    onChange={(next) => updateChild(idx, next)}
                    onRemove={() => removeChild(idx)}
                  />
                </div>
              );
            }

            const fieldMeta = RULE_FIELD_CATALOG.find((f) => f.field === child.field);
            const opMeta = RULE_OPERATORS.find((o) => o.operator === child.operator);

            return (
              <div
                key={child.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-[10px] border border-ui-border bg-brand-surface p-2"
              >
                {/* Field Selector */}
                <div className="md:col-span-5">
                  <select
                    value={child.field}
                    onChange={(e) => {
                      const nextField = e.target.value;
                      const nextMeta = RULE_FIELD_CATALOG.find((f) => f.field === nextField);
                      const defaultVal =
                        nextMeta?.valueType === 'boolean'
                          ? true
                          : nextMeta?.valueType === 'number'
                          ? 1
                          : nextMeta?.options?.[0]?.value || '';
                      updateChild(idx, {
                        ...child,
                        field: nextField,
                        value: defaultVal,
                      });
                    }}
                    className="w-full rounded-[8px] border border-ui-border bg-ui-subtle/40 px-2.5 py-1.5 text-xs font-medium text-brand-text"
                  >
                    {GROUP_ORDER.map((grp) => (
                      <optgroup key={grp} label={GROUP_LABELS[grp]}>
                        {RULE_FIELD_CATALOG.filter((f) => f.group === grp).map((f) => (
                          <option key={f.field} value={f.field}>
                            {f.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                {/* Operator Selector (All 15 Operators) */}
                <div className="md:col-span-3">
                  <select
                    value={child.operator}
                    onChange={(e) =>
                      updateChild(idx, {
                        ...child,
                        operator: e.target.value as RuleOperator,
                      })
                    }
                    className="w-full rounded-[8px] border border-ui-border bg-ui-subtle/40 px-2.5 py-1.5 text-xs font-bold text-brand-primary"
                  >
                    {RULE_OPERATORS.map((op) => (
                      <option key={op.operator} value={op.operator}>
                        {op.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Value Input */}
                <div className="md:col-span-3">
                  {!opMeta?.needsValue ? (
                    <div className="rounded-[8px] bg-ui-subtle px-2.5 py-1.5 text-[11px] text-status-gray">
                      بدون نیاز به مقدار
                    </div>
                  ) : opMeta.needsSecondValue ? (
                    <div className="grid grid-cols-2 gap-1">
                      <input
                        type="date"
                        value={String(child.value || '').slice(0, 10)}
                        onChange={(e) => updateChild(idx, { ...child, value: e.target.value })}
                        className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-1.5 py-1 text-[11px]"
                      />
                      <input
                        type="date"
                        value={String(child.valueTo || '').slice(0, 10)}
                        onChange={(e) => updateChild(idx, { ...child, valueTo: e.target.value })}
                        className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-1.5 py-1 text-[11px]"
                      />
                    </div>
                  ) : fieldMeta?.options ? (
                    <select
                      value={String(child.value ?? '')}
                      onChange={(e) => updateChild(idx, { ...child, value: e.target.value })}
                      className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                    >
                      {fieldMeta.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : fieldMeta?.valueType === 'boolean' ? (
                    <select
                      value={String(Boolean(child.value))}
                      onChange={(e) =>
                        updateChild(idx, { ...child, value: e.target.value === 'true' })
                      }
                      className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                    >
                      <option value="true">بله (برقرار)</option>
                      <option value="false">خیر (نادرست)</option>
                    </select>
                  ) : fieldMeta?.valueType === 'number' ||
                    child.operator === 'count_min' ||
                    child.operator === 'count_max' ? (
                    <input
                      type="number"
                      value={Number(child.value ?? 0)}
                      onChange={(e) =>
                        updateChild(idx, { ...child, value: Number(e.target.value) })
                      }
                      className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  ) : (
                    <input
                      type="text"
                      value={String(child.value ?? '')}
                      placeholder={fieldMeta?.placeholder || 'مقدار...'}
                      onChange={(e) => updateChild(idx, { ...child, value: e.target.value })}
                      className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                    />
                  )}
                </div>

                {/* Delete Condition */}
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeChild(idx)}
                    aria-label="حذف شرط"
                    className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const RuleBuilderVisual: React.FC<RuleBuilderVisualProps> = ({
  value,
  onChange,
  title,
}) => {
  return (
    <div className="space-y-2">
      {title && <div className="text-xs font-bold text-brand-primary">{title}</div>}
      <GroupNodeEditor group={value} depth={0} onChange={onChange} />
    </div>
  );
};
