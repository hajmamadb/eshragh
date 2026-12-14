import React from 'react';
import { ArrowRight, MessageSquareText, Sparkles } from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import { ActivityRecord, ProfileActivityCard } from '../../types/activity';
import {
  InteractiveQaFocusRequest,
  InteractiveRoleQaSection,
  mergeQaResolutionIntoRequirements,
} from './InteractiveRoleQaSection';

interface RoleQaPageProps {
  activity: ActivityRecord;
  focusedRequest?: InteractiveQaFocusRequest | null;
  showManualSelector?: boolean;
  onChangeActivity: (next: ActivityRecord) => void;
  onBackToDashboard: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const RoleQaPage: React.FC<RoleQaPageProps> = ({
  activity,
  focusedRequest,
  showManualSelector = true,
  onChangeActivity,
  onBackToDashboard,
  onNotify,
}) => {
  const handleApplyInteractiveQaResolution: React.ComponentProps<
    typeof InteractiveRoleQaSection
  >['onApplyResolution'] = ({ cardId, resolution, targetRole, targetSpecialty, history }) => {
    const now = new Date().toISOString();
    const resolvedVerdicts = resolution.verdicts.map((verdict) => ({
      ...verdict,
      verificationHistory: history,
    }));
    const docsNeededCount = resolution.verdicts.filter(
      (v) => v.status === 'user_claimed_needs_docs'
    ).length;

    if (cardId && activity.profileCards.some((c) => c.id === cardId)) {
      const nextCards = activity.profileCards.map((card) => {
        if (card.id !== cardId) return card;
        const resolvedNames = new Set(resolvedVerdicts.map((v) => v.name));
        const keptOldVerdicts = (card.roleSkillVerdicts || []).filter(
          (v) => !resolvedNames.has(v.name)
        );
        const mergedVerdicts = [...resolvedVerdicts, ...keptOldVerdicts];
        const nextRoles =
          resolution.detectedRoles.length > 0
            ? resolution.detectedRoles
            : card.detectedRoles && card.detectedRoles.length > 0
            ? card.detectedRoles
            : [card.detectedRole];

        return {
          ...card,
          detectedRole: nextRoles[0] || card.detectedRole,
          detectedRoles: nextRoles,
          detectedSpecialty: resolution.detectedSpecialty || card.detectedSpecialty,
          detectedTendency: resolution.detectedTendency || card.detectedTendency,
          detectedSkills:
            resolution.detectedSkills.length > 0
              ? Array.from(new Set([...resolution.detectedSkills, ...card.detectedSkills])).slice(
                  0,
                  8
                )
              : card.detectedSkills,
          roleSkillVerdicts: mergedVerdicts,
          initialRequirements: mergeQaResolutionIntoRequirements(
            card.initialRequirements,
            resolvedVerdicts
          ),
          aiConfidencePercent: resolution.finalConfidencePercent,
          aiConfidence:
            resolution.finalConfidencePercent >= 90
              ? ('high' as const)
              : resolution.finalConfidencePercent >= 70
              ? ('medium' as const)
              : ('low' as const),
          aiReasoning: resolution.summary,
          updatedAt: now,
        };
      });

      onChangeActivity({
        ...activity,
        profileCards: nextCards,
      });
    } else {
      const primaryRole = resolution.detectedRoles[0] || targetRole || 'آفرینشگر';
      const newCard: ProfileActivityCard = {
        id: `card-qa-${Date.now()}`,
        title: `فعالیت تخصصی ${primaryRole} (${resolution.detectedSpecialty || targetSpecialty})`,
        summary: resolution.summary,
        roleHint: primaryRole,
        detectedRole: primaryRole,
        detectedRoles:
          resolution.detectedRoles.length > 0 ? resolution.detectedRoles : [primaryRole],
        detectedSpecialty: resolution.detectedSpecialty || targetSpecialty,
        detectedTendency: resolution.detectedTendency,
        detectedSkills: resolution.detectedSkills,
        contentTopics: [resolution.detectedTendency || 'کنشگری رسانه‌ای'],
        initialRequirements: mergeQaResolutionIntoRequirements([], resolvedVerdicts),
        roleSkillVerdicts: resolvedVerdicts,
        categories: ['media_content'],
        experience: '',
        experienceBasis: 'احراز و جمع‌بندی از طریق پرسش و پاسخ تعاملی هوش مصنوعی',
        participationTypes: ['individual'],
        participationBasis: 'ثبت‌شده در جلسه پرسش و پاسخ تعاملی',
        audiences: ['general_public'],
        outputs: [],
        channelMetrics: {
          membersCount: '',
          avgViewsLast30Posts: '',
          avgPostsLastWeek: '',
        },
        sourceNote: resolution.summary,
        environments: [],
        source: 'ai_approved',
        aiConfidence: resolution.finalConfidencePercent >= 90 ? 'high' : 'medium',
        aiConfidencePercent: resolution.finalConfidencePercent,
        aiReasoning: resolution.summary,
        createdAt: now,
        updatedAt: now,
      };

      onChangeActivity({
        ...activity,
        profileCards: [newCard, ...activity.profileCards],
      });
    }

    onNotify(
      'success',
      'نتیجه قطعی پرسش و پاسخ در داشبورد ثبت شد',
      docsNeededCount > 0
        ? `پیام ارسال مستندات برای ${toPersianDigits(docsNeededCount)} مورد تأییدشده در داشبورد فعال شد.`
        : 'نقش و تخصص شما با قطعیت در پرونده کاربری به‌روزرسانی گردید.'
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Back Action */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200"
        >
          <ArrowRight className="h-4 w-4" />
          <span>بازگشت به داشبورد</span>
        </button>
      </div>

      {/* Standalone Tool Intro Card */}
      <section className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-brand-tertiary">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>ابزار هوشمند احراز نقش و تخصص</span>
        </div>
        <h2 className="text-base font-bold text-brand-primary text-balance">
          ارزیابی تعاملی و رفع ابهام پرونده فعالیت
        </h2>
        <p className="text-xs font-normal text-status-gray">
          با پاسخ گزینه‌ای به پرسش‌های هدفمند، میزان اطمینان تشخیص نقش‌ها و تخصص‌های خود را به بالای ۹۰٪ برسانید و نتیجه را مستقیم در داشبورد ثبت کنید.
        </p>
      </section>

      {/* Interactive Q&A Tool */}
      <InteractiveRoleQaSection
        cards={activity.profileCards}
        focusedRequest={focusedRequest}
        showManualSelector={showManualSelector}
        onReturnToDashboard={onBackToDashboard}
        onApplyResolution={handleApplyInteractiveQaResolution}
        onNotify={onNotify}
      />

      {/* Bottom Return CTA */}
      <button
        type="button"
        onClick={onBackToDashboard}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
      >
        <MessageSquareText className="h-4 w-4 text-brand-tertiary" />
        <span>مشاهده نتایج ثبت‌شده در داشبورد کاربری</span>
      </button>
    </div>
  );
};
