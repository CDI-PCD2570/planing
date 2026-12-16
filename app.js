// สถานะของแอป (ข้อมูลจริงอยู่ใน Supabase)
let projects = [];
let PROJECT_CATALOG = [];
let barChartInstance = null;
let donutChartInstance = null;

function todayLocal() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];
}

function reportError(message, error) {
    console.error(message, error);
    showToast(`${message}: ${error.message || error}`, 'error');
}

/* =====================================================================
   BACKEND SETTINGS
===================================================================== */
function renderSettingsActivityList() {
    const projectSelect = document.getElementById('settings-project-select');
    const deptDisplay = document.getElementById('settings-project-dept');
    const listEl = document.getElementById('settings-activity-list');
    const countEl = document.getElementById('settings-activity-count');
    const errEl = document.getElementById('settings-activity-error');

    if (!projectSelect || !listEl) return;
    if (errEl) errEl.classList.add('hidden');

    const selectedProjectName = projectSelect.value;
    const catalogItem = PROJECT_CATALOG.find(item => item.project === selectedProjectName);

    if (!catalogItem) {
        if (deptDisplay) deptDisplay.textContent = '-';
        listEl.innerHTML = '';
        return;
    }

    if (deptDisplay) {
        deptDisplay.textContent = catalogItem.lockedDepartment || 'เลือกกลุ่มงานได้อิสระ';
    }

    const activities = catalogItem.activities || [];
    if (countEl) {
        countEl.textContent = `${activities.length} กิจกรรม`;
    }

    const defaultItem = DEFAULT_PROJECT_CATALOG.find(d => d.project === selectedProjectName);
    const defaultActivities = defaultItem ? defaultItem.activities : [];

    listEl.innerHTML = activities.map((act, idx) => {
        const isDefault = defaultActivities.includes(act);
        const badgeHTML = isDefault
            ? `<span class="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-200/70 text-slate-600 shrink-0">ค่าเริ่มต้น</span>`
            : `<span class="text-[10px] font-semibold px-2 py-0.5 rounded bg-teal-100 text-teal-800 shrink-0">เพิ่มใหม่</span>`;

        const deleteBtnHTML = activities.length > 1
            ? `<button type="button" onclick="handleDeleteActivitySetting(${idx})" class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0" title="ลบกิจกรรมนี้">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
               </button>`
            : '';

        return `
            <li class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-teal-200 transition-colors">
                <div class="flex items-start gap-2.5 min-w-0">
                    <span class="w-5 h-5 rounded-full bg-navy-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span>
                    <span class="text-sm text-slate-800 font-medium leading-snug">${escapeHTML(act)}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    ${badgeHTML}
                    ${deleteBtnHTML}
                </div>
            </li>
        `;
    }).join('');

    lucide.createIcons();
}

function refreshCatalogUI() {
    const saved = ['inline', 'modal'].map(prefix => ({
        prefix,
        title: document.getElementById(`${prefix}-title`).value,
        activity: document.getElementById(`${prefix}-activity`).value,
        dept: document.getElementById(`${prefix}-dept`).value
    }));
    populateProjectDropdowns();
    saved.forEach(({ prefix, title, activity, dept }) => {
        const select = document.getElementById(`${prefix}-title`);
        if (title) {
            // คงรายการเดิมที่กำลังแก้ไขไว้ แม้ไม่อยู่ในแคตตาล็อกแล้ว
            if (!Array.from(select.options).some(o => o.value === title)) select.add(new Option(title, title));
            select.value = title;
        }
        handleProjectCascade(prefix, activity || null, dept || null);
    });
    renderSettingsActivityList();
}

async function handleAddActivitySetting(event) {
    event.preventDefault();
    const projectSelect = document.getElementById('settings-project-select');
    const inputEl = document.getElementById('settings-new-activity');
    const errEl = document.getElementById('settings-activity-error');
    const name = inputEl.value.trim();
    const item = PROJECT_CATALOG.find(i => i.project === projectSelect.value);

    if (!item || !name || item.activities.includes(name)) {
        errEl.classList.remove('hidden');
        inputEl.focus();
        return;
    }

    try {
        const activities = [...item.activities, name];
        await api.updateActivities(item.project, activities);
        item.activities = activities;
        inputEl.value = '';
        refreshCatalogUI();
        showToast(`เพิ่มกิจกรรม "${name}" เรียบร้อยแล้ว`, 'success');
    } catch (e) {
        reportError('เพิ่มกิจกรรมไม่สำเร็จ', e);
    }
}

async function handleDeleteActivitySetting(activityIndex) {
    const projectName = document.getElementById('settings-project-select').value;
    const item = PROJECT_CATALOG.find(i => i.project === projectName);
    if (!item || item.activities.length <= 1) return;

    const name = item.activities[activityIndex];
    if (!confirm(`ลบกิจกรรม "${name}" ใช่หรือไม่`)) return;

    try {
        const activities = item.activities.filter((_, i) => i !== activityIndex);
        await api.updateActivities(item.project, activities);
        item.activities = activities;
        refreshCatalogUI();
        showToast(`ลบกิจกรรม "${name}" แล้ว`, 'info');
    } catch (e) {
        reportError('ลบกิจกรรมไม่สำเร็จ', e);
    }
}

async function handleAddProjectSetting(event) {
    event.preventDefault();
    const nameInput = document.getElementById('settings-new-project-name');
    const firstActInput = document.getElementById('settings-new-project-first-act');
    const errEl = document.getElementById('settings-project-error');
    const projName = nameInput.value.trim();
    const firstAct = firstActInput.value.trim();

    if (!projName || !firstAct || PROJECT_CATALOG.some(p => p.project === projName)) {
        errEl.classList.remove('hidden');
        return;
    }
    errEl.classList.add('hidden');

    const item = {
        project: projName,
        activities: [firstAct],
        lockedDepartment: document.getElementById('settings-new-project-dept').value,
        sortOrder: Math.min(0, ...PROJECT_CATALOG.map(p => p.sortOrder)) - 1
    };

    try {
        await api.insertCatalogItem(item, item.sortOrder);
        PROJECT_CATALOG.unshift(item);
        refreshCatalogUI();
        document.getElementById('settings-project-select').value = projName;
        renderSettingsActivityList();
        nameInput.value = '';
        firstActInput.value = '';
        showToast(`เพิ่มโครงการ "${projName}" เรียบร้อยแล้ว`, 'success');
    } catch (e) {
        reportError('เพิ่มโครงการไม่สำเร็จ', e);
    }
}

