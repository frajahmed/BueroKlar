import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceiptText } from '../js/scanner/receiptParser.js';

const today = new Date('2026-12-11T12:00:00Z');

test('Supermarkt-Bon mit 7 % und 19 %: größte Bemessungsgrundlage gewinnt', () => {
  const text = `
    Frischmarkt Meier GmbH
    Hauptstr. 12, 10115 Berlin
    Datum: 03.12.2026  Uhrzeit 18:42
    Brot            2,49
    Zeitung         3,90
    SUMME EUR      28,43
    MwSt 7%   18,20   1,19
    MwSt 19%   6,90   1,31
    Gegeben bar    30,00
    Rückgeld        1,57
  `;
  const result = parseReceiptText(text, today);
  assert.equal(result.vendor, 'Frischmarkt Meier GmbH');
  assert.equal(result.amount, 28.43);
  assert.equal(result.vatRate, 7);
  assert.equal(result.date, '2026-12-03');
  assert.equal(result.confidence, 'high');
});

test('Restaurant: Kategorie Bewirtung, Tausenderpunkt im Betrag', () => {
  const text = `
    Restaurant Zur Linde
    Rechnung Nr. 4711
    15.11.26
    Speisen und Getränke
    Gesamt 1.234,56
    enthaltene MwSt 19,00 % 197,12
  `;
  const result = parseReceiptText(text, today);
  assert.equal(result.category, 'Bewirtung');
  assert.equal(result.amount, 1234.56);
  assert.equal(result.vatRate, 19);
  assert.equal(result.date, '2026-11-15');
});

test('Datum wird nicht als Betrag gelesen', () => {
  const result = parseReceiptText('Kiosk Müller\n01.12.2026\nZu zahlen 5,00', today);
  assert.equal(result.amount, 5);
});

test('Datum in der Zukunft wird verworfen', () => {
  const result = parseReceiptText('Laden\n01.01.2030\nSumme 9,99', today);
  assert.equal(result.date, null);
});

test('Ohne erkennbare MwSt: 19 % als Vorschlag, aber nur geringe Sicherheit', () => {
  const result = parseReceiptText('???\nirgendwas 3,50', today);
  assert.equal(result.vatRate, 19);
  assert.equal(result.amount, 3.5);
  assert.equal(result.confidence, 'low');
});

test('Leerer Text liefert leere Felder statt Fehler', () => {
  const result = parseReceiptText('', today);
  assert.equal(result.amount, null);
  assert.equal(result.vendor, null);
  assert.equal(result.date, null);
});

test('sehr langer OCR-Text wird gekappt und liefert trotzdem schnell ein Ergebnis', () => {
  const flood = 'müll 1,23\n'.repeat(200_000) + 'Summe 42,00';
  const started = Date.now();
  const result = parseReceiptText(flood, today);
  assert.ok(Date.now() - started < 1000, 'Parsing bleibt unter einer Sekunde');
  assert.equal(typeof result.amount, 'number');
});

test('ISO-Datum auf Online-Rechnung', () => {
  const result = parseReceiptText('CloudHost UG\nDatum 2026-10-02\nSoftware Lizenz\nRechnungsbetrag 59,50\nUSt 19 % 9,50', today);
  assert.equal(result.date, '2026-10-02');
  assert.equal(result.category, 'Software');
  assert.equal(result.vatRate, 19);
});
