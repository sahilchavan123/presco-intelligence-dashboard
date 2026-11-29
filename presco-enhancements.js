(function () {
  'use strict';

  const PANELS = {
    'p-revenue': { root: 'revenueDashboard', title: 'Revenue dashboard' },
    'p-payers': { root: 'payerDashboard', title: 'Payer dashboard' },
    'p-consultants': { root: 'consultantDashboard', title: 'Consultant dashboard' },
    'p-mkacq': { root: 'mkAcqDashboard', title: 'Patient acquisition' },
    'p-ipbill': { root: 'ipBillingDashboard', title: 'IP billing' },
    'p-erbill': { root: 'erBillingDashboard', title: 'ER module billing' },
    'p-pharmbill': { root: 'pharmacyBillingDashboard', title: 'Pharmacy billing' }
  };
  const GROUPS = Object.keys(PANELS).concat(['p-marketing', 'p-mkexec', 'p-mkrec', 'p-clov', 'p-clar', 'p-clpy', 'p-clrec', 'p-brc', 'p-newdoc', 'p-bdov', 'p-bdfc', 'p-bddp', 'p-bdwd', 'p-phov', 'p-phsa', 'p-phbr', 'p-phgr', 'p-phst', 'p-phit', 'p-phpo', 'p-phbi']);
  const logoSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 56"><circle cx="27" cy="28" r="17" fill="#22c7c9"/><path d="M27 18v20M17 28h20" fill="none" stroke="#fff" stroke-linecap="round" stroke-width="4"/><text x="50" y="30" fill="#0f1731" font-family="Arial,sans-serif" font-size="25" font-weight="700">Presco</text><text x="51" y="42" fill="#0f766e" font-family="Arial,sans-serif" font-size="7" font-weight="700" letter-spacing="1">HOSPITAL OPERATING SYSTEM</text></svg>';
  const logoSrc = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logoSvg);
  document.querySelectorAll('img[alt="Srikara Hospitals"]').forEach(img => {
    img.src = logoSrc;
    img.alt = 'Presco - Hospital Operating System';
  });
  const FILTERS = {};
  const GRAINS = { 'p-revenue': 'day' };
  let runtime = { data: null, store: null, getBillRows: null };
  const money = n => Number.isFinite(n)
    ? '₹' + Math.round(n).toLocaleString('en-IN')
    : '—';
  const integer = n => Number.isFinite(n) ? Math.round(n).toLocaleString('en-IN') : '—';
  const number = n => {
    const v = Number(n);
    return Number.isFinite(v) ? v : 0;
  };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const text = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const norm = value => text(value).toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const unique = values => Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
  const uniqueLabels = values => {
    const labels = new Map();
    values.map(text).filter(Boolean).forEach(value => {
      const key = norm(value);
      if (key && !labels.has(key)) labels.set(key, value);
    });
    return Array.from(labels.values()).sort((a, b) => a.localeCompare(b));
  };
  const iso = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';
  const addDays = (date, amount) => {
    const d = new Date(date + 'T00:00:00');
    d.setDate(d.getDate() + amount);
    return d.toISOString().slice(0, 10);
  };

  function allBillRows() {
    return typeof runtime.getBillRows === 'function' ? runtime.getBillRows() : [];
  }

  function latestDate() {
    const store = runtime.store || {};
    const dates = [runtime.data && runtime.data.asOf];
    ['opBills', 'adm', 'disc', 'opdDays'].forEach(key => {
      (store[key] || []).forEach(row => dates.push(row.date, row.ddate));
    });
    ((store.btReg && store.btReg.loads) || []).forEach(load => dates.push(load.to));
    return dates.map(iso).filter(Boolean).sort().pop() || new Date().toISOString().slice(0, 10);
  }

  function defaultFilters(panel) {
    const end = latestDate();
    return {
      from: addDays(end, -29),
      to: end,
      branch: '',
      department: '',
      consultant: '',
      type: '',
      payer: '',
      grain: GRAINS[panel] || 'month'
    };
  }

  function optionList(values, selected, allLabel) {
    return `<option value="">${esc(allLabel)}</option>` + values.map(value =>
      `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(value)}</option>`
    ).join('');
  }

  function branchOptions() {
    const store = runtime.store || {};
    const values = [];
    (store.opBills || []).forEach(row => values.push(row.loc));
    (store.adm || []).forEach(row => values.push(row.loc));
    (store.disc || []).forEach(row => values.push(row.loc));
    (store.opdDays || []).forEach(day => values.push(...Object.keys(day.locs || {})));
    allBillRows().forEach(row => values.push(row.loc));
    return uniqueLabels(values);
  }

  function departmentOptions() {
    const departments = (runtime.data && runtime.data.depts) || [];
    if (departments.length) return uniqueLabels(departments.map(row => row.name));
    const values = [];
    ((runtime.data && runtime.data.doctors) || []).forEach(row => values.push(row.dept));
    allBillRows().forEach(row => values.push(row.dept));
    (runtime.store && runtime.store.opdDays || []).forEach(day =>
      Object.keys(day.depts || {}).forEach(value => values.push(value))
    );
    return uniqueLabels(values);
  }

  function sourceConsultants() {
    const values = [];
    allBillRows().forEach(row => values.push(row.doc));
    (runtime.store && runtime.store.adm || []).forEach(row => values.push(row.cons));
    return uniqueLabels(values);
  }

  function filtersFor(panel) {
    const root = document.getElementById(PANELS[panel].root);
    const previous = FILTERS[panel] || defaultFilters(panel);
    if (!root) return previous;
    const next = Object.assign({}, previous);
    root.querySelectorAll('[data-filter]').forEach(control => {
      next[control.dataset.filter] = control.value;
    });
    return next;
  }

  function field(label, key, value, type) {
    return `<div class="mgmt-field"><label>${esc(label)}</label>
      <input type="${type || 'text'}" data-filter="${key}" aria-label="${esc(label)}" value="${esc(value)}"></div>`;
  }

  function selectField(label, key, value, values, allLabel) {
    return `<div class="mgmt-field"><label>${esc(label)}</label>
      <select data-filter="${key}" aria-label="${esc(label)}">${optionList(values, value, allLabel)}</select></div>`;
  }

  function controls(panel, filters, options) {
    const departments = options.departments || [];
    const branches = options.branches || [];
    const consultants = options.consultants || [];
    const payers = options.payers || [];
    const types = options.types || [];
    return `<div class="mgmt-controls">
      ${field('From', 'from', filters.from, 'date')}
      ${field('To', 'to', filters.to, 'date')}
      ${selectField('Branch', 'branch', filters.branch, branches, 'All branches')}
      ${departments.length ? selectField('Department', 'department', filters.department, departments, 'All departments') : ''}
      ${options.consultant !== false ? `<div class="mgmt-field"><label for="${panel}-consultant">Consultant</label>
        <input id="${panel}-consultant" type="search" data-filter="consultant" list="${panel}-consultants"
          value="${esc(filters.consultant)}" placeholder="All consultants" autocomplete="off">
        <datalist id="${panel}-consultants">${consultants.map(value => `<option value="${esc(value)}">`).join('')}</datalist></div>` : ''}
      ${types.length ? selectField('Type', 'type', filters.type, types, 'All types') : ''}
      ${options.payer !== false ? selectField('Payer type', 'payer', filters.payer, payers, 'All payer types') : ''}
      ${options.trend ? `<div class="mgmt-field"><label>Trend by</label>
        <select data-filter="grain" aria-label="Trend by">
          ${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([value, label]) =>
            `<option value="${value}"${filters.grain === value ? ' selected' : ''}>${label}</option>`).join('')}
        </select></div>` : ''}
      <div class="mgmt-actions"><button type="button" class="btn sm" data-action="apply">Apply filters</button>
        <button type="button" class="btn ghost sm" data-action="reset">Reset</button></div>
    </div>`;
  }

  const PAYER_TYPES = ['Cash', 'TPA', 'Insurance', 'Government schemes', 'PMJAY', 'Corporate', 'Other'];
  const REVENUE_TYPES = ['OPD / IPD / ER', 'IPD', 'OPD', 'ER', 'Pharmacy'];
  function payerType(name, companyType) {
    const label = `${text(companyType)} ${text(name)}`.toLowerCase();
    if (!text(name) && !text(companyType)) return 'Cash';
    if (/pmjay|pradhan mantri jan|ayushman/.test(label)) return 'PMJAY';
    if (/aarogya|arogyasri|government|govt|e\.?h\.?s|cghs|esi|scheme/.test(label)) return 'Government schemes';
    if (/\btpa\b|medi.?assist|health.?insurance.?tpa|third.?party/.test(label)) return 'TPA';
    if (/insurance|health plan|healthcare/.test(label)) return 'Insurance';
    if (/corporate|company|industry|employer/.test(label)) return 'Corporate';
    if (/cash|self.?pay|general|walk.?in/.test(label)) return 'Cash';
    return 'Other';
  }

  function normalizedFilters(filters) {
    return Object.assign({}, filters, {
      from: iso(filters.from),
      to: iso(filters.to),
      consultant: norm(filters.consultant),
      department: norm(filters.department)
    });
  }

  function inScope(row, filters, dimensions) {
    const f = normalizedFilters(filters);
    const date = iso(row[dimensions.date]);
    if (!date || (f.from && date < f.from) || (f.to && date > f.to)) return false;
    if (filters.branch && dimensions.branch && norm(row[dimensions.branch]) !== norm(filters.branch)) return false;
    if (f.consultant && dimensions.consultant && norm(row[dimensions.consultant]) !== f.consultant) return false;
    if (f.department && dimensions.department) {
      const department = text(row[dimensions.department]) ||
        (dimensions.consultant && docDepartment(row[dimensions.consultant]));
      if (norm(department) !== f.department) return false;
    }
    if (filters.payer && dimensions.payer &&
        payerType(row[dimensions.payer], dimensions.companyType && row[dimensions.companyType]) !== filters.payer) return false;
    return true;
  }

  function category(type) {
    const raw = text(type);
    const normalized = raw.replace(/^refund[-\s]*/i, '').replace(/[-\s](cancel|deleted)$/i, '');
    if (/^ER IP FINAL BILLS$/i.test(normalized)) return 'ER';
    if (/pharmacy/i.test(normalized)) return 'Pharmacy';
    if (/^IP .*?(final bill|general bill|package bill)$/i.test(normalized)) return 'IPD';
    if (/^(OP Bill|OP Corporate|Consultation|Corporate OP Consultation|Registration)$/i.test(normalized)) return 'OPD';
    return '';
  }

  function pharmacyService(type) {
    const value = norm(type);
    if (/\bcasual(?:ty|ity)\b|\bemergency\b/.test(value)) return 'casualty';
    if (/\bip\b|\binpatient\b/.test(value)) return 'ip';
    if (/\bop\b|\boutpatient\b/.test(value)) return 'op';
    return 'other';
  }

  function activeBillRow(row) {
    const status = text(row.st);
    return (!status || status === 'A') && !/[-\s](cancel|deleted)$/i.test(text(row.type));
  }

  function finalRevenueRows(filters) {
    return allBillRows().filter(row => {
      const billCategory = category(row.type);
      const matchesType = !filters.type ||
        (filters.type === 'OPD / IPD / ER'
          ? ['OPD', 'IPD', 'ER'].includes(billCategory)
          : billCategory === filters.type);
      return billCategory && activeBillRow(row) && matchesType && inScope(row, filters, {
        date: 'bdate', branch: 'loc', consultant: 'doc', department: 'dept',
        payer: 'cmp', companyType: 'ctype'
      });
    });
  }

  function renderBillingCategory(root, filters, config) {
    const store = runtime.store || {};
    const sourceCount = ((store.btReg && store.btReg.rows) || []).length;
    const categoryRows = allBillRows().filter(row =>
      category(row.type) === config.category && activeBillRow(row));
    const rows = categoryRows.filter(row => inScope(row, filters, { date: 'bdate', branch: 'loc' }));
    const available = sourceCount > 0;
    const totalPatients = uniquePatients(rows);
    const byType = groups(rows, row => row.type, row => row.net);
    const detailRows = byType.map(item => {
      const subset = rows.filter(row => row.type === item.label);
      const patients = uniquePatients(subset);
      return [
        item.label,
        integer(item.count),
        patients == null ? '—' : integer(patients),
        money(item.value),
        money(sum(subset, 'trcpt')),
        money(sum(subset, 'tout'))
      ];
    });
    const trend = trendRows(rows, filters.grain).map(item => ({
      label: filters.grain === 'month' ? item.label : item.label.slice(5),
      value: item.value
    }));
    const pharmacyCategories = [
      { key: 'op', label: 'OP Pharmacy' },
      { key: 'casualty', label: 'Casualty Pharmacy' },
      { key: 'ip', label: 'IP Pharmacy' }
    ];
    const pharmacySummary = config.category === 'Pharmacy' ? pharmacyCategories.map(item => {
      const sourceRows = categoryRows.filter(row => pharmacyService(row.type) === item.key);
      const subset = rows.filter(row => pharmacyService(row.type) === item.key);
      const patients = uniquePatients(subset);
      return [
        item.label,
        sourceRows.length ? integer(subset.length) : 'Not in register',
        sourceRows.length ? (patients == null ? '—' : integer(patients)) : '—',
        sourceRows.length ? money(sum(subset, 'net')) : '—',
        sourceRows.length ? money(sum(subset, 'trcpt')) : '—',
        sourceRows.length ? money(sum(subset, 'tout')) : '—'
      ];
    }) : [];
    if (config.category === 'Pharmacy' && categoryRows.some(row => pharmacyService(row.type) === 'other')) {
      const subset = rows.filter(row => pharmacyService(row.type) === 'other');
      const patients = uniquePatients(subset);
      pharmacySummary.push([
        'Other pharmacy',
        integer(subset.length),
        patients == null ? '—' : integer(patients),
        money(sum(subset, 'net')),
        money(sum(subset, 'trcpt')),
        money(sum(subset, 'tout'))
      ]);
    }
    const missingPharmacyCategories = config.category === 'Pharmacy'
      ? pharmacyCategories.filter(item => !categoryRows.some(row => pharmacyService(row.type) === item.key))
        .map(item => item.label)
      : [];
    const note = missingPharmacyCategories.length
      ? `${missingPharmacyCategories.join(' and ')} bill rows are not present in the loaded Bill Type register; load those bill types to report their amounts.`
      : config.note;
    root.innerHTML = `${sectionHeader(config.panel, config.title,
      'Billing amounts from the loaded Bill Type register, filtered by date range and branch.',
      available ? 'Loaded register' : 'Awaiting report upload')}
      ${controls(config.panel, filters, {
        branches: branchOptions(), departments: [], consultant: false, payer: false
      })}
      <div class="mgmt-kpis">
        ${metric('Net billed', available ? money(sum(rows, 'net')) : 'Awaiting report upload',
          'Sum of net amounts recorded for this billing category.', available ? '' : 'missing')}
        ${metric('Collected', available ? money(sum(rows, 'trcpt')) : 'Awaiting report upload',
          'Total receipt amount recorded in the register.', available ? '' : 'missing')}
        ${metric('Outstanding', available ? money(sum(rows, 'tout')) : 'Awaiting report upload',
          'Total outstanding due amount recorded in the register.', available ? '' : 'missing')}
        ${metric('Bill records', available ? integer(rows.length) : 'Awaiting report upload',
          'Active matching bill rows after filters.', available ? '' : 'missing')}
        ${metric('Unique patients', totalPatients == null ? 'Needs patient IDs' : integer(totalPatients),
          'Distinct UMRs among matching bill rows.', totalPatients == null ? 'missing' : '')}
      </div>
      <div class="mgmt-grid">
        ${card('Billing trend', 'Net billed amounts by day or month.', chart(trend, money, 14), true,
          grainButtons(config.panel, filters.grain))}
        ${config.category === 'Pharmacy'
          ? card('Pharmacy category summary', 'OP, Casualty, and IP pharmacy amounts shown separately.',
            table(['Category', 'Bills', 'Patients', 'Net billed', 'Collected', 'Outstanding'], pharmacySummary),
            true)
          : ''}
        ${available ? card('Department-wise', 'Click a department to see its doctors.', table(['Department', 'Patients', 'Bills', 'Revenue', 'Share', 'Collected', 'Outstanding'], revenueBreakdown(rows, row => row.dept, sum(rows, 'net')).slice(0, 25)), true) : ''}
        ${card('Bill type details', 'Counts and amounts by the bill type recorded in the register.',
          available
            ? table(['Bill type', 'Bills', 'Patients', 'Net billed', 'Collected', 'Outstanding'], detailRows)
            : integration('Load the Bill Type register to show date-filtered billing totals.'),
          true)}
      </div>
      <p class="mgmt-footnote">${esc(note)} Net billed and receipt totals preserve signed values from the source register. Refund rows are included only when their bill type maps to this category, and canceled/inactive rows are excluded.</p>`;
    attachDeptDrill(root, rows);
  }

  function sum(rows, key) {
    return rows.reduce((total, row) => total + number(row[key]), 0);
  }

  function uniquePatients(rows) {
    const patients = rows.map(row => text(row.umr)).filter(value => value && value !== '-');
    return patients.length ? new Set(patients).size : null;
  }

  function groups(rows, keyFn, valueFn) {
    const map = new Map();
    rows.forEach(row => {
      const label = text(keyFn(row)) || 'Not recorded';
      let item = map.get(label);
      if (!item) {
        item = { label, value: 0, count: 0, patients: new Set(), rows: [] };
        map.set(label, item);
      }
      item.value += number(valueFn(row));
      item.count++;
      const umr = text(row.umr);
      if (umr && umr !== '-') item.patients.add(umr);
      item.rows.push(row);
    });
    return Array.from(map.values()).map(item => Object.assign(item, { patients: item.patients.size }))
      .sort((a, b) => b.value - a.value);
  }

  function metric(label, value, note, state) {
    return `<article class="mgmt-kpi ${state || ''}"><p class="mgmt-kpi-label">${esc(label)}</p>
      <strong class="mgmt-kpi-value">${esc(value)}</strong><p class="mgmt-kpi-note">${esc(note)}</p></article>`;
  }

  function integration(note) {
    return `<div class="mgmt-integration">${esc(note)}</div>`;
  }

  function chart(items, formatter, limit) {
    const visible = items.slice(0, limit || 8);
    if (!visible.length) return '<div class="mgmt-empty">No data is available for this selection.</div>';
    const max = Math.max(...visible.map(item => Math.abs(item.value)), 1);
    return `<div class="mgmt-chart">${visible.map(item => {
      const width = Math.max(2, Math.min(100, Math.abs(item.value) / max * 100));
      return `<div class="mgmt-bar-row"><span class="mgmt-bar-label" title="${esc(item.label)}">${esc(item.label)}</span>
        <span class="mgmt-bar-track"><span class="mgmt-bar-fill" style="width:${width}%"></span></span>
        <span class="mgmt-bar-value">${esc(formatter(item.value))}</span></div>`;
    }).join('')}</div>`;
  }

  function table(headers, rows, empty) {
    if (!rows.length) return `<div class="mgmt-empty">${esc(empty || 'No data is available for this selection.')}</div>`;
    return `<div class="mgmt-table-wrap"><table class="mgmt-table"><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map((cell, index) => `<td>${index === 0 ? esc(cell) : esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function card(title, description, body, wide, extra) {
    return `<article class="mgmt-card${wide ? ' wide' : ''}"><h3>${esc(title)}</h3>
      ${extra || ''}${description ? `<p>${esc(description)}</p>` : ''}${body}</article>`;
  }

  function trendRows(rows, grain) {
    const grouped = groups(rows, row => {
      const date = iso(row.bdate);
      return grain === 'day' ? date : date.slice(0, 7);
    }, row => row.net);
    return grouped.sort((a, b) => a.label.localeCompare(b.label));
  }

  const REVENUE_SERIES = [
    { key: 'IPD', label: 'IPD', color: '#0F9488' },
    { key: 'OPD', label: 'OPD', color: '#38BDF8' },
    { key: 'ER', label: 'ER', color: '#F59E0B' },
    { key: 'Pharmacy', label: 'Pharmacy', color: '#8B5CF6' }
  ];

  function compactMoney(value) {
    const absolute = Math.abs(value);
    if (absolute >= 1e7) return '₹' + (value / 1e7).toFixed(2) + ' Cr';
    if (absolute >= 1e5) return '₹' + (value / 1e5).toFixed(2) + ' L';
    if (absolute >= 1e3) return '₹' + (value / 1e3).toFixed(0) + ' K';
    return '₹' + Math.round(value).toLocaleString('en-IN');
  }

  function revenuePeriodKey(date, grain) {
    if (grain === 'month') return date.slice(0, 7);
    if (grain !== 'week') return date;
    const monday = new Date(date + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return monday.toISOString().slice(0, 10);
  }

  function revenuePeriodLabel(key, grain) {
    if (grain === 'month') return key;
    const date = new Date(key + 'T00:00:00Z');
    const label = date.toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', timeZone: 'UTC'
    });
    return grain === 'week' ? 'Week of ' + label : label;
  }

  function stackedRevenueChart(rows, grain) {
    const buckets = new Map();
    rows.forEach(row => {
      const date = iso(row.bdate);
      const key = revenuePeriodKey(date, grain);
      const series = category(row.type);
      if (!key || !REVENUE_SERIES.some(item => item.key === series)) return;
      const bucket = buckets.get(key) || { label: key, IPD: 0, OPD: 0, ER: 0, Pharmacy: 0 };
      bucket[series] += number(row.net);
      buckets.set(key, bucket);
    });
    const points = Array.from(buckets.values()).sort((a, b) => a.label.localeCompare(b.label));
    if (!points.length) return '<div class="mgmt-empty">No revenue is available for this selection.</div>';

    const width = 1000, height = 340, left = 78, right = 18, top = 20, bottom = 54;
    const plotHeight = height - top - bottom, plotWidth = width - left - right;
    const positiveMax = Math.max(0, ...points.map(point =>
      REVENUE_SERIES.reduce((sum0, item) => sum0 + Math.max(0, point[item.key]), 0)));
    const negativeMax = Math.max(0, ...points.map(point =>
      REVENUE_SERIES.reduce((sum0, item) => sum0 + Math.abs(Math.min(0, point[item.key])), 0)));
    const range = Math.max(positiveMax + negativeMax, 1);
    const scale = plotHeight / range;
    const zeroY = top + positiveMax * scale;
    const slot = plotWidth / points.length;
    const barWidth = Math.max(3, Math.min(64, slot * 0.62));
    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Stacked revenue by ${esc(grain)}">
      <title>Revenue by ${esc(grain)}</title>`;
    for (let index = 0; index <= 4; index++) {
      const value = positiveMax - range * index / 4;
      const y = zeroY - value * scale;
      svg += `<line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" stroke="#E2E8F0"/>
        <text x="${left - 9}" y="${y + 4}" text-anchor="end" fill="#64748B" font-size="12">${esc(compactMoney(value))}</text>`;
    }
    svg += `<line x1="${left}" x2="${width - right}" y1="${zeroY}" y2="${zeroY}" stroke="#94A3B8"/>`;
    points.forEach((point, index) => {
      const x = left + index * slot + (slot - barWidth) / 2;
      let positive = 0, negative = 0;
      REVENUE_SERIES.forEach(item => {
        const value = point[item.key];
        if (!value) return;
        const segmentHeight = Math.abs(value) * scale;
        const y = value > 0 ? zeroY - (positive + value) * scale : zeroY + negative * scale;
        if (value > 0) positive += value;
        else negative += Math.abs(value);
        const title = `${revenuePeriodLabel(point.label, grain)} · ${item.label}: ${money(value)}`;
        svg += `<rect x="${x}" y="${y}" width="${barWidth}" height="${Math.max(1, segmentHeight)}" fill="${item.color}">
          <title>${esc(title)}</title></rect>`;
      });
      if (points.length <= 10 || index % Math.ceil(points.length / 10) === 0 || index === points.length - 1) {
        svg += `<text x="${x + barWidth / 2}" y="${height - bottom + 22}" text-anchor="middle" fill="#64748B" font-size="11">${esc(revenuePeriodLabel(point.label, grain))}</text>`;
      }
    });
    svg += '</svg>';
    const legend = REVENUE_SERIES.map(item =>
      `<span><i style="background:${item.color}"></i>${item.label}</span>`
    ).join('');
    return `<div class="mgmt-revenue-chart">${svg}</div><div class="mgmt-revenue-legend">${legend}</div>`;
  }

  function revenueBreakdown(rows, keyFn, total) {
    return groups(rows, row => text(keyFn(row)) || 'Not recorded', row => row.net).map(item => {
      const subset = rows.filter(row => (text(keyFn(row)) || 'Not recorded') === item.label);
      const patients = uniquePatients(subset);
      return [
        item.label,
        patients == null ? '—' : integer(patients),
        integer(subset.length),
        money(item.value),
        total ? (100 * item.value / total).toFixed(1) + '%' : '—',
        money(sum(subset, 'trcpt')),
        money(sum(subset, 'tout'))
      ];
    });
  }

  function grainButtons(panel, grain) {
    return `<span class="mgmt-grain" aria-label="Trend interval">
      <button type="button" data-grain="day" class="${grain === 'day' ? 'on' : ''}">Daily</button>
      <button type="button" data-grain="month" class="${grain === 'month' ? 'on' : ''}">Monthly</button></span>`;
  }

  function sectionHeader(panel, title, description, source) {
    return `<div class="mgmt-intro"><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div>
      <span class="mgmt-source">${esc(source)}</span></div>`;
  }


  /* click a department row to open a drop-down of its doctors */
  function attachDeptDrill(root, rows) {
    return; /* department rows now open the department report card (see the end of this file) */
    const dt = [...root.querySelectorAll('table')].find(t => t.tHead && t.tHead.rows[0] && t.tHead.rows[0].cells[0].textContent.trim() === 'Department');
    if (!dt || !dt.tBodies[0]) return;
    const nice = t => String(t || '—').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
    [...dt.tBodies[0].rows].forEach(tr => {
      tr.style.cursor = 'pointer';
      tr.title = 'Click to see the doctors in this department';
      tr.addEventListener('click', () => {
        const nx = tr.nextElementSibling;
        if (nx && nx.classList.contains('xp-docs')) { nx.remove(); tr.classList.remove('open'); return; }
        const dn = tr.cells[0].textContent.trim().toLowerCase(), sub = rows.filter(r => String(r.dept || '').toLowerCase() === dn), m = {};
        sub.forEach(r => { const o = m[r.doc || '—'] = m[r.doc || '—'] || { net: 0, pts: new Set() }; o.net += r.net || 0; o.pts.add(r.umr); });
        const total = sum(sub, 'net') || 1, list = Object.entries(m).sort((a, b) => b[1].net - a[1].net).slice(0, 15);
        const x = document.createElement('tr');
        x.className = 'xp-docs';
        x.innerHTML = `<td colspan="${tr.cells.length}"><div class="xp-list">${list.map(([n, o]) => `<span><b>${nice(n)}</b>${compactMoney(o.net)} · ${(100 * o.net / total).toFixed(0)}% · ${o.pts.size} patients</span>`).join('') || '<span>No doctor detail in this selection</span>'}</div></td>`;
        tr.after(x);
        tr.classList.add('open');
      });
    });
  }

  function renderRevenue(root, filters) {
    const store = runtime.store || {};
    const rows = finalRevenueRows(filters);
    const total = sum(rows, 'net');
    const ipd = rows.filter(row => category(row.type) === 'IPD');
    const opd = rows.filter(row => category(row.type) === 'OPD');
    const er = rows.filter(row => category(row.type) === 'ER');
    const pharmacy = rows.filter(row => category(row.type) === 'Pharmacy');
    const opdPharmacy = pharmacy.filter(row => pharmacyService(row.type) === 'op');
    const sourceRows = allBillRows();
    const hasIpPharmacy = sourceRows.some(row =>
      category(row.type) === 'Pharmacy' && activeBillRow(row) && pharmacyService(row.type) === 'ip');
    const hasCasualtyPharmacy = sourceRows.some(row =>
      category(row.type) === 'Pharmacy' && activeBillRow(row) && pharmacyService(row.type) === 'casualty');
    const missingPharmacy = [
      !hasCasualtyPharmacy ? 'Casualty' : '',
      !hasIpPharmacy ? 'IP' : ''
    ].filter(Boolean);
    const patients = uniquePatients(rows);
    const discharges = (store.disc || []).filter(row =>
      inScope(row, filters, { date: 'ddate', branch: 'loc' }));
    const alos = discharges.length
      ? sum(discharges, 'stay') / discharges.length
      : null;
    const departmentRows = revenueBreakdown(rows, row => row.dept, total).slice(0, 20);
    const payerRows = revenueBreakdown(rows, row => payerType(row.cmp, row.ctype), total);
    const sourceCount = ((store.btReg && store.btReg.rows) || []).length;
    const share = value => total ? (100 * value / total).toFixed(1) + '% of total' : 'No revenue in selection';
    const snapAll = ((store.snapshots || []).filter(s => s.data && s.data.kpi).sort((a, b) => a.asOf < b.asOf ? -1 : 1));
    const kp0 = snapAll.length ? snapAll[snapAll.length - 1].data.kpi : {};
    const consult = opd.filter(row => /consult/i.test(row.type));
    const opdConsult = sourceCount ? metric('OP consultation revenue', compactMoney(sum(consult, 'net')), share(sum(consult, 'net'))) : metric('OP consultation revenue', 'Awaiting report upload', 'Load OP bill-type records.', 'missing');
    const arpobMetric = kp0.arpob ? metric('ARPOB', money(kp0.arpob.mtd), 'Average revenue per occupied bed per day, month to date, from the management report.') : metric('ARPOB', 'Awaiting report upload', 'Load the management dashboard report.', 'missing');
    const occMetric = kp0.occPct ? metric('Bed occupancy', kp0.occPct.today + '%', `${integer(kp0.occBeds.today)} of ${integer(kp0.beds.today)} beds occupied.`) : '';
    /* cards follow the Type filter: an IP view shows IP figures, an OP view shows OP figures, and so on */
    const T = filters.type || '';
    const phAll = finalRevenueRows(Object.assign({}, filters, { type: 'Pharmacy' }));
    const phBy = key => phAll.filter(r => pharmacyService(r.type) === key);
    const phMissing = key => !sourceRows.some(r => category(r.type) === 'Pharmacy' && activeBillRow(r) && pharmacyService(r.type) === key);
    const phName = { ip: 'IP', op: 'OP', casualty: 'Casualty' };
    const mgmtIpPharmacy = () => { const s = snapAll.length ? snapAll[snapAll.length - 1] : null; if (!s || !s.data.svc) return null;
      const br = String(filters.branch || '').toLowerCase().replace(/[^a-z]/g, ''), list = s.data.svc.filter(x => /\bip pharmacy/i.test(x.name) && (!br || String(x.name).toLowerCase().replace(/[^a-z]/g, '').indexOf(br) >= 0));
      return list.length ? { mtd: sum(list, 'mtd'), asOf: s.asOf } : null; };
    const phCard = (label, key) => !sourceCount ? metric(label, 'Awaiting report upload', 'Load pharmacy bill types.', 'missing')
      : phMissing(key) && key === 'ip' && mgmtIpPharmacy() ? metric(label, compactMoney(mgmtIpPharmacy().mtd), `From the management report, month to date as on ${mgmtIpPharmacy().asOf}. IP pharmacy bills are not in the bill register, so the date range does not apply.`, 'partial')
      : phMissing(key) ? metric(label, 'Not in register', `No ${phName[key]} pharmacy bill rows are loaded.`, 'missing')
      : metric(label, compactMoney(sum(phBy(key), 'net')), `${phName[key]} pharmacy bills in the selected dates, branch and filters.`);
    const need = (label, hint) => metric(label, 'Awaiting report upload', hint, 'missing');
    const mTotal = label => sourceCount ? metric(label, compactMoney(total), 'Net amount across matched bill-type rows; reconcile to the finance ledger.') : need(label, 'Load the bill-type register to report date-filtered revenue.');
    const arppCard = patients == null ? metric('ARPP', sourceCount ? 'Needs patient IDs' : 'Awaiting report upload', 'Average revenue per distinct patient.', 'missing')
      : metric('ARPP', patients ? money(total / patients) : '—', `${integer(patients)} unique patients in this selection.`);
    const alosCard = alos == null ? metric('ALOS', 'Needs discharge data', 'Average length of stay for filtered discharges.', 'missing')
      : metric('ALOS', alos.toFixed(1) + ' days', `${integer(discharges.length)} discharges in the selected date range and branch.`);
    const catCard = (label, arr, hint) => sourceCount ? metric(label, compactMoney(sum(arr, 'net')), share(sum(arr, 'net'))) : need(label, hint);
    const cards = T === 'IPD' ? [mTotal('IP revenue'), phCard('IP pharmacy revenue', 'ip'), arppCard, alosCard, arpobMetric, occMetric]
      : T === 'OPD' ? [mTotal('OPD billing revenue'), opdConsult, phCard('OP pharmacy revenue', 'op'), arppCard]
      : T === 'ER' ? [mTotal('ER revenue'), phCard('Casualty pharmacy revenue', 'casualty'), arppCard]
      : T === 'Pharmacy' ? [mTotal('Total pharmacy revenue'), phCard('OP pharmacy revenue', 'op'), phCard('IP pharmacy revenue', 'ip'), phCard('Casualty pharmacy revenue', 'casualty'), arppCard]
      : T === 'OPD / IPD / ER' ? [mTotal('Total hospital revenue'), catCard('IP revenue', ipd, 'Load IP bill-type records.'), catCard('OPD billing revenue', opd, 'Load OP bill-type records.'), catCard('ER revenue', er, 'Load ER bill-type records.'), arppCard, alosCard, opdConsult, arpobMetric, occMetric]
      : [mTotal('Total hospital revenue'), catCard('IP revenue', ipd, 'Load IP bill-type records.'), catCard('OPD billing revenue', opd, 'Load OP bill-type records.'), catCard('ER revenue', er, 'Load ER bill-type records.'), catCard('OP pharmacy revenue', opdPharmacy, 'Load OP pharmacy bill types.'),
        sourceCount ? metric('Total pharmacy revenue', compactMoney(sum(pharmacy, 'net')), missingPharmacy.length ? `Missing ${missingPharmacy.join(' and ')} pharmacy records.` : share(sum(pharmacy, 'net')), missingPharmacy.length ? 'partial' : '') : need('Total pharmacy revenue', 'Load OP, Casualty, and IP pharmacy bill types.'),
        arppCard, alosCard, opdConsult, arpobMetric, occMetric];
    root.innerHTML = `${sectionHeader('p-revenue', 'Revenue dashboard',
      'Revenue by billing category, department, payer, and trend interval.',
      sourceCount ? 'Loaded register' : 'Awaiting report upload')}
      ${controls('p-revenue', filters, {
        branches: branchOptions(), departments: departmentOptions(), consultant: false,
        types: REVENUE_TYPES, payers: PAYER_TYPES, trend: true
      })}
      <div class="mgmt-kpis mgmt-revenue-kpis">${cards.join('\n')}</div>
      <div class="mgmt-grid">
        ${card('Revenue trend', 'Daily, weekly, or monthly net billings, stacked by category.',
          stackedRevenueChart(rows, filters.grain), true)}
        ${card('Department-wise revenue', 'Patients, bills, revenue share, receipts, and outstanding by department.',
          table(['Department', 'Patients', 'Bills', 'Revenue', 'Share', 'Collected', 'Outstanding'], departmentRows))}
        ${card('Payer-wise revenue', 'Patients, bills, revenue share, receipts, and outstanding by payer type.',
          table(['Payer', 'Patients', 'Bills', 'Revenue', 'Share', 'Collected', 'Outstanding'], payerRows))}
      </div>
      <p class="mgmt-footnote">Revenue includes recognized active bill types and preserves signed refund values; canceled/inactive bills are excluded. ARPP is net revenue divided by distinct UMRs. ALOS is calculated from discharge stay days for the selected date range and branch. Pharmacy figures are partial when Casualty or IP pharmacy bill types are absent from the register.</p>`;
    attachDeptDrill(root, rows);
  }

  function renderPayers(root, filters) {
    const rows = finalRevenueRows(filters);
    const byType = groups(rows, row => payerType(row.cmp, row.ctype), row => row.net)
      .sort((a, b) => PAYER_TYPES.indexOf(a.label) - PAYER_TYPES.indexOf(b.label));
    const byCompany = groups(rows, row => text(row.cmp) || payerType(row.cmp, row.ctype), row => row.net).slice(0, 15);
    const payerRows = byType.map(item => {
      const subset = rows.filter(row => payerType(row.cmp, row.ctype) === item.label);
      return [item.label, integer(uniquePatients(subset)), money(item.value), money(sum(subset, 'paid')), money(sum(subset, 'due'))];
    });
    const trend = trendRows(rows, filters.grain).map(item => ({
      label: filters.grain === 'month' ? item.label : item.label.slice(5),
      value: item.value
    }));
    const sourceCount = ((runtime.store && runtime.store.btReg && runtime.store.btReg.rows) || []).length;
    root.innerHTML = `${sectionHeader('p-payers', 'Payer dashboard',
      'Patient distribution, billed revenue, collections, and outstanding balances by payer type.',
      sourceCount ? 'Loaded register' : 'Awaiting report upload')}
      ${controls('p-payers', filters, { branches: branchOptions(), departments: departmentOptions(), consultants: sourceConsultants(), types: REVENUE_TYPES, payers: PAYER_TYPES })}
      <div class="mgmt-kpis">
        ${metric('Billed revenue', sourceCount ? money(sum(rows, 'net')) : 'Awaiting report upload', 'Net amount from bill-type rows in the selected scope.', sourceCount ? '' : 'missing')}
        ${metric('Unique patients', uniquePatients(rows) == null ? 'Needs patient IDs' : integer(uniquePatients(rows)), 'Distinct UMRs represented in matched bill-type rows.', uniquePatients(rows) == null ? 'missing' : '')}
        ${metric('Collections', sourceCount ? money(sum(rows, 'paid')) : 'Awaiting report upload', 'Paid amount recorded in the bill-type register.', sourceCount ? '' : 'missing')}
        ${metric('Outstanding', sourceCount ? money(sum(rows, 'due')) : 'Awaiting report upload', 'Due amount recorded in the bill-type register.', sourceCount ? '' : 'missing')}
      </div>
      <div class="mgmt-grid">
        ${card('Revenue by payer type', 'Cash, TPA, insurance, government schemes, PMJAY, corporate, and other.', chart(byType, money, 7))}
        ${card('Payer revenue trend', 'Net registered billings for the selected payer filters.', chart(trend, money, 14), false, grainButtons('p-payers', filters.grain))}
        ${card('Payer billing and collection', 'Patients are distinct UMRs within each payer type.', table(['Payer type', 'Patients', 'Billed', 'Collected', 'Outstanding'], payerRows))}
        ${card('Top payer entities', 'Company names are shown as supplied by the loaded register.', chart(byCompany, money, 12), true)}
        ${sourceCount ? '' : integration('Load the bill-type register with company type, company name, UMR, net amount, paid amount, and due amount to enable payer reporting.')}
      </div>
      <p class="mgmt-footnote">Payer type mapping uses the source company name/type text and is intended for operational grouping; review category mappings before publishing official payer reports.</p>`;
  }

  function docDepartment(name) {
    const key = norm(name);
    const rows = (runtime.data && runtime.data.doctors) || [];
    const match = rows.find(row => norm(row.name) === key);
    return match ? text(match.dept) : '';
  }

  function opdConsultations(filters) {
    const result = new Map();
    const store = runtime.store || {};
    (store.opdDays || []).forEach(day => {
      if (!inScope(day, filters, { date: 'date' })) return;
      Object.entries(day.docs || {}).forEach(([name, entry]) => {
        const consultant = text(name);
        const department = text(entry.dept) || docDepartment(consultant);
        if (filters.consultant && norm(consultant) !== norm(filters.consultant)) return;
        if (filters.department && norm(department) !== norm(filters.department)) return;
        const branch = Object.keys(entry.locs || {}).find(value => norm(value) === norm(filters.branch));
        if (filters.branch && !branch) return;
        let visits = number(entry.v);
        if (filters.branch) {
          const locs = entry.locs || {};
          visits = number(locs[branch]);
        }
        if (!visits) return;
        result.set(consultant, (result.get(consultant) || 0) + visits);
      });
    });
    return result;
  }

  function renderConsultants(root, filters) {
    const rows = finalRevenueRows(filters);
    const rev = groups(rows, row => row.doc || 'Not assigned', row => row.net);
    const opd = opdConsultations(filters);
    const adm = (runtime.store && runtime.store.adm || []).filter(row => inScope(row, filters, {
      date: 'date', branch: 'loc', consultant: 'cons', department: 'dept',
      payer: 'payer'
    }));
    const admissionsByConsultant = groups(adm, row => row.cons || 'Not assigned', row => 1);
    const revenueByConsultant = new Map(rev.map(item => [norm(item.label), item]));
    const admissionsByName = new Map(admissionsByConsultant.map(item => [norm(item.label), item]));
    const opdByConsultant = new Map(Array.from(opd.entries()).map(([name, visits]) => [norm(name), visits]));
    const names = uniqueLabels([...rev.map(item => item.label), ...opd.keys(), ...admissionsByConsultant.map(item => item.label)]);
    const rowsByConsultant = names.map(name => {
      const revenue = revenueByConsultant.get(norm(name));
      const admission = admissionsByName.get(norm(name));
      const visitCount = opdByConsultant.get(norm(name));
      const sourceRows = revenue ? revenue.rows : [];
      return {
        revenueValue: revenue ? revenue.value : 0,
        cells: [
        name,
        integer(visitCount || 0),
        integer(admission ? admission.count : 0),
        integer(uniquePatients(sourceRows) || 0),
        money(revenue ? revenue.value : 0),
        text((sourceRows[0] && sourceRows[0].dept) || docDepartment(name) || '—')
        ]
      };
    }).sort((a, b) => b.revenueValue - a.revenueValue).slice(0, 25).map(item => item.cells);
    const revenueSum = sum(rows, 'net');
    const activeConsultants = new Set(rows.map(row => norm(row.doc)).filter(Boolean)).size;
    const periods = trendRows(rows, filters.grain).map(item => ({
      label: filters.grain === 'month' ? item.label : item.label.slice(5),
      value: item.value
    }));
    const sourceCount = ((runtime.store && runtime.store.btReg && runtime.store.btReg.rows) || []).length;
    root.innerHTML = `${sectionHeader('p-consultants', 'Consultant dashboard',
      'Consultations, admissions, bill-register revenue, and department performance by consultant.',
      sourceCount ? 'Loaded register' : 'Awaiting report upload')}
      ${controls('p-consultants', filters, { branches: branchOptions(), departments: departmentOptions(), consultants: sourceConsultants(), types: REVENUE_TYPES, payers: PAYER_TYPES })}
      <div class="mgmt-kpis">
        ${metric('Consultants with billings', sourceCount ? integer(activeConsultants) : 'Awaiting report upload', 'Distinct consultants with matched registered bill rows.', sourceCount ? '' : 'missing')}
        ${metric('OPD consultations', integer(Array.from(opd.values()).reduce((a, b) => a + b, 0)), 'From date-wise OPD statistics; branch-filtered where consultant location counts are available.')}
        ${metric('IP admissions', integer(adm.length), 'Admission rows matching the selected scope.')}
        ${metric('Available registered revenue', sourceCount ? money(revenueSum) : 'Awaiting report upload', 'Net bill-register revenue; see the report table for the included records.', sourceCount ? '' : 'missing')}
        ${metric('Average revenue / consultant', activeConsultants ? money(revenueSum / activeConsultants) : '—', 'Available registered revenue divided by consultants with billing rows.')}
        ${metric('Revenue per unique patient', uniquePatients(rows) ? money(revenueSum / uniquePatients(rows)) : '—', 'Calculated from net billings and distinct UMRs in the selection.')}
      </div>
      <div class="mgmt-grid">
        ${card('Consultant performance', 'Top 25 by registered revenue; use the consultant filter to focus on an individual.', table(['Consultant', 'OPD visits', 'IP admissions', 'Patients', 'Net revenue', 'Department'], rowsByConsultant))}
        ${card('Consultant revenue trend', 'Net bill-register values by date or month.', chart(periods, money, 14), false, grainButtons('p-consultants', filters.grain))}
        ${card('Department-wise performance', 'Revenue grouped by department in the bill-type register.', chart(groups(rows, row => row.dept || 'Not recorded', row => row.net), money, 12))}
      </div>
      <p class="mgmt-footnote">OPD consultation totals come from daily OPD statistics. Revenue and patient counts come from bill-register rows; they may not match consultant-wise compensation or audited financial reports.</p>`;
  }

  function acquisition(rows, filters) {
    const result = { visits: 0, newReg: 0, oldReg: 0, branches: new Map(), days: [] };
    (rows || []).forEach(day => {
      if (!inScope(day, filters, { date: 'date' })) return;
      let visits = number(day.visits), newReg = number(day.newReg), oldReg = number(day.oldReg);
      if (filters.branch) {
        const locationKey = Object.keys(day.locs || {}).find(value => norm(value) === norm(filters.branch));
        const location = locationKey ? day.locs[locationKey] : null;
        visits = number(location && location.visits);
        newReg = number(location && location.newReg);
        oldReg = number(location && location.oldReg);
      }
      result.visits += visits;
      result.newReg += newReg;
      result.oldReg += oldReg;
      result.days.push({ label: day.date, value: newReg });
      if (!filters.branch) {
        Object.entries(day.locs || {}).forEach(([name, value]) => {
          const item = result.branches.get(name) || { label: name, value: 0, count: 0, patients: 0, rows: [] };
          item.value += number(value.newReg);
          result.branches.set(name, item);
        });
      } else {
        const item = result.branches.get(filters.branch) || { label: filters.branch, value: 0, count: 0, patients: 0, rows: [] };
        item.value += newReg;
        result.branches.set(filters.branch, item);
      }
    });
    return result;
  }

  function referrals(rows, filters) {
    const bySource = new Map();
    const byDoctor = new Map();
    rows.forEach(row => {
      if (!inScope(row, filters, { date: 'bdate', branch: 'loc', consultant: 'doc', department: 'dept' })) return;
      const refs = [
        [row.r1t, row.r1],
        [row.r2t, row.r2]
      ];
      refs.forEach(([kind, source]) => {
        const label = text(source);
        if (!label || /^[.\s\-_\/]+$/.test(label)) return;
        const sourceName = `${text(kind) ? text(kind) + ': ' : ''}${label}`;
        const entry = bySource.get(sourceName) || { label: sourceName, value: 0, count: 0, patients: new Set(), rows: [] };
        entry.value += number(row.net);
        entry.count++;
        if (text(row.umr)) entry.patients.add(text(row.umr));
        bySource.set(sourceName, entry);
        const doctor = text(row.doc) || 'Not assigned';
        const docEntry = byDoctor.get(doctor) || { label: doctor, value: 0, count: 0, patients: new Set(), rows: [] };
        docEntry.value++;
        if (text(row.umr)) docEntry.patients.add(text(row.umr));
        byDoctor.set(doctor, docEntry);
      });
    });
    const finish = map => Array.from(map.values()).map(item =>
      Object.assign(item, { patients: item.patients.size })
    ).sort((a, b) => b.value - a.value);
    return { sources: finish(bySource), doctors: finish(byDoctor) };
  }

  function renderMarketing(root, filters) {
    const store = runtime.store || {};
    const acquisitionData = acquisition(store.opdDays || [], filters);
    const newShare = acquisitionData.visits ? acquisitionData.newReg / acquisitionData.visits * 100 : null;
    const ref = referrals(allBillRows(), filters);
    const referralRevenue = ref.sources;
    const groupedDays = groups(acquisitionData.days, item =>
      filters.grain === 'month' ? item.label.slice(0, 7) : item.label, item => item.value)
      .sort((a, b) => a.label.localeCompare(b.label));
    const branches = Array.from(acquisitionData.branches.values()).sort((a, b) => b.value - a.value);
    const referralAvailable = referralRevenue.length > 0;
    root.innerHTML = `${sectionHeader('p-mkacq', 'Patient acquisition',
      'Patient acquisition, new versus returning registrations, referral activity, and source-linked revenue.',
      (store.opdDays || []).length ? 'Loaded OPD statistics' : 'Awaiting report upload')}
      ${controls('p-mkacq', filters, { branches: branchOptions(), departments: [], consultant: false, payers: false })}
      <div class="mgmt-kpis">
        ${metric('OPD visits', integer(acquisitionData.visits), 'Visits in the selected dates and branch.')}
        ${metric('New registrations', integer(acquisitionData.newReg), 'New registrations reported in daily OPD statistics.')}
        ${metric('Returning registrations', integer(acquisitionData.oldReg), 'Old registrations reported in daily OPD statistics.')}
        ${metric('New-registration share', newShare == null ? '\u2014' : newShare.toFixed(1) + '%', 'New registrations divided by reported visits.')}
      </div>
      <div class="mgmt-grid">
        ${card('Patient acquisition trend', 'New registrations by date or month.', chart(groupedDays, integer, 14), true, grainButtons('p-mkacq', filters.grain))}
        ${card('Branch-wise acquisition', 'New registrations by branch.', chart(branches, integer, 12))}
        ${card('Referral source performance', 'Unique patients and net billings attributed to loaded referral fields.',
          referralAvailable ? table(['Referral source', 'Patients', 'Net revenue'], referralRevenue.slice(0, 12).map(item => [item.label, integer(item.patients), money(item.value)]))
            : integration('Referral source fields are not populated in the loaded bill-type register. Load referral type/source and patient identifiers to enable this report.'))}
        ${card('Doctor-wise referrals', 'Referral activity grouped by the consultant recorded on the bill.',
          ref.doctors.length ? table(['Consultant', 'Referral records', 'Patients'], ref.doctors.slice(0, 12).map(item => [item.label, integer(item.value), integer(item.patients)]))
            : integration('No consultant-linked referral records are available in this date range.'))}
        ${card('Campaign performance', 'Campaign-attributed patients, revenue, and return on spend.',
          integration('Requires campaign IDs, campaign spend, leads, and appointment/arrival attribution. No campaign figures are inferred from the current reports.'))}
        ${card('Patient conversion', 'Lead-to-appointment and appointment-to-visit trends.',
          integration('Requires lead, appointment, and visit event records with a shared patient or campaign key.'))}
      </div>
      <p class="mgmt-footnote">New and returning totals use the definitions supplied by the OPD statistics report. Referral counts and revenue are available only when the bill register carries referral source and UMR fields. A bill linked to both referral fields can appear under both sources, so source totals are not additive.</p>`;
  }

  function render(panel) {
    const config = PANELS[panel];
    if (!config) return;
    const root = document.getElementById(config.root);
    if (!root) return;
    const filters = Object.assign(defaultFilters(panel), FILTERS[panel] || {});
    filters.grain = GRAINS[panel] || filters.grain || 'month';
    FILTERS[panel] = filters;
    if (!runtime.store) {
      root.innerHTML = `${sectionHeader(panel, config.title, 'Management analytics from reports loaded into this dashboard.', 'Waiting for reports')}
        ${integration('Dashboard data has not finished loading. Refresh this tab after the report is available.')}`;
      return;
    }
    if (panel === 'p-revenue') renderRevenue(root, filters);
    if (panel === 'p-payers') renderPayers(root, filters);
    if (panel === 'p-consultants') renderConsultants(root, filters);
    if (panel === 'p-mkacq') renderMarketing(root, filters);
    if (panel === 'p-ipbill') renderBillingCategory(root, filters, {
      panel, title: 'IP billing', category: 'IPD',
      note: 'Includes IP final, general, and package bill types; ER final bills are shown separately.'
    });
    if (panel === 'p-erbill') renderBillingCategory(root, filters, {
      panel, title: 'ER module billing', category: 'ER',
      note: 'Includes ER IP final bills recorded in the Bill Type register.'
    });
    if (panel === 'p-pharmbill') renderBillingCategory(root, filters, {
      panel, title: 'Pharmacy billing', category: 'Pharmacy',
      note: 'Includes pharmacy bill types found in the Bill Type register.'
    });
  }

  function applyFilters(panel) {
    const root = document.getElementById(PANELS[panel].root);
    const next = filtersFor(panel);
    if (root) {
      const grain = root.querySelector('[data-grain].on');
      if (grain) next.grain = grain.dataset.grain;
    }
    FILTERS[panel] = next;
    GRAINS[panel] = next.grain;
    render(panel);
  }

  Object.entries(PANELS).forEach(([panel, config]) => {
    const root = document.getElementById(config.root);
    if (!root) return;
    root.addEventListener('change', () => applyFilters(panel));
    root.addEventListener('click', event => {
      const action = event.target.closest('[data-action]');
      if (action && action.dataset.action === 'reset') {
        GRAINS[panel] = panel === 'p-revenue' ? 'day' : 'month';
        FILTERS[panel] = defaultFilters(panel);
        render(panel);
        return;
      }
      const grain = event.target.closest('[data-grain]');
      if (grain) {
        const next = filtersFor(panel);
        next.grain = grain.dataset.grain;
        FILTERS[panel] = next;
        GRAINS[panel] = next.grain;
        render(panel);
        return;
      }
      if (action && action.dataset.action === 'apply') applyFilters(panel);
    });
  });

  const tablist = document.querySelector('nav.tabs[role="tablist"]');
  if (tablist) {
    const activeTab = tablist.querySelector('button[aria-selected="true"]');
    document.body.classList.toggle('management-tab-active',
      !!activeTab && GROUPS.includes(activeTab.getAttribute('aria-controls')));
    tablist.addEventListener('click', event => {
      const tab = event.target.closest('button[role="tab"]');
      if (tab) document.body.classList.toggle('management-tab-active', GROUPS.includes(tab.getAttribute('aria-controls')));
    }, true);
  }

  window.__PRESCO_ENHANCER_READY = payload => {
    runtime = payload || { data: null, store: null, getBillRows: null };
    GROUPS.forEach(render);
  };
  window.__PRESCO_RENDER_MANAGEMENT = render;
})();

/* =====================================================================
   EQUIPMENT & MACHINERY - tabbed dashboard (Overview, Register, ROI,
   Revenue, Expenses & Maintenance, Investment Recovery, Branch Comparison).
   Isolated DEMO dataset, not connected to billing or hospital records.
   One dataset + one calc() feeds every tab, so figures stay consistent.
   ===================================================================== */
(function () {
  'use strict';
  const TABS = { eqov: 'Overview', eqreg: 'Equipment Register', eqroi: 'Equipment-wise ROI', eqrev: 'Revenue Analysis', eqexp: 'Expenses & Maintenance', eqrec: 'Investment Recovery', eqbr: 'Branch Comparison' };
  const MONTHS = [['January', 180, 1400000], ['February', 190, 1500000], ['March', 200, 1600000], ['April', 210, 1700000], ['May', 220, 1800000], ['June', 225, 1800000], ['July', 230, 1900000], ['August', 240, 2000000], ['September', 245, 2000000], ['October', 250, 2100000], ['November', 255, 2100000], ['December', 265, 2100000]].map(m => ({ month: m[0], procedures: m[1], revenue: m[2], expenses: 300000 }));
  const SPLIT = { Imaging: [.5, .35, .15], 'OT Equipment': [.55, .3, .15], 'Critical Care': [.5, .3, .2], Diagnostic: [.6, .3, .1] };
  const RAW = [
    ['EQ-DEMO-001', 'SN-DEMO-MRI-24001', '2023-01-15', 'MRI Machine', 'Imaging', 'Nellore', 'Radiology', 20000000, 1000000, 2710, 22000000, 3600000, 'Active', 84, '2026-11-27', '2026-08-27'],
    ['EQ-DEMO-002', 'SN-DEMO-CT-24002', '2023-02-20', 'CT Scan Machine', 'Imaging', 'RTC X Road', 'Radiology', 9000000, 500000, 1850, 8500000, 2000000, 'Active', 78, '2026-12-10', '2026-09-10'],
    ['EQ-DEMO-003', 'SN-DEMO-XR-24003', '2023-03-10', 'Digital X-Ray', 'Imaging', 'Lakdikapul', 'Radiology', 2500000, 200000, 4000, 4000000, 800000, 'Active', 71, '2027-01-02', '2026-10-02'],
    ['EQ-DEMO-004', 'SN-DEMO-US-24004', '2023-04-05', 'Ultrasound Machine', 'Imaging', 'Nellore', 'Radiology', 1800000, 100000, 2400, 3200000, 700000, 'Active', 66, '2027-01-24', '2026-10-24'],
    ['EQ-DEMO-005', 'SN-DEMO-CA-24005', '2023-05-18', 'C-Arm Machine', 'OT Equipment', 'RTC X Road', 'Orthopaedics', 3500000, 200000, 900, 2500000, 800000, 'Under maintenance', 0, '2026-11-18', '2026-11-12'],
    ['EQ-DEMO-006', 'SN-DEMO-VT-24006', '2023-06-22', 'Ventilator', 'Critical Care', 'Lakdikapul', 'ICU', 1200000, 50000, 1200, 1800000, 600000, 'Active', 74, '2026-12-05', '2026-09-05'],
    ['EQ-DEMO-007', 'SN-DEMO-AM-24007', '2023-07-12', 'Anesthesia Machine', 'OT Equipment', 'Nellore', 'Operation Theatre', 1500000, 100000, 1500, 2200000, 700000, 'Active', 69, '2027-01-09', '2026-10-09'],
    ['EQ-DEMO-008', 'SN-DEMO-ECG-24008', '2023-08-08', 'ECG Machine', 'Diagnostic', 'RTC X Road', 'Cardiology', 250000, 25000, 3000, 800000, 200000, 'Active', 58, '2027-02-13', '2026-11-13'],
    ['EQ-DEMO-009', 'SN-DEMO-ECHO-24009', '2023-09-14', 'Echo Machine', 'Diagnostic', 'Lakdikapul', 'Cardiology', 3000000, 200000, 1800, 3800000, 900000, 'Under maintenance', 0, '2026-11-21', '2026-11-14'],
    ['EQ-DEMO-010', 'SN-DEMO-OT-24010', '2023-10-25', 'OT Equipment', 'OT Equipment', 'Nellore', 'Operation Theatre', 4000000, 300000, 700, 3000000, 1200000, 'Active', 81, '2026-12-13', '2026-09-13']];
  const apport = (w, total) => { const t = w.reduce((a, b) => a + b, 0) || 1, f = w.map(x => Math.floor(x * total / t)); let left = total - f.reduce((a, b) => a + b, 0); w.map((x, i) => [x * total / t - f[i], i]).sort((a, b) => b[0] - a[0]).forEach(z => { if (left-- > 0) f[z[1]]++ }); return f };
  // Monthly split of each machine's cumulative figures follows the sample's monthly pattern (MRI reproduces its supplied history exactly).
  const EQ = RAW.map(r => { const o = { id: r[0], serial: r[1], purchaseDate: r[2], name: r[3], category: r[4], branch: r[5], department: r[6], purchase: r[7], installation: r[8], procedures: r[9], revenue: r[10], expenses: r[11], status: r[12], util: r[13], nextMaint: r[14], lastMaint: r[15] };
    o.investment = o.purchase + o.installation;
    o.m = { rev: apport(MONTHS.map(m => m.revenue), o.revenue), exp: apport(MONTHS.map(m => m.expenses), o.expenses), proc: apport(MONTHS.map(m => m.procedures), o.procedures) }; return o });
  window.__EQ = EQ;
  window.__EQ_SUMMARY = branch => { const x = EQ.filter(e => !branch || e.branch === branch); if (!x.length) return null; const t = { n: x.length, inv: 0, rev: 0, exp: 0, recovered: 0, done: 0 }; x.forEach(e => { t.inv += e.investment; t.rev += e.revenue; t.exp += e.expenses; const n = e.revenue - e.expenses; t.recovered += Math.min(Math.max(n, 0), e.investment); if (n >= e.investment) t.done++ }); t.net = t.rev - t.exp; return t };
  const S = { branch: '', department: '', category: '', equipment: '', m0: 0, m1: 11, metric: 'rev', q: {}, sort: {} };
  let LAST = {}, focus = null;
  const money = v => '₹' + Math.round(v).toLocaleString('en-IN'), int = v => Math.round(v).toLocaleString('en-IN'), pc = v => v.toFixed(1) + '%';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NA = '<span class="ms-na">Not recorded</span>';
  const REF = '2026-11-15', dd = d => Math.round((Date.parse(d) - Date.parse(REF)) / 864e5);
  const fd = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  function calc() {
    const nM = S.m1 - S.m0 + 1, sum = a => { let s = 0; for (let i = S.m0; i <= S.m1; i++) s += a[i]; return s };
    const rows = EQ.filter(e => (!S.branch || e.branch === S.branch) && (!S.department || e.department === S.department) && (!S.category || e.category === S.category) && (!S.equipment || e.name === S.equipment)).map(e => {
      const rev = sum(e.m.rev), exp = sum(e.m.exp), proc = sum(e.m.proc), net = rev - exp, sp = SPLIT[e.category] || SPLIT.Imaging, [op, mt, rp] = apport(sp.map(x => x * 100), exp);
      return Object.assign({}, e, { rev, exp, proc, net, op, mt, rp, recovery: net / e.investment * 100, recovered: Math.min(Math.max(net, 0), e.investment), remaining: Math.max(e.investment - net, 0), excess: Math.max(net - e.investment, 0), payback: net > 0 ? e.investment / (net / nM) : null, due: dd(e.nextMaint) }) });
    const T = rows.reduce((t, r) => { ['investment', 'rev', 'exp', 'net', 'recovered', 'remaining', 'proc', 'op', 'mt', 'rp'].forEach(k => t[k] += r[k]); return t }, { investment: 0, rev: 0, exp: 0, net: 0, recovered: 0, remaining: 0, proc: 0, op: 0, mt: 0, rp: 0 });
    return { rows, T, nM, done: rows.filter(r => r.net >= r.investment).length };
  }
  const sel = (k, l, vals) => `<div class="field"><label>${l}</label><select data-eqf="${k}"><option value="">All</option>${vals.map(v => `<option${S[k] === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>`;
  const msel = (k, l) => `<div class="field"><label>${l}</label><select data-eqf="${k}">${MONTHS.map((m, i) => `<option value="${i}"${S[k] === i ? ' selected' : ''}>${m.month}</option>`).join('')}</select></div>`;
  const uniq = k => Array.from(new Set(EQ.map(e => e[k])));
  const bar = tab => `<div class="eqx-bar"><div class="controls">${sel('branch', 'Branch', uniq('branch'))}${sel('department', 'Department', uniq('department'))}${sel('category', 'Category', uniq('category'))}${sel('equipment', 'Equipment', EQ.map(e => e.name))}${msel('m0', 'From month')}${msel('m1', 'To month')}
    <span class="eqx-act"><button type="button" class="btn ghost sm" data-eq-reset>Reset</button><button type="button" class="btn ghost sm" data-eq-export="${tab}">Export CSV</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div><span class="ms-demo" style="margin:0">DEMO DATA – NOT ACTUAL HOSPITAL DATA</span></div>`;
  const kp = (l, v, s, c) => `<div class="ms-k${c ? ' ' + c : ''}"><span>${l}</span><b>${v}</b>${s ? `<em>${s}</em>` : ''}</div>`;
  const card = (t, b, n) => `<div class="card"><h2>${t}</h2>${b}${n ? `<p class="note" style="margin-top:8px">${n}</p>` : ''}</div>`;
  const bars = (items, key, fmt, color) => !items.length ? '<p class="note">No equipment matches the selected filters.</p>' : `<div class="eqx-bars">${(() => { const mx = Math.max(1, ...items.map(i => Math.max(0, i[key]))); return items.map(i => `<div><span>${esc(i.label || i.name)}</span><i><u style="width:${Math.max(0, i[key]) / mx * 100}%;background:${color}"></u></i><b>${fmt(i[key])}</b></div>`).join('') })()}</div>`;
  function trend(vals, labels, fmt) { const mx = Math.max(1, ...vals), w = 100 / vals.length; return `<div class="eqx-trend">${vals.map((v, i) => `<div title="${labels[i]}: ${fmt(v)}"><u style="height:${v / mx * 100}%"></u><span>${labels[i].slice(0, 3)}</span></div>`).join('')}</div>` }

  // sortable + searchable table; cols: [header, sortValue(row), html(row), numeric?]
  function dtable(tab, cols, rows, opt) {
    opt = opt || {}; const q = (S.q[tab] || '').toLowerCase(), so = S.sort[tab] || { i: opt.sort == null ? -1 : opt.sort, d: -1 };
    let r = rows.filter(x => !q || cols.some(c => String(c[1](x)).toLowerCase().includes(q)));
    if (so.i >= 0) r = r.slice().sort((a, b) => { const x = cols[so.i][1](a), y = cols[so.i][1](b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * so.d });
    LAST[tab] = { head: cols.map(c => c[0]), rows: r.map(x => cols.map(c => c[1](x))) };
    return `<div class="eqx-tools"><input type="search" placeholder="Search…" data-eq-q="${tab}" value="${esc(S.q[tab] || '')}"><span class="note">${r.length} of ${rows.length} rows · click a heading to sort</span></div><div class="lgscroll"><table class="btx"><thead><tr>${cols.map((c, i) => `<th data-eq-sort="${tab}:${i}" class="${c[3] ? 'r ' : ''}sortable${so.i === i ? (so.d > 0 ? ' asc' : ' desc') : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${r.length ? r.map(x => `<tr>${cols.map(c => `<td${c[3] ? ' class="r"' : ''}>${c[2](x)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="note" style="text-align:center;padding:18px">No equipment matches the selected filters.</td></tr>`}</tbody></table></div>`;
  }
  const nm = r => `<button type="button" class="eqroi-link" data-eq-pick="${esc(r.name)}" title="Filter to this machine">${esc(r.name)}</button>`;
  const stB = s => `<span class="pf-v ${s === 'Active' ? 'ok' : 'wl'}">${s}</span>`;
  const period = C => `${MONTHS[S.m0].month} – ${MONTHS[S.m1].month} (${C.nM} month${C.nM === 1 ? '' : 's'})`;

  const VIEW = {
    eqov: C => { const T = C.T, tot = T.investment ? T.recovered / T.investment * 100 : 0; return `<div class="ms-grid g5">${kp('Total equipment', int(C.rows.length), 'in selected filters') + kp('Total investment', money(T.investment), 'purchase + installation') + kp('Revenue generated', money(T.rev), period(C)) + kp('Expenses', money(T.exp), 'operating, maintenance and repair') + kp('Net return', money(T.net), 'revenue less expenses', 'hi')}</div>
      <div class="ms-two"><div class="ms-card"><h4>Investment recovery summary</h4><div class="ms-prog" style="height:14px"><span style="width:${Math.min(100, tot)}%"></span></div><div class="ms-leg" style="grid-template-columns:repeat(3,1fr)"><div><b>${pc(tot)}</b>&nbsp;of investment</div><div><b>${money(T.recovered)}</b>&nbsp;recovered</div><div><b>${money(T.remaining)}</b>&nbsp;remaining</div></div><p class="note">${C.done} of ${C.rows.length} machines have fully recovered their investment.</p></div>
      <div class="ms-card"><h4>Net return by equipment</h4>${bars(C.rows.slice().sort((a, b) => b.net - a.net).slice(0, 6), 'net', money, '#14B8A6')}</div></div>` },
    eqreg: C => dtable('eqreg', [['Equipment', r => r.name, nm], ['Equipment ID', r => r.id, r => esc(r.id)], ['Branch', r => r.branch, r => esc(r.branch)], ['Category', r => r.category, r => esc(r.category)], ['Purchase date', r => r.purchaseDate, r => fd(r.purchaseDate)], ['Purchase cost', r => r.purchase, r => money(r.purchase), 1], ['Installation cost', r => r.installation, r => money(r.installation), 1], ['Total investment', r => r.investment, r => money(r.investment), 1], ['Status', r => r.status, r => stB(r.status)]], C.rows, { sort: 0 }),
    eqroi: C => card('Equipment-wise ROI', dtable('eqroi', [['Equipment', r => r.name, nm], ['Branch', r => r.branch, r => esc(r.branch)], ['Investment', r => r.investment, r => money(r.investment), 1], ['Revenue', r => r.rev, r => money(r.rev), 1], ['Expenses', r => r.exp, r => money(r.exp), 1], ['Net return', r => r.net, r => money(r.net), 1], ['Recovered', r => r.recovered, r => money(r.recovered), 1], ['Remaining', r => r.remaining, r => money(r.remaining), 1], ['ROI', r => r.recovery, r => pc(r.recovery), 1]], C.rows, { sort: 8 }), 'ROI = net return ÷ investment for the selected months. Recovered is capped at the investment; any excess is not counted as recovery.') + card('ROI by equipment', bars(C.rows.slice().sort((a, b) => b.recovery - a.recovery), 'recovery', pc, '#4F46E5')),
    eqrev: C => { const lab = MONTHS.map(m => m.month), key = S.metric, mon = lab.map((_, i) => EQ.filter(e => C.rows.some(r => r.id === e.id)).reduce((a, e) => a + e.m[key][i], 0)), fmt = key === 'rev' ? money : int, idx = lab.map((_, i) => i).filter(i => i >= S.m0 && i <= S.m1);
      return `<div class="controls"><div class="field"><label>Measure</label><select data-eqf="metric"><option value="rev"${key === 'rev' ? ' selected' : ''}>Revenue</option><option value="proc"${key === 'proc' ? ' selected' : ''}>Procedure count</option></select></div></div>` + card('Monthly ' + (key === 'rev' ? 'revenue' : 'procedures') + ' trend', trend(idx.map(i => mon[i]), idx.map(i => lab[i]), fmt)) +
        card('Monthly equipment-wise ' + (key === 'rev' ? 'revenue' : 'procedure count'), dtable('eqrev', [['Equipment', r => r.name, nm]].concat(idx.map(i => [lab[i].slice(0, 3), r => r.m[key][i], r => fmt(r.m[key][i]), 1])).concat([['Total', r => r[key === 'rev' ? 'rev' : 'proc'], r => '<b>' + fmt(r[key === 'rev' ? 'rev' : 'proc']) + '</b>', 1]]), C.rows, { sort: idx.length + 1 }), 'DEMO DATA: each machine\'s cumulative sample is spread across months using the sample monthly pattern (MRI uses its supplied monthly history).') },
    eqexp: C => { const T = C.T, soon = C.rows.filter(r => r.status === 'Active' && r.due <= 30).length, mt = C.rows.filter(r => r.status !== 'Active').length; return `<div class="ms-grid g5">${kp('Total expenses', money(T.exp), period(C)) + kp('Operating expenses', money(T.op), 'running costs') + kp('Maintenance costs', money(T.mt), 'planned service') + kp('Repair expenses', money(T.rp), 'breakdown repairs') + kp('Upcoming maintenance', int(soon), (mt ? mt + ' under maintenance now · ' : '') + 'due within 30 days', soon || mt ? 'warn' : '')}</div>` +
      card('Expenses & maintenance by equipment', dtable('eqexp', [['Equipment', r => r.name, nm], ['Branch', r => r.branch, r => esc(r.branch)], ['Operating', r => r.op, r => money(r.op), 1], ['Maintenance', r => r.mt, r => money(r.mt), 1], ['Repair', r => r.rp, r => money(r.rp), 1], ['Total', r => r.exp, r => '<b>' + money(r.exp) + '</b>', 1], ['Status', r => r.status, r => stB(r.status)], ['Last service', r => r.lastMaint, r => fd(r.lastMaint)], ['Next maintenance', r => r.due, r => `<span class="${r.due <= 30 ? 'eqx-due' : ''}">${fd(r.nextMaint)} · ${r.due < 0 ? 'overdue' : r.due + ' days'}</span>`]], C.rows, { sort: 8, }), 'DEMO DATA: the supplied sample has one combined expense figure per machine; it is split into operating, maintenance and repair using fixed category ratios.') },
    eqrec: C => { const T = C.T, tot = T.investment ? T.recovered / T.investment * 100 : 0, pb = C.rows.filter(r => r.payback != null); return `<div class="ms-grid g5">${kp('Recovery', pc(tot), 'of total investment', 'hi') + kp('Investment recovered', money(T.recovered)) + kp('Remaining investment', money(T.remaining), '', 'warn') + kp('Avg payback period', pb.length ? (pb.reduce((a, r) => a + r.payback, 0) / pb.length).toFixed(1) + ' months' : '—', 'machines with positive return') + kp('Fully recovered', int(C.done), 'of ' + C.rows.length + ' machines')}</div>` +
      card('Recovery and payback by equipment', dtable('eqrec', [['Equipment', r => r.name, nm], ['Investment', r => r.investment, r => money(r.investment), 1], ['Net return', r => r.net, r => money(r.net), 1], ['Recovery %', r => r.recovery, r => `<div class="eqx-mini"><u style="width:${Math.min(100, Math.max(0, r.recovery))}%"></u></div> ${pc(r.recovery)}`, 1], ['Remaining', r => r.remaining, r => money(r.remaining), 1], ['Est. payback', r => r.payback == null ? 9e9 : r.payback, r => r.payback == null ? 'Not available' : r.payback.toFixed(1) + ' months', 1], ['Status', r => r.net >= r.investment ? 0 : 1, r => r.net >= r.investment ? '<span class="pf-v ok">Recovered</span>' : '<span class="pf-v wl">In progress</span>']], C.rows, { sort: 3 }), 'Payback = investment ÷ average monthly net return over the selected months.') },
    eqbr: C => { const all = (window.__SRIKARA_BRANCHES || []).slice(); uniq('branch').forEach(b => { if (!all.includes(b)) all.push(b) }); const rows = all.sort().map(b => { const x = C.rows.filter(r => r.branch === b); if (!x.length) return { b, none: true }; const t = x.reduce((a, r) => { a.inv += r.investment; a.rev += r.rev; a.exp += r.exp; a.net += r.net; return a }, { inv: 0, rev: 0, exp: 0, net: 0 }); return Object.assign({ b, n: x.length }, t, { roi: t.net / t.inv * 100 }) }), has = rows.filter(r => !r.none);
      return card('Branch comparison', dtable('eqbr', [['Branch', r => r.b, r => esc(r.b)], ['Equipment', r => r.none ? -1 : r.n, r => r.none ? NA : int(r.n), 1], ['Investment', r => r.none ? -1 : r.inv, r => r.none ? NA : money(r.inv), 1], ['Revenue', r => r.none ? -1 : r.rev, r => r.none ? NA : money(r.rev), 1], ['Expenses', r => r.none ? -1 : r.exp, r => r.none ? NA : money(r.exp), 1], ['Net return', r => r.none ? -1 : r.net, r => r.none ? NA : money(r.net), 1], ['ROI', r => r.none ? -1 : r.roi, r => r.none ? NA : pc(r.roi), 1]], rows, { sort: 2 }), 'Branches without equipment records are shown as Not recorded, not as zero.') + `<div class="grid2">${card('Investment by branch', bars(has.map(r => ({ name: r.b, v: r.inv })), 'v', money, '#0F766E'))}${card('ROI by branch', bars(has.map(r => ({ name: r.b, v: r.roi })), 'v', pc, '#4F46E5'))}</div>` }
  };

  function render() { const C = calc(); Object.keys(TABS).forEach(t => { const h = document.getElementById(t + 'Dashboard'); if (h) h.innerHTML = bar(t) + `<div class="eqx-body">${VIEW[t](C)}</div>` });
    if (focus) { const el = document.querySelector(`[data-eq-q="${focus}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) } } }
  document.addEventListener('change', e => { const f = e.target.closest && e.target.closest('[data-eqf]'); if (!f) return; const k = f.dataset.eqf; S[k] = /^m[01]$/.test(k) ? +f.value : f.value;
    if (S.m0 > S.m1) { if (k === 'm0') S.m1 = S.m0; else S.m0 = S.m1 } focus = null; render() });
  document.addEventListener('input', e => { const q = e.target.closest && e.target.closest('[data-eq-q]'); if (!q) return; S.q[q.dataset.eqQ] = q.value; focus = q.dataset.eqQ; render() });
  document.addEventListener('click', e => { const t = e.target, c = t.closest ? t : null; if (!c) return; focus = null;
    const th = c.closest('[data-eq-sort]'); if (th) { const [tab, i] = th.dataset.eqSort.split(':'), o = S.sort[tab]; S.sort[tab] = { i: +i, d: o && o.i === +i ? -o.d : (+i === 0 ? 1 : -1) }; render(); return }
    const pk = c.closest('[data-eq-pick]'); if (pk) { S.equipment = pk.dataset.eqPick; render(); return }
    if (c.closest('[data-eq-reset]')) { Object.assign(S, { branch: '', department: '', category: '', equipment: '', m0: 0, m1: 11, q: {}, sort: {} }); render(); return }
    const ex = c.closest('[data-eq-export]'); if (ex && LAST[ex.dataset.eqExport]) { const L = LAST[ex.dataset.eqExport], q = v => '"' + String(v).replace(/"/g, '""') + '"', csv = [L.head].concat(L.rows).map(r => r.map(q).join(',')).join('\r\n'), a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + q('DEMO DATA – NOT ACTUAL HOSPITAL DATA') + '\r\n' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'equipment-' + ex.dataset.eqExport + '-demo.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
    const tab = c.closest('button[role="tab"]'); if (tab && /^t-eq(ov|reg|roi|rev|exp|rec|br)$/.test(tab.id)) setTimeout(render, 0) });
  render();
})();

/* =====================================================================
   MARKETING MANAGEMENT DASHBOARD
   Tabs: Marketing overview, Executives & targets, Referral records.
   Executives come from the bill register (referral type MARKETING, referral name = executive code).
   Targets and executive details are kept in this browser (localStorage key presco-mk).
   Demonstration targets / leads are labelled "(demo)" and can be switched off.
   ===================================================================== */
(function () {
  'use strict';
  let MKRT = { store: null, getBillRows: null };
  const MKROOT = { 'p-mk': 'marketingDashboard', 'p-me': 'mkExecDashboard', 'p-mr': 'mkRecDashboard' };
  const MKTAB = { 't-marketing': 'p-mk', 't-mkexec': 'p-me', 't-mkrec': 'p-mr' };
  const mkActive = r => !r.st || r.st === 'A';
  const mkDay = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const mkTitle = t => String(t || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  const mkTips = host => {
    if (host.__mkTips) return;
    host.__mkTips = true;
    const tip = () => document.getElementById('tip');
    host.addEventListener('mousemove', e => {
      const t = e.target.closest('[data-tip]'), el = tip();
      if (!el) return;
      if (!t) { el.classList.remove('on'); return; }
      el.innerHTML = t.dataset.tip;
      el.classList.add('on');
      el.style.left = Math.min(e.clientX + 14, window.innerWidth - 290) + 'px';
      el.style.top = (e.clientY + 16) + 'px';
    });
    host.addEventListener('mouseleave', () => { const el = tip(); if (el) el.classList.remove('on'); });
  };

/* ================= MARKETING MANAGEMENT =================
   Marketing executives come from the bill register: referral type MARKETING, referral name = executive code.
   Targets, employee details and status are entered here and kept in this browser (key presco-mk). */
const MK = {month: '', loc: '', exec: '', src: '', kind: '', gran: 'day', sort: 'ach', sel: '', q: '', st: 'all', more: false, go: 0, view: 'targets', open: 0};
const MKS = (() => { try { const j = JSON.parse(localStorage.getItem('presco-mk') || 'null'); if (j && j.execs) return j; } catch (e) {} return {execs: {}, hist: []}; })();
const mkSave = () => { try { localStorage.setItem('presco-mk', JSON.stringify(MKS)); } catch (e) {} };
function drawMk(pn){
 const host = document.getElementById(MKROOT[pn]); if (!host) return;
 try {
 const store = MKRT.store || {};
 const N = n => Math.round(n || 0).toLocaleString('en-IN');
 const S = n => { const a = Math.abs(n || 0); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : N(n); };
 const RS = n => '₹' + S(n), q = t => String(t == null ? '' : t).replace(/"/g, '&quot;').replace(/</g, '&lt;');
 const tc = mkTitle;
 const all = (MKRT.getBillRows ? MKRT.getBillRows() : []).filter(r => mkActive(r) && !/-CANCEL|-DELETED/i.test(r.type));
 const months = [...new Set(all.map(r => r.bdate.slice(0, 7)))].sort().reverse();
 if (MK.month !== 'all' && !months.includes(MK.month)) MK.month = months[0] || 'all';
 const inM = (r, m) => m === 'all' || r.bdate.slice(0, 7) === m;
 const kd = r => r.tran === 'IP' ? 'IPD' : 'OPD', ec = r => String(r.r1 || '').trim().toUpperCase();
 const mrows = all.filter(r => r.r1t === 'MARKETING' && ec(r));
 const fl = r => (!MK.loc || r.loc === MK.loc) && (!MK.exec || ec(r) === MK.exec) && (!MK.kind || kd(r) === MK.kind);
 const cur = mrows.filter(r => inM(r, MK.month) && fl(r));
 const pm = MK.month === 'all' ? null : months[months.indexOf(MK.month) + 1] || null;
 const prev = pm ? mrows.filter(r => inM(r, pm) && fl(r)) : [];
 const dim = MK.month === 'all' ? 30 : new Date(+MK.month.slice(0, 4), +MK.month.slice(5), 0).getDate();
 const last = Math.max(0, ...all.filter(r => inM(r, MK.month)).map(r => +r.bdate.slice(8)));
 const days = new Set(all.filter(r => inM(r, MK.month)).map(r => r.bdate)).size;
 const frac = MK.month === 'all' ? 1 : Math.min(1, last / dim), scale = MK.month === 'all' ? days / 30.4 : 1;
 const agg = rows => { const m = {}; rows.forEach(r => { const c = ec(r), o = m[c] = m[c] || {code: c, locs: {}, pts: new Set(), opd: new Set(), adm: new Set(), conv: new Set(), net: 0, opdNet: 0, ipNet: 0, n: 0}; o.locs[r.loc] = (o.locs[r.loc] || 0) + 1; o.pts.add(r.umr); if (kd(r) === 'OPD'){ o.opd.add(r.umr); o.opdNet += r.net || 0; } else { if (r.admn) o.adm.add(r.admn); o.ipNet += r.net || 0; } if ((r.net || 0) > 0) o.conv.add(r.umr); o.net += r.net || 0; o.n++; }); return m; };
 const A = agg(cur), AP = agg(prev);
 const ex = c => MKS.execs[c] || {}, active = c => ex(c).status !== 'Inactive';
 const roster = [...new Set([...mrows.map(ec), ...Object.keys(MKS.execs)])].filter(c => !MK.exec || c === MK.exec);
 const branch = c => ex(c).branch || (A[c] ? Object.entries(A[c].locs).sort((a, b) => b[1] - a[1])[0][0] : (mrows.find(r => ec(r) === c) || {}).loc) || '—';
 const demoOn = MKS.demo !== false, hh = c => { let h = 7; for (const ch of c) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
 const nDays = Math.max(new Set(all.map(r => r.bdate)).size, 1), FAC = [0.35, 0.55, 0.8, 0.95, 1.1, 1.3, 1.6, 2.0];
 const HH = [1.4, 1.05, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2];
 const demoTgt = c => { if (!demoOn) return 0; const acq = A[c] ? A[c].pts.size : 0; if (!acq) return Math.max(2, Math.round(new Set(mrows.filter(r => ec(r) === c).map(r => r.umr)).size / nDays * 30)); return Math.max(2, Math.round(acq / (HH[hh(c) % HH.length] * scale))); };
 const monthly = c => +ex(c).monthly || demoTgt(c);
 const leadOf = (c, acq) => demoOn ? Math.max(acq, Math.round(acq / (0.45 + (hh(c + 'L') % 41) / 100))) : null;
 const apptOf = (c, acq) => demoOn ? Math.max(acq, Math.round(leadOf(c, acq) * (0.7 + (hh(c + 'A') % 21) / 100))) : null;
 const dm = demoOn ? ' (demo)' : '';
 const tgt = c => monthly(c) * scale;
 const stat = (c, acq) => { const t = tgt(c); if (!t) return ['No target', 'nv']; const a = 100 * acq / t; if (a >= 100) return ['Target achieved', 'ok']; const e = 100 * frac, r = e ? a / e : 0; return r >= .9 ? ['On track', 'ok2'] : r >= .6 ? ['Needs attention', 'wl'] : ['Target at risk', 'rn']; };
 const sb = c => { const s2 = stat(c, A[c] ? A[c].pts.size : 0); return `<span class="pf-v ${s2[1]}">${s2[0]}</span>`; };
 const pbar = (p, e, c) => `<div class="mkbar"><i style="width:${Math.min(100, p)}%${c ? ';background:' + c : ''}"></i>${e ? `<b style="left:${Math.min(100, e)}%"></b>` : ''}</div>`;
 const kk = (l, v, n) => `<div class="mkk"><span>${l}</span><b>${v}</b><small>${n || '&nbsp;'}</small></div>`;
 const kp = (l, v, n) => `<div class="card"><p class="note" style="margin:0">${l}</p><p class="kpi">${v}</p><p class="note" style="margin:0">${n || '&nbsp;'}</p></div>`;
 const need = (l, w) => `<div class="card" style="border-style:dashed"><p class="note" style="margin:0">${l}</p><p class="kpi" style="font-size:16px">Awaiting report upload</p><p class="note" style="margin:0">${w}</p></div>`;
 const opt = (l, k, vals, all2) => `<div class="field"><label>${l}</label><select data-mk="${k}"><option value="">${all2}</option>${vals.map(v => `<option value="${q(v[0])}"${MK[k] === v[0] ? ' selected' : ''}>${q(v[1])}</option>`).join('')}</select></div>`;
 const mOpt = months.map(m => [m, m]).concat([['all', 'All loaded days']]);
 const filt = (extra, noExec) => `<div class="controls"><div class="field"><label>Period</label><select data-mk="month">${mOpt.map(v => `<option value="${v[0]}"${MK.month === v[0] ? ' selected' : ''}>${v[1]}</option>`).join('')}</select></div>${opt('Branch', 'loc', [...new Set(mrows.map(r => r.loc))].sort().map(v => [v, tc(v)]), 'All branches')}${noExec ? '' : opt('Executive', 'exec', [...new Set(mrows.map(ec))].sort().map(v => [v, v]), 'All executives')}${opt('OPD / IPD', 'kind', [['OPD', 'OPD'], ['IPD', 'IPD']], 'Both')}${extra || ''}<span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" id="mkcsv">Export (Excel / CSV)</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>`;
 const banner = demoOn ? '<div class="mkdemo"><span><b>Demo data on.</b> Targets and leads are samples. Patients, OPD / IPD and revenue are real billing data.</span><button type="button" class="btn ghost sm" id="mkdemo">Turn off</button></div>' : '<div class="mkdemo off"><span>Demo data is off.</span><button type="button" class="btn ghost sm" id="mkdemo">Use demo data</button></div>';
 const codes = Object.keys(A);
 const rowsE = roster.filter(c => A[c] || ex(c).monthly).map(c => { const a = A[c] || {pts: new Set(), opd: new Set(), adm: new Set(), conv: new Set(), net: 0}, t = tgt(c), acq = a.pts.size; return {c, a, t, acq, lead: leadOf(c, acq), appt: apptOf(c, acq), ach: t ? 100 * acq / t : null, st: stat(c, acq)}; });
 let html = '';
 if (!mrows.length){ host.innerHTML = '<div class="card"><h2>No marketing referrals loaded</h2><p class="note" style="margin:0">Marketing executives come from the bill register export (referral type MARKETING).</p></div>'; return; }
 if (pn === 'p-mk'){
  const tA = rowsE.filter(r => r.t && active(r.c)), tTot = tA.reduce((a, r) => a + r.t, 0), aTot = tA.reduce((a, r) => a + r.acq, 0), allPts = new Set(cur.map(r => r.umr)).size;
  const opdP = new Set(cur.filter(r => kd(r) === 'OPD').map(r => r.umr)).size, adm = new Set(cur.filter(r => kd(r) === 'IPD' && r.admn).map(r => r.admn)).size, rev = cur.reduce((a, r) => a + (r.net || 0), 0);
  const pct = tTot ? 100 * aTot / tTot : null, exp = 100 * frac;
  const leadTot = rowsE.filter(r => active(r.c)).reduce((a, r) => a + (r.lead || 0), 0), apptTot = rowsE.filter(r => active(r.c)).reduce((a, r) => a + (r.appt || 0), 0);
  const withT = rowsE.filter(r => r.t && active(r.c)).sort((a, b) => b.ach - a.ach), top = withT[0], low = withT[withT.length - 1];
  const cnt = k => rowsE.filter(r => active(r.c) && r.st[0] === k).length;
  const ranked = withT.slice(), shown = ranked.filter(r => MK.st === 'all' || (MK.st === 'pending' ? r.ach < 100 : r.st[0] === MK.st));
  const mixed = (() => { const C = shown.filter(r => r.ach >= 100).slice(0, 4), P = shown.filter(r => r.ach < 100), pk = P.length <= 8 ? P : Array.from({length: 8}, (_, i) => P[Math.round(i * (P.length - 1) / 7)]); return [...C, ...pk].sort((a, b) => b.ach - a.ach); })();
  const scList = MK.more ? shown : (MK.st === 'all' && shown.length > 12 ? mixed : shown.slice(0, 12));
  const SC = {'Target achieved': ['#14B8A6', '#047857'], 'On track': ['#38BDF8', '#0369A1'], 'Needs attention': ['#F59E0B', '#92400E'], 'Target at risk': ['#F87171', '#B91C1C']};
  const pcard = (t, r) => r ? `<div class="card"><h2>${t}</h2><div class="pf-who"><span class="pf-av">${q(r.c.slice(0, 2))}</span><div><b>${q(r.c)}</b><span>${tc(branch(r.c))}</span></div></div><div class="pf-mini"><div><b>${N(r.t)}</b>Target${dm}</div><div><b>${N(r.acq)}</b>Acquired</div><div><b>${r.ach.toFixed(0)}%</b>Achieved</div><div><b>${N(Math.max(r.t - r.acq, 0))}</b>Remaining</div><div>${sb(r.c)}</div></div></div>` : '';
  const sorters = {ach: (a, b) => (b.ach == null ? -1 : b.ach) - (a.ach == null ? -1 : a.ach), pts: (a, b) => b.acq - a.acq, ipd: (a, b) => b.a.adm.size - a.a.adm.size, rev: (a, b) => b.a.net - a.a.net};
  const team = rowsE.slice().sort(sorters[MK.sort]);
  const sel = MK.sel && A[MK.sel] ? MK.sel : (team[0] || {}).c; MK.sel = sel;
  const sa = A[sel] || {pts: new Set(), opd: new Set(), adm: new Set(), net: 0, n: 0}, sp = AP[sel] || {pts: new Set(), adm: new Set(), net: 0}, st3 = stat(sel, sa.pts.size), tS = tgt(sel);
  const dlt = (c2, p2) => p2 ? `${c2 >= p2 ? '+' : ''}${(100 * (c2 - p2) / p2).toFixed(0)}% vs ${pm}` : 'no earlier month';
  const per = (rows, key) => { const m = {}; rows.forEach(r => { const k = key(r); (m[k] = m[k] || new Set()).add(r.umr); }); return m; };
  const wk = d => { const t = new Date(d + 'T00:00:00Z'), w = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - w); return t.toISOString().slice(0, 10); };
  const key = MK.gran === 'month' ? r => r.bdate.slice(0, 7) : MK.gran === 'week' ? r => wk(r.bdate) : r => r.bdate;
  const trRows = mrows.filter(fl), tm = per(trRows, key), ks = Object.keys(tm).sort();
  const W = 860, H = 220, PL = 46, PB = 36, PT = 12, mx = Math.max(...ks.map(k => tm[k].size), 1) * 1.15, bw = (W - PL - 10) / Math.max(ks.length, 1), y = v => PT + (H - PT - PB) * (1 - v / mx), st2 = Math.ceil(ks.length / 12), lab = k => MK.gran === 'month' ? k : mkDay(k);
  let g = ''; for (let i = 0; i <= 4; i++){ const v = mx * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${N(v)}</text>`; }
  ks.forEach((k, i) => { const x = PL + i * bw + bw * .14; g += `<rect class="hitbar" x="${x}" y="${y(tm[k].size)}" width="${bw * .72}" height="${Math.max(1, H - PB - y(tm[k].size))}" rx="2" fill="#14B8A6" data-tip="${q('<span class="t">' + lab(k) + '</span>' + N(tm[k].size) + ' patients')}"/>`; if (i % st2 === 0) g += `<text x="${x + bw * .36}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#64748B" font-family="Inter">${lab(k)}</text>`; });
  const srcRows = all.filter(r => r.r1t && r.r1t !== 'Walk-in' && inM(r, MK.month) && (!MK.loc || r.loc === MK.loc) && (!MK.kind || kd(r) === MK.kind)), sm = {};
  srcRows.forEach(r => { const o = sm[r.r1t] = sm[r.r1t] || {k: r.r1t, pts: new Set(), opd: new Set(), adm: new Set(), net: 0, n: 0}; o.pts.add(r.umr); if (kd(r) === 'OPD') o.opd.add(r.umr); else if (r.admn) o.adm.add(r.admn); o.net += r.net || 0; o.n++; });
  const sl = Object.values(sm).sort((a, b) => b.pts.size - a.pts.size), sTot = sl.reduce((a, o) => a + o.pts.size, 0) || 1;
  const monthsTbl = months.slice().reverse().map(m => { const rr = mrows.filter(r => inM(r, m) && fl(r)); return {m, p: new Set(rr.map(r => r.umr)).size, o: rr.filter(r => kd(r) === 'OPD').reduce((a, r) => a + (r.net || 0), 0), i: rr.filter(r => kd(r) === 'IPD').reduce((a, r) => a + (r.net || 0), 0)}; });
  const recent = (() => { const rr = cur.filter(r => ec(r) === sel).sort((a, b) => a.bdate < b.bdate ? 1 : -1).slice(0, 8); return rr.length ? `<h3 style="margin:18px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Recent referrals</h3><table class="btx"><thead><tr><th class="l">Date</th><th class="l">UHID</th><th>OPD / IPD</th><th>Revenue</th></tr></thead><tbody>${rr.map(r => `<tr><td class="l">${r.bdate}</td><td class="l">${q(r.umr)}</td><td>${kd(r)}</td><td><b>${N(r.net)}</b></td></tr>`).join('')}</tbody></table>` : ''; })();
  const fun = [['Referrals received' + dm, demoOn ? leadTot : null], ['Appointments scheduled' + dm, demoOn ? apptTot : null], ['Patients visited (billed)', allPts], ['OPD patients', opdP], ['IPD admissions', adm], ['Converted (with revenue)', new Set(cur.filter(r => (r.net || 0) > 0).map(r => r.umr)).size]];
  const fmx = Math.max(allPts, leadTot, 1);
  html = filt('', true) + banner + `<div class="mkkpis">${kk('Marketing executives', rowsE.filter(r => active(r.c)).length, N(codes.length) + ' with patients this period')}${kk('Patients acquired', N(allPts), N(opdP) + ' OPD · ' + N(adm) + ' IPD admissions')}${demoOn ? kp('Referrals received (demo)', N(leadTot), leadTot ? (100 * allPts / leadTot).toFixed(0) + '% became patients' : '') : kk('Referrals received', '—', 'needs referral records')}${kk('Revenue through marketing', RS(rev), 'billed revenue of these patients')}${kk('Overall target achievement', pct == null ? '—' : pct.toFixed(0) + '%', tTot ? N(aTot) + ' of ' + N(tTot) + ' patients' + dm : 'no targets assigned yet')}${kk('Target still to go', tTot ? N(Math.max(tTot - aTot, 0)) : '—', tTot && aTot > tTot ? N(aTot - tTot) + ' above target' : 'for the whole team')}</div>
  <div class="mkseg">${[['targets', 'Targets and performance'], ['funnel', 'Funnel and revenue'], ['sources', 'Sources and trends']].map(v => `<button type="button" class="${MK.view === v[0] ? 'on' : ''}" data-mkview="${v[0]}">${v[1]}</button>`).join('')}</div>
  ${MK.view === 'targets' ? `<div class="card" style="margin-top:16px"><h2>Who has completed their target</h2>
  <p class="note" style="margin:0 0 10px">${tTot ? 'Coloured bar = patients acquired. Black line = where an executive should be by now (' + exp.toFixed(0) + '% of the period gone).' + (demoOn ? ' Targets are demonstration values.' : '') : 'No targets assigned. Add monthly targets in Executives &amp; targets.'}</p>
  ${tTot ? `<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:2px"><span><b>Whole team: ${N(aTot)}</b> of ${N(tTot)} patients</span><span>${pct.toFixed(0)}% achieved</span></div>${pbar(pct, exp)}` : ''}
  ${ranked.length ? `<div class="mkhl"><span>Top performer: <b>${q(ranked[0].c)}</b> (${ranked[0].ach.toFixed(0)}%)</span><span>Lowest: <b>${q(ranked[ranked.length - 1].c)}</b> (${ranked[ranked.length - 1].ach.toFixed(0)}%)</span></div>` : ''}
  <div class="dchips" style="margin:12px 0 4px">${[['all', 'All', ranked.length], ['Target achieved', 'Completed', cnt('Target achieved')], ['pending', 'Pending', ranked.filter(r => r.ach < 100).length], ['On track', 'On track', cnt('On track')], ['Needs attention', 'Needs attention', cnt('Needs attention')], ['Target at risk', 'At risk', cnt('Target at risk')]].map(c2 => `<button type="button" class="dchip${MK.st === c2[0] ? ' on' : ''}" data-mkst="${c2[0]}">${c2[1]} <b>${c2[2]}</b></button>`).join('')}</div>
  ${!MK.more && MK.st === 'all' && shown.length > 12 ? '<p class="note" style="margin:8px 0 0">Showing 4 completed and 8 pending executives. Use the buttons above to see one group, or show all.</p>' : ''}
  <div class="mkhead"><span>#</span><span>Executive</span><span>Progress</span><span>Achieved</span><span>Status</span></div>
  ${scList.map(r => { const col = SC[r.st[0]] || ['#94A3B8', '#475569'], rk = ranked.indexOf(r), over = Math.max(r.acq - r.t, 0), left = Math.max(r.t - r.acq, 0); return `<div class="mkrow${r.ach >= 100 ? ' done' : ''}" data-ex="${q(r.c)}"><span class="rank">${rk + 1}</span><div><b class="docname">${q(r.c)}</b>${rk === 0 ? ' <span class="tag" style="background:#E3F7EF;color:#047857">Top performer</span>' : (rk === ranked.length - 1 && ranked.length > 1 ? ' <span class="tag" style="background:#FDE6EA;color:#9F1239">Lowest</span>' : '')}<span class="mkt">${tc(branch(r.c))}</span></div><div>${pbar(r.ach, 100 * frac, col[0])}<span class="mkt">${N(r.acq)} of ${N(r.t)} patients${dm}</span></div><b class="mkpct" style="color:${col[1]}">${r.ach.toFixed(0)}%</b><div>${sb(r.c)}<span class="mkt">${r.ach >= 100 ? 'Completed' + (over ? ', ' + N(over) + ' extra' : '') : N(left) + ' more to go'}</span></div></div>`; }).join('') || '<p class="note">No executives in this group.</p>'}
  ${shown.length > 12 ? `<div style="text-align:center;margin-top:10px"><button type="button" class="btn ghost sm" id="mkmore">${MK.more ? 'Show the summary view' : 'Show all ' + shown.length + ' executives'}</button></div>` : ''}</div>
  <details class="dept" style="margin-top:16px"><summary><span class="dname">Detailed team table: leads, conversion, OPD, IPD and revenue</span></summary><div class="inner" style="padding:0 16px 16px">
  <div class="card" style="margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Marketing team performance</h2><div class="field" style="flex-direction:row;align-items:center;gap:8px"><label>Sort by</label><select data-mk="sort">${[['ach', 'Highest achievement'], ['pts', 'Highest patient acquisition'], ['ipd', 'Highest IPD admissions'], ['rev', 'Highest revenue']].map(v => `<option value="${v[0]}"${MK.sort === v[0] ? ' selected' : ''}>${v[1]}</option>`).join('')}</select></div></div>
  <div class="lgscroll" style="margin-top:10px"><table><thead><tr><th class="l">Executive</th><th class="l">Branch</th><th>Target${dm}</th><th>Leads received${dm}</th><th>Patients acquired</th><th>Conversion${dm}</th><th>Achievement</th><th>OPD patients</th><th>IPD admissions</th><th>Revenue</th><th class="l">Status</th></tr></thead><tbody>${team.map(r => `<tr class="brrow${r.c === sel ? ' open' : ''}" data-ex="${q(r.c)}"><td class="l"><b class="docname">${q(r.c)}</b>${active(r.c) ? '' : ' <span class="tag">inactive</span>'}</td><td class="l">${tc(branch(r.c))}</td><td>${r.t ? N(r.t) : '—'}</td><td>${r.lead == null ? '—' : N(r.lead)}</td><td><b>${N(r.acq)}</b></td><td>${r.lead ? (100 * r.acq / r.lead).toFixed(0) + '%' : '—'}</td><td style="min-width:130px">${r.ach == null ? '—' : r.ach.toFixed(0) + '%' + pbar(r.ach, 100 * frac)}</td><td>${N(r.a.opd.size)}</td><td>${N(r.a.adm.size)}</td><td>${RS(r.a.net)}</td><td class="l">${sb(r.c)}</td></tr>`).join('')}</tbody></table></div></div>
  </div></details>` : ''}
  ${MK.view === 'funnel' ? `<div class="grid2"><div class="card"><h2>Referral conversion funnel</h2><table class="btx"><tbody>${fun.map((f, i) => `<tr><td class="l">${f[0]}</td><td style="width:60%">${f[1] == null ? `<span class="note">Awaiting report upload</span>` : `<b>${N(f[1])}</b>${i < 3 ? '' : ` <span class="note">(${allPts ? (100 * f[1] / allPts).toFixed(0) : 0}% of visited)</span>`}<span class="bar" style="width:${Math.max(3, 100 * f[1] / fmx)}%"></span>`}</td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h2>Marketing revenue</h2><table class="btx"><thead><tr><th class="l">Month</th><th>Patients</th><th>OPD revenue</th><th>IPD revenue</th><th>Total</th></tr></thead><tbody>${monthsTbl.map(m => `<tr><td class="l">${m.m}</td><td>${N(m.p)}</td><td>${RS(m.o)}</td><td>${RS(m.i)}</td><td><b>${RS(m.o + m.i)}</b></td></tr>`).join('')}</tbody></table></div></div>
  ` : ''}
  ${MK.view === 'sources' ? `<div class="card" style="margin-top:16px"><h2>Referral source analysis</h2><div style="overflow-x:auto"><table class="btx"><thead><tr><th class="l">Referral source</th><th>Referral bills</th><th>Patients</th><th>OPD patients</th><th>IPD admissions</th><th>Share of patients</th><th>Revenue</th></tr></thead><tbody>${sl.map(o => `<tr><td class="l">${tc(o.k)}</td><td>${N(o.n)}</td><td><b>${N(o.pts.size)}</b></td><td>${N(o.opd.size)}</td><td>${N(o.adm.size)}</td><td>${(100 * o.pts.size / sTot).toFixed(1)}%<span class="bar" style="width:${Math.max(3, 100 * o.pts.size / (sl[0].pts.size || 1))}%"></span></td><td>${RS(o.net)}</td></tr>`).join('')}</tbody></table></div><p class="note" style="margin:8px 0 0">Walk-ins excluded. Clinic and camp / health-event sources are not recorded separately in the data.</p></div>
  <div class="card" style="margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Patients acquired over time</h2><div class="field" style="flex-direction:row;align-items:center;gap:8px"><label>View</label><select data-mk="gran">${[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(v => `<option value="${v[0]}"${MK.gran === v[0] ? ' selected' : ''}>${v[1]}</option>`).join('')}</select></div></div><svg viewBox="0 0 ${W} ${H}">${g}</svg></div>` : ''}
  ${MK.open ? `<div class="mkdrawer-bg" data-mkclose></div><aside class="mkdrawer"><button type="button" class="mkx" data-mkclose aria-label="Close">&times;</button><div class="card" id="mkind" style="margin-top:16px"><h2>Individual performance: ${q(sel)}</h2><p class="note">Click a name in the table above to change executive.</p>
  <div class="grid3" style="margin-top:0">${kp('Personal target', tS ? N(tS) : '—', sb(sel))}${kp('Actual achievement', N(sa.pts.size), tS ? (100 * sa.pts.size / tS).toFixed(0) + '% achieved' : 'no target set')}${kp('Leads received' + dm, demoOn ? N(leadOf(sel, sa.pts.size)) : '—', demoOn && leadOf(sel, sa.pts.size) ? (100 * sa.pts.size / leadOf(sel, sa.pts.size)).toFixed(0) + '% converted' : 'needs referral records')}${kp('Remaining target', tS ? N(Math.max(tS - sa.pts.size, 0)) : '—', tS && sa.pts.size > tS ? N(sa.pts.size - tS) + ' above target' : '')}${kp('OPD patients / IPD admissions', N(sa.opd.size) + ' / ' + N(sa.adm.size), '')}${kp('Revenue generated', RS(sa.net), dlt(sa.net, sp.net))}${kp('Previous month', pm ? N(sp.pts.size) + ' patients' : '—', pm ? dlt(sa.pts.size, sp.pts.size) : '')}</div></div>${recent}</aside>` : ''}`;
 }
 if (pn === 'p-me'){
  const hist = MKS.hist.slice(-25).reverse(), all2 = [...new Set([...mrows.map(ec), ...Object.keys(MKS.execs)])].sort();
  const inp = (c, f, t, w) => `<input data-mkf="${q(c)}|${f}" type="${t || 'text'}" value="${q(ex(c)[f] || '')}" style="min-width:0;width:${w || 90}px;padding:5px 7px;font-size:12px"${t === 'number' ? ` placeholder="${f === 'monthly' ? (demoOn && !ex(c).monthly ? 'demo ' + demoTgt(c) : '') : 'auto'}"` : ''}>`;
  const locs = [...new Set(mrows.map(r => r.loc))].sort();
  html = banner + `<div class="card" style="margin-top:14px"><h2>Add a marketing executive</h2><div class="controls" style="border:0;padding:0;margin:0;box-shadow:none"><div class="field"><label>Name or code</label><input id="mkn" placeholder="e.g. BODUPPAL-SR"></div><div class="field"><label>Employee ID</label><input id="mki" style="min-width:110px"></div><div class="field"><label>Branch</label><select id="mkb"><option value="">—</option>${locs.map(l => `<option>${tc(l)}</option>`).join('')}</select></div><div class="field"><label>Territory</label><input id="mkt" style="min-width:120px"></div><div class="field"><label>Monthly patient target</label><input id="mkm" type="number" style="min-width:110px"></div><button type="button" class="btn" id="mkadd">Add</button></div></div>
  <div class="card" style="margin-top:16px"><h2>Executives and targets</h2><p class="note">Targets are monthly patient counts. Weekly, daily, quarterly and yearly targets are worked out from the monthly figure unless you type one. Changes are logged below.</p>
  <div class="lgscroll"><table><thead><tr><th class="l">Executive</th><th class="l">Branch</th><th class="l">Employee ID</th><th class="l">Territory</th><th class="l">Contact</th><th class="l">Joined</th><th class="l">Status</th><th>Monthly</th><th>OPD</th><th>IPD</th><th>Weekly</th><th>Daily</th><th>Quarterly</th><th>Yearly</th></tr></thead><tbody>${all2.map(c => `<tr><td class="l"><b>${q(c)}</b></td><td class="l">${tc(branch(c))}</td><td class="l">${inp(c, 'id')}</td><td class="l">${inp(c, 'territory', 'text', 110)}</td><td class="l">${inp(c, 'contact', 'text', 110)}</td><td class="l">${inp(c, 'joined', 'date', 130)}</td><td class="l"><select data-mkf="${q(c)}|status" style="min-width:0;padding:5px 7px;font-size:12px"><option${active(c) ? ' selected' : ''}>Active</option><option${active(c) ? '' : ' selected'}>Inactive</option></select></td><td>${inp(c, 'monthly', 'number', 80)}</td><td>${inp(c, 'opd', 'number', 70)}</td><td>${inp(c, 'ipd', 'number', 70)}</td><td>${inp(c, 'weekly', 'number', 70)}</td><td>${inp(c, 'daily', 'number', 70)}</td><td>${inp(c, 'quarterly', 'number', 80)}</td><td>${inp(c, 'yearly', 'number', 80)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card" style="margin-top:16px"><h2>Target and detail change history</h2>${hist.length ? `<table class="btx"><thead><tr><th class="l">When</th><th class="l">Executive</th><th class="l">Field</th><th>Old</th><th>New</th></tr></thead><tbody>${hist.map(h => `<tr><td class="l">${q(h.t)}</td><td class="l">${q(h.c)}</td><td class="l">${q(h.f)}</td><td>${q(h.o) || '—'}</td><td><b>${q(h.n) || '—'}</b></td></tr>`).join('')}</tbody></table>` : '<p class="note" style="margin:0">No changes yet.</p>'}</div>
  <p class="note" style="margin-top:10px">Saved in this browser only. Role-based access needs a login system, which this file does not have.</p>`;
 }
 if (pn === 'p-mr'){
  const srcs = [...new Set(all.map(r => r.r1t).filter(x => x && x !== 'Walk-in'))].sort(), SR = MK.src || 'MARKETING';
  const rr = all.filter(r => r.r1t === SR && inM(r, MK.month) && (!MK.loc || r.loc === MK.loc) && (!MK.exec || ec(r) === MK.exec) && (!MK.kind || kd(r) === MK.kind) && (!MK.q || (r.umr + ' ' + r.r1 + ' ' + r.r2 + ' ' + r.dept).toLowerCase().includes(MK.q.toLowerCase()))).sort((a, b) => a.bdate < b.bdate ? 1 : -1);
  html = filt(`<div class="field"><label>Referral source</label><select data-mk="src">${srcs.map(v => `<option value="${q(v)}"${SR === v ? ' selected' : ''}>${tc(v)}</option>`).join('')}</select></div><div class="field"><label>Search</label><input type="search" id="mkq" value="${q(MK.q)}" placeholder="UHID, executive, department"></div>`) + `<div class="card" style="margin-top:16px"><h2>Referral records</h2><p class="note">${N(rr.length)} bills · ${N(new Set(rr.map(r => r.umr)).size)} unique patients${rr.length > 300 ? ' · showing the latest 300' : ''}. Patient names are not stored; UHID identifies the patient.</p>
  <div class="lgscroll"><table><thead><tr><th class="l">Date</th><th class="l">Executive</th><th class="l">Referral source</th><th class="l">Referring doctor / organisation</th><th class="l">UHID</th><th class="l">Department</th><th>OPD / IPD</th><th class="l">Bill</th><th>Revenue</th></tr></thead><tbody>${rr.slice(0, 300).map(r => `<tr><td class="l">${r.bdate}</td><td class="l">${SR === 'MARKETING' ? q(ec(r)) : '—'}</td><td class="l">${tc(r.r1t)}</td><td class="l">${q(SR === 'MARKETING' ? r.r2 : r.r1) || '—'}</td><td class="l">${q(r.umr)}</td><td class="l">${tc(r.dept)}</td><td>${kd(r)}</td><td class="l">${q(r.bill)}</td><td><b>${N(r.net)}</b></td></tr>`).join('')}</tbody></table></div></div>`;
 }
 host.innerHTML = html;
 host.querySelectorAll('[data-mk]').forEach(s2 => { s2.onchange = () => { MK[s2.dataset.mk] = s2.value; drawMk(pn); }; });
 host.querySelectorAll('[data-ex]').forEach(t => { t.onclick = () => { MK.sel = t.dataset.ex; MK.open = 1; drawMk(pn); }; });
 host.querySelectorAll('[data-mkst]').forEach(b => { b.onclick = () => { MK.st = b.dataset.mkst; MK.more = false; drawMk(pn); }; });
 host.querySelectorAll('[data-mkview]').forEach(b => { b.onclick = () => { MK.view = b.dataset.mkview; drawMk(pn); }; });
 host.querySelectorAll('[data-mkclose]').forEach(b => { b.onclick = () => { MK.open = 0; drawMk(pn); }; });
 const mm2 = host.querySelector('#mkmore'); if (mm2) mm2.onclick = () => { MK.more = !MK.more; drawMk(pn); };
 if (MK.go){ const e2 = host.querySelector('#mkind'); if (e2) e2.scrollIntoView({behavior: 'smooth', block: 'start'}); MK.go = 0; }
 const dmb = host.querySelector('#mkdemo'); if (dmb) dmb.onclick = () => { MKS.demo = !demoOn; mkSave(); drawMk(pn); };
 const cv = host.querySelector('#mkcsv'); if (cv) cv.onclick = () => { const b = document.getElementById('hcsv'); if (b) b.click(); };
 const mq = host.querySelector('#mkq'); if (mq) mq.oninput = () => { MK.q = mq.value; MK.fq = 1; drawMk(pn); }; if (mq && MK.fq){ mq.focus(); mq.setSelectionRange(mq.value.length, mq.value.length); MK.fq = 0; }
 host.querySelectorAll('[data-mkf]').forEach(i2 => { i2.onchange = () => { const [c, f] = i2.dataset.mkf.split('|'), e = MKS.execs[c] = MKS.execs[c] || {}, o = e[f] == null ? '' : String(e[f]); let v = i2.value; if (f === 'status') v = v; else if (i2.type === 'number') v = v === '' ? '' : +v; e[f] = v; if (String(v) !== o) MKS.hist.push({t: new Date().toLocaleString('en-IN'), c, f, o, n: String(v)}); mkSave(); drawMk(pn); }; });
 const ad = host.querySelector('#mkadd'); if (ad) ad.onclick = () => { const c = host.querySelector('#mkn').value.trim().toUpperCase(); if (!c) return; MKS.execs[c] = Object.assign(MKS.execs[c] || {}, {id: host.querySelector('#mki').value, branch: host.querySelector('#mkb').value, territory: host.querySelector('#mkt').value, monthly: +host.querySelector('#mkm').value || ''}); MKS.hist.push({t: new Date().toLocaleString('en-IN'), c, f: 'added', o: '', n: 'executive added'}); mkSave(); drawMk(pn); };
 mkTips(host);
 } catch (e) { console.error(e); host.innerHTML = '<div class="card"><h2>This view could not be drawn</h2></div>'; }
}

  const mkRenderAll = () => Object.keys(MKROOT).forEach(drawMk);
  const mkPrevReady = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => {
    if (typeof mkPrevReady === 'function') mkPrevReady(payload);
    MKRT = payload || MKRT;
    mkRenderAll();
  };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && MK.open) { MK.open = 0; drawMk('p-mk'); } });
  document.addEventListener('click', e => {
    const b = e.target.closest('button[role="tab"]');
    if (b && MKTAB[b.id] && MKRT.store) setTimeout(() => drawMk(MKTAB[b.id]), 0);
  });
})();

/* =====================================================================
   CLAIMS, BRANCH COMPARISON, NEW DOCTORS AND SIDEBAR "AT A GLANCE"
   Receivables, ageing, daily collections and bed occupancy come from the management dashboard report.
   Claim status is derived from bill receipts in the bill register (settled / part-received / pending);
   approval and rejection status is not recorded in the loaded reports.
   ===================================================================== */
(function () {
  'use strict';
  let XR = { store: null, getBillRows: null, data: null };
  const ROOT = { clov: 'clovDashboard', clar: 'clarDashboard', clpy: 'clpyDashboard', clrec: 'clrecDashboard', brc: 'brcDashboard', nd: 'ndDashboard', bdov: 'bdovDashboard', bdfc: 'bdfcDashboard', bddp: 'bddpDashboard', bdwd: 'bdwdDashboard' };
  const TABS = { 't-clov': 'clov', 't-clar': 'clar', 't-clpy': 'clpy', 't-clrec': 'clrec', 't-brc': 'brc', 't-newdoc': 'nd', 't-bdov': 'bdov', 't-bdfc': 'bdfc', 't-bddp': 'bddp', 't-bdwd': 'bdwd' };
  const XS = { loc: '', dept: '', pay: '', stat: '', q: '', month: '', a: '', b: '', from: '', to: '', ageMin: '', ageMax: '' };
  const N = n => Math.round(n || 0).toLocaleString('en-IN');
  const C = n => { const a = Math.abs(n || 0); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : N(n); };
  const RS = n => '₹' + C(n), q = t => String(t == null ? '' : t).replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const tc = t => String(t || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  const active = r => !r.st || r.st === 'A';
  const dl = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const payOf = r => { const c = String(r.cmp || '').toUpperCase(), t = r.ctype;
    if (/PMJAY|AYUSHMAN|PM-JAY/.test(c)) return 'PMJAY';
    if (/AAROGYASRI|\bEHS\b|EHS-|CGHS|ESIC|ECHS|CMCHIS/.test(c) || t === 'Govt/Psu') return 'Government schemes';
    if (/TPA/.test(c)) return 'TPA';
    if (t === 'Insurance' || /INSURANCE|ASSURANCE|LOMBARD/.test(c)) return 'Insurance';
    if (t === 'Corporate') return 'Corporate';
    if (!c || c === 'GENERAL' || /CASH/.test(c) || !t) return 'Cash / general';
    return 'Other'; };
  const kindOf = r => r.tran === 'OPP' ? 'Pharmacy' : r.tran === 'OP' ? 'OPD' : /^ER IP FINAL|-ER$/i.test(r.type) ? 'ER' : 'IPD';
  const snaps = () => ((XR.store && XR.store.snapshots) || []).filter(s => s.data && s.data.kpi).slice().sort((a, b) => a.asOf < b.asOf ? -1 : 1);
  const kk = (l, v, n, tone) => `<div class="mkk"><span>${l}</span><b${tone ? ` style="color:${tone}"` : ''}>${v}</b><small>${n || '&nbsp;'}</small></div>`;
  const card = (t, body, note) => `<div class="card" style="margin-top:16px"><h2>${t}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</div>`;
  const empty = (t, w) => `<div class="card" style="margin-top:16px"><h2>${t}</h2><p class="note" style="margin:0">${w}</p></div>`;
  const opt = (l, k, vals, all) => `<div class="field"><label>${l}</label><select data-xs="${k}"><option value="">${all}</option>${vals.map(v => `<option value="${q(v[0])}"${XS[k] === v[0] ? ' selected' : ''}>${q(v[1])}</option>`).join('')}</select></div>`;
  const tips = host => { if (host.__xt) return; host.__xt = true; const el = () => document.getElementById('tip');
    host.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'), x = el(); if (!x) return; if (!t) { x.classList.remove('on'); return; } x.innerHTML = t.dataset.tip; x.classList.add('on'); x.style.left = Math.min(e.clientX + 14, window.innerWidth - 290) + 'px'; x.style.top = (e.clientY + 16) + 'px'; });
    host.addEventListener('mouseleave', () => { const x = el(); if (x) x.classList.remove('on'); }); };
  const bars = (items, o) => { o = o || {}; const W = 860, H = 220, PL = 56, PB = 34, PT = 12, mx = Math.max(...items.map(i => i.v), 1) * 1.15, bw = (W - PL - 10) / Math.max(items.length, 1), y = v => PT + (H - PT - PB) * (1 - v / mx), st = Math.ceil(items.length / 14);
    let g = ''; for (let i = 0; i <= 4; i++) { const v = mx * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${C(v)}</text>`; }
    items.forEach((it, i) => { const x = PL + i * bw + bw * .14; g += `<rect class="hitbar" x="${x}" y="${y(it.v)}" width="${bw * .72}" height="${Math.max(1, H - PB - y(it.v))}" rx="2" fill="${it.c || '#14B8A6'}" data-tip="${q('<span class="t">' + it.l + '</span>' + (o.fmt ? o.fmt(it.v) : RS(it.v)))}"/>`; if (i % st === 0) g += `<text x="${x + bw * .36}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#64748B" font-family="Inter">${it.l}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}">${g}</svg>`; };
  const line = items => { const W = 860, H = 200, PL = 60, PB = 30, PT = 12, mn = Math.min(...items.map(i => i.v)), mx = Math.max(...items.map(i => i.v)), lo = mn - (mx - mn) * .3, hi = mx + (mx - mn) * .15 || 1, st = (W - PL - 14) / Math.max(items.length - 1, 1), y = v => PT + (H - PT - PB) * (1 - (v - lo) / ((hi - lo) || 1)), s2 = Math.ceil(items.length / 10);
    let g = ''; for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${C(v)}</text>`; }
    g += `<path d="${items.map((p, i) => (i ? 'L' : 'M') + (PL + i * st) + ' ' + y(p.v)).join(' ')}" fill="none" stroke="#0D9488" stroke-width="2.5"/>`;
    items.forEach((p, i) => { g += `<circle class="hitbar" cx="${PL + i * st}" cy="${y(p.v)}" r="3.5" fill="#fff" stroke="#0D9488" stroke-width="2" data-tip="${q('<span class="t">' + p.l + '</span>' + RS(p.v))}"/>`; if (i % s2 === 0) g += `<text x="${PL + i * st}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748B" font-family="Inter">${p.l}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}">${g}</svg>`; };
  const tbl = (head, rows, o) => `<div style="overflow-x:auto"><table class="btx"><thead><tr>${head.map((h, i) => `<th${i === 0 ? ' class="l"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${o && o.cls ? ` class="${o.cls}"` : ''}>${r.map((c, i) => `<td${i === 0 ? ' class="l"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const stBadge = s => `<span class="pf-v ${s === 'Settled' ? 'ok' : s === 'Part-received' ? 'ok2' : 'wl'}">${s}</span>`;
  function claims() {
    const ss = snaps(), asOf = ss.length ? ss[ss.length - 1].asOf : '';
    const age = r => asOf ? Math.max(0, Math.round((Date.parse(asOf) - Date.parse(r.bdate)) / 864e5)) : 0;
    const rows = (XR.getBillRows ? XR.getBillRows() : []).filter(r => active(r) && !/-CANCEL|-DELETED/i.test(r.type) && (r.net || 0) > 0).map(r => Object.assign({}, r, { pay: payOf(r) })).filter(r => r.pay !== 'Cash / general')
      .map(r => Object.assign(r, { stat: (r.tout || 0) <= 0.5 ? 'Settled' : (r.trcpt || 0) > 0 ? 'Part-received' : 'Pending', age: age(r) }));
    return { rows, asOf, ss };
  }
  const BUCKETS = [['0-7 days', 0, 7], ['8-15 days', 8, 15], ['16-30 days', 16, 30], ['31-60 days', 31, 60], ['Over 60 days', 61, 99999]];
  const filt = (cl, withPay) => `<div class="controls">${opt('Branch', 'loc', [...new Set(cl.rows.map(r => r.loc))].sort().map(v => [v, tc(v)]), 'All branches')}${opt('Department', 'dept', [...new Set(cl.rows.map(r => r.dept))].filter(Boolean).sort().map(v => [v, tc(v)]), 'All departments')}${opt('TPA / payer type', 'pay', [...new Set(cl.rows.map(r => r.pay))].sort().map(v => [v, v]), 'All payers')}${withPay ? opt('Payment status', 'stat', [['Settled', 'Settled'], ['Part-received', 'Part-received'], ['Pending', 'Pending']], 'All statuses') : ''}<div class="field"><label>Bill date from</label><input type="date" data-xs="from" value="${q(XS.from)}" style="min-width:0"></div><div class="field"><label>to</label><input type="date" data-xs="to" value="${q(XS.to)}" style="min-width:0"></div><button type="button" class="btn ghost sm" id="xreset">Reset filters</button></div>`;
  const apply = cl => cl.rows.filter(r => (!XS.loc || r.loc === XS.loc) && (!XS.dept || r.dept === XS.dept) && (!XS.pay || r.pay === XS.pay) && (!XS.stat || r.stat === XS.stat) && (!XS.from || r.bdate >= XS.from) && (!XS.to || r.bdate <= XS.to) && (XS.ageMin === '' || (r.stat !== 'Settled' && r.age >= XS.ageMin && r.age <= XS.ageMax)));
  const drawer = html => { let d = document.getElementById('xDrawer'); if (!d) { d = document.createElement('div'); d.id = 'xDrawer'; document.body.appendChild(d); }
    d.innerHTML = html ? `<div class="mkdrawer-bg" data-xc></div><aside class="mkdrawer"><button type="button" class="mkx" data-xc aria-label="Close">&times;</button>${html}</aside>` : '';
    d.querySelectorAll('[data-xc]').forEach(b => { b.onclick = () => { d.innerHTML = ''; }; }); };
  const kv = (rows) => `<table class="btx"><tbody>${rows.map(r => `<tr><td class="l" style="color:#64748B;width:42%">${r[0]}</td><td class="l"><b>${r[1]}</b></td></tr>`).join('')}</tbody></table>`;
  const claimDrawer = (r, all) => { const same = all.filter(x => x.umr === r.umr && x !== r).slice(0, 8);
    drawer(`<h2 style="margin:0 0 4px">Claim details</h2><p class="note">${stBadge(r.stat)} &nbsp; ${r.age} days since billing</p>` + kv([['UHID', q(r.umr)], ['Bill no.', q(r.bill)], ['Admission no.', q(r.admn) || '—'], ['Bill date', r.bdate], ['Admission date', r.adate || '—'], ['Discharge date', r.ddate || '—'], ['Branch', tc(r.loc)], ['Department', tc(r.dept) || '—'], ['Doctor', tc(r.doc) || '—'], ['Payer type', r.pay], ['Payer', tc(r.cmp) || '—'], ['Billed (gross)', '₹' + N(r.amt)], ['Concession', '₹' + N(r.conc)], ['Net claim amount', '₹' + N(r.net)], ['Received', '₹' + N(r.trcpt)], ['Outstanding', '₹' + N(r.tout)]]) + (same.length ? `<h3 style="margin:18px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Other claims of this patient</h3>` + tbl(['Bill date', 'Payer', 'Net', 'Outstanding', 'Status'], same.map(x => [x.bdate, tc(x.cmp) || x.pay, N(x.net), N(x.tout), stBadge(x.stat)])) : '')); };
  /* ---------------- BED MANAGEMENT AND FORECASTING ---------------- */
  const XB = { loc: '', ward: '', type: '', h: 7, win: 28 };
  const wd = d => new Date(d + 'T00:00:00Z').getUTCDay(), DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const bedSeries = () => snaps().map(s => { const k = s.data.kpi; return { d: s.asOf, occ: (k.occBeds || {}).today || 0, beds: (k.beds || {}).today || 0, maint: (k.maintBeds || {}).today || 0, adm: (k.ipAdm || {}).today || 0, dis: (k.discharges || {}).today || 0 }; }).filter(x => x.occ > 0 && x.beds > 0);
  const fit = (S, end) => { const lo = Math.max(1, end - 27), A = [0, 1, 2, 3, 4, 5, 6].map(() => []), Rr = [0, 1, 2, 3, 4, 5, 6].map(() => []), aa = [], rr = [];
    for (let i = lo; i <= end; i++) { const w = wd(S[i].d), r = S[i].dis / (S[i - 1].occ || 1); A[w].push(S[i].adm); Rr[w].push(r); aa.push(S[i].adm); rr.push(r); }
    const mA = mean(aa), mR = mean(rr); return { A: A.map(a => a.length >= 2 ? mean(a) : mA), R: Rr.map(a => a.length >= 2 ? mean(a) : mR), mA, mR }; };
  const project = (S, i, h, P) => { const out = []; let occ = S[i].occ, d = S[i].d; for (let k = 1; k <= h; k++) { d = addDays(d, 1); const w = wd(d), dis = P.R[w] * occ; occ = Math.max(0, occ + P.A[w] - dis); out.push({ d, occ, adm: P.A[w], dis }); } return out; };
  const backtest = S => { const err = {}, pct = {}; for (let i = 14; i < S.length - 1; i++) { const f = project(S, i, Math.min(28, S.length - 1 - i), fit(S, i)); f.forEach((p, k) => { const t = S[i + k + 1]; if (!t || t.d !== p.d) return; (err[k + 1] = err[k + 1] || []).push(p.occ - t.occ); (pct[k + 1] = pct[k + 1] || []).push(Math.abs(p.occ - t.occ) / (t.occ || 1)); }); } return { err, pct }; };
  const rmse = a => Math.sqrt(mean(a.map(x => x * x)));
  const model = () => { const S = bedSeries(); if (S.length < 20) return null; const P = fit(S, S.length - 1), bt = backtest(S), s1 = bt.err[1] && bt.err[1].length >= 5 ? rmse(bt.err[1]) : null; if (s1 == null) return null;
    const sig = h => bt.err[h] && bt.err[h].length >= 8 ? rmse(bt.err[h]) : s1 * Math.sqrt(h), pooled = [].concat(...[1, 2, 3, 4, 5, 6, 7].map(h => bt.pct[h] || []));
    const F = project(S, S.length - 1, 28, P).map((p, k) => ({ ...p, lo: Math.max(0, p.occ - 1.96 * sig(k + 1)), hi: p.occ + 1.96 * sig(k + 1) }));
    return { S, P, F, acc: pooled.length ? 100 * (1 - mean(pooled)) : null, n: pooled.length, s1 }; };
  const wardOf = a => String(a.ward || '').split(' / ')[0].trim() || '—', subOf = a => String(a.ward || '').split(' / ')[1] || '', bedOf = a => String(a.ward || '').split(' / ')[2] || '';
  const bedRows = () => { const ss = snaps(), asOf = ss.length ? ss[ss.length - 1].asOf : '', from = asOf ? addDays(asOf, -(XB.win - 1)) : '';
    return { asOf, from, rows: ((XR.store && XR.store.adm) || []).filter(a => a.date >= from && a.date <= asOf), disc: ((XR.store && XR.store.disc) || []) }; };
  const alosOf = (disc, kf) => { const m = {}; disc.forEach(d => { if (d.stay == null) return; const k = kf(d); (m[k] = m[k] || []).push(d.stay); }); return m; };
  const bedFilt = (br, wards) => `<div class="controls">${optB('Branch', 'loc', [...new Set(br.rows.map(a => a.loc))].filter(Boolean).sort().map(v => [v, tc(v)]), 'All branches')}${optB('Ward', 'ward', wards.map(v => [v, tc(v)]), 'All wards')}${optB('Admission type', 'type', [...new Set(br.rows.map(a => a.type))].filter(Boolean).sort().map(v => [v, v]), 'All types')}<div class="field"><label>Look-back</label><select data-xb="win">${[7, 14, 28].map(v => `<option value="${v}"${XB.win === v ? ' selected' : ''}>Last ${v} days</option>`).join('')}</select></div></div>`;
  const optB = (l, k, vals, all) => `<div class="field"><label>${l}</label><select data-xb="${k}"><option value="">${all}</option>${vals.map(v => `<option value="${q(v[0])}"${String(XB[k]) === v[0] ? ' selected' : ''}>${q(v[1])}</option>`).join('')}</select></div>`;
  const wardStats = (br) => { const rows = br.rows.filter(a => (!XB.loc || a.loc === XB.loc) && (!XB.type || a.type === XB.type)), m = {}; const AL = alosOf(br.disc, d => String(d.ward || '').split(' / ')[0].trim()), all = [].concat(...Object.values(AL)), g = mean(all) || 0;
    rows.forEach(a => { const w = wardOf(a), o = m[w] = m[w] || { w, n: 0, beds: new Set(), subs: {}, cons: {}, pay: {}, type: {}, days: {} }; o.n++; if (bedOf(a)) o.beds.add(subOf(a) + '/' + bedOf(a)); o.subs[subOf(a)] = (o.subs[subOf(a)] || 0) + 1; o.cons[a.ck] = (o.cons[a.ck] || 0) + 1; o.pay[a.payer || 'Not recorded'] = (o.pay[a.payer || 'Not recorded'] || 0) + 1; o.type[a.type] = (o.type[a.type] || 0) + 1; o.days[a.date] = (o.days[a.date] || 0) + 1; });
    return Object.values(m).map(o => { const al = AL[o.w] && AL[o.w].length >= 5 ? mean(AL[o.w]) : g, per = o.n / XB.win; return Object.assign(o, { per, alos: al, alosN: (AL[o.w] || []).length, demand: per * al }); }).sort((a, b) => b.n - a.n); };
  const wardDrawer = (o, br) => { const top = (x, n) => Object.entries(x).sort((a, b) => b[1] - a[1]).slice(0, n);
    drawer(`<h2 style="margin:0 0 4px">${tc(o.w)}</h2><p class="note">Last ${XB.win} days to ${br.asOf}</p>` + kv([['Admissions', N(o.n)], ['Per day', o.per.toFixed(1)], ['Average length of stay', o.alos.toFixed(1) + ' days' + (o.alosN < 5 ? ' (hospital average)' : ' (' + o.alosN + ' discharges)')], ['Beds that received a patient', N(o.beds.size)], ['Bed demand (admissions per day × stay)', o.demand.toFixed(1) + ' beds']])
      + `<h3 style="margin:16px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Wards inside</h3>` + tbl(['Ward', 'Admissions'], top(o.subs, 8).map(x => [tc(x[0]) || '—', N(x[1])]))
      + `<h3 style="margin:16px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Admission type</h3>` + tbl(['Type', 'Admissions'], top(o.type, 6).map(x => [x[0], N(x[1])]))
      + `<h3 style="margin:16px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Top consultants</h3>` + tbl(['Consultant', 'Admissions'], top(o.cons, 8).map(x => [tc(x[0]), N(x[1])]))); };
  function drawBed(id) {
    const host = document.getElementById(ROOT[id]); if (!host || !XR.store) return;
    try {
      const M = model(), S = M ? M.S : bedSeries(), last = S[S.length - 1];
      if (!last) { host.innerHTML = empty('No management report loaded', 'Bed counts and occupancy come from the management dashboard report.'); return; }
      const br = bedRows(), ws = wardStats(br), wardNames = [...new Set(br.rows.map(wardOf))].sort(), ready = !!M;
      const avail = last.beds - last.occ - last.maint, occPct = 100 * last.occ / last.beds, discAll = [].concat(...Object.values(alosOf(br.disc, () => 'x'))), alosRec = mean(discAll);
      let html = '';
      if (id === 'bdov') {
        const f = ws.filter(o => !XB.ward || o.w === XB.ward), mx = Math.max(...f.map(o => o.n), 1);
        const trend = S.slice(-30).map(s => ({ l: dl(s.d), v: s.occ, c: '#0D9488' }));
        html = `<div class="mkkpis">${kk('Total beds', N(last.beds), 'as on ' + last.d)}${kk('Available', N(avail), 'total less occupied and maintenance', '#047857')}${kk('Occupied', N(last.occ), occPct.toFixed(1) + '% occupancy', '#0F766E')}${kk('Reserved', 'Not recorded', 'needs the bed master')}${kk('Under maintenance', N(last.maint), (100 * last.maint / last.beds).toFixed(0) + '% of beds', '#B45309')}${kk('Blocked', 'Not recorded', 'needs the bed master')}</div>
        <div class="card" style="margin-top:12px"><div style="display:flex;height:14px;border-radius:7px;overflow:hidden;background:#E2E8F0"><div title="Occupied" style="width:${occPct}%;background:#0D9488"></div><div title="Maintenance" style="width:${100 * last.maint / last.beds}%;background:#F59E0B"></div><div title="Available" style="width:${100 * avail / last.beds}%;background:#BFE9E4"></div></div><div class="legend"><span><i class="sw" style="background:#0D9488"></i>Occupied ${N(last.occ)}</span><span><i class="sw" style="background:#F59E0B"></i>Maintenance ${N(last.maint)}</span><span><i class="sw" style="background:#BFE9E4"></i>Available ${N(avail)}</span></div></div>
        ${card('Occupied beds, last 30 days', bars(trend, { fmt: v => N(v) + ' beds' }), 'Midnight census from the management report.')}
        ${bedFilt(br, wardNames)}
        <p class="note" style="margin:8px 2px 0">Ward-wise bed counts (total, available, reserved, blocked) need the bed master. Until it is connected, each ward card shows real admission activity and the bed demand it implies. Click a card for details.</p>
        <div class="bedgrid">${f.map(o => `<div class="bedcard" data-xward="${q(o.w)}"><div class="bc-h"><b>${tc(o.w)}</b><span>${N(o.n)} admissions</span></div><div class="mkbar"><i style="width:${100 * o.n / mx}%"></i></div><div class="bc-g"><div><b>${o.per.toFixed(1)}</b>per day</div><div><b>${o.alos.toFixed(1)}</b>days stay</div><div><b>${o.demand.toFixed(1)}</b>beds needed</div><div><b>${N(o.beds.size)}</b>beds used</div></div></div>`).join('') || '<p class="note">No admissions for these filters.</p>'}</div>`;
      }
      if (id === 'bdfc') {
        if (!ready) { host.innerHTML = empty('Not enough history to forecast', 'The forecast needs at least 20 daily management reports (occupancy, admissions and discharges).'); return; }
        const h = XB.h, F = M.F.slice(0, h), cap = last.beds - last.maint, hist = S.slice(-21), all = hist.map(s => s.occ).concat(F.map(p => p.hi)), mx = Math.max(...all, cap) * 1.05, mn = Math.min(...hist.map(s => s.occ).concat(F.map(p => p.lo))) * .85;
        const W = 860, H = 260, PL = 54, PB = 34, PT = 14, n = hist.length + F.length, st = (W - PL - 14) / (n - 1), y = v => PT + (H - PT - PB) * (1 - (v - mn) / ((mx - mn) || 1)), x = i => PL + i * st;
        let g = ''; for (let i = 0; i <= 4; i++) { const v = mn + (mx - mn) * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${N(v)}</text>`; }
        g += `<line x1="${PL}" x2="${W}" y1="${y(cap)}" y2="${y(cap)}" stroke="#DC2626" stroke-dasharray="5 4"/><text x="${W - 4}" y="${y(cap) - 5}" text-anchor="end" font-size="10.5" fill="#DC2626" font-family="Inter">Usable beds ${N(cap)}</text>`;
        const bandTop = F.map((p, k) => (k ? 'L' : 'M') + x(hist.length + k) + ' ' + y(p.hi)).join(' '), bandBot = F.slice().reverse().map((p, k) => 'L' + x(hist.length + F.length - 1 - k) + ' ' + y(p.lo)).join(' ');
        g += `<path d="${bandTop} ${bandBot} Z" fill="#14B8A6" opacity=".18"/>`;
        g += `<path d="${hist.map((s, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(s.occ)).join(' ')}" fill="none" stroke="#0F1731" stroke-width="2.4"/><path d="M${x(hist.length - 1)} ${y(hist[hist.length - 1].occ)} ${F.map((p, k) => 'L' + x(hist.length + k) + ' ' + y(p.occ)).join(' ')}" fill="none" stroke="#0D9488" stroke-width="2.4" stroke-dasharray="6 4"/>`;
        hist.forEach((s, i) => { g += `<circle class="hitbar" cx="${x(i)}" cy="${y(s.occ)}" r="3.5" fill="#fff" stroke="#0F1731" stroke-width="2" data-tip="${q('<span class="t">' + dl(s.d) + ' (actual)</span>' + N(s.occ) + ' beds occupied')}"/>`; });
        F.forEach((p, k) => { g += `<circle class="hitbar" cx="${x(hist.length + k)}" cy="${y(p.occ)}" r="3.5" fill="#fff" stroke="#0D9488" stroke-width="2" data-tip="${q('<span class="t">' + dl(p.d) + ' (forecast)</span>' + Math.round(p.occ) + ' beds · ' + (100 * p.occ / last.beds).toFixed(1) + '%<br>Range ' + Math.round(p.lo) + ' to ' + Math.round(p.hi))}"/>`; });
        const lab = (i, d) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748B" font-family="Inter">${dl(d)}</text>`; const ev = Math.ceil(n / 9);
        hist.forEach((s, i) => { if (i % ev === 0) g += lab(i, s.d); }); F.forEach((p, k) => { if ((hist.length + k) % ev === 0) g += lab(hist.length + k, p.d); });
        const end = F[F.length - 1], peak = F.reduce((a, p) => p.occ > a.occ ? p : a, F[0]);
        const flowH = S.slice(-14), mxf = Math.max(...flowH.map(s => Math.max(s.adm, s.dis)), ...F.slice(0, 7).map(p => Math.max(p.adm, p.dis)), 1) * 1.15, fw = (W - PL - 10) / (flowH.length + 7), fy = v => 150 * (1 - v / mxf) + 8;
        let fg = ''; [...flowH.map(s => ({ d: s.d, a: s.adm, b: s.dis, f: 0 })), ...F.slice(0, 7).map(p => ({ d: p.d, a: p.adm, b: p.dis, f: 1 }))].forEach((s, i) => { const x0 = PL + i * fw + fw * .08, tip = q('<span class="t">' + dl(s.d) + (s.f ? ' (forecast)' : '') + '</span>Admissions ' + Math.round(s.a) + '<br>Discharges ' + Math.round(s.b) + '<br>Net ' + (s.a - s.b >= 0 ? '+' : '') + Math.round(s.a - s.b)); fg += `<rect class="hitbar" x="${x0}" y="${fy(s.a)}" width="${fw * .38}" height="${158 - fy(s.a)}" fill="#14B8A6" opacity="${s.f ? .55 : 1}" data-tip="${tip}"/><rect class="hitbar" x="${x0 + fw * .42}" y="${fy(s.b)}" width="${fw * .38}" height="${158 - fy(s.b)}" fill="#F59E0B" opacity="${s.f ? .55 : 1}" data-tip="${tip}"/>`; if (i % 3 === 0) fg += `<text x="${x0 + fw * .4}" y="176" text-anchor="middle" font-size="10" fill="#64748B" font-family="Inter">${dl(s.d)}</text>`; });
        html = `<div class="mkkpis">${kk('Occupancy rate', occPct.toFixed(1) + '%', N(last.occ) + ' of ' + N(last.beds) + ' beds')}${kk('Average LOS', alosRec ? alosRec.toFixed(1) + ' days' : '—', discAll.length ? N(discAll.length) + ' discharges on file' : 'needs discharge reports')}${kk('Available beds', N(avail), 'after maintenance', '#047857')}${kk('Current patients', N(last.occ), 'admitted as on ' + last.d)}${kk('Forecast accuracy', M.acc == null ? '—' : M.acc.toFixed(1) + '%', '7-day, tested on ' + N(M.n) + ' past forecasts')}</div>
        <div class="mkseg">${[7, 14, 28].map(v => `<button type="button" class="${XB.h === v ? 'on' : ''}" data-xh="${v}">${v}-day forecast</button>`).join('')}</div>
        ${card('Occupied beds: actual and forecast', `<svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend"><span><i class="sw" style="background:#0F1731"></i>Actual</span><span><i class="sw" style="background:#0D9488"></i>Forecast</span><span><i class="sw" style="background:#14B8A6;opacity:.3"></i>95% range</span><span><i class="sw" style="background:#DC2626"></i>Usable beds</span></div>`, `In ${h} days: about <b>${Math.round(end.occ)}</b> beds (${(100 * end.occ / last.beds).toFixed(1)}%), 95% range ${Math.round(end.lo)} to ${Math.round(end.hi)}. Peak in this window: ${Math.round(peak.occ)} beds on ${dl(peak.d)}.`)}
        ${card('Admission vs discharge balance', `<svg viewBox="0 0 ${W} 186">${fg}</svg><div class="legend"><span><i class="sw" style="background:#14B8A6"></i>Admissions</span><span><i class="sw" style="background:#F59E0B"></i>Discharges</span><span>Faded bars = forecast</span></div>` + tbl(['Next 7 days', 'Expected admissions', 'Expected discharges', 'Net', 'Occupied beds'], F.slice(0, 7).map(p => [dl(p.d) + ' ' + DOW[wd(p.d)], Math.round(p.adm), Math.round(p.dis), `<span class="${p.adm - p.dis >= 0 ? 'down' : 'up'}">${p.adm - p.dis >= 0 ? '+' : ''}${Math.round(p.adm - p.dis)}</span>`, Math.round(p.occ)])), 'Admissions and discharges come from the daily management reports.')}
        <p class="note" style="margin-top:10px">Method: tomorrow's occupancy = today's occupancy + expected admissions − expected discharges, using the last 28 days by weekday. The range comes from how far past forecasts missed the actual occupancy.</p>`;
      }
      if (id === 'bddp') {
        if (!ready) { host.innerHTML = empty('Not enough history', 'The discharge pipeline needs at least 20 daily management reports.'); return; }
        const F = M.F.slice(0, 14), tot7 = F.slice(0, 7).reduce((a, p) => a + p.dis, 0), act7 = S.slice(-7).reduce((a, s) => a + s.dis, 0), mxd = Math.max(...F.map(p => p.dis), 1);
        const stays = br.disc.map(d => d.stay).filter(v => v != null), bk = [['Same day / 1 day', 0, 1], ['2 days', 2, 2], ['3 days', 3, 3], ['4 to 5 days', 4, 5], ['6 to 7 days', 6, 7], ['8 to 14 days', 8, 14], ['Over 14 days', 15, 999]].map(b => ({ b, n: stays.filter(v => v >= b[1] && v <= b[2]).length })), tn = stays.length || 1;
        const AL = alosOf(br.disc, d => d.wcls || '—'), cls = Object.entries(AL).filter(e => e[1].length >= 10).map(e => [e[0], e[1].length, mean(e[1])]).sort((a, b) => b[1] - a[1]).slice(0, 10);
        html = `<div class="mkkpis">${kk('Expected tomorrow', Math.round(F[0].dis), dl(F[0].d) + ' ' + DOW[wd(F[0].d)])}${kk('Expected next 7 days', Math.round(tot7), 'discharges (model)')}${kk('Discharged last 7 days', N(act7), 'from the management reports')}${kk('Discharges per occupied bed', M.P.mR.toFixed(2), 'per day, last 28 days')}${kk('Pending discharge orders', 'Not recorded', 'needs the bed management feed')}</div>
        ${card('Expected discharges, next 14 days', bars(F.map(p => ({ l: dl(p.d), v: p.dis, c: '#F59E0B' })), { fmt: v => Math.round(v) + ' discharges' }), 'Worked out from the discharge rate by weekday applied to the forecast occupancy.')}
        ${card('Length of stay of discharged patients', tbl(['Stay', 'Patients', 'Share'], bk.map(x => [x.b[0], N(x.n), (100 * x.n / tn).toFixed(1) + '%<span class="bar" style="width:' + Math.max(2, 100 * x.n / tn * 2) + '%"></span>'])), stays.length ? N(stays.length) + ' discharges from the IP discharge reports.' : 'Load the IP discharge reports.')}
        ${cls.length ? card('Average stay by ward class', tbl(['Ward class', 'Discharges', 'Average stay'], cls.map(c => [c[0], N(c[1]), c[2].toFixed(1) + ' days']))) : ''}`;
      }
      if (id === 'bdwd') {
        const f = ws.filter(o => !XB.ward || o.w === XB.ward), tot = f.reduce((a, o) => a + o.demand, 0), H2 = XB.h;
        html = bedFilt(br, wardNames) + `<div class="mkseg">${[7, 14, 28].map(v => `<button type="button" class="${XB.h === v ? 'on' : ''}" data-xh="${v}">${v}-day outlook</button>`).join('')}</div>
        <div class="mkkpis" style="margin-top:12px">${kk('Wards with admissions', N(f.length), 'last ' + XB.win + ' days')}${kk('Total bed demand', tot.toFixed(0) + ' beds', 'admissions per day × stay')}${kk('Occupied beds today', N(last.occ), 'management report')}${kk('Expected arrivals', N(f.reduce((a, o) => a + o.per * H2, 0)), 'next ' + H2 + ' days')}${ready ? kk('Hospital forecast', Math.round(M.F[H2 - 1].occ) + ' beds', 'in ' + H2 + ' days') : ''}</div>
        ${card('Ward-level forecast', `<div class="lgscroll"><table><thead><tr><th class="l">Ward</th><th>Admissions</th><th>Per day</th><th>Avg stay</th><th>Bed demand</th><th>Share of demand</th><th>Arrivals next ${H2} days</th><th>Beds used</th></tr></thead><tbody>${f.sort((a, b) => b.demand - a.demand).map(o => `<tr class="brrow" data-xward="${q(o.w)}"><td class="l"><b>${tc(o.w)}</b></td><td>${N(o.n)}</td><td>${o.per.toFixed(1)}</td><td>${o.alos.toFixed(1)} d</td><td><b>${o.demand.toFixed(1)}</b></td><td>${(100 * o.demand / (tot || 1)).toFixed(1)}%<span class="bar" style="width:${Math.max(3, 100 * o.demand / (f[0].demand || 1))}%"></span></td><td>${Math.round(o.per * H2)}</td><td>${N(o.beds.size)}</td></tr>`).join('')}</tbody></table></div>`, 'Bed demand = admissions per day × average length of stay of that ward class. Click a ward for details. Ward capacity (total beds per ward) needs the bed master.')}`;
      }
      host.innerHTML = html;
      host.querySelectorAll('[data-xb]').forEach(s2 => { s2.onchange = () => { XB[s2.dataset.xb] = s2.dataset.xb === 'win' ? +s2.value : s2.value; drawBed(id); }; });
      host.querySelectorAll('[data-xh]').forEach(b => { b.onclick = () => { XB.h = +b.dataset.xh; drawBed(id); }; });
      host.querySelectorAll('[data-xward]').forEach(c => { c.onclick = () => { const o = ws.find(x => x.w === c.dataset.xward); if (o) wardDrawer(o, br); }; });
      tips(host);
    } catch (e) { console.error(e); host.innerHTML = '<div class="card"><h2>This view could not be drawn</h2></div>'; }
  }
  function draw(id) {
    const host = document.getElementById(ROOT[id]); if (!host || !XR.store) return;
    if (id.indexOf('bd') === 0) { drawBed(id); return; }
    try {
      let html = '';
      const ss = snaps(), last = ss[ss.length - 1];
      if (id === 'clov' || id === 'clar') {
        if (!last) { host.innerHTML = empty('No management report loaded', 'Receivables and collections come from the management dashboard report.'); return; }
        const k = last.data.kpi, asOf = last.asOf, ser = f => ss.map(s => ({ l: dl(s.asOf), d: s.asOf, v: ((s.data.kpi[f] || {}).today) || 0 }));
        const got = n => ss.filter(s => s.asOf >= addDays(asOf, -(n - 1))).reduce((a, s) => a + (((s.data.kpi.collection || {}).today) || 0), 0), held = n => ss.filter(s => s.asOf >= addDays(asOf, -(n - 1))).length;
        const out = k.outstanding || {}, dOut = out.pmt ? 100 * (out.today - out.pmt) / out.pmt : null;
        const coll30 = ser('collection').filter(p => p.d >= addDays(asOf, -29)).map(p => ({ l: p.l, v: p.v, c: p.d >= addDays(asOf, -2) ? '#0D9488' : p.d >= addDays(asOf, -9) ? '#5EC9BD' : '#BFE9E4' }));
        const collTable = card('Date-wise collections', `<div class="lgscroll" style="max-height:340px"><table><thead><tr><th class="l">Date</th><th>Received</th><th>OP received</th><th>IP received</th><th>Receivables outstanding</th></tr></thead><tbody>${ss.slice().reverse().slice(0, 30).map(s => { const kk2 = s.data.kpi; return `<tr><td class="l">${s.asOf}</td><td><b>${RS((kk2.collection || {}).today)}</b></td><td>${RS((kk2.opColl || {}).today)}</td><td>${RS((kk2.ipColl || {}).today)}</td><td>${RS((kk2.outstanding || {}).today)}</td></tr>`; }).join('')}</tbody></table></div>`, 'From the management report, one row per report date. Click a bar above to see its amount.');
        if (id === 'clov') {
          const cl = claims(), rr = apply(cl), by = s => rr.filter(r => r.stat === s), sm = (a, f) => a.reduce((x, r) => x + (r[f] || 0), 0);
          const go = (l, v, n, tone, st) => `<div class="mkk" data-xgo="${st}" title="Open the list"><span>${l}</span><b${tone ? ` style="color:${tone}"` : ''}>${v}</b><small>${n || '&nbsp;'}</small></div>`;
          const bk = BUCKETS.map(b => { const a = rr.filter(r => r.stat !== 'Settled' && r.age >= b[1] && r.age <= b[2]); return { b, n: a.length, out: sm(a, 'tout') }; }), bmx = Math.max(...bk.map(x => x.out), 1);
          html = `<div class="mkkpis">${kk('Received last 3 days', RS(got(3)), held(3) + ' days on file')}${kk('Received last 10 days', RS(got(10)), held(10) + ' days on file')}${kk('Received last 30 days', RS(got(30)), held(30) + ' days on file')}${kk('Received this month', RS((k.collection || {}).mtd), 'month to date')}${kk('Receivables outstanding', RS(out.today), dOut == null ? '' : (dOut >= 0 ? '+' : '') + dOut.toFixed(1) + '% vs last month', '#B45309')}</div>
          <p class="note" style="margin:6px 2px 0">Money received is the hospital's daily collection from the management report (all payers). As on ${asOf}.</p>
          ${filt(cl, false)}
          <div class="mkkpis" style="margin-top:12px">${go('Total claims', N(rr.length), 'click to open the list', '', '')}${go('Settled', N(by('Settled').length), 'fully received', '#047857', 'Settled')}${go('Part-received', N(by('Part-received').length), 'partly received', '#0369A1', 'Part-received')}${go('Pending', N(by('Pending').length), 'nothing received yet', '#B45309', 'Pending')}${kk('Rejected', 'Not recorded', 'needs the claims / TPA module')}</div>
          <div class="mkkpis" style="margin-top:12px">${kk('Claim amount', RS(sm(rr, 'net')), 'net billed to payers')}${kk('Approved amount', 'Not recorded', 'needs the claims / TPA module')}${kk('Actual received', RS(sm(rr, 'trcpt')), (100 * sm(rr, 'trcpt') / (sm(rr, 'net') || 1)).toFixed(0) + '% of claim amount', '#047857')}${kk('Pending amount', RS(sm(rr, 'tout')), 'still to be received', '#B45309')}</div>
          <p class="note" style="margin:6px 2px 0">Payment status is worked out from receipts against each bill in the bill register${rr.length ? ' (' + rr.reduce((a, r) => r.bdate < a ? r.bdate : a, '9999') + ' to ' + rr.reduce((a, r) => r.bdate > a ? r.bdate : a, '') + ')' : ''}. Click a count to see the claims.</p>
          ${card('Pending claim ageing', tbl(['Age since billing', 'Claims', 'Outstanding', 'Share'], bk.map((x, i2) => ['<span data-xage="' + i2 + '" style="cursor:pointer;border-bottom:1px dotted #94A3B8">' + x.b[0] + '</span>', N(x.n), '<b>' + RS(x.out) + '</b>', '<span class="bar" style="width:' + Math.max(3, 100 * x.out / bmx) + '%;background:' + (x.b[1] > 30 ? '#F87171' : x.b[1] > 7 ? '#F59E0B' : '#14B8A6') + '"></span>'])), 'Pending and part-received claims by days since billing. Click an age band to open those claims.')}
          ${card('Money received per day', bars(coll30), 'Last 30 days. Dark bars = last 3 days, medium = days 4 to 10.')}
          ${collTable}`;
        } else {
          const ag = k.ageing || {}, keys = Object.keys(ag), tot = keys.reduce((a, b) => a + (ag[b].today || 0), 0) || 1, over90 = ['90-180Days', '180-270Days', '>270Days'].reduce((a, b) => a + ((ag[b] || {}).today || 0), 0);
          html = `<div class="mkkpis">${kk('Total receivables', RS(out.today), dOut == null ? '' : (dOut >= 0 ? '+' : '') + dOut.toFixed(1) + '% vs last month', '#B45309')}${kk('IP receivables', RS((k.outIP || {}).today), (100 * (k.outIP || {}).today / (out.today || 1)).toFixed(0) + '% of total')}${kk('OP receivables', RS((k.outOP || {}).today), (100 * (k.outOP || {}).today / (out.today || 1)).toFixed(0) + '% of total')}${kk('Older than 90 days', RS(over90), (100 * over90 / tot).toFixed(0) + '% of receivables', '#B91C1C')}${kk('Collected this month', RS((k.collection || {}).mtd), 'month to date')}</div>
          ${card('Receivables ageing', tbl(['Age of outstanding', 'Now', 'Share', 'Last month', 'Change'], keys.map(b => { const v = ag[b]; return [b.replace('Days', ' days'), '<b>' + RS(v.today) + '</b>', (100 * v.today / tot).toFixed(1) + '%<span class="bar" style="width:' + Math.max(3, 100 * v.today / tot) + '%;background:' + (/^(0-30)/.test(b) ? '#14B8A6' : /30-90/.test(b) ? '#F59E0B' : '#F87171') + '"></span>', RS(v.pmt), v.pmt ? ((v.today >= v.pmt ? '+' : '') + (100 * (v.today - v.pmt) / v.pmt).toFixed(0) + '%') : '—']; })), 'From the management report as on ' + asOf + '.')}
          ${card('Money received per day', bars(coll30), 'Last 30 days. Dark bars = last 3 days, medium = days 4 to 10.')}
          ${card('Receivables outstanding over time', line(ser('outstanding').map(p => ({ l: p.l, v: p.v }))))}
          ${collTable}`;
        }
      }
      if (id === 'clpy') {
        const cl = claims(), rr = apply(cl), g = (kf) => { const m = {}; rr.forEach(r => { const k2 = kf(r) || '—', o = m[k2] = m[k2] || { k: k2, n: 0, set: 0, part: 0, pend: 0, bill: 0, rec: 0, out: 0, ageSum: 0, ageN: 0 }; o.n++; o.bill += r.net || 0; o.rec += r.trcpt || 0; o.out += r.tout || 0; if (r.stat === 'Settled') o.set++; else if (r.stat === 'Part-received') o.part++; else o.pend++; if (r.stat !== 'Settled') { o.ageSum += r.age; o.ageN++; } }); return Object.values(m).sort((a, b) => b.out - a.out); };
        const row = (o, attr) => ['<span data-' + attr + '="' + q(o.k) + '" style="cursor:pointer;border-bottom:1px dotted #94A3B8">' + tc(o.k) + '</span>', N(o.n), N(o.set), N(o.part), N(o.pend), RS(o.bill), RS(o.rec), '<b>' + RS(o.out) + '</b>', (100 * o.set / o.n).toFixed(0) + '%', o.ageN ? Math.round(o.ageSum / o.ageN) + ' d' : '—'];
        const hd = n => [n, 'Claims', 'Settled', 'Part', 'Pending', 'Claim amount', 'Received', 'Outstanding', 'Settled %', 'Avg age pending'];
        const mp = last ? (last.data.kpi.payer || {}) : {};
        html = filt(cl, true) + (rr.length ? card('TPA / insurance type comparison', tbl(hd('Payer type'), g(r => r.pay).map(o => row(o, 'xpay'))), 'Click a payer type to open its claims.') + card('Branch-wise claims', tbl(hd('Branch'), g(r => r.loc).map(o => row(o, 'xloc'))), 'Click a branch to open its claims.') + card('Top payers by outstanding', tbl(hd('Payer'), g(r => r.cmp || 'General').slice(0, 20).map(o => row(o, 'xpayer')))) : empty('No claims for these filters', 'Claims come from the bill register (insurance, TPA, government scheme and corporate bills).'))
          + (last ? card('Payer revenue from the management report', tbl(['Payer', 'This month', 'Last month', 'Year to date', 'Same month last year'], Object.keys(mp).map(p => [p, '<b>' + RS(mp[p].mtd) + '</b>', RS(mp[p].pmt), RS(mp[p].ytd), RS(mp[p].lymtd)])), 'Hospital-wide, as on ' + last.asOf + '.') : '');
      }
      if (id === 'clrec') {
        const cl = claims(), rr = apply(cl).filter(r => !XS.q || (r.umr + ' ' + r.cmp + ' ' + r.dept + ' ' + r.bill).toLowerCase().includes(XS.q.toLowerCase())).sort((a, b) => b.tout - a.tout), shown = rr.slice(0, 300);
        host.__claimRows = shown; host.__claimAll = cl.rows;
        html = filt(cl, true).replace(/<button type="button" class="btn ghost sm" id="xreset">Reset filters<\/button>/, '<div class="field"><label>Search</label><input type="search" id="xq" value="' + q(XS.q) + '" placeholder="UHID, bill, payer, department"></div><button type="button" class="btn ghost sm" id="xreset">Reset filters</button>')
          + card('Claim records', `<p class="note">${N(rr.length)} claims · ${RS(rr.reduce((a, r) => a + (r.tout || 0), 0))} outstanding${XS.ageMin !== '' ? ' · age ' + XS.ageMin + (XS.ageMax > 9999 ? '+' : ' to ' + XS.ageMax) + ' days, unsettled only' : ''}${rr.length > 300 ? ' · showing the 300 with the highest outstanding' : ''}. Click a row for the full claim and patient details. Patient names are not stored; UHID identifies the patient.</p>` + `<div class="lgscroll"><table><thead><tr><th class="l">Bill date</th><th class="l">UHID</th><th class="l">Payer</th><th class="l">Type</th><th class="l">Department</th><th class="l">Branch</th><th>Claim amount</th><th>Received</th><th>Outstanding</th><th class="l">Status</th><th>Age</th></tr></thead><tbody>${shown.map((r, i) => `<tr class="brrow" data-xrow="${i}"><td class="l">${r.bdate}</td><td class="l">${q(r.umr)}</td><td class="l">${tc(r.cmp) || '—'}</td><td class="l">${r.pay}</td><td class="l">${tc(r.dept)}</td><td class="l">${tc(r.loc)}</td><td>${N(r.net)}</td><td>${N(r.trcpt)}</td><td><b>${N(r.tout)}</b></td><td class="l">${stBadge(r.stat)}</td><td>${r.age} d</td></tr>`).join('')}</tbody></table></div>`);
      }
      if (id === 'brc') {
        const all = (XR.getBillRows ? XR.getBillRows() : []).filter(r => active(r) && !/-CANCEL|-DELETED/i.test(r.type));
        const months = [...new Set(all.map(r => r.bdate.slice(0, 7)))].sort().reverse(); if (XS.month !== 'all' && !months.includes(XS.month)) XS.month = months[0] || 'all';
        const rr = all.filter(r => XS.month === 'all' || r.bdate.slice(0, 7) === XS.month), od = ((XR.store.opdDays) || []).filter(d => XS.month === 'all' || d.date.slice(0, 7) === XS.month);
        const m = {}; rr.forEach(r => { const o = m[r.loc] = m[r.loc] || { k: r.loc, tot: 0, IPD: 0, OPD: 0, ER: 0, Pharmacy: 0, pts: new Set(), rec: 0, out: 0, conc: 0, amt: 0 }; const kd = kindOf(r); o.tot += r.net || 0; o[kd] += r.net || 0; o.pts.add(r.umr); o.rec += r.trcpt || 0; o.out += r.tout || 0; o.conc += r.conc || 0; o.amt += r.amt || 0; });
        od.forEach(d => Object.entries(d.locs || {}).forEach(([l, v]) => { const o = m[l]; if (o) { o.vis = (o.vis || 0) + (v.visits || 0); o.nr = (o.nr || 0) + (v.newReg || 0); } }));
        const bl = Object.values(m).sort((a, b) => b.tot - a.tot); if (!bl.length) { host.innerHTML = empty('No branch data', 'Branch revenue comes from the bill register.'); return; }
        const cols = [['Revenue', o => o.tot, RS], ['IPD', o => o.IPD, RS], ['OPD', o => o.OPD, RS], ['ER', o => o.ER, RS], ['Pharmacy', o => o.Pharmacy, RS], ['Patients', o => o.pts.size, N], ['ARPP', o => o.pts.size ? o.tot / o.pts.size : 0, v => '₹' + N(v)], ['Collected', o => o.rec, RS], ['Outstanding', o => o.out, RS], ['Concession %', o => (o.amt ? 100 * o.conc / o.amt : 0), v => v.toFixed(1) + '%'], ['OPD visits', o => o.vis || 0, N], ['New registrations', o => o.nr || 0, N]];
        const best = cols.map(c => Math.max(...bl.map(o => c[1](o))));
        const W = 860, H = 230, PL = 56, PB = 40, PT = 12, mx = Math.max(...bl.map(o => o.tot), 1) * 1.12, bw = (W - PL - 10) / bl.length, y = v => PT + (H - PT - PB) * (1 - v / mx), COL = { IPD: '#0D9488', OPD: '#38BDF8', ER: '#F59E0B', Pharmacy: '#A78BFA' };
        let g = ''; for (let i = 0; i <= 4; i++) { const v = mx * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${C(v)}</text>`; }
        bl.forEach((o, i) => { let acc = 0; const x = PL + i * bw + bw * .16, tip = '<span class="t">' + tc(o.k) + '</span>' + Object.keys(COL).map(c => c + ' ' + RS(o[c])).join('<br>'); Object.keys(COL).forEach(c => { const v = Math.max(o[c], 0); if (!v) return; g += `<rect class="hitbar" x="${x}" y="${y(acc + v)}" width="${bw * .68}" height="${Math.max(1, y(acc) - y(acc + v))}" fill="${COL[c]}" data-tip="${q(tip)}"/>`; acc += v; }); g += `<text x="${x + bw * .34}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#475569" font-family="Inter">${tc(o.k).slice(0, 12)}</text>`; });
        const A = m[XS.a] || bl[0], B = m[XS.b] || bl[1] || bl[0];
        html = `<div class="controls"><div class="field"><label>Period</label><select data-xs="month">${months.map(v => `<option value="${v}"${XS.month === v ? ' selected' : ''}>${v}</option>`).join('')}<option value="all"${XS.month === 'all' ? ' selected' : ''}>All loaded days</option></select></div></div>`
          + card('Branch-wise revenue', `<svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend">${Object.keys(COL).map(c => `<span><i class="sw" style="background:${COL[c]}"></i>${c}</span>`).join('')}</div>`)
          + card('Branch comparison', `<div class="lgscroll"><table><thead><tr><th class="l">Branch</th>${cols.map(c => `<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${bl.map(o => `<tr><td class="l"><b>${tc(o.k)}</b></td>${cols.map((c, i) => `<td${c[1](o) === best[i] && best[i] > 0 && c[0] !== 'Outstanding' && c[0] !== 'Concession %' ? ' class="up"' : ''}>${c[2](c[1](o))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`, 'Best figure in each column is in green.')
          + card('Compare two branches', `<div class="controls" style="border:0;padding:0;margin:0 0 10px;box-shadow:none">${opt('Branch A', 'a', bl.map(o => [o.k, tc(o.k)]), (tc(A.k)))}${opt('Branch B', 'b', bl.map(o => [o.k, tc(o.k)]), (tc(B.k)))}</div>` + tbl(['Metric', tc(A.k), tc(B.k), 'Difference'], cols.map(c => { const a = c[1](A), b2 = c[1](B); return [c[0], c[2](a), c[2](b2), b2 ? (a >= b2 ? '+' : '') + (100 * (a - b2) / b2).toFixed(0) + '%' : '—']; })));
      }
      if (id === 'nd') {
        const days = (XR.store.days || []).slice().sort((a, b) => a.date < b.date ? -1 : 1);
        if (days.length < 10) { host.innerHTML = empty('Not enough history', 'New doctors are found from daily closings. Load more daily reports.'); return; }
        const d0 = days[0].date, first = {}, tot = {}, cnt = {}, lastD = {}, byDate = {};
        days.forEach(d => Object.entries(d.docs || {}).forEach(([k, v]) => { const amt = typeof v === 'number' ? v : (v && v.v) || 0; if (!(amt > 0)) return; if (!first[k]) first[k] = d.date; tot[k] = (tot[k] || 0) + amt; cnt[k] = (cnt[k] || 0) + 1; lastD[k] = d.date; }));
        const cutoff = addDays(d0, 7), last = days[days.length - 1].date;
        const est = Object.keys(first).filter(k => first[k] <= cutoff), avgEst = est.length ? est.reduce((a, k) => a + tot[k] / (cnt[k] || 1), 0) / est.length : 0;
        let nl = Object.keys(first).filter(k => first[k] > cutoff).map(k => { const [dp, nm] = k.split('|'); return { k, nm: tc(nm || dp), dept: tc(nm ? dp : ''), f: first[k], tot: tot[k], n: cnt[k], avg: tot[k] / (cnt[k] || 1), since: Math.round((Date.parse(last) - Date.parse(first[k])) / 864e5), act: lastD[k] === last }; }).sort((a, b) => a.f < b.f ? 1 : -1);
        const sh = XS.q ? nl.filter(r => (r.nm + ' ' + r.dept).toLowerCase().includes(XS.q.toLowerCase())) : nl;
        html = `<div class="mkkpis">${kk('New doctors', N(nl.length), 'first billing after ' + dl(cutoff))}${kk('Revenue from new doctors', RS(nl.reduce((a, r) => a + r.tot, 0)), 'since they started')}${kk('Avg per working day', RS(nl.length ? nl.reduce((a, r) => a + r.avg, 0) / nl.length : 0), 'new doctors')}${kk('Established doctors', RS(avgEst), 'avg per working day')}${kk('Still billing today', N(nl.filter(r => r.act).length), 'of ' + N(nl.length))}</div>
        <div class="controls"><div class="field"><label>Search</label><input type="search" id="xq" value="${q(XS.q)}" placeholder="Doctor or department"></div></div>`
          + card('New doctors', `<div class="lgscroll"><table><thead><tr><th class="l">Doctor</th><th class="l">Department</th><th class="l">First billed</th><th>Days since</th><th>Working days</th><th>Revenue so far</th><th>Avg per working day</th><th>vs established</th></tr></thead><tbody>${sh.map(r => `<tr><td class="l"><b>${q(r.nm)}</b></td><td class="l">${q(r.dept)}</td><td class="l">${r.f}</td><td>${r.since}</td><td>${r.n}</td><td><b>${RS(r.tot)}</b></td><td>${RS(r.avg)}</td><td class="${r.avg >= avgEst ? 'up' : 'down'}">${avgEst ? (100 * r.avg / avgEst).toFixed(0) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div>`, 'A doctor is "new" when the first billing in the loaded daily closings comes more than a week after the first day on file (' + d0 + ').');
      }
      host.innerHTML = html;
      host.querySelectorAll('[data-xs]').forEach(s2 => { s2.onchange = () => { XS[s2.dataset.xs] = s2.value; draw(id); }; });
      const xq = host.querySelector('#xq'); if (xq) { xq.oninput = () => { XS.q = xq.value; XS.fq = 1; draw(id); }; if (XS.fq) { xq.focus(); xq.setSelectionRange(xq.value.length, xq.value.length); XS.fq = 0; } }
      const jump = () => { const t = document.getElementById('t-clrec'); if (t) t.click(); };
      host.querySelectorAll('[data-xgo]').forEach(c => { c.onclick = () => { XS.stat = c.dataset.xgo; XS.ageMin = ''; jump(); }; });
      host.querySelectorAll('[data-xpay]').forEach(c => { c.onclick = () => { XS.pay = c.dataset.xpay; XS.stat = ''; jump(); }; });
      host.querySelectorAll('[data-xloc]').forEach(c => { c.onclick = () => { XS.loc = c.dataset.xloc; XS.stat = ''; jump(); }; });
      host.querySelectorAll('[data-xpayer]').forEach(c => { c.onclick = () => { XS.q = c.dataset.xpayer; XS.stat = ''; jump(); }; });
      host.querySelectorAll('[data-xage]').forEach(c => { c.onclick = () => { const b2 = BUCKETS[+c.dataset.xage]; XS.ageMin = b2[1]; XS.ageMax = b2[2]; XS.stat = ''; jump(); }; });
      host.querySelectorAll('tr[data-xrow]').forEach(t => { t.onclick = () => claimDrawer(host.__claimRows[+t.dataset.xrow], host.__claimAll); });
      const rs = host.querySelector('#xreset'); if (rs) rs.onclick = () => { Object.assign(XS, { loc: '', dept: '', pay: '', stat: '', from: '', to: '', q: '', ageMin: '', ageMax: '' }); draw(id); };
      tips(host);
    } catch (e) { console.error(e); host.innerHTML = '<div class="card"><h2>This view could not be drawn</h2></div>'; }
  }
  function glance() {
    const side = document.getElementById('side'), ss = snaps(); if (!side || !ss.length) return;
    const k = ss[ss.length - 1].data.kpi; let g = document.getElementById('sdGlance');
    if (!g) { g = document.createElement('div'); g.id = 'sdGlance'; const col = side.querySelector('.sd-col'); side.insertBefore(g, col || null); }
    const go = id => { const b = document.getElementById(id); if (b) b.click(); window.scrollTo({ top: 0 }); };
    g.innerHTML = `<div class="sd-lbl">At a glance</div>
      <button type="button" class="sd-g" data-go="t-ops"><span>Bed occupancy</span><b>${(k.occPct || {}).today || '—'}%</b><small>${N((k.occBeds || {}).today)} of ${N((k.beds || {}).today)} beds</small></button>
      <button type="button" class="sd-g" data-go="t-clar"><span>Receivables</span><b>${RS((k.outstanding || {}).today)}</b><small>claims and bills due</small></button>
      <button type="button" class="sd-g" data-go="t-roi"><span>Doctor ROI</span><b>View</b><small>payout against business</small></button>`;
    g.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(b.dataset.go); });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const d = document.getElementById('xDrawer'); if (d) d.innerHTML = ''; } });
  const renderAll = () => { Object.keys(ROOT).forEach(draw); glance(); };
  const prev = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => { if (typeof prev === 'function') prev(payload); XR = payload || XR; renderAll(); };
  document.addEventListener('click', e => { const b = e.target.closest('button[role="tab"]'); if (b && TABS[b.id] && XR.store) setTimeout(() => draw(TABS[b.id]), 0); });
})();

/* =====================================================================
   DEPARTMENT REPORT CARD
   Click a department anywhere (tables, doctor lists, Departments tab) to open a report
   like the doctor report card: revenue, OPD, admissions, discharges, OP billing,
   bill register, doctors in the department and day by day.
   ===================================================================== */
(function () {
  'use strict';
  let RT = { store: null, getBillRows: null, data: null }, PD = 'all', CUR = '', docDept = {}, deptSet = new Set();
  const N = n => Math.round(n || 0).toLocaleString('en-IN');
  const C = n => { const a = Math.abs(n || 0); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : N(n); };
  const RS = n => '₹' + C(n), q = t => String(t == null ? '' : t).replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const ALIAS = { 'arthroscopy orthopaedics': 'orthopaedics', 'clinical cardiology': 'cardiology', 'medical gastro enterology': 'gastroenterology', 'laparoscopic surgeon': 'general surgery', 'clinical immunology': 'rheumatology', 'dmo': 'casualty', 'casualty and emergency': 'casualty', 'casualty emergency': 'casualty', 'casualty': 'casualty' };
  const dk = s => { const n = norm(s).replace(/ & /g, ' and '); return ALIAS[n] || n; };
  const lastSnap = () => ((RT.store && RT.store.snapshots) || []).filter(s => s.data && s.data.doctors && s.data.depts).sort((a, b) => a.asOf < b.asOf ? -1 : 1).pop();
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dl = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const kv = (l, v, n, tone) => `<div class="card"><p class="note" style="margin:0">${l}</p><p class="kpi" style="font-size:24px${tone ? ';color:' + tone : ''}">${v}</p><p class="note" style="margin:0">${n || '&nbsp;'}</p></div>`;
  const index = () => { const s = lastSnap(); docDept = {}; deptSet = new Set(); if (!s) return; s.data.depts.forEach(d => deptSet.add(dk(d.name)));
    s.data.doctors.slice().sort((a, b) => (b.ytd || 0) - (a.ytd || 0)).forEach(d => { const k = norm(d.name); if (k && !docDept[k]) docDept[k] = dk(d.dept); }); };
  const isDept = n => deptSet.has(dk(n));
  const of = ck => docDept[norm(ck)];

  function report(name) {
    const s = lastSnap(); if (!s) return null; const key = dk(name), asOf = s.asOf, st = RT.store;
    const from = PD === 'all' ? '' : PD === 'month' ? asOf.slice(0, 8) + '01' : addDays(asOf, -(+PD - 1)), inP = d => (!from || d >= from) && d <= asOf;
    const drec = s.data.depts.find(d => dk(d.name) === key), docs = s.data.doctors.filter(d => dk(d.dept) === key);
    const opd = (st.opdDays || []).filter(d => inP(d.date)).map(d => { let v = 0, n = 0; Object.values(d.docs || {}).forEach(x => { if (dk(x.dept) === key) { v += x.v || 0; n += x.n || 0; } }); return { d: d.date, v, n }; }).filter(x => x.v > 0);
    const adm = (st.adm || []).filter(a => inP(a.date) && of(a.ck) === key), emg = a => /emerg|mlc/i.test(a.type || '');
    const disc = (st.disc || []).filter(d => inP(d.ddate) && of(d.ck) === key), opb = (st.opBills || []).filter(b => inP(b.date) && of(b.ck) === key);
    const reg = (RT.getBillRows ? RT.getBillRows() : []).filter(r => (!r.st || r.st === 'A') && dk(r.dept) === key && inP(r.bdate));
    const opdDates = new Set(opd.map(x => x.d)), opN = opd.reduce((a, x) => a + x.v, 0), newR = opd.reduce((a, x) => a + x.n, 0);
    const admShared = adm.filter(a => opdDates.has(a.date)), admDays = new Set(adm.map(a => a.date)).size;
    const stay = disc.map(d => +d.stay).filter(v => !isNaN(v)), alos = stay.length ? stay.reduce((a, b) => a + b, 0) / stay.length : null;
    const icu = disc.filter(d => /ICU/i.test((d.ward || '') + ' ' + (d.wcls || ''))), expired = disc.filter(d => /expir/i.test(d.dtype || '')), lama = disc.filter(d => /lama|dama/i.test(d.dtype || '')), noBill = disc.filter(d => !d.bill);
    const gross = opb.reduce((a, b) => a + (+b.gross || 0), 0), conc = opb.reduce((a, b) => a + (+b.conc || 0), 0), rcpt = opb.reduce((a, b) => a + (+b.rcpt || 0), 0);
    const bt = {}; reg.forEach(r => { bt[r.type] = (bt[r.type] || 0) + (r.net || 0); });
    const day = {}, put = (d, f, v) => { (day[d] = day[d] || { v: 0, n: 0, a: 0, e: 0, rev: null })[f] += v; };
    opd.forEach(x => { put(x.d, 'v', x.v); put(x.d, 'n', x.n); }); adm.forEach(a => { put(a.date, 'a', 1); if (emg(a)) put(a.date, 'e', 1); });
    (st.days || []).filter(d => inP(d.date)).forEach(d => { let t = null; Object.entries(d.depts || {}).forEach(([k, v]) => { if (dk(k) === key) t = (t || 0) + v; }); if (t != null) { day[d.date] = day[d.date] || { v: 0, n: 0, a: 0, e: 0 }; day[d.date].rev = t; } });
    const dates = Object.keys(day).sort().reverse().slice(0, 14);
    return { name: drec ? drec.name : name, asOf, from, drec, docs, opN, newR, opdDays: opd.length, adm, emgN: adm.filter(emg).length, admDays, admShared, opShared: opd.filter(x => true).reduce((a, x) => a + x.v, 0), disc, alos, stayN: stay.reduce((a, b) => a + b, 0), icu, expired, lama, noBill, dueSum: disc.reduce((a, d) => a + (+d.due || 0), 0), opb, gross, conc, rcpt, reg, bt, day, dates };
  }
  function html(R) {
    const d = R.drec || {}, mtdVs = d.ytdAvg ? 100 * (d.mtdAvg - d.ytdAvg) / d.ytdAvg : null, ytdVs = d.lyytd ? 100 * (d.ytd - d.lyytd) / d.lyytd : null;
    const per = [['all', 'All days on file'], ['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days'], ['month', 'This month']].map(p => `<option value="${p[0]}"${PD === p[0] ? ' selected' : ''}>${p[1]}</option>`).join('');
    const pnt = v => v == null ? '' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
    const opShared = R.opdDays ? R.admShared.length : 0, opOnShared = R.opN;
    const maxD = Math.max(...R.docs.map(x => x.mtd || 0), 1), totM = R.docs.reduce((a, x) => a + (x.mtd || 0), 0) || 1;
    return `<div class="drillhead"><div><h2>${q(R.name)}</h2><p class="note" style="margin:2px 0 0">Department · ${N(R.docs.length)} doctors on file · ${N(R.drec ? R.drec.activeCount : 0)} active</p></div><button type="button" class="btn ghost sm" data-dclose>Close</button></div>
    <div class="controls" style="margin-bottom:12px"><div class="field"><label>Period</label><select id="dprd">${per}</select></div><span class="note" style="align-self:end;margin:0 0 6px">${R.from ? 'showing ' + R.from + ' to ' + R.asOf : 'showing every day on file, as on ' + R.asOf}</span></div>
    <div class="grid3">${kv('Billed today, ' + R.asOf, d.today != null ? RS(d.today) : '—', d.today != null ? 'yesterday ' + RS(d.yest) : 'no daily closing')}${kv('Month to date', d.mtd != null ? RS(d.mtd) : '—', d.mtdAvg ? RS(d.mtdAvg) + ' a day · ' + (mtdVs == null ? '' : pnt(mtdVs) + ' vs the YTD average') : '')}${kv('Year to date', d.ytd != null ? RS(d.ytd) : '—', ytdVs == null ? '' : pnt(ytdVs) + ' against last year')}</div>
    <div class="grid3">${kv('OP consultations held', N(R.opN), N(R.opdDays) + ' days on file · ' + pct(R.newR, R.opN) + ' new registrations')}${kv('IP admissions held', N(R.adm.length), N(R.admDays) + ' days with an admission · ' + N(R.emgN) + ' emergency (' + pct(R.emgN, R.adm.length) + ')')}${kv('OP to IP conversion', R.opN ? (100 * R.admShared.length / R.opN).toFixed(1) + '%' : '—', N(R.admShared.length) + ' admissions from ' + N(R.opN) + ' consultations on shared days')}</div>
    <div class="grid3">${kv('IP discharges held', N(R.disc.length), R.alos == null ? 'no stay data' : 'ALOS ' + R.alos.toFixed(1) + ' days · ' + N(R.stayN) + ' patient-days')}${kv('Discharged from ICU', N(R.icu.length), pct(R.icu.length, R.disc.length) + ' of their discharges')}${kv('Expired / LAMA-DAMA', `<span style="color:${R.expired.length ? '#B91C1C' : 'inherit'}">${N(R.expired.length)}</span> / ${N(R.lama.length)}`, 'due at discharge ' + RS(R.dueSum) + ' · ' + N(R.noBill.length) + ' without a final bill')}</div>
    <div class="grid3">${kv('OP billing held', RS(R.gross), N(R.opb.length) + ' bills · average ' + (R.opb.length ? '₹' + N(R.gross / R.opb.length) : '—'))}${kv('Collected / concession', RS(R.rcpt), pct(R.rcpt, R.gross) + ' realised · concession ' + RS(R.conc) + ' (' + pct(R.conc, R.gross) + ')')}${kv('Gross per OP consultation', R.opN ? '₹' + N(R.gross / R.opN) : '—', RS(R.gross) + ' over ' + N(R.opN) + ' consultations')}</div>
    <div class="card" style="margin-top:12px"><h2>Bill register</h2><div class="grid3" style="margin:0 0 10px"><div><p class="note" style="margin:0">Net billing</p><p class="kpi" style="font-size:20px">${RS(R.reg.reduce((a, r) => a + (r.net || 0), 0))}</p></div><div><p class="note" style="margin:0">Consultations / registrations</p><p class="kpi" style="font-size:20px">${N(R.reg.filter(r => /consult/i.test(r.type)).length)} / ${N(R.reg.filter(r => /registration/i.test(r.type)).length)}</p></div><div><p class="note" style="margin:0">Receipts / due</p><p class="kpi" style="font-size:20px">${RS(R.reg.reduce((a, r) => a + (r.trcpt || 0), 0))} / ${RS(R.reg.reduce((a, r) => a + (r.tout || 0), 0))}</p></div></div>
    ${Object.keys(R.bt).length ? `<table class="btx"><thead><tr><th class="l">Bill type</th><th>Net</th></tr></thead><tbody>${Object.entries(R.bt).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t, v]) => `<tr><td class="l">${q(t)}</td><td class="${v < 0 ? 'down' : ''}">${N(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No bill register rows for this department and period.</p>'}</div>
    <div class="card" style="margin-top:12px"><h2>Doctors in this department</h2><p class="note">Month to date from the management report. Click a doctor to open the doctor report.</p><div class="lgscroll" style="max-height:360px"><table><thead><tr><th class="l">Doctor</th><th>Month to date</th><th>Share</th><th>Year to date</th><th>vs last year</th><th>OPD visits</th></tr></thead><tbody>${R.docs.slice().sort((a, b) => (b.mtd || 0) - (a.mtd || 0)).map(x => `<tr><td class="l"><span class="docname" data-doc="${q(x.dept + '|' + x.name)}">${q(x.name)}</span></td><td><b>${N(x.mtd)}</b><span class="bar" style="width:${Math.max(2, 100 * (x.mtd || 0) / maxD)}%"></span></td><td>${pct(x.mtd, totM)}</td><td>${N(x.ytd)}</td><td>${x.lyytd ? pnt(100 * (x.ytd - x.lyytd) / x.lyytd) : '—'}</td><td>${N(x.visits)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:12px"><h2>Day by day</h2><p class="note">OP consultations and admissions of this department, most recent 14 days on file. Revenue shows a dash where no daily closing is held.</p><div class="lgscroll" style="max-height:420px"><table><thead><tr><th class="l">Date</th><th>OP</th><th>New</th><th>Admissions</th><th>Emergency</th><th>Per 100 OP</th><th>Revenue</th></tr></thead><tbody>${R.dates.map(dt => { const x = R.day[dt]; return `<tr><td class="l">${dl(dt)}</td><td>${N(x.v)}</td><td>${N(x.n)}</td><td>${N(x.a)}</td><td>${N(x.e)}</td><td>${x.v ? Math.round(100 * x.a / x.v) + '%' : '—'}</td><td>${x.rev != null ? N(x.rev) : '—'}</td></tr>`; }).join('') || '<tr><td class="l" colspan="7">No daily data in this period.</td></tr>'}</tbody></table></div></div>`;
  }
  function overlay() { let o = document.getElementById('deptDrill'); if (!o) { o = document.createElement('div'); o.id = 'deptDrill'; o.className = 'hidden'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Department report'); o.innerHTML = '<div class="drillbox"><div id="deptDrillBody"></div></div>';
      o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-dclose]')) o.classList.add('hidden'); else if (e.target.closest('[data-doc]')) o.classList.add('hidden'); }); document.body.appendChild(o); } return o; }
  function open(name) { if (!RT.store) return; CUR = name; const R = report(name), o = overlay(); if (!R) return; document.getElementById('deptDrillBody').innerHTML = html(R); o.classList.remove('hidden'); o.scrollTop = 0;
    const sel = document.getElementById('dprd'); if (sel) sel.onchange = () => { PD = sel.value; const keep = o.scrollTop; document.getElementById('deptDrillBody').innerHTML = html(report(CUR)); o.scrollTop = keep; const s2 = document.getElementById('dprd'); if (s2) s2.onchange = sel.onchange; }; }
  function mark() {
    if (!deptSet.size) return;
    document.querySelectorAll('table').forEach(t => { const h = t.tHead && t.tHead.rows[0] && t.tHead.rows[0].cells[0]; if (!h || h.textContent.trim() !== 'Department' || !t.tBodies[0]) return;
      [...t.tBodies[0].rows].forEach(tr => { if (tr.dataset.deptReport || tr.classList.contains('xp-docs') || !tr.cells.length) return; const n = tr.cells[0].textContent.trim(); if (isDept(n)) { tr.dataset.deptReport = n; tr.classList.add('dept-click'); tr.title = 'Click for the department report'; } }); });
    document.querySelectorAll('.deptTag:not([data-dept-report]), .pf-who span:not([data-dept-report])').forEach(el => { const n = el.textContent.split(' · ')[0].trim(); if (n && isDept(n)) { el.dataset.deptReport = n; el.classList.add('dept-click'); el.title = 'Click for the department report'; } });
    document.querySelectorAll('details.dept > summary').forEach(sm => { if (sm.querySelector('.dept-rep')) return; const dn = sm.querySelector('.dname'), n = dn ? dn.textContent.trim() : ''; if (!isDept(n)) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'dept-rep'; b.textContent = 'Department report'; b.dataset.deptReport = n; sm.appendChild(b); });
  }
  let raf = 0; const queue = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mark); };
  document.addEventListener('click', e => { const t = e.target.closest('[data-dept-report]'); if (!t || e.target.closest('[data-doc]') || e.target.closest('#deptDrill')) return; e.preventDefault(); e.stopPropagation(); PD = 'all'; open(t.dataset.deptReport); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const o = document.getElementById('deptDrill'); if (o) o.classList.add('hidden'); } });
  const prev = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => { if (typeof prev === 'function') prev(payload); RT = payload || RT; index(); mark(); new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); };
  window.__PRESCO_DEPT_REPORT = open;
})();

/* =====================================================================
   UI POLISH: click-to-sort tables, remember the last open tab
   ===================================================================== */
(function () {
  'use strict';
  const parse = t => {
    const s = String(t).replace(/[₹,\s]/g, '');
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
    const m = s.match(/^([+-]?\d+(?:\.\d+)?)(Cr|L|K)?/i);
    if (!m) return null;
    let v = parseFloat(m[1]);
    const u = (m[2] || '').toLowerCase();
    if (u === 'cr') v *= 1e7; else if (u === 'l') v *= 1e5; else if (u === 'k') v *= 1e3;
    return v;
  };
  const cell = (tr, i) => (tr.cells[i] ? tr.cells[i].textContent.trim() : '');
  function sortTable(th) {
    const table = th.closest('table'), head = th.parentElement, body = table.tBodies[0];
    if (!table || !body || table.querySelector('th[data-sort]') || body.querySelector('.xp-docs')) return;
    const idx = [...head.cells].indexOf(th), rows = [...body.rows];
    if (!rows.length || rows.some(r => r.cells.length !== head.cells.length)) return;
    const prev = th.dataset.xsort, dir = prev === 'desc' ? 'asc' : prev === 'asc' ? 'desc' : (rows.every(r => parse(cell(r, idx)) !== null) ? 'desc' : 'asc');
    [...head.cells].forEach(c => { delete c.dataset.xsort; });
    th.dataset.xsort = dir;
    rows.sort((a, b) => {
      const x = cell(a, idx), y = cell(b, idx), nx = parse(x), ny = parse(y);
      const r = nx !== null && ny !== null ? nx - ny : x.localeCompare(y, undefined, { numeric: true });
      return dir === 'asc' ? r : -r;
    });
    rows.forEach(r => body.appendChild(r));
  }
  document.addEventListener('click', e => {
    const th = e.target.closest('thead th');
    if (!th || e.target.closest('#deptDrill, #xDrawer, #app, #drill') === null) return;
    if (th.closest('table') && th.closest('table').tHead && th.parentElement === th.closest('table').tHead.rows[th.closest('table').tHead.rows.length - 1]) sortTable(th);
  });
  /* remember the last opened tab */
  const KEY = 'presco-last-tab';
  document.addEventListener('click', e => {
    const b = e.target.closest('button[role="tab"]');
    if (b && b.id) { try { localStorage.setItem(KEY, b.id); } catch (err) { /* ignore */ } }
  });
  const prev = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => {
    if (typeof prev === 'function') prev(payload);
    setTimeout(() => {
      let id = null;
      try { id = localStorage.getItem(KEY); } catch (err) { /* ignore */ }
      const b = id && document.getElementById(id);
      if (b && b.getAttribute('aria-selected') !== 'true') b.click();
    }, 350);
  };
})();

/* =====================================================================
   PHARMACY ANALYTICS
   Real data used: pharmacy store revenue lines of the management dashboard report (OP, IP, OT and central
   pharmacy of every branch: today, yesterday, month, previous months, year, last year, daily history),
   the reported OP pharmacy margin, and the OP pharmacy bills, returns and refunds of the bill register.
   GRN, vendor, stock, batch and item details below are isolated sample data for demonstration.
   ===================================================================== */
(function () {
  'use strict';
  let RT = { store: null, getBillRows: null };
  const ROOT = { phov: 'phovDashboard', phsa: 'phsaDashboard', phbr: 'phbrDashboard', phgr: 'phgrDashboard', phst: 'phstDashboard', phcs: 'phcsDashboard', phit: 'phitDashboard' };
  const TABS = { 't-phov': 'phov', 't-phsa': 'phsa', 't-phbr': 'phbr', 't-phgr': 'phgr', 't-phst': 'phst', 't-phcs': 'phcs', 't-phit': 'phit' };
  const PH = { branch: '', type: '', tx: '', range: 'month', from: '', to: '', level: 'year', month: '' };
  const N = n => Math.round(n || 0).toLocaleString('en-IN');
  const C = n => { const a = Math.abs(n || 0); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : N(n); };
  const RS = n => '₹' + C(n), q = t => String(t == null ? '' : t).replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const tc = t => String(t || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  const pc = (a, b) => b ? (100 * (a - b) / b) : null;
  const pnt = v => v == null ? '' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dl = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const dlf = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const kk = (l, v, n, tone, go) => `<div class="mkk"${go ? ` data-phgo="${go}" title="Open the detailed report"` : ''}><span>${l}</span><b${tone ? ` style="color:${tone}"` : ''}>${v}</b><small>${n || '&nbsp;'}</small></div>`;
  const card = (t, body, note) => `<div class="card" style="margin-top:16px"><h2>${t}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</div>`;
  const tbl = (head, rows) => `<div style="overflow-x:auto"><table class="btx"><thead><tr>${head.map((h, i) => `<th${i === 0 ? ' class="l"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i === 0 ? ' class="l"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const tips = host => { if (host.__pt) return; host.__pt = true; const el = () => document.getElementById('tip');
    host.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'), x = el(); if (!x) return; if (!t) { x.classList.remove('on'); return; } x.innerHTML = t.dataset.tip; x.classList.add('on'); x.style.left = Math.min(e.clientX + 14, window.innerWidth - 290) + 'px'; x.style.top = (e.clientY + 16) + 'px'; });
    host.addEventListener('mouseleave', () => { const x = el(); if (x) x.classList.remove('on'); }); };
  const drawer = html => { let d = document.getElementById('phDrawer'); if (!d) { d = document.createElement('div'); d.id = 'phDrawer'; document.body.appendChild(d); }
    d.innerHTML = html ? `<div class="mkdrawer-bg" data-pc></div><aside class="mkdrawer" style="width:min(680px,100vw)"><button type="button" class="mkx" data-pc aria-label="Close">&times;</button>${html}</aside>` : '';
    d.querySelectorAll('[data-pc]').forEach(b => { b.onclick = () => { d.innerHTML = ''; }; }); };
  const COL = { OP: '#14B8A6', IP: '#38BDF8', OT: '#F59E0B', Central: '#A78BFA', Other: '#94A3B8' };

  /* ---------- data ---------- */
  const snaps = () => ((RT.store && RT.store.snapshots) || []).filter(s => s.data && s.data.svc && s.data.kpi).slice().sort((a, b) => a.asOf < b.asOf ? -1 : 1);
  const typeOf = n => /\bip pharmacy/i.test(n) ? 'IP' : /\bop pharmacy/i.test(n) ? 'OP' : /\bot pharmacy/i.test(n) ? 'OT' : /central pharmacy/i.test(n) ? 'Central' : 'Other';
  const branchOf = n => { const p = n.match(/\(([^)]+)\)/); if (p) return tc(p[1].trim()); if (/-/.test(n)) return tc(n.split('-')[0].trim()); return 'Main / unassigned'; };
  const pharmRows = s => s.data.svc.filter(x => /pharmacy/i.test(x.name)).map(x => Object.assign({}, x, { type: typeOf(x.name), branch: branchOf(x.name) }));
  const ok = r => (!PH.branch || r.branch === PH.branch) && (!PH.type || r.type === PH.type);
  const sum = (a, f) => a.reduce((x, r) => x + (r[f] || 0), 0);
  const daily = (ss) => ss.map(s => { const o = { d: s.asOf, total: 0, by: { OP: 0, IP: 0, OT: 0, Central: 0, Other: 0 }, margin: (s.data.kpi.opPharmMargin || {}).today, opk: (s.data.kpi.opPharm || {}).today }; pharmRows(s).filter(ok).forEach(r => { o.total += r.today || 0; o.by[r.type] += r.today || 0; }); return o; });
  const regRows = () => (RT.getBillRows ? RT.getBillRows() : []).filter(r => r.tran === 'OPP' && (!r.st || r.st === 'A'));
  const regKind = r => /return/i.test(r.type) ? 'Return' : /refund/i.test(r.type) ? 'Refund' : 'Bill';
  const regFilter = (from, to) => regRows().filter(r => r.bdate >= from && r.bdate <= to && (!PH.branch || tc(r.loc) === PH.branch) && (!PH.tx || regKind(r) === PH.tx));
  const regSummary = rr => { const bills = rr.filter(r => regKind(r) === 'Bill'), rets = rr.filter(r => regKind(r) === 'Return'), refs = rr.filter(r => regKind(r) === 'Refund'), days = new Set(rr.map(r => r.bdate)).size;
    const gross = sum(bills, 'net'), ret = Math.abs(sum(rets, 'net')); return { bills: bills.length, gross, ret, retN: rets.length, refN: refs.length, net: sum(rr, 'net'), avg: bills.length ? gross / bills.length : 0, days, perDay: days ? sum(rr, 'net') / days : 0 }; };
  const regSpan = () => { const d = regRows().map(r => r.bdate).sort(); return d.length ? [d[0], d[d.length - 1]] : null; };

  /* ---------- period ---------- */
  function period(ss) {
    const last = ss[ss.length - 1], asOf = last.asOf, rows = pharmRows(last).filter(ok), dly = daily(ss), within = (a, b) => dly.filter(x => x.d >= a && x.d <= b);
    const R = PH.range; let o = { label: '', from: asOf, to: asOf, value: 0, cmp: null, cmpLabel: '' };
    if (R === 'today') Object.assign(o, { label: 'Today, ' + dlf(asOf), value: sum(rows, 'today'), cmp: sum(rows, 'yest'), cmpLabel: 'yesterday' });
    else if (R === 'yesterday') { const y = addDays(asOf, -1); Object.assign(o, { label: 'Yesterday, ' + dlf(y), from: y, to: y, value: sum(rows, 'yest'), cmp: sum(rows, 'dby'), cmpLabel: 'the day before' }); }
    else if (R === 'week') { const f = addDays(asOf, -6), w = within(f, asOf), p = within(addDays(f, -7), addDays(f, -1)); Object.assign(o, { label: 'Last 7 days, ' + dl(f) + ' to ' + dl(asOf), from: f, value: w.reduce((a, x) => a + x.total, 0), cmp: p.length >= 7 ? p.reduce((a, x) => a + x.total, 0) : null, cmpLabel: 'the 7 days before' }); }
    else if (R === 'month') Object.assign(o, { label: 'This month to date, ' + asOf.slice(0, 8) + '01 to ' + asOf, from: asOf.slice(0, 8) + '01', value: sum(rows, 'mtd'), cmp: sum(rows, 'lymtd'), cmpLabel: 'the same period last year' });
    else if (R === 'year') Object.assign(o, { label: 'Year to date, ' + asOf.slice(0, 4) + '-01-01 to ' + asOf, from: asOf.slice(0, 4) + '-01-01', value: sum(rows, 'ytd'), cmp: sum(rows, 'lyytd'), cmpLabel: 'the same period last year' });
    else { const f = PH.from || asOf, t = PH.to || asOf, w = within(f, t), n = Math.max(1, Math.round((Date.parse(t) - Date.parse(f)) / 864e5) + 1), p = within(addDays(f, -n), addDays(f, -1)); Object.assign(o, { label: 'Custom, ' + dl(f) + ' to ' + dl(t), from: f, to: t, value: w.reduce((a, x) => a + x.total, 0), cmp: p.length >= n ? p.reduce((a, x) => a + x.total, 0) : null, cmpLabel: 'the period before', days: w.length }); }
    o.pct = o.cmp ? pc(o.value, o.cmp) : null; o.rows = rows; o.asOf = asOf; o.dly = dly; return o;
  }
  const scope = () => `<p class="note" style="margin:0 2px 8px"><b>Reporting scope:</b> ${PH.branch ? q(PH.branch) : 'All branches'}${PH.type ? ' · ' + PH.type + ' pharmacy' : ' · all pharmacy stores'} · sales are the OP, IP, OT and central pharmacy lines of the management report</p>`;
  const opt = (l, k, vals, all) => `<div class="field"><label>${l}</label><select data-ph="${k}"><option value="">${all}</option>${vals.map(v => `<option value="${q(v[0])}"${PH[k] === v[0] ? ' selected' : ''}>${q(v[1])}</option>`).join('')}</select></div>`;
  const ranges = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom range']];
  const filt = (ss, o) => { const br = [...new Set(pharmRows(ss[ss.length - 1]).map(r => r.branch))].sort(); o = o || {};
    return `<div class="controls">${opt('Branch', 'branch', br.map(v => [v, v]), 'All branches')}${opt('Store', 'type', [['OP', 'OP pharmacy'], ['IP', 'IP pharmacy'], ['OT', 'OT pharmacy'], ['Central', 'Central pharmacy']], 'All stores')}${o.tx ? opt('Transaction type', 'tx', [['Bill', 'Sales bills'], ['Return', 'Returns'], ['Refund', 'Refunds']], 'All types') : ''}<span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" id="phcsv">Export (Excel / CSV)</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>`; };
  const seg = () => `<div class="mkseg" style="flex-wrap:wrap">${ranges.map(r => `<button type="button" class="${PH.range === r[0] ? 'on' : ''}" data-phr="${r[0]}">${r[1]}</button>`).join('')}</div>${PH.range === 'custom' ? `<div class="controls" style="margin-top:10px"><div class="field"><label>From</label><input type="date" data-ph="from" value="${q(PH.from)}"></div><div class="field"><label>To</label><input type="date" data-ph="to" value="${q(PH.to)}"></div></div>` : ''}`;
  const stack = (dly, cap) => { const W = 860, H = 230, PL = 56, PB = 36, PT = 12, mx = Math.max(...dly.map(x => x.total), 1) * 1.12, bw = (W - PL - 10) / Math.max(dly.length, 1), y = v => PT + (H - PT - PB) * (1 - v / mx), st = Math.ceil(dly.length / 14);
    let g = ''; for (let i = 0; i <= 4; i++) { const v = mx * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${C(v)}</text>`; }
    dly.forEach((x, i) => { let acc = 0; const bx = PL + i * bw + bw * .14, tip = '<span class="t">' + dlf(x.d) + '</span>' + Object.keys(COL).filter(c => x.by[c]).map(c => c + ' ' + RS(x.by[c])).join('<br>') + '<br><b>Total ' + RS(x.total) + '</b>';
      Object.keys(COL).forEach(c => { const v = Math.max(x.by[c], 0); if (!v) return; g += `<rect class="hitbar" x="${bx}" y="${y(acc + v)}" width="${bw * .72}" height="${Math.max(1, y(acc) - y(acc + v))}" fill="${COL[c]}" data-tip="${q(tip)}"/>`; acc += v; });
      if (i % st === 0) g += `<text x="${bx + bw * .36}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#64748B" font-family="Inter">${dl(x.d)}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend">${Object.keys(COL).filter(c => dly.some(x => x.by[c])).map(c => `<span><i class="sw" style="background:${COL[c]}"></i>${c} pharmacy</span>`).join('')}</div>`; };
  const reg = () => { const sp = regSpan(); return sp ? `Bill register: ${sp[0]} to ${sp[1]}` : 'No bill register loaded'; };
  const DEMO_BRANCHES = ['Boduppal', 'ECIL', 'Kompally', 'Lakdikapul', 'LB Nagar', 'Main / unassigned', 'Miyapur', 'Rajahmundry', 'Vijayawada'];
  const DEMO_STORES = ['Central Store', 'OP Pharmacy', 'IP Pharmacy'];
  const DEMO_ITEMS = [
    ['PARA500', 'Paracetamol 500 mg', 'Analgesic', 1.2], ['PANT40', 'Pantoprazole 40 mg', 'Gastro', 6.5],
    ['AMOX500', 'Amoxicillin 500 mg', 'Antibiotic', 8], ['AZIT500', 'Azithromycin 500 mg', 'Antibiotic', 22],
    ['CEFT1G', 'Ceftriaxone 1 g injection', 'Antibiotic', 48], ['METF500', 'Metformin 500 mg', 'Diabetic', 2.5],
    ['GLIM2', 'Glimepiride 2 mg', 'Diabetic', 4], ['AMLO5', 'Amlodipine 5 mg', 'Cardiac', 3],
    ['ATOR10', 'Atorvastatin 10 mg', 'Cardiac', 7], ['TELM40', 'Telmisartan 40 mg', 'Cardiac', 6],
    ['CLOP75', 'Clopidogrel 75 mg', 'Cardiac', 9], ['OMEP20', 'Omeprazole 20 mg', 'Gastro', 4],
    ['ONDA4', 'Ondansetron 4 mg', 'Gastro', 5], ['CETI10', 'Cetirizine 10 mg', 'Antihistamine', 1.5],
    ['MONT10', 'Montelukast 10 mg', 'Respiratory', 11], ['NS500', 'Normal Saline 500 ml', 'IV Fluids', 38],
    ['RL500', 'Ringer Lactate 500 ml', 'IV Fluids', 42], ['DEXA4', 'Dexamethasone 4 mg injection', 'Injection', 14],
    ['HEPA5K', 'Heparin 5000 IU injection', 'Injection', 165], ['VITC500', 'Vitamin C 500 mg', 'Vitamins', 2]
  ];
  const CURRENT_STOCK_BRANCHES = ['Boduppal', 'ECIL', 'Kompally', 'Lakdikapul', 'LB Nagar', 'Miyapur'];
  const CURRENT_STOCK_SUMMARY = [
    ['Boduppal', 'Central Store', 450, 33868, 2134494], ['Boduppal', 'OP Pharmacy', 320, 18450, 845600], ['Boduppal', 'IP Pharmacy', 280, 12650, 632500],
    ['ECIL', 'Central Store', 390, 25600, 1525000], ['ECIL', 'OP Pharmacy', 290, 16800, 785000], ['ECIL', 'IP Pharmacy', 250, 11200, 560000],
    ['Kompally', 'Central Store', 410, 29500, 1875000], ['Kompally', 'OP Pharmacy', 300, 17250, 845000], ['Kompally', 'IP Pharmacy', 260, 10800, 525000],
    ['Lakdikapul', 'Central Store', 420, 31200, 1950000], ['Lakdikapul', 'OP Pharmacy', 350, 40387, 829037], ['Lakdikapul', 'IP Pharmacy', 270, 14500, 725000],
    ['LB Nagar', 'Central Store', 380, 27800, 1680000], ['LB Nagar', 'OP Pharmacy', 310, 19600, 925000], ['LB Nagar', 'IP Pharmacy', 240, 12300, 615000],
    ['Miyapur', 'Central Store', 400, 30500, 1890000], ['Miyapur', 'OP Pharmacy', 330, 21400, 1025000], ['Miyapur', 'IP Pharmacy', 300, 32663, 391469]
  ];
  const CURRENT_STOCK_RECORDS = [
    ['Paracetamol 500mg', 'PARA500', 'Analgesic', 'B260100', '2026-12-03', 1814, 1.50, 'Boduppal', 'Central Store'],
    ['Pantoprazole 40mg', 'PANT40', 'Gastro', 'B260101', '2026-12-22', 2969, 3.20, 'Lakdikapul', 'OP Pharmacy'],
    ['Amoxicillin 500mg', 'AMOX500', 'Antibiotic', 'B260102', '2027-01-10', 3994, 6.50, 'Miyapur', 'IP Pharmacy'],
    ['Azithromycin 500mg', 'AZIT500', 'Antibiotic', 'B260103', '2027-01-29', 4990, 12.00, 'Boduppal', 'Central Store'],
    ['Ceftriaxone 1g Injection', 'CEFT1G', 'Antibiotic', 'B260104', '2027-02-17', 965, 28.00, 'Lakdikapul', 'OP Pharmacy'],
    ['Metformin 500mg', 'METF500', 'Diabetic', 'B260105', '2027-03-08', 3910, 3.50, 'Miyapur', 'IP Pharmacy'],
    ['Glimepiride 2mg', 'GLIM2', 'Diabetic', 'B260106', '2027-03-27', 4845, 6.00, 'Boduppal', 'Central Store'],
    ['Amlodipine 5mg', 'AMLO5', 'Cardiac', 'B260107', '2027-04-15', 5770, 5.50, 'Lakdikapul', 'OP Pharmacy'],
    ['Atorvastatin 10mg', 'ATOR10', 'Cardiac', 'B260108', '2027-05-04', 6685, 8.00, 'Miyapur', 'IP Pharmacy'],
    ['Telmisartan 40mg', 'TELM40', 'Cardiac', 'B260109', '2027-05-23', 4580, 8.00, 'Boduppal', 'Central Store'],
    ['Clopidogrel 75mg', 'CLOP75', 'Cardiac', 'B260110', '2027-06-11', 5485, 14.00, 'Lakdikapul', 'OP Pharmacy'],
    ['Omeprazole 20mg', 'OMEP20', 'Gastro', 'B260111', '2027-06-30', 5431, 7.00, 'Miyapur', 'IP Pharmacy'],
    ['Ondansetron 4mg', 'ONDA4', 'Gastro', 'B260112', '2027-07-19', 6316, 5.50, 'Boduppal', 'Central Store'],
    ['Cetirizine 10mg', 'CETI10', 'Antihistamine', 'B260113', '2027-08-07', 7201, 2.00, 'Lakdikapul', 'OP Pharmacy'],
    ['Montelukast 10mg', 'MONT10', 'Respiratory', 'B260114', '2027-08-26', 5056, 17.00, 'Miyapur', 'IP Pharmacy'],
    ['Normal Saline 500ml', 'NS500', 'IV Fluids', 'B260115', '2027-09-14', 5911, 19.00, 'Boduppal', 'Central Store'],
    ['Ringer Lactate 500ml', 'RL500', 'IV Fluids', 'B260116', '2027-10-03', 6756, 20.00, 'Lakdikapul', 'OP Pharmacy'],
    ['Dexamethasone 4mg Injection', 'DEXA4', 'Injection', 'B260117', '2027-10-22', 7587, 19.00, 'Miyapur', 'IP Pharmacy'],
    ['Heparin 5000 IU Injection', 'HEPA5K', 'Injection', 'B260118', '2027-11-10', 5412, 260.00, 'Boduppal', 'Central Store']
  ];
  const CURRENT_STOCK_STATUS_TOTALS = { Available: 1245, 'Low stock': 86, 'Near expiry': 124, Expired: 18, 'Out of stock': 42 };
  const DEMO_VENDORS = [
    'Apex Medico Distributors', 'Carewell Pharma Supplies', 'City Medical Agencies', 'Cipla Healthcare Supplies',
    'Deccan Surgical & Pharma', 'Emcure Pharmaceuticals', 'Gland Pharma Distributors', 'HealthFirst Agencies',
    'Indian Medical Stores', 'Jupiter Pharma Traders', 'Kiran Medical Distributors', 'LifeLine Healthcare',
    'MedPlus Institutional Supply', 'Nova Pharma Agencies', 'Orion Medical Traders', 'PrimeCare Distributors',
    'Quality Medicos', 'Reddy Medico Traders', 'Sai Krishna Pharma', 'Sun Pharma Distributors',
    'Torrent Medicare', 'Universal Drug House', 'Vijaya Medical Agencies', 'Wellness Pharma Supply',
    'Yashoda Pharma Traders', 'Zenith Healthcare', 'Zydus Lifescience Agency', 'Apollo Pharma Wholesale'
  ];
  const DEMO_FILTER_DEFAULT = { range: 'year', from: '', to: '', q: '', vendor: '', item: '', category: '', branch: '', store: '', status: '' };
  const DEMO_FILTERS = {
    phgr: Object.assign({}, DEMO_FILTER_DEFAULT),
    phst: Object.assign({}, DEMO_FILTER_DEFAULT),
    phcs: Object.assign({}, DEMO_FILTER_DEFAULT),
    phit: Object.assign({}, DEMO_FILTER_DEFAULT)
  };
  let DEMO_FILTER = DEMO_FILTERS.phgr;
  const DEMO_TOTALS = {
    grnCount: 248, approvedGrns: 186, pendingGrns: 32, rejectedGrns: 12,
    cancelledGrns: 8, partialGrns: 10, activeVendors: 28,
    grnValue: 4875600, receivedQuantity: 18450, grnReturns: 125000,
    openingStock: 3250000, stockReceived: 875000, dispensed: 640000,
    departmentConsumption: 85000, stockReturns: 45000, transfers: 125,
    closingStock: 3355000, lowStock: 42, outOfStock: 12, expired: 8, nearExpiry: 35
  };
  const DEMO_STATUS_CLASS = { Approved: 'ok', Pending: 'wl', Rejected: 'rn', Cancelled: 'nv', 'Partially received': 'ok2', 'In stock': 'ok', 'Low stock': 'wl', 'Reorder': 'wl', 'Near expiry': 'wl', 'Out of stock': 'rn', 'Expired': 'rn', Available: 'ok' };
  const DEMO_STATUS = status => `<span class="pf-v ${DEMO_STATUS_CLASS[status] || 'nv'}">${status}</span>`;
  const DEMO_BADGE = '<span class="pf-v ok2" style="margin-left:8px">DEMO DATA</span>';
  const RSD = value => '₹' + N(value);
  let PH_DEMO = null;
  const inventoryFlags = (row, asOf) => {
    const flags = [];
    if (row.closing <= 0) flags.push('Out of stock');
    else if (row.closing < 3500) flags.push('Low stock');
    if (row.expiry < asOf) flags.push('Expired');
    else if (row.expiry <= addDays(asOf, 90)) flags.push('Near expiry');
    return flags.length ? flags : ['Available'];
  };
  const demoAsOf = () => {
    const loaded = snaps();
    return loaded.length ? loaded[loaded.length - 1].asOf : new Date().toISOString().slice(0, 10);
  };
  const apportion = (weights, total) => {
    const weightTotal = weights.reduce((sum, value) => sum + value, 0);
    const values = weights.map(value => Math.floor(value * total / weightTotal));
    values[values.length - 1] += total - values.reduce((sum, value) => sum + value, 0);
    return values;
  };
  function pharmacyDemoData() {
    if (PH_DEMO) return PH_DEMO;
    const asOf = demoAsOf();
    const amounts = apportion(Array.from({ length: DEMO_TOTALS.grnCount }, (_, i) => 18000 + (i * 791 % 27000)), DEMO_TOTALS.grnValue);
    const receivedCount = DEMO_TOTALS.approvedGrns + DEMO_TOTALS.partialGrns;
    const received = apportion(Array.from({ length: receivedCount }, (_, i) => 40 + (i * 37 % 130)), DEMO_TOTALS.receivedQuantity);
    const grns = Array.from({ length: DEMO_TOTALS.grnCount }, (_, i) => {
      const approvedEnd = DEMO_TOTALS.approvedGrns;
      const pendingEnd = approvedEnd + DEMO_TOTALS.pendingGrns;
      const rejectedEnd = pendingEnd + DEMO_TOTALS.rejectedGrns;
      const cancelledEnd = rejectedEnd + DEMO_TOTALS.cancelledGrns;
      const status = i < approvedEnd ? 'Approved' : i < pendingEnd ? 'Pending' : i < rejectedEnd ? 'Rejected' : i < cancelledEnd ? 'Cancelled' : 'Partially received';
      const quantity = i < approvedEnd ? received[i] : i >= cancelledEnd ? received[i - DEMO_TOTALS.cancelledGrns - DEMO_TOTALS.rejectedGrns - DEMO_TOTALS.pendingGrns] : 0;
      return {
        no: 'GRN-' + asOf.slice(2, 4) + '-' + String(i + 1).padStart(4, '0'),
        date: addDays(asOf, -(i % 365)),
        vendor: DEMO_VENDORS[i % DEMO_VENDORS.length],
        invoice: 'INV-' + String(48000 + i),
        branch: DEMO_BRANCHES[(i * 3) % DEMO_BRANCHES.length],
        store: DEMO_STORES[i % DEMO_STORES.length],
        items: 3 + i % 18,
        amount: amounts[i],
        qty: quantity,
        status
      };
    });
    const vendors = DEMO_VENDORS.map(name => {
      const rows = grns.filter(row => row.vendor === name);
      const purchase = rows.reduce((total, row) => total + row.amount, 0);
      const outstanding = Math.round(purchase * (0.04 + (name.length % 6) * 0.025));
      return {
        name, purchase, paid: purchase - outstanding, outstanding,
        last: rows.reduce((latest, row) => row.date > latest ? row.date : latest, ''),
        grns: rows.length
      };
    });
    const quantities = [2860, 2470, 2210, 1980, 1770, 1590, 1420, 1260, 1110, 980, 840, 710, 590, 470, 380, 290, 210, 145, 85, 32];
    const receivedQuantities = apportion(DEMO_ITEMS.map((_, i) => 500 + (i * 97 % 1000)), DEMO_TOTALS.receivedQuantity);
    const stockItems = DEMO_ITEMS.map((item, i) => {
      const opening = 4200 + (i * 673 % 3000), inbound = receivedQuantities[i];
      const issued = quantities[i], closing = opening + inbound - issued;
      return {
        code: item[0], name: item[1], category: item[2], unitRate: item[3] * (1.3 + i % 4 * 0.25),
        branch: DEMO_BRANCHES[(i * 3) % DEMO_BRANCHES.length],
        store: DEMO_STORES[i % DEMO_STORES.length], batch: 'B260' + String(100 + i),
        opening, received: inbound, issued, closing,
        date: addDays(asOf, -(i % 30)), expiry: addDays(asOf, 18 + i * 19)
      };
    });
    const stockStatusAllocation = {};
    Object.keys(CURRENT_STOCK_STATUS_TOTALS).forEach(status => {
      stockStatusAllocation[status] = apportion(CURRENT_STOCK_SUMMARY.map(row => row[2]), CURRENT_STOCK_STATUS_TOTALS[status]);
    });
    const currentStockSummary = CURRENT_STOCK_SUMMARY.map((row, i) => ({
      branch: row[0], store: row[1], itemCount: row[2], quantity: row[3], stockValue: row[4],
      lowStock: stockStatusAllocation['Low stock'][i],
      nearExpiry: stockStatusAllocation['Near expiry'][i],
      expired: stockStatusAllocation.Expired[i],
      statusCounts: Object.keys(CURRENT_STOCK_STATUS_TOTALS).reduce((counts, status) => {
        counts[status] = stockStatusAllocation[status][i];
        return counts;
      }, {})
    }));
    const currentStockItems = CURRENT_STOCK_RECORDS.map(row => ({
      name: row[0], code: row[1], category: row[2], batch: row[3], expiry: row[4],
      closing: row[5], unitRate: row[6], stockValue: Math.round(row[5] * row[6]),
      branch: row[7], store: row[8], date: asOf
    }));
    const stockValues = apportion(stockItems.map(row => row.closing * row.unitRate), DEMO_TOTALS.closingStock);
    stockItems.forEach((row, i) => { row.stockValue = stockValues[i]; row.unitRate = row.stockValue / row.closing; });
    [
      ['openingValue', 'opening', 'openingStock'],
      ['receivedValue', 'received', 'stockReceived'],
      ['issuedValue', 'issued', 'dispensed'],
      ['consumptionValue', 'issued', 'departmentConsumption'],
      ['returnValue', 'received', 'stockReturns']
    ].forEach(([field, weight, total]) => {
      const values = apportion(stockItems.map(row => row[weight]), DEMO_TOTALS[total]);
      stockItems.forEach((row, i) => { row[field] = values[i]; });
    });
    const batches = Array.from({ length: DEMO_TOTALS.expired + DEMO_TOTALS.nearExpiry + 12 }, (_, i) => {
      const item = stockItems[i % stockItems.length];
      return Object.assign({}, item, {
        batch: 'B261' + String(i + 1).padStart(3, '0'),
        expiry: i < DEMO_TOTALS.expired ? addDays(asOf, -(i + 1)) :
          i < DEMO_TOTALS.expired + DEMO_TOTALS.nearExpiry
            ? addDays(asOf, i - DEMO_TOTALS.expired + 1) : addDays(asOf, 180 + i)
      });
    });
    const stockAlerts = Array.from({ length: DEMO_TOTALS.outOfStock + DEMO_TOTALS.lowStock }, (_, i) => {
      const status = i < DEMO_TOTALS.outOfStock ? 'Out of stock' : 'Low stock';
      return Object.assign({}, stockItems[i % stockItems.length], {
        branch: DEMO_BRANCHES[Math.floor(i / DEMO_STORES.length) % DEMO_BRANCHES.length],
        store: DEMO_STORES[i % DEMO_STORES.length],
        closing: status === 'Out of stock' ? 0 : 20 + i % 180,
        status
      });
    });
    const performanceRevenues = apportion(quantities.map((quantity, i) => quantity * DEMO_ITEMS[i][3] * 1.35), DEMO_TOTALS.dispensed);
    const performance = stockItems.map((row, i) => Object.assign({}, row, {
      sold: quantities[i],
      revenue: performanceRevenues[i],
      movement: quantities[i] >= 1000 ? 'Fast-moving' : quantities[i] >= 400 ? 'Normal-moving' : 'Slow-moving',
      status: row.closing < 3500 ? 'Reorder' : row.expiry <= addDays(asOf, 90) ? 'Near expiry' : 'In stock'
    }));
    const transfers = Array.from({ length: 125 }, (_, i) => ({
      no: 'ST-' + asOf.slice(2, 4) + '-' + String(i + 1).padStart(4, '0'),
      date: addDays(asOf, -(i % 90)),
      item: stockItems[i % stockItems.length],
      from: DEMO_STORES[i % DEMO_STORES.length],
      to: DEMO_STORES[(i + 1) % DEMO_STORES.length],
      qty: 25 + i % 175
    }));
    const departmentConsumption = [
      { department: 'Emergency', items: 184, amount: 22000 },
      { department: 'Inpatient', items: 296, amount: 31500 },
      { department: 'Surgery', items: 118, amount: 18400 },
      { department: 'Outpatient', items: 96, amount: 13100 }
    ];
    const returnAmounts = apportion(Array.from({ length: 10 }, (_, i) => 1 + i), DEMO_TOTALS.grnReturns);
    const purchaseReturns = returnAmounts.map((amount, i) => ({
      no: 'PR-' + asOf.slice(2, 4) + '-' + String(i + 1).padStart(4, '0'),
      date: addDays(asOf, -(i * 17)),
      vendor: DEMO_VENDORS[i % DEMO_VENDORS.length],
      branch: DEMO_BRANCHES[(i * 3) % DEMO_BRANCHES.length],
      store: DEMO_STORES[i % DEMO_STORES.length],
      amount,
      items: 1 + i % 5
    }));
    return PH_DEMO = {
      asOf, totals: DEMO_TOTALS, grns, vendors, stockItems, stockValues, batches, stockAlerts, performance, transfers,
      departmentConsumption, purchaseReturns, currentStockSummary, currentStockItems,
      currentStockStatusTotals: CURRENT_STOCK_STATUS_TOTALS
    };
  }
  const demoRange = data => {
    if (DEMO_FILTER.range === 'custom') return [DEMO_FILTER.from || addDays(data.asOf, -29), DEMO_FILTER.to || data.asOf];
    const days = DEMO_FILTER.range === 'today' ? 1 : DEMO_FILTER.range === 'week' ? 7 : DEMO_FILTER.range === 'month' ? 30 : 365;
    return [addDays(data.asOf, -(days - 1)), data.asOf];
  };
  const demoMetric = (label, value, note, key) =>
    `<div class="mkk"${key ? ` data-phdemo-card="${key}" style="cursor:pointer" title="Open matching sample records"` : ''}><span>${label}</span><b>${value}</b><small>${note || '&nbsp;'}</small></div>`;
  const demoIntro = title => `<div class="controls"><b style="font-size:14px">${title}${DEMO_BADGE}</b><span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>`;
  function demoFilters(data, section) {
    const [from, to] = demoRange(data);
    const options = (values, key, all) => `<div class="field"><label>${all}</label><select data-phdemo="${key}"><option value="">All ${all.toLowerCase()}</option>${values.map(value => `<option value="${q(value)}"${DEMO_FILTER[key] === value ? ' selected' : ''}>${q(value)}</option>`).join('')}</select></div>`;
    return `<div class="controls">
      ${section !== 'phcs' ? `<div class="field"><label>Date range</label><select data-phdemo="range">${[['today', 'Today'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly'], ['custom', 'Custom date range']].map(([value, label]) => `<option value="${value}"${DEMO_FILTER.range === value ? ' selected' : ''}>${label}</option>`).join('')}</select></div>` : ''}
      ${section !== 'phcs' && DEMO_FILTER.range === 'custom' ? `<div class="field"><label>From</label><input type="date" data-phdemo="from" value="${q(DEMO_FILTER.from || from)}"></div><div class="field"><label>To</label><input type="date" data-phdemo="to" value="${q(DEMO_FILTER.to || to)}"></div>` : ''}
      <div class="field"><label>Search</label><input type="search" data-phdemo="q" value="${q(DEMO_FILTER.q)}" placeholder="${section === 'phgr' ? 'GRN, invoice, or vendor' : 'Item name or code'}"></div>
      ${section === 'phgr' ? options(data.vendors.map(row => row.name), 'vendor', 'Vendor') : ''}
      ${section !== 'phgr' ? options((section === 'phcs' ? data.currentStockItems.map(row => row.name) : DEMO_ITEMS.map(row => row[1])), 'item', 'Item') : ''}
      ${section !== 'phgr' ? options(Array.from(new Set((section === 'phcs' ? data.currentStockItems.map(row => row.category) : DEMO_ITEMS.map(row => row[2])))), 'category', 'Category') : ''}
      ${options(section === 'phcs' ? CURRENT_STOCK_BRANCHES : DEMO_BRANCHES, 'branch', 'Branch')}
      ${options(DEMO_STORES, 'store', 'Store')}
      ${section === 'phcs' ? options(['Available', 'Low stock', 'Near expiry', 'Expired', 'Out of stock'], 'status', 'Stock status') : ''}
      <button type="button" class="btn ghost sm" data-phdemo-reset>Reset filters</button>
      <span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" data-phdemo-export>Export CSV (Excel-compatible)</button></span>
    </div>`;
  }
  function demoTable(title, headers, rows, note) {
    return card(title, tbl(headers, rows), note);
  }
  function drawDemoSection(host, id) {
    DEMO_FILTER = DEMO_FILTERS[id];
    const data = pharmacyDemoData(), [from, to] = demoRange(data), qmatch = value =>
      !DEMO_FILTER.q || String(value).toLowerCase().includes(DEMO_FILTER.q.toLowerCase());
    const grns = data.grns.filter(row => row.date >= from && row.date <= to &&
      (!DEMO_FILTER.vendor || row.vendor === DEMO_FILTER.vendor) &&
      (!DEMO_FILTER.branch || row.branch === DEMO_FILTER.branch) &&
      (!DEMO_FILTER.store || row.store === DEMO_FILTER.store) &&
      qmatch(row.no + ' ' + row.invoice + ' ' + row.vendor));
    const selectedVendors = data.vendors.map(vendor => {
      const matches = grns.filter(row => row.vendor === vendor.name);
      const purchase = matches.reduce((total, row) => total + row.amount, 0);
      const outstanding = vendor.purchase ? Math.round(purchase * vendor.outstanding / vendor.purchase) : 0;
      return Object.assign({}, vendor, {
        purchase, paid: purchase - outstanding, outstanding, grns: matches.length,
        last: matches.reduce((latest, row) => row.date > latest ? row.date : latest, '')
      });
    }).filter(row => row.grns && (!DEMO_FILTER.vendor || row.name === DEMO_FILTER.vendor) && qmatch(row.name));
    const itemFilter = row => (!DEMO_FILTER.item || row.name === DEMO_FILTER.item) &&
      (!DEMO_FILTER.category || row.category === DEMO_FILTER.category) &&
      (!DEMO_FILTER.branch || row.branch === DEMO_FILTER.branch) &&
      (!DEMO_FILTER.store || row.store === DEMO_FILTER.store) && qmatch(row.name + ' ' + row.code);
    const stock = data.stockItems.filter(row => row.date >= from && row.date <= to && itemFilter(row));
    const stockSource = id === 'phcs' ? data.currentStockItems : data.stockItems;
    const currentStock = stockSource.filter(row => itemFilter(row) &&
      (!DEMO_FILTER.status || inventoryFlags(row, data.asOf).includes(DEMO_FILTER.status)));
    const items = data.performance.filter(row => row.date >= from && row.date <= to && itemFilter(row));
    const purchaseReturns = data.purchaseReturns.filter(row => row.date >= from && row.date <= to &&
      (!DEMO_FILTER.vendor || row.vendor === DEMO_FILTER.vendor) &&
      (!DEMO_FILTER.branch || row.branch === DEMO_FILTER.branch) &&
      (!DEMO_FILTER.store || row.store === DEMO_FILTER.store) &&
      qmatch(row.no + ' ' + row.vendor));
    let html = demoIntro(id === 'phgr' ? 'GRN and vendors' : id === 'phst' ? 'Stock management' : id === 'phcs' ? 'Current Stock Position' : 'Item performance') +
      demoFilters(data, id) +
      `<p class="note">${id === 'phcs' ? `DEMO DATA only · sample branch/store aggregates and batch records as of ${dlf(data.asOf)}. This separate sample inventory does not alter live hospital records.` : `Sample data only · reporting date ${dlf(data.asOf)}. These figures are separate from live hospital records. GRN/vendor register totals are cumulative; stock-ledger movements and returns are period values.`}</p>`;
    if (id === 'phgr') {
      const statusCounts = ['Approved', 'Pending', 'Rejected', 'Cancelled', 'Partially received'];
      const highest = selectedVendors.slice().sort((a, b) => b.outstanding - a.outstanding)[0] || { name: 'No matching vendors', outstanding: 0 };
      html += `<div class="mkkpis">${demoMetric('Total GRNs Generated', N(grns.length), 'sample rows matching filters', 'grn-all')}${statusCounts.map(status => demoMetric(status + ' GRNs', N(grns.filter(row => row.status === status).length), 'filtered sample register', 'grn-' + status)).join('')}${demoMetric('Total GRN Value', RSD(grns.reduce((total, row) => total + row.amount, 0)), 'filtered sample register', 'grn-all')}${demoMetric('Received Quantity', N(grns.reduce((total, row) => total + row.qty, 0)) + ' units', 'filtered sample register', 'grn-all')}${demoMetric('Purchase Returns', RSD(purchaseReturns.reduce((total, row) => total + row.amount, 0)), 'filtered vendor-register returns', 'grn-returns')}${demoMetric('Active Vendors', N(selectedVendors.length), 'sample vendors matching filters', 'vendors')}</div>
        ${demoTable('GRN register', ['GRN Number', 'GRN Date', 'Vendor Name', 'Invoice Number', 'Store', 'Total Items', 'GRN Amount', 'Received Quantity', 'Status'],
          grns.map(row => [row.no, dlf(row.date), q(row.vendor), row.invoice, row.store, N(row.items), RSD(row.amount), N(row.qty) + ' units', DEMO_STATUS(row.status)]), `${N(grns.length)} GRNs in the selected date range. Click headings to sort.`)}
        ${demoTable('Vendor analysis', ['Vendor Name', 'Total Purchase Amount', 'Total Paid Amount', 'Outstanding Amount', 'Last Purchase Date', 'Total GRNs', 'Payment Status'],
          selectedVendors.sort((a, b) => b.outstanding - a.outstanding).map(row => [q(row.name), RSD(row.purchase), RSD(row.paid), `<b class="${row.outstanding ? 'down' : 'up'}">${RSD(row.outstanding)}</b>`, row.last ? dlf(row.last) : '—', N(row.grns), DEMO_STATUS(row.outstanding ? 'Pending' : 'Approved')]), 'Vendor totals reconcile to the filtered GRN register; outstanding balances are highlighted.')}
        ${card('Highest outstanding vendor', `<div class="mkkpis">${demoMetric(q(highest.name), RSD(highest.outstanding), 'highest sample outstanding')}</div>`)}`;
    } else if (id === 'phst') {
      const byStore = DEMO_STORES.map(store => [store, RSD(stock.filter(row => row.store === store).reduce((total, row) => total + row.stockValue, 0))]);
      const byBranch = DEMO_BRANCHES.map(branch => [branch, RSD(stock.filter(row => row.branch === branch).reduce((total, row) => total + row.stockValue, 0))]);
      const batches = data.batches.filter(itemFilter);
      const alerts = data.stockAlerts.filter(itemFilter);
      const nearExpiry = batches.filter(row => row.expiry >= data.asOf && row.expiry <= addDays(data.asOf, 90));
      const expired = batches.filter(row => row.expiry < data.asOf);
      const transfers = data.transfers.filter(row => row.date >= from && row.date <= to &&
        (!DEMO_FILTER.branch || row.item.branch === DEMO_FILTER.branch) &&
        (!DEMO_FILTER.store || row.from === DEMO_FILTER.store || row.to === DEMO_FILTER.store) &&
        (!DEMO_FILTER.item || row.item.name === DEMO_FILTER.item) &&
        (!DEMO_FILTER.category || row.item.category === DEMO_FILTER.category) &&
        qmatch(row.item.name + ' ' + row.item.code));
      html += `<div class="mkkpis">${demoMetric('Opening Stock Value', RSD(stock.reduce((total, row) => total + row.openingValue, 0)), 'period opening', 'opening-stock')}${demoMetric('Stock Received (GRN)', RSD(stock.reduce((total, row) => total + row.receivedValue, 0)), 'period receipts', 'received-stock')}${demoMetric('Sales / Dispensed Value', RSD(stock.reduce((total, row) => total + row.issuedValue, 0)), 'period issues', 'dispensed')}${demoMetric('Department Consumption', RSD(stock.reduce((total, row) => total + row.consumptionValue, 0)), 'internal issues', 'departments')}${demoMetric('Purchase Returns', RSD(stock.reduce((total, row) => total + row.returnValue, 0)), 'period stock-ledger returns', 'stock-returns')}${demoMetric('Stock Transfers', N(transfers.length), 'between stores', 'transfers')}${demoMetric('Closing Stock Value', RSD(stock.reduce((total, row) => total + row.stockValue, 0)), 'closing balance for filtered sample rows', 'closing-stock')}${demoMetric('Low Stock Items', N(alerts.filter(row => row.status === 'Low stock').length), 'reorder threshold', 'low-stock')}${demoMetric('Out-of-Stock Items', N(alerts.filter(row => row.status === 'Out of stock').length), 'immediate attention', 'out-of-stock')}${demoMetric('Expired Items', N(expired.length), 'quarantine review', 'expired')}${demoMetric('Near-Expiry Items', N(nearExpiry.length), 'within 90 days', 'near-expiry')}</div>
        ${demoTable('Stock movement register', ['Item Name', 'Item Code', 'Category', 'Store', 'Batch Number', 'Opening Stock', 'Received Quantity', 'Issued Quantity', 'Closing Stock', 'Purchase Rate', 'Stock Value'],
          stock.map(row => [q(row.name), row.code, q(row.category), row.store, row.batch, N(row.opening), N(row.received), N(row.issued), N(row.closing), RSD(row.unitRate), RSD(row.stockValue)]), 'Closing stock valuation across all demo items: ₹33,55,000.')}
        <div class="grid2">${demoTable('Store-wise stock', ['Store', 'Stock Value'], byStore)}${demoTable('Branch-wise stock', ['Branch', 'Stock Value'], byBranch)}</div>
        ${demoTable('Batch-wise stock and expiry tracking', ['Batch', 'Item', 'Branch', 'Store', 'Expiry Date', 'Closing Stock', 'Expiry Status'],
          batches.map(row => [row.batch, q(row.name), row.branch, row.store, dlf(row.expiry), N(row.closing), DEMO_STATUS(row.expiry < data.asOf ? 'Rejected' : row.expiry <= addDays(data.asOf, 90) ? 'Pending' : 'Approved')]))}
        <div class="grid2">${demoTable('Low-stock alerts', ['Item', 'Code', 'Branch', 'Store', 'Available', 'Alert'], alerts.map(row => [q(row.name), row.code, row.branch, row.store, N(row.closing), DEMO_STATUS(row.status === 'Out of stock' ? 'Rejected' : 'Pending')]))}
        ${demoTable('Near-expiry alerts', ['Item', 'Batch', 'Store', 'Expiry Date', 'Days Remaining', 'Available'], nearExpiry.map(row => [q(row.name), row.batch, row.store, dlf(row.expiry), N(Math.ceil((Date.parse(row.expiry) - Date.parse(data.asOf)) / 86400000)), N(row.closing)]))}</div>
        ${demoTable('Expired batch alerts', ['Item', 'Batch', 'Store', 'Expiry Date', 'Available', 'Status'], expired.map(row => [q(row.name), row.batch, row.store, dlf(row.expiry), N(row.closing), DEMO_STATUS('Rejected')]))}
        ${demoTable('Stock transfers between stores', ['Transfer No.', 'Date', 'Item', 'From Store', 'To Store', 'Quantity', 'Status'], transfers.map(row => [row.no, dlf(row.date), q(row.item.name), row.from, row.to, N(row.qty), DEMO_STATUS('Approved')]))}
        ${demoTable('Department-wise consumption', ['Department', 'Items Issued', 'Consumption Value'], data.departmentConsumption.map(row => [row.department, N(row.items), RSD(row.amount)]))}`;
    } else if (id === 'phcs') {
      const valueOf = row => Math.round(Math.max(0, row.closing) * row.unitRate);
      const distinctCount = rows => new Set(rows.map(row => row.code)).size;
      const available = currentStock.filter(row => row.closing > 0);
      const branchSummary = data.currentStockSummary.filter(row =>
        (!DEMO_FILTER.branch || row.branch === DEMO_FILTER.branch) &&
        (!DEMO_FILTER.store || row.store === DEMO_FILTER.store));
      const stockStatusBadge = row => inventoryFlags(row, data.asOf).map(status => {
        const tone = status === 'Available' ? 'ok' : status === 'Expired' ? 'rn' : status === 'Out of stock' ? 'nv' : 'wl';
        return `<span class="pf-v ${tone}">${status}</span>`;
      }).join(' ');
      const summaryCanBeApplied = !DEMO_FILTER.item && !DEMO_FILTER.category && !DEMO_FILTER.q && !DEMO_FILTER.status;
      const currentValue = branchSummary.reduce((total, row) => total + row.stockValue, 0);
      const currentQuantity = branchSummary.reduce((total, row) => total + row.quantity, 0);
      const statusCount = status => summaryCanBeApplied
        ? branchSummary.reduce((total, row) => total + row.statusCounts[status], 0)
        : distinctCount(currentStock.filter(row => inventoryFlags(row, data.asOf).includes(status)));
      const statusLabel = { Available: 'Available', 'Low stock': 'Low Stock', 'Near expiry': 'Near Expiry', Expired: 'Expired', 'Out of stock': 'Out of Stock' };
      const rateText = row => '₹' + Number(row.unitRate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const hasStockData = currentStock.length > 0;
      const hasItemFilter = !!(DEMO_FILTER.item || DEMO_FILTER.category || DEMO_FILTER.q || DEMO_FILTER.status || DEMO_FILTER.branch || DEMO_FILTER.store);
      const unavailable = 'Data Not Available';
      const stockTotals = summaryCanBeApplied ? branchSummary : [];
      html += `<div class="mkkpis">${demoMetric('Total Available Stock Quantity', summaryCanBeApplied ? N(currentQuantity) : unavailable, 'latest demo branch/store totals · units')}${demoMetric('Total Stock Value', summaryCanBeApplied ? RSD(currentValue) : unavailable, 'provided sample branch/store valuation')}${demoMetric('Sample Items Listed', hasStockData || hasItemFilter ? N(distinctCount(available)) : unavailable, 'unique item records in the detail sample')}${demoMetric('Total Branches with Available Stock', summaryCanBeApplied ? N(new Set(stockTotals.map(row => row.branch)).size) : unavailable, 'filtered branch/store aggregates')}${demoMetric('Low Stock Items', N(statusCount('Low stock')), 'sample stock-status register')}${demoMetric('Near Expiry Items', N(statusCount('Near expiry')), 'sample stock-status register')}${demoMetric('Expired Items', N(statusCount('Expired')), 'sample stock-status register')}${demoMetric('Out of Stock Items', N(statusCount('Out of stock')), 'sample stock-status register')}</div>
        <p class="note">Branch/store rows are the supplied full-inventory aggregates. The item table contains 19 sample batch records only, so it is a subset and does not sum to those full-inventory totals. Store assignments on those detail rows are generated demo placements. Status counts are sample totals distributed across branches/stores for filter interaction.</p>
        ${demoTable('Stock status counts', ['Stock Status', 'Count'], ['Available', 'Low stock', 'Near expiry', 'Expired', 'Out of stock'].map(status => [statusLabel[status], N(statusCount(status))]), 'Sample catalog status totals; counts respond to branch/store and item filters where source detail is available.')}
        ${demoTable('Branch-wise stock summary', ['Branch Name', 'Store Name', 'Total Items', 'Available Stock Quantity', 'Current Stock Value (₹)', 'Low Stock Items', 'Near Expiry Items', 'Expired Items'],
          branchSummary.map((group, index) => {
            const branchName = `<button type="button" class="btn ghost sm" data-phstock-branch="${index}">${q(group.branch)}</button>`;
            const known = summaryCanBeApplied;
            return [branchName, q(group.store), known ? N(group.itemCount) : unavailable, known ? N(group.quantity) : unavailable, known ? RSD(group.stockValue) : unavailable, known ? N(group.lowStock) : unavailable, known ? N(group.nearExpiry) : unavailable, known ? N(group.expired) : unavailable];
          }), 'Provided complete branch/store demo aggregates. Item/category/search/status filters cannot be reconciled to this source, so aggregate values are marked unavailable when those filters are active.')}
        ${card('Item-wise current stock', currentStock.length
          ? tbl(['Medicine Name', 'Item Code', 'Category', 'Batch Number', 'Expiry Date', 'Available Quantity', 'Unit', 'Purchase Rate', 'Stock Value (₹)', 'Branch', 'Store', 'Stock Status'],
            currentStock.map((row, index) => [`<button type="button" class="btn ghost sm" data-phstock-item="${index}">${q(row.name)}</button>`, row.code, q(row.category), q(row.batch), dlf(row.expiry), N(row.closing), 'Data Not Available', rateText(row), RSD(valueOf(row)), q(row.branch), q(row.store), stockStatusBadge(row)]))
          : '<p class="note">No sample stock rows match these filters. Data Not Available.</p>',
          'DEMO DATA only. Stock value is calculated from available quantity × purchase rate and rounded to the nearest rupee. The supplied item list does not include units; the store field is a generated demo placement.')}`;
    } else {
      const topQty = items.slice().sort((a, b) => b.sold - a.sold).slice(0, 10);
      const lowQty = items.slice().sort((a, b) => a.sold - b.sold).slice(0, 10);
      const topRevenue = items.slice().sort((a, b) => b.revenue - a.revenue).slice(0, 10);
      const row = item => [q(item.name), item.code, q(item.category), N(item.sold), RSD(item.revenue), N(item.closing), DEMO_STATUS(item.status), item.movement];
      html += `<div class="mkkpis">${demoMetric('Items Analyzed', N(items.length), 'sample item master')}${demoMetric('Top 10 Selling Quantity', N(topQty.reduce((total, item) => total + item.sold, 0)), 'units sold', 'top-quantity')}${demoMetric('Top 10 Item Revenue', RSD(topRevenue.reduce((total, item) => total + item.revenue, 0)), 'highest revenue items', 'top-revenue')}${demoMetric('Fast-Moving Items', N(items.filter(item => item.movement === 'Fast-moving').length), 'high demand', 'fast')}${demoMetric('Slow-Moving Items', N(items.filter(item => item.movement === 'Slow-moving').length), 'low sales', 'slow')}${demoMetric('Low Stock / Near Expiry', N(items.filter(item => item.status === 'Reorder' || item.status === 'Near expiry').length), 'review required', 'item-alerts')}</div>
        ${demoTable('Top 10 selling medicines', ['Item Name', 'Item Code', 'Category', 'Quantity Sold', 'Revenue', 'Current Stock', 'Stock Status', 'Movement Type'], topQty.map(row))}
        ${demoTable('Top 10 items by revenue', ['Item Name', 'Item Code', 'Category', 'Quantity Sold', 'Revenue', 'Current Stock', 'Stock Status', 'Movement Type'], topRevenue.map(row))}
        ${demoTable('Lowest-selling medicines', ['Item Name', 'Item Code', 'Category', 'Quantity Sold', 'Revenue', 'Current Stock', 'Stock Status', 'Movement Type'], lowQty.map(row))}
        ${demoTable('Item performance detail', ['Item Name', 'Item Code', 'Category', 'Total Quantity Sold', 'Total Revenue', 'Current Stock', 'Stock Status', 'Movement Type'], items.map(row))}
        <div class="grid2">${demoTable('Fast-moving items', ['Item', 'Code', 'Category', 'Quantity Sold', 'Revenue'], items.filter(item => item.movement === 'Fast-moving').map(item => [q(item.name), item.code, q(item.category), N(item.sold), RSD(item.revenue)]))}
        ${demoTable('Slow-moving medicines', ['Item', 'Code', 'Category', 'Quantity Sold', 'Revenue'], items.filter(item => item.movement === 'Slow-moving').map(item => [q(item.name), item.code, q(item.category), N(item.sold), RSD(item.revenue)]))}</div>
        ${demoTable('Items requiring immediate reorder', ['Item', 'Code', 'Category', 'Branch', 'Store', 'Current Stock', 'Action'], items.filter(item => item.status === 'Reorder' || item.status === 'Out of stock').map(item => [q(item.name), item.code, q(item.category), item.branch, item.store, N(item.closing), DEMO_STATUS('Pending')]))}
        ${demoTable('Items nearing expiry', ['Item', 'Code', 'Batch', 'Store', 'Expiry Date', 'Current Stock', 'Action'], data.batches.filter(item => item.expiry >= data.asOf && item.expiry <= addDays(data.asOf, 90) && itemFilter(item)).map(item => [q(item.name), item.code, item.batch, item.store, dlf(item.expiry), N(item.closing), DEMO_STATUS('Pending')]))}`;
    }
    host.innerHTML = html;
    host.querySelectorAll('[data-phstock-item]').forEach(button => { button.onclick = () => {
      const row = currentStock[Number(button.dataset.phstockItem)];
      if (!row) return;
      const value = Math.round(Math.max(0, row.closing) * row.unitRate);
      const flags = inventoryFlags(row, data.asOf).join(', ');
      drawer(`<h2 style="margin:0 0 4px">${q(row.name)} stock detail${DEMO_BADGE}</h2><p class="note">Sample batch record · expiry and purchase rate are demo values. Available unit is not specified.</p>`
        + tbl(['Item', 'Code', 'Category', 'Batch', 'Expiry', 'Branch', 'Store (demo placement)', 'Available', 'Unit', 'Purchase Rate', 'Stock Value', 'Status'],
          [[q(row.name), row.code, q(row.category), q(row.batch), dlf(row.expiry), q(row.branch), q(row.store), N(row.closing), 'Data Not Available', '₹' + Number(row.unitRate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), RSD(value), q(flags)]]));
    }; });
    host.querySelectorAll('[data-phstock-branch]').forEach(button => { button.onclick = () => {
      const group = branchSummary[Number(button.dataset.phstockBranch)];
      if (!group) return;
      const rows = currentStock.filter(row => row.branch === group.branch && row.store === group.store);
      drawer(`<h2 style="margin:0 0 4px">${q(group.branch)} · ${q(group.store)} stock${DEMO_BADGE}</h2><p class="note">Complete sample branch/store aggregate: ${N(group.itemCount)} items · ${N(group.quantity)} units · ${RSD(group.stockValue)}. Detail table shows only provided sample item records for this location.</p>`
        + tbl(['Item', 'Code', 'Batch', 'Expiry', 'Available Quantity', 'Purchase Rate', 'Stock Value', 'Status'],
          rows.map(row => [q(row.name), row.code, q(row.batch), dlf(row.expiry), N(row.closing), '₹' + Number(row.unitRate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), RSD(Math.round(Math.max(0, row.closing) * row.unitRate)), q(inventoryFlags(row, data.asOf).join(', '))])));
    }; });
    host.querySelectorAll('[data-phdemo]').forEach(control => {
      const update = () => {
        DEMO_FILTER[control.dataset.phdemo] = control.value;
        const search = control.dataset.phdemo === 'q';
        const selectionStart = search ? control.selectionStart : null;
        const selectionEnd = search ? control.selectionEnd : null;
        drawDemoSection(host, id);
        if (search) {
          const next = host.querySelector('[data-phdemo="q"]');
          if (next) { next.focus(); next.setSelectionRange(selectionStart, selectionEnd); }
        }
      };
      control.addEventListener(control.dataset.phdemo === 'q' ? 'input' : 'change', update);
    });
    const reset = host.querySelector('[data-phdemo-reset]');
    if (reset) reset.onclick = () => {
      Object.assign(DEMO_FILTER, { range: 'year', from: '', to: '', q: '', vendor: '', item: '', category: '', branch: '', store: '', status: '' });
      drawDemoSection(host, id);
    };
    const exportButton = host.querySelector('[data-phdemo-export]');
    if (exportButton) exportButton.onclick = () => {
      const tables = Array.from(host.querySelectorAll('table.btx'));
      const lines = ['"DEMO DATA - SAMPLE REPORT"'];
      tables.forEach((table, i) => {
        if (i) lines.push('');
        lines.push('"' + (table.closest('.card').querySelector('h2').textContent || '').replace(/"/g, '""') + '"');
        Array.from(table.rows).forEach(tr => lines.push(Array.from(tr.cells).map(cell =>
          '"' + cell.textContent.trim().replace(/"/g, '""') + '"').join(',')));
      });
      const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'pharmacy-' + id + '-demo.csv'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    host.querySelectorAll('[data-phdemo-card]').forEach(kpi => { kpi.onclick = () => {
      const key = kpi.dataset.phdemoCard, title = kpi.querySelector('span').textContent;
      let rows, headers;
      if (id === 'phgr') {
        if (key === 'grn-returns') {
          rows = purchaseReturns;
          headers = ['Return Number', 'Date', 'Vendor', 'Branch', 'Store', 'Items', 'Return Amount'];
          rows = rows.map(row => [row.no, dlf(row.date), q(row.vendor), row.branch, row.store, N(row.items), RSD(row.amount)]);
        } else {
          rows = key === 'vendors' ? selectedVendors : key === 'grn-all'
            ? grns : grns.filter(row => row.status === key.slice(4));
          headers = key === 'vendors'
            ? ['Vendor', 'Purchase', 'Paid', 'Outstanding', 'Last Purchase', 'GRNs']
            : ['GRN Number', 'Date', 'Vendor', 'Invoice', 'Store', 'Amount', 'Received Qty', 'Status'];
          rows = rows.map(row => key === 'vendors'
            ? [q(row.name), RSD(row.purchase), RSD(row.paid), RSD(row.outstanding), dlf(row.last), N(row.grns)]
            : [row.no, dlf(row.date), q(row.vendor), row.invoice, row.store, RSD(row.amount), N(row.qty), DEMO_STATUS(row.status)]);
        }
      } else if (id === 'phst') {
        rows = key === 'transfers' ? data.transfers.filter(row => row.date >= from && row.date <= to &&
          (!DEMO_FILTER.branch || row.item.branch === DEMO_FILTER.branch) &&
          (!DEMO_FILTER.store || row.from === DEMO_FILTER.store || row.to === DEMO_FILTER.store) &&
          (!DEMO_FILTER.item || row.item.name === DEMO_FILTER.item) &&
          (!DEMO_FILTER.category || row.item.category === DEMO_FILTER.category) &&
          qmatch(row.item.name + ' ' + row.item.code)) : key === 'low-stock' || key === 'out-of-stock'
          ? data.stockAlerts.filter(row => itemFilter(row) && (key === 'low-stock' ? row.status === 'Low stock' : row.status === 'Out of stock'))
          : key === 'expired' || key === 'near-expiry'
            ? data.batches.filter(row => itemFilter(row) && (key === 'expired' ? row.expiry < data.asOf : row.expiry >= data.asOf && row.expiry <= addDays(data.asOf, 90)))
            : key === 'departments' ? data.departmentConsumption
              : stock;
        if (key === 'departments') {
          headers = ['Department', 'Items Issued', 'Consumption Value'];
          rows = rows.map(row => [row.department, N(row.items), RSD(row.amount)]);
        } else if (['opening-stock', 'received-stock', 'dispensed', 'stock-returns', 'closing-stock'].indexOf(key) >= 0) {
          const movement = {
            'opening-stock': ['Opening Stock', 'opening', 'openingValue'],
            'received-stock': ['Received Quantity', 'received', 'receivedValue'],
            dispensed: ['Issued Quantity', 'issued', 'issuedValue'],
            'stock-returns': ['Return', '', 'returnValue'],
            'closing-stock': ['Closing Stock', 'closing', 'stockValue']
          }[key];
          headers = ['Item', 'Code', 'Branch', 'Store', movement[1] ? movement[0] : 'Quantity', movement[0] + ' Value'];
          rows = stock.map(row => [q(row.name), row.code, row.branch, row.store, movement[1] ? N(row[movement[1]]) : '—', RSD(row[movement[2]])]);
        } else {
          headers = key === 'transfers' ? ['Transfer No.', 'Item', 'From Store', 'To Store', 'Quantity']
            : ['Item', 'Code', 'Branch', 'Store', 'Batch', 'Available', 'Status'];
          rows = rows.map(row => key === 'transfers'
            ? [row.no, q(row.item.name), row.from, row.to, N(row.qty)]
            : [q(row.name), row.code, row.branch, row.store, row.batch, N(row.closing),
              DEMO_STATUS(key === 'expired' || row.status === 'Out of stock' ? 'Rejected' : key === 'near-expiry' || key === 'low-stock' ? 'Pending' : 'Approved')]);
        }
      } else {
        rows = key === 'fast' ? items.filter(row => row.movement === 'Fast-moving')
          : key === 'slow' ? items.filter(row => row.movement === 'Slow-moving')
            : key === 'item-alerts' ? items.filter(row => row.status === 'Reorder' || row.status === 'Near expiry')
              : items.slice().sort((a, b) => key === 'top-revenue' ? b.revenue - a.revenue : b.sold - a.sold).slice(0, 10);
        headers = ['Item', 'Code', 'Category', 'Quantity Sold', 'Revenue', 'Current Stock', 'Movement'];
        rows = rows.map(row => [q(row.name), row.code, q(row.category), N(row.sold), RSD(row.revenue), N(row.closing), row.movement]);
      }
      drawer(`<h2 style="margin:0 0 4px">${q(title)}${DEMO_BADGE}</h2><p class="note">${N(rows.length)} sample records</p>` + tbl(headers, rows));
    }; });
    tips(host);
  }

  function draw(id) {
    const host = document.getElementById(ROOT[id]); if (!host) return;
    if (id === 'phgr' || id === 'phst' || id === 'phcs' || id === 'phit') { drawDemoSection(host, id); return; }
    if (!RT.store) return;
    try {
      const ss = snaps(); if (!ss.length) { host.innerHTML = card('No management report loaded', '<p class="note" style="margin:0">Pharmacy sales come from the management dashboard report.</p>'); return; }
      const P = period(ss), last = ss[ss.length - 1], k = last.data.kpi, asOf = last.asOf; let html = '';
      if (id === 'phov') {
        const demo = pharmacyDemoData();
        const demoStoreByType = { OP: 'OP Pharmacy', IP: 'IP Pharmacy', Central: 'Central Store' };
        const movementRows = demo.performance.filter(item =>
          (!PH.branch || item.branch === PH.branch) &&
          (!PH.type || item.store === demoStoreByType[PH.type]));
        const fastItems = movementRows.filter(item => item.movement === 'Fast-moving').sort((a, b) => b.sold - a.sold).slice(0, 3);
        const slowItems = movementRows.filter(item => item.movement === 'Slow-moving').sort((a, b) => a.sold - b.sold).slice(0, 3);
        const movementTable = rows => rows.length
          ? tbl(['Item', 'Category', 'Quantity issued'], rows.map(item => [q(item.name), q(item.category), N(item.sold)]))
          : '<p class="note" style="margin:0">No demo movement rows match the selected branch and store.</p>';
        const movementNote = 'Generated demo stock-ledger quantities; branch and store filters apply. Reporting-period filters do not apply to this sample.';
        const sp = regSpan(), rr = sp ? regFilter(P.from < sp[0] ? sp[0] : P.from, P.to > sp[1] ? sp[1] : P.to) : [], RG = regSummary(rr), covered = sp && P.from <= sp[1] && P.to >= sp[0];
        const all = pharmRows(last).filter(ok), opM = (k.opPharmMargin || {}).mtd || 0;
        html = filt(ss) + scope() + seg() + `<p class="note" style="margin:8px 2px 0"><b>Period:</b> ${P.label}. As on ${asOf}. Inventory and GRN metrics are ${DEMO_BADGE}.</p>
        <div class="grid2" style="margin-top:0">${card('Fast-moving items ' + DEMO_BADGE, movementTable(fastItems), movementNote)}${card('Slow-moving items ' + DEMO_BADGE, movementTable(slowItems), movementNote)}</div>
        <div class="mkkpis" style="margin-top:10px">${kk('Total current stock quantity', N(sum(demo.stockItems, 'closing')), 'DEMO DATA · units on hand')}${kk('Total stock value', RSD(demo.totals.closingStock), 'DEMO DATA · sample stock ledger')}${kk('Total pharmacy sales', RS(P.value), P.cmp != null ? pnt(P.pct) + ' vs ' + P.cmpLabel + ' (' + RS(P.cmp) + ')' : 'no comparison period on file', '#0F766E', 'sales')}${kk('Total GRN generated', N(demo.grns.length), 'DEMO DATA · sample register')}</div>
        <div class="mkkpis" style="margin-top:12px">${kk('Total GRN value', RSD(demo.totals.grnValue), 'DEMO DATA · sample register')}${kk('Total returns', covered ? RS(RG.ret) : '—', covered ? N(RG.retN) + ' OP pharmacy returns · ' + reg() : 'outside the bill register period. ' + reg(), '#B45309', 'returns')}${kk('Closing / available stock', RSD(demo.totals.closingStock), 'DEMO DATA · sample stock ledger')}${kk('Active items', N(DEMO_ITEMS.length), 'DEMO DATA · sample item master')}</div>
        <div class="mkkpis" style="margin-top:12px">${kk('OP pharmacy sales', RS((k.opPharm || {}).mtd), 'this month to date · last year ' + RS((k.opPharm || {}).lymtd), '', 'sales')}${kk('OP pharmacy gross margin', opM.toFixed(1) + '%', 'reported month to date · last month ' + ((k.opPharmMargin || {}).pmt || 0).toFixed(1) + '%', '#047857', 'margin')}${kk('Bills', covered ? N(RG.bills) : '—', covered ? 'OP pharmacy bills · ' + reg() : 'outside the bill register', '', 'bills')}${kk('Average bill value', covered ? '₹' + N(RG.avg) : '—', 'sales bills only')}${kk('Net sales (OP bills)', covered ? RS(RG.net) : '—', 'after returns and refunds')}</div>
        ${card('Day-wise pharmacy sales', stack(P.dly.filter(x => x.d >= addDays(asOf, -29))), 'Last 30 days on file, by store type. Source: management report.')}
        ${card('Comparison with previous periods', tbl(['Period', 'Pharmacy sales', 'Compared with', 'Change'], [['Today', RS(sum(P.rows, 'today')), 'Yesterday ' + RS(sum(P.rows, 'yest')), pnt(pc(sum(P.rows, 'today'), sum(P.rows, 'yest')))], ['This month to date', RS(sum(P.rows, 'mtd')), 'Same period last year ' + RS(sum(P.rows, 'lymtd')), pnt(pc(sum(P.rows, 'mtd'), sum(P.rows, 'lymtd')))], ['Last month (full)', RS(sum(P.rows, 'pmt')), 'Month before ' + RS(sum(P.rows, 'bpm')), pnt(pc(sum(P.rows, 'pmt'), sum(P.rows, 'bpm')))], ['This year to date', RS(sum(P.rows, 'ytd')), 'Same period last year ' + RS(sum(P.rows, 'lyytd')), pnt(pc(sum(P.rows, 'ytd'), sum(P.rows, 'lyytd')))]]))}
        ${card('Pharmacy sales by store', tbl(['Store', 'Branch', 'Today', 'This month', 'Last month', 'Year to date', 'vs last year'], all.slice().sort((a, b) => b.ytd - a.ytd).map(r => [r.name, r.branch, N(r.today), N(r.mtd), N(r.pmt), '<b>' + N(r.ytd) + '</b>', pnt(pc(r.ytd, r.lyytd))])), 'Click a store type or branch in the filters to narrow the list.')}
        ${recon(ss)}${readiness()}`;
      }
      if (id === 'phsa') {
        const demo = pharmacyDemoData();
        const asY = asOf.slice(0, 4), months = [...new Set(ss.map(s => s.asOf.slice(0, 7)))].sort(), lvl = PH.level;
        const trail = `<p class="note" style="margin:6px 2px 10px"><button type="button" class="btn ghost sm" data-phl="year">Year ${asY}</button> ${lvl !== 'year' ? '› <button type="button" class="btn ghost sm" data-phl="month">Months</button>' : ''} ${lvl === 'day' ? '› <b>' + q(PH.month) + ' by day</b>' : ''}</p>`;
        const sp = regSpan(), rr = sp ? regFilter(P.from < sp[0] ? sp[0] : P.from, P.to > sp[1] ? sp[1] : P.to) : [], RG = regSummary(rr), covered = sp && P.from <= sp[1] && P.to >= sp[0];
        html = filt(ss, { tx: true }) + scope() + seg() + `<p class="note" style="margin:8px 2px 0"><b>Period:</b> ${P.label}.</p>
        <div class="mkkpis" style="margin-top:10px">${kk('Total sales amount', RS(P.value), P.cmp != null ? pnt(P.pct) + ' vs ' + P.cmpLabel : 'no comparison on file', '#0F766E')}${kk('Number of bills', covered ? N(RG.bills) : '—', covered ? 'OP pharmacy, ' + reg() : 'outside the bill register')}${kk('Total items sold', N(demo.performance.reduce((total, item) => total + item.sold, 0)), DEMO_BADGE + ' sample item lines')}${kk('Average bill value', covered ? '₹' + N(RG.avg) : '—', 'sales bills only')}${kk('Sales returns', covered ? RS(RG.ret) : '—', covered ? N(RG.retN) + ' returns · ' + N(RG.refN) + ' refunds' : '', '#B45309')}${kk('Net sales', covered ? RS(RG.net) : RS(P.value), covered ? 'OP bills after returns' : 'management report figure')}</div>
        ${card('Day-wise sales trend', stack(P.dly.filter(x => x.d >= P.from && x.d <= P.to).length > 1 ? P.dly.filter(x => x.d >= P.from && x.d <= P.to) : P.dly.slice(-30)), 'Shows the selected period, or the last 30 days when the period is a single day.')}
        ${card('Year, month and day drill-down', trail + (lvl === 'year' ? tbl(['Year', 'Sales (to date)', 'Last year, same period', 'Change', 'Open'], [[asY + ' (year to date)', '<b>' + RS(sum(P.rows, 'ytd')) + '</b>', RS(sum(P.rows, 'lyytd')), pnt(pc(sum(P.rows, 'ytd'), sum(P.rows, 'lyytd'))), '<button type="button" class="btn ghost sm" data-phl="month">Months</button>']]) : '') + (lvl === 'month' ? tbl(['Month', 'Sales', 'Compared with', 'Change', 'Open'], [...months.slice().reverse().map(m => { const cur = m === asOf.slice(0, 7), d = daily(ss).filter(x => x.d.slice(0, 7) === m).filter(x => true), tot = cur ? sum(P.rows, 'mtd') : (m === addDays(asOf.slice(0, 8) + '01', -1).slice(0, 7) ? sum(P.rows, 'pmt') : null);
          return [m + (cur ? ' (to date)' : ''), tot != null ? '<b>' + RS(tot) + '</b>' : RS(d.reduce((a, x) => a + x.total, 0)) + ' <span class="note">(days on file)</span>', cur ? 'Same period last year ' + RS(sum(P.rows, 'lymtd')) : 'Month before ' + RS(sum(P.rows, 'bpm')), cur ? pnt(pc(sum(P.rows, 'mtd'), sum(P.rows, 'lymtd'))) : pnt(pc(sum(P.rows, 'pmt'), sum(P.rows, 'bpm'))), `<button type="button" class="btn ghost sm" data-phm="${m}">Days</button>`]; })]) : '') + (lvl === 'day' ? tbl(['Date', 'Sales', 'Change on previous day', 'OP', 'IP', 'OT', 'Central'], P.dly.filter(x => x.d.slice(0, 7) === PH.month).slice().reverse().map((x, i, a) => { const pv = a[i + 1]; return [dlf(x.d) + ' ' + new Date(x.d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short' }), '<b>' + RS(x.total) + '</b>', pv ? pnt(pc(x.total, pv.total)) : '', N(x.by.OP), N(x.by.IP), N(x.by.OT), N(x.by.Central)]; })) : ''), 'Daily detail exists only for the days with a daily management report. Earlier months are available as monthly totals.')}`;
      }
      if (id === 'phbr') {
        const demo = pharmacyDemoData();
        const brs = {}; P.rows.length; pharmRows(last).filter(r => !PH.type || r.type === PH.type).forEach(r => { const b = brs[r.branch] = brs[r.branch] || { b: r.branch, today: 0, mtd: 0, pmt: 0, ytd: 0, lyytd: 0, lymtd: 0, st: [] }; b.today += r.today; b.mtd += r.mtd; b.pmt += r.pmt; b.ytd += r.ytd; b.lyytd += r.lyytd; b.lymtd += r.lymtd; b.st.push(r); });
        const sp = regSpan(), dayN = +asOf.slice(8), rr = sp ? regRows().filter(r => (!PH.tx || regKind(r) === PH.tx)) : [], by = {}; rr.forEach(r => { const b = tc(r.loc); (by[b] = by[b] || []).push(r); });
        const list = Object.values(brs).sort((a, b) => b.mtd - a.mtd).filter(b => !PH.branch || b.b === PH.branch), tot = sum(list, 'mtd') || 1, mx = Math.max(...list.map(b => Math.max(b.mtd, b.pmt)), 1);
        const W = 860, H = 240, PL = 56, PB = 46, PT = 12, bw = (W - PL - 10) / Math.max(list.length, 1), y = v => PT + (H - PT - PB) * (1 - v / (mx * 1.1)); let g = ''; for (let i = 0; i <= 4; i++) { const v = mx * 1.1 * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${C(v)}</text>`; }
        list.forEach((b, i) => { const x = PL + i * bw + bw * .12; [[b.pmt, '#BFE9E4', 'Last month'], [b.mtd, '#0D9488', 'This month to date']].forEach(([v, c, t], j) => { g += `<rect class="hitbar" x="${x + j * bw * .38}" y="${y(v)}" width="${bw * .34}" height="${Math.max(1, H - PB - y(v))}" rx="2" fill="${c}" data-tip="${q('<span class="t">' + b.b + '</span>' + t + ' ' + RS(v))}"/>`; }); g += `<text x="${x + bw * .36}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#475569" font-family="Inter">${q(b.b.slice(0, 11))}</text>`; });
        const regOnly = Object.keys(by).filter(n => !brs[n]);
        html = filt(ss, { tx: true }) + scope() + `<div class="mkkpis">${kk('Branches with a pharmacy', N(list.length), 'from the management report')}${kk('Pharmacy sales this month', RS(sum(list, 'mtd')), pnt(pc(sum(list, 'mtd'), sum(list, 'lymtd'))) + ' vs same period last year')}${kk('Average sales per day', RS(sum(list, 'mtd') / (dayN || 1)), 'month to date, ' + dayN + ' days')}${kk('Year to date', RS(sum(list, 'ytd')), pnt(pc(sum(list, 'ytd'), sum(list, 'lyytd'))) + ' vs last year')}${kk('Current stock and GRN by branch', RSD(demo.totals.closingStock), DEMO_BADGE + ' sample inventory by branch')}</div>
        ${card('Branch comparison', `<svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend"><span><i class="sw" style="background:#BFE9E4"></i>Last month</span><span><i class="sw" style="background:#0D9488"></i>This month to date</span></div>`, 'Last month is a full month, this month is part-way.')}
        ${card('Branch-wise pharmacy report', `<p class="note">Stock and GRN columns contain separate ${DEMO_BADGE} sample inventory figures; sales and bills remain from the management report.</p>` + `<div class="lgscroll"><table><thead><tr><th class="l">Branch</th><th>Sales this month</th><th>Share</th><th>Avg per day</th><th>Last month</th><th>Year to date</th><th>vs last year</th><th>OP bills</th><th>Returns</th><th>Current stock (demo)</th><th>Stock value (demo)</th><th>GRN qty / value (demo)</th><th>Closing stock (demo)</th></tr></thead><tbody>${list.map((b, branchIndex) => { const rg = regSummary(by[b.b.toUpperCase().replace(/ /g, ' ')] || by[b.b] || []), branchName = DEMO_BRANCHES.indexOf(b.b) >= 0 ? b.b : DEMO_BRANCHES[branchIndex % DEMO_BRANCHES.length], branchStock = demo.stockItems.filter(row => row.branch === branchName), branchGrns = demo.grns.filter(row => row.branch === branchName); const stockQty = branchStock.reduce((total, row) => total + row.closing, 0), stockVal = branchStock.reduce((total, row) => total + row.stockValue, 0), grnQty = branchGrns.reduce((total, row) => total + row.qty, 0), grnVal = branchGrns.reduce((total, row) => total + row.amount, 0); return `<tr class="brrow" data-phb="${q(b.b)}"><td class="l"><b>${q(b.b)}</b></td><td><b>${N(b.mtd)}</b></td><td>${(100 * b.mtd / tot).toFixed(1)}%<span class="bar" style="width:${Math.max(3, 100 * b.mtd / (list[0].mtd || 1))}%"></span></td><td>${N(b.mtd / (dayN || 1))}</td><td>${N(b.pmt)}</td><td>${N(b.ytd)}</td><td>${pnt(pc(b.ytd, b.lyytd))}</td><td>${rg.bills ? N(rg.bills) : '—'}</td><td>${rg.ret ? N(rg.ret) : '—'}</td><td>${N(stockQty)}</td><td>${RSD(stockVal)}</td><td>${N(grnQty)} / ${RSD(grnVal)}</td><td>${RSD(stockVal)}</td></tr>`; }).join('')}</tbody></table></div>`, '')}
        ${regOnly.length ? card('Branches in the bill register only', tbl(['Branch', 'OP pharmacy bills', 'Net sales'], regOnly.map(n => { const g2 = regSummary(by[n]); return [n, N(g2.bills), RS(g2.net)]; })), 'These branches have OP pharmacy bills but no separate pharmacy line in the management report. ' + reg() + '.') : ''}`;
        host.__branches = brs; host.__by = by;
      }
      host.innerHTML = html;
      host.querySelectorAll('[data-ph]').forEach(s2 => { s2.onchange = () => { PH[s2.dataset.ph] = s2.value; draw(id); }; });
      host.querySelectorAll('[data-phr]').forEach(b => { b.onclick = () => { PH.range = b.dataset.phr; if (PH.range === 'custom' && !PH.from) { PH.to = asOf; PH.from = addDays(asOf, -6); } draw(id); }; });
      host.querySelectorAll('[data-phl]').forEach(b => { b.onclick = () => { PH.level = b.dataset.phl; draw(id); }; });
      host.querySelectorAll('[data-phm]').forEach(b => { b.onclick = () => { PH.month = b.dataset.phm; PH.level = 'day'; draw(id); }; });
      host.querySelectorAll('[data-phb]').forEach(r => { r.onclick = () => branchDrawer(r.dataset.phb, host, ss); });
      host.querySelectorAll('[data-phgo]').forEach(c => { c.onclick = () => kpiDrawer(c.dataset.phgo, P, ss, k); });
      const cv = host.querySelector('#phcsv'); if (cv) cv.onclick = () => { const b = document.getElementById('hcsv'); if (b) b.click(); };
      tips(host);
    } catch (e) { console.error(e); host.innerHTML = '<div class="card"><h2>This view could not be drawn</h2></div>'; }
  }
  const intro = t => `<div class="controls"><b style="font-size:14px">${t}</b><span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>`;
  function recon(ss) {
    const sp = regSpan(); if (!sp) return ''; const rows = [], inM = (m) => regRows().filter(r => r.bdate.slice(0, 7) === m);
    const months = [...new Set(regRows().map(r => r.bdate.slice(0, 7)))].sort(), last = ss[ss.length - 1];
    months.forEach(m => { const rg = sum(inM(m), 'net'), cover = [...new Set(inM(m).map(r => r.bdate))].sort(), a = cover[0], b = cover[cover.length - 1];
      const dl2 = daily(ss.filter(s => s.asOf >= a && s.asOf <= b)); let mg = dl2.reduce((x, y) => x + (y.opk || 0), 0), note = 'sum of daily management figures';
      if (m === addDays(last.asOf.slice(0, 8) + '01', -1).slice(0, 7) && a === m + '-01') { mg = (last.data.kpi.opPharm || {}).pmt; note = 'management report month total'; }
      rows.push([m + ' (' + dl(a) + ' to ' + dl(b) + ')', RS(rg), RS(mg), N(rg - mg), pnt(pc(rg, mg)), note]); });
    return card('Reconciliation: bill register against the management report (OP pharmacy)', tbl(['Period', 'Bill register net', 'Management report', 'Difference', 'Difference %', 'Management figure'], rows), 'Both come from the Presco billing data and should agree. Small differences are bills posted on a different day. Stock and GRN figures elsewhere are separate demo samples, not live billing records.');
  }
  function readiness() {
    const R = (a, b, c, s) => [a, b, `<span class="pf-v ${s === 'Available' ? 'ok' : s === 'Derived' || s === 'Demo data' ? 'ok2' : s === 'Not included' ? 'nv' : 'wl'}">${s}</span>`, c];
    return card('Data readiness', tbl(['Metric', 'Source', 'Status', 'Detail'], [R('Total pharmacy sales', 'Management report, pharmacy store lines', 'by store, branch and day', 'Available'), R('Number of bills, average bill value', 'Bill register, OP pharmacy bills', 'OP pharmacy only, ' + reg(), 'Available'), R('Sales returns, refunds, net sales', 'Bill register', 'OP pharmacy returns and refunds', 'Available'), R('Gross margin', 'Management report', 'reported for OP pharmacy; IP margin is reported as 0', 'Available'), R('Cost of goods (estimate)', 'Management report margin', 'No separate cost-of-goods figure is included in this report.', 'Derived'), R('Items sold, item-wise sales', 'Demo item-performance dataset', '20 sample medicine records', 'Demo data'), R('Current stock, stock value, closing stock', 'Demo stock ledger', 'sample quantities, rates and values', 'Demo data'), R('GRN, vendors, purchase returns', 'Demo GRN and vendor register', 'sample purchase and payment records', 'Demo data'), R('Expiry, low stock, transfers, adjustments', 'Demo stock ledger and batches', 'sample alerts and movement records', 'Demo data'), R('Payment type', 'Not included', 'Outside the scope of the pharmacy demo', 'Not included')]));
  }
  function kpiDrawer(kind, P, ss, k) {
    const sp = regSpan(); let h = '';
    if (kind === 'sales') h = `<h2 style="margin:0 0 4px">Pharmacy sales by store</h2><p class="note">${P.label}${PH.branch ? ' · ' + q(PH.branch) : ''}</p>` + tbl(['Store', 'Today', 'This month', 'Year to date'], P.rows.slice().sort((a, b) => b.ytd - a.ytd).map(r => [r.name, N(r.today), N(r.mtd), N(r.ytd)]));
    if (kind === 'margin') h = `<h2 style="margin:0 0 4px">OP pharmacy gross margin</h2><p class="note">Reported by the management report each day.</p>` + tbl(['Date', 'Margin %', 'OP pharmacy sales'], daily(ss).slice().reverse().slice(0, 30).map(x => [dlf(x.d), (x.margin || 0).toFixed(1) + '%', N(x.opk)]));
    if (kind === 'bills' || kind === 'returns') { const from = sp ? (P.from < sp[0] ? sp[0] : P.from) : '', to = sp ? (P.to > sp[1] ? sp[1] : P.to) : '', rr = sp ? regFilter(from, to).filter(r => kind === 'bills' ? regKind(r) === 'Bill' : regKind(r) !== 'Bill') : [];
      h = `<h2 style="margin:0 0 4px">${kind === 'bills' ? 'OP pharmacy bills' : 'OP pharmacy returns and refunds'}</h2><p class="note">${N(rr.length)} records${rr.length > 200 ? ', latest 200 shown' : ''} · ${reg()}</p>` + tbl(['Date', 'Bill', 'UHID', 'Branch', 'Type', 'Amount'], rr.sort((a, b) => a.bdate < b.bdate ? 1 : -1).slice(0, 200).map(r => [r.bdate, q(r.bill), q(r.umr), tc(r.loc), regKind(r), N(r.net)])); }
    drawer(h);
  }
  function branchDrawer(name, host, ss) {
    const b = (host.__branches || {})[name], by = host.__by || {}, rr = (by[name] || by[name.toUpperCase()] || []).filter(r => regKind(r) === 'Bill').sort((a, b2) => a.bdate < b2.bdate ? 1 : -1);
    if (!b) return; const dly = daily(ss).length;
    drawer(`<h2 style="margin:0 0 4px">${q(name)} pharmacy</h2><p class="note">As on ${ss[ss.length - 1].asOf}</p>` + tbl(['Store', 'Today', 'This month', 'Last month', 'Year to date', 'vs last year'], b.st.map(r => [r.name, N(r.today), N(r.mtd), N(r.pmt), N(r.ytd), pnt(pc(r.ytd, r.lyytd))]))
      + (rr.length ? `<h3 style="margin:18px 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#64748B">Latest OP pharmacy bills</h3>` + tbl(['Date', 'Bill', 'UHID', 'Amount'], rr.slice(0, 40).map(r => [r.bdate, q(r.bill), q(r.umr), N(r.net)])) : ''));
  }
  const renderAll = () => Object.keys(ROOT).forEach(draw);
  const prev = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => { if (typeof prev === 'function') prev(payload); RT = payload || RT; renderAll(); };
  document.addEventListener('click', e => { const b = e.target.closest('button[role="tab"]'); if (b && TABS[b.id] && RT.store) setTimeout(() => draw(TABS[b.id]), 0); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const d = document.getElementById('phDrawer'); if (d) d.innerHTML = ''; } });
})();

/* =====================================================================
   PHARMACY DEMO MODULES (DEMO DATA ONLY)
   1. Purchase order tracking   2. Branch-wise item performance comparison
   Everything here is generated from one seeded demo dataset so the figures stay the same on every reload.
   It is NOT hospital data and never touches the real pharmacy figures in the other Pharmacy tabs.
   ===================================================================== */
(function () {
  'use strict';
  let RT = { store: null };
  const ROOT = { phpo: 'phpoDashboard', phbi: 'phbiDashboard' }, TABS = { 't-phpo': 'phpo', 't-phbi': 'phbi' };
  const N = n => Math.round(n || 0).toLocaleString('en-IN');
  const C = n => { const a = Math.abs(n || 0); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : N(n); };
  const RS = n => '₹' + N(n), RC = n => '₹' + C(n), q = t => String(t == null ? '' : t).replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const diff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
  const dlf = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const dl = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const mulberry = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const BR = ['Boduppal', 'ECIL', 'Kompally', 'Lakdikapul', 'LB Nagar', 'Main / unassigned', 'Miyapur', 'Rajahmundry', 'Vijayawada'];
  const DEMO = '<span class="pf-v wl" style="margin-left:8px">DEMO DATA</span>';
  const banner = t => `<div class="mkdemo"><span><b>DEMO DATA.</b> ${t} These are generated sample figures for demonstration, not hospital records. The real pharmacy figures are in the other Pharmacy tabs.</span></div>`;
  const kk = (l, v, n, go, tone) => `<div class="mkk"${go ? ` data-go="${go}" title="Open the records" style="cursor:pointer"` : ''}><span>${l}</span><b${tone ? ` style="color:${tone}"` : ''}>${v}</b><small>${n || '&nbsp;'}</small></div>`;
  const card = (t, body, note) => `<div class="card" style="margin-top:16px"><h2>${t}${DEMO}</h2>${note ? `<p class="note">${note}</p>` : ''}${body}</div>`;
  const tbl = (head, rows, cls) => `<div style="overflow-x:auto"><table class="btx"><thead><tr>${head.map((h, i) => `<th${i === 0 ? ' class="l"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i === 0 ? ' class="l"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const opt = (S, l, k, vals, all) => `<div class="field"><label>${l}</label><select data-s="${k}"><option value="">${all}</option>${vals.map(v => `<option value="${q(v)}"${S[k] === v ? ' selected' : ''}>${q(v)}</option>`).join('')}</select></div>`;
  const tips = host => { if (host.__t) return; host.__t = true; const el = () => document.getElementById('tip');
    host.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'), x = el(); if (!x) return; if (!t) { x.classList.remove('on'); return; } x.innerHTML = t.dataset.tip; x.classList.add('on'); x.style.left = Math.min(e.clientX + 14, window.innerWidth - 290) + 'px'; x.style.top = (e.clientY + 16) + 'px'; });
    host.addEventListener('mouseleave', () => { const x = el(); if (x) x.classList.remove('on'); }); };
  const drawer = html => { let d = document.getElementById('pdDrawer'); if (!d) { d = document.createElement('div'); d.id = 'pdDrawer'; document.body.appendChild(d); }
    d.innerHTML = html ? `<div class="mkdrawer-bg" data-c></div><aside class="mkdrawer" style="width:min(1000px,100vw)"><button type="button" class="mkx" data-c aria-label="Close">&times;</button>${html}</aside>` : ''; d.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => { d.innerHTML = ''; }; }); };
  const bars = (items, fmt, color) => { const W = 860, H = 220, PL = 58, PB = 36, PT = 12, mx = Math.max(...items.map(i => i.v), 1) * 1.15, bw = (W - PL - 10) / Math.max(items.length, 1), y = v => PT + (H - PT - PB) * (1 - v / mx);
    let g = ''; for (let i = 0; i <= 4; i++) { const v = mx * i / 4; g += `<line x1="${PL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#E2E8F0"/><text x="${PL - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#64748B" font-family="Inter">${fmt(v)}</text>`; }
    items.forEach((it, i) => { const x = PL + i * bw + bw * .18; g += `<rect class="hitbar" x="${x}" y="${y(it.v)}" width="${bw * .64}" height="${Math.max(1, H - PB - y(it.v))}" rx="3" fill="${it.c || color || '#14B8A6'}" data-tip="${q('<span class="t">' + it.l + '</span>' + (it.tip || fmt(it.v)))}"/><text x="${x + bw * .32}" y="${H - PB + 16}" text-anchor="middle" font-size="10.5" fill="#475569" font-family="Inter">${q(String(it.l).slice(0, 14))}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}">${g}</svg>`; };

  /* ================= DEMO DATA: PURCHASE ORDERS ================= */
  const asOfDate = () => { const s = ((RT.store && RT.store.snapshots) || []).map(x => x.asOf).sort().pop(); return s || new Date().toISOString().slice(0, 10); };
  let POD = null;
  function poData() {
    const asOf = asOfDate(); if (POD && POD.asOf === asOf) return POD; const R = mulberry(7731), pick = a => a[Math.floor(R() * a.length)], between = (a, b) => a + Math.floor(R() * (b - a + 1));
    const vendors = ['Sun Pharma Distributors', 'Cipla Healthcare Supplies', 'Reddy Medico Traders', 'Lupin Wholesale', 'Zydus Lifescience Agency', 'Mankind Pharma Depot', 'Abbott India Distribution', 'Torrent Medicare', 'Alkem Laboratories Supply', 'Glenmark Pharma Traders', 'Medline Surgicals', 'Apollo Pharma Wholesale'];
    const approvers = ['R. Mehta', 'S. Iyer', 'K. Patel', 'A. Shah', 'N. Rao'], stores = ['Central Store', 'OP Pharmacy', 'IP Pharmacy'];
    const plan = [['Draft', 15, 0, 5], ['Pending approval', 35, 0, 14], ['Rejected', 15, 5, 100], ['Cancelled', 10, 5, 100], ['Approved - awaiting delivery', 30, 3, 30], ['Partially received', 25, 8, 45], ['Completed', 190, 20, 118]];
    let list = []; plan.forEach(p => { for (let i = 0; i < p[1]; i++) list.push({ status: p[0], ago: between(p[2], p[3]) }); });
    list.forEach(o => { o.vendor = pick(vendors); o.branch = pick(BR); o.store = pick(stores); o.items = between(3, 24); o.raw = 8000 + R() * 38000; });
    const scale = (grp, target) => { const s = grp.reduce((a, o) => a + o.raw, 0); let tot = 0; grp.forEach(o => { o.amount = Math.max(1000, Math.round(o.raw * target / s / 10) * 10); tot += o.amount; }); grp[0].amount += target - tot; };
    scale(list.filter(o => o.status === 'Pending approval'), 575000); scale(list.filter(o => o.status !== 'Pending approval'), 6250000 - 575000);
    list.sort((a, b) => b.ago - a.ago); const stat = { Draft: 'Draft', 'Pending approval': 'Pending approval' };
    list.forEach((o, i) => { o.no = 'PO-2026-' + String(i + 1).padStart(4, '0'); o.date = addDays(asOf, -o.ago);
      const approved = ['Approved - awaiting delivery', 'Partially received', 'Completed', 'Rejected'].includes(o.status);
      o.approvedBy = approved ? pick(approvers) : ''; o.approvalDate = approved ? addDays(o.date, between(0, 4)) : '';
      if (o.approvalDate > asOf) o.approvalDate = asOf;
      o.expected = addDays(o.approvalDate || o.date, between(3, 10)); o.qty = o.items * between(20, 160);
      o.received = o.status === 'Completed' ? o.amount : o.status === 'Partially received' ? Math.round(o.amount * (0.25 + R() * 0.55) / 10) * 10 : 0;
      o.qtyRec = Math.round(o.qty * o.received / o.amount); o.grns = o.received ? (R() < .15 && o.status === 'Completed' ? 2 : 1) : 0; o.delayed = ['Approved - awaiting delivery', 'Partially received'].includes(o.status) && o.expected < asOf; });
    return POD = { asOf, list, vendors };
  }
  const PS = { branch: '', vendor: '', status: '', from: '', to: '', q: '' };
  const stBadge = s => `<span class="pf-v ${s === 'Completed' ? 'ok' : s === 'Partially received' ? 'ok2' : s === 'Pending approval' || s === 'Draft' ? 'wl' : s === 'Rejected' || s === 'Cancelled' ? 'rn' : 'nv'}">${s}</span>`;
  const poRows = rows => rows.map(o => [`<b>${o.no}</b>`, dlf(o.date), q(o.vendor), o.branch + ' / ' + o.store, N(o.items), RS(o.amount), q(o.approvedBy) || '—', dlf(o.approvalDate), dlf(o.expected), RS(o.received), stBadge(o.status)]);
  const poHead = ['PO number', 'PO date', 'Vendor', 'Branch / store', 'Items', 'PO amount', 'Approved by', 'Approval date', 'Expected delivery', 'Received amount', 'Status'];
  function drawPO(host) {
    const D = poData(), asOf = D.asOf, all = D.list.filter(o => (!PS.branch || o.branch === PS.branch) && (!PS.vendor || o.vendor === PS.vendor) && (!PS.status || o.status === PS.status) && (!PS.from || o.date >= PS.from) && (!PS.to || o.date <= PS.to) && (!PS.q || (o.no + o.vendor).toLowerCase().includes(PS.q.toLowerCase())));
    const by = s => all.filter(o => o.status === s), sum = (a, f) => a.reduce((x, o) => x + o[f], 0), approved = all.filter(o => ['Approved - awaiting delivery', 'Partially received', 'Completed'].includes(o.status)), delayed = all.filter(o => o.delayed), pend = by('Pending approval');
    const pendingDelivery = approved.filter(o => o.status !== 'Completed').reduce((a, o) => a + o.amount - o.received, 0), withGrn = approved.filter(o => o.grns > 0);
    const sets = { all, approved, pend, rej: by('Rejected'), can: by('Cancelled'), part: by('Partially received'), done: by('Completed'), draft: by('Draft'), await: by('Approved - awaiting delivery'), delayed, pd: approved.filter(o => o.status !== 'Completed') };
    const titles = { all: 'All purchase orders', approved: 'Approved purchase orders', pend: 'Pending approval', rej: 'Rejected', can: 'Cancelled', part: 'Partially received', done: 'Fully received / completed', draft: 'Draft', await: 'Approved, awaiting delivery', delayed: 'Delayed purchase orders', pd: 'Purchase orders with pending delivery' };
    host.__sets = sets; host.__titles = titles;
    const vend = {}; all.forEach(o => { const v = vend[o.vendor] = vend[o.vendor] || { v: o.vendor, n: 0, ap: 0, pe: 0, val: 0, rec: 0, qo: 0, qr: 0, days: [], grn: 0, appr: 0 }; v.n++; v.val += o.amount; if (['Approved - awaiting delivery', 'Partially received', 'Completed'].includes(o.status)) { v.ap++; v.appr++; v.rec += o.received; v.qo += o.qty; v.qr += o.qtyRec; if (o.grns) v.grn++; } if (o.status === 'Pending approval') v.pe++; if (o.approvalDate) v.days.push(diff(o.approvalDate, o.date)); });
    const vl = Object.values(vend).sort((a, b) => b.val - a.val), tat = all.filter(o => o.approvalDate).map(o => diff(o.approvalDate, o.date)), avgTat = tat.length ? tat.reduce((a, b) => a + b, 0) / tat.length : 0;
    host.innerHTML = banner('Purchase orders, vendors, approvals and deliveries below are demo figures.') + `<div class="controls">${opt(PS, 'Branch', 'branch', BR, 'All branches')}${opt(PS, 'Vendor', 'vendor', D.vendors, 'All vendors')}${opt(PS, 'Status', 'status', ['Draft', 'Pending approval', 'Rejected', 'Cancelled', 'Approved - awaiting delivery', 'Partially received', 'Completed'], 'All statuses')}<div class="field"><label>PO date from</label><input type="date" data-s="from" value="${q(PS.from)}"></div><div class="field"><label>to</label><input type="date" data-s="to" value="${q(PS.to)}"></div><button type="button" class="btn ghost sm" id="rs">Reset</button><span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" id="csv">Export (Excel / CSV)</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>
    <p class="note" style="margin:6px 2px 0">Showing ${PS.branch || 'all branches'}${PS.vendor ? ', ' + q(PS.vendor) : ''}${PS.from || PS.to ? ', PO dates ' + (PS.from || 'start') + ' to ' + (PS.to || asOf) : ', every PO on file'}. As on ${dlf(asOf)}. Click a card to open its records.</p>
    <div class="mkkpis" style="margin-top:10px">${kk('Total POs generated', N(all.length), 'all statuses', 'all')}${kk('Approved POs', N(approved.length), 'incl. received orders', 'approved', '#047857')}${kk('Pending approval', N(pend.length), RC(sum(pend, 'amount')) + ' waiting', 'pend', '#B45309')}${kk('Rejected POs', N(by('Rejected').length), '', 'rej', '#B91C1C')}${kk('Cancelled POs', N(by('Cancelled').length), '', 'can', '#B91C1C')}</div>
    <div class="mkkpis" style="margin-top:12px">${kk('Partially received POs', N(by('Partially received').length), 'delivery in progress', 'part', '#0369A1')}${kk('Fully received / completed', N(by('Completed').length), 'closed orders', 'done', '#047857')}${kk('Total PO value', RS(sum(all, 'amount')), 'all purchase orders', 'all')}${kk('PO value pending approval', RS(sum(pend, 'amount')), N(pend.length) + ' purchase orders', 'pend', '#B45309')}${kk('Draft POs', N(by('Draft').length), 'not yet submitted', 'draft')}</div>
    <div class="mkkpis" style="margin-top:12px">${kk('Pending delivery value', RS(pendingDelivery), 'approved, not fully received', 'pd', '#B45309')}${kk('Delayed purchase orders', N(delayed.length), 'expected date passed', 'delayed', '#B91C1C')}${kk('PO to GRN conversion', approved.length ? (100 * withGrn.length / approved.length).toFixed(1) + '%' : '—', N(withGrn.length) + ' of ' + N(approved.length) + ' approved POs have a GRN')}${kk('Average approval time', avgTat.toFixed(1) + ' days', 'PO date to approval date')}${kk('Received value', RS(sum(all, 'received')), (100 * sum(all, 'received') / (sum(approved, 'amount') || 1)).toFixed(0) + '% of approved value')}</div>
    ${card('Purchase order status', bars([['Draft', by('Draft').length, '#94A3B8'], ['Pending approval', pend.length, '#F59E0B'], ['Approved, awaiting', by('Approved - awaiting delivery').length, '#38BDF8'], ['Partially received', by('Partially received').length, '#0369A1'], ['Completed', by('Completed').length, '#14B8A6'], ['Rejected', by('Rejected').length, '#F87171'], ['Cancelled', by('Cancelled').length, '#DC2626']].map(s => ({ l: s[0], v: s[1], c: s[2] })), v => N(v) + ' POs'), 'Generated 320, approved 245 = completed + partially received + awaiting delivery. The other 75 are draft, pending approval, rejected or cancelled.')}
    ${card('Pending approval list', tbl(['PO number', 'PO date', 'Age', 'Vendor', 'Branch / store', 'Items', 'PO amount', 'Flag'], pend.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(o => [`<b>${o.no}</b>`, dlf(o.date), diff(asOf, o.date) + ' d', q(o.vendor), o.branch + ' / ' + o.store, N(o.items), RS(o.amount), diff(asOf, o.date) > 5 ? '<span class="pf-v rn">Overdue for approval</span>' : '<span class="pf-v wl">Waiting</span>'])), 'Older than 5 days is flagged. Click the Pending approval card to see every field.')}
    ${card('Delayed purchase orders', delayed.length ? tbl(['PO number', 'Vendor', 'Branch / store', 'Expected delivery', 'Days late', 'PO amount', 'Pending delivery value', 'Status'], delayed.slice().sort((a, b) => a.expected < b.expected ? -1 : 1).map(o => [`<b>${o.no}</b>`, q(o.vendor), o.branch + ' / ' + o.store, dlf(o.expected), '<b class="down">' + diff(asOf, o.expected) + ' d</b>', RS(o.amount), RS(o.amount - o.received), stBadge(o.status)])) : '<p class="note">No delayed purchase orders.</p>')}
    ${card('Vendor-wise PO generation', tbl(['Vendor', 'POs', 'Approved', 'Pending', 'PO value', 'Received value', 'Avg approval time'], vl.map(v => [q(v.v), N(v.n), N(v.ap), N(v.pe), RS(v.val), RS(v.rec), v.days.length ? (v.days.reduce((a, b) => a + b, 0) / v.days.length).toFixed(1) + ' d' : '—'])))}
    ${card('PO-wise approval tracking', tbl(['PO number', 'Vendor', 'PO date', 'Approved by', 'Approval date', 'Time to approve', 'Outcome'], all.filter(o => o.approvalDate).slice().sort((a, b) => a.approvalDate < b.approvalDate ? 1 : -1).slice(0, 25).map(o => [`<b>${o.no}</b>`, q(o.vendor), dlf(o.date), q(o.approvedBy), dlf(o.approvalDate), diff(o.approvalDate, o.date) + ' d', o.status === 'Rejected' ? '<span class="pf-v rn">Rejected</span>' : '<span class="pf-v ok">Approved</span>'])), 'Latest 25 approval decisions.')}
    ${card('PO to GRN conversion tracking', tbl(['Vendor', 'Approved POs', 'With a GRN', 'Fully received', 'Partially received', 'Awaiting delivery', 'Conversion'], vl.map(v => { const a = approved.filter(o => o.vendor === v.v); return [q(v.v), N(a.length), N(a.filter(o => o.grns).length), N(a.filter(o => o.status === 'Completed').length), N(a.filter(o => o.status === 'Partially received').length), N(a.filter(o => !o.grns).length), a.length ? (100 * a.filter(o => o.grns).length / a.length).toFixed(0) + '%' : '—']; })))}
    ${card('Ordered against received quantity', tbl(['Vendor', 'Ordered quantity', 'Received quantity', 'Fill rate', 'Pending quantity', 'Pending delivery value'], vl.map(v => [q(v.v), N(v.qo), N(v.qr), v.qo ? (100 * v.qr / v.qo).toFixed(0) + '%' : '—', N(v.qo - v.qr), RS(approved.filter(o => o.vendor === v.v && o.status !== 'Completed').reduce((a, o) => a + o.amount - o.received, 0))])), 'Approved purchase orders only.')}
    ${card('Detailed purchase orders', `<div class="controls" style="border:0;padding:0;margin:0 0 8px;box-shadow:none"><div class="field"><label>Search</label><input type="search" data-s="q" id="poq" value="${q(PS.q)}" placeholder="PO number or vendor"></div></div><div class="lgscroll"><table><thead><tr>${poHead.map((h, i) => `<th${i < 4 || i === 6 ? ' class="l"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${all.slice().reverse().slice(0, 300).map(o => `<tr><td class="l"><b>${o.no}</b></td><td class="l">${dlf(o.date)}</td><td class="l">${q(o.vendor)}</td><td class="l">${o.branch} / ${o.store}</td><td>${N(o.items)}</td><td>${RS(o.amount)}</td><td class="l">${q(o.approvedBy) || '—'}</td><td>${dlf(o.approvalDate)}</td><td>${dlf(o.expected)}</td><td>${RS(o.received)}</td><td>${stBadge(o.status)}</td></tr>`).join('')}</tbody></table></div>`, N(all.length) + ' purchase orders' + (all.length > 300 ? ', latest 300 shown' : '') + '. Click a column header to sort.')}`;
    host.querySelectorAll('[data-go]').forEach(c => { c.onclick = () => { const k = c.dataset.go; drawer(`<h2 style="margin:0 0 4px">${titles[k]}${DEMO}</h2><p class="note">${N(sets[k].length)} purchase orders · ${RS(sum(sets[k], 'amount'))} PO value</p><div class="lgscroll" style="max-height:none">` + tbl(poHead, poRows(sets[k].slice().reverse())) + '</div>'); }; });
    const cv = host.querySelector('#csv'); if (cv) cv.onclick = () => { const b = document.getElementById('hcsv'); if (b) b.click(); };
    const rs = host.querySelector('#rs'); if (rs) rs.onclick = () => { Object.assign(PS, { branch: '', vendor: '', status: '', from: '', to: '', q: '' }); drawPO(host); };
    const pq = host.querySelector('#poq'); if (pq) { pq.oninput = () => { PS.q = pq.value; PS.fq = 1; drawPO(host); }; if (PS.fq) { pq.focus(); pq.setSelectionRange(pq.value.length, pq.value.length); PS.fq = 0; } }
    host.querySelectorAll('[data-s]').forEach(s2 => { if (s2.id === 'poq') return; s2.onchange = () => { PS[s2.dataset.s] = s2.value; drawPO(host); }; }); tips(host);
  }

  /* ================= DEMO DATA: BRANCH ITEM SALES ================= */
  const ITEMS = [['PARA500', 'Paracetamol 500mg', 'Analgesic', 1.2], ['PANT40', 'Pantoprazole 40mg', 'Gastro', 6.5], ['AMOX500', 'Amoxicillin 500mg', 'Antibiotic', 8], ['AZIT500', 'Azithromycin 500mg', 'Antibiotic', 22], ['CEFT1G', 'Ceftriaxone 1g Inj', 'Antibiotic', 48], ['METF500', 'Metformin 500mg', 'Diabetic', 2.5], ['GLIM2', 'Glimepiride 2mg', 'Diabetic', 4], ['AMLO5', 'Amlodipine 5mg', 'Cardiac', 3], ['ATOR10', 'Atorvastatin 10mg', 'Cardiac', 7], ['TELM40', 'Telmisartan 40mg', 'Cardiac', 6], ['CLOP75', 'Clopidogrel 75mg', 'Cardiac', 9], ['OMEP20', 'Omeprazole 20mg', 'Gastro', 4], ['RANI150', 'Ranitidine 150mg', 'Gastro', 2.2], ['ONDA4', 'Ondansetron 4mg', 'Gastro', 5], ['CETI10', 'Cetirizine 10mg', 'Antihistamine', 1.5], ['LEVO5', 'Levocetirizine 5mg', 'Antihistamine', 3.2], ['MONT10', 'Montelukast 10mg', 'Respiratory', 11], ['SALB2', 'Salbutamol 2mg', 'Respiratory', 1.8], ['DOLO650', 'Paracetamol 650mg', 'Analgesic', 2.1], ['IBU400', 'Ibuprofen 400mg', 'Analgesic', 1.6], ['DICLO50', 'Diclofenac 50mg', 'Analgesic', 2.4], ['TRAM50', 'Tramadol 50mg', 'Analgesic', 6.2], ['VITC500', 'Vitamin C 500mg', 'Vitamins', 2], ['B12', 'Vitamin B12 1500mcg', 'Vitamins', 9.5], ['CALC500', 'Calcium 500mg', 'Vitamins', 6], ['FERR', 'Ferrous Fumarate', 'Vitamins', 4.5], ['NS500', 'Normal Saline 500ml', 'IV Fluids', 38], ['RL500', 'Ringer Lactate 500ml', 'IV Fluids', 42], ['DNS500', 'DNS 500ml', 'IV Fluids', 44], ['DEXA4', 'Dexamethasone 4mg Inj', 'Injection', 14], ['HEPA5K', 'Heparin 5000IU Inj', 'Injection', 165], ['PAN40I', 'Pantoprazole 40mg Inj', 'Injection', 58], ['LEVO500', 'Levofloxacin 500mg', 'Antibiotic', 16], ['CEFI200', 'Cefixime 200mg', 'Antibiotic', 19], ['LORA1', 'Lorazepam 1mg', 'CNS', 3.5], ['ALPR025', 'Alprazolam 0.25mg', 'CNS', 2.8]];
  const PATTERNS = [[1, .7, .15, .04], [1, .13, .75, .09], [.1, 1, .55, 0], [.6, .08, 1, .5], [.05, .4, 0, 1], [.9, 1, .8, .7], [0, .2, 1, .1], [.3, .02, .35, 1], [.8, .5, .2, .06], [.12, 1, .09, .65]];
  const H = 120, WF = [.85, 1.05, 1.05, 1, 1, 1.05, .9];
  let ID = null;
  function itemData() {
    const asOf = asOfDate(); if (ID && ID.asOf === asOf) return ID; const R = mulberry(40411), sales = {}, stock = {}, share = {};
    ITEMS.forEach((it, ix) => { const code = it[0]; let pat = PATTERNS[Math.floor(R() * PATTERNS.length)].slice(), base = 14 + R() * 30; if (code === 'PARA500') { pat = [1, .7, .15, .04]; base = 40; } if (code === 'PANT40') { pat = [1, .13, .75, .09]; base = 31.7; }
      sales[code] = {}; stock[code] = {}; share[code] = .6 + R() * .15;
      BR.forEach((b, bi) => { const mult = pat[bi % pat.length] || 0, series = new Array(H).fill(0), stopAgo = mult === 0 ? 40 + Math.floor(R() * 50) : 0;
        for (let d = 0; d < H; d++) { const date = addDays(asOf, -(H - 1 - d)), wf = WF[new Date(date + 'T00:00:00Z').getUTCDay()], ago = H - 1 - d; let rate = mult === 0 ? (ago >= stopAgo ? base * .15 : 0) : base * mult; series[d] = rate > 0 ? Math.max(0, Math.round(rate * wf * (.6 + .8 * R()))) : 0; }
        const target = { PARA500: [1200, 850, 180, 35, 620, 480, 920, 260, 540], PANT40: [950, 120, 700, 80, 520, 340, 810, 190, 460] }[code]; if (target) { let diffq = target[bi] - series.slice(-30).reduce((a, v) => a + v, 0), guard = 0; while (diffq !== 0 && guard++ < 4000) { const i = H - 30 + (guard % 30), step = diffq > 0 ? 1 : -1; if (step < 0 && series[i] === 0) continue; series[i] += step; diffq -= step; } }
        sales[code][b] = series; });
      BR.forEach((b, bi) => { const s = sales[code][b], avg = s.slice(-30).reduce((a, v) => a + v, 0) / 30; let cover; const t = R();
        if (avg >= 7.5) cover = t < .18 ? .8 + R() * 4.2 : 6 + R() * 22; else if (avg > 0) cover = t < .6 ? 90 + R() * 260 : 25 + R() * 60; else cover = 0;
        stock[code][b] = avg > 0 ? Math.max(8, Math.round(avg * cover)) : (R() < .15 ? 0 : Math.round(40 + R() * 260)); });
      const fixed = { PARA500: [1100, 700, 2400, 900, 1600, 420, 2100, 780, 1350], PANT40: [380, 1400, 120, 1100, 760, 290, 980, 540, 820] }[code]; if (fixed) BR.forEach((b, bi) => { stock[code][b] = fixed[bi]; }); });
    return ID = { asOf, sales, stock, share };
  }
  const BS = { preset: '30', from: '', to: '', branch: '', item: '', cat: '', store: '', status: '', sel: 'PARA500', top: 'Boduppal', fast: 15, normal: 7.5, slow: 2, nonDays: 30, overDays: 90, shortDays: 7 };
  const CS = { item: 'PARA500', category: '', branches: BR.slice(), store: '', status: '' };
  const STAT = ['Fast Moving', 'Normal Moving', 'Slow Moving', 'Very Slow Moving', 'Non-Moving'];
  const SCOL = { 'Fast Moving': 'ok', 'Normal Moving': 'ok2', 'Slow Moving': 'wl', 'Very Slow Moving': 'rn', 'Non-Moving': 'nv' };
  const classify = (avg, qty, since) => qty === 0 || since >= BS.nonDays && qty === 0 ? 'Non-Moving' : avg >= BS.fast ? 'Fast Moving' : avg >= BS.normal ? 'Normal Moving' : avg >= BS.slow ? 'Slow Moving' : 'Very Slow Moving';
  function range(D) { let to = D.asOf, from = addDays(to, -(+BS.preset - 1)); if (BS.preset === 'custom') { to = BS.to || D.asOf; from = BS.from || addDays(to, -29); } const a = Math.max(0, H - 1 - diff(D.asOf, from)), z = Math.min(H - 1, H - 1 - diff(D.asOf, to)); return { from, to, a, z, days: Math.max(1, z - a + 1) }; }
  function rowsFor(D, storeFilter) {
    const r = range(D), out = [], selectedStore = storeFilter === undefined ? BS.store : storeFilter;
    ITEMS.forEach(it => { const code = it[0]; BR.forEach(b => { const s = D.sales[code][b], sh = selectedStore === 'OP Pharmacy' ? D.share[code] : selectedStore === 'IP Pharmacy' ? 1 - D.share[code] : 1, part = s.slice(r.a, r.z + 1).map(v => selectedStore === 'OP Pharmacy' ? Math.round(v * sh) : selectedStore === 'IP Pharmacy' ? v - Math.round(v * D.share[code]) : v); const qty = part.reduce((a, v) => a + v, 0);
      let li = -1; for (let d = r.z; d >= 0; d--) { const v = selectedStore === 'OP Pharmacy' ? Math.round(s[d] * D.share[code]) : selectedStore === 'IP Pharmacy' ? s[d] - Math.round(s[d] * D.share[code]) : s[d]; if (v > 0) { li = d; break; } }
      const last = li >= 0 ? addDays(D.asOf, -(H - 1 - li)) : '', since = li >= 0 ? diff(r.to, last) : 999, avg = qty / r.days, stockQ = selectedStore === 'OP Pharmacy' ? Math.round(D.stock[code][b] * D.share[code]) : selectedStore === 'IP Pharmacy' ? D.stock[code][b] - Math.round(D.stock[code][b] * D.share[code]) : D.stock[code][b], status = classify(avg, qty, since), cover = avg > 0 ? stockQ / avg : (stockQ > 0 ? Infinity : 0);
      const over = ['Slow Moving', 'Very Slow Moving', 'Non-Moving'].includes(status) && cover >= BS.overDays && stockQ > 0, short = ['Fast Moving', 'Normal Moving'].includes(status) && cover <= BS.shortDays;
      out.push({ code, name: it[1], cat: it[2], price: it[3], branch: b, qty, rev: qty * it[3], stock: stockQ, avg, last, since, status, cover, over, short, daily: part }); }); });
    return { rows: out, r };
  }
  function drawBI(host) {
    const D = itemData(), { rows: all, r } = rowsFor(D), items = ITEMS.map(i => i[1]), cats = [...new Set(ITEMS.map(i => i[2]))].sort();
    let rows = all.filter(x => (!BS.branch || x.branch === BS.branch) && (!BS.item || x.name === BS.item) && (!BS.cat || x.cat === BS.cat) && (!BS.status || x.status === BS.status));
    const sum = (a, f) => a.reduce((s, x) => s + x[f], 0), cnt = s => rows.filter(x => x.status === s).length;
    const selItem = ITEMS.find(i => i[0] === BS.sel) || ITEMS[0], selRows = all.filter(x => x.code === selItem[0]);
    const compareChoices = ITEMS.filter(item => !CS.category || item[2] === CS.category);
    const compareItem = compareChoices.find(item => item[0] === CS.item) || compareChoices[0];
    const compareState = row => row.stock <= 0 ? 'No stock' : row.short ? 'Low stock' : row.over ? 'Excess stock' : 'Available';
    const compareAllRows = compareItem ? rowsFor(D, CS.store).rows
      .filter(row => row.code === compareItem[0] && CS.branches.includes(row.branch)) : [];
    const compareRows = compareAllRows.filter(row => !CS.status || compareState(row) === CS.status)
      .sort((a, b) => BR.indexOf(a.branch) - BR.indexOf(b.branch));
    const rankedStock = compareRows.filter(row => row.stock > 0).slice().sort((a, b) => b.stock - a.stock);
    const compareQuantity = compareRows.reduce((total, row) => total + Math.max(0, row.stock), 0);
    const compareBadge = status => `<span class="pf-v ${status === 'Available' ? 'ok' : status === 'Low stock' ? 'wl' : status === 'Excess stock' ? 'rn' : 'nv'}">${status}</span>`;
    const badge = s => `<span class="pf-v ${SCOL[s]}">${s}</span>`, perItem = {}; all.forEach(x => { (perItem[x.code] = perItem[x.code] || []).push(x); });
    const brTot = BR.map(b => { const a = all.filter(x => x.branch === b); return { b, qty: sum(a, 'qty'), rev: sum(a, 'rev'), stock: sum(a, 'stock') }; }), rankQ = brTot.slice().sort((a, b) => b.qty - a.qty).map(x => x.b), rankR = brTot.slice().sort((a, b) => b.rev - a.rev).map(x => x.b);
    const overs = rows.filter(x => x.over), shorts = rows.filter(x => x.short), nons = rows.filter(x => x.status === 'Non-Moving');
    const sugg = []; ITEMS.forEach(it => { const g = perItem[it[0]], donors = g.filter(x => x.over).sort((a, b) => b.stock - a.stock), recv = g.filter(x => x.short).sort((a, b) => a.cover - b.cover);
      recv.forEach(rc => { const need = Math.ceil(rc.avg * 30 - rc.stock); donors.forEach(dn => { const spare = dn.stock - Math.ceil(dn.avg * 30); const qty = Math.min(spare, need); if (qty >= 10) { sugg.push({ name: it[1], code: it[0], from: dn.branch, to: rc.branch, qty, fromCover: dn.cover, toCover: rc.cover, value: qty * it[3] }); } }); }); });
    const topB = all.filter(x => x.branch === BS.top).sort((a, b) => b.qty - a.qty), thr = (k, l, step) => `<div class="field"><label>${l}</label><input type="number" min="0" step="${step || 1}" data-t="${k}" value="${BS[k]}" style="min-width:0;width:90px"></div>`;
    host.__sets = { fast: all.filter(x => x.status === 'Fast Moving'), slow: all.filter(x => x.status === 'Slow Moving' || x.status === 'Very Slow Moving'), non: all.filter(x => x.status === 'Non-Moving'), over: all.filter(x => x.over), short: all.filter(x => x.short) };
    const flat = h => `<div class="lgscroll" style="max-height:${h || 420}px"><table><thead><tr><th class="l">Item name</th><th class="l">Code</th><th class="l">Category</th><th class="l">Branch</th><th>Quantity sold</th><th>Sales revenue</th><th>Current stock</th><th>Avg daily sales</th><th>Last sale date</th><th>Days since sale</th><th class="l">Movement status</th></tr></thead><tbody>`;
    const frow = x => `<tr><td class="l"><b>${x.name}</b></td><td class="l">${x.code}</td><td class="l">${x.cat}</td><td class="l">${x.branch}</td><td>${N(x.qty)}</td><td>${RS(x.rev)}</td><td>${N(x.stock)}</td><td>${x.avg.toFixed(1)}</td><td>${x.last ? dlf(x.last) : 'before ' + dlf(addDays(D.asOf, -(H - 1)))}</td><td>${x.since === 999 ? '> ' + H : x.since}</td><td class="l">${badge(x.status)}</td></tr>`;
    const compareControls = `<div class="controls" style="margin-top:12px">
      <div class="field"><label>Item / Medicine</label><select data-cs="item">${compareChoices.map(item => `<option value="${item[0]}"${compareItem && compareItem[0] === item[0] ? ' selected' : ''}>${q(item[1])}</option>`).join('')}</select></div>
      <div class="field"><label>Category</label><select data-cs="category"><option value="">All categories</option>${cats.map(category => `<option value="${q(category)}"${CS.category === category ? ' selected' : ''}>${q(category)}</option>`).join('')}</select></div>
      <div class="field"><label>Store</label><select data-cs="store"><option value="">All stores</option>${['OP Pharmacy', 'IP Pharmacy'].map(store => `<option value="${store}"${CS.store === store ? ' selected' : ''}>${store}</option>`).join('')}</select></div>
      <div class="field"><label>Stock status</label><select data-cs="status">${[['', 'All statuses'], ['Low stock', 'Low stock'], ['Excess stock', 'Excess stock'], ['No stock', 'No stock'], ['Available', 'Available']].map(([value, label]) => `<option value="${value}"${CS.status === value ? ' selected' : ''}>${label}</option>`).join('')}</select></div>
      <details class="dept" style="margin:0"><summary><span class="dname">Branches (${CS.branches.length} selected)</span></summary><div class="inner" style="padding:10px"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px">${BR.map(branch => `<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-cs-branch="${q(branch)}"${CS.branches.includes(branch) ? ' checked' : ''}>${q(branch)}</label>`).join('')}</div><div style="display:flex;gap:8px;margin-top:10px"><button type="button" class="btn ghost sm" data-cs-select="all">Select all</button><button type="button" class="btn ghost sm" data-cs-select="none">Clear</button></div></div></details>
      <button type="button" class="btn ghost sm" data-cs-reset>Reset comparison</button>
      <span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" id="stockCompareCsv">Export comparison CSV</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span>
    </div>`;
    const compareStateNote = 'Low stock means at most ' + BS.shortDays + ' days of sample sales cover; excess means at least ' + BS.overDays + ' days. Quantities are generated demo stock. Purchase rates are not supplied, so sales prices are not used to invent stock values.';
    const compareMatrix = CS.branches.length && compareItem
      ? tbl(['Item / Medicine Name', 'Item Code', 'Category', ...CS.branches.flatMap(branch => [q(branch) + ' · Available Quantity', q(branch) + ' · Stock Value (₹)']), 'Total Available Quantity (recorded)', 'Total Stock Value (₹)'],
        [[q(compareItem[1]), compareItem[0], q(compareItem[2]), ...CS.branches.flatMap(branch => {
          const record = compareAllRows.find(row => row.branch === branch);
          if (!record) return ['Data Not Available', 'Data Not Available'];
          if (CS.status && compareState(record) !== CS.status) return ['Excluded by status filter', 'Excluded by status filter'];
          return [N(Math.max(0, record.stock)), 'Data Not Available'];
        }), N(compareQuantity), 'Data Not Available']])
      : '<p class="note">Select one or more branches to compare.</p>';
    const compareAvailability = compareRows.length
      ? tbl(['Branch', 'Available Quantity', 'Stock Value (₹)', 'Stock Status', 'Availability'],
        compareRows.map(row => [q(row.branch), N(Math.max(0, row.stock)), 'Data Not Available', compareBadge(compareState(row)), row.stock > 0 ? 'Available in demo sample' : 'No stock in demo sample']))
      : '<p class="note">No branch stock rows match these comparison filters.</p>';
    const compareQuantityChart = compareRows.length
      ? bars(compareRows.map(row => ({ l: row.branch, v: Math.max(0, row.stock), tip: N(Math.max(0, row.stock)) + ' units · ' + compareState(row) })), value => N(value) + ' units', '#0D9488')
      : '<p class="note">No branch stock rows match these comparison filters.</p>';
    const compareSummary = `<div class="mkkpis">${kk('Total Available Quantity', CS.branches.length ? N(compareQuantity) : 'Data Not Available', compareRows.length + ' matching branch records')}${kk('Total Stock Value', 'Data Not Available', 'purchase rate not supplied')}${kk('Highest Stock Branch', rankedStock.length ? q(rankedStock[0].branch) : 'Data Not Available', rankedStock.length ? N(rankedStock[0].stock) + ' units' : '')}${kk('Lowest Stock Branch', rankedStock.length ? q(rankedStock[rankedStock.length - 1].branch) : 'Data Not Available', rankedStock.length ? N(rankedStock[rankedStock.length - 1].stock) + ' units' : '')}${kk('Low Stock Branches', CS.branches.length ? N(compareRows.filter(row => compareState(row) === 'Low stock').length) : 'Data Not Available', 'at or below ' + BS.shortDays + ' days cover')}${kk('Excess Stock Branches', CS.branches.length ? N(compareRows.filter(row => compareState(row) === 'Excess stock').length) : 'Data Not Available', 'at or above ' + BS.overDays + ' days cover')}</div>`;
    const stockComparisonPanel = `<div class="card" style="margin-top:16px"><h2>Branch Item Comparison${DEMO}</h2><p class="note">Compare current sample stock for the same medicine across selected branches. As of ${dlf(D.asOf)}.</p>${compareControls}${compareSummary}
      <div class="grid2">${card('Branch-wise stock quantity', compareQuantityChart, compareStateNote)}${card('Branch-wise stock value (₹)', '<p class="note">Data Not Available. This demo comparison source has no purchase-rate field. Sales prices are not an inventory valuation basis.</p>', 'No stock-value chart is drawn until purchase rates are available.')}</div>
      ${card('Side-by-side branch comparison', compareMatrix, 'Quantities total only the selected branch records that match the status filter. Missing records are never treated as zero; zero-stock records are shown explicitly.')}
      ${card('Availability, low stock and excess stock by branch', compareAvailability, compareStateNote)}</div>`;
    host.innerHTML = banner('Branches, medicines, sales, stock and purchase orders here are generated demo figures.') + stockComparisonPanel + `<div class="controls"><div class="field"><label>Date range</label><select data-b="preset">${[['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days'], ['60', 'Last 60 days'], ['90', 'Last 90 days'], ['custom', 'Custom range']].map(p => `<option value="${p[0]}"${BS.preset === p[0] ? ' selected' : ''}>${p[1]}</option>`).join('')}</select></div>${BS.preset === 'custom' ? `<div class="field"><label>From</label><input type="date" data-b="from" value="${q(BS.from || r.from)}"></div><div class="field"><label>To</label><input type="date" data-b="to" value="${q(BS.to || r.to)}"></div>` : ''}${opt(BS, 'Branch', 'branch', BR, 'All branches').replace('data-s', 'data-b')}${opt(BS, 'Medicine / item', 'item', items, 'All medicines').replace('data-s', 'data-b')}${opt(BS, 'Category', 'cat', cats, 'All categories').replace('data-s', 'data-b')}${opt(BS, 'Store', 'store', ['OP Pharmacy', 'IP Pharmacy'], 'All stores').replace('data-s', 'data-b')}${opt(BS, 'Movement status', 'status', STAT, 'All statuses').replace('data-s', 'data-b')}<button type="button" class="btn ghost sm" id="rs">Reset</button><span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn ghost sm" id="csv">Export (Excel / CSV)</button><button type="button" class="btn ghost sm" onclick="window.print()">Print / PDF</button></span></div>
    <p class="note" style="margin:6px 2px 0">Period: ${dlf(r.from)} to ${dlf(r.to)} (${r.days} days). Every comparison below uses this period.</p>
    <details class="dept" style="margin-top:10px"><summary><span class="dname">Movement thresholds (configurable)</span></summary><div class="inner" style="padding:12px 16px"><div class="controls" style="border:0;padding:0;box-shadow:none">${thr('fast', 'Fast moving at or above (units / day)', .5)}${thr('normal', 'Normal moving at or above', .5)}${thr('slow', 'Slow moving at or above', .5)}${thr('nonDays', 'Non-moving if no sale in (days)')}${thr('overDays', 'Overstock if stock covers (days)')}${thr('shortDays', 'Shortage if stock covers up to (days)')}</div><p class="note" style="margin:8px 0 0">Below the slow threshold but above zero is Very Slow Moving. Movement is decided by sales only; low stock never makes an item slow-moving.</p></div></details>
    <div class="mkkpis" style="margin-top:12px">${kk('Medicines compared', N(new Set(rows.map(x => x.code)).size), BR.length + ' branches')}${kk('Fast moving (item-branch)', N(cnt('Fast Moving')), '', 'fast', '#047857')}${kk('Slow / very slow', N(cnt('Slow Moving') + cnt('Very Slow Moving')), '', 'slow', '#B45309')}${kk('Non-moving', N(cnt('Non-Moving')), 'no sale in the period', 'non', '#B91C1C')}${kk('Overstock flags', N(overs.length), 'low sales, high stock', 'over')}${kk('Stock shortage flags', N(shorts.length), 'high sales, low stock', 'short')}${kk('Transfer suggestions', N(sugg.length), 'suggestions only')}</div>
    ${card('Compare one medicine across branches', `<div class="controls" style="border:0;padding:0;margin:0 0 8px;box-shadow:none"><div class="field"><label>Medicine</label><select data-b="sel">${ITEMS.map(i => `<option value="${i[0]}"${BS.sel === i[0] ? ' selected' : ''}>${i[1]}</option>`).join('')}</select></div></div>` + bars(selRows.map(x => ({ l: x.branch, v: x.qty, tip: N(x.qty) + ' units · ' + x.status })), v => N(v), '#0D9488') + tbl(['Branch', 'Quantity sold', 'Sales revenue', 'Current stock', 'Avg daily sales', 'Last sale', 'Days since sale', 'Rank (qty)', 'Status'], selRows.map(x => [x.branch, '<b>' + N(x.qty) + '</b>', RS(x.rev), N(x.stock), x.avg.toFixed(1), x.last ? dlf(x.last) : '—', x.since === 999 ? '> ' + H : x.since, '#' + (selRows.slice().sort((a, b) => b.qty - a.qty).indexOf(x) + 1), badge(x.status)])), 'Fastest selling branch: <b>' + selRows.slice().sort((a, b) => b.qty - a.qty)[0].branch + '</b>. Slowest: <b>' + selRows.slice().sort((a, b) => a.qty - b.qty)[0].branch + '</b>.')}
    <div class="grid2">${card('Revenue comparison between branches', bars(brTot.map(x => ({ l: x.b, v: x.rev })), v => RC(v), '#14B8A6') + tbl(['Branch', 'Units sold', 'Revenue', 'Rank (qty)', 'Rank (revenue)'], brTot.map(x => [x.b, N(x.qty), RS(x.rev), '#' + (rankQ.indexOf(x.b) + 1), '#' + (rankR.indexOf(x.b) + 1)])))}
    ${card('Fast-moving against slow-moving products', tbl(['Branch', 'Fast', 'Normal', 'Slow', 'Very slow', 'Non-moving'], BR.map(b => [b, ...STAT.map(s => `<b>${all.filter(x => x.branch === b && x.status === s).length}</b>`)])) + bars(BR.map(b => ({ l: b, v: all.filter(x => x.branch === b && (x.status === 'Slow Moving' || x.status === 'Very Slow Moving' || x.status === 'Non-Moving')).length, c: '#F59E0B', tip: 'slow, very slow and non-moving items' })), v => N(v) + ' items', '#F59E0B'), 'Orange bars: items that are slow, very slow or non-moving in that branch.')}</div>
    ${card('Branch-wise stock against sales', bars(brTot.map(x => ({ l: x.b + ' sold', v: x.qty, c: '#14B8A6' })).concat(brTot.map(x => ({ l: x.b + ' stock', v: x.stock, c: '#A78BFA' }))), v => N(v) + ' units'), 'Units sold in the period (teal) against units in stock now (purple).')}
    <div class="grid2">${card('Top 10 selling medicines by branch', `<div class="controls" style="border:0;padding:0;margin:0 0 8px;box-shadow:none">${opt(BS, 'Branch', 'top', BR, '').replace('<option value=""></option>', '').replace('data-s', 'data-b')}</div>` + tbl(['Medicine', 'Quantity sold', 'Revenue', 'Stock', 'Status'], topB.slice(0, 10).map(x => [x.name, '<b>' + N(x.qty) + '</b>', RS(x.rev), N(x.stock), badge(x.status)])))}
    ${card('Lowest 10 selling medicines by branch', tbl(['Medicine', 'Quantity sold', 'Revenue', 'Stock', 'Status'], topB.slice().reverse().slice(0, 10).map(x => [x.name, '<b>' + N(x.qty) + '</b>', RS(x.rev), N(x.stock), badge(x.status)])), 'Branch: ' + BS.top + '.')}</div>
    ${card('Overstock: low sales but high stock', overs.length ? flat(300) + overs.sort((a, b) => b.stock - a.stock).slice(0, 40).map(frow).join('') + '</tbody></table></div>' : '<p class="note">No overstock for these filters.</p>', 'Slow, very slow or non-moving items whose stock covers at least ' + BS.overDays + ' days of sales.')}
    ${card('Stock shortage: high sales but low stock', shorts.length ? flat(300) + shorts.sort((a, b) => a.cover - b.cover).map(frow).join('') + '</tbody></table></div>' : '<p class="note">No shortages for these filters.</p>', 'Fast or normal moving items whose stock covers ' + BS.shortDays + ' days of sales or less.')}
    ${card('Non-moving items', nons.length ? flat(300) + nons.sort((a, b) => b.since - a.since).map(frow).join('') + '</tbody></table></div>' : '<p class="note">No non-moving items for these filters.</p>', 'No sale in the period. The last sale date and the days since it are shown.')}
    ${card('Inter-branch stock transfer suggestions', sugg.length ? tbl(['Medicine', 'Move from', 'Move to', 'Suggested quantity', 'Value', 'Stock cover at source', 'Stock cover at destination'], sugg.sort((a, b) => b.value - a.value).slice(0, 40).map(s => [s.name, s.from, '<b>' + s.to + '</b>', '<b>' + N(s.qty) + '</b>', RS(s.value), isFinite(s.fromCover) ? s.fromCover.toFixed(0) + ' d' : 'no sales', s.toCover.toFixed(1) + ' d'])) : '<p class="note">No transfer suggestions for this period.</p>', 'Suggestions only. Nothing is transferred. A branch keeps 30 days of its own sales and the destination is topped up to 30 days.')}
    ${card('Item-wise branch comparison', flat(520) + rows.slice().sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : BR.indexOf(a.branch) - BR.indexOf(b.branch)).slice(0, 400).map(frow).join('') + '</tbody></table></div>', N(rows.length) + ' item and branch rows' + (rows.length > 400 ? ', first 400 shown' : '') + '. Click a header to sort.')}`;
    host.querySelectorAll('[data-cs]').forEach(control => { control.onchange = () => {
      CS[control.dataset.cs] = control.value;
      if (control.dataset.cs === 'category') {
        const allowed = ITEMS.filter(item => !CS.category || item[2] === CS.category);
        if (!allowed.some(item => item[0] === CS.item)) CS.item = allowed.length ? allowed[0][0] : '';
      }
      drawBI(host);
    }; });
    host.querySelectorAll('[data-cs-branch]').forEach(control => { control.onchange = () => {
      CS.branches = Array.from(host.querySelectorAll('[data-cs-branch]:checked')).map(item => item.dataset.csBranch);
      drawBI(host);
    }; });
    host.querySelectorAll('[data-cs-select]').forEach(button => { button.onclick = () => {
      CS.branches = button.dataset.csSelect === 'all' ? BR.slice() : [];
      drawBI(host);
    }; });
    const resetComparison = host.querySelector('[data-cs-reset]');
    if (resetComparison) resetComparison.onclick = () => {
      Object.assign(CS, { item: 'PARA500', category: '', branches: BR.slice(), store: '', status: '' });
      drawBI(host);
    };
    const stockCsv = host.querySelector('#stockCompareCsv');
    if (stockCsv) stockCsv.onclick = () => {
      const csvCell = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
      const lines = [
        ['DEMO DATA - BRANCH ITEM STOCK COMPARISON'].map(csvCell).join(','),
        ['Item / Medicine', 'Item Code', 'Category', 'Branch', 'Available Quantity', 'Stock Value (₹)', 'Stock Status'].map(csvCell).join(',')
      ].concat(compareRows.map(row => [row.name, row.code, row.cat, row.branch, N(Math.max(0, row.stock)), 'Data Not Available', compareState(row)].map(csvCell).join(',')));
      const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'pharmacy-branch-item-comparison-demo.csv'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    host.querySelectorAll('[data-b]').forEach(s2 => { s2.onchange = () => { BS[s2.dataset.b] = s2.value; drawBI(host); }; });
    host.querySelectorAll('[data-t]').forEach(i2 => { i2.onchange = () => { BS[i2.dataset.t] = +i2.value; drawBI(host); }; });
    host.querySelectorAll('[data-go]').forEach(c => { c.onclick = () => { const k = c.dataset.go, t = { fast: 'Fast-moving products', slow: 'Slow and very slow moving products', non: 'Non-moving products', over: 'Overstocked items', short: 'Items with a stock shortage' }; drawer(`<h2 style="margin:0 0 4px">${t[k]}${DEMO}</h2><p class="note">${dlf(r.from)} to ${dlf(r.to)} · ${N(host.__sets[k].length)} item and branch rows</p>` + flat(10000) + host.__sets[k].slice().sort((a, b) => b.qty - a.qty).map(frow).join('') + '</tbody></table></div>'); }; });
    const cv = host.querySelector('#csv'); if (cv) cv.onclick = () => { const b = document.getElementById('hcsv'); if (b) b.click(); };
    const rs = host.querySelector('#rs'); if (rs) rs.onclick = () => { Object.assign(BS, { preset: '30', from: '', to: '', branch: '', item: '', cat: '', store: '', status: '' }); drawBI(host); };
    tips(host);
  }
  function draw(id) { const host = document.getElementById(ROOT[id]); if (!host || !RT.store) return; try { if (id === 'phpo') drawPO(host); else drawBI(host); } catch (e) { console.error(e); host.innerHTML = '<div class="card"><h2>This view could not be drawn</h2></div>'; } }
  const prev = window.__PRESCO_ENHANCER_READY;
  window.__PRESCO_ENHANCER_READY = payload => { if (typeof prev === 'function') prev(payload); RT = payload || RT; Object.keys(ROOT).forEach(draw); };
  document.addEventListener('click', e => { const b = e.target.closest('button[role="tab"]'); if (b && TABS[b.id] && RT.store) setTimeout(() => draw(TABS[b.id]), 0); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const d = document.getElementById('pdDrawer'); if (d) d.innerHTML = ''; } });
})();

/* Trend charts: a line needs 2+ points. With one month, show the value instead of a lone dot. */
(function () {
  function fix(root) {
    root.querySelectorAll('.pf-trend-card svg:not([data-tfix])').forEach(function (svg) {
      svg.setAttribute('data-tfix', '1');
      var xs = {}; svg.querySelectorAll('circle').forEach(function (c) { xs[c.getAttribute('cx')] = 1 });
      if (Object.keys(xs).length >= 2) return;
      var lbl = Array.from(svg.querySelectorAll('text')).map(function (t) { return t.textContent.trim() });
      var month = lbl.filter(function (t) { return /^[A-Z][a-z]{2} \d{2}$/.test(t) })[0] || 'this month';
      var d = document.createElement('div'); d.className = 'pf-trend-empty';
      d.innerHTML = '<b>' + month.replace(/^([A-Z][a-z]{2}) (\d{2})$/, '$1 20$2') + '</b><span>Only one month of data in this selection, so a trend line is not meaningful yet. Widen the date filter to see the trend.</span>';
      svg.style.display = 'none'; svg.parentNode.insertBefore(d, svg.nextSibling);
    });
  }
  new MutationObserver(function () { fix(document) }).observe(document.body, { childList: true, subtree: true });
  fix(document);
})();

/* =====================================================================
   MASTER DASHBOARD - Srikara Hospitals, all branches combined.
   Live: bill register, IP admissions and discharges. DEMO DATA: pharmacy
   stock position and marketing target (kept separate from live records).
   Every total is the sum of the per-branch figures shown in the snapshot.
   ===================================================================== */
(function () {
  'use strict';
  const DEMO_STOCK = { qty: 112640, value: 3355000, low: 42, near: 35, exp: 8 };
  const DEMO_MK_TARGET_PER_BRANCH_MONTH = 1200;
  let PL = null, DB = null;
  const S = { range: 'month', from: '', to: '', branch: '' };
  const KINDS = [['OPD', '#0F766E'], ['IPD', '#2563EB'], ['ER', '#B45309'], ['Pharmacy', '#7C3AED']];
  const tc = s => String(s || 'Unassigned').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bEcil\b/, 'ECIL').replace(/\bLb\b/, 'LB').replace(/\bRtc\b/, 'RTC');
  const N = v => Math.round(v || 0).toLocaleString('en-IN');
  const R = v => { v = v || 0; const a = Math.abs(v); return a >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : '₹' + N(v); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const addD = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const fd = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

  const payKind = r => { const c = String(r.cmp || '').toUpperCase(), t = r.ctype;
    if (/PMJAY|AYUSHMAN|PM-JAY/.test(c)) return 'PMJAY'; if (/AAROGYASRI|\bEHS\b|EHS-|CGHS|ESIC|ECHS|CMCHIS/.test(c) || t === 'Govt/Psu') return 'Government schemes'; if (/TPA/.test(c)) return 'TPA';
    if (t === 'Insurance' || /INSURANCE|ASSURANCE|LOMBARD/.test(c)) return 'Insurance'; if (t === 'Corporate') return 'Corporate'; if (!c || c === 'GENERAL' || /CASH/.test(c) || !t) return 'Cash / general'; return 'Other' };
  const payerOf = r => { const c = String(r.cmp || '').toUpperCase(), t = r.ctype;
    if (/PMJAY|AYUSHMAN|PM-JAY|AAROGYASRI|\bEHS\b|EHS-|CGHS|ESIC|ECHS|CMCHIS|TPA|INSURANCE|ASSURANCE|LOMBARD/.test(c) || t === 'Govt/Psu' || t === 'Insurance' || t === 'Corporate') return 'Payer';
    if (!c || c === 'GENERAL' || /CASH/.test(c) || !t) return 'Cash'; return 'Payer'; };
  function build() {
    const rows = PL.getBillRows() || [], st = PL.store || {};
    const recs = [];
    let anchor = '';
    rows.forEach(r => {
      if (r.st && r.st !== 'A') return;
      if (/-CANCEL|-DELETED/i.test(r.type || '')) return;
      const sign = /refund|return/i.test(r.type || '') ? -1 : 1;
      const kind = r.tran === 'OPP' ? 'Pharmacy' : r.tran === 'IP' ? (/^ER/i.test(r.type || '') ? 'ER' : 'IPD') : 'OPD';
      const ref = r.r1 && !/walk-?in/i.test(r.r1t || '') ? ((/internal|staff/i.test(r.r1t || '')) ? 1 : 2) : 0;
      const cl = sign > 0 && (r.net || 0) > 0 && payerOf(r) !== 'Cash' ? ((r.tout || 0) <= 0.5 ? 'set' : (r.trcpt || 0) > 0 ? 'part' : 'pend') : '';
      if (r.bdate > anchor) anchor = r.bdate;
      recs.push({ d: r.bdate, b: tc(r.loc), k: kind, net: sign * Math.abs(r.net || 0), paid: sign * Math.abs(r.trcpt || r.paid || 0), amt: sign * Math.abs(r.amt || 0), out: r.tout || 0, pk: payKind(r), rt: r.r1t ? tc(r.r1t) : '', conc: sign > 0 ? (r.conc || 0) : 0, rf: sign < 0 ? Math.abs(r.net || 0) : 0, cl, u: r.umr, doc: r.doc, dept: r.dept, visit: kind === 'OPD' && /consult|op bill|op corporate/i.test(r.type || ''), ref });
    });
    const adm = (st.adm || []).map(a => ({ d: a.date, b: tc(a.loc), t: a.type }));
    const dis = (st.disc || []).map(a => ({ d: a.ddate, b: tc(a.loc), stay: a.stay || 0 }));
    const opd = []; (st.opdDays || []).forEach(o => Object.keys(o.locs || {}).forEach(l => opd.push({ d: o.date, b: tc(l), v: o.locs[l].visits || 0, n: o.locs[l].newReg || 0, o: o.locs[l].oldReg || 0 })));
    const beds = (st.snapshots || []).filter(x => x.data && x.data.kpi && x.data.kpi.beds).map(x => { const k = x.data.kpi; return { d: x.asOf, beds: (k.beds || {}).today || 0, occ: (k.occBeds || {}).today || 0, maint: (k.maintBeds || {}).today || 0 } }).filter(x => x.beds > 0 && x.occ > 0).sort((a, b) => a.d < b.d ? -1 : 1);
    const branches = Array.from(new Set(recs.map(r => r.b).concat(adm.map(a => a.b), dis.map(a => a.b)))).sort();
    // Stock demo is split by each branch's share of all pharmacy sales so branch rows sum to the totals.
    const ph = {}; recs.forEach(r => { if (r.k === 'Pharmacy') ph[r.b] = (ph[r.b] || 0) + r.net });
    const tot = branches.reduce((s, b) => s + (ph[b] || 0), 0) || 1;
    const split = total => { const raw = branches.map(b => (ph[b] || 0) / tot * total), out = raw.map(Math.floor); let left = total - out.reduce((a, b) => a + b, 0);
      raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(x => { if (left-- > 0) out[x[1]]++ }); return out };
    const q = split(DEMO_STOCK.qty), v = split(DEMO_STOCK.value), lo = split(DEMO_STOCK.low), ne = split(DEMO_STOCK.near), ex = split(DEMO_STOCK.exp);
    const stock = {}; branches.forEach((b, i) => stock[b] = { qty: q[i], value: v[i], low: lo[i], near: ne[i], exp: ex[i] });
    const sl = (st.snapshots || []).slice(-1)[0] || {}, mx = (a, k) => a.reduce((m, x) => x[k] > m ? x[k] : m, ''); const meta = { total: (sl.data || {}).total || null, months: st.months || [], savedAt: sl.savedAt || null, asOf: sl.asOf || '', opdLast: mx(opd, 'd'), admLast: mx(adm, 'd'), discLast: mx(dis, 'd') };
    window.__SRIKARA_BRANCHES = branches; DB = { meta, recs, adm, dis, opd, beds, branches, stock, start: recs.reduce((m, r) => r.d < m ? r.d : m, '9999'), anchor: anchor || new Date().toISOString().slice(0, 10) };
  }

  function range() {
    const A = DB.anchor;
    const m = { today: [A, A], yesterday: [addD(A, -1), addD(A, -1)], week: [addD(A, -6), A], month: [A.slice(0, 7) + '-01', A], year: [A.slice(0, 4) + '-01-01', A] };
    return S.range === 'custom' ? [S.from || A, S.to || A] : m[S.range];
  }

  function compute(from, to) {
    const per = {}; DB.branches.forEach(b => per[b] = { b, rev: 0, coll: 0, bill: 0, out: 0, opd: new Set(), er: new Set(), adm: 0, dis: 0, stay: 0, pharm: 0, kind: { OPD: 0, IPD: 0, ER: 0, Pharmacy: 0 }, ref: new Set(), acq: new Set() });
    const doc = {}, dept = {}, day = {}, rtm = {};
    DB.recs.forEach(r => {
      if (r.d < from || r.d > to) return;
      const p = per[r.b]; if (!p) return;
      p.rev += r.net; p.coll += r.paid; p.bill += r.amt; p.out += r.out; p.kind[r.k] += r.net;
      if (r.k === 'Pharmacy') p.pharm += r.net;
      if (r.visit && r.u) p.opd.add(r.u);
      if (r.k === 'ER' && r.u) p.er.add(r.u);
      if (r.ref && r.u) { p.ref.add(r.u); if (r.ref === 2) p.acq.add(r.u) }
      if (S.branch && S.branch !== r.b) return;
      day[r.d] = (day[r.d] || 0) + r.net;
      if (r.ref && r.rt && r.u) (rtm[r.rt] = rtm[r.rt] || new Set()).add(r.u);
      if (r.k !== 'Pharmacy') { if (r.doc) doc[r.doc] = (doc[r.doc] || 0) + r.net; if (r.dept) dept[r.dept] = (dept[r.dept] || 0) + r.net }
    });
    DB.adm.forEach(a => { if (a.d >= from && a.d <= to && per[a.b]) per[a.b].adm++ });
    DB.dis.forEach(a => { if (a.d >= from && a.d <= to && per[a.b]) { per[a.b].dis++; per[a.b].stay += a.stay } });
    const list = DB.branches.map(b => per[b]);
    const sel = S.branch ? list.filter(p => p.b === S.branch) : list;
    const sum = f => sel.reduce((s, p) => s + f(p), 0);
    const T = { rev: sum(p => p.rev), coll: sum(p => p.coll), bill: sum(p => p.bill), out: sum(p => p.out), opd: sum(p => p.opd.size), er: sum(p => p.er.size), adm: sum(p => p.adm), dis: sum(p => p.dis), stay: sum(p => p.stay), pharm: sum(p => p.pharm), ref: sum(p => p.ref.size), acq: sum(p => p.acq.size), kind: { OPD: sum(p => p.kind.OPD), IPD: sum(p => p.kind.IPD), ER: sum(p => p.kind.ER), Pharmacy: sum(p => p.kind.Pharmacy) },
      stock: sel.reduce((s, p) => { const k = DB.stock[p.b]; return { qty: s.qty + k.qty, value: s.value + k.value, low: s.low + k.low, near: s.near + k.near, exp: s.exp + k.exp } }, { qty: 0, value: 0, low: 0, near: 0, exp: 0 }) };
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
    return { docs: Object.entries(doc).filter(d => d[1] > 0).sort((a, b) => b[1] - a[1]), depts: Object.entries(dept).filter(d => d[1] > 0).sort((a, b) => b[1] - a[1]), rt: Object.fromEntries(Object.entries(rtm).map(([k, v]) => [k, v.size])), list, sel, T, topB: list.slice().sort((a, b) => b.rev - a.rev)[0], topDoc: top(doc), topDept: top(dept), day, days: Math.max(1, Math.round((new Date(to) - new Date(from)) / 864e5) + 1) };
  }

  const GO = { 'Total revenue': 't-revenue', 'Total collections': 't-revenue', 'OPD patients': 't-opd', 'IPD admissions': 't-adm', 'IPD discharges': 't-disc', 'ER patients': 't-er', 'Pharmacy sales': 't-phov', 'Total billing': 't-breg', 'Outstanding': 't-clar', 'Top branch': 't-brc', 'Top doctor': 't-pl', 'Top department': 't-pl', 'Avg length of stay': 't-disc', 'Revenue per patient': 't-revenue',
    'Available stock qty': 't-phcs', 'Stock value': 't-phcs', 'Low stock items': 't-phcs', 'Near-expiry items': 't-phst', 'Patient referrals': 't-mkrec', 'Patients acquired': 't-mkacq', 'Target achievement': 't-mkexec',
    'Total registrations': 't-reg', 'New patients': 't-reg', 'Follow-up patients': 't-reg', 'OPD to IPD conversion': 't-adm', 'Avg daily footfall': 't-opd', 'Admissions vs discharges': 't-adm',
    'Total beds': 't-bdov', 'Occupied beds': 't-bdov', 'Available beds': 't-bdov', 'Bed occupancy': 't-bdov', 'Total claims': 't-clov', 'Approved / settled': 't-clrec', 'Pending claims': 't-clrec', 'Rejected claims': 't-clrec', 'Claim amount': 't-clpy', 'Claim outstanding': 't-clar',
    'Total equipment': 't-eqov', 'Active equipment': 't-eqov', 'Under maintenance': 't-eqov', 'Equipment utilization': 't-eqov', 'Upcoming maintenance': 't-eqov',
    'Gross revenue': 't-revenue', 'Net revenue': 't-revenue', 'Discounts': 't-breg', 'Refunds': 't-breg', 'Collection efficiency': 't-clar' };
  const kpi = (l, v, s, c) => { const g = GO[l]; return `<div class="ms-k${c ? ' ' + c : ''}${g ? ' go' : ''}"${g ? ` data-go="${g}" tabindex="0" role="link" title="Open detailed section"` : ''}><span>${l}</span><b>${v}</b>${s ? `<em>${s}</em>` : ''}</div>`; };
  const demo = '<i class="ms-demo">DEMO DATA</i>';

  function trend(day, from, to) {
    const ds = []; for (let d = from; d <= to && ds.length < 400; d = addD(d, 1)) ds.push(d);
    const vals = ds.map(d => Math.max(0, day[d] || 0)), max = Math.max(1, ...vals);
    if (ds.length < 2) return '<div class="ms-empty">Select 2 or more days to see the daily trend.</div>';
    const pts = vals.map((v, i) => [(i / (ds.length - 1)) * 600, 150 - (v / max) * 130]);
    const line = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    return `<svg viewBox="0 0 600 175" preserveAspectRatio="none" class="ms-svg" role="img" aria-label="Daily revenue"><polygon points="0,150 ${line} 600,150" fill="rgba(15,118,110,.12)"/><polyline points="${line}" fill="none" stroke="#0F766E" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><div class="ms-axis"><span>${fd(ds[0])}</span><span>Peak ${R(max)}/day</span><span>${fd(ds[ds.length - 1])}</span></div>`;
  }


  /* ---- Group-level sections (patient flow, beds, claims, equipment, finance, alerts, ranking) ---- */
  const EQ = () => (window.__EQ || []).map(e => [e.name, e.branch, e.status, e.util, Math.round((Date.parse(e.nextMaint) - Date.parse(DB.anchor)) / 864e5)]);
  const NA = '<span class="ms-na" title="Not recorded in the source data">Not recorded</span>';
  const pct = (a, b) => b > 0 ? (a / b * 100).toFixed(1) + '%' : '—';
  const apport = (w, total) => { const t = w.reduce((a, b) => a + b, 0) || 1, f = w.map(x => Math.floor(x * total / t)); let left = total - f.reduce((a, b) => a + b, 0); w.map((x, i) => [x * total / t - f[i], i]).sort((a, b) => b[0] - a[0]).forEach(z => { if (left-- > 0) f[z[1]]++ }); return f };

  function extra(from, to, C) {
    const eTo = to > DB.anchor ? DB.anchor : to, days = Math.max(1, Math.round((new Date(eTo) - new Date(from)) / 864e5) + 1), pf = addD(from, -days), pt = addD(from, -1), sel = b => !S.branch || S.branch === b, canCmp = from <= eTo && pf >= DB.start;
    const F = { gross: 0, disc: 0, ref: 0 }, CL = { n: 0, set: 0, part: 0, pend: 0, amt: 0, out: 0 }, prev = {}; DB.branches.forEach(b => prev[b] = 0);
    DB.recs.forEach(r => {
      if (r.d >= pf && r.d <= pt) prev[r.b] += r.net;
      if (r.d < from || r.d > to || !sel(r.b)) return;
      if (r.amt > 0) F.gross += r.amt; F.disc += r.conc; F.ref += r.rf;
      if (r.cl) { CL.n++; CL[r.cl]++; CL.amt += r.net; CL.out += r.out }
    });
    const vis = {}, dset = new Set(); let nw = 0, old = 0; DB.branches.forEach(b => vis[b] = 0);
    DB.opd.forEach(o => { if (o.d < from || o.d > to) return; vis[o.b] = (vis[o.b] || 0) + o.v; if (!sel(o.b)) return; nw += o.n; old += o.o; dset.add(o.d) });
    const hasOpd = dset.size > 0, visits = nw + old;
    const conv = DB.adm.filter(a => a.d >= from && a.d <= to && sel(a.b) && a.t === 'OPD').length;
    // Beds: hospital totals come from the management-report census; branch split is DEMO (no bed master).
    const bs = DB.beds.filter(x => x.d >= from && x.d <= to), last = DB.beds.filter(x => x.d <= to).pop() || DB.beds[DB.beds.length - 1];
    const cen = bs.length ? { beds: bs[bs.length - 1].beds, occ: bs.reduce((a, x) => a + x.occ, 0) / bs.length, maint: bs[bs.length - 1].maint } : last ? { beds: last.beds, occ: last.occ, maint: last.maint } : null;
    const live = !!bs.length;
    const w28 = addD(to, -27), stays = {}, dem = {};
    DB.dis.forEach(x => { (stays[x.b] = stays[x.b] || []).push(x.stay) });
    const gAl = (DB.dis.reduce((a, x) => a + x.stay, 0) / Math.max(1, DB.dis.length)) || 3;
    DB.branches.forEach(b => { const st = stays[b] || [], al = st.length >= 5 ? st.reduce((a, x) => a + x, 0) / st.length : gAl; dem[b] = DB.adm.filter(a => a.b === b && a.d >= w28 && a.d <= to).length / 28 * al });
    const admAll = DB.branches.map(b => DB.adm.filter(a => a.b === b).length + 1);
    const dT = DB.branches.reduce((a, b) => a + dem[b], 0) || 1, aT = admAll.reduce((a, b) => a + b, 0) || 1,
      bedsB = cen ? apport(DB.branches.map((b, i) => (dem[b] / dT * .5 + admAll[i] / aT * .5) * 1e6), cen.beds) : DB.branches.map(() => 0);
    const B = {}; DB.branches.forEach((b, i) => { const occ = cen ? cen.occ * dem[b] / dT : 0; B[b] = { beds: bedsB[i], occ, pct: bedsB[i] ? Math.min(100, occ / bedsB[i] * 100) : null } });
    const bsel = cen ? (S.branch ? { beds: B[S.branch].beds, occ: B[S.branch].occ, maint: Math.round(cen.maint * B[S.branch].beds / cen.beds) } : cen) : null;
    const eq = EQ().filter(e => sel(e[1])), eqOn = eq.filter(e => e[2] === 'Active');
    const grow = DB.branches.map(b => { const cur = C.list.find(p => p.b === b).rev, pr = prev[b]; return { b, cur, pr, g: canCmp && pr > 0 ? (cur - pr) / pr * 100 : null } });
    return { F, CL, vis, nw, old, visits, hasOpd, nDays: dset.size, conv, cen, live, bsel, B, eq, eqOn, grow, days };
  }

  function sections2(from, to, C) {
    const T = C.T, X = extra(from, to, C), { F, CL } = X, V = tvaData(from, to, C, X);
    const go = (l, v, s, c) => kpi(l, v, s, c);
    const bar = (parts) => `<div class="ms-mix">${parts.map(p => `<span title="${p[2]}" style="width:${p[0]}%;background:${p[1]}"></span>`).join('')}</div>`;
    const flow = `<h3 class="ms-h">Patient flow overview</h3><div class="ms-grid g5">${
      go('Total registrations', X.hasOpd ? N(X.visits) : NA, X.hasOpd ? 'OPD registrations · ' + X.nDays + ' days on file' : 'no OPD days in range') +
      go('New patients', X.hasOpd ? N(X.nw) : NA, X.hasOpd ? pct(X.nw, X.visits) + ' of registrations' : '') +
      go('Follow-up patients', X.hasOpd ? N(X.old) : NA, X.hasOpd ? pct(X.old, X.visits) + ' returning' : '') +
      go('OPD to IPD conversion', X.hasOpd ? pct(X.conv, X.visits) : NA, N(X.conv) + ' admissions from OPD') +
      go('Avg daily footfall', X.hasOpd ? N(X.visits / X.nDays) : NA, 'OPD patients per day')}</div>
      <div class="ms-card ms-slim"><h4>Admissions vs discharges</h4>${bar([[T.adm / Math.max(1, T.adm + T.dis) * 100, '#2563EB', 'Admissions'], [T.dis / Math.max(1, T.adm + T.dis) * 100, '#0F766E', 'Discharges']])}<div class="ms-leg"><div><i style="background:#2563EB"></i>Admissions<b>${N(T.adm)}</b></div><div><i style="background:#0F766E"></i>Discharges<b>${N(T.dis)}</b></div></div></div>`;

    const b = X.bsel, occPct = b ? b.occ / b.beds * 100 : null;
    const bedsHtml = `<h3 class="ms-h">Bed & hospital occupancy ${S.branch ? demo : ''}</h3>${b ? `<div class="ms-grid g5">${
      go('Total beds', N(b.beds), S.branch ? 'branch share · ' : 'as on ' + fd(DB.beds[DB.beds.length - 1].d)) +
      go('Occupied beds', N(b.occ), X.live ? 'average census in range' : 'latest census on file') +
      go('Available beds', N(Math.max(0, b.beds - b.occ - b.maint)), 'total less occupied and maintenance') +
      go('Bed occupancy', occPct.toFixed(1) + '%', occPct >= 85 ? 'high occupancy' : 'within normal range', occPct >= 85 ? 'warn' : 'hi')}${kpi('Under maintenance', N(b.maint), 'beds out of service')}</div>
      <div class="ms-card ms-slim"><h4>Branch-wise bed utilization ${demo}</h4><p class="ms-note">Occupied beds are the hospital census split by each branch's recent admission load. Branch bed counts are DEMO DATA because the bed master is not recorded.</p><div class="ms-util">${DB.branches.map(x => { const v = X.B[x].pct; return `<div class="${S.branch === x ? 'sel' : ''}"><span>${esc(x)}</span><div class="ms-prog"><span style="width:${v || 0}%;${v >= 85 ? 'background:#DC2626' : ''}"></span></div><b>${v == null ? '—' : v.toFixed(0) + '%'}</b></div>` }).join('')}</div></div>` : `<div class="ms-card">${NA} Bed census is not on file.</div>`}`;

    const claimsHtml = `<h3 class="ms-h">Claims & insurance overview</h3><div class="ms-grid g5">${
      go('Total claims', N(CL.n), 'payer, TPA and scheme bills') + go('Approved / settled', N(CL.set), pct(CL.set, CL.n) + ' fully received') +
      go('Pending claims', N(CL.pend), pct(CL.pend, CL.n) + ' nothing received', 'warn') + go('Rejected claims', NA, 'needs the claims / TPA module') +
      go('Claim amount', R(CL.amt), 'net billed to payers')}${go('Claim outstanding', R(CL.out), N(CL.part) + ' part-received', 'warn')}</div>`;

    const act = X.eqOn.length, mt = X.eq.filter(e => e[2] !== 'Active').length, up = X.eq.filter(e => e[2] === 'Active' && e[4] <= 30).length;
    const ut = X.eqOn.length ? X.eqOn.reduce((a, e) => a + e[3], 0) / X.eqOn.length : null;
    const eqHtml = `<h3 class="ms-h">Equipment & machinery overview ${demo}</h3>${X.eq.length ? `<div class="ms-grid g5">${
      go('Total equipment', N(X.eq.length)) + go('Active equipment', N(act), pct(act, X.eq.length) + ' in service') + go('Under maintenance', N(mt), 'out of service', mt ? 'warn' : '') +
      go('Equipment utilization', ut == null ? '—' : ut.toFixed(0) + '%', 'average of active machines') + go('Upcoming maintenance', N(up), 'due within 30 days', up ? 'warn' : '')}</div>` : `<div class="ms-card">${NA} No equipment is recorded for ${esc(S.branch)}. Equipment records exist for Nellore, RTC X Road and Lakdikapul.</div>`}`;

    const eff = T.rev > 0 ? T.coll / T.rev * 100 : null, mxG = Math.max(F.gross, T.rev, 1);
    const gr = X.grow.filter(x => x.g != null).sort((a, b) => b.g - a.g);
    const finHtml = `<h3 class="ms-h">Financial performance</h3><div class="ms-grid g5">${
      go('Total collections', R(T.coll), eff == null ? '' : eff.toFixed(1) + '% of net revenue') + go('Gross revenue', R(F.gross), 'before concessions') + go('Net revenue', R(T.rev), 'net of refunds', 'hi') + go('Discounts', R(F.disc), pct(F.disc, F.gross) + ' of gross') +
      go('Refunds', R(F.ref), 'refund and return bills') + go('Collection efficiency', eff == null ? '—' : eff.toFixed(1) + '%', 'collections ÷ net revenue', eff != null && eff < 60 ? 'warn' : 'hi')}${go('Outstanding', R(T.out), 'due on bills', 'warn')}</div>
      <div class="ms-two"><div class="ms-card"><h4>Gross vs net revenue</h4><div class="ms-gn"><span>Gross</span><div><i style="width:${F.gross / mxG * 100}%;background:#94A3B8"></i></div><b>${R(F.gross)}</b></div><div class="ms-gn"><span>Net</span><div><i style="width:${Math.max(0, T.rev) / mxG * 100}%;background:#0F766E"></i></div><b>${R(T.rev)}</b></div></div>
      <div class="ms-card"><h4>Branch revenue growth <small>vs previous ${X.days} day${X.days === 1 ? '' : 's'}</small></h4><div class="ms-chips">${gr.length ? gr.map(x => `<span class="${x.g >= 0 ? 'up' : 'dn'}">${esc(x.b)} <b>${x.g >= 0 ? '▲' : '▼'} ${Math.abs(x.g).toFixed(1)}%</b></span>`).join('') : '<em class="ms-note">The previous period is not fully on file, so no comparison is shown.</em>'}</div></div></div>`;

    const A = [];
    const dn = gr.filter(x => x.g <= -15).reverse();
    dn.slice(0, 3).forEach(x => A.push(['high', `${x.b} revenue is down ${Math.abs(x.g).toFixed(0)}% against the previous period`, 't-brc']));
    if (dn.length > 3) A.push(['med', `${dn.length - 3} more branches are down 15% or more; see the growth list above`, 't-brc']);
    C.list.filter(p => p.rev > 0 && p.out >= 1e6 && p.out / p.rev >= .5).sort((a, b) => b.out - a.out).slice(0, 3).forEach(p => A.push(['high', `${p.b} has ${R(p.out)} outstanding (${Math.round(p.out / p.rev * 100)}% of its revenue)`, 't-clar']));
    if (CL.n && CL.pend / CL.n >= .3) A.push(['med', `${N(CL.pend)} claims (${pct(CL.pend, CL.n)}) have nothing received; ${R(CL.out)} is outstanding`, 't-clrec']);
    const stk = C.sel.length ? C.T.stock : null;
    if (stk && stk.low > 0) A.push(['med', `${N(stk.low)} pharmacy items are low on stock (DEMO DATA)`, 't-phcs']);
    if (stk && stk.near > 0) A.push(['med', `${N(stk.near)} medicines are near expiry (DEMO DATA)`, 't-phst']);
    const hq = X.cen ? X.cen.occ / X.cen.beds * 100 : null;
    if (hq != null) A.push([hq >= 85 ? 'high' : 'ok', hq >= 85 ? `Hospital bed occupancy is high at ${hq.toFixed(0)}%` : `Hospital bed occupancy ${hq.toFixed(0)}% is within the normal range`, 't-bdov']);
    if (mt + up) A.push(['med', `${mt} machine${mt === 1 ? '' : 's'} under maintenance and ${up} due within 30 days (DEMO DATA)`, 't-eqov']);
    suddenDecline().filter(d => !S.branch || d[0] === S.branch).slice(0, 3).forEach(d => A.push(['high', `${d[0]} revenue fell ${Math.abs(d[1]).toFixed(0)}% over the last 3 days against its prior 14-day average`, 't-brc']));
    if (V) V.rows.filter(r => r.rev.pct != null && r.rev.pct < 90).sort((a, b) => a.rev.pct - b.rev.pct).slice(0, 3).forEach(r => A.push(['med', `${r.b} is at ${r.rev.pct.toFixed(0)}% of its revenue target (DEMO TARGET)`, 't-msbr']));
    if (stk && stk.exp > 0) A.push(['high', `${N(stk.exp)} expired medicines are still in stock (DEMO DATA)`, 't-phst']);
    const SEV = { high: 0, med: 1, ok: 2 }; A.sort((x, y) => SEV[x[0]] - SEV[y[0]]);
    const alertHtml = `<h3 class="ms-h">Management alerts & highlights</h3><div class="ms-alerts">${A.length ? A.map(a => `<div class="ms-al ${a[0]} go" data-go="${a[2]}" tabindex="0" role="link"><i></i><span>${esc(a[1])}</span><em>View ›</em></div>`).join('') : '<div class="ms-al ok"><i></i><span>No alerts for the selected period and branch.</span></div>'}</div>`;

    const rk = C.list.slice().sort((a, b) => b.rev - a.rev), mxR = Math.max(1, ...rk.map(x => x.rev));
    const rankHtml = `<h3 class="ms-h">Branch performance ranking</h3><div class="ms-card ms-tw"><table class="ms-t"><thead><tr><th>#</th><th>Branch</th><th>Revenue</th><th>Collections</th><th>Patient footfall</th><th>IPD admissions</th><th>Pharmacy sales</th><th>Bed occupancy ${demo}</th></tr></thead><tbody>${rk.map((p, i) => `<tr class="${S.branch === p.b ? 'sel' : ''}"><td>${i + 1}</td><td>${esc(p.b)}</td><td><div class="ms-rb"><span style="width:${Math.max(0, p.rev) / mxR * 100}%"></span><b>${R(p.rev)}</b></div></td><td>${R(p.coll)}</td><td>${X.hasOpd ? N(X.vis[p.b] || 0) : '—'}</td><td>${N(p.adm)}</td><td>${R(p.pharm)}</td><td>${X.B[p.b].pct == null ? '—' : X.B[p.b].pct.toFixed(0) + '%'}</td></tr>`).join('')}</tbody></table></div>`;
    return { flow, beds: bedsHtml, claims: claimsHtml, eq: eqHtml, fin: finHtml, alerts: alertHtml, rank: rankHtml, X, A, V };
  }

  const MSTABS = [['t-master', 'masterDashboard', 'Group Overview'], ['t-msfin', 'msfinDashboard', 'Revenue & Financials'], ['t-mspf', 'mspfDashboard', 'Patient Flow'], ['t-msdoc', 'msdocDashboard', 'Doctors & Departments'], ['t-msph', 'msphDashboard', 'Pharmacy Overview'], ['t-mscl', 'msclDashboard', 'Claims & Insurance'], ['t-msbed', 'msbedDashboard', 'Bed Management'], ['t-msmk', 'msmkDashboard', 'Marketing Performance'], ['t-mseq', 'mseqDashboard', 'Equipment & Machinery'], ['t-msbr', 'msbrDashboard', 'Branch Comparison'], ['t-msal', 'msalDashboard', 'Management Alerts']];
  const hb = (items, fmt, color) => { if (!items.length) return '<div class="ms-empty">No data in the selected range.</div>'; const mx = Math.max(1, ...items.map(i => Math.max(0, i.v))); return `<div class="eqx-bars">${items.map(i => `<div><span>${esc(i.n)}</span><i><u style="width:${Math.max(0, i.v) / mx * 100}%;background:${color || '#0F766E'}"></u></i><b>${fmt(i.v)}</b></div>`).join('')}</div>` };
  const mixCard = T => { const tm = Object.values(T.kind).reduce((a, b) => a + Math.max(0, b), 0) || 1; return `<div class="ms-card"><h4>Revenue contribution</h4><div class="ms-mix">${KINDS.map(k => `<span style="width:${Math.max(0, T.kind[k[0]]) / tm * 100}%;background:${k[1]}"></span>`).join('')}</div><div class="ms-leg">${KINDS.map(k => `<div><i style="background:${k[1]}"></i>${k[0]}<b>${Math.round(Math.max(0, T.kind[k[0]]) / tm * 100)}%</b><em>${R(T.kind[k[0]])}</em></div>`).join('')}</div></div>` };
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---- Management intelligence: targets, growth, collections, rankings, summary, data freshness ---- */
  const card = (t, b) => `<div class="ms-card"><h4>${t}</h4>${b}</div>`;
  const UPLIFT = { rev: 1.08, pharm: 1.08, adm: 1.05, vis: 1.05 };
  const demoT = '<i class="ms-demo">DEMO TARGET</i>';
  const chip = (a, ok) => `<span class="pf-v ${ok === 1 ? 'ok' : ok === 0 ? 'wl' : 'rn'}">${a}</span>`;
  const dim = ym => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
  const pmonth = ym => { const d = new Date(ym + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) };

  function baseline() {
    if (DB.base !== undefined) return DB.base;
    const bm = pmonth(DB.anchor.slice(0, 7)), first = bm + '-01', days = dim(bm), last = bm + '-' + String(days).padStart(2, '0');
    if (first < DB.start) return DB.base = null;
    const B = {}; DB.branches.forEach(b => B[b] = { rev: 0, pharm: 0, adm: 0, vis: 0 });
    DB.recs.forEach(r => { if (r.d >= first && r.d <= last && B[r.b]) { B[r.b].rev += r.net; if (r.k === 'Pharmacy') B[r.b].pharm += r.net } });
    DB.adm.forEach(a => { if (a.d >= first && a.d <= last && B[a.b]) B[a.b].adm++ });
    DB.opd.forEach(o => { if (o.d >= first && o.d <= last && B[o.b]) B[o.b].vis += o.v });
    return DB.base = { bm, days, B };
  }
  function tvaData(from, to, C, X) {
    const base = baseline(); if (!base || from > DB.anchor) return null;
    const eTo = to > DB.anchor ? DB.anchor : to, eD = Math.max(1, Math.round((new Date(eTo) - new Date(from)) / 864e5) + 1);
    const rows = C.sel.map(p => { const B = base.B[p.b], r = { b: p.b }; [['rev', p.rev], ['pharm', p.pharm], ['adm', p.adm], ['vis', X.vis[p.b] || 0]].forEach(([k, a]) => { const t = B[k] / base.days * UPLIFT[k] * eD; r[k] = { t, a, pct: t > 0 ? a / t * 100 : null, rem: Math.max(0, t - a) } }); return r });
    const tot = {}; ['rev', 'pharm', 'adm', 'vis'].forEach(k => { const t = rows.reduce((s, r) => s + r[k].t, 0), a = rows.reduce((s, r) => s + r[k].a, 0); tot[k] = { t, a, pct: t > 0 ? a / t * 100 : null, rem: Math.max(0, t - a) } });
    return { rows, tot, base, eD };
  }
  const tvaNote = V => `<p class="ms-note">${demoT} Targets are the ${MN[+V.base.bm.slice(5) - 1]} ${V.base.bm.slice(0, 4)} daily average × ${UPLIFT.rev} (revenue, pharmacy) or × ${UPLIFT.adm} (patients), prorated for ${V.eD} day${V.eD === 1 ? '' : 's'}. No target file is on record.</p>`;
  const stat = p => p == null ? NA : p >= 100 ? chip('Achieved', 1) : p >= 90 ? chip('On track', 0) : chip('Below target', 2);

  function suddenDecline() {
    const A = DB.anchor, a0 = addD(A, -2), p0 = addD(A, -16), p1 = addD(A, -3), res = [];
    if (p0 < DB.start) return res;
    const cur = {}, prev = {}; DB.recs.forEach(r => { if (r.d >= a0 && r.d <= A) cur[r.b] = (cur[r.b] || 0) + r.net; else if (r.d >= p0 && r.d <= p1) prev[r.b] = (prev[r.b] || 0) + r.net });
    DB.branches.forEach(b => { const c = (cur[b] || 0) / 3, p = (prev[b] || 0) / 14; if (p > 50000 && (c - p) / p <= -.3) res.push([b, (c - p) / p * 100]) });
    return res.sort((x, y) => x[1] - y[1]);
  }

  function intel(from, to, C, Z) {
    const X = Z.X, T = C.T, V = Z.V, o = {}, sn = DB.meta;
    // --- targets
    o.tvaRev = V ? `<h3 class="ms-h">Target vs achievement ${demoT}</h3><div class="ms-grid g5">${kpi('Revenue target', R(V.tot.rev.t), 'for the period') + kpi('Actual revenue', R(V.tot.rev.a), pct(V.tot.rev.a, V.tot.rev.t) + ' of target', V.tot.rev.pct < 90 ? 'warn' : 'hi') + kpi('Remaining to achieve', R(V.tot.rev.rem), 'revenue') + kpi('Pharmacy target', R(V.tot.pharm.t), 'actual ' + R(V.tot.pharm.a)) + kpi('Pharmacy achievement', V.tot.pharm.pct == null ? '—' : V.tot.pharm.pct.toFixed(1) + '%', R(V.tot.pharm.rem) + ' remaining')}</div>${tvaNote(V)}` : `<h3 class="ms-h">Target vs achievement</h3><div class="ms-card">${NA} A target baseline needs one complete earlier month on file.</div>`;
    o.tvaPat = V ? `<h3 class="ms-h">OPD & IPD targets ${demoT}</h3><div class="ms-grid g5">${kpi('OPD visit target', N(V.tot.vis.t), 'actual ' + N(V.tot.vis.a)) + kpi('OPD achievement', V.tot.vis.pct == null ? '—' : V.tot.vis.pct.toFixed(1) + '%', N(V.tot.vis.rem) + ' remaining', V.tot.vis.pct < 90 ? 'warn' : 'hi') + kpi('IPD admission target', N(V.tot.adm.t), 'actual ' + N(V.tot.adm.a)) + kpi('IPD achievement', V.tot.adm.pct == null ? '—' : V.tot.adm.pct.toFixed(1) + '%', N(V.tot.adm.rem) + ' remaining', V.tot.adm.pct < 90 ? 'warn' : 'hi')}</div>${tvaNote(V)}` : '';
    // --- growth
    const tt = DB.meta.total, months = (DB.meta.months || []).filter(m => m.final).sort((a, b) => a.month < b.month ? -1 : 1), gp = (a, b) => b > 0 ? (a - b) / b * 100 : null, gk = (l, v, s, c) => kpi(l, v == null ? NA : (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(1) + '%', s, c);
    const mom = months.length >= 2 ? gp(months[months.length - 1].total, months[months.length - 2].total) : null;
    const pf = addD(from, -Math.max(1, Math.round((new Date(to > DB.anchor ? DB.anchor : to) - new Date(from)) / 864e5) + 1)), fo = DB.opd.some(x => x.d <= addD(from, -1) && x.d >= pf);
    let pv = 0; DB.opd.forEach(x => { if (x.d >= pf && x.d < from && (!S.branch || x.b === S.branch)) pv += x.v });
    const foot = fo && pv > 0 ? gp(X.visits, pv) : null;
    const gTot = X.grow.reduce((a, g) => ({ c: a.c + g.cur, p: a.p + g.pr }), { c: 0, p: 0 }), pop = X.grow.some(g => g.g != null) ? gp(gTot.c, gTot.p) : null;
    const a0 = DB.anchor.slice(0, 7) + '-01', ela = +DB.anchor.slice(8), mtdB = DB.recs.reduce((s, r) => r.d >= a0 && (!S.branch || r.b === S.branch) ? s + r.net : s, 0), fc = mtdB / ela * dim(DB.anchor.slice(0, 7)), bs = baseline(), lm = bs ? C.sel.reduce((s, p) => s + bs.B[p.b].rev, 0) : null;
    o.growth = `<h3 class="ms-h">Growth & trend analysis</h3><div class="ms-grid g5">${gk('Period-over-period revenue', pop, 'vs previous ' + X.days + ' days · bill register') + gk('Month-over-month', mom, months.length >= 2 ? MN[+months[months.length - 1].month.slice(5) - 1] + ' vs ' + MN[+months[months.length - 2].month.slice(5) - 1] + ' · hospital-wide report' : 'needs two complete months') +
      gk('MTD vs last year', tt && tt.lymtd ? gp(tt.mtd, tt.lymtd) : null, 'hospital-wide report', '') + gk('YTD vs last year', tt && tt.lyytd ? gp(tt.ytd, tt.lyytd) : null, 'hospital-wide report', 'hi') + gk('Patient footfall growth', foot, foot == null ? 'previous period not on file' : 'OPD visits vs previous ' + X.days + ' days')}</div>
      <div class="ms-two"><div class="ms-card"><h4>Monthly performance <small>hospital-wide management report</small></h4>${hb((DB.meta.months || []).slice().sort((a, b) => a.month < b.month ? -1 : 1).map(m => ({ n: MN[+m.month.slice(5) - 1] + ' ' + m.month.slice(0, 4) + (m.final ? '' : ' (to ' + m.days + 'd)'), v: m.total })), R, '#2563EB')}</div>
      <div class="ms-card"><h4>Revenue forecast <span class="ms-demo">ESTIMATED</span></h4><div class="ms-grid g3s" style="margin-top:6px">${kpi('Month-end estimate', R(fc), MN[+DB.anchor.slice(5, 7) - 1] + ' run-rate · ' + ela + ' of ' + dim(DB.anchor.slice(0, 7)) + ' days') + kpi('Month to date', R(mtdB), 'actual bills') + kpi('vs ' + (bs ? MN[+bs.bm.slice(5) - 1] : 'last month'), lm ? gk2(gp(fc, lm)) : '—', lm ? 'actual ' + R(lm) : 'not on file')}</div><p class="ms-note">Estimate = month-to-date revenue ÷ days elapsed × days in month, for the selected branch scope. It is a projection, not an actual figure.</p></div></div>`;
    // --- revenue & collection insights
    const mx = {}; DB.recs.forEach(r => { if (S.branch && S.branch !== r.b) return; const k = r.d.slice(0, 7); (mx[k] = mx[k] || { g: 0, c: 0, f: 0 }); mx[k].g += Math.max(0, r.amt); mx[k].c += r.conc; mx[k].f += r.rf });
    const pk = {}; DB.recs.forEach(r => { if (r.d < from || r.d > to || (S.branch && S.branch !== r.b)) return; pk[r.pk] = (pk[r.pk] || 0) + r.net });
    const MODE = [['UPI', .34], ['Cash', .28], ['Card', .22], ['Net banking / NEFT', .11], ['Cheque', .05]], eff = T.rev > 0 ? T.coll / T.rev * 100 : null;
    o.collect = `<h3 class="ms-h">Revenue & collection insights</h3><div class="ms-grid g5">${kpi('Revenue', R(T.rev), 'net') + kpi('Collections', R(T.coll), eff == null ? '' : eff.toFixed(1) + '% efficiency', 'hi') + kpi('Revenue–collection gap', R(T.rev - T.coll), 'billed but not collected', 'warn') + kpi('Outstanding', R(T.out), 'due on bills', 'warn')}</div>
      <div class="ms-two"><div class="ms-card"><h4>Branch-wise outstanding amount</h4>${hb(C.list.slice().sort((a, b) => b.out - a.out).map(p => ({ n: p.b, v: p.out })), R, '#B45309')}</div>
      <div class="ms-card"><h4>Payer mix <small>actual · by net revenue</small></h4>${hb(Object.entries(pk).sort((a, b) => b[1] - a[1]).map(x => ({ n: x[0], v: x[1] })), R, '#0F766E')}<h4 style="margin-top:16px">Payment mode ${demo}</h4><p class="ms-note">Payment mode (cash, UPI, card) is not recorded in the bill register. Sample split of collections:</p>${hb(MODE.map(m => ({ n: m[0], v: T.coll * m[1] })), R, '#7C3AED')}</div></div>
      <div class="ms-card ms-tw" style="margin-top:12px"><table class="ms-t"><thead><tr><th>Month</th><th>Discounts</th><th>Refunds</th><th>Discount % of gross</th></tr></thead><tbody>${Object.keys(mx).sort().map(k => `<tr><td>${MN[+k.slice(5) - 1]} ${k.slice(0, 4)}${k === DB.anchor.slice(0, 7) ? ' (partial)' : ''}</td><td>${R(mx[k].c)}</td><td>${R(mx[k].f)}</td><td>${pct(mx[k].c, mx[k].g)}</td></tr>`).join('')}</tbody></table></div>`;
    // --- top & bottom
    const rk = C.list.slice().sort((a, b) => b.rev - a.rev), gr = X.grow.filter(g => g.g != null).sort((a, b) => b.g - a.g), dp = {};
    DB.recs.forEach(r => { if (r.visit && r.u && r.dept && r.d >= from && r.d <= to && (!S.branch || r.b === S.branch)) (dp[r.dept] = dp[r.dept] || new Set()).add(r.u) });
    const lst = (items, fmt) => `<ol class="ms-rank">${items.map(i => `<li><span>${esc(i.n)}</span><b>${fmt(i.v)}</b></li>`).join('') || '<li class="ms-note">No data</li>'}</ol>`;
    const below = V ? V.rows.filter(r => r.rev.pct != null && r.rev.pct < 90).sort((a, b) => a.rev.pct - b.rev.pct) : [];
    o.top = `<h3 class="ms-h">Top & bottom performers</h3><div class="ms-grid g3x">${card('Top 3 revenue branches', lst(rk.slice(0, 3).map(p => ({ n: p.b, v: p.rev })), R))}${card('Lowest performing branches', lst(rk.slice(-3).reverse().map(p => ({ n: p.b, v: p.rev })), R))}${card('Highest revenue growth', gr.length ? lst(gr.slice(0, 1).map(g => ({ n: g.b, v: g.g })), v => '▲ ' + v.toFixed(1) + '%') : '<div class="ms-note">Previous period not fully on file.</div>')}${card('Top revenue generating doctors', lst(C.docs.slice(0, 5).map(d => ({ n: tc(d[0]), v: d[1] })), R))}${card('Highest footfall departments', lst(Object.entries(dp).map(([k, v]) => ({ n: tc(k), v: v.size })).sort((a, b) => b.v - a.v).slice(0, 5), N))}${card('Branches below target ' + demoT, V ? lst(below.slice(0, 5).map(r => ({ n: r.b, v: r.rev.pct })), v => v.toFixed(0) + '%') : '<div class="ms-note">No target baseline.</div>')}</div>`;
    o.tvaBr = V ? `<h3 class="ms-h">Branch-wise target achievement ${demoT}</h3><div class="ms-card ms-tw"><table class="ms-t"><thead><tr><th>Branch</th><th>Revenue target</th><th>Actual</th><th>Achievement</th><th>Remaining</th><th>Status</th></tr></thead><tbody>${V.rows.slice().sort((a, b) => (b.rev.pct || 0) - (a.rev.pct || 0)).map(r => `<tr class="${S.branch === r.b ? 'sel' : ''}"><td>${esc(r.b)}</td><td>${R(r.rev.t)}</td><td>${R(r.rev.a)}</td><td>${r.rev.pct == null ? '—' : r.rev.pct.toFixed(1) + '%'}</td><td>${R(r.rev.rem)}</td><td>${stat(r.rev.pct)}</td></tr>`).join('')}</tbody></table></div>` : '';
    // --- executive summary
    const L = [], bl = rk.filter(p => p.rev > 0), hi = Z.A.filter(a => a[0] === 'high');
    L.push([`Net revenue is <b>${R(T.rev)}</b> for ${fd(from)} – ${fd(to)}; collections are <b>${R(T.coll)}</b>${eff == null ? '' : ' (' + eff.toFixed(1) + '% of revenue)'} and <b>${R(T.out)}</b> is outstanding.`, 't-master']);
    if (V) L.push([`Revenue stands at <b>${V.tot.rev.pct.toFixed(1)}%</b> of the sample target, with ${R(V.tot.rev.rem)} still to achieve (${demoT}).`, 't-msbr']);
    if (tt && tt.lymtd) L.push([`Hospital-wide month-to-date revenue is <b>${gp(tt.mtd, tt.lymtd) >= 0 ? 'up' : 'down'} ${Math.abs(gp(tt.mtd, tt.lymtd)).toFixed(1)}%</b> against last year and year-to-date is <b>${gp(tt.ytd, tt.lyytd) >= 0 ? 'up' : 'down'} ${Math.abs(gp(tt.ytd, tt.lyytd)).toFixed(1)}%</b> (management report).`, 't-msfin']);
    if (bl.length > 1) L.push([`<b>${esc(bl[0].b)}</b> leads with ${R(bl[0].rev)}; <b>${esc(bl[bl.length - 1].b)}</b> is lowest at ${R(bl[bl.length - 1].rev)}.`, 't-msbr']);
    if (gr.length > 1) L.push([`Largest improvement: <b>${esc(gr[0].b)}</b> (▲ ${gr[0].g.toFixed(0)}%); largest decline: <b>${esc(gr[gr.length - 1].b)}</b> (${gr[gr.length - 1].g >= 0 ? '▲' : '▼'} ${Math.abs(gr[gr.length - 1].g).toFixed(0)}%), against the previous ${X.days} days.`, 't-msfin']);
    if (X.CL.n) L.push([`<b>${pct(X.CL.pend, X.CL.n)}</b> of ${N(X.CL.n)} payer claims have nothing received; claim outstanding is ${R(X.CL.out)}.`, 't-mscl']);
    const att = Array.from(new Set(below.map(r => r.b).concat(gr.filter(g => g.g <= -15).map(g => g.b)))).slice(0, 6);
    if (att.length) L.push([`Branches needing management attention (below target or declining): <b>${att.map(esc).join(', ')}</b>.`, 't-msbr']);
    L.push([hi.length ? `<b>${hi.length}</b> high-priority alert${hi.length === 1 ? '' : 's'} are open: ${hi.slice(0, 3).map(a => esc(a[1])).join('; ')}.` : 'No high-priority alerts are open.', 't-msal']);
    o.exec = `<div class="ms-card ms-exec"><h4>Executive summary <small>generated from the figures on this dashboard</small></h4><ul>${L.map(l => `<li class="go" data-go="${l[1]}" tabindex="0" role="link">${l[0]}</li>`).join('')}</ul></div>`;
    // --- data freshness & reliability
    const row = (m, src, last, st) => `<tr><td>${m}</td><td>${src}</td><td>${last}</td><td>${st}</td></tr>`, live = chip('Actual', 1), dm = chip('DEMO DATA', 0), nr = chip('Not recorded', 2);
    const sv = sn.savedAt ? new Date(sn.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
    o.fresh = `<h3 class="ms-h">Data freshness & reliability</h3><div class="ms-card"><div class="ms-grid g3s">${kpi('Latest report update', sv, 'management report saved') + kpi('Reporting period', fd(from) + ' – ' + fd(to), C.sel.length + ' branch' + (C.sel.length === 1 ? '' : 'es')) + kpi('Latest bill date', fd(DB.anchor), 'bill register')}</div><div class="ms-tw" style="margin-top:12px"><table class="ms-t ms-left"><thead><tr><th>Module</th><th>Source</th><th>Latest data</th><th>Status</th></tr></thead><tbody>${[
      row('Revenue, billing, collections, outstanding', 'Bill register', fd(DB.anchor), live), row('OPD registrations and footfall', 'OPD daily reports', DB.meta.opdLast ? fd(DB.meta.opdLast) : '—', live), row('IPD admissions', 'Admission register', DB.meta.admLast ? fd(DB.meta.admLast) : '—', live), row('IPD discharges and ALOS', 'Discharge register', DB.meta.discLast ? fd(DB.meta.discLast) : '—', live),
      row('YoY and monthly trend', 'Management report (hospital-wide)', fd(sn.asOf), live), row('Claims', 'Derived from payer bills', fd(DB.anchor), live), row('Rejected claims', '—', '—', nr), row('Bed census', 'Management report (hospital-wide)', DB.beds.length ? fd(DB.beds[DB.beds.length - 1].d) : '—', live), row('Branch-wise bed counts', 'No bed master', '—', dm), row('Payment mode', 'Not in bill register', '—', nr),
      row('Revenue, patient and pharmacy targets', 'Sample targets', '—', dm), row('Pharmacy stock and expiry', 'Sample inventory', '—', dm), row('Marketing target', 'Sample target', '—', dm), row('Equipment and maintenance', 'Sample dataset', '—', dm)].join('')}</tbody></table></div></div>`;
    return o;
  }
  const gk2 = v => v == null ? '—' : (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(1) + '%';

  function render() {
    if (!DB) return;
    const [from, to] = range(), C = compute(from, to), Z = sections2(from, to, C), I = intel(from, to, C, Z), X = Z.X, T = C.T, CL = X.CL;
    const pats = T.opd + T.adm + T.er, alos = T.dis ? T.stay / T.dis : 0, presets = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 Days'], ['month', 'This Month'], ['year', 'This Year'], ['custom', 'Custom Range']];
    const head = `<div class="ms-head"><div><h2>Srikara Hospitals · ${S.branch ? esc(S.branch) : 'All Branches'}</h2><p>${fd(from)} – ${fd(to)} · live data up to ${fd(DB.anchor)} · ${C.sel.length} branch${C.sel.length === 1 ? '' : 'es'} · figures marked ${demo} are sample data</p></div></div>
    <div class="ms-bar"><div class="ms-seg">${presets.map(p => `<button type="button" data-r="${p[0]}" class="${S.range === p[0] ? 'on' : ''}">${p[1]}</button>`).join('')}</div>
      ${S.range === 'custom' ? `<label>From <input type="date" data-f="from" value="${from}"></label><label>To <input type="date" data-f="to" value="${to}"></label>` : ''}
      <label>Branch <select data-f="branch"><option value="">All Branches</option>${DB.branches.map(b => `<option${b === S.branch ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label></div>`;
    const mkT = Math.round(DEMO_MK_TARGET_PER_BRANCH_MONTH * C.sel.length * C.days / 30), ach = mkT ? T.acq / mkT * 100 : 0;
    const g = (cls, inner) => `<div class="ms-grid ${cls}">${inner}</div>`, two = (a, b) => `<div class="ms-two">${a}${b}</div>`, card = (t, b) => `<div class="ms-card"><h4>${t}</h4>${b}</div>`;
    const mo = {}; DB.recs.forEach(r => { if (S.branch && S.branch !== r.b) return; const k = r.d.slice(0, 7); mo[k] = (mo[k] || 0) + r.net });
    const monthly = Object.keys(mo).sort().map(k => ({ n: MN[+k.slice(5) - 1] + ' ' + k.slice(0, 4) + (k === DB.anchor.slice(0, 7) ? ' (to ' + fd(DB.anchor).replace(/ \d{4}$/, '') + ')' : ''), v: mo[k] }));
    const eqs = window.__EQ_SUMMARY ? window.__EQ_SUMMARY(S.branch) : null;
    const tabs = {};
    tabs['t-master'] = g('g9', kpi('Total revenue', R(T.rev), 'net of refunds', 'hi') + kpi('Total collections', R(T.coll), Math.round(T.coll / Math.max(1, T.rev) * 100) + '% of revenue') + kpi('Total billing', R(T.bill), 'gross before concession') + kpi('Outstanding', R(T.out), 'due on bills', 'warn') + kpi('OPD patients', N(T.opd), 'unique consultations') + kpi('IPD admissions', N(T.adm)) + kpi('IPD discharges', N(T.dis)) + kpi('ER patients', N(T.er), 'unique ER bills') + kpi('Pharmacy sales', R(T.pharm))) + two(mixCard(T), card('Daily revenue', trend(C.day, from, to)));
    tabs['t-msfin'] = Z.fin + two(mixCard(T), card('Branch-wise revenue comparison', hb(C.list.slice().sort((a, b) => b.rev - a.rev).map(p => ({ n: p.b, v: p.rev })), R)));
    tabs['t-mspf'] = Z.flow + g('g5', kpi('ER patients', N(T.er), 'unique ER bills')) + card('OPD footfall by branch', X.hasOpd ? hb(DB.branches.filter(b => !S.branch || b === S.branch).map(b => ({ n: b, v: X.vis[b] || 0 })).sort((a, b) => b.v - a.v), N, '#0F766E') : '<div class="ms-empty">No OPD days on file for this range.</div>');
    tabs['t-msdoc'] = g('g5', kpi('Active doctors', N(C.docs.length), 'billing in range') + kpi('Top doctor', esc(C.topDoc ? tc(C.topDoc[0]) : '—'), C.topDoc ? R(C.topDoc[1]) : '') + kpi('Top department', esc(C.topDept ? tc(C.topDept[0]) : '—'), C.topDept ? R(C.topDept[1]) : '') + kpi('Revenue per patient', pats ? R(T.rev / pats) : '—', N(pats) + ' patients') + kpi('Avg length of stay', alos ? alos.toFixed(2) + ' days' : '—', N(T.dis) + ' discharges')) + two(card('Top performing doctors', hb(C.docs.slice(0, 8).map(d => ({ n: tc(d[0]), v: d[1] })), R)), card('Department-wise revenue', hb(C.depts.slice(0, 8).map(d => ({ n: tc(d[0]), v: d[1] })), R, '#2563EB')));
    tabs['t-msph'] = g('g5s', kpi('Pharmacy sales', R(T.pharm), 'OP pharmacy billing') + kpi('Available stock qty', N(T.stock.qty), demo) + kpi('Stock value', R(T.stock.value), demo) + kpi('Low stock items', N(T.stock.low), demo, 'warn') + kpi('Near-expiry items', N(T.stock.near), demo, 'warn')) + card('Branch-wise pharmacy performance', `<div class="ms-tw"><table class="ms-t"><thead><tr><th>Branch</th><th>Pharmacy sales</th><th>Stock value ${demo}</th><th>Low stock ${demo}</th><th>Near expiry ${demo}</th></tr></thead><tbody>${C.list.slice().sort((a, b) => b.pharm - a.pharm).map(p => `<tr class="${S.branch === p.b ? 'sel' : ''}"><td>${esc(p.b)}</td><td>${R(p.pharm)}</td><td>${R(DB.stock[p.b].value)}</td><td>${N(DB.stock[p.b].low)}</td><td>${N(DB.stock[p.b].near)}</td></tr>`).join('')}</tbody></table></div>`);
    const cm = Math.max(1, CL.n);
    tabs['t-mscl'] = Z.claims + card('Claim status', `<div class="ms-mix">${[[CL.set, '#059669'], [CL.part, '#F59E0B'], [CL.pend, '#DC2626']].map(x => `<span style="width:${x[0] / cm * 100}%;background:${x[1]}"></span>`).join('')}</div><div class="ms-leg" style="grid-template-columns:repeat(3,1fr)"><div><i style="background:#059669"></i>Settled<b>${N(CL.set)}</b></div><div><i style="background:#F59E0B"></i>Part-received<b>${N(CL.part)}</b></div><div><i style="background:#DC2626"></i>Pending<b>${N(CL.pend)}</b></div></div>`);
    tabs['t-msbed'] = Z.beds;
    const rts = Object.entries(C.rt).sort((a, b) => b[1] - a[1]);
    tabs['t-msmk'] = g('g3s', kpi('Patient referrals', N(T.ref), 'unique referred patients') + kpi('Patients acquired', N(T.acq), 'external referral sources') + kpi('Target achievement', ach.toFixed(1) + '%', N(T.acq) + ' of ' + N(mkT) + ' ' + demo)) + `<div class="ms-prog" style="margin:12px 0"><span style="width:${Math.min(100, ach)}%"></span></div>` + two(card('Marketing-wise patient count', hb(rts.map(x => ({ n: x[0], v: x[1] })), N, '#7C3AED')), card('Branch-wise marketing performance', `<div class="ms-tw"><table class="ms-t"><thead><tr><th>Branch</th><th>Referrals</th><th>Acquired</th><th>Target ${demo}</th></tr></thead><tbody>${C.list.slice().sort((a, b) => b.acq.size - a.acq.size).map(p => { const t = Math.round(DEMO_MK_TARGET_PER_BRANCH_MONTH * C.days / 30); return `<tr class="${S.branch === p.b ? 'sel' : ''}"><td>${esc(p.b)}</td><td>${N(p.ref.size)}</td><td>${N(p.acq.size)}</td><td>${pct(p.acq.size, t)}</td></tr>` }).join('')}</tbody></table></div>`));
    tabs['t-mseq'] = eqs ? g('g5', kpi('Total equipment', N(eqs.n), 'machines', '') + kpi('Total equipment investment', R(eqs.inv), 'purchase + installation') + kpi('Equipment revenue', R(eqs.rev), '12-month sample') + kpi('Operating & maintenance', R(eqs.exp), 'combined expenses') + kpi('Net operating return', R(eqs.net), 'revenue less expenses', 'hi')) + card('Investment recovery summary ' + demo, `<div class="ms-prog" style="height:14px"><span style="width:${Math.min(100, eqs.recovered / eqs.inv * 100)}%"></span></div><p class="ms-note" style="margin-top:8px"><b>${pct(eqs.recovered, eqs.inv)}</b> of investment recovered · ${R(eqs.inv - eqs.recovered)} remaining · ${eqs.done} of ${eqs.n} machines fully recovered. The equipment sample covers a full 12 months and is not filtered by the date range. Open Equipment & Machinery for detail.</p>`) : `<div class="ms-card">${NA} No equipment is recorded for ${esc(S.branch)}. Equipment records exist for Nellore, RTC X Road and Lakdikapul.</div>`;
    const rk = C.list.slice().sort((a, b) => b.rev - a.rev);
    tabs['t-msbr'] = `<div class="ms-card ms-tw"><table class="ms-t"><thead><tr><th>Branch</th><th>Total revenue</th><th>Collections</th><th>OPD patients</th><th>IPD admissions</th><th>ER patients</th><th>Pharmacy sales</th><th>Bed occupancy ${demo}</th><th>Outstanding</th></tr></thead><tbody>${rk.map(p => `<tr class="${S.branch === p.b ? 'sel' : ''}"><td>${esc(p.b)}</td><td>${R(p.rev)}</td><td>${R(p.coll)}</td><td>${N(p.opd.size)}</td><td>${N(p.adm)}</td><td>${N(p.er.size)}</td><td>${R(p.pharm)}</td><td>${X.B[p.b].pct == null ? '—' : X.B[p.b].pct.toFixed(0) + '%'}</td><td>${R(p.out)}</td></tr>`).join('')}</tbody><tfoot><tr><td>All branches</td><td>${R(rk.reduce((s, p) => s + p.rev, 0))}</td><td>${R(rk.reduce((s, p) => s + p.coll, 0))}</td><td>${N(rk.reduce((s, p) => s + p.opd.size, 0))}</td><td>${N(rk.reduce((s, p) => s + p.adm, 0))}</td><td>${N(rk.reduce((s, p) => s + p.er.size, 0))}</td><td>${R(rk.reduce((s, p) => s + p.pharm, 0))}</td><td>${X.cen ? (X.cen.occ / X.cen.beds * 100).toFixed(0) + '%' : '—'}</td><td>${R(rk.reduce((s, p) => s + p.out, 0))}</td></tr></tfoot></table></div>`;
    const cnt = k => Z.A.filter(a => a[0] === k).length;
    tabs['t-msal'] = g('g3s', kpi('High priority', N(cnt('high')), 'needs attention', cnt('high') ? 'warn' : '') + kpi('Watch', N(cnt('med')), 'review soon') + kpi('Normal', N(cnt('ok')), 'within range')) + Z.alerts;
    tabs['t-master'] = I.exec + tabs['t-master'] + I.fresh;
    tabs['t-msfin'] = Z.fin + I.tvaRev + I.growth + I.collect + tabs['t-msfin'].slice(Z.fin.length);
    tabs['t-mspf'] = Z.flow + I.tvaPat + tabs['t-mspf'].slice(Z.flow.length);
    tabs['t-msbr'] = tabs['t-msbr'] + I.tvaBr + I.top;
    MSTABS.forEach(t => { const h = document.getElementById(t[1]); if (h) h.innerHTML = `<div class="ms-root">${head}<div class="ms-body">${tabs[t[0]]}</div></div>` });
  }

  const goTo = e => { const g = e.target.closest && e.target.closest('.ms-root [data-go]'); if (!g) return; const t = document.getElementById(g.dataset.go); if (t) { t.click(); window.scrollTo(0, 0) } };
  document.addEventListener('click', goTo);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const g = e.target.closest && e.target.closest('.ms-root [data-go]'); if (g) { e.preventDefault(); goTo(e) } } });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.ms-root [data-r]'); if (!b) return;
    S.range = b.dataset.r; if (S.range === 'custom' && DB && !S.from) { S.from = addD(DB.anchor, -6); S.to = DB.anchor } render();
  });
  document.addEventListener('change', e => {
    const f = e.target.closest && e.target.closest('.ms-root [data-f]'); if (!f) return;
    S[f.dataset.f] = f.value; render();
  });

  const nav = document.querySelector('nav.tabs');
  function sync() {
    const b = nav && nav.querySelector('[aria-selected="true"]');
    const kw = document.querySelector('.kpiwrap');
    if (kw) kw.style.display = b && /^t-(phcs|master|ms[a-z]+)$/.test(b.id) ? 'none' : '';
    if (b && /^t-(master|ms[a-z]+)$/.test(b.id) && DB) render();
  }
  if (nav) new MutationObserver(sync).observe(nav, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] });
  const prev = window.__PRESCO_ENHANCER_READY; let landed = false;
  window.__PRESCO_ENHANCER_READY = p => {
    if (typeof prev === 'function') prev(p);
    PL = p; build(); render();
    if (!landed) { landed = true; let touched = false, n = 0; document.addEventListener('pointerdown', () => { touched = true }, { once: true, capture: true });
      const iv = setInterval(() => { const cur = nav && nav.querySelector('[aria-selected="true"]'); const t = document.getElementById('t-master');
        if (touched || !t || ++n > 30 || (cur && cur.id === 't-master')) return clearInterval(iv);
        if (!cur || cur.id === 't-revenue' || cur.id === 't-league') t.click() }, 300) }
    sync();
  };
})();
