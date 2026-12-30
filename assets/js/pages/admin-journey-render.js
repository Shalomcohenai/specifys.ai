/**
 * Pure helpers + DOM render for the admin journey report (Hebrew RTL).
 * Safe for node:test (helpers) and browser (renderReport).
 */

export const STEP_LABELS_HE = Object.freeze({
  visit: 'ביקור',
  wizard_started: 'התחלת אשף',
  spec_generated: 'יצירת מפרט',
  signup_completed: 'הרשמה',
  payment_completed: 'תשלום',
  workspace_opened: 'פתיחת Workspace',
  brief_opened: 'פתיחת Brief',
  agents_md_copied: 'העתקת AGENTS.md',
  ask_ai_used: 'שימוש ב־Ask AI',
  pro_cta_clicked: 'לחיצה על Pro'
});

export const GOAL_LABELS_HE = Object.freeze({
  visitors: 'מבקרים',
  wizard_starts: 'התחלות אשף',
  generated_specs: 'מפרטים שנוצרו',
  signups: 'הרשמות'
});

export function formatRate(value) {
  if (value == null || Number.isNaN(value)) return '—';
  const n = Math.min(100, Number(value));
  return `${n % 1 === 0 ? n : n.toFixed(1)}%`;
}

export function formatCount(value) {
  if (value == null) return '0';
  return String(value);
}

export function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function methodologyHe(reportMethodologyHe) {
  return (
    reportMethodologyHe ||
    'במסלול הראשי מוצג מספר האנשים שעברו את כל השלבים עד כאן (קבוצה), ולצידו סך כל מי שהגיעו לשלב הזה בכל דרך; אנשים מחוברים לפי חשבון מחובר (uid), ותשלום שלא ניתן לשייך מסומן כלא-מקושר ולא כמבקר חדש.'
  );
}

function el(doc, tag, attrs = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child == null) continue;
    if (typeof child === 'string') node.appendChild(doc.createTextNode(child));
    else node.appendChild(child);
  }
  return node;
}

/**
 * Render a full report into root. Clears previous content.
 */
