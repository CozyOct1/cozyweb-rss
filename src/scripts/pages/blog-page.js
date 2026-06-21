const CATEGORY_NAMES = {
  0: '其他',
  1: '资讯',
  2: '论文',
  3: '项目'
};

const BLOG_CATEGORIES = [
  { id: 'all', label: '全部' },
  { id: '1', label: '资讯' },
  { id: '2', label: '论文' },
  { id: '3', label: '项目' },
  { id: '0', label: '其他' }
];

const BLOG_SOURCE_FILTERS = {
  all: [],
  1: [
    { id: 'all', label: '全部' },
    { id: '36Kr', label: '36Kr' },
    { id: '其他', label: '其他' }
  ],
  2: [
    { id: 'all', label: '全部' },
    { id: '其他', label: '其他' }
  ],
  3: [
    { id: 'all', label: '全部' },
    { id: '其他', label: '其他' }
  ],
  0: [
    { id: 'all', label: '全部' },
    { id: '其他', label: '其他' }
  ]
};

const BLOG_TAG_FILTERS = {
  all: [],
  1: [],
  2: [],
  3: [],
  0: []
};

const BLOG_PAGE_SIZE = 10;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function formatNumber(value) {
  const number = Number(value) || 0;
  if (number >= 10000) return `${(number / 10000).toFixed(number >= 100000 ? 0 : 1)}w`;
  return String(number);
}

function normalizeArticle(article) {
  const categoryId = Number(article.categoryId ?? article.category_id ?? 0);
  const tags = Array.isArray(article.tags)
    ? article.tags
    : String(article.tags ?? article.tag_ids ?? '')
      .split(',')
      .map(tag => tag.trim())
      .filter(Boolean);

  return {
    id: article.id ?? article.report_code ?? '',
    title: article.title ?? article.report_title ?? '',
    summary: article.summary ?? article.report_summary ?? '',
    coverUrl: article.coverUrl ?? article.cover_url ?? '',
    categoryId,
    categoryName: article.categoryName ?? CATEGORY_NAMES[categoryId] ?? '其他',
    sourceSite: article.sourceSite ?? article.source_site ?? '其他',
    sourceUrl: article.sourceUrl ?? article.source_url ?? '',
    tags,
    date: article.date ?? article.report_date ?? '',
    wordCount: article.wordCount ?? article.word_count ?? 0,
    views: article.views ?? article.view_count ?? 0,
    createdAt: article.createdAt ?? article.create_time ?? ''
  };
}