// คืนค่าโครงการเริ่มต้น โดยไม่ลบโครงการที่ผู้ใช้เพิ่มเอง
async function restoreDefaultCatalog() {
    if (!confirm('คืนค่ากิจกรรมของโครงการเริ่มต้นใช่หรือไม่ (โครงการที่เพิ่มเองจะยังอยู่)')) return;
    try {
        await api.upsertCatalog(DEFAULT_PROJECT_CATALOG);
        PROJECT_CATALOG = await api.listCatalog();
        refreshCatalogUI();
        showToast('คืนค่าโครงการเริ่มต้นเรียบร้อยแล้ว', 'info');
    } catch (e) {
        reportError('คืนค่าไม่สำเร็จ', e);
    }
}

/* =====================================================================
   CASCADING DROPDOWNS & AUTO-LOCK DEPARTMENT LOGIC
===================================================================== */
/**
 * เติมรายการโครงการทั้งหมดลงใน Dropdown ทั้งฟอร์ม Inline, Modal และ Settings
 */
function populateProjectDropdowns() {
    const optionsHTML = PROJECT_CATALOG.map(item =>
        `<option value="${escapeHTML(item.project)}">${escapeHTML(item.project)}</option>`
    ).join('');

    ['inline-title', 'modal-title', 'settings-project-select'].forEach(selectId => {
        const el = document.getElementById(selectId);
        if (!el) return;
        const prevVal = el.value;
        el.innerHTML = optionsHTML;
        if (prevVal && Array.from(el.options).some(opt => opt.value === prevVal)) {
            el.value = prevVal;
        }
    });
}

/**
 * จัดการเมื่อมีการเปลี่ยน "ชื่อรายการ / โครงการ"
 * - อัปเดตตัวเลือกในช่อง "กิจกรรม" ให้ตรงกับโครงการนั้น
 * - ตั้งค่า "กลุ่มงานที่รับผิดชอบ" และล็อคช่องอัตโนมัติหากโครงการมีกลุ่มงานกำหนดไว้
 */
function handleProjectCascade(prefix, preferredActivity = null, preferredDept = null) {
    const projectSelect = document.getElementById(`${prefix}-title`);
    const activitySelect = document.getElementById(`${prefix}-activity`);
    const deptSelect = document.getElementById(`${prefix}-dept`);
    const lockBadge = document.getElementById(`${prefix}-dept-lock-badge`);
    const lockNote = document.getElementById(`${prefix}-dept-lock-note`);

    if (!projectSelect || !activitySelect || !deptSelect) return;

    const selectedProjectName = projectSelect.value;
    const catalogItem = PROJECT_CATALOG.find(item => item.project === selectedProjectName);

    // 1. Populate Activity Dropdown
    const activities = catalogItem && Array.isArray(catalogItem.activities) && catalogItem.activities.length > 0
        ? catalogItem.activities
        : ["ดำเนินโครงการ/กิจกรรมหลัก"];

    activitySelect.innerHTML = activities.map(act =>
        `<option value="${escapeHTML(act)}">${escapeHTML(act)}</option>`
    ).join('');

    // If editing an existing record and its activity is not in catalog, append it safely
    if (preferredActivity) {
        const exists = activities.includes(preferredActivity);
        if (!exists) {
            const opt = document.createElement('option');
            opt.value = preferredActivity;
            opt.textContent = preferredActivity;
            activitySelect.appendChild(opt);
        }
        activitySelect.value = preferredActivity;
    }

    // 2. Auto-select & Lock/Unlock Responsible Department
    if (catalogItem && catalogItem.lockedDepartment) {
        deptSelect.value = catalogItem.lockedDepartment;
        deptSelect.disabled = true;
        if (lockBadge) lockBadge.classList.remove('hidden');
        if (lockNote) lockNote.classList.remove('hidden');
    } else {
        deptSelect.disabled = false;
        if (preferredDept) {
            deptSelect.value = preferredDept;
        }
        if (lockBadge) lockBadge.classList.add('hidden');
        if (lockNote) lockNote.classList.add('hidden');
    }

    lucide.createIcons();
}

/**
 * ยืนยันการล็อคกลุ่มงานที่รับผิดชอบเมื่อมีการเลือกกิจกรรม
 */
function handleActivityCascade(prefix) {
    const projectSelect = document.getElementById(`${prefix}-title`);
    const deptSelect = document.getElementById(`${prefix}-dept`);
    if (!projectSelect || !deptSelect) return;

    const catalogItem = PROJECT_CATALOG.find(item => item.project === projectSelect.value);
    if (catalogItem && catalogItem.lockedDepartment) {
        deptSelect.value = catalogItem.lockedDepartment;
        deptSelect.disabled = true;
    }
}

/* =====================================================================
   DATA LOADING
===================================================================== */
async function loadData() {
    let [catalog, records] = await Promise.all([api.listCatalog(), api.listProjects()]);

    // ฐานข้อมูลว่าง: ใส่โครงการเริ่มต้นให้ครั้งแรก
    if (catalog.length === 0) {
        await api.upsertCatalog(DEFAULT_PROJECT_CATALOG);
        catalog = await api.listCatalog();
    }

    PROJECT_CATALOG = catalog;
    projects = records;
    refreshCatalogUI();
    refreshAllViews();
}

async function reloadData() {
    try {
        await loadData();
        showToast('โหลดข้อมูลล่าสุดแล้ว', 'info');
    } catch (e) {
        reportError('โหลดข้อมูลไม่สำเร็จ', e);
    }
}

/**
 * ตั้งค่าวันที่ปัจจุบันเป็นค่าเริ่มต้นในช่อง Date Picker
 */
