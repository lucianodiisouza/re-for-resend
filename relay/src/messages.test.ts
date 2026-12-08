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

test('optional events read in both languages and count', () => {
  const delayed = { kind: 'delayed' as const, data: { to: ['ana@x.com'], subject: 'Oi' } };
  const assigned = { kind: 'assigned' as const, data: { assignee: 'bo@x.com', subject: 'Ajuda' } };
  const gone = { kind: 'domainDeleted' as const, data: { name: 'x.com' } };
  assert.equal(compose([delayed], 'pt-BR').body, '"Oi" para ana@x.com ainda não foi entregue');
  assert.equal(compose([assigned], 'en').body, `"Ajuda" is now bo@x.com's`);
  assert.equal(compose([gone], 'en').title, 'Domain removed');
  assert.equal(compose([delayed, delayed], 'en').title, '2 delayed deliveries');
  assert.equal(compose([assigned, gone], 'pt-BR').body, 'Conversa atribuída · Domínio removido');
});
