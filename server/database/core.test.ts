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
  assert.equal(db.dismissSystemAnnouncement(created.id, 'user-one'), true);
  assert.equal(db.listSystemAnnouncementsForUser('user-one').length, 0);
  assert.equal(db.listSystemAnnouncementsForUser('user-two').length, 1);
  assert.equal(db.markSystemAnnouncementRead('missing-announcement', 'user-one'), false);
});

test('system announcements send full text to linked chats only when Bale delivery is enabled', () => {
  const db = new EshraghCoreDatabase(':memory:');
  for (const [phone, chatId] of [
    ['09123456789', '20001'],
    ['09123456780', '20002'],
  ]) {
    db.requestBalePhoneShare(chatId);
    assert.equal(db.linkBaleChat(phone, chatId), true);
  }

  db.createSystemAnnouncement('عنوان اطلاعیه', 'متن کامل اطلاعیه');
  assert.equal(db.claimBaleNotificationBatch(10).length, 0);

  db.createSystemAnnouncement(
    'عنوان اطلاعیه',
    'متن کامل اطلاعیه',
    {
      mode: 'all',
      roles: [],
      specialties: [],
      skills: [],
      tendencies: [],
      provinces: [],
    },
    true
  );
  const notifications = db.claimBaleNotificationBatch(10);
  assert.deepEqual(
    notifications.map((notification) => notification.chatId).sort(),
    ['20001', '20002']
  );
  assert.ok(notifications.every((notification) => notification.message === 'عنوان اطلاعیه\n\nمتن کامل اطلاعیه'));
});

test('system admin seed creates root records from server configuration without source literals', () => {
  const previous = process.env.SYSTEM_ADMIN_PHONES;
  process.env.SYSTEM_ADMIN_PHONES = '09120000000, invalid';
  try {
    const db = new EshraghCoreDatabase(':memory:');
    assert.equal(db.hasSystemAdmins(), true);
    assert.equal(db.isRootSystemAdminPhone('09120000000'), true);
    assert.equal(db.isRootSystemAdminPhone('09120000001'), false);
  } finally {
    if (previous === undefined) delete process.env.SYSTEM_ADMIN_PHONES;
    else process.env.SYSTEM_ADMIN_PHONES = previous;
  }
});
