// Le serveur ne fait aucun appel réseau, n'écrit aucun fichier et ne lance aucun programme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const SRC = new URL('../src/', import.meta.url);
const fichiers = readdirSync(SRC).filter((f) => f.endsWith('.js'));

test('aucun accès réseau, aucune écriture, aucun programme lancé', () => {
  const interdits = [/node:(http|https|net|tls|dgram|dns|child_process|worker_threads)\b/, /\bfetch\s*\(/, /XMLHttpRequest|WebSocket/, /\b(writeFile|appendFile|createWriteStream|mkdir|unlink|rm)(Sync)?\s*\(/, /\beval\s*\(|new Function\s*\(/, /process\.env/];
  for (const f of fichiers) {
    const s = readFileSync(new URL(f, SRC), 'utf8');
    for (const re of interdits) { assert.doesNotMatch(s, re, f + ' : ' + re); }
  }
});

test('aucune clé ni API d\'intelligence artificielle', () => {
  for (const f of fichiers) {
    const s = readFileSync(new URL(f, SRC), 'utf8');
    assert.doesNotMatch(s, /api\.(openai|anthropic|mistral|perplexity)|api[_-]?key|sk-[A-Za-z0-9]{10}/i, f);
  }
});
