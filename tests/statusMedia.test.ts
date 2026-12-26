import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  sanitizeStatusFilenamePart,
  getExtensionFromMimeType,
  buildStatusFilename,
  parseContentRangeTotal,
  getUniqueFilePath,
  buildDetectAndPauseStatusMediaScript,
  buildResumeStatusScript,
  buildFetchStatusImageScript,
  buildFetchStatusVideoChunkScript,
  buildProbeStatusMediaMimeScript,
} from '../src/main/statusMedia.ts';

describe('Status Media Helpers', () => {
  test('sanitizeStatusFilenamePart strips invalid characters and collapses whitespace', () => {
    assert.equal(sanitizeStatusFilenamePart('Alice / Bob: Test?*'), 'Alice_Bob_Test');
    assert.equal(sanitizeStatusFilenamePart('   ...   '), 'status');
    assert.equal(sanitizeStatusFilenamePart(undefined), 'status');
    assert.equal(sanitizeStatusFilenamePart('a'.repeat(100)).length, 60);
  });

  test('getExtensionFromMimeType maps known types and defaults cleanly', () => {
    assert.equal(getExtensionFromMimeType('image/jpeg', 'image'), 'jpg');
    assert.equal(getExtensionFromMimeType('image/png; charset=utf-8', 'image'), 'png');
    assert.equal(getExtensionFromMimeType('image/webp', 'image'), 'webp');
    assert.equal(getExtensionFromMimeType('video/mp4', 'video'), 'mp4');
    assert.equal(getExtensionFromMimeType('application/octet-stream', 'video'), 'mp4');
    assert.equal(getExtensionFromMimeType('', 'image'), 'jpg');
  });

  test('buildStatusFilename formats readable timestamped filename', () => {
    const fixed = new Date(2026, 11, 25, 19, 5, 9);
    assert.equal(
      buildStatusFilename('Chessss', 'image', 'jpg', fixed),
      'WhatsApp_Status_Chessss_2026-12-25_19-05-09.jpg'
    );
    assert.equal(
      buildStatusFilename('Shanmuga Priya: Mam', 'video', '.mp4', fixed),
      'WhatsApp_Status_Shanmuga_Priya_Mam_2026-12-25_19-05-09.mp4'
    );
  });

  test('parseContentRangeTotal parses total size from Content-Range header', () => {
    assert.equal(parseContentRangeTotal('bytes 0-1572863/13967451'), 13967451);
    assert.equal(parseContentRangeTotal('bytes 0-100/*'), null);
    assert.equal(parseContentRangeTotal(null), null);
    assert.equal(parseContentRangeTotal('invalid'), null);
  });

  test('getUniqueFilePath avoids overwriting existing files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallie-status-test-'));
    try {
      const p0 = getUniqueFilePath(tmpDir, 'status.jpg');
      assert.equal(p0, path.join(tmpDir, 'status.jpg'));
      fs.writeFileSync(p0, 'a');

      const p1 = getUniqueFilePath(tmpDir, 'status.jpg');
      assert.equal(p1, path.join(tmpDir, 'status (1).jpg'));
      fs.writeFileSync(p1, 'b');

      const p2 = getUniqueFilePath(tmpDir, 'status.jpg');
      assert.equal(p2, path.join(tmpDir, 'status (2).jpg'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('generated renderer scripts are syntactically valid JS', () => {
    const scripts = [
      buildDetectAndPauseStatusMediaScript(100, 200),
      buildResumeStatusScript('https://web.whatsapp.com/stream/video?key=test'),
      buildFetchStatusImageScript('blob:https://web.whatsapp.com/abc'),
      buildFetchStatusVideoChunkScript('https://web.whatsapp.com/stream/video?key=test', 0),
      buildProbeStatusMediaMimeScript('data:image/png;base64,AAAA', 'image'),
    ];
    for (const s of scripts) {
      assert.doesNotThrow(() => new Function(s));
    }
  });
});
