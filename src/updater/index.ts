/**
 * Cuckoo Code 自动更新模块
 * 使用 electron-updater + generic provider（GitHub Releases）检查并下载更新。
 * 职责：检查更新、下载进度提示、下载完成提醒、网络错误友好提示。
 */
import { createRequire } from 'node:module';
import updaterPkg from 'electron-updater';

// electron 特殊：其 index.js 导出字符串，须用 createRequire（见 P3a 手册 1.5）
const require = createRequire(import.meta.url);
const { app, dialog, Notification } = require('electron');
const { autoUpdater } = updaterPkg;

// ========== 日志配置 ==========
// 打包版禁用文件日志持久化：不加载 electron-log，也不写文件
if (app.isPackaged) {
  autoUpdater.logger = console;
} else {
  const { default: log } = await import('electron-log');
  autoUpdater.logger = log;
  (autoUpdater.logger as any).transports.file.level = 'info';
}
autoUpdater.autoDownload = false; // 检测到更新后不自动下载，等用户确认
autoUpdater.autoInstallOnAppQuit = true; // 退出时自动安装（支持 NSIS）

// ========== 状态标志 ==========
let updateChecked = false;       // 是否已执行过检查
let updateDownloaded = false;    // 是否已下载完成
let isManualCheck = false;       // 是否是用户手动触发的检查
let mainWindowRef: any = null;   // 主窗口引用（用于弹出对话框）

/** 设置主窗口引用，用于对话框定位 */
function setMainWindow(win: any): void {
  mainWindowRef = win;
}

/** 判断错误是否为网络连接类问题 */
function isNetworkError(error: any): boolean {
  const msg = String(error && (error.message || error.stack) || '').toLowerCase();
  const networkKeywords = [
    'net::err',
    'err_connection',
    'err_name_not_resolved',
    'err_internet_disconnected',
    'err_network_changed',
    'err_proxy_connection_failed',
    'err_tunnel_connection_failed',
    'enotfound',
    'etimedout',
    'econnrefused',
    'econnreset',
    'cert_authority_invalid',
    'cert_common_name_invalid',
    'cert_date_invalid',
    'unable to resolve',
    'connect timeout',
    'network is unreachable',
    'socket hang up',
    'tls handshake',
  ];
  return networkKeywords.some((kw) => msg.includes(kw));
}

/** 判断错误是否为 GitHub 访问受限类问题 */
function isGitHubAccessError(error: any): boolean {
  const msg = String(error && (error.message || error.stack) || '').toLowerCase();
  const githubKeywords = [
    '403',
    '404',
    'rate limit',
    'api.github.com',
    'github',
    'forbidden',
    'unauthorized',
  ];
  return githubKeywords.some((kw) => msg.includes(kw));
}

/** 显示系统通知（不打断用户） */
function showNotification(title: string, body: string): void {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
}

/** 弹出更新失败对话框，提供重试/取消选项 */
async function showUpdateErrorDialog(error: any, isManual: boolean): Promise<boolean> {
  // 自动检查失败时，静默提示即可，不弹对话框打扰用户
  if (!isManual) {
    const detail = isNetworkError(error) || isGitHubAccessError(error)
      ? 'Cannot reach the update server (GitHub). Check your network connection.'
      : 'An unknown error occurred, please try again later.';
    showNotification('Update check failed', detail);
    return false; // 自动检查失败不弹对话框
  }

  // 手动检查失败时，弹出对话框并给出详细原因
  let message = 'Update check failed';
  let detail = '';
  if (isNetworkError(error)) {
    message = 'Cannot reach the update server';
    detail = 'Check your network connection. The update server is on GitHub and may require a proxy or VPN.\n\nError:' + (error.message || '');
  } else if (isGitHubAccessError(error)) {
    message = 'Cannot reach the GitHub update server';
    detail = 'GitHub access is restricted or the update resource does not exist. Check that the repository name and release version are correct.\n\nError:' + (error.message || '');
  } else {
    detail = 'An unknown error occurred.\n\nError:' + (error.message || '');
  }

  const options: any = {
    type: 'error',
    title: 'Update failed',
    message,
    detail,
    buttons: ['Retry', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  };
  const parent = mainWindowRef && !mainWindowRef.isDestroyed() ? mainWindowRef : null;
  // dialog.showMessageBox 在 macOS 上必须使用 parent 参数，否则弹窗可能被隐藏

  const result = parent
    ? await dialog.showMessageBox(parent, options)
    : await dialog.showMessageBox(options);
  return result.response === 0; // 返回 true 表示用户点击了"重试"
}

/** 手动检查更新入口 */
async function checkForUpdates(): Promise<void> {
  if (updateDownloaded) {
    // 已有下载完成的更新，直接提示安装
    const options = {
      type: 'info',
      title: 'Update ready',
      message: 'The new version has finished downloading',
      detail: 'Restart the app now and install the update?',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    };
    const parent = mainWindowRef && !mainWindowRef.isDestroyed() ? mainWindowRef : null;
    const result = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    }
    return;
  }

  isManualCheck = true;
  updateChecked = false;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error: any) {
    console.error('[Updater] Update check threw:', error);
    await showUpdateErrorDialog(error, true);
  }
}