function renderBlogCard(rawArticle, i, variant = 'standard') {
  const article = normalizeArticle(rawArticle);
  const tagItems = article.tags.map(tag => `<span class="blog-card-tag">${escapeHtml(tag)}</span>`).join('');
  const cover = article.coverUrl
    ? `<img class="blog-card-cover-img" src="${escapeHtml(article.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : '';
  const isLarge = variant === 'lead' || variant === 'feature' || variant === 'list';
  const summary = isLarge && article.summary
    ? `<p class="blog-card-summary">${escapeHtml(article.summary)}</p>`
    : '';

  return `
      <article class="blog-card blog-card-${variant}" data-index="${i}" data-category-id="${article.categoryId}" data-source-site="${escapeHtml(article.sourceSite)}" data-tags="${escapeHtml(article.tags.join('|'))}" data-source-url="${escapeHtml(article.sourceUrl)}" style="--card-delay: ${i * 75}ms">
        <div class="blog-card-cover" aria-label="封面">${cover}</div>
        <div class="blog-card-body">
          <div class="blog-card-meta blog-card-meta-top">
            <span class="blog-card-source"><span>来源</span>${escapeHtml(article.sourceSite)}</span>
            <span class="blog-card-category"><span>分类</span>${escapeHtml(article.categoryName)}</span>
          </div>
          <h3 class="blog-card-title">${escapeHtml(article.title)}</h3>
          ${summary}
          <div class="blog-card-tags">${tagItems}</div>
          <div class="blog-card-meta blog-card-meta-bottom">
            <span>${escapeHtml(article.date)}</span>
            <span>${escapeHtml(article.wordCount)} 字</span>
            <span>${escapeHtml(formatNumber(article.views))} 浏览</span>
          </div>
        </div>
      </article>
    `;
}

function renderBlogCards(articles, isOverview = true) {
  if (!isOverview) {
    return `
      <section class="blog-articles-list" aria-label="文章列表">
        ${articles.map((article, i) => renderBlogCard(article, i, 'list')).join('')}
      </section>
    `;
  }

  const featuredArticles = articles.slice(0, 4);
  const standardArticles = articles.slice(4, 10);
  const featuredVariants = ['lead', 'compact-top', 'compact-bottom', 'feature'];

  return `
    <section class="blog-featured-grid" aria-label="精选文章">
      ${featuredArticles.map((article, i) => renderBlogCard(article, i, featuredVariants[i])).join('')}
    </section>
    <section class="blog-standard-grid" aria-label="普通文章">
      ${standardArticles.map((article, i) => renderBlogCard(article, i + 4, 'standard')).join('')}
    </section>
  `;
}

function renderBlogPagination(currentPage, totalItems, pageSize = BLOG_PAGE_SIZE) {
  const totalPages = Math.ceil(totalItems / pageSize);
  if (totalPages <= 1) return '';

  const current = Math.min(Math.max(Number(currentPage) || 1, 1), totalPages);
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1);
  const start = (current - 1) * pageSize + 1;
  const end = Math.min(current * pageSize, totalItems);

  return `
    <div class="blog-pagination-summary">${start}-${end} / ${totalItems}</div>
    <div class="blog-pagination-controls">
      <button class="blog-pagination-button" data-page="${current - 1}" type="button" ${current === 1 ? 'disabled' : ''}>上一页</button>
      ${pages.map(page => `
        <button class="blog-pagination-button${page === current ? ' active' : ''}" data-page="${page}" type="button" ${page === current ? 'aria-current="page"' : ''}>${page}</button>
      `).join('')}
      <button class="blog-pagination-button" data-page="${current + 1}" type="button" ${current === totalPages ? 'disabled' : ''}>下一页</button>
    </div>
  `;
}

export function renderBlogPage() {
  const categoryItems = BLOG_CATEGORIES.map((cat, i) => {
    const isActive = i === 0 ? ' active' : '';
    return `<button class="blog-category-item${isActive}" data-category-id="${cat.id}" type="button">${cat.label}</button>`;
  }).join('');

  return `
    <section class="page-section" id="blog-page">
      <div class="blog-container">
        <div class="blog-sidebar">
          <div class="blog-sidebar-title" data-i18n="Categories">Categories</div>
          <nav class="blog-categories" aria-label="Daily categories">
            ${categoryItems}
          </nav>
          <button class="blog-back-button" id="blog-back-button" type="button">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <polyline points="15 18 9 12 15 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span data-i18n="Back">Back</span>
          </button>
        </div>
        <div class="blog-main blog-main-overview">
          <div class="blog-header">
            <div class="blog-source-filter" id="blog-source-filter" aria-label="Source filters"></div>
          </div>
          <div class="blog-article-scroll">
            <div class="blog-articles blog-articles-overview" id="blog-articles">
              <div class="blog-empty-state">正在加载日报...</div>
            </div>
          </div>
          <div class="blog-pagination" id="blog-pagination" aria-label="Daily pagination"></div>
        </div>
        <aside class="blog-tag-rail" id="blog-tag-rail" aria-label="Tag filters"></aside>
      </div>
    </section>
  `;
}

export { BLOG_CATEGORIES, BLOG_SOURCE_FILTERS, BLOG_TAG_FILTERS, BLOG_PAGE_SIZE, CATEGORY_NAMES, normalizeArticle, renderBlogCards, renderBlogPagination };
