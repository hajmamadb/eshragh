import React, { useMemo, useState } from 'react';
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
import { SmartSkillDossierPanel } from './SmartSkillDossierPanel';

interface ActivityRegistrationPageProps {
  activity: ActivityRecord;
  initialDraft?: QuickActivityDraft | null;
  onConsumeInitialDraft?: () => void;
  onChangeActivity: (next: ActivityRecord) => void;
  onPublishedProfileCard?: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const ActivityRegistrationPage: React.FC<ActivityRegistrationPageProps> = ({
  activity,
  initialDraft,
  onConsumeInitialDraft,
  onChangeActivity,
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

  const handleArchiveProfileCard = (cardId: string) => {
    const card = activity.profileCards.find((candidate) => candidate.id === cardId);
    if (!card || card.archivedAt) return;
    if (!window.confirm(`کارت «${card.title}» به بایگانی منتقل شود؟ سابقهٔ ارزیابی آن حفظ می‌شود.`)) {
      return;
    }
    const now = new Date().toISOString();
    onChangeActivity({
      ...activity,
      profileCards: activity.profileCards.map((candidate) =>
        candidate.id === cardId ? { ...candidate, archivedAt: now, updatedAt: now } : candidate
      ),
    });
    onNotify('info', 'کارت فعالیت بایگانی شد', 'کارت و سابقهٔ ارزیابی آن حذف نشده و قابل بازیابی است.');
  };

  const handleRestoreProfileCard = (cardId: string) => {
    const now = new Date().toISOString();
    onChangeActivity({
      ...activity,
      profileCards: activity.profileCards.map((candidate) => {
        if (candidate.id !== cardId) return candidate;
        return { ...candidate, archivedAt: undefined, updatedAt: now };
      }),
    });
    onNotify('success', 'کارت فعالیت از بایگانی بازیابی شد');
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
      {/* Smart 301-Skill Dossier Classification & Verification */}
      <SmartSkillDossierPanel
        onNotify={onNotify}
      />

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
          onArchiveCard={handleArchiveProfileCard}
          onRestoreCard={handleRestoreProfileCard}
        />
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
