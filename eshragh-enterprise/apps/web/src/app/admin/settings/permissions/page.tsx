'use client';

import React from 'react';
import { CoreSettingsWorkspace } from '@/components/admin/CoreSettingsWorkspace';

export default function AdminSettingsPermissionsPage() {
  return <CoreSettingsWorkspace initialTab="entity_roles" />;
}
