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
  1: [{ id: 'all', label: '全部' }],
  2: [{ id: 'all', label: '全部' }],
  3: [{ id: 'all', label: '全部' }],
  0: [{ id: 'all', label: '全部' }]
};

const BLOG_TAG_FILTERS = {
  all: [],
  1: [],
  2: [],
  3: [],
  0: []
};

const BLOG_HEADER_COPY = {
  all: {
    title: '聚合最新 AI 资讯、研究论文与开源项目。',
    description: '从产业动态、前沿研究到工程实践，快速发现值得关注的技术变化。'
  },
  1: {
    title: '追踪 AI、芯片、机器人、产品、产业与资本市场的最新动态。',
    description: '帮助你快速了解技术行业正在发生什么。'
  },
  2: {
    title: '聚合最新 AI 研究论文，覆盖大模型、RAG、Agent、多模态、评估与应用方向。',
    description: '适合快速发现新方法、新数据集和新实验结论。'
  },
  3: {
    title: '发现最新开源项目、工具框架、Agent 应用、RAG 系统与工程实践。',
    description: '适合追踪可复用的技术方案和开发资源。'
  },
  0: {
    title: '展示暂未明确归类的抓取内容。',
    description: '这些内容可能来自综合信息源，后续会根据主题自动归入资讯、论文或项目。'
  }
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

function renderTagPills(tags, className = 'blog-card-inline-tag') {
  return tags.map(tag => `<span class="${className}">${escapeHtml(tag)}</span>`).join('');
}

function stripHtml(value) {
  const text = String(value || '').replace(/<[^>]*>/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

function createHeadingId(text, index) {
  const normalized = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `section-${normalized || index + 1}`;
}

function extractMarkdownToc(content) {
  return String(content || '')
    .split(/\r?\n/)
    .map(line => line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/))
    .filter(Boolean)
    .map((match, index) => ({
      id: createHeadingId(match[2], index),
      level: Math.min(Math.max(match[1].length, 2), 4),
      text: stripHtml(match[2])
    }))
    .filter(item => item.text);
}

function renderInlineMarkdown(value) {
  let text = escapeHtml(value);
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  text = text.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy" referrerpolicy="no-referrer">');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return text;
}

function markdownToHtml(markdown, article) {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const htmlParts = [];
  let paragraph = [];
  let listItems = [];
  let quoteLines = [];
  let codeLines = [];
  let inCodeBlock = false;

  function flushParagraph() {
    if (!paragraph.length) return;
    htmlParts.push(`<p>${renderInlineMarkdown(paragraph.join(' '))}</p>`);
    paragraph = [];
  }

  function flushList() {
    if (!listItems.length) return;
    htmlParts.push(`<ul>${listItems.map(item => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</ul>`);
    listItems = [];
  }

  function flushQuote() {
    if (!quoteLines.length) return;
    htmlParts.push(`<blockquote>${quoteLines.map(line => `<p>${renderInlineMarkdown(line)}</p>`).join('')}</blockquote>`);
    quoteLines = [];
  }

  function flushCode() {
    if (!codeLines.length) return;
    htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
    codeLines = [];
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        flushCode();
        inCodeBlock = false;
      } else {
        flushParagraph();
        flushList();
        flushQuote();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (!line) {
      flushParagraph();
      flushList();
      flushQuote();
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (heading) {
      flushParagraph();
      flushList();
      flushQuote();
      const level = Math.min(heading[1].length + 1, 4);
      htmlParts.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      flushList();
      quoteLines.push(quote[1]);
      continue;
    }

    const listItem = line.match(/^[-*]\s+(.+)$/);
    if (listItem) {
      flushParagraph();
      flushQuote();
      listItems.push(listItem[1]);
      continue;
    }

    const image = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/);
    if (image) {
      flushParagraph();
      flushList();
      flushQuote();
      htmlParts.push(`<figure><img src="${escapeHtml(image[2])}" alt="${escapeHtml(image[1])}" loading="lazy" referrerpolicy="no-referrer"></figure>`);
      continue;
    }

    paragraph.push(line);
  }

  flushCode();
  flushParagraph();
  flushList();
  flushQuote();

  return htmlParts.join('') || renderFallbackArticleContent(article);
}

function renderFallbackArticleContent(article) {
  const fallbackText = [
    article.summary,
    '当前聚合数据没有提供完整正文，建议通过右侧原文链接继续阅读完整报道。',
    `这篇内容来自 ${article.sourceSite || '原始来源'}，归类为${article.categoryName || '其他'}。页面保留标题、摘要、封面、标签和基础信息，方便你先快速判断是否值得深入阅读。`
  ].filter(Boolean);

  return fallbackText.map(text => `<p>${escapeHtml(text)}</p>`).join('');
}

function sanitizeArticleContent(content, article) {
  const html = String(content || '').trim();
  if (!html) return renderFallbackArticleContent(article);
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') {
    return `<p>${escapeHtml(stripHtml(html) || article.summary)}</p>`;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<article>${html}</article>`, 'text/html');
  const allowedTags = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'A', 'IMG', 'FIGURE', 'PRE', 'CODE', 'BR']);

  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createTextNode('');

    const tagName = node.tagName;
    if (!allowedTags.has(tagName)) {
      const fragment = document.createDocumentFragment();
      node.childNodes.forEach(child => fragment.appendChild(cleanNode(child)));
      return fragment;
    }

    const element = document.createElement(tagName.toLowerCase());
    if (tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        element.setAttribute('href', href);
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (tagName === 'IMG') {
      const src = node.getAttribute('src') || node.getAttribute('data-src') || '';
      if (!/^https?:\/\//i.test(src)) return document.createTextNode('');
      element.setAttribute('src', src);
      element.setAttribute('alt', node.getAttribute('alt') || '');
      element.setAttribute('loading', 'lazy');
      element.setAttribute('referrerpolicy', 'no-referrer');
    }

    node.childNodes.forEach(child => element.appendChild(cleanNode(child)));
    return element;
  }

  const output = document.createElement('div');
  doc.body.firstElementChild?.childNodes.forEach(node => output.appendChild(cleanNode(node)));
  return output.innerHTML || renderFallbackArticleContent(article);
}

function buildArticleContent(content, article) {
  const markdownToc = extractMarkdownToc(content);
  const html = sanitizeArticleContent(markdownToHtml(content, article), article);

  if (typeof document === 'undefined') {
    return { html, toc: markdownToc };
  }

  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const toc = [];
  const usedIds = new Set();

  wrapper.querySelectorAll('h1, h2, h3, h4').forEach((heading, index) => {
    const text = heading.textContent.replace(/\s+/g, ' ').trim();
    if (!text) return;

    let id = heading.id || createHeadingId(text, index);
    while (usedIds.has(id)) id = `${id}-${usedIds.size + 1}`;
    usedIds.add(id);
    heading.id = id;

    toc.push({
      id,
      level: Number(heading.tagName.slice(1)),
      text
    });
  });

  return { html: wrapper.innerHTML, toc: toc.length ? toc : markdownToc };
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
    reportCode: article.reportCode ?? article.report_code ?? '',
    title: article.title ?? article.report_title ?? '',
    summary: article.summary ?? article.report_summary ?? '',
    content: article.content ?? article.report_content ?? '',
    contentUrl: article.contentUrl ?? article.content_url ?? '',
    coverUrl: article.coverUrl ?? article.cover_url ?? '',
    categoryId,
    categoryName: article.categoryName ?? CATEGORY_NAMES[categoryId] ?? '其他',
    sourceSite: article.sourceSite ?? article.source_site ?? '其他',
    sourceUrl: article.sourceUrl ?? article.source_url ?? '',
    tags,
    date: article.date ?? '',
    wordCount: article.wordCount ?? article.word_count ?? 0,
    createdAt: article.createdAt ?? article.create_time ?? ''
  };
}

function renderBlogCard(rawArticle, i, variant = 'standard') {
  const article = normalizeArticle(rawArticle);
  const tagItems = renderTagPills(article.tags);
  const cover = article.coverUrl
    ? `<img class="blog-card-cover-img" src="${escapeHtml(article.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : '';
  const isLarge = variant === 'lead' || variant === 'feature' || variant === 'list';
  const summary = isLarge && article.summary
    ? `<p class="blog-card-summary">${escapeHtml(article.summary)}</p>`
    : '';

  return `
      <article class="blog-card blog-card-${variant}" data-index="${i}" data-article-id="${escapeHtml(article.id)}" data-category-id="${article.categoryId}" data-source-site="${escapeHtml(article.sourceSite)}" data-tags="${escapeHtml(article.tags.join('|'))}" data-source-url="${escapeHtml(article.sourceUrl)}" style="--card-delay: ${i * 75}ms">
        <div class="blog-card-cover" aria-label="封面">${cover}</div>
        <div class="blog-card-body">
          <div class="blog-card-meta blog-card-meta-top">
            <span class="blog-card-source"><span>来源</span>${escapeHtml(article.sourceSite)}</span>
            <span class="blog-card-category"><span>分类</span>${escapeHtml(article.categoryName)}</span>
            ${tagItems ? `<span class="blog-card-inline-tags" aria-label="标签">${tagItems}</span>` : ''}
          </div>
          <h3 class="blog-card-title">${escapeHtml(article.title)}</h3>
          ${summary}
          <div class="blog-card-meta blog-card-meta-bottom">
            <span>${escapeHtml(article.date)}</span>
            <span>${escapeHtml(article.wordCount)} 字</span>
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

function renderRelatedArticle(article) {
  return `
    <button class="blog-detail-related-item" data-article-id="${escapeHtml(article.id)}" type="button">
      <span>${escapeHtml(article.categoryName)}</span>
      ${escapeHtml(article.title)}
    </button>
  `;
}

function renderToc(toc) {
  if (!toc.length) {
    return '<p class="blog-detail-toc-empty">暂无目录</p>';
  }

  return toc.map((item, index) => `
    <a class="blog-detail-toc-link level-${item.level}" href="#${escapeHtml(item.id)}" data-toc-target="${escapeHtml(item.id)}">
      <span>${String(index + 1).padStart(2, '0')}</span>${escapeHtml(item.text)}
    </a>
  `).join('');
}

function renderBlogArticleDetail(rawArticle, relatedArticles = [], previousArticle = null, nextArticle = null) {
  const article = normalizeArticle(rawArticle);
  const cover = article.coverUrl
    ? `<img class="blog-detail-cover-img" src="${escapeHtml(article.coverUrl)}" alt="" loading="eager" referrerpolicy="no-referrer">`
    : '';
  const tags = renderTagPills(article.tags, 'blog-detail-tag');
  const body = buildArticleContent(article.content, article);
  const sourceLink = article.sourceUrl
    ? `<a class="blog-detail-source-link" href="${escapeHtml(article.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看原文</a>`
    : '<span class="blog-detail-source-link disabled">暂无原文链接</span>';
  const related = relatedArticles.filter(item => String(item.id) !== String(article.id)).slice(0, 3);

  return `
    <article class="blog-detail-page">
      <button class="blog-detail-back" type="button" data-blog-detail-back>← 返回列表</button>
      <header class="blog-detail-hero">
        <div class="blog-detail-hero-layout">
          <div class="blog-detail-hero-copy">
            <h1 class="blog-detail-title">${escapeHtml(article.title)}</h1>
            <p class="blog-detail-summary">${escapeHtml(article.summary)}</p>
          </div>
          <div class="blog-detail-cover">${cover}</div>
        </div>
      </header>

      <div class="blog-detail-shell">
        <aside class="blog-detail-left">
          <h2>目录</h2>
          <nav class="blog-detail-toc" aria-label="文章目录">
            ${renderToc(body.toc)}
          </nav>
        </aside>

        <main class="blog-detail-reader">
          <div class="blog-detail-content">${body.html}</div>
          <footer class="blog-detail-footer">
            <div class="blog-detail-prev-next">
              ${previousArticle ? `<button class="blog-detail-nav-button" type="button" data-article-id="${escapeHtml(previousArticle.id)}"><span>上一篇</span>${escapeHtml(previousArticle.title)}</button>` : '<span></span>'}
              ${nextArticle ? `<button class="blog-detail-nav-button" type="button" data-article-id="${escapeHtml(nextArticle.id)}"><span>下一篇</span>${escapeHtml(nextArticle.title)}</button>` : '<span></span>'}
            </div>
          </footer>
        </main>

        <aside class="blog-detail-right">
          <section class="blog-detail-info">
            <h2>文章信息</h2>
            <dl>
              <dt>来源</dt><dd>${escapeHtml(article.sourceSite)}</dd>
              <dt>分类</dt><dd>${escapeHtml(article.categoryName)}</dd>
              <dt>字数</dt><dd>${escapeHtml(article.wordCount)} 字</dd>
              <dt>发布时间</dt><dd>${escapeHtml(article.createdAt)}</dd>
            </dl>
            <div class="blog-detail-tags">${tags}</div>
            ${sourceLink}
          </section>
          <section class="blog-detail-related">
            <h2>相关推荐</h2>
            ${related.map(renderRelatedArticle).join('') || '<p>暂无相关推荐</p>'}
          </section>
        </aside>
      </div>
    </article>
  `;
}

function renderBlogPagination(currentPage, totalItems, pageSize = BLOG_PAGE_SIZE) {
  const totalPages = Math.ceil(totalItems / pageSize);
  if (totalPages <= 1) return '';

  const current = Math.min(Math.max(Number(currentPage) || 1, 1), totalPages);
  const start = (current - 1) * pageSize + 1;
  const end = Math.min(current * pageSize, totalItems);

  const MAX_VISIBLE = 7;

  function computeVisiblePages(total, cur) {
    if (total <= MAX_VISIBLE) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = [1];
    const rangeStart = Math.max(2, cur - 1);
    const rangeEnd = Math.min(total - 1, cur + 1);
    if (rangeStart > 2) pages.push('...');
    for (let i = rangeStart; i <= rangeEnd; i++) pages.push(i);
    if (rangeEnd < total - 1) pages.push('...');
    pages.push(total);
    return pages;
  }

  const visiblePages = computeVisiblePages(totalPages, current);

  const buttonsHtml = visiblePages.map(item => {
    if (item === '...') {
      return `<span class="blog-pagination-ellipsis">...</span>`;
    }
    return `<button class="blog-pagination-button${item === current ? ' active' : ''}" data-page="${item}" type="button" ${item === current ? 'aria-current="page"' : ''}>${item}</button>`;
  }).join('');

  return `
    <div class="blog-pagination-summary">${start}-${end} / ${totalItems}</div>
    <div class="blog-pagination-controls">
      <button class="blog-pagination-button" data-page="${current - 1}" type="button" ${current === 1 ? 'disabled' : ''}>上一页</button>
      ${buttonsHtml}
      <button class="blog-pagination-button" data-page="${current + 1}" type="button" ${current === totalPages ? 'disabled' : ''}>下一页</button>
      ${totalPages > MAX_VISIBLE ? `
      <div class="blog-pagination-jump">
        <span class="blog-pagination-jump-label">跳至</span>
        <input class="blog-pagination-jump-input" id="blog-page-jump-input" type="number" min="1" max="${totalPages}" placeholder="页码" aria-label="Jump to page">
        <button class="blog-pagination-jump-button" id="blog-page-jump-button" type="button">跳转</button>
      </div>
      ` : ''}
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
      <div class="blog-list-view" id="blog-list-view">
        <div class="blog-hero" id="blog-category-header">
          <h2 class="blog-category-header-title">${BLOG_HEADER_COPY.all.title}</h2>
          <p class="blog-category-header-description">${BLOG_HEADER_COPY.all.description}</p>
        </div>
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
            <div class="blog-content-toolbar">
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
      </div>
      <div class="blog-detail-view" id="blog-detail-view" hidden></div>
    </section>
  `;
}

export { BLOG_HEADER_COPY, BLOG_SOURCE_FILTERS, BLOG_TAG_FILTERS, BLOG_PAGE_SIZE, CATEGORY_NAMES, normalizeArticle, renderBlogArticleDetail, renderBlogCards, renderBlogPagination };
