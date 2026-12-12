export type Nationality = 'iranian' | 'foreign';

export type IdentifierType = 'national_code' | 'unique_foreign_code';

export type SeminaryStatus = 'seminary' | 'non_seminary';

export type UserLifecycleStatus =
  | 'initial_info'
  | 'activity_registered'
  | 'role_suggested'
  | 'role_selected'
  | 'ready_for_review'
  | 'pending_review'
  | 'approved'
  | 'needs_revision';

export type ExternalAuthProvider = 'howzeh_sso' | 'gov_sso' | 'eitaa_sso';

export interface UserProfile {
  id: string;
  passwordSet?: boolean;
  phone: string;
  nationality: Nationality;
  identifierType: IdentifierType;
  identifierValue: string;
  firstName: string;
  lastName: string;
  province: string;
  seminaryStatus: SeminaryStatus;
  seminaryLevel?: string;
  seminaryDegreeStatus?: string;
  nonSeminaryEducation?: string;
  alternativeCertificate?: string;
  acceptedTerms: boolean;
  isPhoneVerifiedMock: boolean;
  shahkarVerified?: boolean;
  shahkarTrackingId?: string;
  shahkarMode?: 'live' | 'sandbox';
  rememberMe: boolean;
  status: UserLifecycleStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  isAuthenticated: boolean;
  authMethod:
    | 'password'
    | 'passkey'
    | 'otp'
    | 'registration'
    | 'foreign_unique_code'
    | ExternalAuthProvider;
  user: UserProfile | null;
  lastLoginAt: string | null;
}
