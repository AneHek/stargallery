import type { Locale } from '../lib/constants';
import { localizedPath } from '../lib/paths';

/** 拦截语言切换链接：保留 hash 与查询参数，并持久化选择 */
export function initLangSwitch(): void {
  const links = document.querySelectorAll<HTMLAnchorElement>('[data-lang-switch]');

  links.forEach((link) => {
    link.addEventListener('click', (event) => {
      const lang = link.dataset.langSwitch as Locale | undefined;
      const barePath = link.dataset.barePath || '/';
      if (!lang) return;

      event.preventDefault();
      try {
        localStorage.setItem('star-gallery-lang', lang);
      } catch {
        // 隐私模式下 localStorage 不可用时静默降级，不影响跳转
      }

      const target = `${localizedPath(lang, barePath)}${window.location.search}${window.location.hash}`;
      window.location.assign(target);
    });
  });
}
