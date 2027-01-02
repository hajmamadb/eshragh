'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MobileAppShell } from '@/components/navigation/MobileAppShell';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useEshragh();
  const router = useRouter();

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace('/auth');
    }
  }, [isAuthenticated, router]);

  if (!isAuthenticated) {
    return null;
  }

  return <MobileAppShell>{children}</MobileAppShell>;
}
