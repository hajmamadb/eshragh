import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { HubServicesSqliteRepository } from './database';

test('HubServicesSqliteRepository seeds all 9 Eshragh Hub services and supports CRUD + requests', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-hub-srv-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const repo = new HubServicesSqliteRepository(dbPath);

  try {
    const seeded = repo.listServices(true);
    assert.equal(seeded.length, 9);
    assert.ok(seeded.some((s) => s.title === 'اتاق گفتگو' && s.kind === 'space'));
    assert.ok(seeded.some((s) => s.title === 'استودیو اشراق' && s.kind === 'space'));
    assert.ok(seeded.some((s) => s.title === 'سالن سینما اشراق' && s.kind === 'space'));
    assert.ok(seeded.some((s) => s.title === 'هاست دایرکت ادمین' && s.category === 'hosting'));
    assert.ok(seeded.some((s) => s.title === 'اکانت هوش مصنوعی' && s.costPoints === 10));

    // Create a new service
    const created = repo.upsertService({
      title: 'وام قرض‌الحسنه اشتغال‌زایی',
      kind: 'service',
      category: 'loan',
      description: 'تسهیلات ویژه کنشگران فعال اشراق',
      costPoints: 25,
      costPrefix: 'از ',
      tags: ['وام', 'اشتغال‌زایی'],
      equipmentOptions: [],
      deliveryEstimate: 'حدود ۷ روز کاری',
      status: 'active',
      sortOrder: 95,
    });
    assert.equal(repo.listServices(true).length, 10);

    // Submit a user request
    const req = repo.createRequest({
      serviceId: created.id,
      userId: 'usr_test_1',
      userFullName: 'محمد بختیاری',
      userPhone: '09112713098',
      notes: 'درخواست بررسی تسهیلات',
    });
    assert.ok(req);
    assert.equal(req.status, 'pending');

    // Admin approves request
    const updatedReq = repo.updateRequestStatus(req.id, 'approved', 'تأیید و ارجاع به واحد مالی');
    assert.ok(updatedReq);
    assert.equal(updatedReq.status, 'approved');
    assert.equal(updatedReq.adminNote, 'تأیید و ارجاع به واحد مالی');

    // Delete created service
    assert.equal(repo.deleteService(created.id), true);
    assert.equal(repo.listServices(true).length, 9);
  } finally {
    repo.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
