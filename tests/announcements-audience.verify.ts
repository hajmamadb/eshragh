import assert from 'node:assert/strict';
import test from 'node:test';
import { EshraghCoreDatabase } from '../server/database/core';

function registerAudienceUser(
  db: EshraghCoreDatabase,
  userId: string,
  phone: string,
  province: string,
  card: Record<string, unknown>
): void {
  db.upsertAccountState(`phone_${phone}`, {
    userId,
    phone,
    profile: { id: userId, phone, province },
    activity: { profileCards: [card] },
  });
}

test('system announcements match selected criteria and send full Bale text only to recipients', () => {
  const db = new EshraghCoreDatabase(':memory:');
  registerAudienceUser(db, 'user-one', '09123456789', 'تهران', {
    detectedRole: 'طراح',
    detectedSpecialty: 'رسانه',
    detectedTendency: 'گرافیک',
    detectedSkills: ['طراحی'],
  });
  registerAudienceUser(db, 'user-two', '09123456780', 'قم', {
    detectedRole: 'نویسنده',
    detectedSpecialty: 'رسانه',
    detectedTendency: 'متن',
    detectedSkills: ['نویسندگی'],
  });

  const options = db.getSystemAnnouncementAudienceOptions();
  assert.equal(options.totalUsers, 2);
  assert.deepEqual(options.roles, ['طراح', 'نویسنده']);

  const audience = {
    mode: 'filtered' as const,
    roles: ['طراح', 'نویسنده'],
    specialties: ['رسانه'],
    skills: ['طراحی'],
    tendencies: [],
    provinces: ['تهران'],
  };
  assert.equal(db.countSystemAnnouncementAudience(audience), 1);
  assert.equal(
    db.countSystemAnnouncementAudience({
      mode: 'filtered',
      roles: [],
      specialties: [],
      skills: [],
      tendencies: [],
      provinces: [],
    }),
    0
  );

  db.requestBalePhoneShare('20001');
  db.requestBalePhoneShare('20002');
  assert.equal(db.linkBaleChat('09123456789', '20001'), true);
  assert.equal(db.linkBaleChat('09123456780', '20002'), true);

  const withoutBale = db.createSystemAnnouncement(
    'یادآوری',
    'متن پیام کامل',
    audience,
    false
  );
  assert.equal(withoutBale.sendViaBale, false);
  assert.equal(db.claimBaleNotificationBatch(10).length, 0);

  const withBale = db.createSystemAnnouncement(
    'اطلاعیه',
    'متن کامل برای مخاطبان',
    audience,
    true
  );
  assert.equal(withBale.recipientCount, 1);
  assert.equal(
    db.listSystemAnnouncementsForUser('user-one', true).some(
      (announcement) => announcement.id === withBale.id
    ),
    true
  );
  assert.equal(
    db.listSystemAnnouncementsForUser('user-two', true).some(
      (announcement) => announcement.id === withBale.id
    ),
    false
  );
  assert.equal(
    db.markSystemAnnouncementRead(String(withBale.id), 'user-two'),
    false
  );
  assert.equal(
    db.markSystemAnnouncementRead(String(withBale.id), 'user-one'),
    true
  );
  assert.equal(
    db.dismissSystemAnnouncement(String(withBale.id), 'user-two'),
    false
  );
  assert.equal(
    db.dismissSystemAnnouncement(String(withBale.id), 'user-one'),
    true
  );
  assert.equal(
    db.listSystemAnnouncementsForUser('user-one', true).some(
      (announcement) => announcement.id === withBale.id
    ),
    false
  );

  const queued = db.claimBaleNotificationBatch(10);
  assert.equal(queued.length, 1);
  assert.equal(queued[0]?.chatId, '20001');
  assert.equal(queued[0]?.message, 'اطلاعیه\n\nمتن کامل برای مخاطبان');
});
