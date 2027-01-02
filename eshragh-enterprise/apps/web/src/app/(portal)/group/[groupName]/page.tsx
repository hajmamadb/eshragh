import React from 'react';
import { GroupProfileClient } from '@/components/group/GroupProfileClient';

export function generateStaticParams() {
  return [{ groupName: 'default' }];
}

export default async function GroupProfilePage({
  params,
}: {
  params: Promise<{ groupName: string }>;
}) {
  const { groupName } = await params;
  return <GroupProfileClient groupName={decodeURIComponent(groupName)} />;
}
