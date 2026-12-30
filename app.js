(function () {
  'use strict';

  const { classifyRisk, inDateRange, parseMessageText, RULE_LABELS } = window.FasChecker;

  // ================= СОСТОЯНИЕ =================
  let allMessages = [];
  let channelName = '';
  let channelUsername = '';
  let channelNumericId = '';
  let isForumChannel = false;
  let topicStarterIds = new Set();
  let msgByIdMap = new Map();

  let currentMode = 'RISKY'; // RISKY | HIGH | MEDIA_ONLY | ALL
  let currentVote = null;
  let lastFilteredRows = [];
  let lastStats = { total: 0, high: 0, med: 0, low: 0, mediaOnly: 0, spoilers: 0, reposts: 0 };

  const RISK_TEXT = {
    HIGH: 'Высокий риск',
    MEDIUM: 'Средний риск',
    LOW: 'Признаков не найдено',
    MEDIA: 'Только медиа',
  };
  const RISK_SHORT = { HIGH: 'h', MEDIUM: 'm', LOW: 'l', MEDIA: 'media' };

  // ================= DOM =================
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const openTabLinks = document.querySelectorAll('[data-open-tab]');

  const manualTextInput = document.getElementById('manualTextInput');
  const manualOwnHandles = document.getElementById('manualOwnHandles');
  const checkManualBtn = document.getElementById('checkManualBtn');
  const clearManualBtn = document.getElementById('clearManualBtn');
  const manualResult = document.getElementById('manualResult');

  const uploadSection = document.getElementById('upload-section');
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const fileError = document.getElementById('fileError');

  const dashboardSection = document.getElementById('dashboard');
  const channelTitleEl = document.getElementById('channelTitle');
  const periodCaptionEl = document.getElementById('periodCaption');
  const resetBtn = document.getElementById('resetBtn');
  const kpiGrid = document.getElementById('kpiGrid');
  const mediaOnlyNote = document.getElementById('mediaOnlyNote');
  const showRiskyBtn = document.getElementById('showRiskyBtn');
  const priorityAttention = document.getElementById('priority-attention');
  const priorityContent = document.getElementById('priorityContent');
  const pinnedSection = document.getElementById('pinned-section');
  const pinnedList = document.getElementById('pinnedList');

  const quickPills = document.querySelectorAll('.quick-pill');
  const presetSelect = document.getElementById('presetSelect');
  const dateFromInput = document.getElementById('dateFrom');
  const dateToInput = document.getElementById('dateTo');
  const ownHandlesInput = document.getElementById('ownHandlesInput');
  const ruleFilter = document.getElementById('ruleFilter');
  const textSearch = document.getElementById('textSearch');
  const applyFiltersBtn = document.getElementById('applyFiltersBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const copySummaryBtn = document.getElementById('copySummaryBtn');
  const anonSummaryCheck = document.getElementById('anonSummaryCheck');

  const tableSection = document.getElementById('table-section');
  const resultsList = document.getElementById('resultsList');
  const foundCountEl = document.getElementById('foundCount');
  const reportFooter = document.getElementById('reportFooter');

  // ================= УТИЛИТЫ =================
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function formatDateTime(rawDate) {
    if (!rawDate) return '';
    const d = String(rawDate).substring(0, 10);
    const t = String(rawDate).substring(11, 16);
    if (d.length < 10) return d;
    return `${d.substring(8, 10)}.${d.substring(5, 7)}.${d.substring(0, 4)}${t ? ' · ' + t : ''}`;
  }

  function formatDateShort(iso) {
    if (!iso || iso.length < 10) return '';
    return `${iso.substring(8, 10)}.${iso.substring(5, 7)}.${iso.substring(0, 4)}`;
  }

  function getRuleTitle(ruleId) {
    return RULE_LABELS[ruleId] || ruleId;
  }

  function hasMedia(msg) {
    return Boolean(msg.photo || msg.file || msg.media_type || msg.sticker_emoji || msg.poll);
  }

  function getMediaLabel(msg) {
    if (msg.media_type === 'video_message') return 'Видеосообщение (кружочек)';
    if (msg.media_type === 'voice_message') return 'Голосовое сообщение';
    if (msg.media_type === 'video_file') return 'Видео без текста';
    if (msg.media_type === 'animation') return 'GIF / анимация';
    if (msg.media_type === 'audio_file') return 'Аудиофайл';
    if (msg.media_type === 'sticker') return 'Стикер';
    if (msg.photo) return 'Фото / картинка без текста';
    if (msg.poll) return 'Опрос' + (msg.poll.question ? `: «${msg.poll.question}»` : '');
    if (msg.file) return 'Файл / вложение';
    return 'Медиа без текста';
  }

  function getOwnHandlesOption() {
    if (ownHandlesInput && ownHandlesInput.value.trim()) {
      return ownHandlesInput.value.trim();
    }
    return channelUsername;
  }

  function toHref(raw) {
    const s = String(raw || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (/^(?:t\.me|vk\.com|vk\.ru|taplink\.cc|youtube\.com|youtu\.be|instagram\.com|dzen\.ru|wa\.me)\//i.test(s)) {
      return 'https://' + s;
    }
    if (/^@[a-zA-Z0-9_]{3,}$/.test(s)) return 'https://t.me/' + s.slice(1);
    return '';
  }

  function shortUrl(url) {
    const clean = String(url).replace(/^https?:\/\//i, '').replace(/\/$/, '');
    return clean.length > 34 ? clean.substring(0, 34) + '…' : clean;
  }

  function highlightTriggers(cls, text) {
    if (!text) return '';
    let html = escapeHtml(text);
    const sorted = [...(cls.matched || [])].sort((a, b) => b.text.length - a.text.length);
    const used = new Set();

    for (const item of sorted) {
      if (!item.text || item.text.length < 2 || item.label === 'channel_repost') continue;
      const key = item.text.toLowerCase();
      if (used.has(key)) continue;
      used.add(key);

      const markCls = item.risk === 'HIGH' ? 'h' : 'm';
      const re = new RegExp(escapeRegExp(escapeHtml(item.text)), 'gi');
      html = html.replace(re, match => `<mark class="${markCls}">${match}</mark>`);
    }
    return html;
  }

  function getDangerScore(cls) {
    return (cls.highLabels.length * 10) + cls.medLabels.length;
  }

  // ================= ОПРЕДЕЛЕНИЕ КАНАЛА, ТЕМ И ССЫЛОК =================
  function analyzeChannelStructure(data) {
    msgByIdMap = new Map();
    topicStarterIds = new Set();
    isForumChannel = false;
    channelNumericId = data.id != null ? String(data.id).replace(/^-100/, '') : '';

    const messages = data.messages || [];
    for (const msg of messages) {
      if (!msg) continue;
      if (msg.id != null) msgByIdMap.set(Number(msg.id), msg);
      if (msg.type === 'service' && msg.action === 'topic_created' && msg.id != null) {
        topicStarterIds.add(Number(msg.id));
        isForumChannel = true;
      }
    }

    let detectedUser = data.username ? String(data.username).replace(/^@/, '').trim() : '';
    if (!detectedUser) {
      const verifiedIdsByUser = {};
      for (const msg of messages) {
        if (!msg || msg.type !== 'message') continue;
        const { links } = parseMessageText(msg);
        for (const lnk of links) {
          const m = lnk.match(/t\.me\/([a-zA-Z0-9_]{3,})\/(?:(\d+)\/)?(\d+)/i);
          if (!m) continue;
          const uname = m[1];
          const postId = Number(m[3]);
          if (uname.toLowerCase() === 'c') continue;
          const target = msgByIdMap.get(postId);
          if (target && target.type === 'message') {
            if (!verifiedIdsByUser[uname]) verifiedIdsByUser[uname] = new Set();
            verifiedIdsByUser[uname].add(postId);
          }
        }
      }
      const best = Object.entries(verifiedIdsByUser)
        .map(([u, set]) => [u, set.size])
        .sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] >= 2) detectedUser = best[0];
    }

    channelUsername = detectedUser;
  }

  function resolveTopicId(msg) {
    if (!isForumChannel || !msg) return null;
    if (msg.topic_id != null) return Number(msg.topic_id);

    let cur = msg;
    const visited = new Set();
    let hops = 0;

    while (cur && cur.reply_to_message_id != null && hops < 20) {
      const parentId = Number(cur.reply_to_message_id);
      if (visited.has(parentId)) break;
      visited.add(parentId);
      if (topicStarterIds.has(parentId)) return parentId;
      cur = msgByIdMap.get(parentId);
      hops++;
    }
    return 1;
  }

  function buildPostUrl(msg) {
    if (!msg || msg.id == null) return '';
    const topicPart = isForumChannel ? `${resolveTopicId(msg)}/` : '';

    if (channelUsername) {
      return `https://t.me/${encodeURIComponent(channelUsername)}/${topicPart}${msg.id}`;
    }
    if (channelNumericId) {
      return `https://t.me/c/${encodeURIComponent(channelNumericId)}/${topicPart}${msg.id}`;
    }
    return '';
  }

  function showFileError(msg) {
    if (!fileError) return;
    fileError.textContent = msg;
    fileError.classList.remove('hidden');
  }

  function hideFileError() {
    fileError && fileError.classList.add('hidden');
  }

  // ================= ВКЛАДКИ =================
  function switchTab(target) {
    tabButtons.forEach(btn => {
      const active = btn.dataset.tab === target;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    tabPanels.forEach(panel => {
      const active = panel.id === 'tab-' + target;
      panel.classList.toggle('active', active);
      panel.classList.toggle('hidden', !active);
    });
  }

  tabButtons.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  openTabLinks.forEach(link => link.addEventListener('click', () => switchTab(link.dataset.openTab)));

  function setQuickMode(mode) {
    currentMode = mode;
    quickPills.forEach(p => {
      const active = p.dataset.mode === mode;
      p.classList.toggle('active', active);
      p.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  quickPills.forEach(pill => {
    pill.addEventListener('click', () => {
      setQuickMode(pill.dataset.mode);
      renderResults();
    });
  });

  // ================= ЗАГРУЗКА ФАЙЛА =================
  function loadFile(file) {
    hideFileError();
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data || !Array.isArray(data.messages)) {
          showFileError('Это не похоже на файл истории Telegram. Нужен файл result.json из экспорта истории чата.');
          return;
        }

        allMessages = data.messages;
        channelName = data.name || 'Ваш канал';
        analyzeChannelStructure(data);

        if (ownHandlesInput) ownHandlesInput.value = channelUsername;
        if (channelTitleEl) channelTitleEl.textContent = 'Канал: ' + channelName;

        const today = new Date().toISOString().split('T')[0];
        if (presetSelect) presetSelect.value = 'control';
        if (dateFromInput) dateFromInput.value = '2025-09-01';
        if (dateToInput) dateToInput.value = today;

        setQuickMode('RISKY');
        uploadSection.classList.add('hidden');
        dashboardSection.classList.remove('hidden');
        tableSection.classList.add('hidden');
        reportFooter.classList.remove('hidden');

        populateRuleFilter();
        renderDashboard();
      } catch (err) {
        showFileError('Не удалось прочитать файл. Убедитесь, что вы выбрали именно result.json из экспорта Telegram.');
      }
    };
    reader.onerror = () => showFileError('Не удалось открыть файл. Попробуйте выбрать его ещё раз.');
    reader.readAsText(file, 'utf-8');
  }

  function handleFileInput(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      showFileError('Это не похоже на файл истории Telegram. Выберите файл с расширением .json (обычно result.json).');
      return;
    }
    loadFile(file);
  }

  if (dropZone && fileInput) {
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', (e) => {
      handleFileInput(e.target.files[0]);
      fileInput.value = '';
    });
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag');
      handleFileInput(e.dataTransfer && e.dataTransfer.files[0]);
    });
  }

  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  // ================= ПЕРИОД И ПРИМЕНЕНИЕ НАСТРОЕК =================
  function getDateRange() {
    return {
      dFrom: dateFromInput ? (dateFromInput.value || '') : '',
      dTo: dateToInput ? (dateToInput.value || '') : '',
    };
  }

  function applySettings() {
    populateRuleFilter();
    renderDashboard();
    renderResults();
  }

  if (presetSelect) {
    presetSelect.addEventListener('change', () => {
      const today = new Date().toISOString().split('T')[0];
      if (presetSelect.value === 'control') {
        dateFromInput.value = '2025-09-01';
        dateToInput.value = today;
      } else if (presetSelect.value === 'all') {
        const dates = allMessages
          .filter(m => m.type === 'message' && m.date)
          .map(m => String(m.date).substring(0, 10))
          .sort();
        dateFromInput.value = dates[0] || '';
        dateToInput.value = dates[dates.length - 1] || today;
      }
    });
  }

  applyFiltersBtn && applyFiltersBtn.addEventListener('click', applySettings);
  ownHandlesInput && ownHandlesInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applySettings();
  });
  textSearch && textSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applySettings();
  });

  function populateRuleFilter() {
    if (!ruleFilter) return;
    const { dFrom, dTo } = getDateRange();
    const ownHandles = getOwnHandlesOption();
    const counter = {};

    for (const msg of allMessages) {
      if (msg.type !== 'message') continue;
      if (!inDateRange(msg.date, dFrom, dTo)) continue;
      const cls = classifyRisk(msg, { ownHandles });
      if (!cls.displayText) continue;

      for (const r of cls.highLabels.concat(cls.medLabels)) {
        counter[r] = (counter[r] || 0) + 1;
      }
    }

    const prev = ruleFilter.value;
    ruleFilter.innerHTML = '<option value="all">Все признаки</option>';
    Object.entries(counter)
      .sort((a, b) => b[1] - a[1])
      .forEach(([ruleId, cnt]) => {
        const opt = document.createElement('option');
        opt.value = ruleId;
        opt.textContent = `${getRuleTitle(ruleId)} (${cnt})`;
        ruleFilter.appendChild(opt);
      });

    if (counter[prev]) ruleFilter.value = prev;
  }

  // ================= СВОДКА =================
  function renderDashboard() {
    const { dFrom, dTo } = getDateRange();
    const ownHandles = getOwnHandlesOption();
    let highCount = 0;
    let medCount = 0;
    let lowCount = 0;
    let mediaOnlyCount = 0;
    let spoilerCtaCount = 0;
    let repostCount = 0;

    const forwardedSources = {};
    const internalLinks = {};
    const pinnedEvents = [];

    if (periodCaptionEl) {
      const fromText = formatDateShort(dFrom) || 'начала';
      const toText = formatDateShort(dTo) || 'сегодня';
      periodCaptionEl.textContent = `Период: ${fromText} — ${toText}`;
    }

    for (const msg of allMessages) {
      if (msg.type === 'service' && msg.action === 'pin_message' && msg.message_id != null) {
        pinnedEvents.push({ postId: Number(msg.message_id), pinDate: msg.date || '' });
      }
    }

    for (const msg of allMessages) {
      if (msg.type !== 'message') continue;
      if (!inDateRange(msg.date, dFrom, dTo)) continue;

      const cls = classifyRisk(msg, { ownHandles });
      if (!cls.displayText) {
        if (hasMedia(msg)) mediaOnlyCount++;
        continue;
      }

      if (cls.riskLevel === 'HIGH') highCount++;
      else if (cls.riskLevel === 'MEDIUM') medCount++;
      else lowCount++;

      if (cls.medLabels.includes('spoiler_cta')) spoilerCtaCount++;

      if (msg.forwarded_from && String(msg.forwarded_from_id || '').startsWith('channel')) {
        repostCount++;
        forwardedSources[msg.forwarded_from] = (forwardedSources[msg.forwarded_from] || 0) + 1;
      }

      if (channelUsername) {
        const re = new RegExp(`t\\.me\\/${escapeRegExp(channelUsername)}\\/(?:(\\d+)\\/)?(\\d+)`, 'i');
        for (const lnk of cls.links) {
          const m = lnk.match(re);
          if (m) {
            const targetId = Number(m[2]);
            if (!msgByIdMap.has(targetId)) continue;
            if (!internalLinks[targetId]) {
              internalLinks[targetId] = { count: 0, sampleUrl: toHref(lnk) || lnk };
            }
            internalLinks[targetId].count += 1;
          }
        }
      }
    }

    const total = highCount + medCount + lowCount;
    const riskyTotal = highCount + medCount;
    lastStats = {
      total,
      high: highCount,
      med: medCount,
      low: lowCount,
      mediaOnly: mediaOnlyCount,
      spoilers: spoilerCtaCount,
      reposts: repostCount,
    };

    kpiGrid.innerHTML = [
      `<div class="kpi"><b>${total}</b><span>текстовых постов</span></div>`,
      `<div class="kpi h"><b>${highCount}</b><span>высокий риск</span></div>`,
      `<div class="kpi m"><b>${medCount}</b><span>средний риск</span></div>`,
      `<div class="kpi l"><b>${lowCount}</b><span>признаков не найдено</span></div>`,
    ].join('');

    if (showRiskyBtn) {
      showRiskyBtn.textContent = riskyTotal > 0
        ? `Показать посты с риском (${riskyTotal})`
        : 'Показать все посты';
    }

    if (mediaOnlyCount > 0) {
      mediaOnlyNote.innerHTML = `
        <span>Постов только с фото, видео или кружочком (без текста): <strong>${mediaOnlyCount}</strong> — картинки и речь не анализируются автоматически.</span>
        <button type="button" id="openMediaFilterBtn" class="callout-btn">Показать их</button>
      `;
      mediaOnlyNote.classList.remove('hidden');
      const openMediaBtn = document.getElementById('openMediaFilterBtn');
      openMediaBtn && openMediaBtn.addEventListener('click', () => {
        setQuickMode('MEDIA_ONLY');
        renderResults();
        tableSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      mediaOnlyNote.classList.add('hidden');
    }

    const priorityItems = [];
    if (spoilerCtaCount > 0) {
      priorityItems.push(`<p><strong>Скрытые призывы под спойлером:</strong> ${spoilerCtaCount} постов — текст под спойлером остаётся частью публикации.</p>`);
    }

    const topForwarded = Object.entries(forwardedSources).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (topForwarded.length > 0) {
      const list = topForwarded.map(([src, cnt]) => `${escapeHtml(src)} (${cnt})`).join(', ');
      priorityItems.push(`<p><strong>Репосты других каналов:</strong> ${list}.</p>`);
    }

    const topInternal = Object.entries(internalLinks)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5);

    if (topInternal.length > 0) {
      const itemsHtml = topInternal.map(([targetIdStr, info]) => {
        const targetId = Number(targetIdStr);
        const targetMsg = msgByIdMap.get(targetId);
        const tCls = classifyRisk(targetMsg, { ownHandles });
        const preview = tCls.displayText
          ? tCls.displayText.substring(0, 90) + (tCls.displayText.length > 90 ? '…' : '')
          : getMediaLabel(targetMsg);
        const dateStr = formatDateTime(targetMsg.date).substring(0, 10);
        const href = buildPostUrl(targetMsg) || info.sampleUrl;
        const linkHtml = href
          ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="inline-open">Открыть пост ↗</a>`
          : '';

        return `
          <div class="pinned-item">
            <span class="chip ${RISK_SHORT[tCls.riskLevel]}">${RISK_TEXT[tCls.riskLevel]}</span>
            <span class="date">${dateStr}</span>
            <span class="text">«${escapeHtml(preview)}» — ссылаются <strong>${info.count}</strong> раз</span>
            ${linkHtml}
          </div>
        `;
      }).join('');

      priorityItems.push(`<p><strong>Часто упоминаемые старые посты:</strong></p><div class="pinned-list">${itemsHtml}</div>`);
    }

    if (priorityItems.length > 0) {
      priorityAttention.classList.remove('hidden');
      priorityContent.innerHTML = priorityItems.join('');
    } else {
      priorityAttention.classList.add('hidden');
    }

    const seenPinned = new Set();
    const recentPinned = [];
    for (let i = pinnedEvents.length - 1; i >= 0; i--) {
      const pid = pinnedEvents[i].postId;
      if (seenPinned.has(pid)) continue;
      const m = msgByIdMap.get(pid);
      if (m && m.type === 'message') {
        seenPinned.add(pid);
        recentPinned.push(m);
        if (recentPinned.length >= 3) break;
      }
    }

    if (recentPinned.length > 0) {
      pinnedSection.classList.remove('hidden');
      pinnedList.innerHTML = recentPinned.map(m => {
        const cls = classifyRisk(m, { ownHandles });
        const preview = cls.displayText
          ? cls.displayText.substring(0, 100) + (cls.displayText.length > 100 ? '…' : '')
          : getMediaLabel(m);
        const postUrl = buildPostUrl(m);
        const linkHtml = postUrl
          ? `<a href="${escapeHtml(postUrl)}" target="_blank" rel="noopener noreferrer" class="inline-open">Открыть пост ↗</a>`
          : '';
        return `
          <div class="pinned-item">
            <span class="chip ${RISK_SHORT[cls.riskLevel]}">${RISK_TEXT[cls.riskLevel]}</span>
            <span class="date">${formatDateTime(m.date).substring(0, 10)}</span>
            <span class="text">${escapeHtml(preview)}</span>
            ${linkHtml}
          </div>
        `;
      }).join('');
    } else {
      pinnedSection.classList.add('hidden');
    }
  }

  // ================= СПИСОК КАРТОЧЕК-СТРОК (СОРТИРОВКА ПО ОПАСНОСТИ) =================
  function renderResults() {
    const { dFrom, dTo } = getDateRange();
    const ownHandles = getOwnHandlesOption();
    const ruleVal = ruleFilter ? ruleFilter.value : 'all';
    const query = textSearch ? textSearch.value.trim().toLowerCase() : '';

    const collected = [];

    for (const msg of allMessages) {
      if (msg.type !== 'message') continue;
      if (!inDateRange(msg.date, dFrom, dTo)) continue;

      const cls = classifyRisk(msg, { ownHandles });
      const isMediaOnly = !cls.displayText && hasMedia(msg);

      if (currentMode === 'MEDIA_ONLY') {
        if (!isMediaOnly) continue;
        const mediaLabel = getMediaLabel(msg);
        if (query && !mediaLabel.toLowerCase().includes(query)) continue;
        collected.push({ msg, cls, mediaLabel, score: 0 });
        continue;
      }

      if (!cls.displayText) continue;

      if (currentMode === 'RISKY' && cls.riskLevel === 'LOW') continue;
      if (currentMode === 'HIGH' && cls.riskLevel !== 'HIGH') continue;

      if (ruleVal !== 'all') {
        const allTags = cls.highLabels.concat(cls.medLabels);
        if (!allTags.includes(ruleVal)) continue;
      }

      if (query && !cls.fullText.includes(query) && !cls.displayText.toLowerCase().includes(query)) {
        continue;
      }

      collected.push({ msg, cls, score: getDangerScore(cls) });
    }

    collected.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(b.msg.date || '').localeCompare(String(a.msg.date || ''));
    });

    lastFilteredRows = collected;
    resultsList.innerHTML = '';

    for (const row of collected) {
      const { msg, cls, mediaLabel } = row;
      const article = document.createElement('article');
      article.className = 'post-row';
      article.setAttribute('role', 'listitem');

      const postUrl = buildPostUrl(msg);
      const openLinkHtml = postUrl
        ? `<a href="${escapeHtml(postUrl)}" target="_blank" rel="noopener noreferrer" class="action-open">Открыть пост ↗</a>`
        : '';
      const repostHtml = msg.forwarded_from
        ? `<span class="post-repost">Репост: ${escapeHtml(msg.forwarded_from)}</span>`
        : '';

      if (mediaLabel) {
        article.innerHTML = `
          <div class="post-row-meta">
            <span class="chip media">${RISK_TEXT.MEDIA}</span>
            <span class="post-date">${formatDateTime(msg.date)}</span>
            ${repostHtml}
          </div>
          <div class="post-body" style="cursor:default;">${escapeHtml(mediaLabel)} — текст на картинке или речь в видео нужно проверить вручную.</div>
          <div class="post-actions">
            <span></span>
            ${openLinkHtml}
          </div>
        `;
        resultsList.appendChild(article);
        continue;
      }

      const highTags = cls.highLabels
        .map(l => `<span class="rule-pill h">${escapeHtml(getRuleTitle(l))}</span>`)
        .join('');
      const medTags = cls.medLabels
        .map(l => `<span class="rule-pill m">${escapeHtml(getRuleTitle(l))}</span>`)
        .join('');
      const tagsHtml = (highTags || medTags)
        ? `<div class="post-tags">${highTags}${medTags}</div>`
        : '';

      // Показываем только реально внешние ссылки и чужие @ники (исключённые «свои» не выводим)
      const extItems = [...(cls.extLinks || []), ...(cls.extMentions || [])];
      const linksHtml = extItems.length > 0
        ? `<div class="post-links">${extItems.slice(0, 4).map(l => {
            const href = toHref(l);
            return href
              ? `<a class="post-link-pill" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(l)}">🔗 ${escapeHtml(shortUrl(l))}</a>`
              : `<span class="post-link-pill">${escapeHtml(shortUrl(l))}</span>`;
          }).join('')}</div>`
        : '';

      article.innerHTML = `
        <div class="post-row-meta">
          <span class="chip ${RISK_SHORT[cls.riskLevel]}">${RISK_TEXT[cls.riskLevel]}</span>
          <span class="post-date">${formatDateTime(msg.date)}</span>
          ${repostHtml}
        </div>
        <div class="post-body">${highlightTriggers(cls, cls.displayText)}</div>
        ${tagsHtml}
        ${linksHtml}
        <div class="post-actions">
          <button type="button" class="action-toggle" aria-expanded="false">Показать полностью</button>
          ${openLinkHtml}
        </div>
      `;

      const toggleBtn = article.querySelector('.action-toggle');
      const bodyEl = article.querySelector('.post-body');

      function toggleExpand() {
        const willExpand = !article.classList.contains('is-expanded');
        resultsList.querySelectorAll('.post-row.is-expanded').forEach(el => {
          el.classList.remove('is-expanded');
          const b = el.querySelector('.action-toggle');
          if (b) {
            b.textContent = 'Показать полностью';
            b.setAttribute('aria-expanded', 'false');
          }
        });
        if (willExpand) {
          article.classList.add('is-expanded');
          toggleBtn.textContent = 'Свернуть';
          toggleBtn.setAttribute('aria-expanded', 'true');
        }
      }

      toggleBtn.addEventListener('click', toggleExpand);
      bodyEl.addEventListener('click', () => {
        if (!article.classList.contains('is-expanded')) toggleExpand();
      });

      resultsList.appendChild(article);
    }

    if (collected.length === 0) {
      resultsList.innerHTML = `
        <div class="results-empty">
          По этим условиям ничего не найдено. Попробуйте выбрать другую вкладку или расширить период.
        </div>
      `;
    }

    foundCountEl.textContent = `Найдено: ${collected.length}`;
    tableSection.classList.remove('hidden');
  }

  showRiskyBtn && showRiskyBtn.addEventListener('click', () => {
    const riskyTotal = lastStats.high + lastStats.med;
    setQuickMode(riskyTotal > 0 ? 'RISKY' : 'ALL');
    renderResults();
    tableSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // ================= ЭКСПОРТ CSV И КОПИРОВАНИЕ СВОДКИ =================
  exportCsvBtn && exportCsvBtn.addEventListener('click', () => {
    if (tableSection.classList.contains('hidden')) renderResults();
    const header = ['Дата и время', 'Риск', 'Высокий риск', 'Средний риск', 'Репост из', 'Ссылка на пост', 'Внешние ссылки / @ники', 'Фрагмент'].join(';');
    const csvQuote = (v) => '"' + String(v || '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';

    const rows = lastFilteredRows.map(({ msg, cls, mediaLabel }) => [
      formatDateTime(msg.date),
      mediaLabel ? RISK_TEXT.MEDIA : (RISK_TEXT[cls.riskLevel] || cls.riskLevel),
      cls.highLabels.map(getRuleTitle).join(', '),
      cls.medLabels.map(getRuleTitle).join(', '),
      msg.forwarded_from || '',
      buildPostUrl(msg),
      [...(cls.extLinks || []), ...(cls.extMentions || [])].join(', '),
      mediaLabel || cls.displayText.substring(0, 300),
    ].map(csvQuote).join(';'));

    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'otchet_kanala.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  function copyTextLocal(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  copySummaryBtn && copySummaryBtn.addEventListener('click', () => {
    const { dFrom, dTo } = getDateRange();
    const anon = anonSummaryCheck && anonSummaryCheck.checked;
    const lines = [
      'Сводка проверки Telegram-канала:',
      anon ? 'Канал: (скрыто)' : `Канал: ${channelName}`,
      `Период: ${formatDateShort(dFrom) || 'начало'} — ${formatDateShort(dTo) || 'сегодня'}`,
      `Проверено текстовых постов: ${lastStats.total}`,
      `• Высокий риск: ${lastStats.high}`,
      `• Средний риск: ${lastStats.med}`,
      `• Признаков не найдено: ${lastStats.low}`,
      lastStats.mediaOnly > 0 ? `• Постов без текста (фото/видео/кружочки): ${lastStats.mediaOnly}` : null,
      lastStats.spoilers > 0 ? `• Призывы под спойлером: ${lastStats.spoilers}` : null,
      lastStats.reposts > 0 ? `• Репосты других каналов: ${lastStats.reposts}` : null,
    ].filter(Boolean);

    copyTextLocal(lines.join('\n'));
    const orig = copySummaryBtn.textContent;
    copySummaryBtn.textContent = 'Сводка скопирована ✓';
    setTimeout(() => { copySummaryBtn.textContent = orig; }, 2200);
  });

  resetBtn && resetBtn.addEventListener('click', () => {
    allMessages = [];
    dashboardSection.classList.add('hidden');
    tableSection.classList.add('hidden');
    uploadSection.classList.remove('hidden');
    hideFileError();
  });

  // ================= ПРОВЕРКА ОДНОГО ТЕКСТА =================
  function runManualCheck() {
    const text = manualTextInput.value.trim();
    if (!text) {
      manualResult.classList.add('hidden');
      return;
    }

    const ownHandles = manualOwnHandles ? manualOwnHandles.value.trim() : '';
    const fakeMsg = { id: 'manual', type: 'message', date: new Date().toISOString(), text };
    const cls = classifyRisk(fakeMsg, { ownHandles });

    const grouped = {};
    for (const item of cls.matched) {
      if (!grouped[item.label]) grouped[item.label] = { risk: item.risk, items: [] };
      grouped[item.label].items.push(item.text);
    }

    const listItems = Object.entries(grouped).map(([ruleId, info]) => {
      const vals = info.items.slice(0, 4).map(v => `<code>${escapeHtml(v)}</code>`).join(', ');
      return `<li>● <strong>${escapeHtml(getRuleTitle(ruleId))}:</strong> ${vals}</li>`;
    });

    const verdictClass = cls.riskLevel === 'HIGH' ? '' : (cls.riskLevel === 'MEDIUM' ? 'is-mid' : 'is-low');

    manualResult.innerHTML = `
      <div class="demo-grid">
        <div class="post-box">${highlightTriggers(cls, text)}</div>
        <div class="verdict ${verdictClass}" role="status">
          <strong>${RISK_TEXT[cls.riskLevel]}</strong>
          ${listItems.length
            ? `<ul>${listItems.join('')}</ul>`
            : '<p style="font-size:15px; color:var(--text);">Явных текстовых признаков рекламы по 11 правилам не найдено.</p>'
          }
        </div>
      </div>
      <p class="note">Это предварительная оценка по 11 правилам, а не юридический вердикт. Если в посте есть картинка или видео, их нужно оценить отдельно.</p>
    `;

    manualResult.classList.remove('hidden');
    reportFooter.classList.remove('hidden');
  }

  checkManualBtn && checkManualBtn.addEventListener('click', runManualCheck);
  clearManualBtn && clearManualBtn.addEventListener('click', () => {
    manualTextInput.value = '';
    manualResult.classList.add('hidden');
  });

  // ================= ЭМОДЗИ-ГОЛОСОВАНИЕ =================
  const voteButtons = document.querySelectorAll('.vote-btn');
  const voteResponse = document.getElementById('voteResponse');
  const voteMessages = {
    good: 'Рад, что пригодилось! Буду благодарен, если перешлёте ссылку коллегам — это лучшая поддержка проекта.',
    hard: 'Спасибо за честный отклик! Если запутались на каком-то шаге — напишите в Telegram <a href="https://t.me/Eds_spb" target="_blank" rel="noopener noreferrer">@Eds_spb</a>, подскажу.',
    idea: 'Идеи помогают сделать проверку лучше — буду рад прочитать вашу в Telegram <a href="https://t.me/Eds_spb" target="_blank" rel="noopener noreferrer">@Eds_spb</a>.',
  };

  voteButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (currentVote === btn.dataset.vote) {
        currentVote = null;
        voteButtons.forEach(b => {
          b.classList.remove('active', 'dimmed');
          b.setAttribute('aria-pressed', 'false');
        });
        voteResponse.innerHTML = '';
        return;
      }
      currentVote = btn.dataset.vote;
      voteButtons.forEach(b => {
        const isCurrent = b.dataset.vote === currentVote;
        b.classList.toggle('active', isCurrent);
        b.classList.toggle('dimmed', !isCurrent);
        b.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
      voteResponse.innerHTML = voteMessages[currentVote] || '';
    });
  });
})();