'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminVerificationSkillsPage() {
  return <VerificationWorkspace initialStage="skills" initialViewMode="rows" />;
}
