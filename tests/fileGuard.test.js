import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sniffImageType } from '../js/scanner/fileGuard.js';

const bytes = (...values) => Uint8Array.from(values);

test('erkennt JPEG, PNG, GIF und WebP an der Signatur', () => {
  assert.equal(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg');
  assert.equal(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'image/png');
  assert.equal(sniffImageType(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)), 'image/gif');
  assert.equal(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50)), 'image/webp');
});

test('erkennt PDF getrennt, damit es gezielt abgelehnt werden kann', () => {
  assert.equal(sniffImageType(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31)), 'application/pdf');
});

test('eine als Bild getarnte Datei wird nicht als Bild akzeptiert', () => {
  // HTML-Datei mit .jpg-Endung: Signatur passt zu keinem erlaubten Typ.
  assert.equal(sniffImageType(bytes(0x3c, 0x21, 0x44, 0x4f, 0x43, 0x54)), null);
  assert.equal(sniffImageType(bytes(0x00, 0x01, 0x02)), null);
});
