// ============================================================================
// ADMIN-CLIENTS.JS — Clients (B2B) tile: full add/edit/delete + rate management
// Depends on: core/b2b-api.js
// ============================================================================

const AdminClients = (() => {

    const STATIC_WEIGHTS   = ['0.25', '0.5', '0.5A', '1', '2'];
    const DYNAMIC_WEIGHTS  = ['1', '2', '3', '10', '25', '50', '100', '500', '1000', '2000', '5000', '10000'];
    const STANDARD_MODES   = ['premium', 'express', 'airline', 'surface'];
    const SIMPLIFIED_ZONES = [
        { label: 'REGIONAL', zones: [1, 2] },
        { label: 'NCR',      zones: [4] },
        { label: 'NORTH',    zones: [3, 5, 6] },
        { label: 'METRO',    zones: [7, 8] },
        { label: 'ROI',      zones: [9, 10, 11, 12] },
        { label: 'EAST',     zones: [13, 14] },
    ];
    const PERCENT_FIELDS = ['PCT_TOPAY_IF', 'PCT_COD_IF', 'PCT_FOV_IF', 'FUEL_CHARGES', 'DEV_CHARGES', 'PCT_TOPAY', 'PCT_COD', 'PCT_FOV'];

    // Higher (conservative/max) default commercial & policy fields merged across B2B & CARRIERS
    const DEFAULT_B2B_MAX_FIELDS = {
        GST_INC: 'E',
        BILL_CYCLE: 'M',
        UNPAID_BILL_LIMIT: '0',
        CREDIT_DAYS: '7',
        LATE_INTEREST_PCT: '18',
        CHEQUE_BOUNCE_CHARGE: '1500',
        FUEL_CHARGES: '25',
        DEV_CHARGES: '5',
        AWB_CHARGES: '10',
        PACKING_CHARGES: '10',
        CLEARING_CHG: '0',
        WEIGHT_CHANGE: '0',
        EWAY_IF: '10',
        PCT_TOPAY_IF: '3',
        PCT_COD_IF: '5',
        PCT_FOV_IF: '2',
        CN_STD: '6',
        CN_STD_STICKER: '3',
        CN_PRAX: '10',
        CN_PRAX_STICKER: '0',
        CN_VAS: '100',
        CN_VAS_STICKER: '0',
        CN_PRO: '35',
        CN_PRO_STICKER: '0',
        CN_INTL: '10',
        CN_INTL_STICKER: '0',
        COD_MIN_CHARGE: '150',
        TOPAY_MIN_CHARGE: '75',
        FOV_MIN_CHARGE: '50',
        FOV_MIN_OWNER: '25',
        FOV_MIN_CARRIER: '50',
        FOV_PCT_OWNER: '0.002',
        FOV_PCT_CARRIER: '0.02',
        PACKING_MIN_CHARGE: '50',
        PACKING_PER_KG: '2',
        HEAVY_PIECE_MODE: 'PER_KG',
        HEAVY_PIECE_ABOVE_WT: '30',
        HEAVY_PIECE_MULTIPLIER: '1.5',
        HEAVY_PIECE_CHARGE: '5',
        APPOINTMENT_FEE: '500',
        PICKUP_CHARGE: '150',
        RTO_CHARGE: '100',
        REATTEMPT_CHARGE: '100',
        DEMURRAGE_PER_DAY: '50',
        GREEN_TAX: '100',
        COLD_CHAIN_CHG: '250',
        SUBSCRIPTION_TYPE: 'BASIC',
        MAX_USERS_ALLOWED: '5',
        MAX_LOGINS_PER_USER: '3',
        SOFTWARE_MIN_CHARGE: '300',
        SOFTWARE_PCT: '1.5',
        SOFTWARE_MAX_CHARGE: '3000',
    };

    function _fillDefaultB2bFields() {
        const form = document.getElementById('clientsForm');
        if (!form) return;
        Object.entries(DEFAULT_B2B_MAX_FIELDS).forEach(([name, val]) => {
            const el = form.querySelector(`[name="${name}"]`);
            if (el) el.value = val;
        });
        const defaultVol = {};
        _getModesForVol().forEach(m => {
            const shortKey = String(m.SHORT || m.MODE || '').trim().toUpperCase();
            if (!shortKey) return;
            const baseVol = Number(m.VOL_INGR) || 5000;
            defaultVol[shortKey] = {
                mode: String(m.MODE || shortKey).trim(),
                extender: baseVol,
                north: baseVol,
            };
        });
        _renderVolModesEditor(defaultVol);
        _msg('Default B2B commercial, surcharge & mode volumetric fields filled.', 'success');
    }

    // Max-depth + 10% default rate chart for AGENT / SUPER / SUPPLIER (from Airways/JetLine/Maruti/Trackon)
    const DEFAULT_PARTNER_MAX_10_RATES = [
        { SHORT: 'E', WLBL: '0.25', Z: [15.4, 15.4, 19.25, 14.52, 15.4, 19.25, 33, 28.6, 33, 41.8, 41.8, 41.8, 56.1, 79.2] },
        { SHORT: 'E', WLBL: '0.5',  Z: [17.6, 17.6, 22.99, 17.6, 17.6, 22.99, 56.1, 50.6, 56.1, 66, 66, 66, 73.7, 103.4] },
        { SHORT: 'E', WLBL: '0.5A', Z: [15.4, 15.4, 19.8, 15.4, 17.6, 22, 52.25, 55, 57.2, 62.7, 62.7, 62.7, 77, 110] },
        { SHORT: 'E', WLBL: '1',    Z: [31.9, 31.9, 38.5, 30.8, 34.1, 41.8, 108.35, 104.5, 110, 128.7, 128.7, 128.7, 148.5, 209] },
        { SHORT: 'E', WLBL: '2',    Z: [62.15, 62.15, 78.1, 59.4, 69.3, 85.8, 212.85, 214.5, 224.4, 254.1, 254.1, 254.1, 302.5, 429] },
        { SHORT: 'P', WLBL: '0.25', Z: [38.5, 38.5, 44, 44, 38.5, 44, 44, 82.5, 104.5, 104.5, 104.5, 104.5, 104.5, 104.5] },
        { SHORT: 'P', WLBL: '0.5',  Z: [110, 110, 121, 110, 110, 121, 176, 154, 176, 209, 209, 209, 209, 231] },
        { SHORT: 'P', WLBL: '0.5A', Z: [66, 66, 77, 66, 66, 77, 132, 110, 132, 132, 132, 132, 132, 132] },
        { SHORT: 'P', WLBL: '1',    Z: [176, 176, 198, 176, 176, 198, 286, 242, 286, 341, 341, 341, 341, 363] },
        { SHORT: 'P', WLBL: '2',    Z: [308, 308, 352, 308, 308, 352, 506, 418, 506, 605, 605, 605, 605, 627] },
        { SHORT: 'P', WLBL: '3',    Z: [154, 154, 165, 154, 154, 165, 242, 220, 242, 275, 275, 275, 275, 363] },
        { SHORT: 'A', WLBL: '1',    Z: [0, 0, 0, 0, 0, 0, 126.5, 104.5, 110, 115.5, 126.5, 126.5, 137.5, 247.5] },
        { SHORT: 'A', WLBL: '2',    Z: [0, 0, 0, 0, 0, 0, 126.5, 104.5, 110, 115.5, 126.5, 126.5, 137.5, 247.5] },
        { SHORT: 'A', WLBL: '3',    Z: [0, 0, 0, 0, 0, 0, 126.5, 104.5, 110, 115.5, 126.5, 126.5, 137.5, 247.5] },
        { SHORT: 'A', WLBL: '10',   Z: [0, 0, 0, 0, 0, 0, 126.5, 104.5, 110, 115.5, 126.5, 126.5, 132, 247.5] },
        { SHORT: 'A', WLBL: '25',   Z: [0, 0, 0, 0, 0, 0, 125.4, 103.4, 107.8, 113.3, 125.4, 125.4, 132, 242] },
        { SHORT: 'A', WLBL: '50',   Z: [0, 0, 0, 0, 0, 0, 123.2, 102.3, 106.7, 111.1, 123.2, 123.2, 132, 231] },
        { SHORT: 'A', WLBL: '100',  Z: [0, 0, 0, 0, 0, 0, 121, 99, 104.5, 110, 121, 121, 132, 209] },
        { SHORT: 'S', WLBL: '1',    Z: [28.6, 23.1, 28.6, 23.1, 28.6, 28.6, 48.4, 42.9, 48.4, 66, 66, 66, 66, 66] },
        { SHORT: 'S', WLBL: '2',    Z: [28.6, 23.1, 28.6, 23.1, 28.6, 28.6, 48.4, 42.9, 48.4, 66, 66, 66, 66, 66] },
        { SHORT: 'S', WLBL: '3',    Z: [28.6, 23.1, 28.6, 23.1, 28.6, 28.6, 48.4, 42.9, 48.4, 66, 66, 66, 66, 66] },
        { SHORT: 'S', WLBL: '10',   Z: [23.1, 23.1, 28.6, 23.1, 23.1, 28.6, 48.4, 42.9, 48.4, 66, 66, 66, 66, 66] },
        { SHORT: 'S', WLBL: '25',   Z: [23.1, 23.1, 28.6, 23.1, 23.1, 28.6, 48.4, 42.9, 48.4, 66, 66, 66, 66, 66] },
        { SHORT: 'S', WLBL: '50',   Z: [19.8, 19.8, 26.4, 19.8, 19.8, 26.4, 46.2, 40.7, 46.2, 63.8, 63.8, 63.8, 63.8, 63.8] },
        { SHORT: 'S', WLBL: '100',  Z: [19.8, 19.8, 24.2, 19.8, 19.8, 24.2, 44, 38.5, 44, 61.6, 61.6, 61.6, 61.6, 61.6] },
        { SHORT: 'R', WLBL: '1',    Z: [0, 0, 0, 0, 0, 0, 55, 60.5, 71.5, 66, 71.5, 71.5, 85.8, 110] },
        { SHORT: 'R', WLBL: '2',    Z: [0, 0, 0, 0, 0, 0, 55, 60.5, 71.5, 66, 71.5, 71.5, 85.8, 110] },
        { SHORT: 'R', WLBL: '3',    Z: [0, 0, 0, 0, 0, 0, 55, 60.5, 71.5, 66, 71.5, 71.5, 85.8, 110] },
        { SHORT: 'R', WLBL: '10',   Z: [0, 0, 0, 0, 0, 0, 55, 60.5, 71.5, 66, 71.5, 71.5, 83.6, 104.5] },
        { SHORT: 'R', WLBL: '25',   Z: [0, 0, 0, 0, 0, 0, 55, 57.2, 71.5, 63.8, 71.5, 71.5, 82.5, 104.5] },
        { SHORT: 'R', WLBL: '50',   Z: [0, 0, 0, 0, 0, 0, 49.5, 57.2, 68.2, 63.8, 68.2, 68.2, 82.5, 103.4] },
        { SHORT: 'R', WLBL: '100',  Z: [0, 0, 0, 0, 0, 0, 49.5, 57.2, 68.2, 60.5, 68.2, 68.2, 82.5, 101.2] },
    ];

    // Max-depth default CLIENT rate chart merged across all registered B2B clients
    const DEFAULT_CLIENT_MAX_RATES = [
        { SHORT: 'E', WLBL: '0.5',  Z: [50, 60, 60, 60, 80, 80, 120, 120, 150, 150, 150, 150, 250, 350] },
        { SHORT: 'E', WLBL: '0.5A', Z: [30, 35, 45, 35, 45, 45, 80, 80, 100, 100, 100, 100, 175, 250] },
        { SHORT: 'P', WLBL: '0.5',  Z: [150, 150, 175, 150, 175, 175, 200, 225, 250, 250, 250, 250, 350, 550] },
        { SHORT: 'P', WLBL: '0.5A', Z: [75, 90, 125, 100, 125, 137.5, 162.5, 162.5, 200, 200, 200, 200, 275, 375] },
        { SHORT: 'A', WLBL: '3',    Z: [60, 65, 70, 65, 70, 95, 150, 150, 180, 180, 180, 180, 250, 550] },
        { SHORT: 'A', WLBL: '10',   Z: [55, 60, 60, 60, 65, 90, 120, 140, 150, 170, 170, 170, 250, 500] },
        { SHORT: 'A', WLBL: '25',   Z: [50, 55, 55, 55, 60, 90, 120, 140, 150, 170, 170, 170, 250, 500] },
        { SHORT: 'A', WLBL: '50',   Z: [40, 50, 50, 50, 55, 90, 120, 135, 145, 165, 165, 165, 250, 450] },
        { SHORT: 'A', WLBL: '100',  Z: [40, 50, 50, 50, 50, 90, 120, 130, 140, 160, 160, 160, 250, 450] },
        { SHORT: 'A', WLBL: '500',  Z: [40, 50, 50, 50, 50, 90, 120, 120, 140, 150, 150, 150, 250, 450] },
        { SHORT: 'S', WLBL: '3',    Z: [60, 65, 70, 65, 70, 70, 75, 75, 80, 85, 80, 80, 150, 350] },
        { SHORT: 'S', WLBL: '10',   Z: [55, 60, 60, 60, 65, 65, 70, 70, 75, 85, 75, 75, 150, 350] },
        { SHORT: 'S', WLBL: '25',   Z: [50, 55, 55, 55, 60, 60, 65, 65, 70, 85, 70, 70, 150, 350] },
        { SHORT: 'S', WLBL: '50',   Z: [40, 50, 50, 50, 55, 55, 60, 60, 70, 80, 70, 70, 150, 350] },
        { SHORT: 'S', WLBL: '100',  Z: [40, 50, 50, 50, 50, 50, 60, 60, 65, 80, 70, 70, 150, 350] },
        { SHORT: 'S', WLBL: '500',  Z: [40, 50, 50, 50, 50, 50, 60, 60, 65, 80, 70, 70, 150, 350] },
        { SHORT: 'S', WLBL: '1000', Z: [40, 50, 50, 50, 50, 50, 60, 60, 65, 80, 70, 70, 150, 350] },
    ];

    // ── State ─────────────────────────────────────────────────────────────────
    let _allCustomers = {};
    let _allModes     = [];
    let _allRates     = {};
    let _currentCode  = null;
    let _isUpdate     = false;
    let _mode         = 'overview'; // 'overview' | 'view' | 'edit' | 'add'

    // ── Helpers ───────────────────────────────────────────────────────────────
    function _msg(html, type) {
        const el = document.getElementById('clientsMsg');
        if (!el) return;
        el.innerHTML = html;
        el.className = `my-3 p-3 rounded text-sm text-center ${
            type === 'success' ? 'bg-green-100 text-green-800' :
            type === 'error'   ? 'bg-red-100 text-red-800' :
                                 'bg-blue-100 text-blue-800'}`;
        el.classList.remove('hidden');
    }

    function _viewMsg(html, type) {
        const el = document.getElementById('clientsViewMsg');
        if (!el) return;
        el.innerHTML = html;
        el.className = `my-3 p-3 rounded text-sm text-center ${
            type === 'success' ? 'bg-green-100 text-green-800' :
            type === 'error'   ? 'bg-red-100 text-red-800' :
                                 'bg-blue-100 text-blue-800'}`;
        el.classList.remove('hidden');
    }

    function _can(role) { return window.AdminPage?.can(role); }

    function _parseWpList(val) {
        if (!val) return [];
        if (Array.isArray(val)) {
            return val.flatMap(item => _parseWpList(item)).filter(Boolean);
        }
        if (typeof val === 'string') {
            const s = val.trim();
            if (!s) return [];
            if (s.startsWith('[') || s.startsWith('"')) {
                try { return _parseWpList(JSON.parse(s)); } catch {}
            }
            return s.split(',').map(x => x.trim().replace(/^["'\[\]]+|["'\[\]]+$/g, '')).filter(Boolean);
        }
        return [String(val)];
    }

    // ── List pane ─────────────────────────────────────────────────────────────
    function _injectListPane() {
        const listMsg = document.getElementById('listMsg');
        if (listMsg) listMsg.classList.add('hidden');
        document.getElementById('adminList').innerHTML =
            `<ul id="clientsList" class="space-y-2"></ul>`;
        document.getElementById('listSearch').placeholder = 'Search by Name or Code…';
    }

    function _renderList(customers) {
        const ul = document.getElementById('clientsList');
        if (!ul) return;
        const entries = Object.values(customers || {})
            .filter(c => c && c.STATUS !== 'DELETED')
            .sort((a, b) => ((a && a.CODE) || '').localeCompare((b && b.CODE) || ''));
        if (!entries.length) {
            ul.innerHTML = '<li class="text-center text-gray-400 text-sm py-6">No clients found.</li>';
            return;
        }
        ul.innerHTML = entries.map(c => `
            <li data-code="${c.CODE}" class="p-3 rounded-lg cursor-pointer hover:bg-indigo-50 border border-gray-200 transition-colors">
                <strong class="text-indigo-700 block text-sm">${c.B2B_NAME || 'Unnamed'}</strong>
                <span class="text-xs text-gray-500">${c.CODE} (${c.BRANCH || '—'})
                    <span class="ml-2 px-1.5 py-0.5 rounded text-xs font-semibold ${
                        c.STATUS === 'ACTIVE'  ? 'bg-green-100 text-green-700' :
                        c.STATUS === 'BLOCKED' ? 'bg-red-100 text-red-700' :
                                                 'bg-gray-100 text-gray-600'}">${c.STATUS || ''}</span>
                </span>
            </li>`).join('');
        ul.querySelectorAll('li[data-code]').forEach(li =>
            li.addEventListener('click', () => _selectClient(li.dataset.code))
        );
    }

    function search(term) {
        const t = (term || '').toLowerCase();
        const filtered = {};
        Object.entries(_allCustomers || {}).forEach(([k, c]) => {
            if (c && c.STATUS !== 'DELETED' &&
                (((c.B2B_NAME || '').toLowerCase().includes(t)) ||
                 ((c.CODE || '').toLowerCase().includes(t)))) filtered[k] = c;
        });
        _renderList(filtered);
    }

    // ── Detail pane injection ─────────────────────────────────────────────────
    function _injectDetailPane() {
        document.getElementById('detailView').innerHTML = `
            <!-- READ-ONLY VIEW (shown on list click) -->
            <div id="clientsViewContainer" class="hidden detail-card mb-4">
                <div class="detail-card-header flex justify-between items-center">
                    <h2 id="clientsViewTitle" class="text-base font-bold text-gray-800"></h2>
                    <div class="flex gap-2">
                        <button id="clientsPrintBtn" class="hidden btn btn-sm">Print</button>
                        <button id="clientsEmailBtn" class="hidden btn btn-sm">Email</button>
                        <button id="clientsEditBtn" class="hidden btn btn-sm">Edit</button>
                        <button id="clientsDeleteBtn" class="hidden btn-danger btn-sm">Delete</button>
                    </div>
                </div>
                <div class="detail-card-body">
                    <div id="clientsViewMsg" class="hidden mb-3"></div>
                    <div id="clientsViewContent"></div>
                    <!-- Delete confirm inline -->
                    <div id="clientsDeleteConfirm" class="hidden mt-4 border border-red-200 bg-red-50 rounded-lg p-4">
                        <p class="text-sm text-red-700 font-medium mb-3">Delete <strong id="clientsDeleteName"></strong>?<br>
                        <span class="text-xs text-gray-500">Client will be marked DELETED. Rates remain unchanged.</span></p>
                        <div class="flex gap-3 items-center flex-wrap">
                            <button id="clientsConfirmDeleteBtn" class="btn-danger btn-sm flex items-center gap-1">
                                Confirm Delete
                                <div id="clientsDeleteSpinner" class="hidden w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            </button>
                            <button id="clientsCancelDeleteBtn" class="btn-ghost btn-sm">Cancel</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- EDIT CONTAINER (shown on Edit click or New) -->
            <div id="clientsEditContainer" class="hidden detail-card">
                <div class="detail-card-header flex justify-between items-center">
                    <h2 id="clientsFormTitle" class="text-base font-bold text-gray-800">New Client</h2>
                </div>
                <div class="detail-card-body">
                    <div id="clientsMsg" class="hidden mb-3"></div>
                    <!-- Tabs -->
                    <div class="flex border-b border-gray-300 mb-0">
                        <button id="clientsTabDetails" class="tab-button active">Customer Details</button>
                        <button id="clientsTabRates" class="tab-button" disabled>Rate List</button>
                        <div class="flex-grow"></div>
                    </div>

                    <!-- Details form (6-Section Architecture) -->
                    <div id="clientsDetailsTab">
                        <form id="clientsForm" class="space-y-6">
                            
                            <!-- SECTION 1: Client Identity & Branch Routing -->
                            <div class="border border-indigo-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-indigo-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">1</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 1: Client Identity &amp; Branch Routing</h3>
                                    </div>
                                    <span class="text-xs text-indigo-600 font-medium bg-indigo-50 px-2 py-0.5 rounded">Core Profile</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Code*</label>
                                        <input name="CODE" id="clientsCode" required maxlength="4" class="form-input uppercase" placeholder="e.g., AGWL">
                                    </div>
                                    <div class="md:col-span-3">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">B2B Name*</label>
                                        <input name="B2B_NAME" required class="form-input" placeholder="Full legal name">
                                    </div>
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Branch*</label>
                                        <input name="BRANCH" required maxlength="3" class="form-input uppercase" placeholder="e.g., DDN">
                                    </div>
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">B2B Type*</label>
                                        <select name="B2B_TYPE" class="form-input">
                                            <option value="CLIENT">CLIENT</option>
                                            <option value="SUPPLIER">SUPPLIER</option>
                                            <option value="VENDOR">VENDOR</option>
                                            <option value="AGENT">AGENT</option>
                                            <option value="SUPER">SUPER</option>
                                        </select>
                                    </div>
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Status*</label>
                                        <select name="STATUS" required class="form-input">
                                            <option value="ACTIVE">ACTIVE</option>
                                            <option value="BLOCKED">BLOCKED</option>
                                            <option value="QUOTED">QUOTED</option>
                                            <option value="INACTIVE">INACTIVE</option>
                                        </select>
                                    </div>
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Rate List Type*</label>
                                        <select name="RATE_LIST" required class="form-input">
                                            <option value="STANDARD">STANDARD</option>
                                            <option value="DYNAMIC">DYNAMIC</option>
                                            <option value="SIMPLIFIED">SIMPLIFIED</option>
                                        </select>
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Register As</label>
                                        <select name="B2B2C_TYPE" id="clientsB2b2cType" class="form-input">
                                            <option value="">None / Not Registered</option>
                                            <option value="CONSIGNOR">Consignor (Sender)</option>
                                            <option value="CONSIGNEE">Consignee (Receiver)</option>
                                        </select>
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">B2B2C Code</label>
                                        <div class="flex gap-2">
                                            <input name="B2B2C_CODE" id="clientsB2b2cCode" class="form-input uppercase font-mono flex-1" placeholder="Auto or Enter UID">
                                            <button type="button" id="clientsUpdateB2b2cBtn" class="btn btn-sm px-4 whitespace-nowrap flex items-center justify-center">
                                                <span>Update B2B2C</span>
                                            </button>
                                        </div>
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Default Product</label>
                                        <input name="PRODUCT" id="clientsProduct" class="form-input uppercase" placeholder="e.g. MEDICINES / APPAREL / GENERAL">
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Respect Mode Min Weight*</label>
                                        <select name="RESP_MIN_WT" id="clientsRespMinWt" class="form-input">
                                            <option value="Y">Y - Respect Minimum Weight (Default)</option>
                                            <option value="N">N - No Minimum Weight (Actual Wt Only)</option>
                                        </select>
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">20 Days Limit*</label>
                                        <select name="20_DAYS_LIMIT" id="clients20DaysLimit" class="form-input">
                                            <option value="Y">Y - 20 Days Limit Enforced (Default)</option>
                                            <option value="N">N - No 20 Days Limit</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-indigo-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="1">
                                        <span>Update Section 1</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 2: Address, Contact & Communication -->
                            <div class="border border-blue-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-blue-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">2</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 2: Address, Contact &amp; Communication</h3>
                                    </div>
                                    <span class="text-xs text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded">Contact Metadata</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Mobile</label>
                                        <div class="flex gap-2">
                                            <input name="MOBILE_CC" class="form-input" style="width:5rem;flex-shrink:0" placeholder="CC" maxlength="3" value="91">
                                            <input name="MOBILE_NUM" type="tel" class="form-input flex-1" placeholder="10-digit Number" maxlength="10">
                                        </div>
                                    </div>
                                    <div class="md:col-span-3">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Email</label>
                                        <input type="email" name="EMAIL" class="form-input" placeholder="primary@example.com">
                                    </div>
                                    <div class="md:col-span-3">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">B2B Address</label>
                                        <input name="B2B_ADDRESS" class="form-input" placeholder="Building, Street Name">
                                    </div>
                                    <div class="md:col-span-1">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Landmark</label>
                                        <input name="B2B_LANDMARK" class="form-input" placeholder="Near Landmark">
                                    </div>
                                    <div class="cf-pair p23">
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Pincode*</label>
                                            <input name="B2B_PINCODE" id="clientsPincode" required class="form-input" maxlength="6" placeholder="e.g., 248001">
                                        </div>
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">City</label>
                                            <input name="B2B_CITY" id="clientsCity" class="form-input" placeholder="City">
                                        </div>
                                    </div>
                                    <div class="cf-pair p31">
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">State</label>
                                            <input name="B2B_STATE" id="clientsState" class="form-input" placeholder="State">
                                        </div>
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Code State</label>
                                            <input name="CODE_STATE" id="clientsCodeState" class="form-input uppercase" maxlength="2" placeholder="e.g., UT">
                                        </div>
                                    </div>
                                    <div class="md:col-span-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">WP Alerts <span class="text-xs text-gray-400 font-normal">(comma-separated numbers)</span></label>
                                        <input name="WP_ALERTS" id="clientsWpAlerts" class="form-input" placeholder="91-9876543210, 91-9123456789">
                                    </div>
                                    <div class="md:col-span-4">
                                        <div class="flex items-center gap-3 mb-2">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">WP Groups</label>
                                            <button type="button" id="clientsLoadGroupsBtn" class="btn-ghost btn-sm">Load Groups</button>
                                            <span class="text-xs text-gray-400" id="clientsWpGroupStatus"></span>
                                        </div>
                                        <div id="clientsWpGroupList" class="hidden grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 p-3 border rounded-lg bg-gray-50">
                                        </div>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-blue-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="2">
                                        <span>Update Section 2</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 3: Statutory & GST Compliance -->
                            <div class="border border-emerald-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-emerald-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">3</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 3: Statutory &amp; GST Compliance</h3>
                                    </div>
                                    <span class="text-xs text-emerald-600 font-medium bg-emerald-50 px-2 py-0.5 rounded">Tax Rules</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                                    <div class="cf-pair p13">
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">GST Code</label>
                                            <input name="GST_CODE" id="clientsGstCode" class="form-input" maxlength="2" placeholder="e.g., 05">
                                        </div>
                                        <div class="md:col-span-2">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">GSTIN</label>
                                            <input name="GSTIN" class="form-input uppercase" maxlength="15" placeholder="22AAAAA0000A1Z5">
                                        </div>
                                    </div>
                                    <div class="cf-pair p23">
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">PAN</label>
                                            <input name="PAN" class="form-input uppercase" maxlength="10" placeholder="AAAAA0000A">
                                        </div>
                                        <div class="md:col-span-1">
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Aadhaar</label>
                                            <input name="AADHAAR" class="form-input" maxlength="12" placeholder="12-digit number">
                                        </div>
                                    </div>
                                    <div class="md:col-span-2 pt-2">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">GST Pricing Rule*</label>
                                        <select name="GST_INC" id="clientsGstInc" class="form-input">
                                            <option value="E">Exclusive (Tax Added)</option>
                                            <option value="I">Inclusive (Rates Include Tax)</option>
                                            <option value="N">None (No GST / 0%)</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-emerald-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="3">
                                        <span>Update Section 3</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 4: Credit Policy & Billing Cycle -->
                            <div class="border border-amber-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-amber-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-amber-600 text-white text-xs font-bold flex items-center justify-center">4</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 4: Credit Policy &amp; Billing Cycle</h3>
                                    </div>
                                    <span class="text-xs text-amber-600 font-medium bg-amber-50 px-2 py-0.5 rounded">Risk Management</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Credit Limit (₹)*</label>
                                        <input type="number" step="any" min="0" name="CREDIT_LIMIT" class="form-input" placeholder="0 (0 = Prepaid / Unrestricted)">
                                        <span class="text-[11px] text-gray-400 mt-1 block">Maximum allowable total exposure (AR + unbilled orders).</span>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Cross-Limit Policy*</label>
                                        <select name="CROSS_LIMIT" class="form-input">
                                            <option value="No">No (Strict Block — Disallow Bookings Above Limit)</option>
                                            <option value="Yes">Yes (Allowed — Orders May Proceed Above Limit)</option>
                                        </select>
                                        <span class="text-[11px] text-gray-400 mt-1 block">Controls booking gate when credit limit is breached.</span>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Bill Cycle*</label>
                                        <select name="BILL_CYCLE" class="form-input">
                                            <option value="D">Daily</option>
                                            <option value="W">Weekly</option>
                                            <option value="H">Half Month</option>
                                            <option value="M">Monthly</option>
                                            <option value="E">Every Order</option>
                                        </select>
                                        <span class="text-[11px] text-gray-400 mt-1 block">Frequency of invoice generation &amp; billing statements.</span>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Unpaid Bill Limit</label>
                                        <input type="number" step="1" min="0" name="UNPAID_BILL_LIMIT" id="clientsUnpaidBillLimit" class="form-input" placeholder="e.g., 0, 1, 2, 3">
                                        <span class="text-[11px] text-gray-400 mt-1 block">Max allowed unpaid bills (0 = no restriction).</span>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Credit Days</label>
                                        <input type="number" step="1" min="0" name="CREDIT_DAYS" class="form-input font-mono" placeholder="e.g., 7, 15">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Late Interest (%)</label>
                                        <input type="number" step="any" min="0" name="LATE_INTEREST_PCT" class="form-input font-mono" placeholder="e.g., 18">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Cheque Bounce (₹)</label>
                                        <input type="number" step="any" min="0" name="CHEQUE_BOUNCE_CHARGE" class="form-input font-mono" placeholder="e.g., 1000">
                                    </div>
                                </div>
                                <div class="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-800 flex items-center gap-2">
                                    <svg class="w-4 h-4 text-amber-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                                    <span><strong>Double-Entry Ledger Binding:</strong> Client is managed under Control Account <code>1010 - Trade Debtors (AR)</code>. Dynamic exposure balances are calculated in real time from posted ledger vouchers &amp; pending orders.</span>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-amber-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="4">
                                        <span>Update Section 4</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 5: Commercial Logistics Surcharges -->
                            <div class="border border-purple-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-purple-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-purple-600 text-white text-xs font-bold flex items-center justify-center">5</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 5: Commercial Logistics Surcharges</h3>
                                    </div>
                                    <div class="flex items-center gap-2">
                                        <button type="button" id="clientsFillDefaultsBtn" class="btn-ghost btn-sm px-3 py-1 text-xs border border-purple-200 text-purple-700 hover:bg-purple-50">Fill Default Fields (Max)</button>
                                        <span class="text-xs text-purple-600 font-medium bg-purple-50 px-2 py-0.5 rounded">Tariff Add-Ons</span>
                                    </div>
                                </div>
                                <!-- 5A: Core Surcharges & FOV -->
                                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <div class="text-xs font-bold text-purple-800 uppercase tracking-wider border-b border-slate-200 pb-1">5A. Core Surcharges &amp; Insurance (FOV)</div>
                                    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Fuel Charge %</label>
                                            <input type="number" step="any" min="0" name="FUEL_CHARGES" class="form-input" placeholder="e.g., 10">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Dev. Charge %</label>
                                            <input type="number" step="any" min="0" name="DEV_CHARGES" class="form-input" placeholder="e.g., 5">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">AWB / Docket (₹)</label>
                                            <input type="number" step="any" min="0" name="AWB_CHARGES" class="form-input" placeholder="e.g., 0">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Packing Charge (₹)</label>
                                            <input type="number" step="any" min="0" name="PACKING_CHARGES" class="form-input" placeholder="e.g., 0">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Clearing Charge (₹)</label>
                                            <input type="number" step="any" min="0" name="CLEARING_CHG" class="form-input" placeholder="e.g., 50">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Weight Change (Kg)</label>
                                            <input type="number" step="any" name="WEIGHT_CHANGE" class="form-input" placeholder="e.g., 2">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">E-Way Charge (₹)</label>
                                            <input type="number" step="any" min="0" name="EWAY_IF" class="form-input" placeholder="e.g., 10">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">% FOV (Insurance)</label>
                                            <input type="number" step="any" min="0" name="PCT_FOV_IF" class="form-input" placeholder="e.g., 0.02">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">FOV Min (₹)</label>
                                            <input type="number" step="any" min="0" name="FOV_MIN_CHARGE" class="form-input font-mono">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">FOV Min Owner (₹)</label>
                                            <input type="number" step="any" min="0" name="FOV_MIN_OWNER" class="form-input font-mono" placeholder="e.g., 25">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">FOV Min Carrier (₹)</label>
                                            <input type="number" step="any" min="0" name="FOV_MIN_CARRIER" class="form-input font-mono" placeholder="e.g., 50">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">FOV % Owner</label>
                                            <input type="number" step="any" min="0" name="FOV_PCT_OWNER" class="form-input font-mono" placeholder="e.g., 0.002">
                                        </div>
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">FOV % Carrier</label>
                                            <input type="number" step="any" min="0" name="FOV_PCT_CARRIER" class="form-input font-mono" placeholder="e.g., 0.02">
                                        </div>
                                    </div>
                                </div>

                                <!-- 5B: CN & Sticker Charges -->
                                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <div class="text-xs font-bold text-indigo-800 uppercase tracking-wider border-b border-slate-200 pb-1">5B. CN (Consignment Note) &amp; Sticker Charges</div>
                                    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN STD (₹)</label><input type="number" step="any" min="0" name="CN_STD" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN STD Sticker (₹)</label><input type="number" step="any" min="0" name="CN_STD_STICKER" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN PRAX (₹)</label><input type="number" step="any" min="0" name="CN_PRAX" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN PRAX Sticker (₹)</label><input type="number" step="any" min="0" name="CN_PRAX_STICKER" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN VAS (₹)</label><input type="number" step="any" min="0" name="CN_VAS" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN VAS Sticker (₹)</label><input type="number" step="any" min="0" name="CN_VAS_STICKER" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN PRO (₹)</label><input type="number" step="any" min="0" name="CN_PRO" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN PRO Sticker (₹)</label><input type="number" step="any" min="0" name="CN_PRO_STICKER" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN INTL (₹)</label><input type="number" step="any" min="0" name="CN_INTL" class="form-input font-mono"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CN INTL Sticker (₹)</label><input type="number" step="any" min="0" name="CN_INTL_STICKER" class="form-input font-mono"></div>
                                    </div>
                                </div>

                                <!-- 5C: To-Pay & COD Surcharges -->
                                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <div class="text-xs font-bold text-emerald-800 uppercase tracking-wider border-b border-slate-200 pb-1">5C. To-Pay &amp; COD Surcharges</div>
                                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">% TO-PAY</label><input type="number" step="any" min="0" name="PCT_TOPAY_IF" class="form-input" placeholder="e.g., 0.3"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">To-Pay Min (₹)</label><input type="number" step="any" min="0" name="TOPAY_MIN_CHARGE" class="form-input font-mono" placeholder="e.g., 100"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">% COD</label><input type="number" step="any" min="0" name="PCT_COD_IF" class="form-input" placeholder="e.g., 0.3"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">COD Min (₹)</label><input type="number" step="any" min="0" name="COD_MIN_CHARGE" class="form-input font-mono"></div>
                                    </div>
                                </div>

                                <!-- 5D: Packing, Handling & Special Delivery Charges -->
                                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                                    <div class="text-xs font-bold text-yellow-800 uppercase tracking-wider border-b border-slate-200 pb-1">5D. Packing, Handling &amp; Special Delivery Charges</div>
                                    <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Packing Charge Min (₹)</label><input type="number" step="any" min="0" name="PACKING_MIN_CHARGE" class="form-input font-mono" placeholder="e.g., 50"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Packing Per Kg (₹)</label><input type="number" step="any" min="0" name="PACKING_PER_KG" class="form-input font-mono" placeholder="e.g., 2"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Appointment Fee (₹)</label><input type="number" step="any" min="0" name="APPOINTMENT_FEE" class="form-input font-mono" placeholder="e.g., 250"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Pickup Charge (₹)</label><input type="number" step="any" min="0" name="PICKUP_CHARGE" class="form-input font-mono" placeholder="e.g., 0"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">RTO Charge %</label><input type="number" step="any" min="0" name="RTO_CHARGE" class="form-input font-mono" placeholder="e.g., 100"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Re-Attempt Fee (₹)</label><input type="number" step="any" min="0" name="REATTEMPT_CHARGE" class="form-input font-mono" placeholder="e.g., 100"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Demurrage (₹/Day)</label><input type="number" step="any" min="0" name="DEMURRAGE_PER_DAY" class="form-input font-mono" placeholder="e.g., 50"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Green Tax / NGT (₹)</label><input type="number" step="any" min="0" name="GREEN_TAX" class="form-input font-mono" placeholder="e.g., 50"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Cold-Chain / Pharma (₹)</label><input type="number" step="any" min="0" name="COLD_CHAIN_CHG" class="form-input font-mono" placeholder="e.g., 0"></div>
                                    </div>
                                </div>

                                <!-- 5E: Heavy Piece Handling -->
                                <div class="p-3 bg-orange-50/60 rounded-lg border border-orange-200 space-y-3">
                                    <div class="text-xs font-bold text-orange-900 uppercase tracking-wider border-b border-orange-200 pb-1">5E. Heavy Piece Handling</div>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                        <div>
                                            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">How to Treat Heavy Piece</label>
                                            <select name="HEAVY_PIECE_MODE" class="form-input text-xs">
                                                <option value="NONE">Disabled / No Extra</option>
                                                <option value="PER_KG">Per Kg Charge (₹/Kg)</option>
                                                <option value="MULTIPLIER">Multiplier (e.g. 1.5x, 2x)</option>
                                                <option value="FLAT">Flat Per Piece / Order (₹)</option>
                                            </select>
                                        </div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Above Weight (Kg)</label><input type="number" step="any" min="0" name="HEAVY_PIECE_ABOVE_WT" class="form-input font-mono" placeholder="e.g., 30"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Multiplier (e.g. 1.5, 2)</label><input type="number" step="any" min="0" name="HEAVY_PIECE_MULTIPLIER" class="form-input font-mono" placeholder="e.g., 1.5"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Per Kg / Flat Charge (₹)</label><input type="number" step="any" min="0" name="HEAVY_PIECE_CHARGE" class="form-input font-mono" placeholder="e.g., 5"></div>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-purple-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="5">
                                        <span>Update Section 5</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 6: Platform Quotas & Access Controls -->
                            <div class="border border-slate-200 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-slate-700 text-white text-xs font-bold flex items-center justify-center">6</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 6: Platform Quotas &amp; Access Controls</h3>
                                    </div>
                                    <span class="text-xs text-slate-600 font-medium bg-slate-100 px-2 py-0.5 rounded">Security &amp; Quotas</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Subscription Plan*</label>
                                        <select name="SUBSCRIPTION_TYPE" class="form-input">
                                            <option value="BASIC">BASIC</option>
                                            <option value="STANDARD">STANDARD</option>
                                            <option value="PREMIUM">PREMIUM</option>
                                            <option value="ENTERPRISE">ENTERPRISE</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Max Users Allowed*</label>
                                        <input type="number" min="1" name="MAX_USERS_ALLOWED" class="form-input" placeholder="e.g., 5">
                                        <span class="text-[11px] text-gray-400 mt-1 block">Staff accounts client can create on the portal.</span>
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Max Logins Per User*</label>
                                        <input type="number" min="1" name="MAX_LOGINS_PER_USER" class="form-input" placeholder="e.g., 3">
                                        <span class="text-[11px] text-gray-400 mt-1 block">Concurrent active sessions allowed per account.</span>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-slate-100">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="6">
                                        <span>Update Section 6</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 7: Volumetric, Slabs & Policy Rules -->
                            <div class="border border-teal-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-teal-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-bold flex items-center justify-center">7</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 7: Mode Volumetric &amp; Software Rules</h3>
                                    </div>
                                    <span class="text-xs text-teal-600 font-medium bg-teal-50 px-2 py-0.5 rounded">Advanced Rules</span>
                                </div>
                                <div class="space-y-4">
                                    <input type="hidden" name="VOL_DIVISORS" id="clientsVolDivisorsInput" value="{}">
                                    <div class="border border-teal-100 rounded-lg overflow-hidden">
                                        <div class="bg-teal-50/70 px-3 py-2 border-b border-teal-100 flex items-center justify-between">
                                            <span class="text-xs font-bold text-teal-900 uppercase tracking-wider">Mode Volumetric Resolver (Extender &amp; North Volume)</span>
                                            <span class="text-[11px] text-teal-700">Auto-saved per mode</span>
                                        </div>
                                        <div class="overflow-x-auto">
                                            <table class="w-full text-xs">
                                                <thead class="bg-gray-50 text-gray-600 uppercase" style="font-size:10px;">
                                                    <tr>
                                                        <th class="px-3 py-2 text-left">Mode</th>
                                                        <th class="px-3 py-2 text-center">Base Vol</th>
                                                        <th class="px-3 py-2 text-left">Extender Volume</th>
                                                        <th class="px-3 py-2 text-left">North Volume</th>
                                                    </tr>
                                                </thead>
                                                <tbody id="clientsVolModesBody" class="divide-y divide-gray-100 bg-white"></tbody>
                                            </table>
                                        </div>
                                    </div>
                                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Software Charge Min (₹)</label><input type="number" step="any" min="0" name="SOFTWARE_MIN_CHARGE" class="form-input font-mono" placeholder="e.g., 300"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Software Charge %</label><input type="number" step="any" min="0" name="SOFTWARE_PCT" class="form-input font-mono" placeholder="e.g., 1.5"></div>
                                        <div><label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Software Charge Max (₹)</label><input type="number" step="any" min="0" name="SOFTWARE_MAX_CHARGE" class="form-input font-mono" placeholder="e.g., 3000"></div>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-teal-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="7">
                                        <span>Update Section 7</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <!-- SECTION 8: Customer Care & Escalation Desk -->
                            <div class="border border-cyan-100 rounded-xl p-4 bg-white shadow-sm space-y-4">
                                <div class="flex items-center justify-between border-b border-cyan-50 pb-2">
                                    <div class="flex items-center gap-2">
                                        <span class="w-6 h-6 rounded-full bg-cyan-600 text-white text-xs font-bold flex items-center justify-center">8</span>
                                        <h3 class="text-sm font-bold text-gray-900 tracking-wide uppercase">Section 8: Customer Care &amp; Escalation Desk</h3>
                                    </div>
                                    <span class="text-xs text-cyan-700 font-medium bg-cyan-50 px-2 py-0.5 rounded">Assigned Support</span>
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CRM Name</label>
                                        <input name="CRM_NAME" class="form-input" placeholder="CRM Contact Name">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CRM Mobile</label>
                                        <input name="CRM_MOBILE" class="form-input font-mono" maxlength="12" placeholder="91XXXXXXXXXX">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CSD Name</label>
                                        <input name="CSD_NAME" class="form-input" placeholder="CSD Support Name">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">CSD Mobile</label>
                                        <input name="CSD_MOBILE" class="form-input font-mono" maxlength="12" placeholder="91XXXXXXXXXX">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Accounts Name</label>
                                        <input name="ACCOUNTS_NAME" class="form-input" placeholder="Accounts Contact">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Accounts Mobile</label>
                                        <input name="ACCOUNTS_MOBILE" class="form-input font-mono" maxlength="12" placeholder="91XXXXXXXXXX">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Area Manager Name</label>
                                        <input name="AREA_MANAGER_NAME" class="form-input" placeholder="Area Manager">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Area Manager Mobile</label>
                                        <input name="AREA_MANAGER_MOBILE" class="form-input font-mono" maxlength="12" placeholder="91XXXXXXXXXX">
                                    </div>
                                    <div>
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Ops / Hub Mobile</label>
                                        <input name="OPS_MOBILE" class="form-input font-mono" maxlength="12" placeholder="91XXXXXXXXXX">
                                    </div>
                                    <div class="md:col-span-3">
                                        <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Area Groups (JSON / CSV)</label>
                                        <input name="AREA_GROUPS" class="form-input font-mono" placeholder='["UP West Ops", "Delhi Hub"]'>
                                    </div>
                                </div>
                                <div class="clients-section-footer hidden flex justify-end pt-2 border-t border-cyan-50">
                                    <button type="button" class="clients-section-update-btn btn btn-sm px-4 py-1.5 flex items-center gap-2 disabled:opacity-45" data-section="8">
                                        <span>Update Section 8</span>
                                        <div class="spinner hidden w-3.5 h-3.5"></div>
                                    </button>
                                </div>
                            </div>

                            <div class="mt-6 flex justify-center items-center gap-4 flex-wrap border-t pt-6">
                                <button type="submit" id="clientsSubmitBtn" class="btn px-8 py-3 flex items-center justify-center disabled:opacity-45">
                                    <span id="clientsSubmitText">Save Customer</span>
                                    <div id="clientsSubmitSpinner" class="spinner hidden ml-3"></div>
                                </button>
                                <button type="button" id="clientsCancelBtn" class="hidden btn-ghost px-8 py-3 flex items-center justify-center disabled:opacity-45">
                                    <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
                                    <span>Cancel</span>
                                </button>
                            </div>
                        </form>
                    </div>

                    <!-- Rates tab -->
                    <div id="clientsRatesTab" class="hidden">
                        <div class="flex justify-between items-center mb-4">
                            <h2 class="text-lg font-semibold text-indigo-600">Rate List for <span id="clientsRateCode" class="font-bold"></span></h2>
                            <button type="button" id="clientsSetDefaultBtn" class="hidden btn btn-sm">Set Default Rates</button>
                        </div>
                        <div class="mb-4 p-4 bg-gray-50 border rounded-lg">
                            <label class="block text-sm font-semibold text-gray-700 mb-2">Select Additional Modes:</label>
                            <div id="clientsModeCheckboxes" class="grid grid-cols-2 md:grid-cols-4 gap-2"></div>
                        </div>
                        <form id="clientsRateForm">
                            <div id="clientsRateTable" class="overflow-x-auto relative border rounded-md max-h-[60vh]">
                                <p class="text-center p-4 text-gray-500">Select a client to view rates.</p>
                            </div>
                            <div class="mt-4 p-4 border-l-4 border-gray-500 bg-gray-50">
                                <h3 class="text-md font-bold text-gray-800 mb-2">Zone Information</h3>
                                <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-1 text-sm text-gray-700">
                                    <div><span class="font-semibold">Z1:</span> UP UK WEST</div>
                                    <div><span class="font-semibold">Z2:</span> UP DIRECT</div>
                                    <div><span class="font-semibold">Z3:</span> HR PB RAJ DIRECT</div>
                                    <div><span class="font-semibold">Z4:</span> DELHI NCR</div>
                                    <div><span class="font-semibold">Z5:</span> REST OF UP UK</div>
                                    <div><span class="font-semibold">Z6:</span> REST OF HR PB RAJ</div>
                                    <div><span class="font-semibold">Z7:</span> JAMMU HP BHR CGG JHR MP</div>
                                    <div><span class="font-semibold">Z8:</span> METROS</div>
                                    <div><span class="font-semibold">Z9:</span> NON METROS</div>
                                    <div><span class="font-semibold">Z10:</span> GWT SXR SLG</div>
                                    <div><span class="font-semibold">Z11:</span> AP KAR KER ORS PY TN TL WB</div>
                                    <div><span class="font-semibold">Z12:</span> DNH DND JNK</div>
                                    <div><span class="font-semibold">Z13:</span> AR ASM MNP ML MZM NGL SKM TPR</div>
                                    <div><span class="font-semibold">Z14:</span> PORTBLIER IMPHAL AGARTALA</div>
                                </div>
                            </div>
                            <p class="text-sm text-gray-600 mt-4 text-center">Click "Save All Rates" to save all changes made to the rate list. This will overwrite any existing rates for this customer.</p>
                            <div class="mt-6 flex justify-center items-center gap-4 flex-wrap border-t pt-6">
                                <button type="submit" id="clientsSaveRatesBtn" class="btn px-8 py-3 flex items-center justify-center disabled:opacity-45">
                                    <span id="clientsRatesText">Save All Rates</span>
                                    <div id="clientsRatesSpinner" class="spinner hidden ml-3"></div>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>`;

        AdminPage.showDetail(true);
        _bindDetailEvents();
    }

    // ── OTP / 2FA Modal ─────────────────────────────────────────────────────────
    // Resolves with write_token on success, rejects on cancel/failure
    function _requestOtp(code, action) {
        return new Promise((resolve, reject) => {
            const existing = document.getElementById('b2bOtpModal');
            if (existing) existing.remove();

            const actionLabels = {
                new_client:    'New Client',
                update_client: 'Update Client',
                save_rates:    'Save Rate List',
                delete_client: 'Delete Client',
            };

            const currentUser = (typeof window.getUser === 'function' ? window.getUser() : {}) || window.currentUser || {};
            const isGAuth = currentUser.IS_TOTP_ENABLED === true || currentUser.IS_TOTP_ENABLED === 1 || currentUser.IS_TOTP_ENABLED === '1' || currentUser.IS_TOTP_ENABLED === 'true';

            const modal = document.createElement('div');
            modal.id = 'b2bOtpModal';
            modal.className = 'fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50';
            modal.innerHTML = `
                <div class="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm mx-4">
                    <h3 class="text-base font-bold text-gray-800 mb-1">${isGAuth ? '2FA: Google Authenticator' : 'Confirm: ' + (actionLabels[action] || action)}</h3>
                    <p id="b2bOtpSubtitle" class="text-xs text-gray-500 mb-4">${isGAuth ? 'Enter the 6-digit code from your Authenticator app.' : `Client: <strong>${code}</strong> &mdash; An OTP has been sent to your email &amp; WhatsApp.`}</p>
                    <div id="b2bOtpMsg" class="hidden mb-3 p-2 rounded text-xs text-center"></div>
                    <input id="b2bOtpInput" type="text" inputmode="numeric" maxlength="6" placeholder="000000"
                        class="form-input w-full text-center text-xl font-mono tracking-widest mb-4 focus:ring-2 focus:ring-indigo-500">
                    <div class="flex gap-3">
                        <button id="b2bOtpVerifyBtn" class="btn flex-1 flex items-center justify-center gap-2">
                            <span>Verify &amp; Proceed</span>
                            <div id="b2bOtpSpinner" class="spinner hidden"></div>
                        </button>
                        <button id="b2bOtpCancelBtn" class="btn-ghost btn-sm">Cancel</button>
                    </div>
                    <button id="b2bOtpResendBtn" class="mt-3 w-full text-xs text-indigo-600 hover:underline">${isGAuth ? 'Send OTP to WhatsApp instead' : 'Resend OTP'}</button>
                </div>`;
            document.body.appendChild(modal);

            const msgEl     = modal.querySelector('#b2bOtpMsg');
            const subTitleEl= modal.querySelector('#b2bOtpSubtitle');
            const inputEl   = modal.querySelector('#b2bOtpInput');
            const verifyBtn = modal.querySelector('#b2bOtpVerifyBtn');
            const spinner   = modal.querySelector('#b2bOtpSpinner');
            const cancelBtn = modal.querySelector('#b2bOtpCancelBtn');
            const resendBtn = modal.querySelector('#b2bOtpResendBtn');

            inputEl.focus();

            const showMsg = (txt, type) => {
                msgEl.textContent = txt;
                msgEl.className = `mb-3 p-2 rounded text-xs text-center ${
                    type === 'error' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`;
                msgEl.classList.remove('hidden');
            };

            const sendOtp = async (forceOtp = false) => {
                resendBtn.disabled = true; resendBtn.textContent = 'Sending…';
                try {
                    const res = await b2bSendOtp(code, action, forceOtp);
                    if (res && res.status === 'gauth' && !forceOtp) {
                        subTitleEl.textContent = 'Enter the 6-digit code from your Authenticator app.';
                    } else {
                        subTitleEl.innerHTML = `Client: <strong>${code}</strong> &mdash; OTP sent to your email &amp; WhatsApp.`;
                        showMsg('OTP sent to your email & WhatsApp.', 'success');
                    }
                } catch (e) {
                    showMsg(e.message, 'error');
                } finally {
                    resendBtn.disabled = false;
                    resendBtn.textContent = isGAuth && !forceOtp ? 'Send OTP to WhatsApp instead' : 'Resend OTP';
                }
            };

            verifyBtn.addEventListener('click', async () => {
                const otp = inputEl.value.trim();
                if (otp.length !== 6) { showMsg('Enter the 6-digit code.', 'error'); return; }
                verifyBtn.disabled = true; spinner.classList.remove('hidden');
                try {
                    const res = await b2bVerifyOtp(code, action, otp);
                    modal.remove();
                    resolve(res.write_token);
                } catch (e) {
                    showMsg(e.message, 'error');
                    verifyBtn.disabled = false; spinner.classList.add('hidden');
                }
            });

            cancelBtn.addEventListener('click', () => { modal.remove(); reject(new Error('cancelled')); });
            resendBtn.addEventListener('click', () => sendOtp(true));
            inputEl.addEventListener('keydown', e => { if (e.key === 'Enter') verifyBtn.click(); });

            // Only auto-send WhatsApp/Email OTP if user does NOT have GAuth
            if (!isGAuth) {
                sendOtp(false);
            }
        });
    }

    // ── WP Groups ─────────────────────────────────────────────────────────────
    let _wpGroups = null; // cached [{id, name}]

    async function _loadWpGroups(selectedIds = []) {
        const wrap   = document.getElementById('clientsWpGroupList');
        const status = document.getElementById('clientsWpGroupStatus');
        const btn    = document.getElementById('clientsLoadGroupsBtn');
        if (!wrap) return;
        if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
        try {
            if (!_wpGroups || !_wpGroups.length) {
                const res = await callApi('/api/wpGroups', {}, 'GET');
                _wpGroups = res.groups || [];
            }
            wrap.innerHTML = _wpGroups.length
                ? _wpGroups.map(g => `
                    <label class="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="checkbox" class="wp-group-cb h-4 w-4 text-indigo-600 border-gray-300 rounded"
                            value="${g.id}" ${selectedIds.includes(g.id) ? 'checked' : ''}>
                        <span class="truncate" title="${g.name}">${g.name}</span>
                    </label>`).join('')
                : '<span class="text-xs text-gray-400 col-span-full">No groups found</span>';
            wrap.classList.remove('hidden');
            if (status) status.textContent = `(${_wpGroups.length} groups)`;
            if (btn) {
                if (_wpGroups.length) {
                    btn.classList.add('hidden');
                } else {
                    btn.disabled = false;
                    btn.textContent = 'Retry';
                    btn.classList.remove('hidden');
                }
            }
        } catch {
            if (status) status.textContent = '(failed to load)';
            if (btn) { btn.disabled = false; btn.textContent = 'Retry'; }
        }
    }

    function _resetWpGroupUI() {
        const wrap = document.getElementById('clientsWpGroupList');
        const btn  = document.getElementById('clientsLoadGroupsBtn');
        const status = document.getElementById('clientsWpGroupStatus');
        if (wrap)   { wrap.innerHTML = ''; wrap.classList.add('hidden'); }
        if (btn)    { btn.disabled = false; btn.textContent = 'Load Groups'; btn.classList.remove('hidden'); }
        if (status) status.textContent = '';
    }

    function _getSelectedWpGroups() {
        return [...document.querySelectorAll('#clientsWpGroupList .wp-group-cb:checked')].map(cb => cb.value);
    }

    // ── Pincode auto-fill ─────────────────────────────────────────────────────
    function _initPincode() {
        const pin = document.getElementById('clientsPincode');
        if (!pin) return;
        let _t;
        pin.addEventListener('input', () => {
            clearTimeout(_t);
            const v = pin.value.trim();
            if (v.length === 6 && /^\d{6}$/.test(v) && typeof window.searchPin === 'function') {
                _t = setTimeout(async () => {
                    const r = await window.searchPin(v);
                    if (r?.found) {
                        const f = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
                        f('clientsCity',      r.CITY);
                        f('clientsState',     r.STATE_NAME || r.STATE);
                        f('clientsCodeState', r.STATE_CODE);
                        f('clientsGstCode',   r.GST_CODE);
                    }
                }, 500);
            }
        });
    }

    // ── Tab switching ─────────────────────────────────────────────────────────
    function _switchTab(tab) {
        const isDetails = tab === 'details';
        document.getElementById('clientsTabDetails').className = isDetails ? 'tab-button active' : 'tab-button';
        document.getElementById('clientsTabRates').className   = !isDetails ? 'tab-button active' : 'tab-button';
        document.getElementById('clientsDetailsTab').classList.toggle('hidden', !isDetails);
        document.getElementById('clientsRatesTab').classList.toggle('hidden', isDetails);
        if (!isDetails && _currentCode) _generateRateForm(_currentCode);
    }

    // ── B2B Overview ──────────────────────────────────────────────────────────
    function _showB2bOverview() {
        _mode = 'overview';
        _currentCode = null;
        _isUpdate = false;
        document.getElementById('clientsViewContainer').classList.remove('hidden');
        document.getElementById('clientsEditContainer').classList.add('hidden');
        document.getElementById('clientsDeleteConfirm').classList.add('hidden');

        document.getElementById('clientsEditBtn').classList.add('hidden');
        document.getElementById('clientsDeleteBtn').classList.add('hidden');
        document.getElementById('clientsPrintBtn').classList.add('hidden');
        document.getElementById('clientsEmailBtn').classList.add('hidden');

        const headerTitle = document.getElementById('clientsViewTitle');
        if (headerTitle) headerTitle.textContent = 'B2B Customers Overview';

        const customers = Object.values(_allCustomers || {}).filter(c => c && c.STATUS !== 'DELETED');

        let html = `
            <div class="overflow-x-auto">
                <table class="w-full text-sm border-collapse text-left mobile-cards-table">
                    <thead>
                        <tr class="bg-gray-100 border-b border-gray-200">
                            <th class="p-3 font-semibold text-gray-700">Code</th>
                            <th class="p-3 font-semibold text-gray-700">B2B Name</th>
                            <th class="p-3 font-semibold text-gray-700">Branch</th>
                            <th class="p-3 font-semibold text-gray-700">Type</th>
                            <th class="p-3 font-semibold text-gray-700">Status</th>
                            <th class="p-3 font-semibold text-gray-700">Usage</th>
                            <th class="p-3 font-semibold text-gray-700">Crossover (Clients / Orders)</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        if (customers.length === 0) {
            html += `<tr><td colspan="7" class="p-4 text-center text-gray-500">No customers found.</td></tr>`;
        } else {
            customers.forEach(c => {
                const xo = c.CROSSOVER || {};
                let b2b2c_cnt = parseInt(xo.B2B2C || xo.b2b2c) || 0;
                let ord_cnt = parseInt(xo.ORDERS || xo.orders || xo.order || xo.ORDER) || 0;

                let limit = parseFloat(c.CREDIT_LIMIT) || 0;
                let used = parseFloat(c.USED_LIMIT) || 0;
                let pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
                let usageText = limit > 0 ? `₹${used.toLocaleString('en-IN')} / ₹${limit.toLocaleString('en-IN')} (${pct}%)` : `₹${used.toLocaleString('en-IN')} / —`;

                html += `
                    <tr class="border-b hover:bg-indigo-50 cursor-pointer transition-colors" data-code="${c.CODE}">
                        <td class="p-3 font-mono font-bold text-indigo-600" data-label="Code">${c.CODE}</td>
                        <td class="p-3" data-label="B2B Name">${c.B2B_NAME || '-'}</td>
                        <td class="p-3" data-label="Branch">${c.BRANCH || '-'}</td>
                        <td class="p-3" data-label="Type"><span class="px-2 py-0.5 text-xs rounded bg-gray-100">${c.B2B_TYPE || '-'}</span></td>
                        <td class="p-3" data-label="Status">
                            <span class="px-2 py-0.5 text-xs rounded font-semibold ${c.STATUS === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">${c.STATUS || '-'}</span>
                        </td>
                        <td class="p-3 font-mono text-xs" data-label="Usage">${usageText}</td>
                        <td class="p-3 text-xs text-gray-500" data-label="Crossover">B2B2C: <strong>${b2b2c_cnt}</strong> | Orders: <strong>${ord_cnt}</strong></td>
                    </tr>
                `;
            });
        }

        html += `
                    </tbody>
                </table>
            </div>
        `;
        document.getElementById('clientsViewContent').innerHTML = html;

        document.getElementById('clientsViewContent').querySelectorAll('tbody tr').forEach(tr => {
            const code = tr.dataset.code;
            if (code) {
                tr.addEventListener('click', (e) => {
                    e.stopPropagation();
                    _selectClient(code);
                });
            }
        });

        AdminPage.showDetail(true);
        AdminPage.showDetailPane();
    }

    // ── Client selection → show read-only view ────────────────────────────────
    function _selectClient(code) {
        const c = _allCustomers[code];
        if (!c) return;
        _currentCode = code;
        _isUpdate    = true;
        _mode        = 'view';

        document.querySelectorAll('#clientsList li').forEach(li =>
            li.classList.toggle('selected', li.dataset.code === code)
        );

        // show read-only view, hide edit container
        document.getElementById('clientsViewContainer').classList.remove('hidden');
        document.getElementById('clientsEditContainer').classList.add('hidden');
        document.getElementById('clientsDeleteConfirm').classList.add('hidden');
        document.getElementById('clientsMsg').classList.add('hidden');

        document.getElementById('clientsEditBtn').classList.toggle('hidden', !_can('ADMIN'));
        document.getElementById('clientsDeleteBtn').classList.toggle('hidden', !_can('ADMIN'));
        document.getElementById('clientsPrintBtn').classList.remove('hidden');
        document.getElementById('clientsEmailBtn').classList.remove('hidden');
        document.getElementById('clientsViewTitle').textContent = c.B2B_NAME || c.CODE;

        _renderView(c);
        if (!_wpGroups) _loadWpGroups([]).then(() => _renderView(c));
        AdminPage.showDetail(true);
        AdminPage.showDetailPane();
    }

    function _renderView(c) {
        const rates = Object.values(_allRates).filter(r => r.CODE === c.CODE);

        const cl = parseFloat(c.CREDIT_LIMIT || 0);
        const billed = parseFloat(c.BILLED_USAGE || 0);
        const unbilled = parseFloat(c.UNBILLED_USAGE || 0);
        const ul = parseFloat(c.USED_LIMIT != null && c.USED_LIMIT !== '' ? c.USED_LIMIT : (billed + unbilled));
        const remaining = cl - (billed + unbilled);

        let remainingLimitHtml = '';
        if (cl === 0) {
            remainingLimitHtml = '<span class="text-gray-500 font-semibold text-xs">No Credit Limit</span>';
        } else if (remaining <= 0) {
            remainingLimitHtml = '<span class="text-red-600 font-bold text-xs">₹0 (Over limit by ₹' + Math.abs(remaining).toLocaleString('en-IN') + ')</span>';
        } else {
            remainingLimitHtml = '<span class="text-emerald-600 font-semibold text-xs">₹' + remaining.toLocaleString('en-IN') + '</span>';
        }

        const statusVal = c.STATUS || 'ACTIVE';
        let statusBadge = '';
        if (statusVal === 'ACTIVE') {
            statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">Active</span>';
        } else if (statusVal === 'BLOCKED') {
            statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 border border-red-200">Blocked</span>';
        } else {
            statusBadge = '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">' + statusVal + '</span>';
        }

        // Crossover counts (Orders, B2B2C, Users)
        let crossover = c.CROSSOVER;
        if (typeof crossover === 'string') {
            try { crossover = JSON.parse(crossover); } catch (e) { crossover = {}; }
        }
        crossover = crossover || {};
        const ordersCount = crossover.ORDERS ?? crossover.orders ?? 0;
        const b2b2cCount = crossover.B2B2C ?? crossover.b2b2c ?? 0;
        const usersCount = crossover.USERS ?? crossover.users ?? 0;

        const billCycleMap = {
            'D': 'Daily',
            'W': 'Weekly',
            'H': 'Half Month',
            'M': 'Monthly',
            'E': 'Every Order'
        };
        const billCycleLabel = billCycleMap[c.BILL_CYCLE] || c.BILL_CYCLE || '—';

        const fmtPct = val => val != null && val !== '' ? (parseFloat(val) * 100).toFixed(2).replace(/\.?0+$/, '') + '%' : '—';
        const fmtCur = val => val != null && val !== '' ? '₹' + parseFloat(val).toLocaleString('en-IN') : '—';

        let html = `
            <div class="space-y-4">
                <!-- Credit & Live Ledger Exposure Card -->
                <div class="bg-gray-50 border border-gray-200 rounded-lg p-3.5 mb-3">
                    <div class="flex items-center justify-between mb-2">
                        <h4 class="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                            <svg class="w-3.5 h-3.5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                            Credit Policy &amp; Live Ledger Exposure
                        </h4>
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-[11px] px-2 py-0.5 rounded font-bold border ${(c.LOCK_STATUS && c.LOCK_STATUS !== 'ACTIVE') ? 'bg-red-100 text-red-700 border-red-200' : 'bg-emerald-100 text-emerald-700 border-emerald-200'}">Lock: ${c.LOCK_STATUS || 'ACTIVE'}</span>
                            <span class="text-[11px] bg-white px-2 py-0.5 rounded border border-gray-200 text-gray-600 font-medium">Unpaid Bills: <strong class="text-gray-900">${c.UNPAID_BILLS_COUNT ?? 0}</strong>${c.OLDEST_UNPAID_DAYS > 0 ? ` (${c.OLDEST_UNPAID_DAYS}d)` : ''}</span>
                            <span class="text-[11px] bg-white px-2 py-0.5 rounded border border-gray-200 text-gray-600 font-medium">Consignees: <strong class="text-gray-900">${b2b2cCount}</strong></span>
                            <span class="text-[11px] bg-white px-2 py-0.5 rounded border border-gray-200 text-gray-600 font-medium">Users: <strong class="text-gray-900">${usersCount}</strong></span>
                            <span class="text-[11px] bg-white px-2 py-0.5 rounded border border-gray-200 text-gray-600 font-medium">Orders: <strong class="text-gray-900">${ordersCount}</strong></span>
                        </div>
                    </div>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div class="bg-white p-2.5 rounded border border-gray-200 shadow-xs">
                            <span class="font-semibold text-gray-500 block text-[11px] uppercase tracking-wide">Credit Limit</span>
                            <span class="text-base font-bold text-gray-800">${cl > 0 ? '₹' + cl.toLocaleString('en-IN') : '<span class="text-gray-400 font-normal text-sm">No Limit</span>'}</span>
                        </div>
                        <div class="bg-white p-2.5 rounded border border-gray-200 shadow-xs">
                            <span class="font-semibold text-gray-500 block text-[11px] uppercase tracking-wide">Billed AR Usage</span>
                            <span class="text-base font-bold text-amber-700">₹${billed.toLocaleString('en-IN')}</span>
                        </div>
                        <div class="bg-white p-2.5 rounded border border-gray-200 shadow-xs">
                            <span class="font-semibold text-gray-500 block text-[11px] uppercase tracking-wide">Unbilled Usage</span>
                            <span class="text-base font-bold text-blue-700">₹${unbilled.toLocaleString('en-IN')}</span>
                        </div>
                        <div class="bg-white p-2.5 rounded border border-gray-200 shadow-xs">
                            <span class="font-semibold text-gray-500 block text-[11px] uppercase tracking-wide">Remaining Limit</span>
                            ${remainingLimitHtml}
                        </div>
                    </div>
                    <div class="mt-2.5 pt-2 border-t border-gray-200 flex items-center justify-between text-xs text-gray-600 flex-wrap gap-2">
                        <div class="flex items-center gap-2">
                            <span class="font-medium">Cross-Limit Policy:</span>
                            ${c.CROSS_LIMIT === 'Yes' 
                                ? '<span class="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">Allowed (Bookings exceed limit)</span>' 
                                : '<span class="text-gray-700 font-medium bg-gray-100 px-2 py-0.5 rounded border border-gray-200">Strict Block (Disallow above limit)</span>'}
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="font-medium">Ledger Account:</span>
                            <span class="font-mono text-purple-700 font-bold bg-purple-50 px-2 py-0.5 rounded border border-purple-200">COA #1010 AR &bull; Subledger [${c.CODE || '—'}]</span>
                        </div>
                    </div>
                </div>

                <!-- Section 1: Client Identity & Branch Routing -->
                <div class="border-t pt-3.5">
                    <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                        <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
                        Client Identity &amp; Branch Routing
                    </h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Client Code</span>
                            <span class="font-mono font-bold text-indigo-700 text-base">${c.CODE || '—'}</span>
                        </div>
                        <div class="col-span-2 md:col-span-2">
                            <span class="block text-xs font-semibold text-gray-500">B2B Legal Name</span>
                            <span class="font-medium text-gray-900">${c.B2B_NAME || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Parent Branch</span>
                            <span class="font-bold text-gray-800">${c.BRANCH || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">B2B Type</span>
                            <span class="px-2 py-0.5 text-xs rounded bg-gray-100 font-semibold">${c.B2B_TYPE || 'CLIENT'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Operating Status</span>
                            <span>${statusBadge}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Rate Matrix Type</span>
                            <span class="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">${c.RATE_LIST || 'STANDARD'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Register B2B2C</span>
                            <span class="px-2 py-0.5 text-xs rounded font-semibold ${c.B2B2C_TYPE ? 'bg-indigo-100 text-indigo-800' : 'bg-gray-100 text-gray-600'}">${c.B2B2C_TYPE || 'None'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">B2B2C Code</span>
                            <span class="font-mono text-gray-900">${c.B2B2C_CODE || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Default Product</span>
                            <span class="font-semibold text-gray-900">${c.PRODUCT || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Mode Min Weight</span>
                            <span class="px-2 py-0.5 text-xs rounded font-semibold ${c.RESP_MIN_WT === 'N' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">${c.RESP_MIN_WT === 'N' ? 'N - Disabled' : 'Y - Enforced'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">20 Days Limit</span>
                            <span class="px-2 py-0.5 text-xs rounded font-semibold ${c['20_DAYS_LIMIT'] === 'N' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">${c['20_DAYS_LIMIT'] === 'N' ? 'N - Disabled' : 'Y - Enforced'}</span>
                        </div>
                    </div>
                </div>

                <!-- Section 2: Address, Contact & Communication -->
                <div class="border-t pt-3.5">
                    <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                        <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
                        Address, Contact &amp; Communication
                    </h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Mobile Number</span>
                            <span class="font-mono text-gray-900">${c.MOBILE_NUMBER ? `<a href="tel:${c.MOBILE_NUMBER}" class="hover:underline text-indigo-600">+${c.MOBILE_NUMBER}</a>` : '—'}</span>
                        </div>
                        <div class="col-span-2 md:col-span-3">
                            <span class="block text-xs font-semibold text-gray-500">Primary Email</span>
                            <span class="text-indigo-600 font-medium">${c.EMAIL ? `<a href="mailto:${c.EMAIL}" class="hover:underline">${c.EMAIL}</a>` : '—'}</span>
                        </div>
                        <div class="col-span-2 md:col-span-3">
                            <span class="block text-xs font-semibold text-gray-500">Billing Address</span>
                            <span class="text-gray-800">${c.B2B_ADDRESS || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Landmark</span>
                            <span class="text-gray-700">${c.B2B_LANDMARK || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">City / State</span>
                            <span class="text-gray-800 font-medium">${[c.B2B_CITY, c.B2B_STATE].filter(Boolean).join(', ') || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Pincode</span>
                            <span class="font-mono text-gray-800">${c.B2B_PINCODE || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">State Code</span>
                            <span class="font-mono text-gray-800">${c.CODE_STATE || '—'}</span>
                        </div>
                        <div class="col-span-2 md:col-span-4">
                            <span class="block text-xs font-semibold text-gray-500">WhatsApp Alerts</span>
                            <span class="text-xs text-gray-700">${(() => { const a = _parseWpList(c.WP_ALERTS); return a.length ? a.join(', ') : '—'; })()}</span>
                        </div>
                        <div class="col-span-2 md:col-span-4">
                            <span class="block text-xs font-semibold text-gray-500">WhatsApp Groups</span>
                            <span class="text-xs text-gray-700">${(() => { const gids = _parseWpList(c.WP_GROUP); return gids.length ? gids.map(id => { const g = (_wpGroups || []).find(x => x.id === id); return g ? g.name : id; }).join(', ') : '—'; })()}</span>
                        </div>
                        <div><span class="block text-xs font-semibold text-gray-500">CRM</span><span class="text-xs text-gray-800">${c.CRM_NAME || '—'} ${c.CRM_MOBILE ? `(${c.CRM_MOBILE})` : ''}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CSD</span><span class="text-xs text-gray-800">${c.CSD_NAME || '—'} ${c.CSD_MOBILE ? `(${c.CSD_MOBILE})` : ''}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">Accounts</span><span class="text-xs text-gray-800">${c.ACCOUNTS_NAME || '—'} ${c.ACCOUNTS_MOBILE ? `(${c.ACCOUNTS_MOBILE})` : ''}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">Area Manager / Ops</span><span class="text-xs text-gray-800">${c.AREA_MANAGER_NAME || '—'} ${c.AREA_MANAGER_MOBILE ? `(${c.AREA_MANAGER_MOBILE})` : ''} ${c.OPS_MOBILE ? `| Ops: ${c.OPS_MOBILE}` : ''}</span></div>
                        <div class="col-span-2 md:col-span-4"><span class="block text-xs font-semibold text-gray-500">Area Groups</span><span class="text-xs font-mono text-gray-700">${c.AREA_GROUPS || '—'}</span></div>
                    </div>
                </div>

                <!-- Section 3: Statutory & GST Compliance -->
                <div class="border-t pt-3.5">
                    <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                        <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                        Statutory &amp; GST Compliance
                    </h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div class="col-span-2">
                            <span class="block text-xs font-semibold text-gray-500">GSTIN</span>
                            <span class="font-mono font-bold text-gray-900">${c.GSTIN || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">GST State Code</span>
                            <span class="font-mono text-gray-800">${c.GST_CODE || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">GST Pricing Rule</span>
                            <span class="px-2 py-0.5 text-xs rounded font-semibold ${c.GST_INC === 'I' || c.GST_INC === 'Y' ? 'bg-emerald-100 text-emerald-800' : c.GST_INC === 'N' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}">${c.GST_INC === 'I' || c.GST_INC === 'Y' ? 'Inclusive (Rates Include Tax)' : c.GST_INC === 'N' ? 'None (No GST / 0%)' : 'Exclusive (Tax Added)'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">PAN</span>
                            <span class="font-mono text-gray-800">${c.PAN || '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Aadhaar</span>
                            <span class="font-mono text-gray-800">${c.AADHAAR || '—'}</span>
                        </div>
                    </div>
                </div>

                <!-- Section 4: Commercial Logistics Surcharges & Bill Cycle -->
                <div class="border-t pt-3.5">
                    <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                        <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        Commercial Logistics Surcharges &amp; Bill Cycle
                    </h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Bill Cycle</span>
                            <span class="font-bold text-gray-800">${billCycleLabel}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Unpaid Bill Limit</span>
                            <span class="font-bold text-gray-800">${c.UNPAID_BILL_LIMIT != null && c.UNPAID_BILL_LIMIT !== '' ? c.UNPAID_BILL_LIMIT : '0'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Fuel Surcharge</span>
                            <span class="font-medium text-gray-800">${fmtPct(c.FUEL_CHARGES)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Dev. Surcharge</span>
                            <span class="font-medium text-gray-800">${fmtPct(c.DEV_CHARGES)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">AWB / Docket Charge</span>
                            <span class="font-medium text-gray-800">${fmtCur(c.AWB_CHARGES)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Packing Charge</span>
                            <span class="font-medium text-gray-800">${fmtCur(c.PACKING_CHARGES)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Clearing Charge</span>
                            <span class="font-medium text-gray-800">${fmtCur(c.CLEARING_CHG)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Weight Change Tolerance</span>
                            <span class="font-medium text-gray-800">${c.WEIGHT_CHANGE != null && c.WEIGHT_CHANGE !== '' ? c.WEIGHT_CHANGE + ' Kg' : '—'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">E-Way Bill Charge</span>
                            <span class="font-medium text-gray-800">${fmtCur(c.EWAY_IF)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">% TO-PAY Surcharge</span>
                            <span class="font-medium text-gray-800">${fmtPct(c.PCT_TOPAY_IF)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">% COD Surcharge</span>
                            <span class="font-medium text-gray-800">${fmtPct(c.PCT_COD_IF)}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">% FOV (Insurance)</span>
                            <span class="font-medium text-gray-800">${fmtPct(c.PCT_FOV_IF)}</span>
                        </div>
                        <div><span class="block text-xs font-semibold text-gray-500">Credit / Late % / Bounce</span><span class="text-xs font-mono text-gray-800">${c.CREDIT_DAYS ?? '—'}d | ${c.LATE_INTEREST_PCT ?? '—'}% | ₹${c.CHEQUE_BOUNCE_CHARGE ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CN STD / Sticker</span><span class="text-xs font-mono text-gray-800">₹${c.CN_STD ?? '—'} / ₹${c.CN_STD_STICKER ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CN PRAX / Sticker</span><span class="text-xs font-mono text-gray-800">₹${c.CN_PRAX ?? '—'} / ₹${c.CN_PRAX_STICKER ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CN VAS / Sticker</span><span class="text-xs font-mono text-gray-800">₹${c.CN_VAS ?? '—'} / ₹${c.CN_VAS_STICKER ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CN PRO / Sticker</span><span class="text-xs font-mono text-gray-800">₹${c.CN_PRO ?? '—'} / ₹${c.CN_PRO_STICKER ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">CN INTL / Sticker</span><span class="text-xs font-mono text-gray-800">₹${c.CN_INTL ?? '—'} / ₹${c.CN_INTL_STICKER ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">COD Min / To-Pay Min / FOV Min</span><span class="text-xs font-mono text-gray-800">₹${c.COD_MIN_CHARGE ?? '—'} / ₹${c.TOPAY_MIN_CHARGE ?? '—'} / ₹${c.FOV_MIN_CHARGE ?? '—'}</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">Packing Min / Per Kg</span><span class="text-xs font-mono text-gray-800">₹${c.PACKING_MIN_CHARGE ?? '—'} / ₹${c.PACKING_PER_KG ?? '—'}/kg</span></div>
                        <div><span class="block text-xs font-semibold text-gray-500">Heavy Piece (5E)</span><span class="text-xs font-mono text-gray-800">${c.HEAVY_PIECE_MODE || 'NONE'} | &gt;${c.HEAVY_PIECE_ABOVE_WT ?? 0}kg | ${c.HEAVY_PIECE_MODE === 'MULTIPLIER' ? `${c.HEAVY_PIECE_MULTIPLIER ?? 1}x` : `₹${c.HEAVY_PIECE_CHARGE ?? 0}`}</span></div>
                        <div class="col-span-2 md:col-span-4"><span class="block text-xs font-semibold text-gray-500">Mode Volumetric &amp; Software Rules</span><div class="mt-1 space-y-1.5 text-xs text-gray-700">${_formatVolDivisorsView(c.VOL_DIVISORS)}${(c.SOFTWARE_MIN_CHARGE || c.SOFTWARE_PCT || c.SOFTWARE_MAX_CHARGE) ? `<div class="font-mono text-gray-700">Software Charge: Min ₹${c.SOFTWARE_MIN_CHARGE ?? 0} | ${c.SOFTWARE_PCT ?? 0}% | Max ₹${c.SOFTWARE_MAX_CHARGE ?? 0}</div>` : (!c.VOL_DIVISORS || c.VOL_DIVISORS === '{}') ? '—' : ''}</div></div>
                    </div>
                </div>

                <!-- Section 5: Platform Quotas & Access Controls -->
                <div class="border-t pt-3.5">
                    <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                        <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
                        Platform Quotas &amp; Access Controls
                    </h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Subscription Tier</span>
                            <span class="px-2 py-0.5 text-xs rounded bg-purple-100 text-purple-800 font-bold">${c.SUBSCRIPTION_TYPE || 'BASIC'}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Max Users Allowed</span>
                            <span class="font-bold text-gray-800">${c.MAX_USERS_ALLOWED || 1}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Max Logins / User</span>
                            <span class="font-bold text-gray-800">${c.MAX_LOGINS_PER_USER || 1}</span>
                        </div>
                        <div>
                            <span class="block text-xs font-semibold text-gray-500">Portal &amp; API Status</span>
                            <span class="inline-flex items-center gap-1 text-emerald-700 font-medium text-xs">
                                <span class="w-2 h-2 rounded-full bg-emerald-500"></span> Active
                            </span>
                        </div>
                    </div>
                </div>

                <!-- Section 6: Rate Matrix Table -->
                <div class="border-t pt-3.5">
                    <div class="flex items-center justify-between mb-3">
                        <h4 class="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                            <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                            Rate List (${rates.length} rates)
                        </h4>
                        <span class="text-xs text-indigo-600 font-medium">Scheme: ${c.RATE_LIST || 'STANDARD'}</span>
                    </div>`;

        if (rates.length > 0) {
            html += '<div class="overflow-x-auto"><table class="w-full text-xs border-collapse"><thead><tr class="bg-gray-100"><th class="border p-2">Mode</th><th class="border p-2">Weight</th>';
            for (let i = 1; i <= 14; i++) html += `<th class="border p-2">Z${i}</th>`;
            html += '</tr></thead><tbody>';
            rates.forEach(rate => {
                html += `<tr><td class="border p-2 font-semibold">${rate.MODE||'-'}</td><td class="border p-2 font-mono">${rate.WEIGHT||'-'}</td>`;
                for (let i = 1; i <= 14; i++) html += `<td class="border p-2 text-right font-mono">${rate[`Z${i}`]||'-'}</td>`;
                html += '</tr>';
            });
            html += '</tbody></table></div>';
        } else {
            html += '<p class="text-gray-500 text-center py-4 text-xs bg-gray-50 rounded-lg">No rates defined for this customer.</p>';
        }
        html += '</div></div>';
        document.getElementById('clientsViewContent').innerHTML = html;
    }

    // ── Switch to edit form ───────────────────────────────────────────────────
    function _switchToEdit() {
        const c = _allCustomers[_currentCode];
        if (!c) return;
        _mode = 'edit';
        _isUpdate = true;
        document.getElementById('clientsViewContainer').classList.add('hidden');
        document.getElementById('clientsEditContainer').classList.remove('hidden');
        document.getElementById('clientsFormTitle').textContent = `Edit: ${_currentCode}`;

        const form = document.getElementById('clientsForm');
        const inputs = form.querySelectorAll('[name]');
        Object.entries(c).forEach(([k, v]) => {
            if (k === 'GST_INC') {
                const gstVal = v === 'Y' ? 'I' : (v || 'E');
                const el = document.getElementById('clientsGstInc');
                if (el) el.value = gstVal;
                return;
            }
            if (k === 'WP_ALERTS') {
                const el = document.getElementById('clientsWpAlerts');
                if (el) el.value = _parseWpList(v).join(', ');
                return;
            }
            if (k === 'WP_GROUP') {
                _resetWpGroupUI();
                const ids = _parseWpList(v);
                if (ids.length) _loadWpGroups(ids);
                return;
            }
            if (k === 'MOBILE_NUMBER') {
                const form2 = document.getElementById('clientsForm');
                const ccEl  = form2.querySelector('[name="MOBILE_CC"]');
                const numEl = form2.querySelector('[name="MOBILE_NUM"]');
                const mobile = v || '';
                // Support both legacy "91-XXXXXXXXXX" and current "91XXXXXXXXXX"
                if (mobile.includes('-')) {
                    const parts = mobile.split('-');
                    if (ccEl)  ccEl.value  = parts[0];
                    if (numEl) numEl.value = parts[1];
                } else if (mobile.length >= 10) {
                    if (ccEl)  ccEl.value  = mobile.slice(0, 2);
                    if (numEl) numEl.value = mobile.slice(2);
                } else {
                    if (ccEl)  ccEl.value  = '91';
                    if (numEl) numEl.value = mobile;
                }
                return;
            }
            const el = [...inputs].find(i => i.getAttribute('name') === k);
            if (el) {
                if (PERCENT_FIELDS.includes(k) && v != null && v !== '') {
                    el.value = (parseFloat(v) * 100).toFixed(4).replace(/\.?0+$/, '');
                } else {
                    el.value = v || '';
                }
            }
        });
        const codeEl = document.getElementById('clientsCode');
        codeEl.value    = _currentCode;
        codeEl.readOnly = true;
        document.getElementById('clientsSubmitText').textContent = 'Update All';
        document.getElementById('clientsCancelBtn').classList.remove('hidden');
        document.querySelectorAll('#clientsForm .clients-section-footer').forEach(el => el.classList.remove('hidden'));

        // enable rates tab
        const ratesTab = document.getElementById('clientsTabRates');
        ratesTab.disabled = false;
        document.getElementById('clientsRateCode').textContent = _currentCode;
        _renderVolModesEditor(c.VOL_DIVISORS);
        _switchTab('details');
    }

    // ── Open add form ─────────────────────────────────────────────────────────
    function openAddPane() {
        _currentCode = null;
        _isUpdate    = false;
        _mode        = 'add';
        document.getElementById('clientsViewContainer').classList.add('hidden');
        document.getElementById('clientsEditContainer').classList.remove('hidden');
        document.getElementById('clientsMsg').classList.add('hidden');
        document.getElementById('clientsFormTitle').textContent = 'New Client';
        document.querySelectorAll('#clientsForm .clients-section-footer').forEach(el => el.classList.add('hidden'));
        
        const form = document.getElementById('clientsForm');
        form.reset();
        _clearFieldErrors(form);

        const setVal = (name, val) => {
            const el = form.querySelector(`[name="${name}"]`);
            if (el) el.value = val;
        };

        // Defaults requested:
        setVal('FUEL_CHARGES', '10');
        setVal('DEV_CHARGES', '5');
        setVal('PCT_TOPAY_IF', '0.3');
        setVal('PCT_COD_IF', '0.3');
        setVal('PCT_FOV_IF', '0.02');
        setVal('AWB_CHARGES', '0');
        setVal('PACKING_CHARGES', '0');
        setVal('CLEARING_CHG', '0');
        setVal('EWAY_IF', '0');
        setVal('WEIGHT_CHANGE', '0');
        setVal('CREDIT_LIMIT', '0');
        setVal('CROSS_LIMIT', 'No');
        setVal('BILL_CYCLE', 'M');
        setVal('MAX_USERS_ALLOWED', '1');
        setVal('MAX_LOGINS_PER_USER', '1');
        setVal('UNPAID_BILL_LIMIT', '0');
        setVal('GST_INC', 'E');
        setVal('B2B_TYPE', 'CLIENT');
        setVal('STATUS', 'ACTIVE');
        setVal('RATE_LIST', 'STANDARD');
        setVal('SUBSCRIPTION_TYPE', 'BASIC');
        setVal('MOBILE_CC', '91');
        setVal('B2B2C_TYPE', '');
        setVal('B2B2C_CODE', '');
        setVal('PRODUCT', '');
        setVal('RESP_MIN_WT', 'Y');
        setVal('20_DAYS_LIMIT', 'Y');


        const codeEl = document.getElementById('clientsCode');
        codeEl.readOnly = false;
        document.getElementById('clientsSubmitText').textContent = 'Save Customer';
        document.getElementById('clientsCancelBtn').classList.remove('hidden');
        const ratesTab = document.getElementById('clientsTabRates');
        ratesTab.disabled = true;
        _switchTab('details');
        _resetWpGroupUI();
        _renderVolModesEditor('{}');
        AdminPage.showDetail(true);
        AdminPage.showDetailPane();
    }

    // ── Validation ────────────────────────────────────────────────────────────
    // field name → [validator fn, error message]
    const FIELD_VALIDATORS = {
        'CODE':        [v => !!v.trim() && (window.InputValidator?.clientCode ? window.InputValidator.clientCode(v.trim().toUpperCase()) : /^[A-Z]{4}$/.test(v.trim().toUpperCase())), 'Code must be 4 uppercase letters (e.g., AGWL)'],
        'BRANCH':      [v => !!v.trim() && (window.InputValidator?.branchCode ? window.InputValidator.branchCode(v.trim().toUpperCase()) : /^[A-Z]{3}$/.test(v.trim().toUpperCase())), 'Branch must be 3 uppercase letters (e.g., DDN)'],
        'B2B_NAME':    [v => !!v.trim(), 'B2B Name is required'],
        'B2B_PINCODE': [v => !!v.trim() && (window.InputValidator?.pin ? window.InputValidator.pin(v.trim()) : /^[0-9]{6}$/.test(v.trim())), 'Pincode is required (6 digits)'],
        'MOBILE_NUM':  [v => !v || (window.InputValidator?.mobile ? window.InputValidator.mobile('91' + v.replace(/^91/, '')) : /^[0-9]{10}$/.test(v)), 'Invalid mobile number (10 digits)'],
        'EMAIL':       [v => !v || (window.InputValidator?.email ? window.InputValidator.email(v.trim()) : /^[A-Za-z0-9._%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,4}$/i.test(v.trim())), 'Invalid email address'],
        'GSTIN':       [v => !v || (window.InputValidator?.gstin ? window.InputValidator.gstin(v.trim().toUpperCase()) : /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v.trim().toUpperCase())), 'Invalid GSTIN format (15 characters)'],
        'PAN':         [v => !v || (window.InputValidator?.pan ? window.InputValidator.pan(v.trim().toUpperCase()) : /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(v.trim().toUpperCase())), 'Invalid PAN format (10 characters)'],
        'AADHAAR':     [v => !v || (window.InputValidator?.aadhar ? window.InputValidator.aadhar(v.trim()) : /^[0-9]{12}$/.test(v.trim())), 'Aadhaar must be 12 digits'],
        'CREDIT_LIMIT': [v => v === '' || v == null || (window.InputValidator?.nonNegative ? window.InputValidator.nonNegative(v) : parseFloat(v) >= 0), 'Credit limit must be >= 0'],
        'MAX_USERS_ALLOWED': [v => v === '' || v == null || parseInt(v) > 0, 'Max users must be > 0'],
        'MAX_LOGINS_PER_USER': [v => v === '' || v == null || parseInt(v) > 0, 'Max logins must be > 0'],
        'UNPAID_BILL_LIMIT': [v => v === '' || v == null || (/^\d+$/.test(v) && parseInt(v, 10) >= 0), 'Unpaid bill limit must be a non-negative integer (0, 1, 2...)'],
    };

    function _showFieldError(input, msg) {
        input.classList.add('border-red-500');
        let err = input.parentNode.querySelector('.field-error');
        if (!err) {
            err = document.createElement('p');
            err.className = 'field-error text-xs text-red-600 mt-1';
            input.parentNode.appendChild(err);
        }
        err.textContent = msg;
    }

    function _clearFieldErrors(form) {
        form.querySelectorAll('.border-red-500').forEach(el => el.classList.remove('border-red-500'));
        form.querySelectorAll('.field-error').forEach(el => el.remove());
    }

    function _validateForm(form) {
        if (!window.InputValidator) return true;
        _clearFieldErrors(form);
        let valid = true;
        Object.entries(FIELD_VALIDATORS).forEach(([name, [fn, msg]]) => {
            const el = form.querySelector(`[name="${name}"]`);
            if (!el || el.readOnly || el.disabled) return;
            if (!fn(el.value.trim())) {
                _showFieldError(el, msg);
                if (valid) el.focus();
                valid = false;
            }
        });
        return valid;
    }

    const SECTION_FIELDS = {
        1: ['B2B_NAME', 'BRANCH', 'B2B_TYPE', 'STATUS', 'RATE_LIST', 'B2B2C_TYPE', 'B2B2C_CODE', 'PRODUCT', 'RESP_MIN_WT', '20_DAYS_LIMIT'],
        2: ['MOBILE_NUMBER', 'EMAIL', 'B2B_ADDRESS', 'B2B_LANDMARK', 'B2B_PINCODE', 'B2B_CITY', 'B2B_STATE', 'CODE_STATE', 'WP_ALERTS', 'WP_GROUP'],
        3: ['GST_CODE', 'GSTIN', 'PAN', 'AADHAAR', 'GST_INC'],
        4: ['CREDIT_LIMIT', 'CROSS_LIMIT', 'BILL_CYCLE', 'UNPAID_BILL_LIMIT', 'CREDIT_DAYS', 'LATE_INTEREST_PCT', 'CHEQUE_BOUNCE_CHARGE'],
        5: ['FUEL_CHARGES', 'DEV_CHARGES', 'AWB_CHARGES', 'PACKING_CHARGES', 'CLEARING_CHG', 'WEIGHT_CHANGE', 'EWAY_IF', 'PCT_TOPAY_IF', 'TOPAY_MIN_CHARGE', 'PCT_COD_IF', 'PCT_FOV_IF', 'CN_STD', 'CN_STD_STICKER', 'CN_PRAX', 'CN_PRAX_STICKER', 'CN_VAS', 'CN_VAS_STICKER', 'CN_PRO', 'CN_PRO_STICKER', 'CN_INTL', 'CN_INTL_STICKER', 'COD_MIN_CHARGE', 'FOV_MIN_CHARGE', 'FOV_MIN_OWNER', 'FOV_MIN_CARRIER', 'FOV_PCT_OWNER', 'FOV_PCT_CARRIER', 'PACKING_MIN_CHARGE', 'PACKING_PER_KG', 'HEAVY_PIECE_MODE', 'HEAVY_PIECE_ABOVE_WT', 'HEAVY_PIECE_MULTIPLIER', 'HEAVY_PIECE_CHARGE', 'APPOINTMENT_FEE', 'PICKUP_CHARGE', 'RTO_CHARGE', 'REATTEMPT_CHARGE', 'DEMURRAGE_PER_DAY', 'GREEN_TAX', 'COLD_CHAIN_CHG'],
        6: ['SUBSCRIPTION_TYPE', 'MAX_USERS_ALLOWED', 'MAX_LOGINS_PER_USER'],
        7: ['VOL_DIVISORS', 'SOFTWARE_MIN_CHARGE', 'SOFTWARE_PCT', 'SOFTWARE_MAX_CHARGE'],
        8: ['CRM_NAME', 'CRM_MOBILE', 'CSD_NAME', 'CSD_MOBILE', 'ACCOUNTS_NAME', 'ACCOUNTS_MOBILE', 'AREA_MANAGER_NAME', 'AREA_MANAGER_MOBILE', 'OPS_MOBILE', 'AREA_GROUPS'],
    };

    function _getModesForVol() {
        if (_allModes && _allModes.length) {
            return [..._allModes].sort((a, b) => String(a.MODE || '').localeCompare(String(b.MODE || '')));
        }
        return [
            { SHORT: 'E', MODE: 'EXPRESS', VOL_INGR: 5000 },
            { SHORT: 'P', MODE: 'PREMIUM', VOL_INGR: 5000 },
            { SHORT: 'A', MODE: 'AIRLINE', VOL_INGR: 5000 },
            { SHORT: 'S', MODE: 'SURFACE', VOL_INGR: 4750 },
        ];
    }

    function _parseVolDivisors(raw) {
        let obj = {};
        if (raw && typeof raw === 'object') {
            obj = raw;
        } else if (typeof raw === 'string' && raw.trim()) {
            try { obj = JSON.parse(raw); } catch { obj = {}; }
        }
        const out = {};
        Object.entries(obj || {}).forEach(([k, v]) => {
            const key = String(k || '').trim().toUpperCase();
            if (!key) return;
            if (v && typeof v === 'object') {
                out[key] = {
                    mode: v.mode || '',
                    extender: v.extender !== undefined && v.extender !== '' ? Number(v.extender) : '',
                    north: v.north !== undefined && v.north !== '' ? Number(v.north) : '',
                };
            } else if (v !== '' && v != null && !isNaN(Number(v))) {
                out[key] = { mode: '', extender: Number(v), north: Number(v) };
            }
        });
        return out;
    }

    function _syncVolDivisorsHidden() {
        const tbody = document.getElementById('clientsVolModesBody');
        const hidden = document.getElementById('clientsVolDivisorsInput');
        if (!tbody || !hidden) return '{}';
        const result = {};
        tbody.querySelectorAll('tr[data-vol-short]').forEach(tr => {
            const shortKey = tr.dataset.volShort;
            const modeName = tr.dataset.volMode || '';
            const extVal = tr.querySelector('[data-vol-field="extender"]')?.value?.trim();
            const nthVal = tr.querySelector('[data-vol-field="north"]')?.value?.trim();
            if (extVal || nthVal) {
                result[shortKey] = {
                    mode: modeName,
                    extender: extVal ? Number(extVal) : '',
                    north: nthVal ? Number(nthVal) : '',
                };
            }
        });
        const jsonStr = JSON.stringify(result);
        hidden.value = jsonStr;
        return jsonStr;
    }

    function _renderVolModesEditor(rawVol) {
        const tbody = document.getElementById('clientsVolModesBody');
        if (!tbody) return;
        const parsed = _parseVolDivisors(rawVol);
        const modes = _getModesForVol();
        tbody.innerHTML = modes.map(m => {
            const shortKey = String(m.SHORT || m.MODE || '').trim().toUpperCase();
            const modeName = String(m.MODE || shortKey).trim();
            const baseVol = m.VOL_INGR || 5000;
            const entry = parsed[shortKey] || parsed[modeName.toUpperCase()] || {};
            const extVal = entry.extender !== undefined && entry.extender !== '' ? entry.extender : '';
            const nthVal = entry.north !== undefined && entry.north !== '' ? entry.north : '';
            return `
                <tr data-vol-short="${shortKey}" data-vol-mode="${modeName}">
                    <td class="px-3 py-1.5 font-semibold text-gray-800">${modeName} <span class="text-gray-400 font-mono">(${shortKey})</span></td>
                    <td class="px-3 py-1.5 text-center font-mono text-gray-500">${baseVol}</td>
                    <td class="px-3 py-1.5"><input type="number" min="1" step="1" data-vol-field="extender" value="${extVal}" placeholder="${baseVol}" class="form-input font-mono text-xs py-1 px-2 w-full"></td>
                    <td class="px-3 py-1.5"><input type="number" min="1" step="1" data-vol-field="north" value="${nthVal}" placeholder="${baseVol}" class="form-input font-mono text-xs py-1 px-2 w-full"></td>
                </tr>
            `;
        }).join('');
        tbody.querySelectorAll('input').forEach(inp => {
            inp.addEventListener('input', _syncVolDivisorsHidden);
        });
        _syncVolDivisorsHidden();
    }

    function _formatVolDivisorsView(rawVol) {
        const parsed = _parseVolDivisors(rawVol);
        const entries = Object.entries(parsed).filter(([, v]) => v.extender !== '' || v.north !== '');
        if (!entries.length) return '';
        const modeMap = new Map(_getModesForVol().map(m => [String(m.SHORT || '').toUpperCase(), m.MODE]));
        const chips = entries.map(([k, v]) => {
            const label = v.mode || modeMap.get(k) || k;
            const ext = v.extender !== '' ? v.extender : 'Default';
            const nth = v.north !== '' ? v.north : 'Default';
            return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-900 font-medium">${label} (${k}): <b class="font-mono">Ext ${ext}</b> / <b class="font-mono">North ${nth}</b></span>`;
        }).join(' ');
        return `<div class="flex flex-wrap gap-1.5">${chips}</div>`;
    }

    function _collectFormData(form) {
        _syncVolDivisorsHidden();
        ['CODE', 'BRANCH', 'GSTIN', 'PAN', 'CODE_STATE', 'B2B2C_CODE', 'PRODUCT', 'RESP_MIN_WT', '20_DAYS_LIMIT'].forEach(n => {
            const el = form.querySelector(`[name="${n}"]`);
            if (el && el.value) el.value = el.value.trim().toUpperCase();
        });
        ['B2B_NAME', 'B2B_ADDRESS', 'B2B_LANDMARK', 'B2B_CITY', 'B2B_STATE'].forEach(n => {
            const el = form.querySelector(`[name="${n}"]`);
            if (el && el.value) {
                el.value = window.InputValidator?.titleCase ? window.InputValidator.titleCase(el.value.trim()) : el.value.trim();
            }
        });
        const data = {};
        new FormData(form).forEach((v, k) => {
            if (PERCENT_FIELDS.includes(k)) {
                data[k] = v !== '' && v != null ? parseFloat(v) / 100 : 0.0;
            } else {
                data[k] = v || '';
            }
        });
        const cc  = (data.MOBILE_CC  || '91').trim();
        const num = (data.MOBILE_NUM || '').trim();
        data.MOBILE_NUMBER = num ? `${cc}${num}` : '';
        delete data.MOBILE_CC;
        delete data.MOBILE_NUM;
        ['CREDIT_LIMIT', 'AWB_CHARGES', 'PACKING_CHARGES', 'CLEARING_CHG', 'WEIGHT_CHANGE', 'EWAY_IF'].forEach(f => {
            if (data[f] !== '') data[f] = parseFloat(data[f]) || 0;
        });
        ['MAX_USERS_ALLOWED', 'MAX_LOGINS_PER_USER'].forEach(f => {
            if (data[f] !== '') data[f] = parseInt(data[f]) || null;
        });
        if (data.UNPAID_BILL_LIMIT !== '') data.UNPAID_BILL_LIMIT = parseInt(data.UNPAID_BILL_LIMIT, 10) || 0;
        data.WP_ALERTS = _parseWpList(data.WP_ALERTS);
        data.WP_GROUP = _getSelectedWpGroups();
        return data;
    }

    async function _handleSectionUpdate(sectionNum, btn) {
        if (!_isUpdate || !_currentCode) return;
        const form = document.getElementById('clientsForm');
        const fields = SECTION_FIELDS[sectionNum] || [];
        if (!fields.length) return;
        if (sectionNum === 1 && !_validateForm(form)) return;

        const allData = _collectFormData(form);
        const existing = _allCustomers[_currentCode] || {};
        const sectionData = {
            CODE: _currentCode,
            BRANCH: existing.BRANCH || '',
            STATUS: existing.STATUS || 'ACTIVE',
            RATE_LIST: existing.RATE_LIST || 'STANDARD',
        };
        fields.forEach(f => { sectionData[f] = allData[f]; });

        const spinner = btn.querySelector('.spinner');
        try {
            const writeToken = await _requestOtp(_currentCode, 'update_client');
            btn.disabled = true;
            if (spinner) spinner.classList.remove('hidden');
            const res = await b2bWrite(sectionData, _currentCode, writeToken);
            const saved = res?.record || sectionData;
            _allCustomers[_currentCode] = { ...existing, ...saved, CODE: _currentCode };
            if (window.appDB && window.appDB.db) {
                window.appDB.bulkMerge({ 'B2B': { [_currentCode]: _allCustomers[_currentCode] } }).catch(() => {});
            }
            _renderList(_allCustomers);
            _msg(`Section ${sectionNum} updated successfully.`, 'success');
            if (typeof showNotification === 'function') {
                showNotification(`✅ Section ${sectionNum} updated for ${_currentCode}`, 'success');
            }
        } catch (err) {
            if (err.message !== 'cancelled') _msg(err.message, 'error');
        } finally {
            btn.disabled = false;
            if (spinner) spinner.classList.add('hidden');
        }
    }

    // ── Form submit ───────────────────────────────────────────────────────────
    async function _handleSubmit(e) {
        e.preventDefault();
        const form = document.getElementById('clientsForm');
        if (!_validateForm(form)) return;
        const data = _collectFormData(form);

        const btn = document.getElementById('clientsSubmitBtn');
        const spinner = document.getElementById('clientsSubmitSpinner');

        try {
            const action = _isUpdate ? 'update_client' : 'new_client';
            const writeToken = await _requestOtp(data.CODE || _currentCode, action);
            btn.disabled = true; spinner.classList.remove('hidden');
            const res = await b2bWrite(data, _isUpdate ? _currentCode : null, writeToken);
            const saved = res?.record || data;
            const clientCode = (data.CODE || _currentCode || '').toUpperCase();

            // Merge into local cache
            _allCustomers[clientCode] = { ...(_allCustomers[clientCode] || {}), ...saved, CODE: clientCode };

            // Merge directly into IndexedDB
            if (window.appDB && window.appDB.db) {
                window.appDB.bulkMerge({ 'B2B': { [clientCode]: _allCustomers[clientCode] } }).catch(() => {});
            }

            _currentCode = clientCode;
            _isUpdate    = true;

            // Re-render list
            _renderList(_allCustomers);

            // Revert back to customer view
            document.getElementById('clientsEditContainer').classList.add('hidden');
            document.getElementById('clientsViewContainer').classList.remove('hidden');
            _selectClient(clientCode);
            _viewMsg('Client saved successfully.', 'success');
            if (typeof showNotification === 'function') {
                showNotification(`✅ Client ${clientCode} updated successfully`, 'success');
            }
        } catch (err) {
            if (err.message !== 'cancelled') _msg(err.message, 'error');
        } finally {
            btn.disabled = false; spinner.classList.add('hidden');
        }
    }

    // ── Rate form ─────────────────────────────────────────────────────────────
    function _generateModeCheckboxes() {
        const wrap = document.getElementById('clientsModeCheckboxes');
        if (!wrap) return;
        wrap.innerHTML = '';
        _allModes.forEach(mode => {
            if (STANDARD_MODES.includes(mode.MODE.toLowerCase())) return;
            const label = document.createElement('label');
            label.className = 'flex items-center space-x-2 text-sm cursor-pointer';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.className = 'h-4 w-4 text-indigo-600 border-gray-300 rounded';
            cb.dataset.mode = mode.MODE;
            cb.addEventListener('change', () => { if (_currentCode) _generateRateForm(_currentCode); });
            const span = document.createElement('span');
            span.textContent = mode.MODE;
            label.appendChild(cb);
            label.appendChild(span);
            wrap.appendChild(label);
        });
    }

    function _generateRateForm(code) {
        if (!code) return;
        const container = document.getElementById('clientsRateTable');
        if (!container) return;
        container.innerHTML = '';

        if (!_allModes.length) {
            container.innerHTML = '<p class="text-center p-4 text-red-500 text-sm">Mode list not available.</p>';
            return;
        }

        const customer      = _allCustomers[code];
        const isSimplified  = customer?.RATE_LIST === 'SIMPLIFIED';
        const customerRates = Object.values(_allRates).filter(r => r.CODE === code);
        const rateMap       = customerRates.reduce((acc, r) => { if (r.UID) acc[r.UID.trim()] = r; return acc; }, {});

        const b2bType = customer?.B2B_TYPE || 'CLIENT';
        const canSetDefault = ['CLIENT', 'AGENT', 'SUPER', 'SUPPLIER'].includes(b2bType);
        document.getElementById('clientsSetDefaultBtn').classList.toggle('hidden', !canSetDefault || customerRates.length > 0);
        if (document.getElementById('clientsModeCheckboxes').children.length === 0) _generateModeCheckboxes();

        const table = document.createElement('table');
        table.className = 'w-full text-xs border-collapse table-fixed';
        const thead = table.createTHead();
        const hRow  = thead.insertRow();

        [{ text: 'Mode', w: 'w-24' }, { text: 'Wt', w: 'w-16' }].forEach((h, i) => {
            const th = document.createElement('th');
            th.textContent = h.text;
            th.className   = `rate-header sticky top-0 ${h.w}`;
            th.style.left  = i === 1 ? '96px' : '0';
            th.style.zIndex = '6';
            hRow.appendChild(th);
        });

        if (isSimplified) {
            SIMPLIFIED_ZONES.forEach(z => {
                const th = document.createElement('th');
                th.textContent = z.label;
                th.className   = 'rate-header w-20';
                hRow.appendChild(th);
            });
        } else {
            for (let i = 1; i <= 14; i++) {
                const th = document.createElement('th');
                th.textContent = `Z${i}`;
                th.className   = 'rate-header w-16';
                hRow.appendChild(th);
            }
        }

        const tbody = table.createTBody();
        const branch = customer?.BRANCH || '';

        const addRow = (modeName, shortCode, weight, weights, wIdx) => {
            const uid      = `${code}${shortCode}${weight}`;
            const existing = rateMap[uid];
            const hasData  = existing && [1,2,3,4,5,6,7,8,9,10,11,12,13,14].some(i => existing[`Z${i}`] !== null && existing[`Z${i}`] !== undefined && existing[`Z${i}`] !== '');

            const row = tbody.insertRow();
            row.className      = 'rate-row';
            row.dataset.uid    = uid; row.dataset.mode = modeName; row.dataset.weight = weight; row.dataset.hasData = hasData ? 'true' : 'false';

            // Mode cell
            const mc = row.insertCell();
            mc.className  = 'rate-label-col sticky w-24';
            mc.style.left = '0'; mc.style.zIndex = '1';
            mc.appendChild(document.createTextNode(modeName));

            // Weight cell
            const wc = row.insertCell();
            wc.className  = 'rate-label-col sticky w-16 text-gray-600';
            wc.style.left = '96px'; wc.style.zIndex = '1';
            if (wIdx < weights.length - 1) {
                const btn = document.createElement('span');
                btn.className   = 'add-row-btn';
                btn.textContent = '+';
                btn.style.marginRight = '0.25rem';
                btn.onclick = () => {
                    const nextRow = tbody.querySelector(`tr[data-uid="${code}${shortCode}${weights[wIdx+1]}"]`);
                    if (nextRow) { nextRow.classList.add('visible'); btn.style.display = 'none'; }
                };
                wc.appendChild(btn);
            }
            wc.appendChild(document.createTextNode(weight));

            // Hidden fields
            [['UID',uid],['MODE',modeName],['WEIGHT',weight],['BRANCH',branch],['CODE',code],['TYPE','CLIENT']].forEach(([f,v]) => {
                const inp = document.createElement('input');
                inp.type = 'hidden'; inp.name = `rate_${uid}_${f}`; inp.value = v;
                wc.appendChild(inp);
            });

            // Zone inputs
            if (isSimplified) {
                SIMPLIFIED_ZONES.forEach(z => {
                    const td = row.insertCell(); td.className = 'rate-data-cell';
                    const inp = document.createElement('input');
                    inp.type = 'number'; inp.step = 'any';
                    inp.className = 'form-input rate-input w-full simplified-zone-input';
                    inp.dataset.zones = JSON.stringify(z.zones); inp.dataset.uid = uid;
                    inp.value = existing?.[`Z${z.zones[0]}`] ?? '';
                    inp.placeholder = z.label;
                    td.appendChild(inp);
                });
            } else {
                for (let i = 1; i <= 14; i++) {
                    const td = row.insertCell(); td.className = 'rate-data-cell';
                    const inp = document.createElement('input');
                    inp.type = 'number'; inp.step = 'any';
                    inp.name = `rate_${uid}_Z${i}`;
                    inp.className = 'form-input rate-input w-full';
                    inp.value = existing?.[`Z${i}`] ?? '';
                    inp.placeholder = `Z${i}`;
                    td.appendChild(inp);
                }
            }
        };

        _allModes.forEach(mode => {
            const modeName  = mode.MODE;
            const shortCode = mode.SHORT;
            if (!shortCode) return;
            const modeLower = modeName.toLowerCase();
            const isStd     = STANDARD_MODES.includes(modeLower);
            const isChecked = !!document.querySelector(`#clientsModeCheckboxes input[data-mode="${modeName}"]`)?.checked;
            const hasModeData = customerRates.some(r => r.MODE === modeName);
            if (!isStd && !isChecked && !hasModeData) return;

            const weights  = (modeLower === 'express' || modeLower === 'premium') ? STATIC_WEIGHTS : DYNAMIC_WEIGHTS;
            const uidShort = modeLower === 'express' ? 'E' : modeLower === 'premium' ? 'P' : shortCode;
            weights.forEach((w, idx) => addRow(modeName, uidShort, w, weights, idx));
        });

        container.appendChild(table);

        // Visibility — use .visible class (matches style.css .rate-row.visible)
        tbody.querySelectorAll('.rate-row').forEach(row => {
            const mode = row.dataset.mode.toLowerCase();
            const w    = row.dataset.weight;
            const show = row.dataset.hasData === 'true'
                || ((mode === 'premium' || mode === 'express') && ['0.5', '0.5A'].includes(w))
                || (mode === 'airline' && ['3','10','25'].includes(w))
                || (mode === 'surface' && ['3','10','25','50'].includes(w))
                || ['3','10','25','50'].includes(w);
            if (show) row.classList.add('visible');
        });

        // Hide + buttons for consecutive visible rows
        const modeGroups = {};
        tbody.querySelectorAll('.rate-row.visible').forEach(row => {
            const m = row.dataset.mode;
            if (!modeGroups[m]) modeGroups[m] = [];
            modeGroups[m].push(row);
        });
        Object.values(modeGroups).forEach(rows =>
            rows.slice(0, -1).forEach(row => {
                const btn = row.querySelector('.add-row-btn');
                if (btn) btn.style.display = 'none';
            })
        );
    }

    function _setDefaultRates() {
        if (!_currentCode) return;
        const customer = _allCustomers[_currentCode];
        const b2bType = customer?.B2B_TYPE || 'CLIENT';
        const isPartner = ['AGENT', 'SUPER', 'SUPPLIER'].includes(b2bType);
        if (!isPartner && b2bType !== 'CLIENT') {
            _msg('Default rate chart is only for CLIENT, AGENT, SUPER, or SUPPLIER.', 'error');
            return;
        }
        const branch = customer?.BRANCH || 'RRK';
        const dbDefaults = !isPartner
            ? Object.values(_allRates).filter(r => r.CODE === 'DFLT' && r.BRANCH === branch && r.TYPE === 'CLIENT')
            : [];
        const sourceChart = isPartner ? DEFAULT_PARTNER_MAX_10_RATES : DEFAULT_CLIENT_MAX_RATES;
        const defaults = dbDefaults.length
            ? dbDefaults
            : sourceChart.map(d => {
                const row = { UID: `DFLT${d.SHORT}${d.WLBL}` };
                d.Z.forEach((v, idx) => { row[`Z${idx + 1}`] = v; });
                return row;
            });

        const isSimplified = customer?.RATE_LIST === 'SIMPLIFIED';
        defaults.forEach(def => {
            const uid = `${_currentCode}${def.UID.replace('DFLT', '')}`;
            const tr = document.querySelector(`#clientsRateForm tr[data-uid="${uid}"]`);
            if (tr) tr.classList.add('visible');

            if (isSimplified) {
                document.querySelectorAll('#clientsRateForm .simplified-zone-input').forEach(inp => {
                    if (inp.dataset.uid !== uid) return;
                    const zList = JSON.parse(inp.dataset.zones || '[]');
                    const maxVal = Math.max(0, ...zList.map(z => parseFloat(def[`Z${z}`]) || 0));
                    inp.value = maxVal > 0 ? maxVal : '';
                });
            } else {
                for (let i = 1; i <= 14; i++) {
                    const inp = document.querySelector(`#clientsRateForm input[name="rate_${uid}_Z${i}"]`);
                    const v = def[`Z${i}`];
                    if (inp && v != null && v > 0) inp.value = v;
                }
            }
        });
        _msg(`Default ${isPartner ? `${b2bType} (Carrier Max + 10%)` : 'CLIENT (Max Depth)'} rates loaded. Click "Save All Rates" to save.`, 'success');
    }

    async function _handleRateSubmit(e) {
        e.preventDefault();
        if (!_currentCode) { _msg('No client selected.', 'error'); return; }

        const customer     = _allCustomers[_currentCode];
        const isSimplified = customer?.RATE_LIST === 'SIMPLIFIED';
        const grouped      = {};
        const form         = document.getElementById('clientsRateForm');

        form.querySelectorAll('input[type="hidden"]').forEach(inp => {
            const m = inp.name.match(/^rate_([^_]+)_(.+)$/);
            if (!m) return;
            const uid = m[1]; const field = m[2];
            if (!grouped[uid]) grouped[uid] = { UID: uid };
            grouped[uid][field] = field === 'WEIGHT' ? (parseFloat(inp.value) || inp.value) : (inp.value || '');
        });

        if (isSimplified) {
            form.querySelectorAll('.simplified-zone-input').forEach(inp => {
                const uid = inp.dataset.uid; const zones = JSON.parse(inp.dataset.zones); const val = parseFloat(inp.value);
                if (!grouped[uid]) grouped[uid] = { UID: uid };
                zones.forEach(z => { grouped[uid][`Z${z}`] = isNaN(val) || inp.value === '' ? null : val; });
            });
        } else {
            form.querySelectorAll('input[type="number"]').forEach(inp => {
                const m = inp.name.match(/^rate_([^_]+)_(Z\d+)$/);
                if (!m) return;
                const uid = m[1]; const field = m[2];
                if (!grouped[uid]) grouped[uid] = { UID: uid };
                const n = parseFloat(inp.value);
                grouped[uid][field] = isNaN(n) || inp.value === '' ? null : n;
            });
        }

        const rates = Object.values(grouped).filter(r =>
            [1,2,3,4,5,6,7,8,9,10,11,12,13,14].some(i => r[`Z${i}`] != null && r[`Z${i}`] !== undefined)
        );
        if (!rates.length) { _msg('No rate data entered.', 'error'); return; }

        const btn = document.getElementById('clientsSaveRatesBtn');
        const sp  = document.getElementById('clientsRatesSpinner');
        try {
            const writeToken = await _requestOtp(_currentCode, 'save_rates');
            btn.disabled = true; sp.classList.remove('hidden');
            await b2bWriteRateList(_currentCode, rates, writeToken);
            _msg('Rates saved successfully.', 'success');
        } catch (err) {
            if (err.message !== 'cancelled') _msg(err.message, 'error');
        } finally {
            btn.disabled = false; sp.classList.add('hidden');
        }
    }

    // ── Delete flow ───────────────────────────────────────────────────────────
    function _showDeleteConfirm() {
        if (!_currentCode) return;
        const c = _allCustomers[_currentCode];
        document.getElementById('clientsDeleteName').textContent = `${c?.B2B_NAME || ''} (${_currentCode})`;
        document.getElementById('clientsDeleteConfirm').classList.remove('hidden');
    }

    async function _confirmDelete() {
        const btn = document.getElementById('clientsConfirmDeleteBtn');
        const sp  = document.getElementById('clientsDeleteSpinner');
        try {
            const writeToken = await _requestOtp(_currentCode, 'delete_client');
            btn.disabled = true; sp.classList.remove('hidden');
            await b2bDelete(_currentCode, writeToken);
            document.getElementById('clientsDeleteConfirm').classList.add('hidden');
            document.getElementById('clientsViewContainer').classList.add('hidden');
            _currentCode = null; _isUpdate = false;
            _showB2bOverview();
            _msg('Client deleted.', 'success');
        } catch (err) {
            if (err.message !== 'cancelled') _viewMsg(err.message, 'error');
        } finally {
            btn.disabled = false; sp.classList.add('hidden');
        }
    }

    // ── Update B2B2C link handler ───────────────────────────────────────────
    async function _handleUpdateB2b2c() {
        if (!_isUpdate || !_currentCode) {
            const msg = 'Client must be saved first before updating B2B2C.';
            if (typeof showNotification === 'function') {
                showNotification(`⚠️ ${msg}`, 'warning');
            }
            _msg(msg, 'error');
            return;
        }

        const form = document.getElementById('clientsForm');
        if (!form) return;
        const b2b2cType = form.querySelector('[name="B2B2C_TYPE"]')?.value || '';
        const codeInput = form.querySelector('[name="B2B2C_CODE"]');
        let b2b2cCode = codeInput ? codeInput.value.trim().toUpperCase() : '';

        const btn = document.getElementById('clientsUpdateB2b2cBtn');
        const origText = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<span class="inline-block animate-spin mr-1">⟳</span> Updating...`;
        }

        try {
            const res = await b2bUpdateB2B2CLink(_currentCode, b2b2cType, b2b2cCode);
            const savedCode = res?.B2B2C_CODE || b2b2cCode;
            if (codeInput && savedCode) {
                codeInput.value = savedCode;
            }

            // Update local memory cache
            if (_allCustomers[_currentCode]) {
                _allCustomers[_currentCode].B2B2C_TYPE = b2b2cType;
                _allCustomers[_currentCode].B2B2C_CODE = savedCode;
            }

            // Update IndexedDB
            if (window.appDB && window.appDB.db) {
                window.appDB.bulkMerge({ 'B2B': { [_currentCode]: _allCustomers[_currentCode] } }).catch(() => {});
            }

            const successMsg = `B2B2C link updated for ${_currentCode}${savedCode ? ' (Code: ' + savedCode + ')' : ''}`;
            _msg(successMsg, 'success');
            if (typeof showNotification === 'function') {
                showNotification(`✅ ${successMsg}`, 'success');
            }
        } catch (err) {
            _msg(err.message || 'Failed to update B2B2C link', 'error');
            if (typeof showNotification === 'function') {
                showNotification(`❌ ${err.message || 'Failed to update B2B2C link'}`, 'error');
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origText;
            }
        }
    }

    // ── Bind all detail pane events ───────────────────────────────────────────
    function _bindDetailEvents() {
        _initPincode();

        document.getElementById('clientsTabDetails').addEventListener('click', () => _switchTab('details'));
        document.getElementById('clientsTabRates').addEventListener('click', () => {
            if (!document.getElementById('clientsTabRates').disabled) _switchTab('rates');
        });


        document.getElementById('clientsEditBtn').addEventListener('click', _switchToEdit);
        document.getElementById('clientsDeleteBtn').addEventListener('click', _showDeleteConfirm);
        document.getElementById('clientsPrintBtn').addEventListener('click', () => _viewMsg('Print template coming soon.', 'info'));
        document.getElementById('clientsEmailBtn').addEventListener('click', async () => {
            if (!_currentCode) return;
            const c = (_clients || []).find(x => x.CODE === _currentCode);
            if (!c || !c.EMAIL) {
                _viewMsg('No email address configured for this client.', 'error');
                return;
            }
            if (!window.confirm(`Send welcome/account email to ${c.EMAIL}?`)) return;
            try {
                await callApi('/api/mail/send-template', {
                    to: c.EMAIL,
                    template: 'WELCOME_CLIENT',
                    branch_code: c.BRANCH || '',
                    vars: { NAME: c.B2B_NAME || c.CODE, CODE: c.CODE, BRANCH: c.BRANCH || '' },
                }, 'POST');
                _viewMsg(`Email sent to ${c.EMAIL}.`, 'success');
            } catch (err) {
                _viewMsg(err?.message || 'Failed to send email.', 'error');
            }
        });
        document.getElementById('clientsCancelBtn').addEventListener('click', () => {
            if (_isUpdate && _currentCode) {
                // back to view
                document.getElementById('clientsEditContainer').classList.add('hidden');
                document.getElementById('clientsViewContainer').classList.remove('hidden');
                _selectClient(_currentCode);
            } else {
                _currentCode = null;
                _showB2bOverview();
            }
        });
        document.getElementById('clientsForm').addEventListener('submit', _handleSubmit);
        document.getElementById('clientsFillDefaultsBtn')?.addEventListener('click', _fillDefaultB2bFields);
        document.querySelectorAll('#clientsForm .clients-section-update-btn').forEach(btn => {
            btn.addEventListener('click', () => _handleSectionUpdate(Number(btn.dataset.section), btn));
        });
        // clear validation errors on input
        document.getElementById('clientsForm').addEventListener('input', e => {
            if (e.target.classList.contains('border-red-500')) {
                e.target.classList.remove('border-red-500');
                const err = e.target.parentNode.querySelector('.field-error');
                if (err) err.remove();
            }
        });

        // Auto-uppercase code & tax fields on typing
        ['CODE', 'BRANCH', 'GSTIN', 'PAN', 'CODE_STATE'].forEach(name => {
            const el = document.querySelector(`#clientsForm [name="${name}"]`);
            if (el) {
                el.addEventListener('input', () => {
                    el.value = el.value.toUpperCase();
                });
            }
        });

        // Auto-title-case Name, Address, Landmark, City, State on blur
        ['B2B_NAME', 'B2B_ADDRESS', 'B2B_LANDMARK', 'B2B_CITY', 'B2B_STATE'].forEach(name => {
            const el = document.querySelector(`#clientsForm [name="${name}"]`);
            if (el) {
                el.addEventListener('blur', () => {
                    if (el.value && window.InputValidator?.titleCase) {
                        el.value = window.InputValidator.titleCase(el.value.trim());
                    }
                });
            }
        });

        document.getElementById('clientsSetDefaultBtn').addEventListener('click', _setDefaultRates);
        document.getElementById('clientsLoadGroupsBtn').addEventListener('click', () => _loadWpGroups(_getSelectedWpGroups()));
        document.getElementById('clientsRateForm').addEventListener('submit', _handleRateSubmit);

        const updateB2b2cBtn = document.getElementById('clientsUpdateB2b2cBtn');
        if (updateB2b2cBtn) {
            updateB2b2cBtn.addEventListener('click', _handleUpdateB2b2c);
        }

        document.getElementById('clientsConfirmDeleteBtn').addEventListener('click', _confirmDelete);
        document.getElementById('clientsCancelDeleteBtn').addEventListener('click', () => {
            document.getElementById('clientsDeleteConfirm').classList.add('hidden');
        });
    }

    // ── Data load ─────────────────────────────────────────────────────────────
    function _handleData(data, isBackgroundSync = false) {
        if (!data) return;
        _allCustomers = data.B2B    || {};
        _allModes     = data.MODES  ? Object.values(data.MODES) : [];
        _allRates     = data.RATES  || {};
        _renderList(_allCustomers);

        if (isBackgroundSync) {
            // Check if user is actively adding or editing in the form
            const editEl = document.getElementById('clientsEditContainer');
            const isEditing = (editEl && !editEl.classList.contains('hidden')) || _mode === 'edit' || _mode === 'add';
            if (isEditing) {
                // DO NOT touch or reset the form while user is typing!
                return;
            }
            if (_mode === 'view' && _currentCode && _allCustomers[_currentCode]) {
                _renderView(_allCustomers[_currentCode]);
            } else if (_mode === 'overview') {
                _showB2bOverview();
            }
            return;
        }

        if (!_currentCode && _mode === 'overview') {
            _showB2bOverview();
        }
    }

    function load() {
        _injectListPane();
        // always re-inject — _showSplit wipes detailView each time
        _injectDetailPane();
        getAppData().then(data => {
            if (!data) return;
            _handleData(data, false);
            // restore selected client view after DOM re-inject
            if (_currentCode && _allCustomers[_currentCode]) {
                _selectClient(_currentCode);
            }
        });
        // Always fetch live SQLite-enriched B2B metrics (Billed/Unbilled/Unpaid/Lock/Crossover)
        if (typeof callApi === 'function') {
            callApi('/api/getData?collection=B2B', {}, 'GET').then(res => {
                if (res?.status === 'success' && res.data) {
                    _allCustomers = res.data;
                    _renderList(_allCustomers);
                    const editEl = document.getElementById('clientsEditContainer');
                    const isEditing = (editEl && !editEl.classList.contains('hidden')) || _mode === 'edit' || _mode === 'add';
                    if (!isEditing) {
                        if (_mode === 'view' && _currentCode && _allCustomers[_currentCode]) {
                            _renderView(_allCustomers[_currentCode]);
                        } else if (_mode === 'overview') {
                            _showB2bOverview();
                        }
                    }
                }
            }).catch(() => {});
        }
    }

    window.addEventListener('appDataRefreshed', e => {
        if (window.AdminPage?.getActiveTile() === 'clients' && e.detail?.data) {
            _handleData(e.detail.data, true);
        }
    });

    // ── Public API ────────────────────────────────────────────────────────────
    return { load, search, openAddPane };

})();

window.AdminClients = AdminClients;
