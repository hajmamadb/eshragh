import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FileUp,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { SKILL_LEVEL_LABELS } from '../../gamification/field-catalog';
import {
  computeSkillRoadmapReport,
  SKILL_DISPLAY_STATE_LABELS,
  SKILL_ROADMAP_STATUS_LABELS,
} from '../../gamification/skill-roadmap-engine';
import {
  GamificationDatabaseSnapshot,
  UserGamificationProfile,
} from '../../gamification/types';
import { toPersianDigits } from '../../lib/normalization';
import { submitSkillRoadmapMissionClient } from '../../services/gamification.service';

interface UserSkillRoadmapsSectionProps {
  profile: UserGamificationProfile;
  snapshot: GamificationDatabaseSnapshot;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const UserSkillRoadmapsSection: React.FC<UserSkillRoadmapsSectionProps> = ({
  profile,
  snapshot,
  onNotify,
}) => {
  const [activeSubmitKey, setActiveSubmitKey] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  // Show roadmaps matching user's registered skills OR assigned to this user
  const userSkillIds = new Set(profile.skills.map((s) => s.skillId));
  const userSkillTitles = new Set(profile.skills.map((s) => s.skillTitle));

  const relevantRoadmaps = (snapshot.skillRoadmaps || []).filter(
    (rm) =>
      rm.status === 'active' &&
      (rm.assignedUserIds.includes(profile.userId) ||
        userSkillIds.has(rm.skillId) ||
        userSkillTitles.has(rm.skillTitle))
  );

  if (relevantRoadmaps.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
          <Sparkles className="h-4 w-4 text-brand-tertiary" />
          <span>نقشه‌های پیشرفت مهارتی من ({toPersianDigits(relevantRoadmaps.length)} مهارت)</span>
        </div>
        <span className="text-[10px] text-status-gray">پیشرفت هر مهارت کاملاً مستقل است</span>
      </div>

      {relevantRoadmaps.map((rm) => {
        const report = computeSkillRoadmapReport(snapshot, profile.userId, rm.id);
        if (!report) return null;
        const displayMeta = SKILL_DISPLAY_STATE_LABELS[report.skillDisplayState];

        return (
          <div
            key={rm.id}
            className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-brand-primary">{rm.skillTitle}</div>
                <div className="text-[10px] text-status-gray truncate">
                  {rm.roleTitle} ← {rm.domainTitle} ← {rm.specialtyTitle}
                </div>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${displayMeta.badgeCls}`}>
                {displayMeta.label}
              </span>
            </div>

            {rm.specialGuardrailNote && (
              <div className="flex items-start gap-1.5 rounded-[8px] bg-ui-gold-soft/50 px-2.5 py-1.5 text-[10px] font-bold text-brand-primary">
                <AlertTriangle className="h-3.5 w-3.5 text-brand-gold shrink-0 mt-0.5" />
                <span>{rm.specialGuardrailNote}</span>
              </div>
            )}

            {/* Independent Declared vs Evaluated Level + Progress Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-status-gray">
                  خوداظهاری:{' '}
                  <b className="text-brand-primary">
                    {report.declaredSkillLevel
                      ? SKILL_LEVEL_LABELS[report.declaredSkillLevel]
                      : '—'}
                  </b>{' '}
                  · ارزیابی‌شده:{' '}
                  <b className="text-status-green">
                    {report.evaluatedSkillLevel
                      ? SKILL_LEVEL_LABELS[report.evaluatedSkillLevel]
                      : 'هنوز ارزیابی نشده'}
                  </b>
                </span>
                <span className="font-bold tabular-nums text-brand-primary">
                  {toPersianDigits(report.progressPercent)}٪
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-ui-subtle overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    report.skillDisplayState === 'verified' ? 'bg-status-green' : 'bg-brand-tertiary'
                  }`}
                  style={{ width: `${report.progressPercent}%` }}
                />
              </div>
            </div>

            {/* Issued Badges */}
            {report.issuedBadges.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {report.issuedBadges.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 rounded-full bg-ui-green-soft px-2 py-0.5 text-[10px] font-bold text-status-green"
                  >
                    <Award className="h-3 w-3" />
                    {b}
                  </span>
                ))}
              </div>
            )}

            {/* 3 Missions List with Submit / Revise Actions */}
            <div className="space-y-2 pt-1">
              {rm.missions
                .filter((m) => m.isActive)
                .map((m) => {
                  const detail = report.missionDetails.find((d) => d.missionId === m.id);
                  const st = detail?.status || 'not_started';
                  const stMeta = SKILL_ROADMAP_STATUS_LABELS[st];
                  const key = `${rm.id}::${m.id}`;
                  const canSubmit =
                    st === 'not_started' ||
                    st === 'in_progress' ||
                    st === 'needs_revision' ||
                    st === 'rejected';

                  return (
                    <div
                      key={m.id}
                      className="rounded-[10px] border border-ui-border bg-ui-subtle/40 p-2.5 space-y-1.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-brand-primary text-[11px]">
                          {m.title} ({toPersianDigits(m.weight)}٪)
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${stMeta.badgeCls}`}>
                          {stMeta.label}
                        </span>
                      </div>
                      <p className="text-[10px] text-brand-text leading-5">{m.description}</p>
                      {detail?.evaluatorNote && (
                        <div
                          className={`rounded-[7px] px-2 py-1 text-[10px] font-medium ${
                            st === 'approved'
                              ? 'bg-ui-green-soft/60 text-status-green'
                              : 'bg-ui-red-soft/60 text-status-red'
                          }`}
                        >
                          نظر ارزیاب: {detail.evaluatorNote}
                        </div>
                      )}

                      {canSubmit && (
                        <div>
                          {activeSubmitKey === key ? (
                            <div className="space-y-1.5 rounded-[8px] border border-brand-primary/30 bg-brand-surface p-2 mt-1">
                              <textarea
                                rows={2}
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                placeholder="توضیح تجربه یا گزارش اجرای مأموریت..."
                                className="w-full rounded-[7px] border border-ui-border px-2 py-1.5 text-[11px]"
                              />
                              <input
                                type="text"
                                value={linkUrl}
                                onChange={(e) => setLinkUrl(e.target.value)}
                                placeholder="لینک نمونه‌کار، فایل یا مستند (اختیاری)"
                                className="w-full rounded-[7px] border border-ui-border px-2 py-1.5 text-[11px]"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await submitSkillRoadmapMissionClient({
                                      userId: profile.userId,
                                      roadmapId: rm.id,
                                      missionId: m.id,
                                      submissionNote: note || 'مستندات جهت بررسی ارسال شد.',
                                      attachments: linkUrl.trim()
                                        ? [{ type: 'link', title: 'لینک مستند', value: linkUrl.trim() }]
                                        : [],
                                    });
                                    onNotify(
                                      'info',
                                      `مأموریت «${m.title}» برای بررسی ارزیاب ارسال شد`,
                                      'درصد پیشرفت پس از تأیید ارزیاب افزایش می‌یابد.'
                                    );
                                    setActiveSubmitKey(null);
                                    setNote('');
                                    setLinkUrl('');
                                  }}
                                  className="flex-1 h-8 rounded-[7px] bg-brand-primary text-[11px] font-bold text-brand-surface"
                                >
                                  ارسال جهت بررسی ارزیاب
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveSubmitKey(null)}
                                  className="h-8 rounded-[7px] border border-ui-border px-2.5 text-[11px]"
                                >
                                  انصراف
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setActiveSubmitKey(key)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-primary hover:underline"
                            >
                              {st === 'rejected' || st === 'needs_revision' ? (
                                <>
                                  <RotateCcw className="h-3 w-3 text-status-red" />
                                  <span>اصلاح و ارسال مجدد مأموریت</span>
                                </>
                              ) : (
                                <>
                                  <FileUp className="h-3 w-3 text-brand-tertiary" />
                                  <span>ثبت مستندات و ارسال برای بررسی</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                      {st === 'approved' && (
                        <div className="inline-flex items-center gap-1 text-[10px] font-bold text-status-green">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{m.stageEndLabel}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
