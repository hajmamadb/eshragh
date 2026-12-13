import assert from 'node:assert/strict';
import test from 'node:test';
import { EshraghCoreDatabase } from './core';

test('system announcements keep read state separate per user', () => {
  const db = new EshraghCoreDatabase(':memory:');
  const created = db.createSystemAnnouncement('آزمایش اعلان', 'متن پیام');

  const userOneBeforeRead = db.listSystemAnnouncementsForUser('user-one');
  const userTwoBeforeRead = db.listSystemAnnouncementsForUser('user-two');
  assert.equal(userOneBeforeRead[0]?.isRead, 0);
  assert.equal(userTwoBeforeRead[0]?.isRead, 0);
  assert.equal(db.listSystemAnnouncementsForAdmin()[0]?.readCount, 0);

  assert.equal(db.markSystemAnnouncementRead(created.id, 'user-one'), true);
  assert.equal(db.markSystemAnnouncementRead(created.id, 'user-one'), true);
  assert.equal(db.listSystemAnnouncementsForUser('user-one')[0]?.isRead, 1);
  assert.equal(db.listSystemAnnouncementsForUser('user-two')[0]?.isRead, 0);
  assert.equal(db.listSystemAnnouncementsForAdmin()[0]?.readCount, 1);
  assert.equal(db.markSystemAnnouncementRead('missing-announcement', 'user-one'), false);
});
