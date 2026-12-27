import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { AddressInfo } from 'node:net';
import { EshraghCoreDatabase } from './core';
import { createBaleMagicLinksRouter } from '../short-links/bale-magic-router';
import { createPasswordSessionRouter } from '../auth/router';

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

test('account writes reject stale revisions', () => {
  const db = new EshraghCoreDatabase(':memory:');
  const first = db.upsertAccountState('phone_09123456789', {
    userId: 'user-1',
    phone: '09123456789',
    profile: { id: 'user-1', phone: '09123456789', firstName: 'اول' },
  });
  assert.throws(
    () => db.upsertAccountState('phone_09123456789', {
      expectedUpdatedAt: new Date(Date.parse(first.updatedAt) - 1000).toISOString(),
      profile: { id: 'user-1', phone: '09123456789', firstName: 'دوم' },
    }),
    /نسخه اطلاعات حساب تغییر کرده است/
  );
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
  assert.ok(
    notifications.every(
      (notification) =>
        notification.message === 'عنوان اطلاعیه\n\nمتن کامل اطلاعیه' &&
        Boolean(notification.buttonText) &&
        /^open_esh_[A-Za-z0-9_-]{8,32}$/.test(String(notification.callbackData || ''))
    )
  );
  // Each linked user gets a distinct owner-bound callback intent (NO forwardable login URL in message text!)
  const callbacks = notifications.map((n) => n.callbackData);
  assert.equal(new Set(callbacks).size, 2);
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

test('public explore feed and profiles exclude archivedAt cards while retaining them in account state history', () => {
  const db = new EshraghCoreDatabase(':memory:');
  db.upsertAccountState(
    'phone_09123456789',
    {
      userId: 'user-archive-test',
      phone: '09123456789',
      profile: {
        id: 'user-archive-test',
        firstName: 'آرشیو',
        lastName: 'تست',
      },
      activity: {
        profileCards: [
          {
            id: 'card-active-1',
            title: 'فعالیت فعال عمومی',
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'card-archived-1',
            title: 'فعالیت آرشیوشده',
            archivedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      },
    },
    '09123456789'
  );

  const feed = db.listPublicExploreFeed();
  assert.equal(feed.length, 1);
  assert.deepEqual(
    feed[0].profileCards.map((card) => card.id),
    ['card-active-1']
  );

  const profiles = db.listPublicExploreProfiles();
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].activitiesCount, 1);

  const stored = db.getAccountState('phone_09123456789');
  const storedCards = (stored?.activity?.profileCards || []) as Array<Record<string, unknown>>;
  assert.deepEqual(
    storedCards.map((card) => card.id).sort(),
    ['card-active-1', 'card-archived-1']
  );
});

test('Bale magic short links require verified Bale link, resist preview bots, auto-login via cookie, and revoke on unlink', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const phone = '09123456789';
  const chatId = '20099';

  db.upsertAccountState(
    `phone_${phone}`,
    {
      userId: 'user-bale-magic',
      phone,
      profile: {
        id: 'user-bale-magic',
        phone,
        firstName: 'محمد',
        lastName: 'بختیاری',
        identifierValue: '0012345678',
      },
    },
    phone
  );

  // Unlinked user MUST NOT receive a magic link
  assert.equal(
    db.createBaleMagicShortLink({ phone, targetPath: '/direct?thread=dm-1' }),
    null
  );

  // Link user in Bale according to protocol
  db.requestBalePhoneShare(chatId);
  assert.equal(db.linkBaleChat(phone, chatId), true);

  // Create owner-bound Bale callback intent (no raw login URL in message text!)
  const callbackData = db.createBaleCallbackIntent({
    phone,
    chatId,
    targetPath: '/direct?thread=dm-1',
    purpose: 'direct_message',
  });
  assert.ok(callbackData && callbackData.startsWith('open_esh_'));
  const intentId = callbackData!.slice('open_esh_'.length);

  // Another Bale user clicking a forwarded button MUST be rejected with forbidden
  const foreignMint = db.mintOneTimeLinkFromBaleCallback({
    intentId,
    senderChatId: '99999999',
  });
  assert.deepEqual(foreignMint, { ok: false, reason: 'forbidden' });

  // Only the verified Bale owner can mint a strictly single-use 60s link
  const ownerMint = db.mintOneTimeLinkFromBaleCallback({
    intentId,
    senderChatId: chatId,
  });
  assert.equal(ownerMint.ok, true);
  if (!ownerMint.ok) return;
  const shortUrl = ownerMint.shortUrl;
  const code = shortUrl.split('/l/')[1];
  assert.match(code, /^[A-Za-z0-9_-]{10,16}$/);

  const app = express();
  app.use('/l', createBaleMagicLinksRouter(db));
  app.use('/api/auth', createPasswordSessionRouter(db));
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Preview bot request MUST NOT consume link or issue cookies
    const previewRes = await fetch(`${base}/l/${code}`, {
      headers: { 'User-Agent': 'BaleBot/1.0' },
      redirect: 'manual',
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.headers.get('set-cookie'), null);

    // 2. Real browser click issues session cookies and redirects to deep link with bale_auto=1
    const clickRes = await fetch(`${base}/l/${code}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/124.0' },
      redirect: 'manual',
    });
    assert.equal(clickRes.status, 302);
    assert.equal(clickRes.headers.get('location'), '/direct?thread=dm-1&bale_auto=1');
    const setCookies = clickRes.headers.getSetCookie();
    const appCookie = setCookies.find((c) => c.startsWith('eshragh_app_session='));
    assert.ok(appCookie, 'Expected eshragh_app_session cookie');

    // 3. Frontend /api/auth/session hydrates full profile from the HttpOnly cookie
    const sessionRes = await fetch(`${base}/api/auth/session`, {
      headers: { Cookie: appCookie!.split(';')[0] },
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = (await sessionRes.json()) as {
      ok: boolean;
      authenticated: boolean;
      phone?: string;
      profile?: { firstName?: string; lastName?: string };
    };
    assert.equal(sessionData.authenticated, true);
    assert.equal(sessionData.phone, phone);
    assert.equal(sessionData.profile?.firstName, 'محمد');

    // 4. Single-use burn: reusing the same link a second time MUST FAIL immediately
    const secondClick = await fetch(`${base}/l/${code}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 Chrome/124.0' },
      redirect: 'manual',
    });
    assert.equal(secondClick.status, 302);
    assert.match(String(secondClick.headers.get('location')), /^\/auth\?bale_link=/);

    // 5. Unlinking Bale (/stop) immediately revokes any active callback intents
    db.unlinkBaleChat(chatId);
    const afterUnlinkMint = db.mintOneTimeLinkFromBaleCallback({
      intentId,
      senderChatId: chatId,
    });
    assert.equal(afterUnlinkMint.ok, false);
  } finally {
    server.close();
  }
});
