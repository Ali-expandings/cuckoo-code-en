/**
 * 初始化项目输入弹窗（壳页面）
 */
import { api } from './shared.js';

export function bindInitPrompt() {
  const modal = document.getElementById('init-prompt-modal');
  const sendBtn = document.getElementById('init-prompt-send') as HTMLButtonElement;
  const cancelBtn = document.getElementById('init-prompt-cancel') as HTMLButtonElement;
  const dirInput = document.getElementById('init-prompt-dir') as HTMLInputElement;
  const selectDirBtn = document.getElementById('init-prompt-select-dir') as HTMLButtonElement;
  const textarea = document.getElementById('init-prompt-textarea') as HTMLTextAreaElement;

  if (!modal || !sendBtn || !textarea) return;

  // 🔥 关键修复：把弹窗从侧边栏容器里挪出来，放到 body 下，防止被裁剪
  if (modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }

  // 将内部显示逻辑提取出来，支持接收预设目录
  const triggerShow = async (data?: any) => {
    const isVisible = !modal.classList.contains('cuckoo-hidden');
    
    // 如果弹窗已经打开了，且这次也没有带目录，就直接忽略
    if (isVisible && (!data || !data.projectDir)) {
      return;
    }
    
    if (!isVisible) {
      console.log('[Cuckoo Shell] Show initialization popup');
      modal.classList.remove('cuckoo-hidden');
      // 隐藏 AI 视图，防止遮挡
      if (api.setAiViewVisible) {
        try { await api.setAiViewVisible(false); } catch (_) {}
      }
    }
    
    // 如果有传入的目录，强制覆盖填入
    if (data && data.projectDir) {
      dirInput.value = data.projectDir;
      textarea.focus();
    } else if (!isVisible) {
      // 如果是全新打开，且没带目录，则清空
      dirInput.value = '';
      textarea.value = '';
    }
  };

  // 暴露给 toolbar 等地方调用
  (window as any).__ckShowInitModal = triggerShow;

  if (api.onShowInitPrompt) {
    api.onShowInitPrompt(triggerShow);
  }

  if (selectDirBtn) {
    selectDirBtn.onclick = async () => {
      if (!api.selectProjectDir) return;
      selectDirBtn.disabled = true;
      selectDirBtn.textContent = 'Selecting...';
      try {
        const res = await api.selectProjectDir();
        if (res && res.success && res.dir) {
          dirInput.value = res.dir;
          textarea.focus();
        } else if (res && !res.success) {
          alert(res.message || 'No folder selected');
        }
      } finally {
        selectDirBtn.disabled = false;
        selectDirBtn.textContent = 'Select Directory';
      }
    };
  }

  sendBtn.onclick = async () => {
    const text = textarea.value.trim();
    if (!dirInput.value) {
      alert('Please select the project folder first');
      return;
    }
    if (!text) return;

    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';
    try {
      if (!api.sendInitMessage) {
        throw new Error('Missing required API');
      }
      const res = await api.sendInitMessage(text, dirInput.value);
      if (res && res.success) {
        modal.classList.add('cuckoo-hidden');
        if (api.setAiViewVisible) { try { api.setAiViewVisible(true); } catch (_) {} }
      } else {
        alert('Failed to send: ' + (res?.error || 'Unknown error'));
      }
    } catch (e: any) {
      alert('Send error: ' + e.message);
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send';
    }
  };

  cancelBtn.onclick = () => {
    modal.classList.add('cuckoo-hidden');
    if (api.setAiViewVisible) {
      try { api.setAiViewVisible(true); } catch (_) {}
    }
    if (api.cancelInitPrompt) {
      api.cancelInitPrompt();
    }
  };
}