// ========== 注册 autoUpdater 事件 ==========

autoUpdater.on('checking-for-update', () => {
  console.log('[Updater] Checking for updates...');
  if (isManualCheck) {
    showNotification('Check for Updates', 'Looking for a new version...');
  }
});

autoUpdater.on('update-available', async (info: any) => {
  console.log('[Updater] New version found:', info.version);
  const options = {
    type: 'info',
    title: 'New version available',
    message: 'Version v' + info.version,
    detail: 'is available',
    buttons: ['Download the update now? Once downloaded it can be installed automatically on quit.', 'Download now'],
    defaultId: 0,
    cancelId: 1,
  };
  const parent = mainWindowRef && !mainWindowRef.isDestroyed() ? mainWindowRef : null;
  const result = parent
    ? await dialog.showMessageBox(parent, options)
    : await dialog.showMessageBox(options);
  if (result.response === 0) {
    if (process.platform === 'darwin') { isManualCheck = false; require('electron').shell.openExternal('https://github.com/Ali-expandings/cuckoo-code-en/releases/latest'); return; }
    showNotification('Not now', 'Download started' + info.version + '...');
    autoUpdater.downloadUpdate().catch((err) => {
      console.error('...', err);
    });
  } else {
    isManualCheck = false;
  }
});

autoUpdater.on('update-not-available', () => {
  console.log('update-not-available');
  if (isManualCheck) {
    showNotification('[Updater] Already up to date', 'Up to date');
  }
  isManualCheck = false;
});

autoUpdater.on('download-progress', (progressObj: any) => {
  const percent = Math.round(progressObj.percent);
  console.log('download-progress', percent + '%');
  // 仅在手动检查时显示进度通知
  if (isManualCheck && percent % 10 === 0) {
    showNotification('%', 'Downloading update ' + percent + '%');
  }
});

autoUpdater.on('update-downloaded', (info: any) => {
  updateDownloaded = true;
  console.log('[Updater] New version downloaded:', info.version);

  // 弹窗询问是否立即安装
  const options = {
    type: 'info',
    title: 'Update ready',
    message: 'New version v' + info.version + ' has been downloaded',
    detail: 'Restart the app now and install the update?',
    buttons: ['Restart now', 'Later'],
    defaultId: 0,
    cancelId: 1,
  };
  const parent = mainWindowRef && !mainWindowRef.isDestroyed() ? mainWindowRef : null;

  const dialogPromise = parent
    ? dialog.showMessageBox(parent, options)
    : dialog.showMessageBox(options);

  dialogPromise.then((result: any) => {
    isManualCheck = false;
    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });
});

autoUpdater.on('error', async (error: any) => {
  console.error('[Updater] Update error:', error);
  const shouldRetry = await showUpdateErrorDialog(error, isManualCheck);
  if (shouldRetry) {
    // 用户点击重试
    isManualCheck = true;
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) => {
        console.error('[Updater] Retried update check failed:', err);
        isManualCheck = false;
      });
    }, 1000);
  } else {
    isManualCheck = false;
  }
});

// ========== 启动时自动检查 ==========
function initAutoUpdater(win: any): void {
  setMainWindow(win);

  // 仅在生产环境（打包后）才检查更新
  if (!app.isPackaged) {
    console.log('[Updater] Development environment, skipping the automatic update check');
    return;
  }

  // 应用启动后延迟 5 秒检查，避免影响启动速度
  setTimeout(() => {
    console.log('[Updater] Starting the automatic update check');
    autoUpdater.checkForUpdates().catch((error: any) => {
      console.error('[Updater] Automatic update check failed:', error);
    });
  }, 5000);
}

export {
  initAutoUpdater,
  checkForUpdates,
  setMainWindow,
  isNetworkError,
  isGitHubAccessError,
};
