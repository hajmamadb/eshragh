import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasValidRoleDocumentSignature,
  sanitizeRoleDocumentFileName,
} from './router';

test('role document validation checks content signatures, not just MIME labels', () => {
  assert.equal(
    hasValidRoleDocumentSignature('application/pdf', Buffer.from('%PDF-1.7')),
    true
  );
  assert.equal(
    hasValidRoleDocumentSignature('image/png', Buffer.from('%PDF-1.7')),
    false
  );
  assert.equal(hasValidRoleDocumentSignature('image/jpeg', Buffer.from([0xff, 0xd8])), false);
});

test('role document file names cannot retain path segments or control characters', () => {
  assert.equal(sanitizeRoleDocumentFileName('..\\private\\proof.pdf'), 'proof.pdf');
  assert.equal(sanitizeRoleDocumentFileName('folder/\u0000\u001f'), 'document');
});