function setDefaultFormDates() {
    const today = todayLocal();
    const inlineDate = document.getElementById('inline-date');
    const modalDate = document.getElementById('modal-date');
    if (inlineDate && !inlineDate.value) inlineDate.value = today;
    if (modalDate && !modalDate.value) modalDate.value = today;
}

/**
 * อัปเดตการแสดงผลทุกส่วนของแอปพลิเคชันให้ตรงกัน
 */
function refreshAllViews() {
    updateDashboardKPIs();
    renderCharts();
    renderDashboardRecentTable();
    renderPrintReportTable();
    renderTrackingTable();
    lucide.createIcons();
}

/* =====================================================================
   NAVIGATION & TABS LOGIC
===================================================================== */
function switchTab(tabName) {
    const views = ['dashboard', 'tracking', 'form', 'settings'];
    views.forEach(v => {
        const active = v === tabName;
        document.getElementById(`view-${v}`).classList.toggle('hidden', !active);
        [`nav-${v}`, `mob-nav-${v}`].forEach(id => {
            const btn = document.getElementById(id);
            ['bg-teal-600', 'text-white'].forEach(c => btn.classList.toggle(c, active));
            ['text-slate-300', 'hover:bg-navy-800'].forEach(c => btn.classList.toggle(c, !active));
        });
    });

    if (tabName === 'dashboard') {
        renderCharts();
    } else if (tabName === 'form') {
        handleProjectCascade('inline', document.getElementById('inline-activity')?.value);
    } else if (tabName === 'settings') {
        renderSettingsActivityList();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleMobileMenu() {
    const menu = document.getElementById('mobile-menu');
    menu.classList.toggle('hidden');
}

/* =====================================================================
   DASHBOARD KPIs & CHARTS (Chart.js)
===================================================================== */
function updateDashboardKPIs() {
    const total = projects.length;
    const inProgress = projects.filter(p => p.status === 'กำลังดำเนินการ').length;
    const completed = projects.filter(p => p.status === 'เสร็จสิ้น').length;
    const pending = projects.filter(p => p.status === 'รอดำเนินการ').length;
    const delayed = projects.filter(p => p.status === 'ล่าช้ากว่าแผน').length;
    const pendingOrDelayed = pending + delayed;

    const calcPct = (val) => total > 0 ? Math.round((val / total) * 100) : 0;

    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-inprogress').textContent = inProgress;
    document.getElementById('kpi-inprogress-pct').textContent = `${calcPct(inProgress)}%`;

    document.getElementById('kpi-completed').textContent = completed;
    document.getElementById('kpi-completed-pct').textContent = `${calcPct(completed)}%`;

    document.getElementById('kpi-pending-delayed').textContent = pendingOrDelayed;
    document.getElementById('kpi-pending-delayed-pct').textContent = `${calcPct(pendingOrDelayed)}%`;
    document.getElementById('kpi-pending-delayed-sub').textContent = `รอดำเนินการ ${pending} | ล่าช้ากว่าแผน ${delayed}`;
}

function renderCharts() {
    // 1. Prepare Data for Bar Chart (Average progress per department derived from stage)
    const deptAverages = DEPARTMENTS.map(dept => {
        const items = projects.filter(p => p.department === dept);
        if (items.length === 0) return 0;
        const sum = items.reduce((acc, cur) => acc + getStagePercent(cur.progressStage), 0);
        return Math.round(sum / items.length);
    });

    // Short labels for cleaner display on mobile/desktop
    const shortDeptLabels = DEPARTMENTS.map(d => d.replace('กลุ่มงาน', ''));

    const barCtx = document.getElementById('deptBarChart');
    if (barCtx) {
        if (barChartInstance) barChartInstance.destroy();
        barChartInstance = new Chart(barCtx, {
            type: 'bar',
            data: {
                labels: shortDeptLabels,
                datasets: [{
                    label: 'ความคืบหน้าเฉลี่ย (%)',
                    data: deptAverages,
                    backgroundColor: [
                        '#0f294a',
                        '#0d9488',
                        '#0284c7',
                        '#14b8a6',
                        '#1e3a5f',
                        '#0f766e',
                        '#334155'
                    ],
                    borderRadius: 8,
                    maxBarThickness: 38
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#0f294a',
                        titleFont: { family: 'Prompt', size: 13 },
                        bodyFont: { family: 'Noto Sans Thai', size: 13 },
                        callbacks: {
                            title: (items) => DEPARTMENTS[items[0].dataIndex],
                            label: (ctx) => ` ความคืบหน้าเฉลี่ย: ${ctx.raw}%`
                        }
                    }
                },
                scales: {
                    x: {
                        min: 0,
                        max: 100,
                        grid: { color: '#f1f5f9' },
                        ticks: {
                            callback: (val) => val + '%',
                            font: { family: 'Noto Sans Thai', size: 11 }
                        }
                    },
                    y: {
                        grid: { display: false },
                        ticks: {
                            font: { family: 'Noto Sans Thai', size: 12, weight: '500' },
                            color: '#334155'
                        }
                    }
                }
            }
        });
    }

    // 2. Prepare Data for Donut Chart (Status Breakdown)
    const statusLabels = ['เสร็จสิ้น', 'กำลังดำเนินการ', 'รอดำเนินการ', 'ล่าช้ากว่าแผน'];
    const statusCounts = statusLabels.map(st => projects.filter(p => p.status === st).length);

    const donutCtx = document.getElementById('statusDonutChart');
    if (donutCtx) {
        if (donutChartInstance) donutChartInstance.destroy();
        donutChartInstance = new Chart(donutCtx, {
            type: 'doughnut',
            data: {
                labels: statusLabels,
                datasets: [{
                    data: statusCounts,
                    backgroundColor: [
                        '#10b981', // Emerald (เสร็จสิ้น)
                        '#0ea5e9', // Sky (กำลังดำเนินการ)
                        '#94a3b8', // Slate (รอดำเนินการ)
                        '#f43f5e'  // Rose (ล่าช้ากว่าแผน)
                    ],
                    borderWidth: 3,
                    borderColor: '#ffffff',
                    hoverOffset: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '66%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            padding: 16,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            font: { family: 'Noto Sans Thai', size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: '#0f294a',
                        bodyFont: { family: 'Noto Sans Thai', size: 13 },
                        callbacks: {
                            label: (ctx) => ` ${ctx.label}: ${ctx.raw} รายการ`
                        }
                    }
                }
            }
        });
    }
}

/* =====================================================================
   HELPER UI BADGES & PROGRESS BARS
===================================================================== */
function getStatusBadgeHTML(status) {
    const styles = {
        'เสร็จสิ้น': 'bg-emerald-50 text-emerald-700 border-emerald-200',
        'กำลังดำเนินการ': 'bg-sky-50 text-sky-700 border-sky-200',
        'รอดำเนินการ': 'bg-slate-100 text-slate-700 border-slate-200',
        'ล่าช้ากว่าแผน': 'bg-rose-50 text-rose-700 border-rose-200'
    };
    const dotColors = {
        'เสร็จสิ้น': 'bg-emerald-500',
        'กำลังดำเนินการ': 'bg-sky-500',
        'รอดำเนินการ': 'bg-slate-400',
        'ล่าช้ากว่าแผน': 'bg-rose-500'
    };
    const cls = styles[status] || styles['รอดำเนินการ'];
    const dot = dotColors[status] || dotColors['รอดำเนินการ'];
    return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cls}">
        <span class="w-1.5 h-1.5 rounded-full ${dot}"></span>
        ${escapeHTML(status)}
    </span>`;
}

function getProgressBarColor(progress, status, stage) {
    if (stage === '8. ชะลอ/ยกเลิก' || status === 'ล่าช้ากว่าแผน') return 'bg-rose-500';
    if (progress >= 100 || status === 'เสร็จสิ้น' || stage === '7. เสร็จสมบูรณ์') return 'bg-emerald-500';
    if (progress >= 65) return 'bg-teal-600';
    if (progress >= 35) return 'bg-sky-500';
    return 'bg-amber-500';
}

function getStageBadgeHTML(stage) {
    let cls = 'bg-slate-100 text-slate-700 border-slate-200';
    if (stage === '7. เสร็จสมบูรณ์') {
        cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    } else if (stage === '8. ชะลอ/ยกเลิก' || stage === '2. กลุ่มงานรับคืน/แก้ไข') {
        cls = 'bg-rose-50 text-rose-700 border-rose-200';
    } else if (stage === '5. อนุมัติแล้ว' || stage === '6. อยู่ระหว่างดำเนินโครงการ/กิจกรรม') {
        cls = 'bg-teal-50 text-teal-700 border-teal-200';
    } else if (stage === '3. อยู่ระหว่างขอดำเนินการ' || stage === '4. อยู่ระหว่างตรวจสอบภายใน') {
        cls = 'bg-sky-50 text-sky-700 border-sky-200';
    } else if (stage === '1. เสนอ กง.ปสผ.') {
        cls = 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return `<span class="inline-block px-2.5 py-1 rounded-lg text-xs font-semibold border ${cls}">${escapeHTML(stage || '-')}</span>`;
}

function formatThaiDate(dateStr) {
    if (!dateStr) return '-';
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const parts = dateStr.split('-');
    if (parts.length !== 3) return escapeHTML(dateStr);
    const yearBE = parseInt(parts[0], 10) + 543;
    const monthIdx = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    return `${day} ${months[monthIdx] || ''} ${yearBE}`;
}

function escapeHTML(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/* =====================================================================
   RENDER TABLES & MOBILE/TABLET CARDS (DASHBOARD & TRACKING VIEW)
===================================================================== */
function renderDashboardRecentTable() {
    const tbody = document.getElementById('dashboard-recent-tbody');
    const cardsContainer = document.getElementById('dashboard-recent-cards');
    const sorted = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);

    if (cardsContainer) {
        cardsContainer.innerHTML = sorted.map(item => {
            const pct = getStagePercent(item.progressStage);
            const barColor = getProgressBarColor(pct, item.status, item.progressStage);
            return `
                <div class="p-4 space-y-3 hover:bg-slate-50/70 transition-colors">
                    <div class="flex items-start justify-between gap-2">
                        <span class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                            ${escapeHTML(item.department)}
                        </span>
                        <div class="shrink-0">${getStatusBadgeHTML(item.status)}</div>
                    </div>
                    <div>
                        <h4 class="font-semibold text-sm text-navy-900 leading-snug">${escapeHTML(item.title)}</h4>
                        ${item.activity ? `<p class="text-xs font-medium text-teal-700 mt-1">กิจกรรม: ${escapeHTML(item.activity)}</p>` : ''}
                    </div>
                    <div class="space-y-1.5">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-semibold text-slate-700">${escapeHTML(item.progressStage)}</span>
                            <span class="font-bold text-navy-900">${pct}%</span>
                        </div>
                        <div class="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                            <div class="${barColor} h-1.5 rounded-full" style="width: ${pct}%"></div>
                        </div>
                    </div>
                    <div class="flex items-center justify-between pt-1">
                        <span class="text-[11px] text-slate-400">อัปเดต: ${formatThaiDate(item.updatedAt)}</span>
                        <button onclick="openDetailModal('${item.id}')" class="px-3 py-1.5 min-h-[36px] bg-teal-50 text-teal-700 hover:bg-teal-100 font-medium text-xs rounded-lg transition-colors inline-flex items-center gap-1">
                            <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                            ดูรายละเอียด
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    if (!tbody) return;

    tbody.innerHTML = sorted.map(item => {
        const pct = getStagePercent(item.progressStage);
        const barColor = getProgressBarColor(pct, item.status, item.progressStage);
        const activityTag = item.activity
            ? `<div class="text-xs font-medium text-teal-700 mt-0.5 line-clamp-1">กิจกรรม: ${escapeHTML(item.activity)}</div>`
            : '';
        return `
            <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="py-3.5 px-6 font-medium text-navy-900">
                    <div class="line-clamp-1">${escapeHTML(item.title)}</div>
                    ${activityTag}
                    <div class="text-xs text-slate-400 mt-0.5">อัปเดต: ${formatThaiDate(item.updatedAt)}</div>
                </td>
                <td class="py-3.5 px-4 text-slate-600 text-xs sm:text-sm">${escapeHTML(item.department)}</td>
                <td class="py-3.5 px-4 min-w-[200px]">
                    <div class="text-xs font-semibold text-slate-700 mb-1.5">${escapeHTML(item.progressStage)}</div>
                    <div class="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                        <div class="${barColor} h-1.5 rounded-full" style="width: ${pct}%"></div>
                    </div>
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap">${getStatusBadgeHTML(item.status)}</td>
                <td class="py-3.5 px-6 text-right whitespace-nowrap">
                    <button onclick="openDetailModal('${item.id}')" class="text-teal-600 hover:text-teal-800 font-medium text-xs px-2.5 py-1.5 rounded-lg hover:bg-teal-50 transition-colors">
                        ดูรายละเอียด
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * สร้างตารางรายงานฉบับสมบูรณ์สำหรับสั่งพิมพ์หน้าแดชบอร์ด (แสดงครบทุกโครงการ/กิจกรรมและรายละเอียดทั้งหมด)
 */
function renderPrintReportTable() {
    const tbody = document.getElementById('print-all-projects-tbody');
    const dateEl = document.getElementById('print-report-date');
    const totalBadgeEl = document.getElementById('print-report-total-badge');
    const summaryCountEl = document.getElementById('print-table-summary-count');

    if (!tbody) return;

    const todayStr = todayLocal();
    if (dateEl) dateEl.textContent = `วันที่พิมพ์รายงาน: ${formatThaiDate(todayStr)}`;
    if (totalBadgeEl) totalBadgeEl.textContent = `จำนวนรายการทั้งหมด: ${projects.length} รายการ`;
    if (summaryCountEl) summaryCountEl.textContent = `รวมทั้งสิ้น ${projects.length} รายการ`;

    const sorted = [...projects].sort((a, b) => a.department.localeCompare(b.department, 'th'));

    if (sorted.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 16px;">ไม่มีข้อมูลโครงการ/กิจกรรมในระบบ</td></tr>`;
        return;
    }

    tbody.innerHTML = sorted.map((item, index) => {
        const pct = getStagePercent(item.progressStage);
        const execText = item.executionType ? `ดำเนินการ: ${escapeHTML(item.executionType)}` : 'ดำเนินการ: -';
        const closeText = item.closingType ? `ปิดงาน: ${escapeHTML(item.closingType)}` : 'ปิดงาน: -';

        return `
            <tr>
                <td style="text-align: center; font-weight: 600;">${index + 1}</td>
                <td>
                    <div style="font-weight: 700; color: #091a32;">${escapeHTML(item.title)}</div>
                    ${item.activity ? `<div style="color: #0f766e; margin-top: 3px;"><strong>กิจกรรม:</strong> ${escapeHTML(item.activity)}</div>` : ''}
                </td>
                <td>${escapeHTML(item.department)}</td>
                <td>
                    <div style="font-weight: 600;">${escapeHTML(item.progressStage || '-')}</div>
                    <div style="color: #475569; font-size: 8.5pt; margin-top: 2px;">ความคืบหน้า: ${pct}%</div>
                </td>
                <td>
                    <div>${execText}</div>
                    <div style="margin-top: 2px;">${closeText}</div>
                </td>
                <td style="font-weight: 700;">${escapeHTML(item.status)}</td>
                <td style="white-space: nowrap;">${formatThaiDate(item.updatedAt)}</td>
                <td>${escapeHTML(item.details || '-')}</td>
            </tr>
        `;
    }).join('');
}

/**
 * สั่งพิมพ์รายงานหน้าแดชบอร์ด
 */
function printDashboardReport() {
    renderPrintReportTable();
    // Resize charts cleanly before triggering print dialog
    if (barChartInstance) barChartInstance.resize();
    if (donutChartInstance) donutChartInstance.resize();
    setTimeout(() => {
        window.print();
    }, 150);
}

function renderTrackingTable() {
    const tbody = document.getElementById('tracking-tbody');
    const cardsContainer = document.getElementById('tracking-cards-container');
    const emptyState = document.getElementById('tracking-empty-state');
    const countLabel = document.getElementById('table-count-label');
    if (!tbody && !cardsContainer) return;

    const searchVal = (document.getElementById('filter-search')?.value || '').trim().toLowerCase();
    const deptVal = document.getElementById('filter-dept')?.value || 'all';
    const statusVal = document.getElementById('filter-status')?.value || 'all';
    const stageVal = document.getElementById('filter-stage')?.value || 'all';
    const execVal = document.getElementById('filter-execution')?.value || 'all';

    const filtered = projects.filter(item => {
        const matchSearch = !searchVal ||
            item.title.toLowerCase().includes(searchVal) ||
            (item.activity && item.activity.toLowerCase().includes(searchVal)) ||
            (item.details && item.details.toLowerCase().includes(searchVal)) ||
            item.department.toLowerCase().includes(searchVal) ||
            (item.progressStage && item.progressStage.toLowerCase().includes(searchVal));
        const matchDept = deptVal === 'all' || item.department === deptVal;
        const matchStatus = statusVal === 'all' || item.status === statusVal;
        const matchStage = stageVal === 'all' || item.progressStage === stageVal;
        const matchExec = execVal === 'all' || item.executionType === execVal;
        return matchSearch && matchDept && matchStatus && matchStage && matchExec;
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    if (countLabel) {
        countLabel.textContent = `แสดง ${filtered.length} จากทั้งหมด ${projects.length} รายการ`;
    }

    if (filtered.length === 0) {
        if (tbody) tbody.innerHTML = '';
        if (cardsContainer) cardsContainer.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    // 1. Render Mobile & Tablet Cards (< lg)
    if (cardsContainer) {
        cardsContainer.innerHTML = filtered.map(item => {
            const pct = getStagePercent(item.progressStage);
            const barColor = getProgressBarColor(pct, item.status, item.progressStage);
            const execBadge = item.executionType
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200/80 text-[11px] font-medium">${escapeHTML(item.executionType)}</span>`
                : '';
            const closeBadge = item.closingType
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[11px] font-medium">${escapeHTML(item.closingType)}</span>`
                : '';

            return `
                <div class="p-4 sm:p-5 space-y-3.5 hover:bg-slate-50/70 transition-colors">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                            ${escapeHTML(item.department)}
                        </span>
                        ${getStatusBadgeHTML(item.status)}
                    </div>

                    <div>
                        <h3 class="font-bold text-sm sm:text-base text-navy-900 leading-snug">
                            ${escapeHTML(item.title)}
                        </h3>
                        ${item.activity ? `
                            <div class="mt-1.5 inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50/80 text-teal-800 border border-teal-200/70 text-xs font-medium">
                                <i data-lucide="git-branch" class="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5"></i>
                                <span>${escapeHTML(item.activity)}</span>
                            </div>
                        ` : ''}
                    </div>

                    <div class="p-3 bg-slate-50 rounded-xl border border-slate-200/60 space-y-2">
                        <div class="flex flex-wrap items-center justify-between gap-1.5">
                            ${getStageBadgeHTML(item.progressStage)}
                            <span class="text-xs font-bold text-navy-900">${pct}%</span>
                        </div>
                        <div class="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                            <div class="${barColor} h-2 rounded-full transition-all duration-300" style="width: ${pct}%"></div>
                        </div>
                        ${(execBadge || closeBadge) ? `
                            <div class="flex flex-wrap items-center gap-1.5 pt-1">
                                ${execBadge}
                                ${closeBadge}
                            </div>
                        ` : ''}
                    </div>

                    ${item.details ? `
                        <p class="text-xs text-slate-600 line-clamp-2 leading-relaxed">${escapeHTML(item.details)}</p>
                    ` : ''}

                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 border-t border-slate-100">
                        <span class="text-xs text-slate-400">อัปเดตล่าสุด: ${formatThaiDate(item.updatedAt)}</span>
                        <div class="grid grid-cols-2 sm:flex items-center gap-2">
                            <button onclick="openDetailModal('${item.id}')" class="justify-center px-3 py-2 min-h-[40px] bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5">
                                <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                                รายละเอียด
                            </button>
                            <button onclick="openFormModal('${item.id}')" class="justify-center px-3 py-2 min-h-[40px] bg-navy-900 text-white hover:bg-navy-800 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5">
                                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                                แก้ไข
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // 2. Render Desktop Table (>= lg)
    if (tbody) {
        tbody.innerHTML = filtered.map(item => {
            const pct = getStagePercent(item.progressStage);
            const barColor = getProgressBarColor(pct, item.status, item.progressStage);
            const execBadge = item.executionType
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200/80 text-[11px] font-medium">${escapeHTML(item.executionType)}</span>`
                : `<span class="text-[11px] text-slate-400">-</span>`;
            const closeBadge = item.closingType
                ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[11px] font-medium">${escapeHTML(item.closingType)}</span>`
                : '';
            const activityBadge = item.activity
                ? `<div class="mt-1.5 inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50/80 text-teal-800 border border-teal-200/70 text-xs font-medium">
                    <i data-lucide="git-branch" class="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5"></i>
                    <span>${escapeHTML(item.activity)}</span>
                   </div>`
                : '';

            return `
                <tr class="hover:bg-slate-50 transition-colors group">
                    <td class="py-4 px-6">
                        <div class="font-semibold text-navy-900 group-hover:text-teal-700 transition-colors">
                            ${escapeHTML(item.title)}
                        </div>
                        ${activityBadge}
                        <div class="flex items-center gap-2 text-xs text-slate-400 mt-1.5">
                            <span>อัปเดต: ${formatThaiDate(item.updatedAt)}</span>
                            <span>•</span>
                            <span class="line-clamp-1">${escapeHTML(item.details || 'ไม่มีรายละเอียดเพิ่มเติม')}</span>
                        </div>
                    </td>
                    <td class="py-4 px-4">
                        <span class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                            ${escapeHTML(item.department)}
                        </span>
                    </td>
                    <td class="py-4 px-4">
                        <div class="mb-1.5">${getStageBadgeHTML(item.progressStage)}</div>
                        <div class="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                            <div class="${barColor} h-1.5 rounded-full transition-all duration-300" style="width: ${pct}%"></div>
                        </div>
                    </td>
                    <td class="py-4 px-4">
                        <div class="flex flex-col items-start gap-1">
                            ${execBadge}
                            ${closeBadge}
                        </div>
                    </td>
                    <td class="py-4 px-4 whitespace-nowrap">
                        ${getStatusBadgeHTML(item.status)}
                    </td>
                    <td class="py-4 px-6 text-right whitespace-nowrap">
                        <div class="inline-flex items-center gap-1.5">
                            <button onclick="openDetailModal('${item.id}')" class="px-3 py-1.5 bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1" title="ดูรายละเอียด">
                                <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                                รายละเอียด
                            </button>
                            <button onclick="openFormModal('${item.id}')" class="px-3 py-1.5 bg-navy-900/5 hover:bg-navy-900 text-navy-900 hover:text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1" title="แก้ไขข้อมูล">
                                <i data-lucide="edit-2" class="w-3.5 h-3.5"></i>
                                แก้ไข
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    lucide.createIcons();
}

function resetFilters() {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-dept').value = 'all';
    document.getElementById('filter-status').value = 'all';
    document.getElementById('filter-stage').value = 'all';
    document.getElementById('filter-execution').value = 'all';
    renderTrackingTable();
}

/* =====================================================================
   FORM SYNCHRONIZATION, VALIDATION & SUBMISSION (MODAL & INLINE)
===================================================================== */
function syncStatusFromStage(prefix) {
    const stageEl = document.getElementById(`${prefix}-stage`);
    const statusEl = document.getElementById(`${prefix}-status`);
    if (!stageEl || !statusEl) return;

    const found = PROGRESS_STAGES.find(s => s.label === stageEl.value);
    if (found && found.defaultStatus) {
        statusEl.value = found.defaultStatus;
    }
}

function openFormModal(projectId = null) {
    const modal = document.getElementById('form-modal');
    const heading = document.getElementById('modal-form-heading');
    const errorEl = document.getElementById('modal-title-error');
    const actErrorEl = document.getElementById('modal-activity-error');
    errorEl.classList.add('hidden');
    if (actErrorEl) actErrorEl.classList.add('hidden');

    const titleSelect = document.getElementById('modal-title');

    if (projectId) {
        const item = projects.find(p => p.id === projectId);
        if (!item) return;

        heading.textContent = 'แก้ไขข้อมูลโครงการ / รายงานความคืบหน้า';
        document.getElementById('modal-id').value = item.id;

        // Ensure option exists in dropdown even if legacy data
        const exists = Array.from(titleSelect.options).some(opt => opt.value === item.title);
        if (!exists) {
            const opt = document.createElement('option');
            opt.value = item.title;
            opt.textContent = item.title;
            titleSelect.appendChild(opt);
        }
        titleSelect.value = item.title;

        // Trigger cascade with saved activity & department
        handleProjectCascade('modal', item.activity, item.department);

        document.getElementById('modal-date').value = item.updatedAt;
        document.getElementById('modal-stage').value = item.progressStage || '1. เสนอ กง.ปสผ.';
        document.getElementById('modal-status').value = item.status;
        document.getElementById('modal-execution').value = item.executionType || '';
        document.getElementById('modal-closing').value = item.closingType || '';
        document.getElementById('modal-details').value = item.details || '';
    } else {
        heading.textContent = 'บันทึกข้อมูลโครงการ / รายงานผลใหม่';
        document.getElementById('modal-id').value = '';
        titleSelect.value = PROJECT_CATALOG[0].project;
        handleProjectCascade('modal');

        document.getElementById('modal-date').value = todayLocal();
        document.getElementById('modal-stage').value = '1. เสนอ กง.ปสผ.';
        document.getElementById('modal-status').value = 'รอดำเนินการ';
        document.getElementById('modal-execution').value = '';
        document.getElementById('modal-closing').value = '';
        document.getElementById('modal-details').value = '';
    }

    modal.classList.remove('hidden');
    lucide.createIcons();
}

function closeFormModal() {
    document.getElementById('form-modal').classList.add('hidden');
}

function resetInlineForm() {
    document.getElementById('inline-id').value = '';
    const titleSelect = document.getElementById('inline-title');
    titleSelect.value = PROJECT_CATALOG[0].project;
    handleProjectCascade('inline');

    document.getElementById('inline-title-error').classList.add('hidden');
    const actError = document.getElementById('inline-activity-error');
    if (actError) actError.classList.add('hidden');

    document.getElementById('inline-date').value = todayLocal();
    document.getElementById('inline-stage').value = '1. เสนอ กง.ปสผ.';
    document.getElementById('inline-status').value = 'รอดำเนินการ';
    document.getElementById('inline-execution').value = '';
    document.getElementById('inline-closing').value = '';
    document.getElementById('inline-details').value = '';
}

async function handleFormSubmit(event, prefix) {
    event.preventDefault();

    const field = name => document.getElementById(`${prefix}-${name}`);
    const check = name => {
        const ok = Boolean(field(name).value.trim());
        field(`${name}-error`).classList.toggle('hidden', ok);
        field(name).classList.toggle('border-rose-500', !ok);
        if (!ok) field(name).focus();
        return ok;
    };
    if (!check('title') || !check('activity')) return;

    const id = field('id').value.trim();
    const title = field('title').value.trim();
    const activity = field('activity').value.trim();
    const date = field('date').value || todayLocal();
    const stage = field('stage').value;
    const status = field('status').value;
    const details = field('details').value.trim();
    const catalogItem = PROJECT_CATALOG.find(c => c.project === title);
    const prev = id ? projects.find(p => p.id === id) : null;

    if (id && !prev) {
        showToast('ไม่พบรายการนี้แล้ว อาจถูกลบโดยผู้ใช้อื่น', 'error');
        return;
    }

    const note = details
        ? details.substring(0, 120)
        : prev
            ? `อัปเดตขั้นตอนเป็น "${stage}" (กิจกรรม: ${activity})`
            : `สร้างรายการใหม่: ${activity} (${stage})`;

    const record = {
        id: id || `PRJ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        activity,
        department: catalogItem?.lockedDepartment || field('dept').value,
        updatedAt: date,
        progressStage: stage,
        status,
        executionType: field('execution').value,
        closingType: field('closing').value,
        details,
        history: [{ date, status, stage, note }, ...(prev?.history || [])]
    };

    const button = event.target.querySelector('[type="submit"]');
    button.disabled = true;
    try {
        if (prev) {
            const saved = await api.updateProject(record);
            projects = projects.map(p => (p.id === id ? saved : p));
        } else {
            const saved = await api.insertProject(record);
            projects = [saved, ...projects.filter(p => p.id !== saved.id)];
        }
        refreshAllViews();
        showToast('บันทึกข้อมูลเรียบร้อยแล้ว', 'success');
        if (prefix === 'modal') {
            closeFormModal();
        } else {
            resetInlineForm();
            switchTab('tracking');
        }
    } catch (e) {
        reportError('บันทึกไม่สำเร็จ', e);
    } finally {
        button.disabled = false;
    }
}

/* =====================================================================
   DETAIL MODAL & DELETE ACTION
===================================================================== */
function openDetailModal(projectId) {
    const item = projects.find(p => p.id === projectId);
    if (!item) return;

    const pct = getStagePercent(item.progressStage);

    document.getElementById('detail-dept-badge').textContent = item.department;
    document.getElementById('detail-title').textContent = item.title;

    const actSub = document.getElementById('detail-activity-subtitle');
    if (actSub) {
        actSub.querySelector('span').textContent = item.activity ? `กิจกรรม: ${item.activity}` : 'กิจกรรม: ดำเนินโครงการหลัก';
    }

    document.getElementById('detail-status-badge').innerHTML = getStatusBadgeHTML(item.status);
    document.getElementById('detail-date').querySelector('span').textContent = formatThaiDate(item.updatedAt);

    document.getElementById('detail-progress-text').textContent = `${pct}%`;
    document.getElementById('detail-stage-text').textContent = item.progressStage || '-';
    const bar = document.getElementById('detail-progress-bar');
    bar.style.width = `${pct}%`;
    bar.className = `h-2.5 rounded-full transition-all duration-500 ${getProgressBarColor(pct, item.status, item.progressStage)}`;

    document.getElementById('detail-execution-text').textContent = item.executionType || 'ยังไม่ระบุ / รอดำเนินการ';
    document.getElementById('detail-closing-text').textContent = item.closingType || 'ยังไม่ระบุ / อยู่ระหว่างดำเนินการ';

    document.getElementById('detail-description').textContent = item.details || 'ยังไม่มีรายละเอียดผลการดำเนินงาน';

    // Render History Log
    const historyList = document.getElementById('detail-history-list');
    const logs = item.history && item.history.length > 0 ? item.history : [{
        date: item.updatedAt,
        status: item.status,
        stage: item.progressStage,
        note: 'บันทึกข้อมูลเข้าระบบ'
    }];

    historyList.innerHTML = logs.map((log, i) => `
        <div class="flex items-start gap-3 p-3 rounded-xl ${i === 0 ? 'bg-teal-50/60 border border-teal-100' : 'bg-slate-50 border border-slate-100'}">
            <div class="mt-1 w-2 h-2 rounded-full ${i === 0 ? 'bg-teal-600' : 'bg-slate-400'} shrink-0"></div>
            <div class="flex-grow">
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-bold text-slate-800">${formatThaiDate(log.date)}</span>
                    <span class="font-semibold text-teal-700">${escapeHTML(log.stage || log.status)}</span>
                </div>
                <p class="text-xs text-slate-600 mt-1">${escapeHTML(log.note)}</p>
            </div>
        </div>
    `).join('');

    // Bind Edit & Delete buttons
    document.getElementById('detail-edit-btn').onclick = () => {
        closeDetailModal();
        openFormModal(item.id);
    };

    document.getElementById('detail-delete-btn').onclick = () => {
        deleteProject(item.id);
    };

    document.getElementById('detail-modal').classList.remove('hidden');
    lucide.createIcons();
}

function closeDetailModal() {
    document.getElementById('detail-modal').classList.add('hidden');
}

async function deleteProject(id) {
    if (!confirm('ยืนยันการลบรายการนี้ใช่หรือไม่')) return;
    try {
        await api.deleteProject(id);
        projects = projects.filter(p => p.id !== id);
        closeDetailModal();
        refreshAllViews();
        showToast('ลบรายการแล้ว', 'info');
    } catch (e) {
        reportError('ลบไม่สำเร็จ', e);
    }
}



/* =====================================================================
   EXPORT TO CSV (UTF-8 WITH BOM FOR THAI EXCEL COMPATIBILITY)
===================================================================== */
function exportToCSV() {
    if (projects.length === 0) {
        showToast('ไม่มีข้อมูลสำหรับส่งออกรายงาน', 'error');
        return;
    }

    const headers = [
        'รหัสโครงการ',
        'ชื่อรายการ / โครงการ',
        'กิจกรรม',
        'กลุ่มงานที่รับผิดชอบ',
        'ระดับความคืบหน้า',
        'รูปแบบการดำเนินการ / การเบิกจ่าย',
        'การปิดงาน / การเงินและระบบ BPM',
        'สถานะภาพรวม',
        'วันที่อัปเดตล่าสุด',
        'รายละเอียดผลการดำเนินงาน / ปัญหาและอุปสรรค'
    ];

    const escapeCSV = (val) => {
        // กัน Excel ตีความข้อความเป็นสูตร
        const str = String(val ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""');
        return `"${str}"`;
    };

    const rows = projects.map(p => [
        escapeCSV(p.id),
        escapeCSV(p.title),
        escapeCSV(p.activity || '-'),
        escapeCSV(p.department),
        escapeCSV(p.progressStage),
        escapeCSV(p.executionType || '-'),
        escapeCSV(p.closingType || '-'),
        escapeCSV(p.status),
        escapeCSV(p.updatedAt),
        escapeCSV(p.details)
    ].join(','));

    // Add UTF-8 BOM (\uFEFF) so Microsoft Excel opens Thai characters cleanly
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    const dateStamp = todayLocal();
    link.setAttribute('href', url);
    link.setAttribute('download', `CDI_PCD_Report_${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('ดาวน์โหลดไฟล์รายงาน CSV เรียบร้อยแล้ว', 'success');
}

/* =====================================================================
   TOAST NOTIFICATION SYSTEM (NO ALERT() USED)
===================================================================== */
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
        success: 'bg-navy-900 border-teal-500 text-white',
        info: 'bg-navy-800 border-sky-400 text-white',
        error: 'bg-rose-900 border-rose-500 text-white'
    };

    const icons = {
        success: 'check-circle-2',
        info: 'info',
        error: 'alert-circle'
    };

    const iconColors = {
        success: 'text-teal-400',
        info: 'text-sky-400',
        error: 'text-rose-400'
    };

    const toast = document.createElement('div');
    toast.className = `toast-enter pointer-events-auto flex items-center gap-3 px-4 py-3.5 rounded-xl shadow-xl border-l-4 ${colors[type] || colors.success}`;
    toast.innerHTML = `
        <i data-lucide="${icons[type] || 'check-circle-2'}" class="w-5 h-5 ${iconColors[type] || 'text-teal-400'} shrink-0"></i>
        <span class="text-sm font-medium leading-snug">${escapeHTML(message)}</span>
    `;

    container.appendChild(toast);
    lucide.createIcons();

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        toast.style.transition = 'all 0.3s ease-in';
        setTimeout(() => toast.remove(), 300);
    }, type === 'error' ? 7000 : 3500);
}

/* =====================================================================
   เริ่มต้นแอป
===================================================================== */
document.addEventListener('DOMContentLoaded', async () => {
    lucide.createIcons();
    setDefaultFormDates();
    try {
        await loadData();
    } catch (e) {
        reportError('เชื่อมต่อฐานข้อมูลไม่สำเร็จ', e);
        return;
    }

    // อัปเดตอัตโนมัติเมื่อมีผู้อื่นแก้ไขข้อมูล
    let timer;
    api.onChange(() => {
        clearTimeout(timer);
        timer = setTimeout(() => loadData().catch(e => reportError('ซิงก์ข้อมูลไม่สำเร็จ', e)), 400);
    });
});