export function renderReport(root, report, options = {}) {
  const doc = root.ownerDocument || document;
  root.replaceChildren();

  const fixture = Boolean(options.fixture || report?.meta?.fixture);
  if (fixture) {
    root.appendChild(
      el(doc, 'div', {
        className: 'journey-fixture-banner',
        'data-testid': 'fixture-banner',
        text: 'נתוני בדיקה (test fixtures) — לא נתוני ייצור'
      })
    );
  }

  if (!report || report.error) {
    root.appendChild(
      el(doc, 'div', {
        className: 'journey-state journey-state-error',
        'data-testid': 'journey-error',
        text: report?.errorMessage || 'לא הצלחנו לטעון את דוח המסע. נסו שוב.'
      })
    );
    return;
  }

  if (report.dataUnavailable || report.meta?.dataUnavailable) {
    const idx = report.meta?.indexRequired;
    const detail = report.meta?.queryError || report.meta?.failedQuery?.note || '';
    root.appendChild(
      el(doc, 'div', {
        className: 'journey-state journey-state-error',
        'data-testid': 'journey-query-error',
        text: idx
          ? `לא ניתן לטעון את הדוח: חסר אינדקס Firestore או שהשאילתה נכשלה. GitHub Actions לא פורס אינדקסים — יש לפרוס אותם ידנית. ${detail}`
          : `לא ניתן לטעון את הדוח (שגיאת שאילתה). לא מוצגים אפסים במקום נתונים. ${detail}`
      })
    );
    return;
  }

  if (report.meta?.empty) {
    root.appendChild(
      el(doc, 'div', {
        className: 'journey-state journey-state-empty',
        'data-testid': 'journey-empty',
        text: 'המדידה עדיין לא אספה נתונים. כש־Track A יתחיל לכתוב ל־journey_events, המספרים יופיעו כאן.'
      })
    );
    return;
  }

  const meta = report.meta || {};
  const traffic = report.traffic || {};

  // Meta strip
  const metaStrip = el(doc, 'div', { className: 'journey-meta-strip', 'data-testid': 'journey-meta' });
  metaStrip.appendChild(
    el(doc, 'p', {
      text: `טווח: ${meta.range?.fromDay || '—'} → ${meta.range?.toDay || '—'} · אזור זמן Asia/Jerusalem`
    })
  );
  if (meta.firstDataDay) {
    metaStrip.appendChild(
      el(doc, 'p', {
        'data-testid': 'first-data-day',
        text: `יום הנתונים הראשון: ${meta.firstDataDay}`
      })
    );
  }
  if (meta.truncated) {
    metaStrip.appendChild(
      el(doc, 'p', {
        className: 'journey-truncation',
        'data-testid': 'truncation-notice',
        text: `התוצאה קוצרה: נסרקו ${meta.scannedEvents} אירועים (מקסימום ${meta.maxEvents}).`
      })
    );
  }
  if (meta.smallSample) {
    metaStrip.appendChild(
      el(doc, 'p', {
        className: 'journey-small-sample',
        'data-testid': 'small-sample',
        text: `זהירות מדגם קטן: פחות מ־${meta.smallSampleThreshold} מבקרים ייחודיים — שיעורי המרה עלולים להטעות.`
      })
    );
  }
  root.appendChild(metaStrip);

  // Traffic totals (always visible) + toggle
  const trafficBox = el(doc, 'section', {
    className: 'journey-traffic',
    'data-testid': 'traffic-totals',
    'aria-label': 'סינון תעבורה'
  });
  const totals = traffic.totals || {};
  trafficBox.appendChild(
    el(doc, 'h2', { text: 'תעבורה' })
  );
  trafficBox.appendChild(
    el(doc, 'p', {
      className: 'journey-traffic-totals',
      html: `אנושיים: <strong data-testid="total-human">${formatCount(totals.human)}</strong>
        · חשוד כבוט: <strong data-testid="total-bot">${formatCount(totals.suspected_bot)}</strong>
        · פנימי: <strong data-testid="total-internal">${formatCount(totals.internal)}</strong>
        · אנשים: <strong data-testid="total-raw">${formatCount(totals.raw)}</strong>
        · תשלומים לא-מקושרים: <strong data-testid="total-unlinked">${formatCount(totals.unlinkedPayments || meta.unlinkedPayments || 0)}</strong>`
    })
  );
  const toggleLabel = el(doc, 'label', { className: 'journey-traffic-toggle' });
  const toggle = el(doc, 'input', {
    type: 'checkbox',
    id: 'journey-traffic-all',
    'data-testid': 'traffic-toggle'
  });
  if (traffic.activeFilter === 'all') toggle.checked = true;
  toggleLabel.appendChild(toggle);
  toggleLabel.appendChild(doc.createTextNode(' הצג את כל סוגי התעבורה (לא רק אנושיים)'));
  trafficBox.appendChild(toggleLabel);
  root.appendChild(trafficBox);

  // Main funnel
  const funnelSection = el(doc, 'section', {
    className: 'journey-funnel',
    'data-testid': 'main-funnel',
    'aria-label': 'מסלול ראשי'
  });
  funnelSection.appendChild(el(doc, 'h2', { text: 'מסלול ראשי' }));
  funnelSection.appendChild(
    el(doc, 'p', {
      className: 'journey-method',
      'data-testid': 'methodology',
      text: methodologyHe(meta.methodologyHe)
    })
  );
  const funnelList = el(doc, 'ol', { className: 'journey-funnel-list' });
  for (const step of report.funnel || []) {
    const cohort = step.cohort != null ? step.cohort : step.count;
    const total = step.total != null ? step.total : step.count;
    const li = el(doc, 'li', {
      className: 'journey-funnel-step',
      'data-testid': `funnel-step-${step.step}`
    });
    li.appendChild(
      el(doc, 'div', {
        className: 'journey-funnel-label',
        text: STEP_LABELS_HE[step.step] || step.step
      })
    );
    li.appendChild(
      el(doc, 'div', {
        className: 'journey-funnel-count',
        'data-testid': `funnel-count-${step.step}`,
        text: formatCount(cohort)
      })
    );
    li.appendChild(
      el(doc, 'div', {
        className: 'journey-funnel-total',
        'data-testid': `funnel-total-${step.step}`,
        text: `סה״כ בשלב: ${formatCount(total)}`
      })
    );
    if (step.rateFromPrevious != null) {
      li.appendChild(
        el(doc, 'div', {
          className: 'journey-funnel-rate',
          'data-testid': `funnel-rate-${step.step}`,
          text: `מהשלב הקודם (קבוצה): ${formatRate(step.rateFromPrevious)}`
        })
      );
      li.appendChild(
        el(doc, 'div', {
          className: 'journey-funnel-drop',
          text: `נטישה: ${formatCount(step.dropOffCount)} (${formatRate(step.dropOffRate)})`
        })
      );
    }
    funnelList.appendChild(li);
  }
  funnelSection.appendChild(funnelList);
  root.appendChild(funnelSection);

  // Product usage
  const usageSection = el(doc, 'section', {
    className: 'journey-usage',
    'data-testid': 'product-usage',
    'aria-label': 'שימוש במוצר'
  });
  usageSection.appendChild(el(doc, 'h2', { text: 'שימוש במוצר (לא מסודר במסלול)' }));
  const usageGrid = el(doc, 'div', { className: 'journey-usage-grid' });
  for (const item of report.productUsage || []) {
    const card = el(doc, 'div', {
      className: 'journey-usage-item',
      'data-testid': `usage-${item.step}`
    });
    card.appendChild(el(doc, 'div', { className: 'journey-usage-label', text: STEP_LABELS_HE[item.step] || item.step }));
    card.appendChild(el(doc, 'div', { className: 'journey-usage-count', text: formatCount(item.count) }));
    card.appendChild(
      el(doc, 'div', {
        className: 'journey-usage-rate',
        text: `מביקור: ${formatRate(item.rateFromVisit)}`
      })
    );
    usageGrid.appendChild(card);
  }
  usageSection.appendChild(usageGrid);
  root.appendChild(usageSection);

  // Goals
  const goals = report.goals || {};
  const goalsSection = el(doc, 'section', {
    className: 'journey-goals',
    'data-testid': 'initial-goals',
    'aria-label': 'יעדים ראשוניים'
  });
  goalsSection.appendChild(el(doc, 'h2', { text: 'יעדים ראשוניים (14 יום מתחילת המדידה)' }));
  if (goals.windowFromDay) {
    goalsSection.appendChild(
      el(doc, 'p', {
        text: `חלון: ${goals.windowFromDay} → ${goals.windowToDay}`
      })
    );
  }
  const goalsGrid = el(doc, 'div', { className: 'journey-goals-grid' });
  for (const key of ['visitors', 'wizard_starts', 'generated_specs', 'signups']) {
    const item = el(doc, 'div', { className: 'journey-goal-item', 'data-testid': `goal-${key}` });
    item.appendChild(el(doc, 'div', { className: 'journey-goal-label', text: GOAL_LABELS_HE[key] }));
    item.appendChild(
      el(doc, 'div', {
        className: 'journey-goal-value',
        text: `${formatCount(goals.actual?.[key])} / ${formatCount(goals.targets?.[key])}`
      })
    );
    item.appendChild(
      el(doc, 'div', {
        className: 'journey-goal-progress',
        text: formatRate(goals.progress?.[key])
      })
    );
    const bar = el(doc, 'div', { className: 'journey-goal-bar', role: 'presentation' });
    const fill = el(doc, 'div', { className: 'journey-goal-bar-fill' });
    fill.style.width = `${Math.min(100, Number(goals.progress?.[key]) || 0)}%`;
    bar.appendChild(fill);
    item.appendChild(bar);
    goalsGrid.appendChild(item);
  }
  goalsSection.appendChild(goalsGrid);
  root.appendChild(goalsSection);

  // Sources
  const sourcesSection = el(doc, 'section', {
    className: 'journey-sources',
    'data-testid': 'sources-table',
    'aria-label': 'מקורות'
  });
  sourcesSection.appendChild(el(doc, 'h2', { text: 'מקורות' }));
  const tableWrap = el(doc, 'div', { className: 'journey-table-wrap' });
  const table = el(doc, 'table', { className: 'journey-table' });
  const thead = el(doc, 'thead');
  thead.appendChild(
    el(doc, 'tr', {}, [
      el(doc, 'th', { text: 'source' }),
      el(doc, 'th', { text: 'medium' }),
      el(doc, 'th', { text: 'campaign' }),
      el(doc, 'th', { text: 'content' }),
      el(doc, 'th', { text: 'מבקרים' }),
      el(doc, 'th', { text: 'מפרטים' }),
      el(doc, 'th', { text: 'הרשמות' }),
      el(doc, 'th', { text: 'תשלומים' })
    ])
  );
  table.appendChild(thead);
  const tbody = el(doc, 'tbody');
  for (const row of report.sources || []) {
    tbody.appendChild(
      el(doc, 'tr', {}, [
        el(doc, 'td', { text: row.source }),
        el(doc, 'td', { text: row.medium }),
        el(doc, 'td', { text: row.campaign }),
        el(doc, 'td', { text: row.content }),
        el(doc, 'td', { text: formatCount(row.visitors) }),
        el(doc, 'td', { text: formatCount(row.specs) }),
        el(doc, 'td', { text: formatCount(row.signups) }),
        el(doc, 'td', { text: formatCount(row.payments) })
      ])
    );
  }
  if (!(report.sources || []).length) {
    tbody.appendChild(
      el(doc, 'tr', {}, [el(doc, 'td', { colSpan: '8', text: 'אין מקורות בטווח שנבחר' })])
    );
  }
  table.appendChild(tbody);
  tableWrap.appendChild(table);
  sourcesSection.appendChild(tableWrap);
  root.appendChild(sourcesSection);

  // Devices
  const devices = report.devices || {};
  const deviceSection = el(doc, 'section', {
    className: 'journey-devices',
    'data-testid': 'device-split',
    'aria-label': 'מכשירים'
  });
  deviceSection.appendChild(el(doc, 'h2', { text: 'מכשירים (ביקורים)' }));
  deviceSection.appendChild(
    el(doc, 'p', {
      html: `נייד: <strong>${formatCount(devices.mobile)}</strong>
        · דסקטופ: <strong>${formatCount(devices.desktop)}</strong>
        · טאבלט: <strong>${formatCount(devices.tablet)}</strong>`
    })
  );
  root.appendChild(deviceSection);

  // Daily trend
  const dailySection = el(doc, 'section', {
    className: 'journey-daily',
    'data-testid': 'daily-trend',
    'aria-label': 'מגמה יומית'
  });
  dailySection.appendChild(el(doc, 'h2', { text: 'מגמה יומית' }));
  const dailyWrap = el(doc, 'div', { className: 'journey-table-wrap' });
  const dailyTable = el(doc, 'table', { className: 'journey-table' });
  dailyTable.appendChild(
    el(doc, 'thead', {}, [
      el(doc, 'tr', {}, [
        el(doc, 'th', { text: 'יום' }),
        el(doc, 'th', { text: 'מבקרים' }),
        el(doc, 'th', { text: 'אשף' }),
        el(doc, 'th', { text: 'מפרטים' }),
        el(doc, 'th', { text: 'הרשמות' }),
        el(doc, 'th', { text: 'תשלומים' })
      ])
    ])
  );
  const dailyBody = el(doc, 'tbody');
  for (const day of report.daily || []) {
    dailyBody.appendChild(
      el(doc, 'tr', {}, [
        el(doc, 'td', { text: day.day }),
        el(doc, 'td', { text: formatCount(day.visitors) }),
        el(doc, 'td', { text: formatCount(day.wizard_starts) }),
        el(doc, 'td', { text: formatCount(day.specs) }),
        el(doc, 'td', { text: formatCount(day.signups) }),
        el(doc, 'td', { text: formatCount(day.payments) })
      ])
    );
  }
  dailyTable.appendChild(dailyBody);
  dailyWrap.appendChild(dailyTable);
  dailySection.appendChild(dailyWrap);
  root.appendChild(dailySection);

  // Feedback (plain text only)
  const feedbackSection = el(doc, 'section', {
    className: 'journey-feedback',
    'data-testid': 'feedback-list',
    'aria-label': 'פידבק אחרון'
  });
  feedbackSection.appendChild(el(doc, 'h2', { text: 'פידבק אחרון' }));
  const list = el(doc, 'ul', { className: 'journey-feedback-list' });
  const items = report.feedback || [];
  if (!items.length) {
    list.appendChild(el(doc, 'li', { text: 'אין פידבק בטווח שנבחר' }));
  } else {
    for (const item of items) {
      const li = el(doc, 'li', { className: 'journey-feedback-item' });
      li.appendChild(el(doc, 'p', { className: 'journey-feedback-text', text: String(item.text || '') }));
      const metaLine = [item.occurredAt ? item.occurredAt.slice(0, 10) : null, item.specMode]
        .filter(Boolean)
        .join(' · ');
      if (metaLine) li.appendChild(el(doc, 'p', { className: 'journey-feedback-meta', text: metaLine }));
      list.appendChild(li);
    }
  }
  feedbackSection.appendChild(list);
  root.appendChild(feedbackSection);
}
