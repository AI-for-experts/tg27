(function (global) {
  'use strict';

  const RULES_VERSION = '2026.12.4';

  const HOMOGLYPHS_MAP = {
    'α': 'а', 'β': 'в', 'ε': 'е', 'η': 'н', 'ι': 'и', 'κ': 'к',
    'μ': 'м', 'ν': 'н', 'ο': 'о', 'ρ': 'р', 'σ': 'с', 'τ': 'т',
    'υ': 'у', 'χ': 'х', 'ω': 'ш',
    'a': 'а', 'c': 'с', 'e': 'е', 'k': 'к', 'm': 'м', 'o': 'о',
    'p': 'р', 't': 'т', 'x': 'х', 'y': 'у', 'h': 'н',
  };

  const GREEK_RE = /[αβεηικμνορστυχω]/g;
  const MIXED_WORD_RE = /[а-яё]*[a-z][а-яё]+|[а-яё]+[a-z][а-яё]*/gi;

  function normalizeHomoglyphs(text) {
    if (!text) return '';
    let res = String(text).toLowerCase().replace(GREEK_RE, ch => HOMOGLYPHS_MAP[ch] || ch);
    res = res.replace(MIXED_WORD_RE, word =>
      word.replace(/[acekmoptxyh]/g, ch => HOMOGLYPHS_MAP[ch] || ch)
    );
    return res;
  }

  const RULE_LABELS = {
    price_payment: 'Цена или оплата',
    discount_promo: 'Скидка, акция или бонус',
    urgency_deficit: 'Дефицит или срок',
    erid_marking: 'ERID и маркировка',
    repost_for_bonus: 'Репост за бонус',
    referral_utm: 'Реферальная / UTM-ссылка',
    direct_cta: 'Призыв записаться',
    promo_hashtag: 'Продающий хэштег',
    spoiler_cta: 'Призыв под спойлером',
    external_link: 'Внешняя ссылка или чужой @ник',
    channel_repost: 'Репост другого канала',
  };

  const RULES = {
    HIGH: [
      {
        id: 'price_payment',
        desc: RULE_LABELS.price_payment,
        pattern: /\d{1,3}(?:[\s\u00A0.,]\d{3})+\s*(?:₽|руб\.?|р\.?(?=$|[^а-яёa-z]))|\d{2,6}\s*(?:₽|руб\.?|р\.?(?=$|[^а-яёa-z])|т\.?\s*р\.?|тыс\.?\s*руб\.?)|(?:^|[^а-яё])(?:оплат[а-яё]*(?!\s*[:—-]?\s*(?:безоплатн|бесплатн))|предоплат[а-яё]*|стоимост[а-яё]*|тариф[а-яё]*(?!\s+(?:анти|тайм)[-\s]?кафе)|прайс[а-яё]*|цен[аыуе]|абонемент[а-яё]*|аванс[а-яё]*|предброн[а-яё]*|донейш[а-яё]*|донат[а-яё]*)(?=$|[^а-яё])/gi,
      },
      {
        id: 'discount_promo',
        desc: RULE_LABELS.discount_promo,
        pattern: /(?:^|[^а-яё])(?:скидк[а-яё]*|промокод[а-яё]*|акци[яией]|ранн[яе][а-яё]*\s+(?:стоимост|цен)[а-яё]*|специальн[а-яё]*\s+(?:цен|услови|предложен)[а-яё]*|спецуслови[а-яё]*|выгодн[а-яё]*\s+(?:стоимост|цен)[а-яё]*|(?:по\s+самой\s+)?низк[а-яё]*\s+цен[а-яё]*|подар[оа]к[а-яё]*\s+(?:кажд|участник|при\s+оплат|к\s+курс)|розыгрыш[а-яё]*|бесплатн[а-яё]*\s+вход)(?=$|[^а-яё])/gi,
      },
      {
        id: 'urgency_deficit',
        desc: RULE_LABELS.urgency_deficit,
        pattern: /(?:^|[^а-яё])(?:остал[а-яё]*\s+(?:всего\s+|только\s+|лишь\s+)?\d*\s*(?:мест|билет)[а-яё]*|ещ[ёе]\s+\d+\s*(?:мест|билет|дн)[а-яё]*|перв[а-яё]*\s+\d+\s*(?:мест|билет)[а-яё]*|последн[а-яё]*\s+(?:мест|билет)[а-яё]*|мест[а]?\s+(?:ограничен[а-яё]*|тают)|количеств[а-яё]*\s+(?:мест|билетов)\s+ограничен[а-яё]*|успей[а-яё]*|прямо\s+сейчас|(?:при\s+(?:оплате|бронировании)|действует)\s+(?:сегодня|завтра|на\s+этой\s+неделе|до\s+\d{1,2})|до\s+\d{1,2}(?:\.\d{2}|\s+(?:янв|фев|мар|апр|ма[яй]|июн|июл|авг|сен|окт|ноя|дек)[а-яё]*)\s*[—–-]?\s*\d{3,6}|только\s+(?:сегодня|завтра|до\s+\d{1,2}\s+(?:янв|фев|мар|апр|ма[яй]|июн|июл|авг|сен|окт|ноя|дек)[а-яё]*)|(?:пред|пере)анонс[а-яё]*)/gi,
      },
      {
        id: 'erid_marking',
        desc: RULE_LABELS.erid_marking,
        pattern: /(?:^|[^a-zа-яё])erid(?=$|[^a-zа-яё])|маркировк[а-яё]*|рекламодател[а-яё]*/gi,
      },
      {
        id: 'repost_for_bonus',
        desc: RULE_LABELS.repost_for_bonus,
        pattern: /(?:за\s+репост|репост.{0,45}в\s+сторис)/gi,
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
        pattern: /(?:^|[^а-яё])(?:запис(?:аться|ыва[а-яё]*|ь\s+(?:на|в|через|по|у)|и\s+(?:на|в|через|пиш))|(?:для|на)\s+запис[иь]|бронирован[а-яё]*|брон[иь]\s+мест[а-яё]*|заня[а-яё]*\s+мест[а-яё]*|забира[а-яё]*\s+билет[а-яё]*|впис[а-яё]*ться|приглаша(?:ю|ем)|приходите(?!\s+к\s+(?:определ|уровн|вывод|мысл|пониман|тому|себе))|пиши(?:те)?\s+в\s+(?:личк|лс|личн)[а-яё]*|купи(?:ть|те)?\s+(?:билет|курс|участие|доступ|место)[а-яё]*)/gi,
      },
      {
        id: 'promo_hashtag',
        desc: RULE_LABELS.promo_hashtag,
        pattern: /#(?:онлайн[_-]?курс|курс[а-яё]*|мини[_-]?курс|акци[яи]|скидк[аи]|распродаж[аи]|промокод|марафон|интенсив|запись|набор|вебинар)(?=$|[^а-яёa-z0-9_])/gi,
      },
      { id: 'spoiler_cta', desc: RULE_LABELS.spoiler_cta },
      { id: 'external_link', desc: RULE_LABELS.external_link },
      { id: 'channel_repost', desc: RULE_LABELS.channel_repost },
    ],
  };

  function parseOwnHandles(str) {
    if (!str) return [];
    return String(str)
      .split(/[,;\s]+/)
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
      .map(s => {
        let clean = s.replace(/^https?:\/\//, '').replace(/^www\./, '');
        if (clean.startsWith('t.me/')) {
          clean = clean.slice(5).replace(/[/?#].*$/, '');
        } else if (clean.startsWith('@')) {
          clean = clean.slice(1);
        }
        return clean.replace(/\/+$/, '');
      })
      .filter(Boolean);
  }

  function isOwnLink(lnk, ownHandles) {
    if (!ownHandles.length) return false;
    const low = lnk.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
    return ownHandles.some(h =>
      low === h ||
      low.startsWith(h + '/') ||
      low.startsWith(h + '?') ||
      low === 't.me/' + h ||
      low.startsWith('t.me/' + h + '/') ||
      low.startsWith('t.me/' + h + '?')
    );
  }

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

    const urlMatches = displayText.match(
      /(?:https?:\/\/[^\s<>()]+|(?:^|[\s(])(?:t\.me|vk\.com|vk\.ru|taplink\.cc|youtube\.com|youtu\.be|instagram\.com|dzen\.ru|wa\.me)\/[a-zA-Z0-9_\/?=&.%-]+)/gi
    ) || [];
    for (const raw of urlMatches) {
      const cleaned = raw.replace(/^[\s(]+/, '').replace(/[.,;:!?)]+$/, '');
      if (cleaned) links.add(cleaned);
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

  function inDateRange(dateStr, dFrom, dTo) {
    if (!dateStr) return false;
    const dt = String(dateStr).substring(0, 10);
    if (dFrom && dt < dFrom) return false;
    if (dTo && dt > dTo) return false;
    return true;
  }

  function classifyRisk(msg, options) {
    const opts = options || {};
    const ownHandles = parseOwnHandles(opts.ownHandles || opts.channelUsername || '');
    const { displayText, fullText, spoilers, links, mentions } = parseMessageText(msg);

    const highLabels = [];
    const medLabels = [];
    const matched = [];

    for (const rule of RULES.HIGH) {
      if (!rule.pattern) continue;
      rule.pattern.lastIndex = 0;
      const matches = fullText.match(rule.pattern);
      if (matches && matches.length > 0) {
        const uniq = Array.from(new Set(matches.map(s => s.replace(/^[^а-яёa-z0-9#]+/i, '').trim()).filter(Boolean)));
        if (uniq.length > 0) {
          highLabels.push(rule.id);
          for (const w of uniq) matched.push({ label: rule.id, risk: 'HIGH', text: w });
        }
      }
    }

    const refLinks = links.filter(lnk => /[?&](?:utm_source|utm_medium|utm_campaign|ref|partner|aff)=/i.test(lnk));
    if (refLinks.length > 0) {
      highLabels.push('referral_utm');
      for (const l of refLinks) matched.push({ label: 'referral_utm', risk: 'HIGH', text: l });
    }

    for (const rule of RULES.MEDIUM) {
      if (!rule.pattern) continue;
      rule.pattern.lastIndex = 0;
      const matches = fullText.match(rule.pattern);
      if (matches && matches.length > 0) {
        const uniq = Array.from(new Set(matches.map(s => s.replace(/^[^а-яёa-z0-9#]+/i, '').trim()).filter(Boolean)));
        if (uniq.length > 0) {
          medLabels.push(rule.id);
          for (const w of uniq) matched.push({ label: rule.id, risk: 'MEDIUM', text: w });
        }
      }
    }

    const spoilerHits = spoilers.filter(s =>
      /(?:записаться|запись\s+на|консультац|курс|стоимост|оплат|в\s+личк|в\s+лс|@[a-z0-9_]{3,})/i.test(normalizeHomoglyphs(s))
    );
    if (spoilerHits.length > 0) {
      medLabels.push('spoiler_cta');
      matched.push({ label: 'spoiler_cta', risk: 'MEDIUM', text: spoilerHits[0].substring(0, 70) });
    }

    const extLinks = links.filter(lnk => !isOwnLink(lnk, ownHandles));
    const extMentions = mentions.filter(m => !ownHandles.includes(m.slice(1).toLowerCase()));
    if (extLinks.length > 0 || extMentions.length > 0) {
      medLabels.push('external_link');
      for (const l of extLinks.slice(0, 3)) matched.push({ label: 'external_link', risk: 'MEDIUM', text: l });
      for (const m of extMentions.slice(0, 3)) matched.push({ label: 'external_link', risk: 'MEDIUM', text: m });
    }

    if (msg.forwarded_from && String(msg.forwarded_from_id || '').startsWith('channel')) {
      medLabels.push('channel_repost');
      matched.push({ label: 'channel_repost', risk: 'MEDIUM', text: msg.forwarded_from });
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
      extLinks,
      extMentions,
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
  }
})(typeof window !== 'undefined' ? window : globalThis);