/**
 * 工具/JS 脚本执行器（与回复获取方式无关）
 * 拦截模式和 DOM 模式共用的执行逻辑：执行工具调用、执行 JS 脚本、通知 UI。
 */
import { showToast, setTaskStatus, addHistory, truncate, flashBadge } from '../../overlay/panel.js';

// 是否正在执行命令或工具
let isExecuting = false;

/**
 * 通知用户检测到 JS 工具脚本（更新预览 + 闪烁徽章）
 */
function notifyJsScriptDetected(code: string): void {
  const preview = document.getElementById('cuckoo-cmd-preview');
  if (preview) {
    preview.textContent = '[JS Tool Script]' + String.fromCharCode(10) + code;
  }
  flashBadge('Cuckoo Code - JS tool script detected');
}

/**
 * 执行检测到的 JS 工具脚本
 */
async function handleJsToolScript(code: string): Promise<{ code: string; result: any }> {
  isExecuting = true;
  notifyJsScriptDetected(code);
  setTaskStatus(true);

  const callId = 'js_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  console.log('[Cuckoo Code] [Diagnostics] Code to be executed (JSON escaped): ' + JSON.stringify(code));
  try {
    const result = await (window as any).electronAPI.executeJs(code, callId);

    const resultSection = document.getElementById('cuckoo-result-section');
    const resultStatus = document.getElementById('cuckoo-result-status');
    const resultOutput = document.getElementById('cuckoo-result-output');
    if (resultSection) resultSection.classList.remove('cuckoo-hidden');

    if (result.success) {
      if (resultStatus) {
        resultStatus.textContent = '✅ JS script execution succeeded';
        resultStatus.className = 'cuckoo-result-status success';
      }
      if (resultOutput) {
        resultOutput.textContent = result.output || '(script finished with no output)';
      }
    } else {
      if (resultStatus) {
        resultStatus.textContent = '❌ JS script execution failed';
        resultStatus.className = 'cuckoo-result-status error';
      }
      if (resultOutput) {
        resultOutput.textContent = result.error || 'Unknown error';
      }
    }

    addHistory({
      id: callId,
      command: '[JS] ' + truncate((code.split(String.fromCharCode(10))[0] || code), 60),
      success: result.success,
      output: result.success ? (result.output || '') : (result.error || 'Unknown error'),
      timestamp: Date.now(),
    });

    return { code, result };
  } catch (err: any) {
    console.error('[Cuckoo Code] JS tool script execution error:', err);
    const resultSection = document.getElementById('cuckoo-result-section');
    const resultStatus = document.getElementById('cuckoo-result-status');
    const resultOutput = document.getElementById('cuckoo-result-output');
    if (resultSection) resultSection.classList.remove('cuckoo-hidden');
    if (resultStatus) {
      resultStatus.textContent = '❌ System error';
      resultStatus.className = 'cuckoo-result-status error';
    }
    if (resultOutput) {
      resultOutput.textContent = err.message || String(err);
    }
    return { code, result: { success: false, error: 'System exception: ' + (err.message || String(err)) } };
  } finally {
    isExecuting = false;
    setTaskStatus(false);
  }
}

export {
  handleJsToolScript,
  notifyJsScriptDetected,
};

