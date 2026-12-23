import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isValidPassword, passwordHint } from './account.ts';

const component = (name) => readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), 'utf8');

test('nové heslo musí mít aspoň 10 znaků', () => {
  assert.equal(isValidPassword('123456789'), false);
  assert.equal(isValidPassword('1234567890'), true);
  assert.match(passwordHint(), /aspoň 10 znaků/);
});

test('přihlášení délku hesla nekontroluje, starší kratší hesla platí dál', () => {
  assert.doesNotMatch(component('AuthView'), /isValidPassword|MIN_PASSWORD_LENGTH|minLength/);
});

test('potvrzení smazání účtu vyjmenuje data z obou aplikací', () => {
  const dialog = component('SettingsView').match(/<h3>\{t\("Smazat účet"[\s\S]*?<\/p>/)[0];
  for (const word of ['Knihotéky', 'Filmotéky', 'knihy', 'čtení', 'Chci číst', 'filmů', 'seriálů', 'Chci vidět', 'obálky']) {
    assert.ok(dialog.includes(word), `chybí „${word}“`);
  }
});
