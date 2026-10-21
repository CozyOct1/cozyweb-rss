export const portfolioItems = [
  { name: 'CodePilot', url: 'https://codepilot.cozyoct1.com' },
  { name: 'MyoDino', url: 'https://myodino.cozyoct1.com' },
  { name: 'Skills Hub', url: 'https://skillshub.cozyoct1.com' },
  { name: 'MiniKV', url: 'https://minikv.cozyoct1.com' },
  { name: 'MiniRPC', url: 'https://minirpc.cozyoct1.com' },
  { name: 'Daily Report', url: 'https://dailyreport.cozyoct1.com' },
];

function renderPortfolioList() {
  return portfolioItems.map(item => `
    <a class="portfolio-item" href="${item.url}" target="_blank" rel="noopener noreferrer">
      <span class="portfolio-item-name">${item.name}</span>
      <span class="portfolio-item-arrow">↗</span>
    </a>
  `).join('');
}

export function renderHomePage() {
  return `
    <section class="page-section" id="page-1">
      <div class="content-overlay" id="content-overlay">
        <div class="intro-section">
          <h1>
            <span class="role-label" data-i18n="AI Application Engineer">AI Application Engineer</span>
            <span class="name-title">Cozy</span>
          </h1>
          <ul class="focus-areas">
            <li><span class="keyword">RAG</span></li>
            <li><span class="slash">/</span><span class="keyword">Skills</span></li>
            <li><span class="slash">/</span><span class="keyword">Workflow</span></li>
            <li><span class="slash">/</span><span class="keyword">Agent</span></li>
            <li><span class="slash">/</span><span class="keyword">Application</span></li>
          </ul>

          <div class="home-actions">
            <button class="portfolio-trigger" id="portfolio-trigger" type="button">
              <span data-i18n="Portfolio">Portfolio</span>
              <span class="portfolio-trigger-arrow">→</span>
            </button>

            <div class="portfolio-popover" id="portfolio-popover">
              <div class="portfolio-popover-list">
                ${renderPortfolioList()}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="drag-hint" id="drag-hint">
        <div class="drag-hint-icon">
          <svg viewBox="0 0 24 24"><polyline points="14 6 8 12 14 18"></polyline></svg>
          <svg viewBox="0 0 24 24"><polyline points="10 6 16 12 10 18"></polyline></svg>
          <div class="drag-hint-hand">
            <svg viewBox="0 0 24 24">
              <path d="M9 11V6.5a1.5 1.5 0 0 1 3 0V11"></path>
              <path d="M12 11V5.5a1.5 1.5 0 0 1 3 0V11"></path>
              <path d="M15 11V7a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3l-2.3-4a1.5 1.5 0 0 1 2.6-1.5L8 13V7.5a1.5 1.5 0 0 1 3 0V11"></path>
            </svg>
          </div>
        </div>
        <span data-i18n="Drag to rotate">Drag to rotate</span>
      </div>
    </section>
  `;
}
