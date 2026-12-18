(function () {
  'use strict';

  const { classifyRisk, inDateRange, parseMessageText, RULE_LABELS, RULES_VERSION } = window.FasChecker;

  // ================= СОСТОЯНИЕ =================
  let allMessages = [];
  let channelUsername = '';
  let currentVote = null;
  let searchTimer = null;
  let lastFilteredRows = [];

  // ================= DOM =================
  const pageTitle = document.getElementById('pageTitle');
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const uploadSection = document.getElementById('upload-section');
  const controlsSection = document.getElementById('controls-section');
  const dashboardSection = document.getElementById('dashboard');
  const tableSection = document.getElementById('table-section');
  const reportFooter = document.getElementById('reportFooter');

  const presetSelect = document.getElementById('presetSelect');
  const dateFromInput = document.getElementById('dateFrom');
  const dateToInput = document.getElementById('dateTo');
  const ownHandlesInput = document.getElementById('ownHandlesInput');
  const riskFilter = document.getElementById('riskFilter');
  const ruleFilter = document.getElementById('ruleFilter');
  const textSearch = document.getElementById('textSearch');
  const findBtn = document.getElementById('findBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const resetBtn = document.getElementById('resetBtn');

  const kpiGrid = document.getElementById('kpiGrid');
  const mediaOnlyNote = document.getElementById('mediaOnlyNote');
  const priorityAttention = document.getElementById('priority-attention');
  const priorityContent = document.getElementById('priorityContent');
  const pinnedSection = document.getElementById('pinned-section');
  const pinnedList = document.getElementById('pinnedList');
  const resultsTableBody = document.querySelector('#resultsTable tbody');
  const foundCountEl = document.getElementById('foundCount');
  const rulesVersionEl = document.getElementById('rulesVersionBadge');

  const tabs = document.querySelectorAll('.tab');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const manualTextInput = document.getElementById('manualTextInput');
  const manualOwnHandles = document.getElementById('manualOwnHandles');
  const checkManualBtn = document.getElementById('checkManualBtn');
  const clearManualBtn = document.getElementById('clearManualBtn');
  const manualResult = document.getElementById('manualResult');

  if (rulesVersionEl && RULES_VERSION) {
    rulesVersionEl.textContent = 'v' + RULES_VERSION;
  }

  // ================= УТИЛИТЫ =================
  const RISK_TEXT = {
    HIGH: 'Высокий риск',
    MEDIUM: 'Средний риск',
    LOW: 'Признаков не найдено',
  };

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
    return `${d.substring(8, 10)}.${d.substring(5, 7)}.${d.substring(0, 4)}${t ? ' ' + t : ''}`;
  }

  function getRuleTitle(ruleId) {
    return RULE_LABELS[ruleId] || ruleId;
  }

  function hasMedia(msg) {
    return Boolean(msg.photo || msg.file || msg.media_type || msg.sticker_emoji || msg.poll);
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

  function renderLinkHtml(raw) {
    const href = toHref(raw);
    if (!href) return escapeHtml(raw);
    return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="ext-link">${escapeHtml(raw)} ↗</a>`;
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

      const clsName = item.risk === 'HIGH' ? 'high' : 'medium';
      const re = new RegExp(escapeRegExp(escapeHtml(item.text)), 'gi');
      html = html.replace(re, match => `<mark class="${clsName}">${match}</mark>`);
    }
    return html;
  }

  function detectChannelUsername(data) {
    if (data.username) return String(data.username).replace(/^@/, '').trim();
    const existingIds = new Set();
    for (const msg of data.messages || []) {
      if (msg && msg.id != null) existingIds.add(String(msg.id));
    }
    const counts = {};
    for (const msg of data.messages || []) {
      if (!msg || msg.type !== 'message') continue;
      const { links } = parseMessageText(msg);
      for (const lnk of links) {
        const m = lnk.match(/t\.me\/([a-zA-Z0-9_]{3,})\/(\d+)/i);
        if (m) {
          const name = m[1];
          const weight = existingIds.has(m[2]) ? 3 : 1;
          counts[name] = (counts[name] || 0) + weight;
        }
      }
    }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return top && top[1] >= 2 ? top[0] : '';
  }

  // ================= ЗАГРУЗКА ФАЙЛА =================
  function loadFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data || !Array.isArray(data.messages)) {
          alert('Ошибка: в файле нет списка сообщений (выберите result.json из Telegram Desktop).');
          return;
        }

        allMessages = data.messages;
        channelUsername = detectChannelUsername(data);
        if (ownHandlesInput) ownHandlesInput.value = channelUsername;
        if (pageTitle) pageTitle.textContent = 'Проверка: ' + (data.name || 'Telegram-канал');

        const today = new Date().toISOString().split('T')[0];
        if (presetSelect) presetSelect.value = 'control';
        if (dateFromInput) dateFromInput.value = '2025-09-01';
        if (dateToInput) dateToInput.value = today;

        uploadSection && uploadSection.classList.add('hidden');
        controlsSection && controlsSection.classList.remove('hidden');
        dashboardSection && dashboardSection.classList.remove('hidden');
        reportFooter && reportFooter.classList.remove('hidden');
        tableSection && tableSection.classList.add('hidden'); // Таблица скрыта до нажатия «Найти»

        populateRuleFilter();
        renderDashboard();
      } catch (err) {
        alert('Не удалось прочитать файл JSON: ' + err.message);
      }
    };
    reader.onerror = () => alert('Не удалось прочитать файл.');
    reader.readAsText(file, 'utf-8');
  }

  function handleFileInput(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      alert('Пожалуйста, выберите файл в формате .json');
      return;
    }
    loadFile(file);
  }

  if (dropZone && fileInput) {
    dropZone.addEventListener('click', () => fileInput.click());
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

  // ================= ВКЛАДКИ =================
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      tabs.forEach(t => {
        const active = t.dataset.tab === target;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      tabPanels.forEach(p => {
        const active = p.id === 'tab-' + target;
        p.classList.toggle('active', active);
        p.classList.toggle('hidden', !active);
      });
    });
  });

  // ================= ПРЕСЕТЫ И ФИЛЬТР ПРАВИЛ =================
  function getDateRange() {
    return {
      dFrom: dateFromInput ? (dateFromInput.value || '') : '',
      dTo: dateToInput ? (dateToInput.value || '') : '',
    };
  }

  function refreshArchiveView() {
    populateRuleFilter();
    renderDashboard();
    if (tableSection && !tableSection.classList.contains('hidden')) renderTable();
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
      refreshArchiveView();
    });
  }

  dateFromInput && dateFromInput.addEventListener('change', refreshArchiveView);
  dateToInput && dateToInput.addEventListener('change', refreshArchiveView);
  ownHandlesInput && ownHandlesInput.addEventListener('change', refreshArchiveView);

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
    ruleFilter.innerHTML = '<option value="all">Все правила</option>';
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

  // ================= СВОДКА (DASHBOARD) =================
  function renderDashboard() {
    const { dFrom, dTo } = getDateRange();
    const ownHandles = getOwnHandlesOption();
    let highCount = 0;
    let medCount = 0;
    let lowCount = 0;
    let mediaOnlyCount = 0;
    let spoilerCtaCount = 0;

    const forwardedSources = {};
    const internalLinks = {};
    const pinnedIds = new Set();
    const msgById = new Map();

    for (const msg of allMessages) {
      if (msg.id != null) msgById.set(msg.id, msg);
      if (msg.type === 'service' && msg.action === 'pin_message' && msg.message_id != null) {
        pinnedIds.add(msg.message_id);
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
        forwardedSources[msg.forwarded_from] = (forwardedSources[msg.forwarded_from] || 0) + 1;
      }

      if (channelUsername) {
        const re = new RegExp(`t\\.me\\/${escapeRegExp(channelUsername)}\\/(\\d+)`, 'i');
        for (const lnk of cls.links) {
          const m = lnk.match(re);
          if (m) {
            const targetId = Number(m[1]);
            internalLinks[targetId] = (internalLinks[targetId] || 0) + 1;
          }
        }
      }
    }

    const total = highCount + medCount + lowCount;
    if (kpiGrid) {
      kpiGrid.innerHTML = [
        `<div class="kpi-card"><div class="kpi-value">${total}</div><div class="kpi-label">Всего текстовых</div></div>`,
        `<div class="kpi-card high"><div class="kpi-value">${highCount}</div><div class="kpi-label">Высокий риск</div></div>`,
        `<div class="kpi-card medium"><div class="kpi-value">${medCount}</div><div class="kpi-label">Средний риск</div></div>`,
        `<div class="kpi-card low"><div class="kpi-value">${lowCount}</div><div class="kpi-label">Признаков не найдено</div></div>`,
      ].join('');
    }

    if (mediaOnlyNote) {
      if (mediaOnlyCount > 0) {
        mediaOnlyNote.textContent = `Постов только с фото, видео или кружочком (без текста): ${mediaOnlyCount} шт. — проверьте их вручную, так как текст на картинке или речь в видео автоматически не анализируются.`;
        mediaOnlyNote.classList.remove('hidden');
      } else {
        mediaOnlyNote.classList.add('hidden');
      }
    }

    // Блок «На что обратить внимание»
    const priorityItems = [];
    if (spoilerCtaCount > 0) {
      priorityItems.push(`<p><strong>Скрытые призывы под спойлером:</strong> ${spoilerCtaCount} постов — текст под спойлером остаётся частью публикации.</p>`);
    }

    const topForwarded = Object.entries(forwardedSources).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (topForwarded.length > 0) {
      const list = topForwarded.map(([src, cnt]) => `${escapeHtml(src)} (${cnt})`).join(', ');
      priorityItems.push(`<p><strong>Репосты других каналов:</strong> ${list}.</p>`);
    }

    const topInternal = Object.entries(internalLinks).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (topInternal.length > 0) {
      const itemsHtml = topInternal.map(([targetId, cnt]) => {
        const targetMsg = msgById.get(Number(targetId));
        const preview = targetMsg
          ? parseMessageText(targetMsg).displayText.substring(0, 60)
          : `Пост #${targetId}`;
        const dateStr = targetMsg ? formatDateTime(targetMsg.date).substring(0, 10) : '';
        return `<li>${dateStr ? dateStr + ' — ' : ''}«${escapeHtml(preview)}…» — ссылаются <strong>${cnt}</strong> раз</li>`;
      }).join('');
      priorityItems.push(`<p><strong>Часто упоминаемые старые посты:</strong></p><ul>${itemsHtml}</ul>`);
    }

    if (priorityAttention && priorityContent) {
      if (priorityItems.length > 0) {
        priorityAttention.classList.remove('hidden');
        priorityContent.innerHTML = priorityItems.join('');
      } else {
        priorityAttention.classList.add('hidden');
      }
    }

    // Блок «Закреплённые посты»
    const pinnedMsgs = Array.from(pinnedIds)
      .map(id => msgById.get(id))
      .filter(m => m && m.type === 'message');

    if (pinnedSection && pinnedList) {
      if (pinnedMsgs.length > 0) {
        pinnedSection.classList.remove('hidden');
        pinnedList.innerHTML = pinnedMsgs.slice(0, 10).map(m => {
          const cls = classifyRisk(m, { ownHandles });
          const preview = cls.displayText.substring(0, 100) || '(без текста)';
          return `
            <div class="pinned-item">
              <span class="date">${formatDateTime(m.date).substring(0, 10)}</span>
              <span class="risk-badge ${cls.riskLevel}">${RISK_TEXT[cls.riskLevel] || cls.riskLevel}</span>
              <span class="text">${escapeHtml(preview)}${cls.displayText.length > 100 ? '…' : ''}</span>
            </div>
          `;
        }).join('');
      } else {
        pinnedSection.classList.add('hidden');
      }
    }
  }

  // ================= ТАБЛИЦА =================
  function renderTable() {
    if (!resultsTableBody) return;
    const { dFrom, dTo } = getDateRange();
    const ownHandles = getOwnHandlesOption();
    const riskVal = riskFilter ? riskFilter.value : 'all';
    const ruleVal = ruleFilter ? ruleFilter.value : 'all';
    const query = textSearch ? textSearch.value.trim().toLowerCase() : '';

    resultsTableBody.innerHTML = '';
    lastFilteredRows = [];

    for (const msg of allMessages) {
      if (msg.type !== 'message') continue;
      if (!inDateRange(msg.date, dFrom, dTo)) continue;

      const cls = classifyRisk(msg, { ownHandles });
      if (!cls.displayText) continue;

      if (riskVal === 'HIGH_MEDIUM' && cls.riskLevel === 'LOW') continue;
      if (riskVal !== 'all' && riskVal !== 'HIGH_MEDIUM' && cls.riskLevel !== riskVal) continue;

      if (ruleVal !== 'all') {
        const allTags = cls.highLabels.concat(cls.medLabels);
        if (!allTags.includes(ruleVal)) continue;
      }

      if (query && !cls.fullText.includes(query) && !cls.displayText.toLowerCase().includes(query)) {
        continue;
      }

      lastFilteredRows.push({ msg, cls });

      const tr = document.createElement('tr');
      const highTags = cls.highLabels.map(l => `<span class="tag high">${escapeHtml(getRuleTitle(l))}</span>`).join(' ');
      const medTags = cls.medLabels.map(l => `<span class="tag medium">${escapeHtml(getRuleTitle(l))}</span>`).join(' ');
      const snippetText = cls.displayText.length > 220 ? cls.displayText.substring(0, 220) + '…' : cls.displayText;

      const openLink = channelUsername && msg.id
        ? `<a href="https://t.me/${encodeURIComponent(channelUsername)}/${msg.id}" target="_blank" rel="noopener noreferrer" class="open-link">Открыть пост ↗</a>`
        : '';

      const linksPreview = cls.links.slice(0, 3).map(renderLinkHtml).join('<br>');

      tr.innerHTML = `
        <td style="white-space:nowrap">${formatDateTime(msg.date)}</td>
        <td><span class="risk-badge ${cls.riskLevel}">${RISK_TEXT[cls.riskLevel] || cls.riskLevel}</span></td>
        <td>${highTags} ${medTags || (highTags ? '' : '—')}</td>
        <td class="snippet">${highlightTriggers(cls, snippetText)}</td>
        <td>${escapeHtml(msg.forwarded_from || '—')}</td>
        <td class="links-cell">${linksPreview || '—'}</td>
        <td style="white-space:nowrap">
          <button type="button" class="btn expand-btn">Развернуть</button>
          ${openLink}
        </td>
      `;

      const expandBtn = tr.querySelector('.expand-btn');
      expandBtn.addEventListener('click', () => {
        const nextRow = tr.nextElementSibling;
        const alreadyOpen = nextRow && nextRow.classList.contains('expanded-row');

        resultsTableBody.querySelectorAll('.expanded-row').forEach(r => r.remove());
        resultsTableBody.querySelectorAll('.expand-btn').forEach(b => (b.textContent = 'Развернуть'));

        if (!alreadyOpen) {
          const expTr = document.createElement('tr');
          expTr.className = 'expanded-row';
          expTr.innerHTML = `
            <td colspan="7">
              <div class="expanded-content">${highlightTriggers(cls, cls.displayText)}</div>
            </td>
          `;
          tr.after(expTr);
          expandBtn.textContent = 'Свернуть';
        }
      });

      resultsTableBody.appendChild(tr);
    }

    if (foundCountEl) foundCountEl.textContent = `Найдено: ${lastFilteredRows.length}`;
    tableSection && tableSection.classList.remove('hidden');
  }

  findBtn && findBtn.addEventListener('click', renderTable);
  riskFilter && riskFilter.addEventListener('change', () => {
    if (tableSection && !tableSection.classList.contains('hidden')) renderTable();
  });
  ruleFilter && ruleFilter.addEventListener('change', () => {
    if (tableSection && !tableSection.classList.contains('hidden')) renderTable();
  });
  textSearch && textSearch.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (tableSection && !tableSection.classList.contains('hidden')) renderTable();
    }, 250);
  });
  textSearch && textSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderTable();
  });

  // ================= ЭКСПОРТ CSV =================
  exportCsvBtn && exportCsvBtn.addEventListener('click', () => {
    if (tableSection && tableSection.classList.contains('hidden')) {
      renderTable();
    }
    const header = ['date_time', 'risk', 'high_triggers', 'medium_triggers', 'forwarded_from', 'mentions', 'links', 'text'].join(';');
    const csvQuote = (v) => '"' + String(v || '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';

    const rows = lastFilteredRows.map(({ msg, cls }) => [
      formatDateTime(msg.date),
      cls.riskLevel,
      cls.highLabels.map(getRuleTitle).join(', '),
      cls.medLabels.map(getRuleTitle).join(', '),
      msg.forwarded_from || '',
      cls.mentions.join(', '),
      cls.links.join(', '),
      cls.displayText.substring(0, 300),
    ].map(csvQuote).join(';'));

    const blob = new Blob(['\uFEFF' + [header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audit_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  resetBtn && resetBtn.addEventListener('click', () => location.reload());

  // ================= РУЧНАЯ ПРОВЕРКА ОДНОГО ТЕКСТА =================
  function runManualCheck() {
    if (!manualTextInput || !manualResult) return;
    const text = manualTextInput.value.trim();
    if (!text) {
      manualResult.classList.add('hidden');
      return;
    }
    const ownHandles = manualOwnHandles ? manualOwnHandles.value.trim() : '';
    const fakeMsg = { id: 'manual', type: 'message', date: new Date().toISOString(), text };
    const cls = classifyRisk(fakeMsg, { ownHandles });

    // Группируем срабатывания по правилам
    const grouped = {};
    for (const item of cls.matched) {
      if (!grouped[item.label]) grouped[item.label] = { risk: item.risk, items: [] };
      grouped[item.label].items.push(item.text);
    }

    const ruleLines = Object.entries(grouped).map(([ruleId, info]) => {
      const clsTag = info.risk === 'HIGH' ? 'high' : 'medium';
      const vals = info.items.map(v => (ruleId === 'external_link' || ruleId === 'referral_utm') ? renderLinkHtml(v) : `<code>${escapeHtml(v)}</code>`).join(', ');
      return `<div class="manual-rule-line"><span class="tag ${clsTag}">${escapeHtml(getRuleTitle(ruleId))}</span> — найдено: ${vals}</div>`;
    });

    manualResult.innerHTML = `
      <div style="margin-bottom:10px;">
        <strong>Оценка риска:</strong> <span class="risk-badge ${cls.riskLevel}">${RISK_TEXT[cls.riskLevel] || cls.riskLevel}</span>
      </div>
      <div style="margin-bottom:12px;">
        <strong>Сработавшие признаки:</strong>
        ${ruleLines.length ? `<div style="margin-top:6px;">${ruleLines.join('')}</div>` : ' признаков рекламы не найдено'}
      </div>
      <div class="snippet" style="white-space:pre-wrap; padding:12px; background:var(--card); border:1px solid var(--border); border-radius:8px;">${highlightTriggers(cls, text)}</div>
      <p style="margin-top:10px; font-size:12px; color:var(--muted);">
        Оценка носит предварительный характер и не заменяет консультацию юриста.
      </p>
    `;
    manualResult.classList.remove('hidden');
    reportFooter && reportFooter.classList.remove('hidden');
  }

  checkManualBtn && checkManualBtn.addEventListener('click', runManualCheck);
  clearManualBtn && clearManualBtn.addEventListener('click', () => {
    if (manualTextInput) manualTextInput.value = '';
    if (manualResult) manualResult.classList.add('hidden');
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
        if (voteResponse) voteResponse.innerHTML = '';
        return;
      }
      currentVote = btn.dataset.vote;
      voteButtons.forEach(b => {
        const isCurrent = b.dataset.vote === currentVote;
        b.classList.toggle('active', isCurrent);
        b.classList.toggle('dimmed', !isCurrent);
        b.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
      if (voteResponse) voteResponse.innerHTML = voteMessages[currentVote] || '';
    });
  });
})();
