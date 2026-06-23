import { zhTranslations } from './data/i18n.js';
import { BLOG_HEADER_COPY, BLOG_PAGE_SIZE, BLOG_SOURCE_FILTERS, BLOG_TAG_FILTERS, normalizeArticle, renderBlogArticleDetail, renderBlogCards, renderBlogPagination } from './pages/blog-page.js';
import {
  beijingTongzhouCity,
  castleCities,
  focusCity,
  hangzhouCity,
  hefeiCity,
  highlightCities,
  journeyRoutes,
  places,
  shanghaiYangpuCity
} from './data/places.js';
import { mountAppShell } from './pages/app-shell.js';

const appRoot = document.getElementById('app');
mountAppShell(appRoot);

(() => {
      // Centralized event listener management
      const _ac = new AbortController();
      const _signal = _ac.signal;

      // Loading screen logic
      const loadingScreen = document.getElementById('loading-screen');
      const loaderBarFill = document.getElementById('loader-bar-fill');
      const loaderText = loadingScreen.querySelector('.loader-text');
      let loadingProgress = 0;
      let currentLang = 'zh';
      const tr = (text) => currentLang === 'zh' ? (zhTranslations[text] || text) : text;
      const canvasFont = (weight, sizePx) => `${weight} ${sizePx}px "Times New Roman", "SimSun", "宋体", serif`;

      function updateLoadingBar(progress) {
        loadingProgress = progress;
        if (loaderBarFill) loaderBarFill.style.width = progress + '%';
      }

      function hideLoadingScreen() {
        if (!loadingScreen) return;
        updateLoadingBar(100);
        if (loaderText) loaderText.textContent = tr('Ready');
        setTimeout(() => {
          loadingScreen.classList.add('fade-out');
          loadingScreen.addEventListener('transitionend', () => {
            loadingScreen.remove();
          }, { once: true });
          // Fallback removal if transitionend doesn't fire
          setTimeout(() => {
            if (loadingScreen.parentNode) loadingScreen.remove();
          }, 1200);
        }, 300);
      }

      // Simulate initial progress while fonts/resources load
      updateLoadingBar(10);

      const canvas = document.getElementById('globe-canvas');
      const ctx = canvas.getContext('2d');
      const dragHintEl = document.getElementById('drag-hint');
      const contentOverlay = document.getElementById('content-overlay');
      const mapOverlay = document.getElementById('map-overlay');
      const journeyOverlay = document.getElementById('journey-overlay');
      const hangzhouOverlay = document.getElementById('hangzhou-overlay');
      const shanghaiOverlay = document.getElementById('shanghai-overlay');
      const beijingOverlay = document.getElementById('beijing-overlay');

      const pageUpButton = document.getElementById('page-up-button');
      const pageDownButton = document.getElementById('page-down-button');
      const pageNavLabel = document.getElementById('page-nav-label');
      const languageSwitcher = document.querySelector('.language-switcher');
      const aboutActionButton = document.getElementById('about-action-button');
      const blogActionButton = document.getElementById('blog-action-button');
      const langZhButton = document.getElementById('lang-zh-button');
      const langEnButton = document.getElementById('lang-en-button');

      // ===== Blog transition state =====
      let isInBlogMode = false;
      const blogPage = document.getElementById('blog-page');
      const blogBackButton = document.getElementById('blog-back-button');

      function setBlogNavigationLock(locked) {
        document.body.classList.toggle('blog-mode-active', locked);
        [pageUpButton, pageDownButton, pageNavLabel, languageSwitcher].forEach((el) => {
          if (!el) return;
          el.hidden = locked;
          el.setAttribute('aria-hidden', locked ? 'true' : 'false');
        });
      }

      function enterBlogMode() {
        if (isInBlogMode) return;
        isInBlogMode = true;
        setBlogNavigationLock(true);

        // Phase 1: Blog button glow (0-150ms)
        if (blogActionButton) blogActionButton.classList.add('blog-activating');

        // Phase 2: Content overlay exit (120-400ms)
        if (contentOverlay) contentOverlay.classList.add('blog-exiting');
        if (dragHintEl) dragHintEl.classList.add('hidden');

        // Phase 3: Globe canvas zoom + blur (180-650ms)
        // Small delay so button glow is visible first
        setTimeout(() => {
          canvas.classList.add('blog-transition');
        }, 150);

        // Phase 4: Activate blog page (450ms)
        setTimeout(() => {
          if (blogPage) blogPage.classList.add('blog-active');
        }, 450);

        // Phase 5: Remove button glow after animation completes
        setTimeout(() => {
          if (blogActionButton) blogActionButton.classList.remove('blog-activating');
        }, 800);
      }

      function exitBlogMode() {
        if (!isInBlogMode) return;
        isInBlogMode = false;
        setBlogNavigationLock(false);

        // Remove blog active state first
        if (blogPage) blogPage.classList.remove('blog-active');

        // Return globe canvas to normal
        canvas.classList.remove('blog-transition');
        canvas.classList.add('blog-returning');
        setTimeout(() => canvas.classList.remove('blog-returning'), 600);

        // Return content overlay
        if (contentOverlay) {
          contentOverlay.classList.remove('blog-exiting');
          contentOverlay.classList.add('blog-returning');
          setTimeout(() => contentOverlay.classList.remove('blog-returning'), 700);
        }

      }

      let width, height;

      // ===== Globe state =====
      const INITIAL_ROTATION = (105 * Math.PI) / 180; // Center on China (~105°E)
      let rotation = INITIAL_ROTATION;
      let tilt = 0.35;

      // Idle gentle swing
      let hasInteracted = false;
      const SWING_AMPLITUDE = 0.18;
      const SWING_PERIOD = 7000;
      const swingStart = performance.now();

      // Interaction state
      let isDragging = false;
      let lastPointerX = 0;
      let velocityRot = 0;
      const INERTIA_DAMPING = 0.94;
      const DRAG_SENSITIVITY = 0.005;

      // Logo hover state
      let logoHoverProgress = 0;
      let isLogoHovered = false;
      let lastMouseX = 0;
      let lastMouseY = 0;

      // Globe parameters
      const GLOBE_RADIUS_RATIO = 0.30;
      const PERSPECTIVE = 800;

      // Grid lines config
      const LAT_LINES = 12;
      const LON_LINES = 24;
      const LINE_SEGMENTS = 80;

      // GeoJSON data
      let countryOutlines = [];
      let chinaOutlines = [];
      let provinceOutlines = [];
      let anhuiOutlines = [];
      let zhejiangOutlines = [];
      let shanghaiOutlines = [];
      let highlightedCityProvinceOutlines = [];
      let cityOutlines = [];
      let fuyangCityOutlines = [];
      let hefeiCityOutlines = [];
      let hangzhouCityOutlines = [];
      let shanghaiYangpuOutlines = [];
      let beijingOutlines = [];
      let tongzhouOutlines = [];

      // ===== Page transition state =====
      // progress: 0 = full globe, 1 = Fuyang, 2 = Hefei, 3 = Hangzhou
      let progress = 0;
      let targetProgress = 0;
      let lastFrameTime = performance.now();
      const PROGRESS_DAMPING = 3.8;
      const JOURNEY_PROGRESS_DAMPING = 0.95;
      const RETURN_GLOBE_DAMPING = 1.85;
      let transitionDirection = 0;
      let travelFromPage = 0;
      let travelToPage = 0;
      let isReturningToGlobe = false;

      // Easing for animation curve
      const smootherStep = (t) => t * t * t * (t * (t * 6 - 15) + 10);
      const lerp = (a, b, t) => a + (b - a) * t;
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const smoothRange = (start, end, value) => smootherStep(clamp((value - start) / (end - start), 0, 1));
      const transitionEase = () => {
        const staged = clamp((progress - 0.03) / 0.94, 0, 1);
        return smootherStep(staged);
      };

      // China geographic bounds (approx) for flat-projection target
      // Zoomed into Fuyang, Anhui region
      const CHINA_BOUNDS = {
        minLon:  113.5,
        maxLon:  122.5,
        minLat:  28.5,
        maxLat:  41.0
      };
      const CHINA_CENTER_LAT = (CHINA_BOUNDS.minLat + CHINA_BOUNDS.maxLat) / 2;
      const CHINA_CENTER_LON = (CHINA_BOUNDS.minLon + CHINA_BOUNDS.maxLon) / 2;
      const HIGHLIGHT_PROVINCE_ADCODES = new Set(['110000', '310000', '330000', '340000']);

      function getTravelerCity() {
        if (progress < 1.02) return focusCity;
        const routeCitiesForProgress = getActiveRouteCities();
        return getJourneyProgress() > 0.5 ? routeCitiesForProgress[1] : routeCitiesForProgress[0];
      }

      function isSameCity(a, b) {
        return a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
      }

      function getCityLabel(city) {
        return currentLang === 'zh' ? city.name : city.enName;
      }

      // Starfield
      const stars = [];
      const STAR_COUNT = 600;
      function initStars() {
        for (let i = 0; i < STAR_COUNT; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = (Math.random() * 0.00006 + 0.00002);
          stars.push({
            x: Math.random(),
            y: Math.random(),
            size: Math.random() * 1.5 + 0.3,
            alpha: Math.random() * 0.6 + 0.15,
            twinkleSpeed: Math.random() * 0.02 + 0.005,
            twinkleOffset: Math.random() * Math.PI * 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            driftAmp: Math.random() * 0.0008 + 0.0002,
            driftFreq: Math.random() * 0.4 + 0.2,
            driftPhase: Math.random() * Math.PI * 2
          });
        }
      }
      initStars();

      let lastStarTime = performance.now();
      function drawStars(alpha) {
        const now = performance.now();
        const dt = Math.min(64, now - lastStarTime);
        lastStarTime = now;
        const time = now * 0.001;

        for (const s of stars) {
          s.x += s.vx * dt + Math.cos(time * s.driftFreq + s.driftPhase) * s.driftAmp * dt * 0.06;
          s.y += s.vy * dt + Math.sin(time * s.driftFreq + s.driftPhase) * s.driftAmp * dt * 0.06;

          if (s.x < -0.01) s.x = 1.01;
          else if (s.x > 1.01) s.x = -0.01;
          if (s.y < -0.01) s.y = 1.01;
          else if (s.y > 1.01) s.y = -0.01;

          const flicker = 0.5 + 0.5 * Math.sin(time * s.twinkleSpeed * 60 + s.twinkleOffset);
          const a = s.alpha * (0.5 + 0.5 * flicker) * alpha;
          if (a < 0.01) continue;
          ctx.beginPath();
          ctx.arc(s.x * width, s.y * height, s.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(220, 230, 255, ${a})`;
          ctx.fill();
        }
      }

      let _resizeRaf = 0;
      function resize() {
        if (_resizeRaf) cancelAnimationFrame(_resizeRaf);
        _resizeRaf = requestAnimationFrame(() => {
          width = canvas.width = window.innerWidth;
          height = canvas.height = window.innerHeight;
          _resizeRaf = 0;
        });
      }
      window.addEventListener('resize', resize, { signal: _signal });
      resize();

      // ===== Pointer / Touch interaction (only on page 1) =====
      function getEventPoint(e) {
        if (e.touches && e.touches.length > 0) {
          return { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
        return { x: e.clientX, y: e.clientY };
      }

      function onPointerDown(e) {
        if (progress > 0.05) return; // disable drag on map page
        // Don't start drag if clicking on interactive UI.
        if (e.target.closest('.social-icon, .place-dialog, .home-action-button')) return;
        isDragging = true;
        const p = getEventPoint(e);
        lastPointerX = p.x;
        velocityRot = 0;
        if (!hasInteracted) {
          hasInteracted = true;
          if (dragHintEl) dragHintEl.classList.add('hidden');
        }
        if (e.cancelable) e.preventDefault();
      }

      function onPointerMove(e) {
        if (!isDragging) return;
        const p = getEventPoint(e);
        const dx = p.x - lastPointerX;
        lastPointerX = p.x;
        const dRot = -dx * DRAG_SENSITIVITY;
        rotation += dRot;
        velocityRot = dRot;
        if (e.cancelable) e.preventDefault();
      }

      function onPointerUp() { isDragging = false; }

      canvas.addEventListener('mousedown', onPointerDown, { signal: _signal });
      window.addEventListener('mousemove', (e) => {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        onPointerMove(e);
      }, { signal: _signal });
      window.addEventListener('mouseup', onPointerUp, { signal: _signal });
      canvas.addEventListener('touchstart', onPointerDown, { passive: false, signal: _signal });
      window.addEventListener('touchmove', onPointerMove, { passive: false, signal: _signal });
      window.addEventListener('touchend', onPointerUp, { signal: _signal });
      window.addEventListener('touchcancel', onPointerUp, { signal: _signal });

      // ===== Page controls: drives page 1 -> page 2 transition =====
      const TOTAL_PAGES = 6;
      let currentPage = 0;
      let visualPage = 0;

      // Map page index to progress: 0→0 (globe), 1→1 (Fuyang), 2→2 (Hefei), 3→3 (Hangzhou)
      function pageToProgress(page) { return page; }

      // ===== NPC Dialog State (must be before updatePageUI) =====
      let npcDialogIndex = -1; // -1 = blank bubble, 0+ = dialog messages
      let npcDialogAlpha = 0;
      let npcDialogTargetAlpha = 1;
      function getActiveDialogMessages() {
        return places[Math.max(0, visualPage - 1)]?.messages || places[0].messages;
      }

      function createPlaceChatRow(message) {
        const row = document.createElement('div');
        row.className = `pixel-chat-row ${message.role}`;

        const avatar = document.createElement('div');
        avatar.className = `pixel-avatar ${message.role}`;
        if (message.role === 'user') avatar.textContent = tr('YOU');

        const bubble = document.createElement('div');
        bubble.className = 'pixel-message';
        bubble.textContent = tr(message.text);

        if (message.role === 'user') {
          row.appendChild(bubble);
          row.appendChild(avatar);
        } else {
          row.appendChild(avatar);
          row.appendChild(bubble);
        }

        return row;
      }
      const placeChats = Object.fromEntries(places.map((place) => [
        place.key,
        {
          page: place.page,
          detail: document.getElementById(place.detailId),
          log: document.getElementById(`${place.key}-chat-log`),
          input: document.getElementById(`${place.key}-chat-input`),
          send: document.getElementById(`${place.key}-chat-send`),
          messages: place.messages,
          chatMessages: [],
          nextQuestionIndex: 0,
          intro: place.intro
        }
      ]));

      function renderPlaceChat(chat) {
        if (!chat.detail || !chat.log || !chat.input || !chat.send) return;
        const isActivePage = currentPage === chat.page;
        chat.detail.classList.toggle('visible', isActivePage);
        chat.detail.style.zIndex = isActivePage ? '60' : '0';
        if (!isActivePage) return;

        chat.log.replaceChildren();
        if (chat.chatMessages.length === 0) {
          chat.chatMessages.push({ role: 'npc', text: chat.intro });
        }
        for (const message of chat.chatMessages) {
          chat.log.appendChild(createPlaceChatRow(message));
        }

        const nextDialog = chat.messages[chat.nextQuestionIndex];
        chat.input.value = nextDialog ? tr(nextDialog.q) : tr('All preset questions have been sent.');
        chat.input.disabled = !nextDialog;
        chat.send.classList.toggle('is-disabled', !nextDialog);
        chat.send.setAttribute('aria-disabled', nextDialog ? 'false' : 'true');
        chat.log.scrollTop = chat.log.scrollHeight;
      }

      function renderPlaceChats() {
        for (const chat of Object.values(placeChats)) renderPlaceChat(chat);
      }

      function sendPlaceQuestion(chat) {
        const dialog = chat.messages[chat.nextQuestionIndex];
        if (!dialog) return;
        chat.chatMessages.push({ role: 'user', text: dialog.q });
        chat.chatMessages.push({ role: 'npc', text: dialog.detailA });
        npcDialogIndex = chat.nextQuestionIndex;
        chat.nextQuestionIndex++;
        renderPlaceChat(chat);
      }

      function resetPlaceChat(chat) {
        chat.chatMessages = [];
        chat.nextQuestionIndex = 0;
        npcDialogIndex = -1;
        npcDialogAlpha = 0;
        renderPlaceChat(chat);
      }

      function resetPlaceChatForPage(page) {
        for (const chat of Object.values(placeChats)) {
          if (chat.page === page) resetPlaceChat(chat);
        }
      }

      function updatePlaceDetail() {
        renderPlaceChats();
      }

      function updateOriginDetail() {
        updatePlaceDetail();
      }

      function applyLanguage() {
        document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
        document.documentElement.dataset.lang = currentLang;
        for (const el of document.querySelectorAll('[data-i18n]')) {
          el.textContent = tr(el.dataset.i18n);
        }
        if (loaderText && loadingProgress < 100) loaderText.textContent = tr('Initializing');
        if (langZhButton) langZhButton.classList.toggle('active', currentLang === 'zh');
        if (langEnButton) langEnButton.classList.toggle('active', currentLang === 'en');
        renderPlaceChats();
      }

      function setLanguage(lang) {
        currentLang = lang === 'en' ? 'en' : 'zh';
        applyLanguage();
      }

      let lastPlaceSendEventTime = 0;
      document.addEventListener('pointerdown', (e) => {
        const sendButton = e.target.closest('.pixel-chat-send');
        if (!sendButton) return;
        const chat = Object.values(placeChats).find((item) => item.send === sendButton);
        if (!chat) return;
        if (currentPage !== chat.page) return;
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - lastPlaceSendEventTime < 250) return;
        lastPlaceSendEventTime = now;
        sendPlaceQuestion(chat);
      }, { capture: true, signal: _signal });

      document.addEventListener('click', (e) => {
        const sendButton = e.target.closest('.pixel-chat-send');
        if (sendButton) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, { capture: true, signal: _signal });

      function updatePageUI() {
        // Blog mode has its own UI management
        if (isInBlogMode) return;
        if (pageNavLabel) pageNavLabel.textContent = String(currentPage + 1).padStart(2, '0');

        const isGlobe = visualPage === 0;
        const isFuyangMap = visualPage === 1;
        const isHefeiMap = visualPage === 2;
        const isHangzhouMap = visualPage === 3;
        const isShanghaiMap = visualPage === 4;
        const isBeijingMap = visualPage === 5;

        if (isGlobe) {
          contentOverlay.style.opacity = '';
          contentOverlay.style.transform = '';

          canvas.style.cursor = 'grab';
          mapOverlay.classList.remove('exiting');
          mapOverlay.classList.remove('visible');
          if (journeyOverlay) journeyOverlay.classList.remove('visible');
          if (hangzhouOverlay) hangzhouOverlay.classList.remove('visible');
          if (shanghaiOverlay) shanghaiOverlay.classList.remove('visible');
          if (beijingOverlay) beijingOverlay.classList.remove('visible');
          // Reset NPC dialog when leaving page 2
          npcDialogIndex = -1;
          npcDialogAlpha = 0;
          updateOriginDetail();
        } else {
          contentOverlay.style.opacity = '0';
          contentOverlay.style.transform = 'translateY(-18px)';
          if (dragHintEl) dragHintEl.style.opacity = '0';

          canvas.style.cursor = 'pointer';

          if (isReturningToGlobe) {
            mapOverlay.classList.remove('exiting');
            mapOverlay.classList.remove('visible');
            if (journeyOverlay) journeyOverlay.classList.remove('visible');
            if (hangzhouOverlay) hangzhouOverlay.classList.remove('visible');
            if (shanghaiOverlay) shanghaiOverlay.classList.remove('visible');
            if (beijingOverlay) beijingOverlay.classList.remove('visible');
          } else if (transitionDirection < 0 && currentPage === 0) {
            mapOverlay.classList.add('exiting');
            mapOverlay.classList.remove('visible');
          } else {
            mapOverlay.classList.remove('exiting');
            mapOverlay.classList.toggle('visible', isFuyangMap);
          }

          if (journeyOverlay) journeyOverlay.classList.toggle('visible', isHefeiMap);
          if (hangzhouOverlay) hangzhouOverlay.classList.toggle('visible', isHangzhouMap);
          if (shanghaiOverlay) shanghaiOverlay.classList.toggle('visible', isShanghaiMap);
          if (beijingOverlay) beijingOverlay.classList.toggle('visible', isBeijingMap);

          if (!isFuyangMap && !isHefeiMap) {
            npcDialogIndex = -1;
            npcDialogAlpha = 0;
          }
          updateOriginDetail();

          hasInteracted = true;
          if (dragHintEl) dragHintEl.classList.add('hidden');
        }

      }

      function goToPage(page, options = {}) {
        const nextPage = clamp(page, 0, TOTAL_PAGES - 1);
        if (nextPage === currentPage) return;
        travelFromPage = currentPage;
        travelToPage = nextPage;
        transitionDirection = nextPage > currentPage ? 1 : -1;
        isReturningToGlobe = options.returnToGlobe === true;
        currentPage = nextPage;
        targetProgress = pageToProgress(currentPage);
        npcDialogIndex = -1;
        npcDialogAlpha = 0;
        resetPlaceChatForPage(currentPage);
        if (transitionDirection > 0) visualPage = currentPage;
        updatePageUI();
      }

      function goToNextPage() {
        if (currentPage === TOTAL_PAGES - 1) {
          goToPage(0, { returnToGlobe: true });
        } else {
          goToPage(currentPage + 1);
        }
      }

      if (pageUpButton) {
        pageUpButton.addEventListener('click', (e) => {
          e.preventDefault();
          if (isInBlogMode) return;
          goToPage(currentPage - 1);
        }, { signal: _signal });
      }

      if (pageDownButton) {
        pageDownButton.addEventListener('click', (e) => {
          e.preventDefault();
          if (isInBlogMode) return;
          goToNextPage();
        }, { signal: _signal });
      }

      if (aboutActionButton) {
        let lastAboutActionTime = 0;
        const handleAboutAction = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const now = performance.now();
          if (now - lastAboutActionTime < 300) return;
          lastAboutActionTime = now;
          goToPage(1);
        };
        aboutActionButton.addEventListener('click', handleAboutAction, { signal: _signal });

        document.addEventListener('pointerdown', (e) => {
          if (currentPage !== 0) return;
          const rect = aboutActionButton.getBoundingClientRect();
          const isInside = e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom;
          if (!isInside) return;
          handleAboutAction(e);
        }, { capture: true, signal: _signal });
      }
      if (langZhButton) langZhButton.addEventListener('click', () => setLanguage('zh'), { signal: _signal });
      if (langEnButton) langEnButton.addEventListener('click', () => setLanguage('en'), { signal: _signal });
      if (blogActionButton) {
        let lastBlogActionTime = 0;
        const handleBlogAction = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const now = performance.now();
          if (now - lastBlogActionTime < 300) return;
          lastBlogActionTime = now;
          enterBlogMode();
        };
        blogActionButton.addEventListener('click', handleBlogAction, { signal: _signal });
        document.addEventListener('pointerdown', (e) => {
          if (isInBlogMode || currentPage !== 0) return;
          const rect = blogActionButton.getBoundingClientRect();
          const isInside = e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom;
          if (!isInside) return;
          handleBlogAction(e);
        }, { capture: true, signal: _signal });
      }
      if (blogBackButton) {
        blogBackButton.addEventListener('click', () => exitBlogMode(), { signal: _signal });
      }
      // Blog category filtering
      const blogSourceFilter = document.getElementById('blog-source-filter');
      const blogTagRail = document.getElementById('blog-tag-rail');
      const blogHeader = document.querySelector('.blog-content-toolbar');
      const blogCategoryHeader = document.getElementById('blog-category-header');
      const blogListView = document.getElementById('blog-list-view');
      const blogDetailView = document.getElementById('blog-detail-view');
      const blogMain = document.querySelector('.blog-main');
      const blogArticleScroll = document.querySelector('.blog-article-scroll');
      const blogArticles = document.getElementById('blog-articles');
      const blogPagination = document.getElementById('blog-pagination');
      const blogPageJumpInput = document.getElementById('blog-page-jump-input');
      let activeBlogCategoryId = 'all';
      let activeBlogSource = 'all';
      let activeBlogPage = 1;
      let allBlogArticles = [];
      let activeBlogDetailRequestId = 0;
      const blogDetailCache = new Map();
      const BLOG_DETAIL_CACHE_MAX = 50;
      function blogDetailCacheSet(key, value) {
        blogDetailCache.set(key, value);
        if (blogDetailCache.size > BLOG_DETAIL_CACHE_MAX) {
          const oldest = blogDetailCache.keys().next().value;
          blogDetailCache.delete(oldest);
        }
      }
      const activeBlogTags = new Set();

      if (blogPageJumpInput) {
        blogPageJumpInput.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          const jumpPage = Number(blogPageJumpInput.value);
          if (!Number.isFinite(jumpPage) || jumpPage < 1) return;
          const totalFiltered = getFilteredBlogArticles().length;
          const totalPages = Math.ceil(totalFiltered / BLOG_PAGE_SIZE);
          activeBlogPage = Math.min(jumpPage, Math.max(1, totalPages));
          renderBlogArticlePage();
          blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
        }, { signal: _signal });
      }

      function resetBlogFilterIndexes() {
        BLOG_SOURCE_FILTERS.all = [];
        ['1', '2', '3', '0'].forEach(categoryId => {
          BLOG_SOURCE_FILTERS[categoryId] = [
            { id: 'all', label: '全部' },
            { id: '其他', label: '其他' }
          ];
        });
        for (const categoryId of Object.keys(BLOG_TAG_FILTERS)) {
          BLOG_TAG_FILTERS[categoryId] = [];
        }
        BLOG_TAG_FILTERS.all = [];
      }

      function rebuildBlogFilterIndexes(articles) {
        resetBlogFilterIndexes();
        const sourceCountsByCategory = new Map();
        const tagCountsByCategory = new Map();

        articles.forEach(article => {
          const categoryId = String(article.categoryId);
          if (!sourceCountsByCategory.has(categoryId)) sourceCountsByCategory.set(categoryId, new Map());
          if (!tagCountsByCategory.has(categoryId)) tagCountsByCategory.set(categoryId, new Map());

          const sourceCounts = sourceCountsByCategory.get(categoryId);
          const sourceKey = article.sourceSite || '其他';
          sourceCounts.set(sourceKey, (sourceCounts.get(sourceKey) || 0) + 1);

          const tagCounts = tagCountsByCategory.get(categoryId);
          article.tags.forEach(tag => {
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          });
        });

        sourceCountsByCategory.forEach((sourceCounts, categoryId) => {
          const total = articles.filter(a => String(a.categoryId) === categoryId).length;
          BLOG_SOURCE_FILTERS[categoryId] = [
            { id: 'all', label: `全部`, count: total },
            ...Array.from(sourceCounts.entries())
              .filter(([source]) => source !== '其他')
              .map(([source, count]) => ({ id: source, label: source, count }))
              .sort((a, b) => b.count - a.count)
          ];
          if (!sourceCounts.has('其他')) {
            BLOG_SOURCE_FILTERS[categoryId].push({ id: '其他', label: '其他', count: 0 });
          } else {
            BLOG_SOURCE_FILTERS[categoryId].push({ id: '其他', label: '其他', count: sourceCounts.get('其他') });
          }
        });

        tagCountsByCategory.forEach((tagCounts, categoryId) => {
          BLOG_TAG_FILTERS[categoryId] = Array.from(tagCounts.entries())
            .map(([tag, count]) => ({ id: tag, label: tag, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 30);
        });
      }

      function getBlogArticleSortTime(article) {
        const createdTime = Date.parse(article.createdAt || '');
        if (Number.isFinite(createdTime)) return createdTime;
        const dateTime = Date.parse(article.date || '');
        if (Number.isFinite(dateTime)) return dateTime;
        return 0;
      }

      function updateBlogHeaderState() {
        const hasSourceFilter = blogSourceFilter?.classList.contains('visible');
        if (blogHeader) blogHeader.classList.toggle('has-filter-panel', Boolean(hasSourceFilter));
      }

      function updateBlogCategoryHeader(categoryId) {
        if (!blogCategoryHeader) return;
        const copy = BLOG_HEADER_COPY[categoryId] || BLOG_HEADER_COPY.all;
        blogCategoryHeader.innerHTML = `
          <h2 class="blog-category-header-title">${copy.title}</h2>
          <p class="blog-category-header-description">${copy.description}</p>
        `;
      }

      function renderBlogSourceFilter(categoryId) {
        if (!blogSourceFilter) return;
        const options = BLOG_SOURCE_FILTERS[categoryId] || [];
        activeBlogSource = 'all';
        blogSourceFilter.innerHTML = options.map((option, index) => {
          const activeClass = index === 0 ? ' active' : '';
          const countLabel = option.count !== undefined ? `${option.label}(${option.count})` : option.label;
          return `<button class="blog-source-item${activeClass}" data-source-site="${option.id}" type="button">${countLabel}</button>`;
        }).join('');
        blogSourceFilter.classList.toggle('visible', options.length > 0);
        updateBlogHeaderState();
      }

      function renderBlogTagRail(categoryId) {
        if (!blogTagRail) return;
        const tags = BLOG_TAG_FILTERS[categoryId] || [];
        activeBlogTags.clear();
        blogTagRail.innerHTML = `
          <div class="blog-tag-rail-title">热门标签</div>
          <div class="blog-tag-wall">
            ${tags.map(tag => {
              const tagId = tag.id || tag;
              const tagLabel = tag.count !== undefined ? `${tag.label || tagId}(${tag.count})` : tagId;
              return `<button class="blog-tag-chip" data-tag="${tagId}" type="button">${tagLabel}</button>`;
            }).join('')}
          </div>
        `;
        blogTagRail.classList.toggle('visible', tags.length > 0);
      }

      function computeAndRenderTagsForSource(categoryId, sourceId) {
        if (!blogTagRail) return;
        const baseArticles = categoryId === 'all'
          ? allBlogArticles
          : allBlogArticles.filter(a => String(a.categoryId) === categoryId);
        const filtered = sourceId === 'all'
          ? baseArticles
          : baseArticles.filter(a => (a.sourceSite || '其他') === sourceId);

        const tagCounts = new Map();
        filtered.forEach(article => {
          article.tags.forEach(tag => {
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          });
        });

        const tags = Array.from(tagCounts.entries())
          .map(([tag, count]) => ({ id: tag, label: tag, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 30);

        activeBlogTags.clear();
        blogTagRail.innerHTML = `
          <div class="blog-tag-rail-title">热门标签</div>
          <div class="blog-tag-wall">
            ${tags.map(tag => `<button class="blog-tag-chip" data-tag="${tag.id}" type="button">${tag.label}(${tag.count})</button>`).join('')}
          </div>
        `;
        blogTagRail.classList.toggle('visible', tags.length > 0);
      }

      function updateBlogLayoutMode(categoryId) {
        const isOverview = categoryId === 'all';
        blogMain?.classList.toggle('blog-main-overview', isOverview);
        blogArticles?.classList.toggle('blog-articles-overview', isOverview);
      }

      async function loadBlogArticles() {
        if (!blogArticles) return;
        try {
          const resp = await fetch('/assets/data/daily-report.json', { cache: 'default' });
          if (!resp.ok) throw new Error(`daily-report.json responded ${resp.status}`);
          const data = await resp.json();
          const rawArticles = Array.isArray(data) ? data : data.articles;
          allBlogArticles = (rawArticles || [])
            .map(normalizeArticle)
            .sort((a, b) => getBlogArticleSortTime(b) - getBlogArticleSortTime(a));
          invalidateFilteredBlogCache();
          rebuildBlogFilterIndexes(allBlogArticles);
          renderBlogSourceFilter(activeBlogCategoryId);
          renderBlogTagRail(activeBlogCategoryId);
          updateBlogCategoryHeader(activeBlogCategoryId);
          updateBlogLayoutMode(activeBlogCategoryId);
          applyBlogFilters();
        } catch (error) {
          console.warn('Failed to load daily report data', error);
          blogArticles.innerHTML = '<div class="blog-empty-state">日报数据加载失败</div>';
          if (blogPagination) blogPagination.innerHTML = '';
        }
      }

      let _filteredBlogCache = null;
      let _filteredBlogCacheKey = '';
      function getFilteredBlogArticles() {
        const cacheKey = `${activeBlogCategoryId}|${activeBlogSource}|${Array.from(activeBlogTags).sort().join(',')}`;
        if (_filteredBlogCache && _filteredBlogCacheKey === cacheKey) return _filteredBlogCache;
        const result = allBlogArticles.filter(article => {
          const categoryMatches = activeBlogCategoryId === 'all' || String(article.categoryId) === activeBlogCategoryId;
          const sourceMatches = activeBlogSource === 'all' || article.sourceSite === activeBlogSource;
          const tagMatches = activeBlogTags.size === 0 || article.tags.some(tag => activeBlogTags.has(tag));
          return categoryMatches && sourceMatches && tagMatches;
        });
        _filteredBlogCache = result;
        _filteredBlogCacheKey = cacheKey;
        return result;
      }

      function invalidateFilteredBlogCache() {
        _filteredBlogCache = null;
        _filteredBlogCacheKey = '';
      }

      function renderBlogArticlePage() {
        if (!blogArticles) return;
        const filteredArticles = getFilteredBlogArticles();
        const totalPages = Math.ceil(filteredArticles.length / BLOG_PAGE_SIZE);
        activeBlogPage = Math.min(Math.max(activeBlogPage, 1), Math.max(totalPages, 1));

        if (filteredArticles.length === 0) {
          blogArticles.innerHTML = '<div class="blog-empty-state">暂无日报内容</div>';
          if (blogPagination) blogPagination.innerHTML = '';
          return;
        }

        const start = (activeBlogPage - 1) * BLOG_PAGE_SIZE;
        const currentArticles = filteredArticles.slice(start, start + BLOG_PAGE_SIZE);
        blogArticles.innerHTML = renderBlogCards(currentArticles, activeBlogCategoryId === 'all');
        if (blogPagination) {
          blogPagination.innerHTML = renderBlogPagination(activeBlogPage, filteredArticles.length, BLOG_PAGE_SIZE);
        }
      }

      function getBlogArticleIndex(articleId) {
        return allBlogArticles.findIndex(article => String(article.id) === String(articleId));
      }

      function getRelatedBlogArticles(article) {
        const seen = new Set();
        const result = [];
        const addUnique = (item) => {
          const id = String(item.id);
          if (id === String(article.id) || seen.has(id)) return;
          seen.add(id);
          result.push(item);
        };
        for (const item of allBlogArticles) {
          if (item.categoryId === article.categoryId) addUnique(item);
        }
        for (const item of allBlogArticles) {
          addUnique(item);
          if (result.length >= 3) break;
        }
        return result.slice(0, 3);
      }

      function getBlogArticleDetailUrl(article) {
        if (article.contentUrl) return article.contentUrl;
        if (article.reportCode) return `/assets/data/daily-reports/${article.reportCode}.json`;
        return '';
      }

      async function loadBlogArticleDetail(article) {
        const detailUrl = getBlogArticleDetailUrl(article);
        if (!detailUrl) return article;
        if (blogDetailCache.has(detailUrl)) return blogDetailCache.get(detailUrl);

        const resp = await fetch(detailUrl, { cache: 'default' });
        if (!resp.ok) throw new Error(`${detailUrl} responded ${resp.status}`);
        const detail = normalizeArticle(await resp.json());
        const merged = { ...article, ...detail };
        blogDetailCacheSet(detailUrl, merged);
        return merged;
      }

      function renderBlogDetailLoading(article) {
        return `
          <article class="blog-detail-page">
            <button class="blog-detail-back" type="button" data-blog-detail-back>← 返回列表</button>
            <div class="blog-empty-state">正在加载正文...</div>
          </article>
        `;
      }

      async function openBlogArticleDetail(articleId) {
        if (!blogListView || !blogDetailView) return;
        const articleIndex = getBlogArticleIndex(articleId);
        if (articleIndex < 0) return;
        const article = allBlogArticles[articleIndex];
        const previousArticle = allBlogArticles[articleIndex - 1] || null;
        const nextArticle = allBlogArticles[articleIndex + 1] || null;
        const requestId = ++activeBlogDetailRequestId;
        blogDetailView.innerHTML = renderBlogDetailLoading(article);
        blogListView.hidden = true;
        blogDetailView.hidden = false;
        blogDetailView.scrollTo({ top: 0, behavior: 'instant' });
        document.getElementById('blog-page')?.classList.add('blog-detail-active');

        try {
          const detailArticle = await loadBlogArticleDetail(article);
          if (requestId !== activeBlogDetailRequestId) return;
          blogDetailView.innerHTML = renderBlogArticleDetail(
            detailArticle,
            getRelatedBlogArticles(article),
            previousArticle,
            nextArticle
          );
        } catch (error) {
          console.warn('Failed to load daily report detail', error);
          if (requestId !== activeBlogDetailRequestId) return;
          blogDetailView.innerHTML = renderBlogArticleDetail(
            article,
            getRelatedBlogArticles(article),
            previousArticle,
            nextArticle
          );
        }
      }

      function closeBlogArticleDetail() {
        if (!blogListView || !blogDetailView) return;
        activeBlogDetailRequestId += 1;
        blogDetailView.hidden = true;
        blogDetailView.innerHTML = '';
        blogListView.hidden = false;
        document.getElementById('blog-page')?.classList.remove('blog-detail-active');
      }

      function applyBlogFilters() {
        invalidateFilteredBlogCache();
        activeBlogPage = 1;
        renderBlogArticlePage();
      }

      renderBlogTagRail('all');
      updateBlogCategoryHeader('all');
      updateBlogLayoutMode('all');
      loadBlogArticles();

      document.addEventListener('click', (e) => {
        const catButton = e.target.closest('.blog-category-item');
        const sourceButton = e.target.closest('.blog-source-item');
        const tagButton = e.target.closest('.blog-tag-chip');
        const pageButton = e.target.closest('.blog-pagination-button');
        const jumpButton = e.target.closest('#blog-page-jump-button');
        const detailBackButton = e.target.closest('[data-blog-detail-back]');
        const detailArticleButton = e.target.closest('.blog-detail-related-item[data-article-id], .blog-detail-nav-button[data-article-id]');
        const detailTocLink = e.target.closest('.blog-detail-toc-link[data-toc-target]');
        const articleCard = e.target.closest('.blog-card');
        if (!catButton && !sourceButton && !tagButton && !pageButton && !jumpButton && !detailBackButton && !detailArticleButton && !detailTocLink && !articleCard) return;

        if (detailBackButton) {
          closeBlogArticleDetail();
          return;
        }

        if (detailArticleButton) {
          openBlogArticleDetail(detailArticleButton.dataset.articleId);
          return;
        }

        if (detailTocLink) {
          e.preventDefault();
          const target = document.getElementById(detailTocLink.dataset.tocTarget);
          target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }

        if (articleCard) {
          openBlogArticleDetail(articleCard.dataset.articleId);
          return;
        }

        if (tagButton) {
          const tag = tagButton.dataset.tag;
          if (activeBlogTags.has(tag)) {
            activeBlogTags.delete(tag);
          } else {
            activeBlogTags.add(tag);
          }
          document.querySelectorAll('.blog-tag-chip').forEach(btn => {
            if (btn.dataset.tag === tag) btn.classList.toggle('active', activeBlogTags.has(tag));
          });
          applyBlogFilters();
          blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        if (sourceButton) {
          activeBlogSource = sourceButton.dataset.sourceSite;
          document.querySelectorAll('.blog-source-item').forEach(btn => {
            btn.classList.toggle('active', btn === sourceButton);
          });
          computeAndRenderTagsForSource(activeBlogCategoryId, activeBlogSource);
          applyBlogFilters();
          blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        if (pageButton) {
          const nextPage = Number(pageButton.dataset.page);
          if (!Number.isFinite(nextPage) || pageButton.disabled || nextPage === activeBlogPage) return;
          activeBlogPage = nextPage;
          renderBlogArticlePage();
          blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        if (jumpButton) {
          const jumpInput = document.getElementById('blog-page-jump-input');
          const jumpPage = Number(jumpInput?.value);
          if (!Number.isFinite(jumpPage) || jumpPage < 1) return;
          const totalFiltered = getFilteredBlogArticles().length;
          const totalPages = Math.ceil(totalFiltered / BLOG_PAGE_SIZE);
          activeBlogPage = Math.min(jumpPage, Math.max(1, totalPages));
          renderBlogArticlePage();
          blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        const categoryId = catButton.dataset.categoryId;
        activeBlogCategoryId = categoryId;
        document.querySelectorAll('.blog-category-item').forEach(btn => {
          btn.classList.toggle('active', btn === catButton);
        });
        activeBlogTags.clear();
        document.querySelectorAll('.blog-tag-chip.active').forEach(btn => btn.classList.remove('active'));
        renderBlogSourceFilter(categoryId);
        renderBlogTagRail(categoryId);
        updateBlogCategoryHeader(categoryId);
        updateBlogLayoutMode(categoryId);
        applyBlogFilters();
        blogArticleScroll?.scrollTo({ top: 0, behavior: 'smooth' });
      }, { signal: _signal });
      window.addEventListener('keydown', (e) => {
        if (isInBlogMode) {
          if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' ||
            e.key === 'ArrowUp' || e.key === 'PageUp') {
            e.preventDefault();
          }
          return;
        }

        if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
          e.preventDefault();
          goToNextPage();
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          goToPage(currentPage - 1);
        }
      }, { signal: _signal });

      applyLanguage();
      updatePageUI();
      // ===== 3D math helpers =====
      function rotateY(x, y, z, angle) {
        const cos = Math.cos(angle), sin = Math.sin(angle);
        return { x: x * cos - z * sin, y, z: x * sin + z * cos };
      }
      function rotateX(x, y, z, angle) {
        const cos = Math.cos(angle), sin = Math.sin(angle);
        return { x, y: y * cos - z * sin, z: y * sin + z * cos };
      }
      function project(x, y, z, cx, cy, radius) {
        const scale = PERSPECTIVE / (PERSPECTIVE + z);
        return { x: cx + x * scale * radius, y: cy - y * scale * radius, z, scale };
      }
      function latLonToXYZ(lat, lon) {
        const latR = (lat * Math.PI) / 180;
        const lonR = (lon * Math.PI) / 180;
        return {
          x: Math.cos(latR) * Math.sin(lonR),
          y: Math.sin(latR),
          z: Math.cos(latR) * Math.cos(lonR)
        };
      }

      // ===== Core projection: blends sphere -> flat world map =====
      // Returns { x, y, visible, frontness }
      // - frontness: 1 = fully on front of globe, 0 = back
      // - On flat map (progress=1) frontness is forced to 1
      function projectPoint(lat, lon, cx, cy, radius, mapScale, mapCx, mapCy) {
        const t = progress;
        // Sphere position (rotated by user)
        const sph = latLonToXYZ(lat, lon);
        let r = rotateY(sph.x, sph.y, sph.z, rotation);
        r = rotateX(r.x, r.y, r.z, tilt);
        const sp = project(r.x, r.y, r.z, cx, cy, radius);
        const sphereFrontness = clamp((r.z + 0.1) / 0.4, 0, 1);

        if (t <= 0.0001) {
          return { x: sp.x, y: sp.y, frontness: sphereFrontness, sphereFrontness, mode: 'sphere' };
        }

        // Flat (equirectangular) target position centered on China
        const fx = mapCx + (lon - CHINA_CENTER_LON) * mapScale;
        const fy = mapCy - (lat - CHINA_CENTER_LAT) * mapScale;

        // Blend sphere -> flat
        const e = transitionEase();
        const x = lerp(sp.x, fx, e);
        const y = lerp(sp.y, fy, e);
        // Frontness fades to 1 as we flatten
        const frontness = lerp(sphereFrontness, 1, e);
        return { x, y, frontness, sphereFrontness, mode: t >= 0.9999 ? 'flat' : 'blend' };
      }

      // Generate latitude line points (cached — these never change)
      const _latLineCache = new Map();
      function getLatLine(latIndex, totalLines) {
        const key = `${latIndex}-${totalLines}`;
        if (_latLineCache.has(key)) return _latLineCache.get(key);
        const lat = -90 + (180 / (totalLines + 1)) * (latIndex + 1);
        const points = [];
        for (let i = 0; i <= LINE_SEGMENTS; i++) {
          const lon = -180 + (360 * i) / LINE_SEGMENTS;
          points.push({ lat, lon });
        }
        _latLineCache.set(key, points);
        return points;
      }

      const _lonLineCache = new Map();
      function getLonLine(lonIndex, totalLines) {
        const key = `${lonIndex}-${totalLines}`;
        if (_lonLineCache.has(key)) return _lonLineCache.get(key);
        const lon = -180 + (360 * lonIndex) / totalLines;
        const points = [];
        for (let i = 0; i <= LINE_SEGMENTS; i++) {
          const lat = -90 + (180 * i) / LINE_SEGMENTS;
          points.push({ lat, lon });
        }
        _lonLineCache.set(key, points);
        return points;
      }

      // Pre-process GeoJSON: store lat/lon directly so the projection can blend dynamically
      function processGeoJSON(data) {
        const outlines = [];
        const china = [];
        for (const feature of data.features) {
          const geom = feature.geometry;
          if (!geom) continue;
          const isChina = String(feature.id) === '156';
          const processRing = (ring) => {
            const pts = [];
            for (const coord of ring) {
              pts.push({ lon: coord[0], lat: coord[1] });
            }
            if (isChina) china.push(pts); else outlines.push(pts);
          };
          if (geom.type === 'Polygon') {
            for (const ring of geom.coordinates) processRing(ring);
          } else if (geom.type === 'MultiPolygon') {
            for (const polygon of geom.coordinates) for (const ring of polygon) processRing(ring);
          }
        }
        return { outlines, china };
      }

      function processProvinceGeoJSON(data) {
        const provinces = [];
        const anhui = [];
        const zhejiang = [];
        const shanghai = [];
        const beijing = [];
        const highlighted = [];
        for (const feature of data.features || []) {
          const geom = feature.geometry;
          if (!geom) continue;
          const props = feature.properties || {};
          const name = String(props.name || props.fullname || '');
          const adcode = String(props.adcode || props.id || '');
          const isAnhui = name.includes('安徽') || adcode === '340000';
          const isZhejiang = name.includes('浙江') || adcode === '330000';
          const isShanghai = name.includes('上海') || adcode === '310000';
          const isBeijing = name.includes('北京') || adcode === '110000';
          const isHighlightedProvince = HIGHLIGHT_PROVINCE_ADCODES.has(adcode) ||
            name.includes('北京') || name.includes('上海') || name.includes('浙江') || name.includes('安徽');

          const processRing = (ring) => {
            const pts = [];
            for (const coord of ring) pts.push({ lon: coord[0], lat: coord[1] });
            if (pts.length > 1) {
              provinces.push(pts);
              if (isAnhui) anhui.push(pts);
              if (isZhejiang) zhejiang.push(pts);
              if (isShanghai) shanghai.push(pts);
              if (isBeijing) beijing.push(pts);
              if (isHighlightedProvince) highlighted.push(pts);
            }
          };

          if (geom.type === 'Polygon') {
            for (const ring of geom.coordinates) processRing(ring);
          } else if (geom.type === 'MultiPolygon') {
            for (const polygon of geom.coordinates) for (const ring of polygon) processRing(ring);
          }
        }
        return { provinces, anhui, zhejiang, shanghai, beijing, highlighted };
      }

      function processCityGeoJSON(data) {
        const cities = [];
        const fuyang = [];
        const hefei = [];
        const hangzhou = [];
        const shanghaiYangpu = [];
        const tongzhou = [];
        for (const feature of data.features || []) {
          const geom = feature.geometry;
          if (!geom) continue;
          const props = feature.properties || {};
          const name = String(props.name || '');
          const adcode = String(props.adcode || '');
          const level = String(props.level || '');
          // Process city-level and district-level features
          if (level !== 'city' && level !== 'district') continue;
          const isFuyang = name.includes('阜阳') || adcode === '341200';
          const isHefei = name.includes('合肥') || adcode === '340100';
          const isHangzhou = name.includes('杭州') || adcode === '330100';
          // 上海杨浦区 adcode: 310110
          const isShanghaiYangpu = name.includes('杨浦') || adcode === '310110';
          const isTongzhou = name.includes('通州') || adcode === '110112';

          const processRing = (ring) => {
            const pts = [];
            for (const coord of ring) pts.push({ lon: coord[0], lat: coord[1] });
            if (pts.length > 1) {
              cities.push(pts);
              if (isFuyang) fuyang.push(pts);
              if (isHefei) hefei.push(pts);
              if (isHangzhou) hangzhou.push(pts);
              if (isShanghaiYangpu) shanghaiYangpu.push(pts);
              if (isTongzhou) tongzhou.push(pts);
            }
          };

          if (geom.type === 'Polygon') {
            for (const ring of geom.coordinates) processRing(ring);
          } else if (geom.type === 'MultiPolygon') {
            for (const polygon of geom.coordinates) for (const ring of polygon) processRing(ring);
          }
        }
        return { cities, fuyang, hefei, hangzhou, shanghaiYangpu, tongzhou };
      }

      // ===== NPC Sprite Sheet =====
      const npcImg = new Image();
      npcImg.src = '/assets/images/IttyBitty NPC 4.png';
      let npcReady = false;
      npcImg.onload = () => { npcReady = true; };

      // ===== City Logo Images =====
      const cityLogoImages = {};
      const CITY_LOGO_PATHS = [
        '/assets/images/hfut.png',
        '/assets/images/zju.png',
        '/assets/images/bilibili.png?v=20260621',
        '/assets/images/jd.png'
      ];
      let cityLogosReady = false;
      let cityLogosLoaded = 0;
      const markCityLogoDone = () => {
        cityLogosLoaded++;
        if (cityLogosLoaded === CITY_LOGO_PATHS.length) cityLogosReady = true;
      };
      CITY_LOGO_PATHS.forEach((path) => {
        const img = new Image();
        img.src = path;
        cityLogoImages[path] = img;
        img.onload = markCityLogoDone;
        img.onerror = markCityLogoDone;
      });

      const FRAME_W = 16;
      const FRAME_H = 16;
      const CHARS_PER_ROW = 5;
      const CHAR_INDEX = 5; // Second row, first character
      const CHAR_COL = CHAR_INDEX % CHARS_PER_ROW; // 0
      const CHAR_ROW = Math.floor(CHAR_INDEX / CHARS_PER_ROW); // 1
      const CHAR_BASE_X = CHAR_COL * 48; // 0
      const CHAR_BASE_Y = CHAR_ROW * 64; // 64
      const WALK_FRAMES = [0, 1, 2, 1]; // left-foot, stand, right-foot, stand
      let walkIndex = 0;
      let walkTimer = 0;

      async function fetchJsonAsset(candidates) {
        let lastError;
        for (const candidate of candidates) {
          try {
            const resp = await fetch(candidate.url);
            if (!resp.ok) throw new Error(`${candidate.url} responded ${resp.status}`);
            if (!candidate.gzip) return await resp.json();
            if (!resp.body || typeof DecompressionStream === 'undefined') {
              throw new Error('gzip JSON requires DecompressionStream support');
            }
            const stream = resp.body.pipeThrough(new DecompressionStream('gzip'));
            return await new Response(stream).json();
          } catch (error) {
            lastError = error;
          }
        }
        throw lastError;
      }

      // 延迟加载城市数据（优先 gz 压缩版本，1.2MB vs 3.7MB）
      let citiesDataLoaded = false;
      async function loadCitiesData() {
        if (citiesDataLoaded) return;
        try {
          const geojson = await fetchJsonAsset([
            { url: '/assets/data/china-cities-full.json.gz', gzip: true },
            { url: '/assets/data/china-cities-full.json' }
          ]);
          const result = processCityGeoJSON(geojson);
          cityOutlines = result.cities;
          fuyangCityOutlines = result.fuyang;
          hefeiCityOutlines = result.hefei;
          hangzhouCityOutlines = result.hangzhou;
          shanghaiYangpuOutlines = result.shanghaiYangpu;
          tongzhouOutlines = result.tongzhou;
          citiesDataLoaded = true;
        } catch (e) {
          console.warn('Failed to load China city boundaries', e);
        }
      }

      async function loadGeoData() {
        updateLoadingBar(15);
        // topojson 库已通过 preload 预加载
        if (!window.topojson) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = '/assets/libs/topojson-client.min.js';
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
        }
        updateLoadingBar(25);
        
        // 优先使用 110m gzip 数据（38KB vs 106KB），更快加载
        try {
          const topo = await fetchJsonAsset([
            { url: '/assets/data/countries-110m.json.gz', gzip: true },
            { url: '/assets/data/countries-110m.json' }
          ]);
          const geojson = topojson.feature(topo, topo.objects.countries);
          const result = processGeoJSON(geojson);
          countryOutlines = result.outlines;
          chinaOutlines = result.china;
          updateLoadingBar(50);
        } catch (e) {
          console.warn('110m failed, trying 50m...', e);
          try {
            const topo = await fetchJsonAsset([
              { url: '/assets/data/countries-50m.json.gz', gzip: true },
              { url: '/assets/data/countries-50m.json' }
            ]);
            const geojson = topojson.feature(topo, topo.objects.countries);
            const result = processGeoJSON(geojson);
            countryOutlines = result.outlines;
            chinaOutlines = result.china;
            updateLoadingBar(50);
          } catch (e2) {
            console.error('Failed to load map data', e2);
          }
        }

        try {
          const geojson = await fetchJsonAsset([
            { url: '/assets/data/china-provinces-full.json.gz', gzip: true },
            { url: '/assets/data/china-provinces-full.json' }
          ]);
          const result = processProvinceGeoJSON(geojson);
          provinceOutlines = result.provinces;
          anhuiOutlines = result.anhui;
          zhejiangOutlines = result.zhejiang;
          shanghaiOutlines = result.shanghai;
          beijingOutlines = result.beijing;
          highlightedCityProvinceOutlines = result.highlighted;
          updateLoadingBar(85);
        } catch (e) {
          console.warn('Failed to load China province boundaries', e);
        }
        // 城市数据延后加载，不阻塞页面显示
      }

      // ===== Drawing helpers =====

      // Draw a 3D/blended polyline; auto-handles front/back depth on sphere
      // opts: { color, lineWidth, frontAlpha, backAlpha, strictSphereDepth }
      // Batched segment collector: splits points into front/back segments without drawing
      function _collectBlendedSegments(points, ctxRef, opts, frontSegsOut, backSegsOut) {
        const t = progress;
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        const { frontAlpha = 1, backAlpha = 0.06, strictSphereDepth = false } = opts;
        const flatMode = !strictSphereDepth && t > 0.35;
        let curFront = [], curBack = [];
        for (let i = 0; i < points.length; i++) {
          const pp = points[i];
          const proj = projectPoint(pp.lat, pp.lon, cx, cy, radius, mapScale, mapCx, mapCy);
          const depth = strictSphereDepth ? proj.sphereFrontness : proj.frontness;
          const isFront = flatMode ? true : (depth > 0);
          const pt = { x: proj.x, y: proj.y };
          if (isFront) {
            curFront.push(pt);
            if (curBack.length > 0) { backSegsOut.push(curBack); curBack = []; }
          } else {
            curBack.push(pt);
            if (curFront.length > 0) { frontSegsOut.push(curFront); curFront = []; }
          }
        }
        if (curFront.length > 0) frontSegsOut.push(curFront);
        if (curBack.length > 0) backSegsOut.push(curBack);
      }

      function drawBlendedLine(points, ctxRef, opts) {
        const t = progress;
        const { color, lineWidth = 1, frontAlpha = 1, backAlpha = 0.06, drawBack = true, strictSphereDepth = false } = opts;

        let frontSegs = [], backSegs = [];
        _collectBlendedSegments(points, ctxRef, opts, frontSegs, backSegs);

        // Back lines (only when sphere is visible)
        if (drawBack && t < 0.6) {
          const ba = backAlpha * (1- t);
          if (ba > 0.005) {
            ctx.strokeStyle = color.replace('ALPHA', ba.toFixed(3));
            ctx.lineWidth = Math.max(0.3, lineWidth * 0.5);
            backSegs.forEach(seg => {
              if (seg.length < 2) return;
              ctx.beginPath();
              ctx.moveTo(seg[0].x, seg[0].y);
              for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i].x, seg[i].y);
              ctx.stroke();
            });
          }
        }

        // Front lines
        const fa = frontAlpha;
        if (fa > 0.005) {
          ctx.strokeStyle = color.replace('ALPHA', fa.toFixed(3));
          ctx.lineWidth = lineWidth;
          frontSegs.forEach(seg => {
            if (seg.length < 2) return;
            ctx.beginPath();
            ctx.moveTo(seg[0].x, seg[0].y);
            for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i].x, seg[i].y);
            ctx.stroke();
          });
        }
      }

      // Draw China outline with bright glow; emphasized as we approach the flat map
      function drawChina(ctxRef) {
        const t = progress;
        const e = transitionEase();
        // Outer glow stronger when flat
        const glowAlpha = lerp(0.25, 0.30, e);
        const glowWidth = lerp(3.5, 4.5, e);
        const innerAlpha = lerp(0.85, 0.65, e);
        const innerWidth = lerp(1.5, 1.5, e);

        for (const outline of chinaOutlines) {
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(80, 180, 255, ALPHA)',
            lineWidth: glowWidth,
            frontAlpha: glowAlpha,
            drawBack: false
          });
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(140, 220, 255, ALPHA)',
            lineWidth: innerWidth,
            frontAlpha: innerAlpha,
            backAlpha: 0.12
          });
        }
      }

      function drawProvinceOutlines(ctxRef) {
        if (progress < 0.24 || provinceOutlines.length === 0) return;
        const appear = smoothRange(0.24, 0.76, progress);
        const baseAlpha = 0.10 * appear;

        for (const outline of provinceOutlines) {
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(166, 218, 255, ALPHA)',
            lineWidth: 0.75,
            frontAlpha: baseAlpha,
            backAlpha: 0,
            drawBack: false
          });
        }
      }

      function drawGlobeProvinceOutlines(ctxRef) {
        if (progress > 0.72 || provinceOutlines.length === 0) return;
        const fade = 1 - smoothRange(0.32, 0.72, progress);
        const flattenBoost = smoothRange(0.18, 0.46, progress);
        const provinceAlpha = 0.2 * fade;
        const highlightAlpha = lerp(0.72, 0.3, flattenBoost) * fade;
        const time = performance.now() * 0.001;
        const pulse = 0.78 + 0.22 * Math.sin(time * 2.1);

        if (provinceAlpha > 0.01) {
          for (const outline of provinceOutlines) {
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(150, 215, 255, ALPHA)',
              lineWidth: 0.65,
              frontAlpha: provinceAlpha,
              backAlpha: 0.025 * fade
            });
          }
        }

        if (highlightAlpha > 0.01) {
          for (const outline of highlightedCityProvinceOutlines) {
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(255, 194, 92, ALPHA)',
              lineWidth: 3.2,
              frontAlpha: 0.18 * fade * pulse,
              backAlpha: 0,
              drawBack: false
            });
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(255, 232, 154, ALPHA)',
              lineWidth: 1.15,
              frontAlpha: highlightAlpha,
              backAlpha: 0,
              drawBack: false
            });
          }
        }
      }

      function drawAnhuiHighlight(ctxRef) {
        if (progress < 0.36) return;
        const travelerCity = getTravelerCity();
        const isInShanghai = isSameCity(travelerCity, shanghaiYangpuCity);
        const isInZhejiang = isSameCity(travelerCity, hangzhouCity);
        const isInBeijing = isSameCity(travelerCity, beijingTongzhouCity);
        let activeOutlines, appear;
        if (isInBeijing) {
          activeOutlines = beijingOutlines;
          appear = smoothRange(4.08, 4.86, progress);
        } else if (isInShanghai) {
          activeOutlines = shanghaiOutlines;
          appear = smoothRange(3.08, 3.86, progress);
        } else if (isInZhejiang) {
          activeOutlines = zhejiangOutlines;
          appear = smoothRange(2.08, 2.86, progress);
        } else {
          activeOutlines = anhuiOutlines;
          appear = smoothRange(0.36, 0.82, progress);
        }
        const time = performance.now() * 0.001;
        const pulse = 0.72 + 0.28 * Math.sin(time * 2.2);

        const drawProvinceHighlight = (outlines, appear) => {
          if (appear < 0.01 || outlines.length === 0) return;
          for (const outline of outlines) {
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(255, 190, 96, ALPHA)',
              lineWidth: 7.5,
              frontAlpha: 0.18 * appear * pulse,
              backAlpha: 0,
              drawBack: false
            });
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(255, 222, 146, ALPHA)',
              lineWidth: 2.1,
              frontAlpha: 0.92 * appear,
              backAlpha: 0,
              drawBack: false
            });
            drawBlendedLine(outline, ctxRef, {
              color: 'rgba(255, 250, 226, ALPHA)',
              lineWidth: 0.75,
              frontAlpha: 0.86 * appear,
              backAlpha: 0,
              drawBack: false
            });
          }
        }

        drawProvinceHighlight(activeOutlines, appear);
      }

      function drawCityOutlines(ctxRef) {
        if (progress < 0.38 || cityOutlines.length === 0) return;
        const appear = smoothRange(0.38, 0.82, progress);
        const baseAlpha = 0.38 * appear;

        for (const outline of cityOutlines) {
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(150, 210, 245, ALPHA)',
            lineWidth: 1.2,
            frontAlpha: baseAlpha,
            backAlpha: 0,
            drawBack: false
          });
        }
      }

      function drawFuyangCityHighlight(ctxRef) {
        // Only highlight the city where the traveler currently is.
        if (progress < 0.42) return;
        const travelerCity = getTravelerCity();
        let activeOutlines = fuyangCityOutlines;
        if (isSameCity(travelerCity, hefeiCity)) activeOutlines = hefeiCityOutlines;
        if (isSameCity(travelerCity, hangzhouCity)) activeOutlines = hangzhouCityOutlines;
        if (isSameCity(travelerCity, shanghaiYangpuCity)) activeOutlines = shanghaiYangpuOutlines;
        if (isSameCity(travelerCity, beijingTongzhouCity)) activeOutlines = tongzhouOutlines;
        if (activeOutlines.length === 0) return;

        const appear = smoothRange(0.42, 0.88, progress);
        if (appear < 0.01) return;
        const time = performance.now() * 0.001;
        const pulse = 0.72 + 0.28 * Math.sin(time * 2.4);

        for (const outline of activeOutlines) {
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(255, 160, 60, ALPHA)',
            lineWidth: 6.0,
            frontAlpha: 0.16 * appear * pulse,
            backAlpha: 0,
            drawBack: false
          });
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(255, 200, 110, ALPHA)',
            lineWidth: 1.6,
            frontAlpha: 0.85 * appear,
            backAlpha: 0,
            drawBack: false
          });
          drawBlendedLine(outline, ctxRef, {
            color: 'rgba(255, 240, 200, ALPHA)',
            lineWidth: 0.6,
            frontAlpha: 0.80 * appear,
            backAlpha: 0,
            drawBack: false
          });
        }
      }

      // ===== Pixel Castle Icon =====
      // Draws a tiny 8x10 pixel-art castle icon at (x, y) using filled rects
      // Pixel size = ps, alpha multiplier = vis
      function drawCastleIcon(x, y, ps, vis) {
        const a = vis;
        // Color palette
        const wall   = `rgba(160, 180, 210, ${a.toFixed(3)})`;
        const tower  = `rgba(120, 145, 185, ${a.toFixed(3)})`;
        const roof   = `rgba(255, 200, 120, ${a.toFixed(3)})`;
        const window = `rgba(255, 210, 140, ${(a * 0.8).toFixed(3)})`;
        const gate   = `rgba(60, 50, 40, ${(a * 0.9).toFixed(3)})`;
        const flag   = `rgba(255, 100, 80, ${a.toFixed(3)})`;

        ctx.save();
        ctx.imageSmoothingEnabled = false;

        // Left tower (2w x 5h)
        ctx.fillStyle = tower;
        ctx.fillRect(x - 4*ps, y - 9*ps, 2*ps, 5*ps);
        ctx.fillStyle = roof;
        ctx.fillRect(x - 5*ps, y - 10*ps, 4*ps, 1*ps);
        ctx.fillStyle = flag;
        ctx.fillRect(x - 4*ps, y - 12*ps, 1*ps, 2*ps);

        // Right tower (2w x 5h)
        ctx.fillStyle = tower;
        ctx.fillRect(x + 2*ps, y - 9*ps, 2*ps, 5*ps);
        ctx.fillStyle = roof;
        ctx.fillRect(x + 1*ps, y - 10*ps, 4*ps, 1*ps);
        ctx.fillStyle = flag;
        ctx.fillRect(x + 3*ps, y - 12*ps, 1*ps, 2*ps);

        // Main wall (4w x 3h)
        ctx.fillStyle = wall;
        ctx.fillRect(x - 2*ps, y - 7*ps, 4*ps, 3*ps);

        // Battlement tops on wall (3 blocks)
        ctx.fillStyle = wall;
        ctx.fillRect(x - 2*ps, y - 8*ps, 1*ps, 1*ps);
        ctx.fillRect(x,         y - 8*ps, 1*ps, 1*ps);
        ctx.fillRect(x + 2*ps,  y - 8*ps, 1*ps, 1*ps);

        // Windows (center tower, 2 tiny windows)
        ctx.fillStyle = window;
        ctx.fillRect(x - 1*ps, y - 6*ps, 1*ps, 1*ps);
        ctx.fillRect(x + 1*ps, y - 6*ps, 1*ps, 1*ps);

        // Tower windows (left & right)
        ctx.fillStyle = window;
        ctx.fillRect(x - 4*ps, y - 8*ps, 1*ps, 1*ps);
        ctx.fillRect(x + 2*ps, y - 8*ps, 1*ps, 1*ps);

        // Gate arch (2w x 2h)
        ctx.fillStyle = gate;
        ctx.fillRect(x - 1*ps, y - 4*ps, 2*ps, 2*ps);

        // Ground shadow
        ctx.fillStyle = `rgba(0, 0, 0, ${(a * 0.2).toFixed(3)})`;
        ctx.fillRect(x - 5*ps, y, 10*ps, 1*ps);

        ctx.restore();
      }

      // Draw castle markers for each city on the flat map (page 2)
      function drawCityCastles(ctxRef) {
        const t = progress;
        if (t < 0.42) return;
        const appear = smoothRange(0.42, 0.88, t);
        if (appear < 0.01) return;
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        const time = performance.now() * 0.001;

        const ps = 3.0; // pixel size for castle
        const travelerCity = getTravelerCity();

        for (const city of castleCities) {
          const proj = projectPoint(city.lat, city.lon, cx, cy, radius, mapScale, mapCx, mapCy);
          if (proj.frontness <= 0.05) continue;
          const offset = city.iconOffset || { x: 0, y: 0 };
          const px = proj.x + offset.x;
          const py = proj.y + offset.y;
          const vis = appear * proj.frontness;
          if (vis < 0.05) continue;

          // Gentle bob animation
          const bob = Math.sin(time * 2.0 + city.lat * 10) * 1.5 * vis;
          const isActiveCity = isSameCity(city, travelerCity);

          // Small glow under castle
          if (isActiveCity) {
            const glowR = 14;
            const grd = ctx.createRadialGradient(px, py + bob, 0, px, py + bob, glowR);
            grd.addColorStop(0, `rgba(120, 180, 255, ${(0.25 * vis).toFixed(3)})`);
            grd.addColorStop(1, 'rgba(120, 180, 255, 0)');
            ctx.beginPath();
            ctx.arc(px, py + bob, glowR, 0, Math.PI * 2);
            ctx.fillStyle = grd;
            ctx.fill();
          }

          // Draw castle icon
          drawCastleIcon(px, py + bob, ps, vis);

        }
      }

      // Draw page-1 highlight cities. Fade out as progress increases.
      function drawCityPoints(ctxRef) {
        const t = progress;
        if (t > 0.4) return; // hidden once transitioning to map
        const fade = 1 - clamp(t / 0.4, 0, 1);
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        const time = performance.now() * 0.001;

        for (const city of highlightCities) {
          const proj = projectPoint(city.lat, city.lon, cx, cy, radius, mapScale, mapCx, mapCy);
          if (proj.frontness <= 0) continue;
          const p = { x: proj.x, y: proj.y };
          const vis = proj.frontness * fade;
          const pulse = 0.6 + 0.4 * Math.sin(time * 2.5 + city.lat);

          if (vis > 0.05) {
            const dx = city.dir.dx;
            const dy = city.dir.dy;
            const len = Math.hypot(dx, dy) || 1;
            const startGap = 6;
            const sx = p.x + (dx / len) * startGap;
            const sy = p.y + (dy / len) * startGap;
            const tailLen = dx >= 0 ? 95 : -95;
            const bx = p.x + dx;
            const by = p.y + dy;
            const ex = bx + tailLen;
            const ey = by;

            ctx.strokeStyle = `rgba(255, 210, 140, ${(0.7 * vis).toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(bx, by);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(bx, by, 1.6, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 230, 180, ${(0.9 * vis).toFixed(3)})`;
            ctx.fill();

            const labelPadX = 8;
            const labelY = ey - 8;
            const align = dx >= 0 ? 'left' : 'right';
            const tx = dx >= 0 ? ex - tailLen + labelPadX : ex - tailLen - labelPadX;
            ctx.font = canvasFont(600, 16);
            ctx.textAlign = align;
            ctx.textBaseline = 'alphabetic';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
            ctx.shadowBlur = 8;
            ctx.fillStyle = `rgba(255, 240, 210, ${(0.95 * vis).toFixed(3)})`;
            ctx.fillText(getCityLabel(city), tx, labelY);
            ctx.shadowBlur = 0;
          }

          const glowRadius = 8 * pulse;
          const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowRadius);
          gradient.addColorStop(0, `rgba(255, 200, 80, ${(0.9 * fade).toFixed(3)})`);
          gradient.addColorStop(0.3, `rgba(255, 160, 50, ${(0.5 * fade).toFixed(3)})`);
          gradient.addColorStop(0.7, `rgba(255, 120, 30, ${(0.15 * fade).toFixed(3)})`);
          gradient.addColorStop(1, 'rgba(255, 100, 20, 0)');
          ctx.beginPath();
          ctx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2);
          ctx.fillStyle = gradient;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 240, 200, ${(0.95 * fade).toFixed(3)})`;
          ctx.fill();

          const ringRadius = 5 + 4 * pulse;
          ctx.beginPath();
          ctx.arc(p.x, p.y, ringRadius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 180, 60, ${(0.4 * pulse * fade).toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      function getJourneyProgress() {
        if (transitionDirection !== 0 && Math.min(travelFromPage, travelToPage) === 0) return 0;
        const segmentStart = getJourneySegmentStart();
        const forwardProgress = smoothRange(segmentStart + 0.02, segmentStart + 0.86, progress);
        return transitionDirection < 0 ? 1 - forwardProgress : forwardProgress;
      }

      function getJourneySegmentStart() {
        if (transitionDirection !== 0) return Math.min(travelFromPage, travelToPage);
        return currentPage >= 5 || progress > 4.001 ? 4
             : currentPage >= 4 || progress > 3.001 ? 3
             : currentPage >= 3 || progress > 2.001 ? 2 : 1;
      }

      function getActiveRouteCities() {
        if (transitionDirection !== 0 && Math.min(travelFromPage, travelToPage) === 0) {
          return journeyRoutes[0];
        }
        const segmentStart = getJourneySegmentStart();
        const routeIndex = segmentStart >= 4 ? 3 : segmentStart >= 3 ? 2 : segmentStart >= 2 ? 1 : 0;
        const route = journeyRoutes[routeIndex];
        if (transitionDirection < 0) return [route[1], route[0]];
        return route;
      }

      function getBaseFlatPoint(city, mapScale, mapCx, mapCy) {
        return {
          x: mapCx + (city.lon - CHINA_CENTER_LON) * mapScale,
          y: mapCy - (city.lat - CHINA_CENTER_LAT) * mapScale
        };
      }

      function getBaseRoutePoint(mapScale, mapCx, mapCy, amount) {
        const points = getActiveRouteCities().map(city => getBaseFlatPoint(city, mapScale, mapCx, mapCy));
        return getRoutePoint(points, amount);
      }

      function getRouteScreenPoints(ctxRef) {
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        return getActiveRouteCities().map(city => {
          const proj = projectPoint(city.lat, city.lon, cx, cy, radius, mapScale, mapCx, mapCy);
          return { x: proj.x, y: proj.y, frontness: proj.frontness, city };
        });
      }

      function getRoutePoint(points, amount) {
        const start = points[0];
        const end = points[1];
        const midX = (start.x + end.x) / 2;
        const midY = (start.y + end.y) / 2 - 28;
        const inv = 1 - amount;
        return {
          x: inv * inv * start.x + 2 * inv * amount * midX + amount * amount * end.x,
          y: inv * inv * start.y + 2 * inv * amount * midY + amount * amount * end.y
        };
      }

      // Draw a single route segment with given opacity and progress
      function drawRouteSegment(ctxRef, route, alpha, drawActiveTrail, routeProgress) {
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        const points = route.map(city => {
          const proj = projectPoint(city.lat, city.lon, cx, cy, radius, mapScale, mapCx, mapCy);
          return { x: proj.x, y: proj.y, frontness: proj.frontness, city };
        });
        if (points.some(point => point.frontness <= 0.05)) return;
        if (alpha < 0.02) return;

        const steps = 42;
        const routePts = [];
        for (let i = 0; i <= steps; i++) {
          routePts.push(getRoutePoint(points, i / steps));
        }

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Glow line
        ctx.shadowColor = `rgba(255, 180, 80, ${(0.45 * alpha).toFixed(3)})`;
        ctx.shadowBlur = 14;
        ctx.strokeStyle = `rgba(255, 190, 96, ${(0.22 * alpha).toFixed(3)})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(routePts[0].x, routePts[0].y);
        for (let i = 1; i < routePts.length; i++) ctx.lineTo(routePts[i].x, routePts[i].y);
        ctx.stroke();

        // Dashed line
        ctx.shadowBlur = 0;
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = -performance.now() * 0.025;
        ctx.strokeStyle = `rgba(255, 236, 180, ${(0.7 * alpha).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(routePts[0].x, routePts[0].y);
        for (let i = 1; i < routePts.length; i++) ctx.lineTo(routePts[i].x, routePts[i].y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Active trail (traveled portion)
        if (drawActiveTrail && routeProgress !== undefined) {
          const activeSteps = Math.max(1, Math.floor(routeProgress * steps));
          ctx.shadowColor = `rgba(255, 230, 150, ${(0.55 * alpha).toFixed(3)})`;
          ctx.shadowBlur = 10;
          ctx.strokeStyle = `rgba(255, 245, 205, ${(0.95 * alpha).toFixed(3)})`;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(routePts[0].x, routePts[0].y);
          for (let i = 1; i <= activeSteps; i++) ctx.lineTo(routePts[i].x, routePts[i].y);
          ctx.stroke();
        }

        // City dots
        const travelerCity = getTravelerCity();
        for (const point of points) {
          const cityAlpha = alpha * 1;
          if (cityAlpha < 0.02) continue;
          const isActiveCity = isSameCity(point.city, travelerCity);
          ctx.shadowBlur = isActiveCity ? 8 : 0;
          ctx.beginPath();
          ctx.arc(point.x, point.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 240, 205, ${(cityAlpha * (isActiveCity ? 1 : 0.5)).toFixed(3)})`;
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        ctx.restore();
      }

      function drawJourneyRoute(ctxRef) {
        if (isReturningToGlobe) return;
        if (progress < 0.92) return;
        const routeProgress = getJourneyProgress();
        const segmentStart = getJourneySegmentStart();
        const appear = smoothRange(segmentStart - 0.08, segmentStart + 0.12, progress);
        if (appear < 0.01) return;

        // Fade out after reaching destination
        // routeProgress reaches 1.0 when progress ≈ segmentStart + 0.86
        // Fade over ~0.35 progress units after arrival
        const arriveProgress = segmentStart + 0.86;
        const fadeOut = 1 - smoothRange(arriveProgress, arriveProgress + 0.35, progress);
        const alpha = appear * fadeOut;
        if (alpha < 0.02) return;

        // Draw current active route segment (fading out after arrival)
        const activeRouteIndex = segmentStart >= 4 ? 3 : segmentStart >= 3 ? 2 : segmentStart >= 2 ? 1 : 0;
        const activeRoute = journeyRoutes[activeRouteIndex];
        drawRouteSegment(ctxRef, activeRoute, alpha, true, routeProgress);
      }

      function wrapCanvasText(text, maxWidth) {
        const lines = [];
        let line = '';
        // Iterate character-by-character to support CJK text (no spaces between words)
        for (const char of text) {
          const testLine = line + char;
          if (ctx.measureText(testLine).width > maxWidth && line) {
            lines.push(line);
            line = char;
          } else {
            line = testLine;
          }
        }
        if (line) lines.push(line);
        return lines;
      }

      // Draw the current traveler city. Fades in with progress.
      function drawFocusCity(ctxRef) {
        if (isReturningToGlobe) return;
        const t = progress;
        if (t < 0.36) return;
        const appear = smoothRange(0.36, 0.82, t);
        if (appear < 0.01) return;
        const { cx, cy, radius, mapScale, mapCx, mapCy } = ctxRef;
        const travelerCity = getTravelerCity();
        const proj = projectPoint(travelerCity.lat, travelerCity.lon, cx, cy, radius, mapScale, mapCx, mapCy);
        const p = { x: proj.x, y: proj.y };
        const time = performance.now() * 0.001;
        const pulse = 0.6 + 0.4 * Math.sin(time * 2.0);

        // Expanding ripple rings
        for (let i = 0; i < 3; i++) {
          const phase = (time * 0.6 + i / 3) % 1;
          const ringR = lerp(6, 60, phase);
          const ringA = (1 - phase) * 0.5 * appear;
          if (ringA <= 0.01) continue;
          ctx.beginPath();
          ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 200, 120, ${ringA.toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        // Big glow
        const glowR = 32 * (0.85 + 0.15 * pulse) * appear;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
        grad.addColorStop(0, `rgba(255, 220, 130, ${(0.9 * appear).toFixed(3)})`);
        grad.addColorStop(0.25, `rgba(255, 180, 80, ${(0.5 * appear).toFixed(3)})`);
        grad.addColorStop(0.6, `rgba(255, 140, 50, ${(0.15 * appear).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 100, 30, 0)');
        ctx.beginPath();
        ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        // Core dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 245, 220, ${appear.toFixed(3)})`;
        ctx.fill();


      }

      

      // Draw animated pixel NPC sprite at Fuyang on page 2
      function drawHighlightCityIcons(ctxRef) {
        if (isReturningToGlobe) return;
        const t = progress;
        if (t < 0.36) return;
        const appear = smoothRange(0.36, 0.82, t);
        if (appear < 0.01) return;
        if (!npcReady) return;
        const time = performance.now() * 0.001;

        const routeScreenPoints = getRouteScreenPoints(ctxRef);
        if (routeScreenPoints.some(point => point.frontness <= 0)) return;

        const routeProgress = getJourneyProgress();
        const isCityRouteTransition = transitionDirection !== 0 && Math.min(travelFromPage, travelToPage) >= 1;
        const routeActive = isCityRouteTransition && progress > 1.02 && routeProgress > 0.005 && routeProgress < 0.995;
        const p = getRoutePoint(routeScreenPoints, routeProgress);
        const px = p.x;
        const py = p.y;
        const vis = appear * Math.min(routeScreenPoints[0].frontness, routeScreenPoints[1].frontness);
        if (vis < 0.05) return;

        // Walk animation timing
        walkTimer += routeActive ? 1 : 0;
        if (walkTimer >= 9) {
          walkTimer = 0;
          walkIndex = (walkIndex + 1) % WALK_FRAMES.length;
        }
        const frame = routeActive ? WALK_FRAMES[walkIndex] : 1;

        // Direction: face along the route while moving, front-facing when stopped.
        const npcRouteCities = getActiveRouteCities();
        const routeGoesLeft = npcRouteCities[1].lon < npcRouteCities[0].lon;
        const dirRow = routeActive ? (routeGoesLeft ? 1 : 2) : 0;

        // Source coordinates in sprite sheet
        const sx = CHAR_BASE_X + frame * FRAME_W;
        const sy = CHAR_BASE_Y + dirRow * FRAME_H;

        // Draw scale (16x16 -> 48x48 for visibility)
        const drawScale = 3.0;
        const drawW = FRAME_W * drawScale;
        const drawH = FRAME_H * drawScale;

        // Bob animation
        const bobY = Math.sin(time * 2.8) * 2.5 * vis;

        // Dialog alpha animation
        npcDialogAlpha += (npcDialogTargetAlpha - npcDialogAlpha) * 0.12;

        ctx.save();
        ctx.globalAlpha = vis;

        // Glow under NPC
        const glowR = 24;
        const grd = ctx.createRadialGradient(px, py, 0, px, py, glowR);
        grd.addColorStop(0, 'rgba(255, 200, 100, 0.35)');
        grd.addColorStop(0.5, 'rgba(255, 160, 60, 0.12)');
        grd.addColorStop(1, 'rgba(255, 120, 30, 0)');
        ctx.beginPath();
        ctx.arc(px, py, glowR, 0, Math.PI * 2);
        ctx.fillStyle = grd;
        ctx.fill();

        // Disable smoothing for pixel-perfect rendering
        const prevSmoothing = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = false;

        // Draw the sprite frame
        ctx.drawImage(
          npcImg,
          sx, sy, FRAME_W, FRAME_H,
          px - drawW / 2, py - drawH + bobY, drawW, drawH
        );

        // Restore smoothing
        ctx.imageSmoothingEnabled = prevSmoothing;

        // Draw city logo above NPC head for pages 2-5
        const currentPageCity = places[visualPage - 1];
        if (currentPageCity && currentPageCity.logo && cityLogosReady) {
          const logoImg = cityLogoImages[currentPageCity.logo];
          if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
            const baseLogoSize = 24;
            const baseLogoX = px - baseLogoSize / 2;
            const baseLogoY = py - drawH + bobY - baseLogoSize - 4;
            const baseLogoCx = baseLogoX + baseLogoSize / 2;
            const baseLogoCy = baseLogoY + baseLogoSize / 2;

            // Hover detection
            const hoverDist = Math.hypot(lastMouseX - baseLogoCx, lastMouseY - baseLogoCy);
            isLogoHovered = hoverDist < baseLogoSize / 2 + 6;

            // Smooth hover animation
            logoHoverProgress += ((isLogoHovered ? 1 : 0) - logoHoverProgress) * 0.12;
            const hoverScale = 1 + logoHoverProgress * 0.8;
            const logoSize = baseLogoSize * hoverScale;

            const logoCx = baseLogoCx;
            const logoCy = baseLogoCy;
            const logoX = logoCx - logoSize / 2;
            const logoY = logoCy - logoSize / 2;

            ctx.save();
            ctx.beginPath();
            ctx.arc(logoCx, logoCy, logoSize / 2, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            // White background for transparent logos (hfut, zju)
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
            ctx.restore();
            // Logo border ring
            ctx.beginPath();
            ctx.arc(logoCx, logoCy, logoSize / 2 + 1.5, 0, Math.PI * 2);
            const borderAlpha = (0.6 + logoHoverProgress * 0.4) * vis;
            ctx.strokeStyle = `rgba(255, 220, 150, ${borderAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.5 + logoHoverProgress * 1;
            ctx.stroke();
            // Glow effect on hover
            if (logoHoverProgress > 0.01) {
              const glowR = logoSize / 2 + 8 * logoHoverProgress;
              const glowGrad = ctx.createRadialGradient(logoCx, logoCy, logoSize / 2, logoCx, logoCy, glowR);
              glowGrad.addColorStop(0, `rgba(255, 220, 150, ${(0.25 * logoHoverProgress * vis).toFixed(3)})`);
              glowGrad.addColorStop(1, 'rgba(255, 220, 150, 0)');
              ctx.beginPath();
              ctx.arc(logoCx, logoCy, glowR, 0, Math.PI * 2);
              ctx.fillStyle = glowGrad;
              ctx.fill();
            }
          }
        }

        if (visualPage >= 1 && visualPage <= 5 || routeActive) {
          ctx.restore();
          return;
        }

        // ===== Speech Bubble (Chat Bubble Shape) =====
        const questionFontSize = 14;
        const answerFontSize = 13;
        const lineHeight = 17;
        const paddingX = 18;
        const paddingY = 14;
        const minBubbleW = 70;
        const maxBubbleW = Math.min(width - 32, 420);
        const textMaxW = maxBubbleW - paddingX * 2;
        let questionLines = [];
        let answerLines = [];
        let bubbleW = minBubbleW;
        let bubbleH = questionFontSize + paddingY * 2;
        const activeDialogMessages = getActiveDialogMessages();

        if (npcDialogIndex >= 0 && npcDialogIndex < activeDialogMessages.length) {
          const dialog = activeDialogMessages[npcDialogIndex];
          ctx.font = canvasFont(600, questionFontSize);
          questionLines = wrapCanvasText(`Q: ${dialog.q}`, textMaxW);
          const widestQuestion = questionLines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
          ctx.font = canvasFont(600, answerFontSize);
          answerLines = wrapCanvasText(`A: ${dialog.bubbleA}`, textMaxW);
          const widestAnswer = answerLines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
          bubbleW = Math.min(maxBubbleW, Math.max(minBubbleW, widestQuestion, widestAnswer) + paddingX * 2);
          bubbleH = paddingY * 2 + questionLines.length * lineHeight + 7 + answerLines.length * lineHeight;
        }
        const cornerRadius = 12;

        // Bubble position
        const bubbleX = clamp(px - bubbleW / 2, 16, width - bubbleW - 16);
        const bubbleY = py - drawH + bobY - bubbleH - 16;

        // Bubble bob
        const bubbleBob = Math.sin(time * 2.0) * 2;
        const by = bubbleY + bubbleBob;

        // ===== Draw chat bubble shape =====
        // A rounded rectangle bubble with a triangular tail pointing down
        const tailWidth = 12;
        const tailHeight = 10;

        ctx.save();
        ctx.beginPath();

        // Rounded rectangle (top-left, top-right, bottom-right, bottom-left corners)
        const bx = bubbleX;
        const bBottom = by + bubbleH;
        // Top-left corner
        ctx.moveTo(bx + cornerRadius, by);
        ctx.lineTo(bx + bubbleW - cornerRadius, by);
        ctx.arcTo(bx + bubbleW, by, bx + bubbleW, by + cornerRadius, cornerRadius);
        // Top-right corner
        ctx.lineTo(bx + bubbleW, bBottom - cornerRadius);
        ctx.arcTo(bx + bubbleW, bBottom, bx + bubbleW - cornerRadius, bBottom, cornerRadius);
        // Bottom-right to tail start
        ctx.lineTo(px + tailWidth / 2, bBottom);
        // Tail triangle (pointing down to NPC)
        ctx.lineTo(px, bBottom + tailHeight);
        ctx.lineTo(px - tailWidth / 2, bBottom);
        // Bottom-left corner
        ctx.lineTo(bx + cornerRadius, bBottom);
        ctx.arcTo(bx, bBottom, bx, bBottom - cornerRadius, cornerRadius);
        // Left side
        ctx.lineTo(bx, by + cornerRadius);
        ctx.arcTo(bx, by, bx + cornerRadius, by, cornerRadius);

        ctx.closePath();
        ctx.fillStyle = 'rgba(8, 14, 32, 0.82)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(180, 210, 240, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.restore();

        // ===== Draw bubble text =====
        if (npcDialogIndex >= 0 && npcDialogIndex < activeDialogMessages.length) {
          const textAlpha = Math.min(1, npcDialogAlpha);
          let textY = by + paddingY + lineHeight * 0.5;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 4;
          ctx.font = canvasFont(600, questionFontSize);
          ctx.fillStyle = `rgba(255, 224, 160, ${textAlpha.toFixed(3)})`;
          for (const line of questionLines) {
            ctx.fillText(line, bubbleX + paddingX, textY);
            textY += lineHeight;
          }
          textY += 7;
          ctx.font = canvasFont(600, answerFontSize);
          ctx.fillStyle = `rgba(255, 240, 210, ${(0.88 * textAlpha).toFixed(3)})`;
          for (const line of answerLines) {
            ctx.fillText(line, bubbleX + paddingX, textY);
            textY += lineHeight;
          }
          ctx.shadowBlur = 0;
        } else if (npcDialogIndex < 0) {
          // Blank bubble: animated dots
          const dotR = 3;
          const dotSpacing = 10;
          const bubbleCx = bubbleX + bubbleW / 2;
          const bubbleCy = by + bubbleH / 2;
          const dotsStartX = bubbleCx - 1 * dotSpacing;
          const dotBaseY = bubbleCy;
          for (let i = 0; i < 3; i++) {
            const dotPhase = Math.sin(time * 3.0 + i * 0.8);
            const dotAlpha = 0.25 + 0.45 * (0.5 + 0.5 * dotPhase);
            const dotOffY = dotPhase * 2.5;
            ctx.beginPath();
            ctx.arc(dotsStartX + i * dotSpacing, dotBaseY + dotOffY, dotR, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(180, 210, 240, ${dotAlpha.toFixed(3)})`;
            ctx.fill();
          }
        }

        // Click hint (subtle pulse around NPC)
        const hintPulse = 0.5 + 0.5 * Math.sin(time * 2.5);
        ctx.beginPath();
        ctx.arc(px, py - drawH / 2 + bobY, drawW / 2 + 8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 210, 140, ${(0.15 * hintPulse).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.restore();
      }

      // Optional sphere glow + outline (only when sphere is visible)
      function drawGlobeChrome(cx, cy, radius) {
        const t = progress;
        if (t > 0.5) return;
        const alpha = 1 - clamp(t / 0.7, 0, 1);
        // Soft outer glow
        const gradient = ctx.createRadialGradient(cx, cy, radius * 0.8, cx, cy, radius * 1.5);
        gradient.addColorStop(0, `rgba(100, 140, 200, ${(0.04 * alpha).toFixed(3)})`);
        gradient.addColorStop(1, 'rgba(100, 140, 200, 0)');
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        // Rim
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(200, 210, 220, ${(0.15 * alpha).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // ===== Main draw loop =====
      function computeViewParams() {
        const minDim = Math.min(width, height);
        const radius = minDim * GLOBE_RADIUS_RATIO;
        // Sphere center (page 1)
        const sphereCx = width * 0.58;
        const sphereCy = height * 0.5;
        // Flat-map center (page 2): shifted right to avoid overlapping left UI
        const baseFlatCx = width * 0.54;
        const baseFlatCy = height * 0.5;

        // Camera follows the blend
        const e = transitionEase();
        const cx = lerp(sphereCx, baseFlatCx, e);
        const cy = lerp(sphereCy, baseFlatCy, e);

        // Flat-map scale: zoom into Beijing–Shanghai–Anhui–Zhejiang region
        const CHINA_LON_SPAN = CHINA_BOUNDS.maxLon - CHINA_BOUNDS.minLon;
        const CHINA_LAT_SPAN = CHINA_BOUNDS.maxLat - CHINA_BOUNDS.minLat;
        const fitW = (width * 0.82) / CHINA_LON_SPAN;
        const fitH = (height * 0.88) / CHINA_LAT_SPAN;
        const mapScale = Math.min(fitW, fitH);

        let mapCx = baseFlatCx;
        let mapCy = baseFlatCy;
        if (isReturningToGlobe) {
          const t = clamp(progress, 0, 1);
          const beijingPoint = getBaseFlatPoint(beijingTongzhouCity, mapScale, baseFlatCx, baseFlatCy);
          const follow = transitionEase();
          mapCx += (baseFlatCx - beijingPoint.x) * follow * t;
          mapCy += (baseFlatCy - beijingPoint.y) * follow * t;
        } else if (progress > 1) {
          const routeProgress = getJourneyProgress();
          const traveler = getBaseRoutePoint(mapScale, baseFlatCx, baseFlatCy, routeProgress);
          const follow = smoothRange(1.0, 1.12, progress);
          // Camera follows the traveler character so it stays fixed on screen
          mapCx += (baseFlatCx - traveler.x) * follow;
          mapCy += (baseFlatCy - traveler.y) * follow;
        }

        return { cx, cy, radius, mapScale, mapCx, mapCy };
      }

      function draw() {
        const now = performance.now();
        const dt = Math.min(48, now - lastFrameTime) / 1000;
        lastFrameTime = now;

        // Pause rendering when page is hidden to save CPU/GPU
        if (document.hidden) {
          return; // Stop rAF loop; visibilitychange listener will resume
        }

        // Frame-rate independent damping toward the current page target.
        const activeDamping = isReturningToGlobe
          ? RETURN_GLOBE_DAMPING
          : (currentPage >= 2 || progress > 1.001) ? JOURNEY_PROGRESS_DAMPING : PROGRESS_DAMPING;
        const progressBlend = 1 - Math.exp(-activeDamping * dt);
        progress += (targetProgress - progress) * progressBlend;
        if (Math.abs(progress - targetProgress) < 0.002) progress = targetProgress;

        if (transitionDirection < 0) {
          if (currentPage === 0 && progress < 0.18 && visualPage !== 0) {
            visualPage = 0;
            updatePageUI();
          } else if (currentPage === 1 && progress < 1.72 && visualPage !== 1) {
            visualPage = 1;
            updatePageUI();
          } else if (currentPage === 2 && progress < 2.72 && visualPage !== 2) {
            visualPage = 2;
            updatePageUI();
          } else if (currentPage === 3 && progress < 3.72 && visualPage !== 3) {
            visualPage = 3;
          } else if (currentPage === 4 && progress < 4.72 && visualPage !== 4) {
            visualPage = 4;
            updatePageUI();
          }
        } else if (transitionDirection > 0) {
          if (currentPage === 1 && progress > 0.28 && visualPage !== 1) {
            visualPage = 1;
            updatePageUI();
          } else if (currentPage === 2 && progress > 1.18 && visualPage !== 2) {
            visualPage = 2;
            updatePageUI();
         } else if (currentPage === 3 && progress > 2.18 && visualPage !== 3) {
            visualPage = 3;
            updatePageUI();
          } else if (currentPage === 4 && progress > 3.18 && visualPage !== 4) {
            visualPage = 4;
          } else if (currentPage === 5 && progress > 4.18 && visualPage !== 5) {
            visualPage = 5;
            updatePageUI();
          }
       }
        if (progress === targetProgress) {
          transitionDirection = 0;
          isReturningToGlobe = false;
        }

        const actualProgress = progress;
        if (isReturningToGlobe) {
          progress = clamp(actualProgress / Math.max(1, travelFromPage || 1), 0, 1);
        }

        ctx.clearRect(0, 0, width, height);

        // Stars: fade out completely on the map page
        const starAlpha = 1 - smoothRange(0.1, 0.7, progress);
        drawStars(starAlpha);

        const view = computeViewParams();

        drawGlobeChrome(view.cx, view.cy, view.radius);

        // Grid lines: visible on sphere, fade out quickly before flat map
        const gridAlpha = 1 - smoothRange(0.02, 0.15, progress);
        if (gridAlpha > 0.01) {
          const baseAlpha = 0.18 * gridAlpha;
          const gridColor = 'rgba(180, 195, 220, ALPHA)';
          const gridLineWidth = 0.5;
          const gridBackAlpha = 0.04 * gridAlpha;
          // Batch front/back segments across all grid lines to reduce beginPath/stroke calls
          const allGridFrontSegs = [];
          const allGridBackSegs = [];
          for (let i = 0; i < LAT_LINES; i++) {
            const pts = getLatLine(i, LAT_LINES);
            _collectBlendedSegments(pts, view, { frontAlpha: baseAlpha, backAlpha: gridBackAlpha }, allGridFrontSegs, allGridBackSegs);
          }
          for (let i = 0; i < LON_LINES; i++) {
            const pts = getLonLine(i, LON_LINES);
            _collectBlendedSegments(pts, view, { frontAlpha: baseAlpha, backAlpha: gridBackAlpha }, allGridFrontSegs, allGridBackSegs);
          }
          // Draw back segments in one batch
          if (gridBackAlpha > 0.005 && progress < 0.6) {
            const ba = gridBackAlpha * (1 - progress);
            if (ba > 0.005) {
              ctx.strokeStyle = gridColor.replace('ALPHA', ba.toFixed(3));
              ctx.lineWidth = Math.max(0.3, gridLineWidth * 0.5);
              ctx.beginPath();
              for (const seg of allGridBackSegs) {
                if (seg.length < 2) continue;
                ctx.moveTo(seg[0].x, seg[0].y);
                for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i].x, seg[i].y);
              }
              ctx.stroke();
            }
          }
          // Draw front segments in one batch
          if (baseAlpha > 0.005) {
            ctx.strokeStyle = gridColor.replace('ALPHA', baseAlpha.toFixed(3));
            ctx.lineWidth = gridLineWidth;
            ctx.beginPath();
            for (const seg of allGridFrontSegs) {
              if (seg.length < 2) continue;
              ctx.moveTo(seg[0].x, seg[0].y);
              for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i].x, seg[i].y);
            }
            ctx.stroke();
          }
        }

        // Other countries: fade during transition, subtle on flat map
        const otherAlphaSphere = (1 - smoothRange(0.18, 0.74, progress)) * 0.5;
        const otherAlphaFlat = smoothRange(0.5, 0.85, progress) * 0.06;
        const otherAlpha = otherAlphaSphere + otherAlphaFlat;
        if (otherAlpha > 0.01) {
          const otherFrontSegs = [];
          const strictDepth = progress < 0.5;
          for (const outline of countryOutlines) {
            _collectBlendedSegments(outline, view, { frontAlpha: otherAlpha, backAlpha: 0, strictSphereDepth: strictDepth }, otherFrontSegs, []);
          }
          ctx.strokeStyle = `rgba(160, 195, 240, ${otherAlpha.toFixed(3)})`;
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          for (const seg of otherFrontSegs) {
            if (seg.length < 2) continue;
            ctx.moveTo(seg[0].x, seg[0].y);
            for (let i = 1; i < seg.length; i++) ctx.lineTo(seg[i].x, seg[i].y);
          }
          ctx.stroke();
        }

        // China — always present, emphasized as we flatten
        drawChina(view);
        drawGlobeProvinceOutlines(view);
        drawProvinceOutlines(view);
        drawAnhuiHighlight(view);
        drawCityOutlines(view);
        drawFuyangCityHighlight(view);

        // City highlights (sphere) + focus city (flat)
        drawCityPoints(view);
        drawFocusCity(view);
        drawCityCastles(view);
        drawJourneyRoute(view);
        drawHighlightCityIcons(view);

        // Globe rotation behavior
        const TWO_PI = Math.PI * 2;
        const flatten = transitionEase();
        const swingRestore = 1 - smoothRange(0.02, 0.36, progress);
        const tt = (performance.now() - swingStart) / SWING_PERIOD;
        const idleRotation = INITIAL_ROTATION + Math.sin(tt * Math.PI * 2) * SWING_AMPLITUDE;
        const targetRotation = !hasInteracted ? lerp(INITIAL_ROTATION, idleRotation, swingRestore) : INITIAL_ROTATION;
        let diff = ((targetRotation - rotation) % TWO_PI + TWO_PI + Math.PI) % TWO_PI - Math.PI;

        if (!isDragging) {
          if (progress < 0.08 && Math.abs(velocityRot) > 1e-5) {
            rotation += velocityRot;
            velocityRot *= INERTIA_DAMPING;
          } else {
            velocityRot = 0;
            const easeFactor = lerp(0.018, 0.075, flatten);
            rotation += diff * easeFactor;
          }
        }
        tilt += (lerp(0.35, 0.05, flatten) - tilt) * lerp(0.025, 0.085, flatten);

        progress = actualProgress;
        requestAnimationFrame(draw);
      }

      // Resume rendering when page becomes visible again
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          lastFrameTime = performance.now();
          requestAnimationFrame(draw);
        }
      }, { signal: _signal });

      // Start: load data then animate
      loadGeoData().then(() => {
        updateLoadingBar(95);
        // Wait for fonts to be ready before revealing
        const reveal = () => {
          hideLoadingScreen();
          draw();
          // 页面显示后延迟加载城市数据（3.7MB）
          setTimeout(loadCitiesData, 500);
        };
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(reveal);
        } else {
          setTimeout(reveal, 100);
        }
      });
    })();
