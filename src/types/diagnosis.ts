export type SkillLevel =
  | 'familiar'
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | 'professional';

export type ConfidenceLevel = 'strong' | 'medium' | 'needs_more_info';

export type DiagnosisEngineMode = 'ismc_qwen38' | 'ai' | 'demo';

export type SkillUserStatus = 'suggested' | 'confirmed' | 'edited' | 'custom' | 'removed';

export interface DetectedSkill {
  id: string;
  name: string;
  role_id: string;
  specialty_id?: string;
  suggested_level: SkillLevel;
  reason: string;
  evidence_source: string;
  status: SkillUserStatus;
}

export interface SuggestedRoleDetail {
  role_id: string;
  match_percentage: number;
  confidence_level: ConfidenceLevel;
  domain_ids: string[];
  specialty_ids: string[];
  tendency_ids: string[];
  matching_reasons: string[];
}

export interface FollowUpQuestion {
  id: string;
  question: string;
  hint?: string;
  quick_options?: string[];
}

export interface FollowUpAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface DiagnosisResult {
  mode: DiagnosisEngineMode;
  model?: string;
  activity_summary: string;
  extracted_topics: string[];
  detected_skills: DetectedSkill[];
  suggested_roles: SuggestedRoleDetail[];
  suggested_role_ids: string[];
  suggested_domain_ids: string[];
  suggested_specialty_ids: string[];
  suggested_tendency_ids: string[];
  matching_reasons: string[];
  confidence_level: ConfidenceLevel;
  missing_information: string[];
  follow_up_questions: FollowUpQuestion[];
  generated_at: string;
}
