import React from 'react';
import { Gift, Plus, Trash2 } from 'lucide-react';
import { REWARD_ACTION_LABELS } from '../../../gamification/field-catalog';
import {
  GamificationDatabaseSnapshot,
  RewardAction,
  RewardActionType,
} from '../../../gamification/types';

interface RewardActionsEditorProps {
  actions: RewardAction[];
  snapshot: GamificationDatabaseSnapshot;
  onChange: (next: RewardAction[]) => void;
  title?: string;
}

const ACTION_TYPES: RewardActionType[] = [
  'award_points',
  'grant_badge',
  'promote_level',
  'unlock_mission',
  'grant_capability',
  'grant_title',
  'contribution_credit',
  'collective_reward',
  'event_invitation',
];

export const RewardActionsEditor: React.FC<RewardActionsEditorProps> = ({
  actions,
  snapshot,
  onChange,
  title = 'پاداش‌های قابل اعطا (امکان تعریف چند پاداش هم‌زمان)',
}) => {
  const addAction = () => {
    const next: RewardAction = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'award_points',
      pointTypeId: snapshot.pointTypes[0]?.id || 'point_progress',
      amount: 50,
    };
    onChange([...actions, next]);
  };

  const updateAction = (idx: number, patch: Partial<RewardAction>) => {
    const next = [...actions];
    next[idx] = { ...next[idx], ...patch };
    onChange(next);
  };

  const removeAction = (idx: number) => {
    onChange(actions.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2.5 rounded-[12px] border border-ui-border bg-ui-subtle/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
          <Gift className="h-4 w-4 text-brand-gold" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={addAction}
          className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-brand-primary px-2.5 text-[11px] font-bold text-brand-surface hover:opacity-95"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>افزودن پاداش</span>
        </button>
      </div>

      {actions.length === 0 ? (
        <div className="rounded-[8px] border border-dashed border-ui-border bg-brand-surface px-3 py-2 text-[11px] text-status-gray">
          هنوز پاداشی متصل نشده است. می‌توانید هم‌زمان امتیاز، نشان، عنوان ویژه یا دسترسی تعریف کنید.
        </div>
      ) : (
        <div className="space-y-2">
          {actions.map((act, idx) => (
            <div
              key={act.id}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-[10px] border border-ui-border bg-brand-surface p-2"
            >
              {/* Action Type */}
              <div className="md:col-span-4">
                <select
                  value={act.type}
                  onChange={(e) => {
                    const nextType = e.target.value as RewardActionType;
                    updateAction(idx, {
                      type: nextType,
                      pointTypeId:
                        nextType === 'award_points' ||
                        nextType === 'contribution_credit' ||
                        nextType === 'collective_reward'
                          ? snapshot.pointTypes[0]?.id || 'point_progress'
                          : undefined,
                      amount:
                        nextType === 'award_points' ||
                        nextType === 'contribution_credit' ||
                        nextType === 'collective_reward'
                          ? act.amount || 50
                          : undefined,
                      badgeId:
                        nextType === 'grant_badge' ? snapshot.badges[0]?.id : undefined,
                      levelId:
                        nextType === 'promote_level' ? snapshot.levels[0]?.id : undefined,
                      missionId:
                        nextType === 'unlock_mission' ? snapshot.missions[0]?.id : undefined,
                    });
                  }}
                  className="w-full rounded-[8px] border border-ui-border bg-ui-subtle/40 px-2.5 py-1.5 text-xs font-bold text-brand-primary"
                >
                  {ACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {REWARD_ACTION_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Dynamic Config Fields */}
              <div className="md:col-span-7 flex flex-wrap gap-2">
                {(act.type === 'award_points' ||
                  act.type === 'contribution_credit' ||
                  act.type === 'collective_reward') && (
                  <>
                    <select
                      value={act.pointTypeId || snapshot.pointTypes[0]?.id || 'point_progress'}
                      onChange={(e) => updateAction(idx, { pointTypeId: e.target.value })}
                      className="flex-1 min-w-[140px] rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                    >
                      {snapshot.pointTypes.map((pt) => (
                        <option key={pt.id} value={pt.id}>
                          {pt.title}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={act.amount || 0}
                      onChange={(e) => updateAction(idx, { amount: Number(e.target.value) })}
                      placeholder="مقدار"
                      className="w-24 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </>
                )}

                {act.type === 'grant_badge' && (
                  <select
                    value={act.badgeId || ''}
                    onChange={(e) => updateAction(idx, { badgeId: e.target.value })}
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  >
                    <option value="">انتخاب نشان...</option>
                    {snapshot.badges.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b.code})
                      </option>
                    ))}
                  </select>
                )}

                {act.type === 'promote_level' && (
                  <select
                    value={act.levelId || ''}
                    onChange={(e) => updateAction(idx, { levelId: e.target.value })}
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  >
                    <option value="">انتخاب سطح هدف...</option>
                    {snapshot.levels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                )}

                {act.type === 'unlock_mission' && (
                  <select
                    value={act.missionId || ''}
                    onChange={(e) => updateAction(idx, { missionId: e.target.value })}
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  >
                    <option value="">انتخاب مأموریت برای باز شدن...</option>
                    {snapshot.missions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayTitle}
                      </option>
                    ))}
                  </select>
                )}

                {act.type === 'grant_capability' && (
                  <input
                    type="text"
                    value={act.capabilityLabel || ''}
                    onChange={(e) =>
                      updateAction(idx, {
                        capabilityLabel: e.target.value,
                        capabilityKey: e.target.value.toLowerCase().replace(/\s+/g, '_'),
                      })
                    }
                    placeholder="عنوان قابلیت (مثلاً نمایش در فهرست متخصصان)"
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  />
                )}

                {act.type === 'grant_title' && (
                  <input
                    type="text"
                    value={act.specialTitle || ''}
                    onChange={(e) => updateAction(idx, { specialTitle: e.target.value })}
                    placeholder="عنوان ویژه (مثلاً هم‌افزای رسمی شبکه)"
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  />
                )}

                {act.type === 'event_invitation' && (
                  <input
                    type="text"
                    value={act.eventInvitationTitle || ''}
                    onChange={(e) =>
                      updateAction(idx, { eventInvitationTitle: e.target.value })
                    }
                    placeholder="عنوان رویداد یا نشست ویژه"
                    className="w-full rounded-[8px] border border-ui-border bg-brand-surface px-2.5 py-1.5 text-xs"
                  />
                )}
              </div>

              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => removeAction(idx)}
                  aria-label="حذف پاداش"
                  className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-red hover:bg-ui-red-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
