import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateNotificationPanelPosition } from './NotificationCenter';

test('notification panel stays inside the mobile app frame when its anchor is near the edge', () => {
  const frame = { left: 110, right: 560, bottom: 800 };
  const container = { left: 600, top: 0 };
  const position = calculateNotificationPanelPosition({
    containerLeft: container.left,
    containerTop: container.top,
    frameLeft: frame.left,
    frameRight: frame.right,
    frameBottom: frame.bottom,
    triggerRight: 646,
    triggerBottom: 64,
    viewportHeight: 800,
  });
  const panelLeft = container.left + position.left;

  assert.ok(panelLeft >= frame.left + 12);
  assert.ok(panelLeft + position.width <= frame.right - 12);
  assert.equal(position.width, 424);
});

test('notification panel respects a narrow frame and available viewport height', () => {
  const frame = { left: 30, right: 390, bottom: 420 };
  const container = { left: 340, top: 0 };
  const position = calculateNotificationPanelPosition({
    containerLeft: container.left,
    containerTop: container.top,
    frameLeft: frame.left,
    frameRight: frame.right,
    frameBottom: frame.bottom,
    triggerRight: 380,
    triggerBottom: 64,
    viewportHeight: 600,
  });
  const panelLeft = container.left + position.left;

  assert.equal(position.width, 336);
  assert.ok(panelLeft >= frame.left + 12);
  assert.ok(panelLeft + position.width <= frame.right - 12);
  assert.ok(container.top + position.top + position.maxHeight <= frame.bottom - 12);
});
