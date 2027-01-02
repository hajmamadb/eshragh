'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminVerificationRolesPage() {
  return <VerificationWorkspace initialStage="roles" initialViewMode="rows" />;
}
