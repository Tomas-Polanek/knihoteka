import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { OTHER_PLACE, passwordHint, placeLabel } from './account.ts';
import { languageLabel, languageOptions, normalizeLanguage } from './bookLanguage.mjs';
import { errorText } from './errorText.mjs';
import {
  formatDecimal,
  formatNumber,
  formatPercent,
  getLang,
  plural,
  setLang,
  subscribeLang,
  t,
  weekdays,
} from './i18n.mjs';
import { isNetworkLikeError } from './offlineCache.mjs';
import { goalProgress } from './readingGoal.mjs';
import { formatMonthFromIso, formatReadingDate, monthName } from './readingLogic.mjs';

afterEach(() => setLang('cs'));

test('výchozí je čeština a změna jazyka dá vědět odběratelům', () => {
  assert.equal(getLang(), 'cs');
  let calls = 0;
  const stop = subscribeLang(() => calls++);
  setLang('cs');
  assert.equal(calls, 0);
  setLang('en');
  assert.equal(calls, 1);
  assert.equal(t('Uložit', 'Save'), 'Save');
  stop();
  setLang('cs');
  assert.equal(calls, 1);
  assert.equal(t('Uložit', 'Save'), 'Uložit');
});

test('množné číslo: čeština má tři tvary, angličtina dva', () => {
  const forms = [0, 1, 2, 4, 5, 22].map((n) => plural(n, 'kniha', 'knihy', 'knih', 'book', 'books'));
  assert.deepEqual(forms, ['knih', 'kniha', 'knihy', 'knihy', 'knih', 'knih']);
  setLang('en');
  const en = [0, 1, 2, 4, 5, 22].map((n) => plural(n, 'kniha', 'knihy', 'knih', 'book', 'books'));
  assert.deepEqual(en, ['books', 'book', 'books', 'books', 'books', 'books']);
});

test('čísla, procenta a data podle jazyka', () => {
  assert.equal(formatNumber(12345).replace(/\s/g, ' '), '12 345');
  assert.equal(formatDecimal(7.5), '7,5');
  assert.equal(formatPercent(48), '48 %');
  assert.equal(formatReadingDate('2024-06-15', 'day'), '15. června 2024');
  assert.equal(formatMonthFromIso('2024-06'), 'červen 2024');
  assert.equal(weekdays()[0], 'Po');
  setLang('en');
  assert.equal(formatNumber(12345), '12,345');
  assert.equal(formatDecimal(7.5), '7.5');
  assert.equal(formatPercent(48), '48%');
  assert.equal(formatReadingDate('2024-06-15', 'day'), '15 June 2024');
  assert.equal(formatReadingDate('2024-06-01', 'month'), 'June 2024');
  assert.equal(monthName(12), 'December');
  assert.equal(weekdays()[0], 'Mon');
  assert.equal(weekdays().length, 7);
});

test('roční cíl anglicky', () => {
  setLang('en');
  assert.equal(goalProgress({ target: 10, finished: 9, year: 2023, todayIso: '2024-03-01' }).text, 'Missed by 1 book');
  assert.equal(goalProgress({ target: 10, finished: 12, year: 2024, todayIso: '2024-03-01' }).text, 'Done, plus 2 books extra');
});

test('uložená data překlad nemění, jen jejich zobrazení', () => {
  setLang('en');
  assert.equal(OTHER_PLACE, 'Jiné');
  assert.equal(placeLabel('Veřejná knihovna'), 'Public library');
  assert.equal(placeLabel('Chata u babičky'), 'Chata u babičky');
  assert.equal(normalizeLanguage('čeština'), 'cze');
  assert.equal(languageLabel('cze'), 'Czech');
  assert.equal(languageOptions(null)[0].label, 'Not specified');
});

test('výpadek sítě se pozná i s anglickými hláškami aplikace', () => {
  setLang('en');
  assert.match(errorText(new TypeError('Failed to fetch'), 'x'), /^Couldn’t reach the server/);
  assert.equal(isNetworkLikeError(new Error(passwordHint())), false);
});

// České texty, které v angličtině zůstávají schválně.
const SRC = fileURLToPath(new URL('..', import.meta.url));
const SKIPPED_FILES = /\.test\.mjs$|\.d\.m?ts$|^app\/api\/|^app\/layout\.tsx$|^lib\/(changelog\.ts|exportLibrary\.mjs)$/;
const CZECH_BY_DESIGN = new Set([
  // Metadata stránek jsou česky jako manifest.
  'Dárek pro tebe',
  'Rozbal si ho',
  // Tištěná kartička.
  'QR kód dárku',
  'Krásné Vánoce',
  'Jméno',
  // Knihy v ukázkách průvodce.
  'Babička',
  'Božena Němcová',
  'Zdeněk Jirotka',
  // Místa se ukládají česky, zobrazení řeší placeLabel().
  'Domácí knihovna',
  'Veřejná knihovna',
  'Knihkupectví',
  'Půjčeno',
  OTHER_PLACE,
]);
// Tyto konstanty se překládají až při použití.
const CZECH_CONSTANTS = /^(CZECH_MONTHS_\w+|LANGUAGES|NETWORK_ERROR_TEXT|OFFLINE_BANNER_TEXT|SERVER_MESSAGES)$/;
const CZECH = /[ěščřžýáíéúůťďňĚŠČŘŽÝÁÍÉÚŮŤĎŇ„]/;

function untranslated(file) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText();
      if (name === 't' || name === 'plural' || name.startsWith('console.')) return;
    }
    if (ts.isVariableDeclaration(node) && CZECH_CONSTANTS.test(node.name.getText())) return;
    const isText =
      ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node);
    const text = isText ? node.text.replaceAll('Knihotéka', '').trim() : '';
    if (CZECH.test(text) && !CZECH_BY_DESIGN.has(text) && !/^Kdyby se aplikace ptala/.test(text)) found.push(text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test('každý český text v rozhraní má vedle sebe anglický', () => {
  const missing = readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|mjs)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => !SKIPPED_FILES.test(relative(SRC, file)))
    .flatMap((file) => untranslated(file).map((text) => `${relative(SRC, file)}: ${text}`));
  assert.deepEqual(missing, []);
});
