import React, { useMemo, useState } from 'react';
import { ArrowLeft, LayoutDashboard, Save } from 'lucide-react';
import {
  ActivityEnvironment,
  ActivityRecord,
  ChannelMetrics,
  ProfileActivityCard,
  QuickActivityDraft,
} from '../../types/activity';
import { ChannelMetricsDetectorModal } from './ChannelMetricsDetectorModal';
import { LinkActivityIntroSection } from './LinkActivityIntroSection';
import { ProfileActivityCardsSection } from './ProfileActivityCardsSection';

interface ActivityRegistrationPageProps {
  activity: ActivityRecord;
  initialDraft?: QuickActivityDraft | null;
  onConsumeInitialDraft?: () => void;
  onChangeActivity: (next: ActivityRecord) => void;
  onSaveDraft: () => void;
  onGoToDashboard: () => void;
  onPublishedProfileCard?: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const ActivityRegistrationPage: React.FC<ActivityRegistrationPageProps> = ({
  activity,
  initialDraft,
  onConsumeInitialDraft,
  onChangeActivity,
  onSaveDraft,
  onGoToDashboard,
  onPublishedProfileCard,
  onNotify,
}) => {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [metricsTarget, setMetricsTarget] = useState<{
    cardId: string;
    environmentId: string;
  } | null>(null);

  const activeMetricsTarget = useMemo(() => {
    if (!metricsTarget) return null;
    const card = activity.profileCards.find((c) => c.id === metricsTarget.cardId);
    if (!card) return null;
    const env = card.environments.find((e) => e.id === metricsTarget.environmentId);
    if (!env) return null;
    return { card, env };
  }, [activity.profileCards, metricsTarget]);

  const handleAddProfileCard = (card: ProfileActivityCard) => {
    const mergedCategories = Array.from(
      new Set([...activity.categories, ...card.categories])
    );
    const mergedParticipation = Array.from(
      new Set([...activity.participationTypes, ...card.participationTypes])
    );
    const mergedAudiences = Array.from(
      new Set([...activity.audiences, ...card.audiences])
    );
    const mergedEnvs = activity.environments.includes('cyberspace')
      ? activity.environments
      : (['cyberspace', ...activity.environments] as ActivityEnvironment[]);

    const nextDescription = activity.description.trim()
      ? activity.description
      : card.summary;

    const nextCustomOutputs = activity.customOutputs.trim()
      ? activity.customOutputs
      : card.outputs.join('، ');

    onChangeActivity({
      ...activity,
      profileCards: [card, ...activity.profileCards],
      categories: mergedCategories,
      description: nextDescription,
      experience: activity.experience || card.experience,
      participationTypes: mergedParticipation,
      environments: mergedEnvs,
      audiences: mergedAudiences,
      customOutputs: nextCustomOutputs,
    });
    onPublishedProfileCard?.();
  };

  const handleRemoveProfileCard = (cardId: string) => {
    onChangeActivity({
      ...activity,
      profileCards: activity.profileCards.filter((c) => c.id !== cardId),
    });
    onNotify('info', 'کارت فعالیت از پروفایل حذف شد');
  };

  const handleApplyEnvironmentMetrics = (
    cardId: string,
    environmentId: string,
    nextMetrics: ChannelMetrics
  ) => {
    const now = new Date().toISOString();
    const nextCards = activity.profileCards.map((card) => {
      if (card.id !== cardId) return card;
      return {
        ...card,
        updatedAt: now,
        environments: card.environments.map((env) =>
          env.id === environmentId ? { ...env, metrics: nextMetrics } : env
        ),
      };
    });
    onChangeActivity({
      ...activity,
      profileCards: nextCards,
    });
    onNotify(
      'success',
      'آمار اختصاصی لینک ذخیره شد',
      'تعداد ممبر، میانگین بازدید و انتشار هفتگی این لینک در داشبورد به‌روزرسانی شد.'
    );
  };

  return (
    <div className="space-y-4">
      {/* Link-Based Activity Intro & AI Card Preview */}
      <LinkActivityIntroSection
        initialDraft={initialDraft}
        onConsumeInitialDraft={onConsumeInitialDraft}
        onAddProfileCard={handleAddProfileCard}
        onAnalyzingChange={setIsAnalyzing}
        onNotify={onNotify}
      />

      {/* Profile Activity Cards & Environments */}
      {!isAnalyzing && activity.profileCards.length > 0 && (
        <ProfileActivityCardsSection
          cards={activity.profileCards}
          onOpenMetricsDetector={(cardId, environmentId) =>
            setMetricsTarget({ cardId, environmentId })
          }
          onRemoveCard={handleRemoveProfileCard}
        />
      )}

      {/* Mobile Action Strip */}
      {!isAnalyzing && (
        <div className="flex flex-col gap-2.5 rounded-[16px] border border-ui-border bg-brand-surface p-4">
          <button
            type="button"
            onClick={onGoToDashboard}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>مشاهده در داشبورد کاربری</span>
            <ArrowLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onSaveDraft}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200"
          >
            <Save className="h-4 w-4 text-status-gray" />
            <span>ذخیره اطلاعات</span>
          </button>
        </div>
      )}

      {activeMetricsTarget && (
        <ChannelMetricsDetectorModal
          environmentTitle={activeMetricsTarget.env.title}
          platformLabel={activeMetricsTarget.env.platformLabel}
          environmentUrl={activeMetricsTarget.env.url}
          initialDescription={
            activeMetricsTarget.card.sourceNote || activeMetricsTarget.card.summary
          }
          initialMetrics={activeMetricsTarget.env.metrics}
          onApplyMetrics={(nextMetrics) =>
            handleApplyEnvironmentMetrics(
              activeMetricsTarget.card.id,
              activeMetricsTarget.env.id,
              nextMetrics
            )
          }
          onClose={() => setMetricsTarget(null)}
        />
      )}
    </div>
  );
};
