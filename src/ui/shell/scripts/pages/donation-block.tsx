/**
 * 捐赠与支持区块（共用组件）
 *
 * 在 About 页和 Token 页各展示一份。
 * 样式复用 components.css 里的 ck-about-* 系列。
 */
import { createElement } from 'react';
import { api } from '../shared.js';

function openUrl(url: string) {
  const anyApi = api as any;
  if (anyApi.openExternal) anyApi.openExternal(url);
}

export function DonationBlock() {
  return createElement('div', { className: 'ck-about-group' },
    createElement('div', { className: 'ck-about-group-title' }, 'Donations and Support'),
    // 明确：不收个人款，只引导向壹基金公益捐赠
    createElement('p', { className: 'ck-about-tip' },
      createElement('strong', null, '🚫 This project does not accept any form of personal donations'),
      ' —— The author will not collect any funds.',
    ),
    createElement('p', { className: 'ck-about-tip' },
      '✅ If you want to support this project, please donate to ',
      createElement('strong', null, 'One Foundation'),
      ' Donation:',
    ),
    createElement('a', { className: 'ck-about-link', onClick: () => openUrl('https://onefoundation.cn/donate/') }, 'onefoundation.cn/donate'),
    createElement('p', { className: 'ck-about-tip' }, 'All donation funds go directly into the One Foundation public welfare account, unrelated to the author, entirely as a public welfare action.'),
    // 权益说明：必须凭壹基金捐赠证书领取
    createElement('p', { className: 'ck-about-tip', style: { marginTop: '10px' } },
      createElement('strong', null, 'Donor Benefits'),
      '(Contact the author with the One Foundation donation certificate to obtain):',
    ),
    createElement('p', { className: 'ck-about-tip' }, '· Deep custom development'),
    createElement('p', { className: 'ck-about-tip' }, '· Exclusive community group chat'),
    createElement('p', { className: 'ck-about-tip' }, '· Priority consulting services'),
    // 联系方式
    createElement('p', { className: 'ck-about-tip', style: { marginTop: '10px' } },
      '💝 After completing the One Foundation donation, save the certificate link, contact the author (marked with "',
      createElement('strong', null, 'Cuckoo Donation'),
      '"), and you will be registered in the donor list and added to the benefits channel:',
    ),
    createElement('p', { className: 'ck-about-tip' }, 'QQ：61519628'),
    createElement('p', { className: 'ck-about-tip' }, 'WeChat: w_y_p666'),
    createElement('p', { className: 'ck-about-tip' }, 'Email: wangyongpeng@yongpeng.wang'),
    createElement('a', { className: 'ck-about-link', onClick: () => openUrl('https://github.com/wangyongpeng90/cuckoo-code/blob/master/DONORS.md') }, 'View full donor list (GitHub)'),
    createElement('br'),
    createElement('a', { className: 'ck-about-link', onClick: () => openUrl('https://docs.qq.com/smartsheet/DVWJoUkZVWHhzRVJw?tab=tkcqiO') }, 'View full donor list (Direct link)'),
  );
}
