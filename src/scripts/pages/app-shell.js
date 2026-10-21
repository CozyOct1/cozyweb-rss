import { places } from '../data/places.js';
import { renderHomePage } from './home.js';
import { renderPlacePage } from './place-page.js';

const CONTACT_EMAIL = 'zju_nwj@foxmail.com';

function renderLoadingScreen() {
  return `
    <div id="loading-screen">
      <div class="loader-orbit">
        <div class="orbit-ring"></div>
        <div class="orbit-ring"></div>
        <div class="orbit-ring"></div>
        <div class="core-glow"></div>
        <div class="satellite satellite-1"></div>
        <div class="satellite satellite-2"></div>
        <div class="satellite satellite-3"></div>
      </div>
      <span class="loader-text" data-i18n="Initializing">Initializing</span>
      <div class="loader-bar-track">
        <div class="loader-bar-fill" id="loader-bar-fill"></div>
      </div>
    </div>
  `;
}

function renderLanguageSwitcher() {
  return `
    <div class="language-switcher" aria-label="Language switcher">
      <button class="language-button" id="lang-zh-button" type="button" data-lang="zh">简体中文</button>
      <button class="language-button" id="lang-en-button" type="button" data-lang="en">English</button>
    </div>
  `;
}

function renderSocialLinks() {
  return `
    <div class="social-icons" id="social-icons">
      <a class="social-icon github-icon" href="https://github.com/CozyOct1" target="_blank" rel="noopener noreferrer" aria-label="GitHub">
        <svg viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.463-1.11-1.463-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.163 22 16.418 22 12c0-5.523-4.477-10-10-10z"/></svg>
      </a>
      <a class="social-icon" href="mailto:${CONTACT_EMAIL}" aria-label="Email">
        <svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,4 12,13 2,4"/></svg>
      </a>
    </div>
  `;
}

function renderPageNavigation() {
  return `
    <div class="page-navigation" id="page-navigation" aria-label="Page navigation">
      <button class="page-nav-button page-up-button" id="page-up-button" type="button" aria-label="Previous page">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <polyline points="6 15 12 9 18 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <div class="page-nav-label" id="page-nav-label">01</div>
      <button class="page-nav-button page-down-button" id="page-down-button" type="button" aria-label="Next page">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
  `;
}

function renderIcpFooter() {
  return `
    <footer class="icp-footer" id="icp-footer">
      <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">皖ICP备2026017471号</a>
      <span class="icp-separator">|</span>
      <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">皖ICP备2026017471号-1</a>
    </footer>
  `;
}

export function mountAppShell(root) {
  root.innerHTML = [
    renderLoadingScreen(),
    '<canvas id="globe-canvas"></canvas>',
    renderHomePage(),

    ...places.map(renderPlacePage),
    renderLanguageSwitcher(),
    renderSocialLinks(),
    renderPageNavigation(),
    renderIcpFooter()
  ].join('');
}
