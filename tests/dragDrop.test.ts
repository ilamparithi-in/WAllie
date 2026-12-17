import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

type ListenerEntry = {
  listener: (e: any) => void;
  capture: boolean;
};

function createDomMock() {
  const windowListeners = new Map<string, ListenerEntry[]>();
  const bodyClasses = new Set<string>();

  const mockDocument = {
    head: {
      appendChild: () => {},
    },
    body: {
      classList: {
        add: (cls: string) => bodyClasses.add(cls),
        remove: (cls: string) => bodyClasses.delete(cls),
        contains: (cls: string) => bodyClasses.has(cls),
      },
    },
    createElement: () => ({ id: '', textContent: '' }),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };

  const mockWindow = {
    addEventListener: (type: string, listener: (e: any) => void, capture = false) => {
      const list = windowListeners.get(type) ?? [];
      list.push({ listener, capture: Boolean(capture) });
      windowListeners.set(type, list);
    },
  };

  function dispatchWindowEvent(type: string, event: Record<string, any>, { captureOnly = false } = {}) {
    const entries = windowListeners.get(type) ?? [];
    for (const entry of entries) {
      if (entry.capture) {
        entry.listener(event);
      }
    }
    if (!captureOnly) {
      for (const entry of entries) {
        if (!entry.capture) {
          entry.listener(event);
        }
      }
    }
  }

  return { mockWindow, mockDocument, bodyClasses, dispatchWindowEvent };
}

describe('Drag and Drop Stabilizer', () => {
  test('clears wallie-file-dragging on capture-phase drop, dragleave(null), dragend, blur, and pointerdown', async () => {
    const { mockWindow, mockDocument, bodyClasses, dispatchWindowEvent } = createDomMock();
    (globalThis as any).window = mockWindow;
    (globalThis as any).document = mockDocument;

    const tsSource = fs
      .readFileSync(path.resolve('src/preload/inject/dragDrop.ts'), 'utf8')
      .replace(/^\s*import\s+['"]\.\/types['"];?\s*$/m, '')
      .replace(/export\s+function\s+initDragDropStabilizer/, 'function initDragDropStabilizer');
    const jsSource = stripTypeScriptTypes(tsSource, { mode: 'strip' });
    const initDragDropStabilizer = new Function(
      'window',
      'document',
      `${jsSource}\nreturn initDragDropStabilizer;`
    )(mockWindow, mockDocument) as () => void;
    initDragDropStabilizer();

    const makeFileDragEvent = (extra: Record<string, any> = {}) => ({
      isTrusted: true,
      dataTransfer: { types: ['Files'], files: [] },
      preventDefault: () => {},
      stopPropagation: () => {},
      ...extra,
    });

    // 1. dragenter adds wallie-file-dragging; capture-phase drop clears it even if bubble phase is stopped
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    assert.equal(bodyClasses.has('wallie-file-dragging'), true);
    dispatchWindowEvent('drop', makeFileDragEvent(), { captureOnly: true });
    assert.equal(bodyClasses.has('wallie-file-dragging'), false);

    // 2. unbalanced dragenter + dragleave with relatedTarget === null clears wallie-file-dragging
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    assert.equal(bodyClasses.has('wallie-file-dragging'), true);
    dispatchWindowEvent('dragleave', makeFileDragEvent({ relatedTarget: null }));
    assert.equal(bodyClasses.has('wallie-file-dragging'), false);

    // 3. dragend clears wallie-file-dragging
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    assert.equal(bodyClasses.has('wallie-file-dragging'), true);
    dispatchWindowEvent('dragend', { isTrusted: true });
    assert.equal(bodyClasses.has('wallie-file-dragging'), false);

    // 4. window blur clears wallie-file-dragging
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    assert.equal(bodyClasses.has('wallie-file-dragging'), true);
    dispatchWindowEvent('blur', {});
    assert.equal(bodyClasses.has('wallie-file-dragging'), false);

    // 5. pointerdown safety net clears wallie-file-dragging
    dispatchWindowEvent('dragenter', makeFileDragEvent());
    assert.equal(bodyClasses.has('wallie-file-dragging'), true);
    dispatchWindowEvent('pointerdown', { isTrusted: true });
    assert.equal(bodyClasses.has('wallie-file-dragging'), false);
  });
});
