import React from 'react';
import {
  ActivityEnvironment,
  ActivityRecord,
  ProfileActivityCard,
  QuickActivityDraft,
} from '../../types/activity';
import { getAuthSession } from '../../services/auth.service';
import { smartDossierService } from '../../services/smart-dossier.service';
import { LinkActivityIntroSection } from './LinkActivityIntroSection';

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
  const handleAddProfileCard = (card: ProfileActivityCard) => {
    // 1. Publish card IMMEDIATELY (never wait for human specialist approval)
    const publishedCard: ProfileActivityCard = {
      ...card,
      cardPublishStatus: 'published_claimed',
      dossierSyncStatus: 'sync_pending',
    };

    const mergedCategories = Array.from(
      new Set([...activity.categories, ...publishedCard.categories])
    );
    const mergedParticipation = Array.from(
      new Set([...activity.participationTypes, ...publishedCard.participationTypes])
    );
    const mergedAudiences = Array.from(
      new Set([...activity.audiences, ...publishedCard.audiences])
    );
    const mergedEnvs = activity.environments.includes('cyberspace')
      ? activity.environments
      : (['cyberspace', ...activity.environments] as ActivityEnvironment[]);

    const nextDescription = activity.description.trim()
      ? activity.description
      : publishedCard.summary;

    const nextCustomOutputs = activity.customOutputs.trim()
      ? activity.customOutputs
      : publishedCard.outputs.join('، ');

    const nextActivity: ActivityRecord = {
      ...activity,
      profileCards: [publishedCard, ...activity.profileCards],
      categories: mergedCategories,
      description: nextDescription,
      experience: activity.experience || publishedCard.experience,
      participationTypes: mergedParticipation,
      environments: mergedEnvs,
      audiences: mergedAudiences,
      customOutputs: nextCustomOutputs,
    };

    onChangeActivity(nextActivity);
    onPublishedProfileCard?.();

    // 2. Automatically create Smart Dossier + per-field Specialist Queue items in background (with retry on failure)
    const authUser = getAuthSession()?.user;
    const fullName = authUser
      ? `${authUser.firstName || ''} ${authUser.lastName || ''}`.trim()
      : '';

    const syncDossierWithRetry = async (attempt = 1): Promise<void> => {
      try {
        const createdCase = await smartDossierService.createCaseForPublishedCard(
          publishedCard,
          fullName
        );
        onChangeActivity({
          ...nextActivity,
          profileCards: nextActivity.profileCards.map((c) =>
            c.id === publishedCard.id
              ? {
                  ...c,
                  dossierCaseId: createdCase.id,
                  dossierSyncStatus: 'synced',
                  cardPublishStatus: 'pre_reviewed',
                  fieldAssessments: createdCase.fieldAssessments || [],
                }
              : c
          ),
        });
      } catch {
        if (attempt < 2) {
          window.setTimeout(() => void syncDossierWithRetry(attempt + 1), 2500);
        }
      }
    };
    void syncDossierWithRetry(1);
  };

  return (
    <div className="space-y-4">
      <LinkActivityIntroSection
        initialDraft={initialDraft}
        onConsumeInitialDraft={onConsumeInitialDraft}
        onAddProfileCard={handleAddProfileCard}
        onNotify={onNotify}
      />
    </div>
  );
};
