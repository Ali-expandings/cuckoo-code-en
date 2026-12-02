/** About 页（React 版，对齐原版） */
import { createElement, useState, useEffect, useCallback } from 'react';
import { api } from '../shared.js';
import { DonationBlock } from './donation-block.js';

export function AboutPage() {
  const [version, setVersion] = useState('—');
  const [qqUrl, setQqUrl] = useState('');

  useEffect(() => {
    const anyApi = api as any;
    if (anyApi.getAppInfo) {
      anyApi.getAppInfo().then((r: any) => { if (r && r.success) setVersion(r.version || '—'); }).catch(() => {});
    }
    if (anyApi.getAssetUrl) {
      anyApi.getAssetUrl('assets/qq-group.jpg').then((r: any) => { if (r && r.success) setQqUrl(r.url); }).catch(() => {});
    }
  }, []);

  const openGithub = useCallback(() => {
    const anyApi = api as any;
    if (anyApi.openExternal) anyApi.openExternal('https://github.com/wangyongpeng90/cuckoo-code');
  }, []);

  return createElement('div', { className: 'ck-tab ck-tab-active' },
    createElement('div', { className: 'ck-about-head' },
      createElement('div', { className: 'ck-about-logo' }, 'C'),
      createElement('div', { className: 'ck-about-title' }, 'Cuckoo Code'),
      createElement('div', { className: 'ck-about-ver' }, 'Version ', createElement('span', null, version)),
    ),
    createElement(DonationBlock, null),
    createElement('div', { className: 'ck-about-group' },
      createElement('div', { className: 'ck-about-group-title' }, 'Open source code'),
      createElement('p', { className: 'ck-about-tip' }, 'This system is an open source project, welcome to give a Star to support.'),
      createElement('a', { className: 'ck-about-link', onClick: openGithub }, 'github.com/wangyongpeng90/cuckoo-code'),
    ),
    createElement('div', { className: 'ck-about-group' },
      createElement('div', { className: 'ck-about-group-title' }, 'QQ Group: 250383183'),
      qqUrl ? createElement('img', { className: 'ck-about-qr', src: qqUrl, alt: 'QQ Group' }) : null,
    ),
  );
}
