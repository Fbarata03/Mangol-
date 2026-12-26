import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterChat } from '../src/index.ts';

test('chat filter: normal Angolan chat passes untouched', () => {
  for (const m of ['Mambo, kamba!', 'Bora ao Kinaxixi às 18h?', 'Paguei Kz 5000 pelo candongueiro', 'Tenho 2 carros e 3 casas']) {
    const r = filterChat(m);
    assert.equal(r.text, m);
    assert.equal(r.contact, false);
    assert.equal(r.insult, false);
  }
});

test('chat filter: phone numbers, emails and links never go out', () => {
  for (const m of ['liga 923 456 789', 'zap +244923456789', 'manda para kiala@gmail.com', 'vê www.site.com', 'entra em https://x.y/z', 'meu insta: kiala.ao']) {
    const r = filterChat(m);
    assert.equal(r.contact, true, m);
    assert.ok(r.text.includes('***'), m);
    assert.doesNotMatch(r.text, /\d{9}|@gmail|www\.|https?:/, m);
  }
});

test('chat filter: insults are masked, also with accents, l33t and dots', () => {
  for (const m of ['és um cabrão', 'p.u.t.a', 'que m3rda', 'FODASE']) {
    const r = filterChat(m);
    assert.equal(r.insult, true, m);
    assert.notEqual(r.text, m, m);
  }
  assert.equal(filterChat('que merda').text, 'que m****');
});
