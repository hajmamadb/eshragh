import React from 'react';
import {
  ActivityEnvironment,
  ActivityRecord,
  ProfileActivityCard,
  QuickActivityDraft,
} from '../../types/activity';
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
