import { getCoreDatabase } from '../database/core';
import { sendBaleMessage } from './client';

let isDispatching = false;

export async function dispatchBaleNotificationOutbox(): Promise<void> {
  if (isDispatching) return;
  isDispatching = true;
  try {
    const db = getCoreDatabase();
    const notifications = db.claimBaleNotificationBatch(10);
    for (const notification of notifications) {
      try {
        await sendBaleMessage(notification.chatId, notification.message);
        db.markBaleNotificationSent(notification.id);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unknown Bale notification failure';
        db.markBaleNotificationFailed(notification.id, message);
        console.error('Bale notification delivery failed.', {
          notificationId: notification.id,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    }
  } finally {
    isDispatching = false;
  }
}
