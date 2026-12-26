import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  isStreamVideoServiceWorkerBypass,
  createCooldownTracker,
} from '../src/main/streamVideoGuard.ts';

describe('Stream Video Service Worker Bypass Guard', () => {
  describe('isStreamVideoServiceWorkerBypass', () => {
    test('detects GET /stream/video 404 with x-fb-debug header from Meta edge', () => {
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video?key=true_168989951025191@lid_3EB0E78F02246E3D4E5FCA',
          statusCode: 404,
          responseHeaders: { 'x-fb-debug': ['abc123'] },
        }),
        true
      );
    });

    test('detects proxy-status header case-insensitively', () => {
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video?key=false_status@broadcast_123',
          statusCode: 404,
          responseHeaders: { 'Proxy-Status': ['http_request_error'] },
        }),
        true
      );
    });

    test('ignores 404 without origin debug/proxy headers (e.g. local SW response)', () => {
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video?key=abc',
          statusCode: 404,
          responseHeaders: { 'content-type': ['text/plain'] },
        }),
        false
      );
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video?key=abc',
          statusCode: 404,
        }),
        false
      );
    });

    test('ignores non-404 responses, non-GET methods, and unrelated paths/hosts', () => {
      const headers = { 'x-fb-debug': ['abc'] };
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video?key=abc',
          statusCode: 206,
          responseHeaders: headers,
        }),
        false
      );
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'POST',
          url: 'https://web.whatsapp.com/stream/video?key=abc',
          statusCode: 404,
          responseHeaders: headers,
        }),
        false
      );
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/video/unified_cvc/?key=abc',
          statusCode: 404,
          responseHeaders: headers,
        }),
        false
      );
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://example.com/stream/video?key=abc',
          statusCode: 404,
          responseHeaders: headers,
        }),
        false
      );
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'https://web.whatsapp.com/stream/video',
          statusCode: 404,
          responseHeaders: headers,
        }),
        false
      );
    });

    test('handles malformed URLs safely', () => {
      assert.equal(
        isStreamVideoServiceWorkerBypass({
          method: 'GET',
          url: 'not-a-url',
          statusCode: 404,
          responseHeaders: { 'x-fb-debug': ['abc'] },
        }),
        false
      );
    });
  });

  describe('createCooldownTracker', () => {
    test('throttles duplicate triggers within cooldown window per key', () => {
      const tracker = createCooldownTracker(30_000);
      assert.equal(tracker.shouldTrigger('acc_1', 1_000), true);
      assert.equal(tracker.shouldTrigger('acc_1', 5_000), false);
      assert.equal(tracker.shouldTrigger('acc_2', 5_000), true);
      assert.equal(tracker.shouldTrigger('acc_1', 31_000), true);
    });

    test('reset allows immediate re-trigger after reload', () => {
      const tracker = createCooldownTracker(30_000);
      assert.equal(tracker.shouldTrigger('acc_1', 1_000), true);
      assert.equal(tracker.shouldTrigger('acc_1', 2_000), false);
      tracker.reset('acc_1');
      assert.equal(tracker.shouldTrigger('acc_1', 2_001), true);
    });
  });
});
