import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vatRateSchema, paginationSchema } from '../lib/schemas.js';
import { grossFromNet, netFromGross, roundMoney } from '../lib/money.js';

test('MwSt-Satz akzeptiert Zahlen 0, 7, 19 und sonst nichts', () => {
  assert.equal(vatRateSchema.safeParse(19).success, true);
  assert.equal(vatRateSchema.safeParse(7).success, true);
  assert.equal(vatRateSchema.safeParse(0).success, true);
  assert.equal(vatRateSchema.safeParse(16).success, false);
  assert.equal(vatRateSchema.safeParse('19').success, false);
});

test('Pagination hat Standardwerte und eine Obergrenze', () => {
  assert.deepEqual(paginationSchema.parse({}), { limit: 50, offset: 0 });
  assert.equal(paginationSchema.safeParse({ limit: '500' }).success, false);
  assert.equal(paginationSchema.parse({ limit: '25', offset: '50' }).offset, 50);
});

test('Geldbeträge werden auf Cent gerundet', () => {
  assert.equal(grossFromNet(10.1, 19), 12.02);
  assert.equal(netFromGross(119, 19), 100);
  assert.equal(roundMoney(1.005), 1.01);
});
