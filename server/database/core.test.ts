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

test('confirmed role updates create unread in-app and linked Bale notifications once', () => {
  const db = new EshraghCoreDatabase(':memory:');
  const phone = '09123456789';
  const secondPhone = '09123456780';
  const chatId = '20001';
  db.requestBalePhoneShare(chatId);
  assert.equal(db.linkBaleChat(phone, chatId), true);

  const activity = (status: string) => ({
    profileCards: [
      {
        id: 'card-role-1',
        title: 'فعالیت رسانه‌ای',
        updatedAt: new Date().toISOString(),
        roleSkillVerdicts: [
          {
            itemType: 'role',
            name: 'توزیعگر',
            status,
            confidencePercent: 92,
          },
        ],
      },
    ],
  });

  db.upsertAccountState(
    `phone_${phone}`,
    {
      userId: 'user-role-1',
      phone,
      profile: { id: 'user-role-1', phone },
      activity: activity('uncertain'),
    },
    phone
  );
  db.upsertAccountState(
    `phone_${phone}`,
    {
      userId: 'user-role-1',
      phone,
      profile: { id: 'user-role-1', phone },
      activity: activity('confirmed_ai'),
    },
    phone
  );

  const notifications = db.listRenewalNotifications({
    userId: 'user-role-1',
    phone,
  });
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].notificationType, 'role_confirmed');
  assert.equal(notifications[0].actionStatus, 'pending');
  assert.match(String(notifications[0].messageFa), /توزیعگر/);

  db.upsertAccountState(
    `phone_${phone}`,
    {
      userId: 'user-role-1',
      phone,
      profile: { id: 'user-role-1', phone },
      activity: activity('confirmed_ai'),
    },
    phone
  );
  assert.equal(db.listRenewalNotifications({ userId: 'user-role-1', phone }).length, 1);
  assert.match(String(db.claimBaleNotificationBatch(10)[0]?.message), /توزیعگر/);
  assert.equal(db.markRenewalNotificationRead(String(notifications[0].id), phone), true);
  assert.equal(db.markRenewalNotificationRead(String(notifications[0].id), secondPhone), false);
  assert.equal(
    db.listRenewalNotifications({ userId: 'user-role-1', phone })[0].actionStatus,
    'confirmed_yes'
  );

  db.upsertAccountState(`phone_${secondPhone}`, {
    userId: 'user-role-2',
    phone: secondPhone,
    profile: { id: 'user-role-2', phone: secondPhone },
    activity: activity('confirmed_ai'),
  });
  assert.equal(db.listRenewalNotifications({ userId: 'user-role-2' }).length, 0);
  assert.equal(
    db.ensureRecentConfirmedRoleNotifications(`phone_${secondPhone}`, secondPhone),
    1
  );
  assert.equal(
    db.ensureRecentConfirmedRoleNotifications(`phone_${secondPhone}`, secondPhone),
    0
  );
  assert.equal(db.listRenewalNotifications({ userId: 'user-role-2' }).length, 1);
});

test('public explore feed excludes saved role-skill verification conversations', () => {
  const db = new EshraghCoreDatabase(':memory:');
  db.upsertAccountState(
    'phone_09123456789',
    {
      userId: 'user-verification-history',
      phone: '09123456789',
      profile: {
        id: 'user-verification-history',
        firstName: 'آزمایشی',
        lastName: 'کاربر',
      },
      activity: {
        profileCards: [
          {
            id: 'card-with-history',
            title: 'فعالیت آزمایشی',
            roleSkillVerdicts: [
              {
                itemType: 'skill',
                name: 'سناریونویسی',
                verificationHistory: [
                  { id: 'turn-1', sender: 'ai', text: 'این مهارت را چگونه انجام داده‌اید؟' },
                ],
              },
            ],
          },
        ],
      },
    },
    '09123456789'
  );

  const publicVerdict = db.listPublicExploreFeed()[0].profileCards[0].roleSkillVerdicts as Array<
    Record<string, unknown>
  >;
  assert.equal('verificationHistory' in publicVerdict[0], false);
  assert.equal(publicVerdict[0].name, 'سناریونویسی');
});
