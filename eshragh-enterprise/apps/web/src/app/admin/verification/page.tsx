'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminVerificationPage() {
  return <VerificationWorkspace initialStage="all" initialViewMode="rows" />;
}
