'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminVerificationOwnershipPage() {
  return <VerificationWorkspace initialStage="ownership" initialViewMode="rows" />;
}
