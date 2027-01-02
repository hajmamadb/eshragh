'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminVerificationIdentityPage() {
  return <VerificationWorkspace initialStage="identity" initialViewMode="rows" />;
}
