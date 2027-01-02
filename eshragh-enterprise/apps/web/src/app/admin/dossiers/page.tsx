'use client';

import React from 'react';
import { VerificationWorkspace } from '@/components/admin/VerificationWorkspace';

export default function AdminDossiersPage() {
  return <VerificationWorkspace initialStage="all" initialViewMode="dossiers" />;
}
