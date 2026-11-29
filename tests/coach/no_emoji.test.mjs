import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const COACH_JS = path.join(ROOT, 'coach/js');

// Regex kiểm tra toàn bộ emoji và ký tự biểu tượng theo brief DINO-022:
// U+1F300–1FAFF (Emoji, biểu tượng) & U+2600–27BF (Dingbats, Miscellaneous Symbols)
const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function walkJsFiles(dir, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJsFiles(fullPath, fileList);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

test('DINO-022: Quét toàn bộ coach/js đảm bảo KHÔNG còn emoji hay dingbats (U+1F300–1FAFF, U+2600–27BF)', () => {
  const files = walkJsFiles(COACH_JS);
  assert.ok(files.length > 15, `Phải tìm thấy các file js trong coach/js (tìm được ${files.length} files)`);

  const violations = [];

  for (const file of files) {
    const relPath = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (EMOJI_REGEX.test(line)) {
        const matches = line.match(new RegExp(EMOJI_REGEX.source, 'gu')) || [];
        violations.push({
          file: relPath,
          lineNo: i + 1,
          matches,
          lineText: line.trim(),
        });
      }
    }
  }

  if (violations.length > 0) {
    const details = violations
      .map((v) => `${v.file}:${v.lineNo} [${v.matches.join(', ')}] -> ${v.lineText}`)
      .join('\n');
    assert.fail(`Phát hiện ${violations.length} dòng chứa emoji trong coach/js:\n${details}`);
  }

  assert.equal(violations.length, 0, 'Toàn bộ coach/js sạch bóng emoji!');
});
