import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compose } from './messages.ts';

const bounce = { kind: 'bounce' as const, data: { to: ['ana@x.com'], subject: 'Oi' } };

test('one item reads as itself, in the device language', () => {
  assert.deepEqual(compose([bounce], 'pt-BR'), { title: 'Bounce', body: 'ana@x.com rejeitou "Oi"' });
  assert.deepEqual(compose([bounce], 'en'), { title: 'Bounce', body: 'ana@x.com rejected "Oi"' });
});

test('several of one kind are counted, with the latest', () => {
  const r = compose([bounce, bounce, bounce], 'pt-BR');
  assert.equal(r.title, '3 bounces');
  assert.equal(r.body, 'Último: ana@x.com rejeitou "Oi"');
});

test('a mix becomes a summary', () => {
  const recv = { kind: 'received' as const, data: { from: 'Ana Lima <ana@x.com>', to: ['s@y.com'], subject: 'Ajuda' } };
  const r = compose([recv, bounce, bounce], 'pt-BR', 'oprimo.dev');
  assert.equal(r.title, '3 alertas · oprimo.dev');
  assert.equal(r.body, '2 bounces · Email recebido');
  assert.equal(compose([recv, bounce], 'pt-BR', null, true).title, 'Resumo do não perturbe');
});

test('sender names come out of "Name <address>"', () => {
  const recv = { kind: 'received' as const, data: { from: 'Ana Lima <ana@x.com>', to: ['s@y.com'], subject: 'Ajuda' } };
  assert.equal(compose([recv], 'pt-BR').body, 'Ana Lima escreveu para s@y.com: "Ajuda"');
});
