/**
 * IPC：执行 shell 命令（含危险命令确认）
 */
import { exec } from 'node:child_process';
import { createRequire } from 'node:module';
import * as windowState from '../window.js';
import { isDangerous } from '../../infra/dangerous-commands.js';
import { decodeOutput, normalizeCommand } from '../../infra/decode-output.js';

const require = createRequire(import.meta.url);
const { app, dialog, ipcMain } = require('electron');

function registerCommandIpc(): void {
  ipcMain.handle('execute-command', async (event: any, { command, id }: any) => {
    if (!command || typeof command !== 'string') {
      return { id, success: false, error: 'Invalid command' };
    }
    const trimmed = normalizeCommand(command.trim());
    if (!trimmed) return { id, success: false, error: 'Command is empty' };

    const ctx = windowState.getContextByWebContents(event.sender);
    const win = ctx ? ctx.win : windowState.getMainWindow();
    const store = ctx ? ctx.sessionStore : null;
    const selectedDir = store ? store.state.selectedProjectDir : null;

    const dangerWarning = isDangerous(trimmed) ? '\n\n⚠️ Warning: this command may be risky, confirm carefully!' : '';
    const result = await dialog.showMessageBox(win, {
      type: isDangerous(trimmed) ? 'warning' : 'question',
      buttons: ['Cancel', 'Run'],
      defaultId: 0,
      cancelId: 0,
      title: 'Confirm command execution',
      message: 'The following command will be run:',
      detail: trimmed + dangerWarning,
    });
    if (result.response !== 1) {
      return { id, success: false, error: 'User cancelled execution', canceled: true };
    }
    return new Promise((resolve) => {
      const child = exec(
        trimmed,
        {
          cwd: selectedDir || process.env.USERPROFILE || app.getPath('home'),
          timeout: 30000,
          maxBuffer: 1024 * 1024,
          encoding: 'buffer',
        },
        (error: any, stdout: any, stderr: any) => {
          resolve({
            id,
            success: !error,
            stdout: decodeOutput(stdout),
            stderr: decodeOutput(stderr),
            error: error ? error.message : null,
          });
        }
      );
    });
  });
}

export { registerCommandIpc };
