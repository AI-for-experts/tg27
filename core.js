(function (global) {
  'use strict';

  const RULES_VERSION = '2026.12.4';

  // Нормализация гомоглифов (греческие и латинские двойники кириллицы)
  const HOMOGLYPHS_MAP = {
    // Греческие
    'α': 'а', 'β': 'в', 'ε': 'е', 'η': 'н', 'ι': 'и', 'κ': 'к',
    'μ': 'м', 'ν': 'н', 'ο': 'о', 'ρ': 'р', 'σ': 'с', 'τ': 'т',
    'υ': 'у', 'χ': 'х', 'ω': 'ш',
    // Латинские (в нижнем регистре)
    'a': 'а', 'c': 'с', 'e': 'е', 'k': 'к', 'm': 'м', 'o': 'о',
    'p': 'р', 't': 'т', 'x': 'х', 'y': 'у', 'h': 'н',
  };

  const GREEK_RE = /[αβεηικμνορστυχω]/g;
  const MIXED_WORD_RE = /[а-яё]*[a-z][а-яё]+|[а-яё]+[a-z][а-яё]*/gi;

  function normalizeHomoglyphs(text) {
    if (!text) return '';
    let res = String(text).toLowerCase().replace(GREEK_RE, function (ch) {
      return HOMOGLYPHS_MAP[ch] || ch;
    });
    res = res.replace(MIXED_WORD_RE, function (word) {
      return word.replace(/[acekmoptxyh]/g, function (ch) {
        return HOMOGLYPHS_MAP[ch] || ch;
      });
    });
    return res;
  }

  // Словарь русских названий правил (11 правил + edited_later)
  const RULE_LABELS = {
    price_payment: 'Цены и оплата',
    discount_promo: 'Скидки, акции и бонусы',
    urgency_deficit: 'Дефицит и дедлайны',
    erid_marking: 'ERID и маркировка',
    repost_for_bonus: 'Репост за бонус',
    referral_utm: 'Реферальные / UTM-ссылки',
    direct_cta: 'Призыв к записи / переходу',
    promo_hashtag: 'Продающие хэштеги',
    spoiler_cta: 'Призыв под спойлером',
    external_link: 'Внешние ссылки и чужие @ники',
    channel_repost: 'Репост чужого канала',
    edited_later: 'Редактировался спустя 14+ дней',
  };

  const RULES = {
    HIGH: [
      {
        id: 'price_payment',
        desc: RULE_LABELS.price_payment,
        // v2026.12.4: разделители тысяч (пробел/запятая/точка: «30.000 ₽», «8.000₽», «25.000р»), «1500р» без точки,
        // «3000.0/2500.0», «билет - 15 000», «-3500 - 1 день», «абонемент», «аванс», «предбронь»,
        // исключения: «оплата: безоплатно», «без оплаты», «тариф тайм/анти-кафе», «"цена"» в кавычках
        pattern: /\d{1,3}(?:[\s\u00A0,.]\d{3})+\s*(?:₽|руб\.?|р\.?(?=$|[^а-яёa-z]))|\d{2,6}\s*(?:₽|руб\.?|р\.?(?=$|[^а-яёa-z]))|\d{1,3}(?:[.,]\d)?\s*(?:т\.?\s*р\.?|тыс\.?\s*(?:₽|руб\.?|р\.?))|\d{3,6}\.\d+\s*\/\s*\d{3,6}\.\d+|(?:\d{1,3}[\s\u00A0,.]\d{3}|\d{3,6})\s+(?:за\s+(?:одного|двоих|человека|участие|сессию|встречу|место|курс|месяц|час)|с\s+человека)|(?:^|[^а-яё])билет[^\n]{0,20}?[-–—]?\s*(?:\d{1,3}[\s\u00A0,.]\d{3}|\d{3,6})(?=$|[^0-9])|(?:\d{1,3}[\s\u00A0,.]\d{3}|\d{3,6})\s*[-–—]\s*\d{1,2}\s*(?:дн[яей]|день|час[аов]*)|(?:^|[^а-яё])(?:оплат[а-яё]*(?!\s*[:\-–—]?\s*(?:безоплат|бесплат))|предоплат[а-яё]*|аванс[а-яё]*|предброн[а-яё]*|абонемент[а-яё]*|стоимост[а-яё]*|тариф[а-яё]*(?!\s+(?:анти|тайм)[-\s]?кафе)|прайс[а-яё]*|цен[аыуе]|донейш[а-яё]*|донат[а-яё]*)(?=$|[^а-яё])/gi,
      },
      {
        id: 'discount_promo',
        desc: RULE_LABELS.discount_promo,
        pattern: /(?:^|[^а-яё])(?:скидк[а-яё]*|промокод[а-яё]*|акци[яией]|спеццен[а-яё]*|(?:ранн[яе]|приятн|минимальн|низк|лучш|льготн|выгодн)[а-яё]*\s+(?:стоимост|цен)[а-яё]*|специальн[а-яё]*\s+(?:цен|услови|предложен)[а-яё]*|спецуслови[а-яё]*|подар[оа]к[а-яё]*\s+(?:кажд|участник|при\s+оплат|к\s+курс)|розыгрыш[а-яё]*|бесплатн[а-яё]*\s+вход)(?=$|[^а-яё])/gi,
      },
      {
        id: 'urgency_deficit',
        desc: RULE_LABELS.urgency_deficit,
        // v2026.12.4: «мест» и «билетов» («осталось 15 билетов», «ещё 5 билетов», «первые 10 билетов»),
        // «места ограничены / тают», «не упустите шанс», ценовые ступеньки по датам («До 4 декабря включительно — 20 000 ₽»)
        pattern: /(?:^|[^а-яё])(?:остал[а-яё]*\s+(?:всего\s+|только\s+|лишь\s+)?\d*\s*(?:мест[а-яё]*|билет[а-яё]*)|(?:всего|ещ[её]|первы[ех])\s+\d{1,3}\s+(?:мест[а-яё]*|билет[а-яё]*)|максимум\s+\d{1,3}\s+(?:мест[а-яё]*|билет[а-яё]*|человек[а-яё]*|участник[а-яё]*)|последн[а-яё]*\s+(?:мест[а-яё]*|билет[а-яё]*)|(?:количеств[а-яё]*\s+)?(?:мест[а-яё]*|билет[а-яё]*)\s+(?:ограничен[а-яё]*|та[юя]т)|успей[а-яё]*|не\s+упусти(?:те)?\s+(?:шанс|возможност[а-яё]*)|(?:пиши(?:те)?|запис(?:ывай)?(?:тесь)?|бронируй(?:те)?|оплачивай(?:те)?|переходи(?:те)?|регистрируй(?:тесь)?)\s+прямо\s+сейчас|(?:при\s+(?:оплате|бронировании)|действует)\s+(?:сегодня|завтра|(?:до|после)(?=$|[^а-яё])|на\s+этой\s+неделе)|только\s+(?:сегодня|завтра|до\s+\d{1,2}\s+(?:янв|фев|мар|апр|ма[яй]|июн|июл|авг|сен|окт|ноя|дек)[а-яё]*)|до\s+\d{1,2}\.\d{2}\s*[-–—]\s*(?:\d{1,3}[\s\u00A0,.]\d{3}|\d{3,6})|(?:до|с)\s+\d{1,2}(?:-го)?\s+(?:янв|фев|мар|апр|ма[яй]|июн|июл|авг|сен|окт|ноя|дек)[а-яё]*(?:\s+включительно)?\s*[-–—]?\s*(?:\d{1,3}[\s\u00A0,.]\d{3}|\d{3,6})|(?:пред|пере)анонс[а-яё]*|до\s+(?:выхода\s+)?анонса|ещ[её]\s+\d{1,2}\s+(?:дн[яей]|час[аов]*)\s+(?:что\s*бы|чтобы))/gi,
      },
      {
        id: 'erid_marking',
        desc: RULE_LABELS.erid_marking,
        pattern: /(?:^|[^a-zа-яё])erid(?=$|[^a-zа-яё])|маркировк[а-яё]*|рекламодател[а-яё]*/gi,
      },
      {
        id: 'repost_for_bonus',
        desc: RULE_LABELS.repost_for_bonus,
        pattern: /(?:за\s+репост|репост[^\n.]{0,45}в\s+сторис)/gi,
      },
      {
        id: 'referral_utm',
        desc: RULE_LABELS.referral_utm,
      },
    ],
    MEDIUM: [
      {
        id: 'direct_cta',
        desc: RULE_LABELS.direct_cta,
        // v2026.12.4: «занять место/местечко», «забираем билеты», «запись у ...», «запись и подробности», «покупка билета»
        pattern: /(?:^|[^а-яё])(?:запис(?:аться|ыва[а-яё]*|ь\s*(?:[:\-–—]|и\s+подробност[а-яё]*|(?:на|в|у|через|по)(?=$|[^а-яё]))|и\s+(?:на|в|через|пиш))|(?:для|на)\s+запис[иь]|(?:за)?бронир(?:ован[а-яё]*|овать|уй[а-яё]*|уем)|брон[иь]\s+(?:мест|участи)[а-яё]*|зан(?:ять|имай(?:те)?)\s+(?:сво[её]\s+)?мест(?:о|ечко)|забир(?:ай(?:те)?|аем)\s+билет[а-яё]*|приглаша(?:ю|ем)|приходите(?!\s+к\s+(?:определ|уровн|вывод|мысл|пониман|тому|себе))|пиши(?:те)?\s+в\s+(?:личк|лс|личн)[а-яё]*|привед(?:и|ите)\s+друг[а-яё]*|вписаться|(?:купить|покупа[а-яё]*|покупк[а-яё]*)\s+(?:курс|билет|участие|доступ|тариф|мест[ао]|сертификат|абонемент|пакет|программ|тренинг|разбор|консультац|игр|вход|запись)[а-яё]*)(?=$|[^а-яё])/gi,
      },
      {
        id: 'promo_hashtag',
        desc: RULE_LABELS.promo_hashtag,
        pattern: /#(?:онлайн[_-]?курс|курс[а-яё]*|мини[_-]?курс|акци[яи]|скидк[аи]|распродаж[аи]|промокод|марафон|интенсив|запись|набор|вебинар)(?=$|[^а-яёa-z0-9_])/gi,
      },
      {
        id: 'spoiler_cta',
        desc: RULE_LABELS.spoiler_cta,
      },
      {
        id: 'external_link',
        desc: RULE_LABELS.external_link,
      },
      {
        id: 'channel_repost',
        desc: RULE_LABELS.channel_repost,
      },
    ],
  };

  const BARE_LINK_RE = /(?:https?:\/\/[^\s<>()]+|(?:^|[\s(])(?:t\.me|vk\.com|vk\.ru|taplink\.cc|youtube\.com|youtu\.be|instagram\.com|dzen\.ru|wa\.me)\/[a-zA-Z0-9_\/?=&.-]+)/gi;

  function parseMessageText(msg) {
    const rawParts = [];
    const spoilers = [];
    const mentions = new Set();
    const links = new Set();

    const entities = Array.isArray(msg.text_entities) ? msg.text_entities : [];

    if (entities.length > 0) {
      for (const ent of entities) {
        const t = ent.text || '';
        const etype = ent.type || 'plain';
        rawParts.push(t);
        if (etype === 'spoiler' && t.trim()) spoilers.push(t.trim());
        if (etype === 'mention' && t.trim()) mentions.add(t.trim());
        if (etype === 'link' || etype === 'text_link') {
          const href = (ent.href || t || '').trim();
          if (href) links.add(href);
        }
      }
    } else if (typeof msg.text === 'string') {
      rawParts.push(msg.text);
    } else if (Array.isArray(msg.text)) {
      for (const item of msg.text) {
        if (typeof item === 'string') {
          rawParts.push(item);
        } else if (item && typeof item === 'object') {
          const t = item.text || '';
          rawParts.push(t);
          if (item.type === 'spoiler' && t.trim()) spoilers.push(t.trim());
          if (item.type === 'mention' && t.trim()) mentions.add(t.trim());
          if (item.type === 'link' || item.type === 'text_link') {
            const href = (item.href || t || '').trim();
            if (href) links.add(href);
          }
        }
      }
    }

    const displayText = rawParts.join('').trim();

    BARE_LINK_RE.lastIndex = 0;
    const urlMatches = displayText.match(BARE_LINK_RE) || [];
    for (const rawUrl of urlMatches) {
      const u = rawUrl.replace(/^[\s(]+/, '').replace(/[.,;:!?)]+$/, '');
      if (u) links.add(u);
    }

    const mentionMatches = displayText.match(/@[a-zA-Z0-9_]{3,}/g) || [];
    for (const m of mentionMatches) mentions.add(m);

    return {
      displayText,
      fullText: normalizeHomoglyphs(displayText),
      spoilers,
      mentions: Array.from(mentions),
      links: Array.from(links),
    };
  }

  function parseOwnHandles(input) {
    if (!input) return [];
    const list = Array.isArray(input) ? input : String(input).split(/[,;\s]+/);
    return list
      .map(function (s) {
        return String(s).replace(/^@/, '').replace(/^https?:\/\//i, '').trim().toLowerCase();
      })
      .filter(Boolean);
  }

  function isOwnHandleOrLink(item, ownHandles) {
    if (!ownHandles || ownHandles.length === 0) return false;
    const low = String(item).toLowerCase().replace(/^https?:\/\//, '').replace(/^@/, '');
    for (const h of ownHandles) {
      if (
        low === h ||
        low === 't.me/' + h ||
        low.indexOf('t.me/' + h + '/') === 0 ||
        low.indexOf('t.me/' + h + '?') === 0 ||
        low.indexOf(h) === 0
      ) {
        return true;
      }
    }
    return false;
  }

  function inDateRange(dateStr, dFrom, dTo) {
    if (!dateStr) return false;
    const dt = String(dateStr).substring(0, 10);
    if (dFrom && dt < dFrom) return false;
    if (dTo && dt > dTo) return false;
    return true;
  }

  function runPatternRule(rule, fullText) {
    if (!rule.pattern) return [];
    rule.pattern.lastIndex = 0;
    const found = [];
    let execRes;
    while ((execRes = rule.pattern.exec(fullText)) !== null) {
      const rawMatched = execRes[0];
      const cleaned = rawMatched.replace(/^[^а-яёa-z0-9#]+/i, '').trim();
      if (!cleaned) continue;

      // Контекстные исключения для price_payment: «цена» в кавычках и «без оплаты»
      if (rule.id === 'price_payment') {
        if (/^цен[аыуе]$/i.test(cleaned)) {
          const chBefore = fullText.charAt(execRes.index);
          const chAfter = fullText.charAt(execRes.index + rawMatched.length);
          if ((chBefore === '"' || chBefore === '«' || chBefore === '“') &&
              (chAfter === '"' || chAfter === '»' || chAfter === '”')) {
            continue;
          }
        }
        if (/^оплат[а-яё]*$/i.test(cleaned)) {
          const beforePay = fullText.slice(Math.max(0, execRes.index - 12), execRes.index + 1);
          if (/без\s*$/i.test(beforePay)) continue;
        }
      }

      // Контекстные исключения для direct_cta
      if (rule.id === 'direct_cta') {
        const before = fullText.slice(Math.max(0, execRes.index - 20), execRes.index);
        const after = fullText.slice(execRes.index + rawMatched.length, execRes.index + rawMatched.length + 55);
        if (/^приходите/i.test(cleaned) && /когда\s+вы\s*$/i.test(before)) continue;
        if (/^приглаша/i.test(cleaned) && /^[^.\n]{0,45}(?:поразмышлять|подумать|обсудить\s+в\s+коммент)/i.test(after)) continue;
      }

      found.push(cleaned);
    }
    return Array.from(new Set(found));
  }

  function classifyRisk(msg, options) {
    const opts = options || {};
    const ownHandles = parseOwnHandles(opts.ownHandles || opts.channelUsername || '');
    const { displayText, fullText, spoilers, links, mentions } = parseMessageText(msg);

    const highLabels = [];
    const medLabels = [];
    const matched = []; // { label, risk, text }

    // 1. HIGH regex-правила
    for (const rule of RULES.HIGH) {
      if (!rule.pattern) continue;
      const uniqueWords = runPatternRule(rule, fullText);
      if (uniqueWords.length > 0) {
        highLabels.push(rule.id);
        for (const w of uniqueWords) {
          matched.push({ label: rule.id, risk: 'HIGH', text: w });
        }
      }
    }

    // 2. HIGH: referral_utm
    const refLinks = links.filter(function (lnk) {
      return /(?:[?&](?:utm_source|utm_medium|utm_campaign|ref|partner|aff)=)/i.test(lnk);
    });
    if (refLinks.length > 0) {
      highLabels.push('referral_utm');
      for (const rl of refLinks) {
        matched.push({ label: 'referral_utm', risk: 'HIGH', text: rl });
      }
    }

    // 3. MEDIUM regex-правила (direct_cta, promo_hashtag)
    for (const rule of RULES.MEDIUM) {
      if (!rule.pattern) continue;
      const uniqueWords = runPatternRule(rule, fullText);
      if (uniqueWords.length > 0) {
        medLabels.push(rule.id);
        for (const w of uniqueWords) {
          matched.push({ label: rule.id, risk: 'MEDIUM', text: w });
        }
      }
    }

    // 4. MEDIUM: spoiler_cta
    const spoilerHits = spoilers.filter(function (s) {
      return /(?:записаться|запись\s+на|консультац|курс|стоимост|оплат|в\s+личк|в\s+лс|@[a-z0-9_]{3,})/i.test(normalizeHomoglyphs(s));
    });
    if (spoilerHits.length > 0) {
      medLabels.push('spoiler_cta');
      matched.push({ label: 'spoiler_cta', risk: 'MEDIUM', text: spoilerHits[0].substring(0, 80) });
    }

    // 5. MEDIUM: external_link (ссылки + чужие @ники, исключая свои)
    const extItems = [];
    for (const lnk of links) {
      if (!/^(?:https?:\/\/|(?:t\.me|vk\.com|vk\.ru|taplink\.cc|youtube\.com|youtu\.be|instagram\.com|dzen\.ru|wa\.me)\/)/i.test(lnk)) continue;
      if (isOwnHandleOrLink(lnk, ownHandles)) continue;
      extItems.push(lnk);
    }
    for (const mnt of mentions) {
      if (isOwnHandleOrLink(mnt, ownHandles)) continue;
      extItems.push(mnt);
    }
    const uniqueExt = Array.from(new Set(extItems));
    if (uniqueExt.length > 0) {
      medLabels.push('external_link');
      for (const ex of uniqueExt) {
        matched.push({ label: 'external_link', risk: 'MEDIUM', text: ex });
      }
    }

    // 6. MEDIUM: channel_repost
    if (msg.forwarded_from && String(msg.forwarded_from_id || '').indexOf('channel') === 0) {
      medLabels.push('channel_repost');
      matched.push({ label: 'channel_repost', risk: 'MEDIUM', text: 'Репост из: ' + msg.forwarded_from });
    }

    let riskLevel = 'LOW';
    if (highLabels.length > 0) riskLevel = 'HIGH';
    else if (medLabels.length > 0) riskLevel = 'MEDIUM';

    return {
      id: msg.id,
      date: msg.date ? String(msg.date).substring(0, 10) : '',
      rawDate: msg.date || '',
      riskLevel,
      highLabels,
      medLabels,
      matched,
      displayText,
      fullText,
      spoilers,
      links,
      mentions,
    };
  }

  const api = {
    RULES_VERSION,
    RULE_LABELS,
    RULES,
    normalizeHomoglyphs,
    parseMessageText,
    inDateRange,
    classifyRisk,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.FasChecker = api;
    global.RULES_VERSION = RULES_VERSION;
    global.RULE_LABELS = RULE_LABELS;
    global.RULES = RULES;
    global.normalizeHomoglyphs = normalizeHomoglyphs;
    global.parseMessageText = parseMessageText;
    global.inDateRange = inDateRange;
    global.classifyRisk = classifyRisk;
  }
})(typeof window !== 'undefined' ? window : globalThis);
