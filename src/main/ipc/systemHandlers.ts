import { ipcMain, dialog, nativeImage } from 'electron';
import fs from 'node:fs';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { parseGnomeFontName, getActiveWindow } from '../utils';
import { resolveGoogleFont } from '../../shared/fonts';
import { mt } from '../i18n';
import { NativePromptOptions, NativePromptResult, NativeConfirmOptions } from '../../shared/types';
import { validate } from './schemas';
import { z } from 'zod';

const execAsync = promisify(exec);

const fontResolutionSchema = z.object({
  family: z.string().trim().min(1).max(200),
  cachedUrl: z.string().trim().max(1000).optional(),
});

export function registerSystemHandlers(): void {
  ipcMain.handle('wallpaper:select-file', async () => {
    const parentWindow = getActiveWindow();
    if (!parentWindow || parentWindow.isDestroyed()) return null;
    const result = await dialog.showOpenDialog(parentWindow, {
      title: mt('main:dialogs.chooseWallpaper.title'),
      filters: [{ name: mt('main:dialogs.chooseWallpaper.filterImages'), extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }],
      properties: ['openFile'],
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return null;
    }

    const filePath = result.filePaths[0];
    try {
      const image = nativeImage.createFromPath(filePath);
      if (image.isEmpty()) return null;

      const size = image.getSize();
      const maxEdge = 1920;
      let finalImage = image;

      if (size.width > maxEdge || size.height > maxEdge) {
        const scale = Math.min(maxEdge / size.width, maxEdge / size.height);
        finalImage = image.resize({
          width: Math.round(size.width * scale),
          height: Math.round(size.height * scale),
          quality: 'better',
        });
      }

      const jpegBuffer = finalImage.toJPEG(82);
      return `data:image/jpeg;base64,${jpegBuffer.toString('base64')}`;
    } catch (err) {
      console.error('Failed to process wallpaper image:', err);
      return null;
    }
  });

  ipcMain.handle('customcss:select-file', async () => {
    const parentWindow = getActiveWindow();
    if (!parentWindow || parentWindow.isDestroyed()) return null;
    const result = await dialog.showOpenDialog(parentWindow, {
      title: mt('main:dialogs.chooseCustomCss.title'),
      filters: [
        { name: mt('main:dialogs.chooseCustomCss.filterCss'), extensions: ['css'] },
        { name: mt('main:dialogs.chooseCustomCss.filterAll'), extensions: ['*'] },
      ],
      properties: ['openFile'],
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return null;
    }

    try {
      const content = await fs.promises.readFile(result.filePaths[0], 'utf-8');
      return content.substring(0, 500000); // 500KB max
    } catch (err) {
      console.error('Failed to read custom CSS file:', err);
      return null;
    }
  });

  ipcMain.handle('system:get-fonts', async () => {
    try {
      const { stdout } = await execAsync('fc-list : family');
      const families = new Set<string>();
      stdout.split('\n').forEach((line) => {
        line.split(',').forEach((f) => {
          const trimmed = f.trim();
          if (trimmed && !trimmed.startsWith('.')) {
            families.add(trimmed);
          }
        });
      });
      return Array.from(families).sort((a, b) => a.localeCompare(b));
    } catch {
      return [
        'Inter',
        'Roboto',
        'Open Sans',
        'Lato',
        'Montserrat',
        'Poppins',
        'Ubuntu',
        'Cantarell',
        'DejaVu Sans',
        'Fira Sans',
        'Segoe UI',
        'Helvetica Neue',
        'Arial',
        'sans-serif',
      ];
    }
  });

  ipcMain.handle('system:get-fonts-meta', async () => {
    try {
      const { stdout } = await execAsync('fc-list : family spacing variable');
      const fontMap = new Map<string, { isVariable: boolean; isMono: boolean }>();
      stdout.split('\n').forEach((line) => {
        if (!line.trim()) return;
        const parts = line.split(':');
        const familiesPart = parts[0];
        let isVar = false;
        let isMono = false;

        for (let i = 1; i < parts.length; i++) {
          const part = parts[i].trim().toLowerCase();
          if (part.startsWith('variable=')) {
            isVar = part.slice(9).trim() === 'true';
          } else if (part.startsWith('spacing=')) {
            const spacingVal = part.slice(8).trim();
            if (spacingVal === '100' || spacingVal === '110' || spacingVal === 'mono' || spacingVal === 'charcell') {
              isMono = true;
            }
          }
        }

        familiesPart.split(',').forEach((f) => {
          const trimmed = f.trim();
          if (trimmed && !trimmed.startsWith('.')) {
            const current = fontMap.get(trimmed) || { isVariable: false, isMono: false };
            const nameSuggestsMono = /\b(mono|monospace|code|console)\b/i.test(trimmed);
            fontMap.set(trimmed, {
              isVariable: current.isVariable || isVar,
              isMono: current.isMono || isMono || nameSuggestsMono,
            });
          }
        });
      });

      let desktopFontName = '';
      try {
        const { stdout: gOut } = await execAsync('gsettings get org.gnome.desktop.interface font-name');
        desktopFontName = parseGnomeFontName(gOut);
      } catch {
        // Fallback
      }

      let desktopMonoFontName = '';
      try {
        const { stdout: gMonoOut } = await execAsync('gsettings get org.gnome.desktop.interface monospace-font-name');
        desktopMonoFontName = parseGnomeFontName(gMonoOut);
      } catch {
        // Fallback
      }

      let desktopFontIsVariable = false;
      if (desktopFontName) {
        desktopFontIsVariable = fontMap.get(desktopFontName)?.isVariable || false;
      }

      let desktopMonoFontIsVariable = false;
      if (desktopMonoFontName) {
        desktopMonoFontIsVariable = fontMap.get(desktopMonoFontName)?.isVariable || false;
      }

      const fonts = Array.from(fontMap.entries())
        .map(([name, meta]) => ({
          name,
          isVariable: meta.isVariable,
          isMono: meta.isMono,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

      return {
        fonts,
        desktopFont: {
          name: desktopFontName,
          isVariable: desktopFontIsVariable,
        },
        desktopMonoFont: {
          name: desktopMonoFontName,
          isVariable: desktopMonoFontIsVariable,
        },
      };
    } catch {
      return {
        fonts: [],
        desktopFont: { name: '', isVariable: false },
        desktopMonoFont: { name: '', isVariable: false },
      };
    }
  });

  ipcMain.handle('system:resolve-google-font', async (_event, rawFamily: unknown, rawCachedUrl?: unknown) => {
    const { family, cachedUrl } = validate(fontResolutionSchema, {
      family: rawFamily,
      cachedUrl: rawCachedUrl,
    });
    return await resolveGoogleFont(family, cachedUrl);
  });

  ipcMain.handle('dialog:show-prompt', async (_event, options: NativePromptOptions): Promise<NativePromptResult> => {
    const parentWindow = getActiveWindow();
    const buttons = options?.buttons && options.buttons.length > 0 ? options.buttons : [mt('common:actions.ok')];
    const result = await dialog.showMessageBox(parentWindow!, {
      type: options?.type || 'info',
      title: options?.title || mt('main:dialogs.promptDefaultTitle'),
      message: options?.message || '',
      detail: options?.detail,
      buttons,
      defaultId: options?.defaultId ?? 0,
      cancelId: options?.cancelId ?? (buttons.length > 1 ? buttons.length - 1 : 0),
      checkboxLabel: options?.checkboxLabel,
      checkboxChecked: options?.checkboxChecked,
      noLink: true,
    });
    return {
      response: result.response,
      checkboxChecked: result.checkboxChecked,
    };
  });

  ipcMain.handle('dialog:show-confirm', async (_event, options: NativeConfirmOptions): Promise<boolean> => {
    const parentWindow = getActiveWindow();
    const confirmLabel = options?.confirmLabel || mt('common:actions.ok');
    const cancelLabel = options?.cancelLabel || mt('common:actions.cancel');
    const buttons = [confirmLabel, cancelLabel];

    const result = await dialog.showMessageBox(parentWindow!, {
      type: options?.type || 'question',
      title: options?.title || mt('main:dialogs.confirmDefaultTitle'),
      message: options?.message || '',
      detail: options?.detail,
      buttons,
      defaultId: options?.defaultConfirm !== false ? 0 : 1,
      cancelId: 1,
      noLink: true,
    });
    return result.response === 0;
  });
}

