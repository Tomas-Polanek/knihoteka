import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIsbn, isValidIsbn10, isValidIsbn13, isbn10to13, isbn13to10, toIsbn13, isCzechOrSlovakIsbn } from '../src/isbn.mjs';

test('normalizace odstraní pomlčky, mezery a prefix ISBN', () => {
  assert.equal(normalizeIsbn('ISBN 978-80-246-0683-5'), '9788024606835');
  assert.equal(normalizeIsbn('isbn-10: 80-246-0683-6'), '8024606836');
  assert.equal(normalizeIsbn('0-8044-2957-x'), '080442957X');
  assert.equal(normalizeIsbn(null), '');
});

test('validace kontrolní číslice ISBN-10 a ISBN-13', () => {
  assert.ok(isValidIsbn13('9788024606835'));
  assert.ok(!isValidIsbn13('9788024606836'));
  assert.ok(!isValidIsbn13('1234567890123')); // musí začínat 978/979
  assert.ok(isValidIsbn10('8024606836'));
  assert.ok(isValidIsbn10('080442957X'));
  assert.ok(!isValidIsbn10('8024606837'));
});

test('převody mezi ISBN-10 a ISBN-13 jsou vzájemně inverzní', () => {
  assert.equal(isbn10to13('8024606836'), '9788024606835');
  assert.equal(isbn13to10('9788024606835'), '8024606836');
  assert.equal(isbn13to10(isbn10to13('080442957X')), '080442957X');
  assert.equal(isbn13to10('9791032305690'), null); // 979 nemá ISBN-10
});

test('toIsbn13 vrací kanonický klíč nebo null', () => {
  assert.equal(toIsbn13('80-246-0683-6'), '9788024606835');
  assert.equal(toIsbn13('978-80-246-0683-5'), '9788024606835');
  assert.equal(toIsbn13('9788024606830'), null);
  assert.equal(toIsbn13('Saturnin'), null);
});

test('prefix 978-80 = české/slovenské ISBN (neříká nic o jazyce)', () => {
  assert.ok(isCzechOrSlovakIsbn('9788024606835'));
  assert.ok(!isCzechOrSlovakIsbn('9780887811005'));
});
