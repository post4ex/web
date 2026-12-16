// ============================================================================
// SHIPMENTS-REPORTS.JS — Tile-specific Reports for Shipments.html
// Pattern: Pinned left-pane Reports button -> Popup Modal -> Right-pane Report
// Currently enabled tiles: 'all' (Total Shipments)
// ============================================================================

const ShipmentsReports = (() => {
    let _currentModalTile = null;
    let _modalInitialized = false;
    let _destOptions = [];
    const ENABLED_TILES = new Set([
        'all', 'assign-carrier', 'overduetat', 'exceptions', 'pending-pod',
        'ofd', 'delivered', 'tat', 'topay', 'cod', 'heavy', 'highvalue', 'new-bookings', 'fov'
    ]);

    const TILE_FILTER_DEFS = {
        ofd: {
            label: 'Out for Delivery (OFD)',
            reportTitle: 'Out for Delivery Report',
            f1: { label: 'Priority Scope', default: 'all', options: [['all', 'All OFD Shipments'], ['collect', 'COD / To-Pay Collection Only'], ['tat_risk', 'TAT Due Today / Overdue']] },
        },
        delivered: {
            label: 'Delivered Shipments',
            reportTitle: 'Delivered Shipments Report',
            f1: { label: 'Delivery & POD Scope', default: 'all', options: [['all', 'All Delivered'], ['ontime', 'On-Time Delivered'], ['late', 'Late Delivered'], ['pending_pod', 'Delivered — Pending POD'], ['pod_uploaded', 'Delivered — POD Uploaded']] },
        },
        tat: {
            label: 'TAT Due (Next 3 Days)',
            reportTitle: 'TAT Due Shipments Report',
            f1: { label: 'Due Window', default: '3d', options: [['3d', 'Next 3 Days (Default)'], ['today', 'Due Today Only'], ['tomorrow', 'Due Tomorrow Only']] },
            f2: { label: 'Delivery Status', default: 'pending', options: [['pending', 'Pending Only (Exclude Delivered)'], ['all', 'All (Include Delivered)'], ['delivered', 'Delivered Only']] },
        },
        topay: {
            label: 'To-Pay Shipments',
            reportTitle: 'To-Pay Shipments Report',
            f1: { label: 'Delivery Status', default: 'undelivered', options: [['undelivered', 'Undelivered Only (Active)'], ['delivered', 'Delivered Only'], ['all', 'All To-Pay']] },
        },
        cod: {
            label: 'COD Shipments',
            reportTitle: 'COD Shipments Report',
            f1: { label: 'Delivery Status', default: 'undelivered', options: [['undelivered', 'Undelivered Only (Active)'], ['delivered', 'Delivered Only'], ['all', 'All COD']] },
            f2: { label: 'Min COD Amount', default: '0', options: [['0', 'Any COD (> ₹0)'], ['1000', '₹1,000+'], ['5000', '₹5,000+'], ['10000', '₹10,000+'], ['25000', '₹25,000+']] },
        },
        heavy: {
            label: 'Heavy Shipments (> 25 kg)',
            reportTitle: 'Heavy Shipments Report',
            f1: { label: 'Delivery Status', default: 'undelivered', options: [['undelivered', 'Undelivered Only (Active)'], ['delivered', 'Delivered Only'], ['all', 'All Heavy']] },
            f2: { label: 'Min Actual Weight', default: '25', options: [['25', '> 25 kg (Default)'], ['50', '> 50 kg'], ['100', '> 100 kg'], ['250', '> 250 kg'], ['500', '> 500 kg']] },
        },
        highvalue: {
            label: 'High Value Shipments (> ₹1L)',
            reportTitle: 'High Value Shipments Report',
            f1: { label: 'Delivery Status', default: 'undelivered', options: [['undelivered', 'Undelivered Only (Active)'], ['delivered', 'Delivered Only'], ['all', 'All High Value']] },
            f2: { label: 'Min Declared Value', default: '100000', options: [['100000', '> ₹1,00,000 (Default)'], ['200000', '> ₹2,00,000'], ['500000', '> ₹5,00,000'], ['1000000', '> ₹10,00,000']] },
        },
        'new-bookings': {
            label: 'New Bookings (Unassigned)',
            reportTitle: 'New Bookings Report',
            f1: { label: 'Booking Window', default: '24h', options: [['24h', 'Last 24 Hours (Default)'], ['48h', 'Last 48 Hours'], ['7d', 'Last 7 Days']] },
        },
        fov: {
            label: 'FOV Insured Shipments',
            reportTitle: 'FOV Shipments Report',
            f1: { label: 'Delivery Status', default: 'undelivered', options: [['undelivered', 'Undelivered Only (Active)'], ['delivered', 'Delivered Only'], ['all', 'All FOV']] },
            f2: { label: 'Min Declared Value', default: '0', options: [['0', 'Any Value'], ['50000', '₹50,000+'], ['100000', '₹1,00,000+'], ['500000', '₹5,00,000+']] },
        },
    };

    function _hasPod(ref) {
        if (typeof uploadsDataMap === 'undefined') return false;
        const uploads = uploadsDataMap.get(ref) || [];
        return uploads.some(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'POD');
    }

    function _esc(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function _fmtMoney(n) {
        const num = Number(n) || 0;
        return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function _fmtDateStr(val) {
        if (!val) return '—';
        if (typeof fmtDate === 'function') return fmtDate(val, 'date');
        const d = new Date(val);
        return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('en-IN');
    }

    function _toYmd(d) {
        return d.getFullYear() + '-' +
            String(d.getMonth() + 1).padStart(2, '0') + '-' +
            String(d.getDate()).padStart(2, '0');
    }

    function _getOrderDateMs(order) {
        if (typeof parseDate === 'function') {
            const d = parseDate(order.ORDER_DATE);
            return d ? d.getTime() : 0;
        }
        const n = Number(order.ORDER_DATE || 0);
        return n > 1e11 ? n : n * 1000;
    }

    function _getStatusLabel(order) {
        const s = (typeof shipmentsDataMap !== 'undefined') ? shipmentsDataMap.get(order.REFERENCE) : null;
        const st = String(s?.state || s?.STATE || '').trim().toUpperCase();
        if (st === 'DELIVERED' || st === 'LIKELYDELIVERED') return st;
        if (!String(order.AWB_NUMBER || '').trim() || !String(order.CARRIER || '').trim()) return 'UNASSIGNED';
        if (st) return st;
        return 'BOOKED';
    }

    function _getTatMetrics(order) {
        const tat = parseInt(order.TAT || 0, 10);
        const orderMs = _getOrderDateMs(order);
        if (!tat || !orderMs) return { tat: 0, dueMs: 0, delivMs: 0, delayDays: 0, bucket: 'NO_TAT' };
        const dueMs = orderMs + tat * 86400000;
        const s = (typeof shipmentsDataMap !== 'undefined') ? shipmentsDataMap.get(order.REFERENCE) : null;
        const st = String(s?.state || s?.STATE || '').trim().toLowerCase();
        const isDel = st === 'delivered' || st === 'likelydelivered';
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        if (isDel) {
            const rawDel = Number(s?.LAST_UPDATED || s?.LAST_TRACKED || s?.TIME_STAMP || 0);
            const delivMs = rawDel > 1e11 ? rawDel : rawDel * 1000;
            if (delivMs && delivMs > dueMs) {
                const dDays = Math.max(1, Math.ceil((delivMs - dueMs) / 86400000));
                return { tat, dueMs, delivMs, delayDays: dDays, bucket: 'LATE_DELIVERED' };
            }
            return { tat, dueMs, delivMs, delayDays: 0, bucket: 'ONTIME_DELIVERED' };
        }
        if (dueMs < todayStart.getTime()) {
            const dDays = Math.max(1, Math.floor((todayStart.getTime() - dueMs) / 86400000) + 1);
            return { tat, dueMs, delivMs: 0, delayDays: dDays, bucket: 'OVERDUE_PENDING' };
        }
        return { tat, dueMs, delivMs: 0, delayDays: 0, bucket: 'IN_TAT' };
    }

    function syncTileButton(tile) {
        if (tile === 'assign-carrier') {
            const acBtn = document.getElementById('acReportBtn');
            if (acBtn) acBtn.onclick = () => openReportModal('assign-carrier');
            return;
        }
        const container = document.getElementById('shipmentReportBtnContainer');
        const btn = document.getElementById('shipmentReportBtn');
        if (!container || !btn) return;
        const show = ENABLED_TILES.has(tile);
        container.classList.toggle('hidden', !show);
        if (show) {
            btn.onclick = () => openReportModal(tile);
        } else {
            btn.onclick = null;
        }
    }

    function hideReportView() {
        document.getElementById('shipmentReportView')?.classList.add('hidden');
        document.getElementById('acReportView')?.classList.add('hidden');
        ['shipmentListPane', 'ac-list-pane', 'ordersListPane'].forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.classList.remove('hidden'); el.style.display = ''; }
        });
    }

    function _ensureModal() {
        if (document.getElementById('shipmentReportModal')) return;
        const modal = document.createElement('div');
        modal.id = 'shipmentReportModal';
        modal.className = 'modal-overlay hidden';
        modal.style.zIndex = '1000';
        modal.innerHTML = `
            <div class="modal-content space-y-3 max-w-lg bg-white rounded-xl shadow-lg border border-gray-100 p-5 w-full mx-4 max-h-[90vh] overflow-y-auto">
                <div class="flex justify-between items-center border-b pb-3">
                    <h2 class="text-base font-bold text-gray-800">📊 Generate Shipments Report</h2>
                    <button id="srCloseBtn" type="button" class="p-1 text-gray-400 hover:text-gray-700 font-bold">✕</button>
                </div>
                <div class="space-y-3 text-xs">
                    <div id="srTileSelectWrap" class="hidden">
                        <label class="block font-semibold text-gray-700 mb-1">Report Type</label>
                        <select id="srTileSelect" class="form-input text-xs w-full">
                            <option value="all">Total Shipments (All Bookings)</option>
                            <option value="assign-carrier">Assign Carrier</option>
                            <option value="overduetat">Overdue TAT &amp; Late Delivery</option>
                            <option value="exceptions">Exception Shipments</option>
                            <option value="pending-pod">Pending PODs</option>
                            <option value="ofd">Out for Delivery (OFD)</option>
                            <option value="delivered">Delivered Shipments</option>
                            <option value="tat">TAT Due (Next 3 Days)</option>
                            <option value="topay">To-Pay Shipments</option>
                            <option value="cod">COD Shipments</option>
                            <option value="heavy">Heavy Shipments (&gt; 25 kg)</option>
                            <option value="highvalue">High Value Shipments (&gt; ₹1L)</option>
                            <option value="new-bookings">New Bookings</option>
                            <option value="fov">FOV Insured Shipments</option>
                        </select>
                    </div>
                    <p id="srTargetLabel" class="font-medium text-gray-700 bg-gray-50 p-2 rounded border border-gray-200"></p>
                    <div id="srScopeWrap" class="hidden">
                        <label class="block font-semibold text-gray-700 mb-1">Assignment Scope</label>
                        <select id="srScopeSelect" class="form-input text-xs w-full">
                            <option value="unassigned">Unassigned Only (No AWB / No Carrier)</option>
                            <option value="assigned">Assigned Only (Has AWB &amp; Carrier)</option>
                            <option value="all">All Orders</option>
                        </select>
                    </div>
                    <div id="srPodWrap" class="hidden">
                        <label class="block font-semibold text-purple-900 mb-1">POD Status Scope</label>
                        <select id="srPodSelect" class="form-input text-xs w-full">
                            <option value="pending_pod">Pending PODs Only (Delivered without POD)</option>
                            <option value="uploaded_pod">POD Uploaded Only</option>
                            <option value="all_delivered">All Delivered Shipments</option>
                        </select>
                    </div>
                    <div id="srTileFiltersWrap" class="grid grid-cols-1 sm:grid-cols-2 gap-2 hidden p-2.5 bg-indigo-50 rounded-lg border border-indigo-200">
                        <div id="srDyn1Wrap">
                            <label id="srDyn1Label" class="block font-semibold text-indigo-900 mb-1"></label>
                            <select id="srDyn1Select" class="form-input text-xs w-full"></select>
                        </div>
                        <div id="srDyn2Wrap" class="hidden">
                            <label id="srDyn2Label" class="block font-semibold text-indigo-900 mb-1"></label>
                            <select id="srDyn2Select" class="form-input text-xs w-full"></select>
                        </div>
                    </div>
                    <div id="srTatFiltersWrap" class="grid grid-cols-1 sm:grid-cols-3 gap-2 hidden p-2.5 bg-red-50 rounded-lg border border-red-200">
                        <div>
                            <label class="block font-semibold text-red-900 mb-1">TAT Scope</label>
                            <select id="srTatScopeSelect" class="form-input text-xs w-full">
                                <option value="both_breached">Pending Overdue + Late Delivered</option>
                                <option value="overdue_pending">Pending Overdue Only</option>
                                <option value="late_delivered">Late Delivered Only</option>
                                <option value="ontime_delivered">On-Time Delivered</option>
                                <option value="all_with_tat">All Shipments with TAT</option>
                            </select>
                        </div>
                        <div>
                            <label class="block font-semibold text-red-900 mb-1">Min Delay</label>
                            <select id="srMinDelaySelect" class="form-input text-xs w-full">
                                <option value="1">1+ Days Late</option>
                                <option value="2">2+ Days Late</option>
                                <option value="3">3+ Days Late</option>
                                <option value="5">5+ Days Late</option>
                                <option value="7">7+ Days Late (Critical)</option>
                                <option value="0">Any (Include On-Time)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block font-semibold text-red-900 mb-1">Tracking State</label>
                            <select id="srTrackStateSelect" class="form-input text-xs w-full">
                                <option value="">All States</option>
                                <option value="intransit">In Transit</option>
                                <option value="outfordelivery">Out for Delivery</option>
                                <option value="exception">Exception</option>
                                <option value="delivered">Delivered</option>
                                <option value="unassigned">Unassigned / Booked</option>
                            </select>
                        </div>
                    </div>
                    <div>
                        <label class="block font-semibold text-gray-700 mb-1">Select Period</label>
                        <select id="srPeriodSelect" class="form-input text-xs w-full">
                            <option value="30d">Last 30 Days</option>
                            <option value="month">This Month</option>
                            <option value="3m">Last 3 Months</option>
                            <option value="cfy">Current FY</option>
                            <option value="all">All Time</option>
                            <option value="custom">Custom Date Range</option>
                        </select>
                    </div>
                    <div id="srCustomDates" class="grid grid-cols-2 gap-3 hidden">
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">Start Date</label>
                            <input type="date" id="srStartDate" class="form-input text-xs w-full">
                        </div>
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">End Date</label>
                            <input type="date" id="srEndDate" class="form-input text-xs w-full">
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">Branch</label>
                            <select id="srBranchSelect" class="form-input text-xs w-full"><option value="">All Branches</option></select>
                        </div>
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">Client Code</label>
                            <select id="srClientSelect" class="form-input text-xs w-full"><option value="">All Clients</option></select>
                        </div>
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">Carrier</label>
                            <select id="srCarrierSelect" class="form-input text-xs w-full"><option value="">All Carriers</option></select>
                        </div>
                        <div>
                            <label class="block font-semibold text-gray-700 mb-1">Mode</label>
                            <select id="srModeSelect" class="form-input text-xs w-full"><option value="">All Modes</option></select>
                        </div>
                        <div class="relative">
                            <label class="block font-semibold text-gray-700 mb-1">Destination (City / Pin / State / Zone)</label>
                            <input type="text" id="srDestInput" autocomplete="off" class="form-input text-xs w-full" placeholder="Type City, Pin, State or Zone...">
                            <div id="srDestDropdown" class="hidden absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-44 overflow-y-auto z-50 text-xs"></div>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label class="block font-semibold text-gray-700 mb-1">Min Wt (kg)</label>
                                <input type="number" step="0.1" min="0" id="srWeightMin" class="form-input text-xs w-full" placeholder="0">
                            </div>
                            <div>
                                <label class="block font-semibold text-gray-700 mb-1">Max Wt (kg)</label>
                                <input type="number" step="0.1" min="0" id="srWeightMax" class="form-input text-xs w-full" placeholder="Any">
                            </div>
                        </div>
                    </div>
                    <div class="pt-2 border-t border-gray-100 space-y-2">
                        <div class="p-2.5 bg-blue-50/70 rounded-lg border border-blue-200/80">
                            <span class="block font-semibold text-blue-900 mb-1.5">Status Filter (Leave unchecked for All)</span>
                            <div class="grid grid-cols-3 gap-x-2 gap-y-1.5 text-xs">
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_unassigned" value="unassigned"> <span>Unassigned</span></label>
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_booked" value="booked"> <span>Booked</span></label>
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_intransit" value="intransit"> <span>In Transit</span></label>
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_outfordelivery" value="outfordelivery"> <span>OFD</span></label>
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_exception" value="exception"> <span>Exception</span></label>
                                <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srSt_delivered" value="delivered"> <span>Delivered</span></label>
                            </div>
                        </div>
                        <div class="flex flex-wrap items-center gap-4">
                            <span class="font-semibold text-gray-700">Amount Display:</span>
                            <label class="inline-flex items-center gap-1.5 cursor-pointer text-indigo-700 font-semibold">
                                <input type="checkbox" id="srAmtDetailedChk" class="rounded border-gray-300 text-indigo-600">
                                <span>Detailed Charges &amp; GST</span>
                            </label>
                            <label class="inline-flex items-center gap-1.5 cursor-pointer text-rose-700 font-semibold">
                                <input type="checkbox" id="srAmtHideChk" class="rounded border-gray-300 text-rose-600">
                                <span>Hide Amount</span>
                            </label>
                        </div>
                        <div class="p-2.5 bg-amber-50/70 rounded-lg border border-amber-200/80">
                            <span class="block font-semibold text-amber-900 mb-1.5">Include Detail Groups (Optional)</span>
                            <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="srGrp_route" value="route"> <span>Route &amp; Consignor</span></label>
                                <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="srGrp_cargo" value="cargo"> <span>Weight, Value &amp; COD/FOV</span></label>
                                <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="srGrp_tat" value="tat"> <span>TAT, Due &amp; Transit</span></label>
                                <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="srGrp_invoice" value="invoice"> <span>Invoice, Batch &amp; User</span></label>
                                <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="srGrp_cost" value="cost"> <span>Buy Cost &amp; GST</span></label>
                            </div>
                        </div>
                    </div>
                    <div class="pt-2 border-t border-gray-100 space-y-2">
                        <div class="flex flex-wrap items-center gap-4">
                            <span class="font-semibold text-gray-700">Send Report:</span>
                            <label class="inline-flex items-center gap-1.5 cursor-pointer text-emerald-700 font-semibold">
                                <input type="checkbox" id="srSendWaChk" class="rounded border-gray-300 text-emerald-600">
                                <span><i class="fa-brands fa-whatsapp"></i> WhatsApp</span>
                            </label>
                            <label class="inline-flex items-center gap-1.5 cursor-pointer text-blue-700 font-semibold">
                                <input type="checkbox" id="srSendEmailChk" class="rounded border-gray-300 text-blue-600">
                                <span><i class="fa-solid fa-envelope"></i> Email</span>
                            </label>
                        </div>
                        <div id="srSendOptionsWrap" class="hidden p-2.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                            <div>
                                <span class="block font-semibold text-gray-700 mb-1">Send Format(s)</span>
                                <div class="flex flex-wrap gap-3">
                                    <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srFmtPdf" value="pdf" checked> <span>PDF (.pdf)</span></label>
                                    <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srFmtXls" value="xls"> <span>Excel (.xls)</span></label>
                                    <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srFmtCsv" value="csv"> <span>CSV (.csv)</span></label>
                                    <label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" id="srFmtJson" value="json"> <span>JSON (.json)</span></label>
                                </div>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                    <label class="block font-semibold text-gray-700 mb-1">WhatsApp Mobile (optional)</label>
                                    <input type="text" id="srSendMobile" class="form-input text-xs w-full" placeholder="Auto for single client; enter for All Clients">
                                </div>
                                <div>
                                    <label class="block font-semibold text-gray-700 mb-1">Email Address (optional)</label>
                                    <input type="text" id="srSendEmail" class="form-input text-xs w-full" placeholder="Auto for single client; enter for All Clients">
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="flex justify-between items-center gap-2 pt-3 border-t">
                    <button id="srResetBtn" type="button" class="btn-ghost btn-sm text-rose-600 hover:bg-rose-50">Reset</button>
                    <div class="flex items-center gap-2">
                        <button id="srCancelBtn" type="button" class="btn-ghost btn-sm">Cancel</button>
                        <button id="srGenerateBtn" type="button" class="btn btn-sm bg-indigo-600 text-white font-bold px-4 py-2">Generate</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const close = () => modal.classList.add('hidden');
        document.getElementById('srCloseBtn').onclick = close;
        document.getElementById('srCancelBtn').onclick = close;
        modal.onclick = (e) => { if (e.target === modal) close(); };
        document.getElementById('srPeriodSelect').addEventListener('change', (e) => {
            document.getElementById('srCustomDates').classList.toggle('hidden', e.target.value !== 'custom');
        });
        const toggleSendOpts = () => {
            const wa = !!document.getElementById('srSendWaChk')?.checked;
            const em = !!document.getElementById('srSendEmailChk')?.checked;
            document.getElementById('srSendOptionsWrap')?.classList.toggle('hidden', !wa && !em);
        };
        document.getElementById('srSendWaChk')?.addEventListener('change', toggleSendOpts);
        document.getElementById('srSendEmailChk')?.addEventListener('change', toggleSendOpts);
        const amtDet = document.getElementById('srAmtDetailedChk');
        const amtHide = document.getElementById('srAmtHideChk');
        amtDet?.addEventListener('change', () => { if (amtDet.checked && amtHide) amtHide.checked = false; });
        amtHide?.addEventListener('change', () => { if (amtHide.checked && amtDet) amtDet.checked = false; });

        const destInp = document.getElementById('srDestInput');
        const destDrop = document.getElementById('srDestDropdown');
        const renderDestDrop = () => {
            if (!destInp || !destDrop) return;
            const q = destInp.value.trim().toLowerCase();
            const matches = (q
                ? _destOptions.filter(o => o.search.includes(q))
                : _destOptions
            ).slice(0, 20);
            if (!matches.length) { destDrop.classList.add('hidden'); destDrop.innerHTML = ''; return; }
            destDrop.innerHTML = matches.map(m =>
                `<div class="sr-dest-opt px-2.5 py-1.5 cursor-pointer hover:bg-indigo-50 flex items-center justify-between gap-2 border-b border-gray-50 last:border-b-0" data-val="${_esc(m.value)}">` +
                    `<span class="font-medium text-gray-800 truncate">${_esc(m.display)}</span>` +
                    `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">${_esc(m.badge)}</span>` +
                `</div>`
            ).join('');
            destDrop.classList.remove('hidden');
        };
        destInp?.addEventListener('focus', renderDestDrop);
        destInp?.addEventListener('input', renderDestDrop);
        destInp?.addEventListener('blur', () => { setTimeout(() => destDrop?.classList.add('hidden'), 150); });
        destDrop?.addEventListener('mousedown', (e) => {
            const row = e.target.closest('.sr-dest-opt');
            if (!row || !destInp) return;
            e.preventDefault();
            destInp.value = row.dataset.val || '';
            destDrop.classList.add('hidden');
        });
    }

    function _populateModalSelects() {
        const orders = (typeof allOrders !== 'undefined' && Array.isArray(allOrders)) ? allOrders : [];
        const fill = (id, label, vals) => {
            const el = document.getElementById(id);
            if (!el) return;
            const prev = el.value;
            el.innerHTML = `<option value="">${label}</option>` + vals.map(v => `<option value="${_esc(v)}">${_esc(v)}</option>`).join('');
            if (prev && vals.includes(prev)) el.value = prev;
        };
        fill('srBranchSelect', 'All Branches', [...new Set(orders.map(o => o.BRANCH).filter(Boolean))].sort());
        fill('srClientSelect', 'All Clients', [...new Set(orders.map(o => o.CODE).filter(Boolean))].sort());
        fill('srCarrierSelect', 'All Carriers', [...new Set(orders.map(o => o.CARRIER).filter(Boolean))].sort());
        fill('srModeSelect', 'All Modes', [...new Set(orders.map(o => o.MODE).filter(Boolean))].sort());

        // Build deduplicated destination suggestions from ORDERS joined with B2B2C (City, Pin, State, Zone)
        const seen = new Set();
        const opts = [];
        const addOpt = (val, badge, display, extraSearch = '') => {
            const v = String(val || '').trim();
            if (!v) return;
            const k = `${badge}:${v.toUpperCase()}`;
            if (seen.has(k)) return;
            seen.add(k);
            opts.push({
                value: v,
                badge,
                display: display || v,
                search: `${v} ${display || ''} ${extraSearch}`.toLowerCase(),
            });
        };
        orders.forEach(o => {
            const cnee = (typeof b2b2cDataMap !== 'undefined') ? b2b2cDataMap.get(o.CONSIGNEE) : null;
            const city = String(o.DEST_CITY || cnee?.CITY || '').trim();
            const pin = String(o.DEST_PINCODE || cnee?.PINCODE || '').trim();
            const st = String(cnee?.STATE || '').trim();
            const zone = String(o.ZONE || cnee?.ZONE || '').trim().toUpperCase();
            if (city) addOpt(city, 'CITY', [city, st, zone].filter(Boolean).join(' · '), pin);
            if (pin && pin !== '0000') addOpt(pin, 'PIN', [pin, city, st, zone].filter(Boolean).join(' · '));
            if (st) addOpt(st, 'STATE', st, `${city} ${zone}`);
            if (zone) addOpt(zone, 'ZONE', `Zone ${zone}`, `${city} ${st}`);
        });
        const orderRank = { ZONE: 0, STATE: 1, CITY: 2, PIN: 3 };
        opts.sort((a, b) => (orderRank[a.badge] - orderRank[b.badge]) || a.value.localeCompare(b.value));
        _destOptions = opts;
    }

    function _resetModalControls(tile) {
        const def = TILE_FILTER_DEFS[tile];
        if (def) {
            if (def.f1 && document.getElementById('srDyn1Select')) document.getElementById('srDyn1Select').value = def.f1.default;
            if (def.f2 && document.getElementById('srDyn2Select')) document.getElementById('srDyn2Select').value = def.f2.default;
        }
        const scopeSel = document.getElementById('srScopeSelect');
        if (scopeSel) scopeSel.value = 'unassigned';
        const podSel = document.getElementById('srPodSelect');
        if (podSel) podSel.value = 'pending_pod';
        if (document.getElementById('srTatScopeSelect')) document.getElementById('srTatScopeSelect').value = 'both_breached';
        if (document.getElementById('srMinDelaySelect')) document.getElementById('srMinDelaySelect').value = '1';
        if (document.getElementById('srTrackStateSelect')) document.getElementById('srTrackStateSelect').value = '';
        if (document.getElementById('srPeriodSelect')) document.getElementById('srPeriodSelect').value = '30d';
        document.getElementById('srCustomDates')?.classList.add('hidden');
        if (document.getElementById('srStartDate')) document.getElementById('srStartDate').value = '';
        if (document.getElementById('srEndDate')) document.getElementById('srEndDate').value = '';
        ['srBranchSelect', 'srClientSelect', 'srCarrierSelect', 'srModeSelect', 'srDestInput', 'srWeightMin', 'srWeightMax'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        if (document.getElementById('srAmtDetailedChk')) document.getElementById('srAmtDetailedChk').checked = false;
        if (document.getElementById('srAmtHideChk')) document.getElementById('srAmtHideChk').checked = false;
        ['route', 'cargo', 'tat', 'invoice', 'cost'].forEach(g => {
            const cb = document.getElementById(`srGrp_${g}`);
            if (cb) cb.checked = (g === 'tat' && tile === 'overduetat');
        });
        ['unassigned', 'booked', 'intransit', 'outfordelivery', 'exception', 'delivered'].forEach(s => {
            const cb = document.getElementById(`srSt_${s}`);
            if (cb) cb.checked = false;
        });
        if (document.getElementById('srSendWaChk')) document.getElementById('srSendWaChk').checked = false;
        if (document.getElementById('srSendEmailChk')) document.getElementById('srSendEmailChk').checked = false;
        if (document.getElementById('srFmtPdf')) document.getElementById('srFmtPdf').checked = true;
        if (document.getElementById('srFmtXls')) document.getElementById('srFmtXls').checked = false;
        if (document.getElementById('srFmtCsv')) document.getElementById('srFmtCsv').checked = false;
        if (document.getElementById('srFmtJson')) document.getElementById('srFmtJson').checked = false;
        if (document.getElementById('srSendMobile')) document.getElementById('srSendMobile').value = '';
        if (document.getElementById('srSendEmail')) document.getElementById('srSendEmail').value = '';
        document.getElementById('srSendOptionsWrap')?.classList.add('hidden');
    }

    function _applyTileScopeUI(tile, forceFillDyn = false) {
        const def = TILE_FILTER_DEFS[tile];
        const tileChanged = _currentModalTile !== tile;
        _currentModalTile = tile;
        const label = tile === 'assign-carrier'
            ? 'Assign Carrier (Unassigned & Assigned)'
            : tile === 'overduetat'
                ? 'Overdue TAT & Late Delivery Analysis'
                : tile === 'exceptions'
                    ? 'Exception Shipments'
                    : tile === 'pending-pod'
                        ? 'Pending PODs (Delivered Shipments)'
                        : def
                            ? def.label
                            : (tile === 'all' ? 'Total Shipments (All Bookings)' : tile);
        const targetLbl = document.getElementById('srTargetLabel');
        if (targetLbl) targetLbl.innerHTML = `Report Scope: <strong>${_esc(label)}</strong>`;
        const scopeWrap = document.getElementById('srScopeWrap');
        if (scopeWrap) scopeWrap.classList.toggle('hidden', tile !== 'assign-carrier');
        const podWrap = document.getElementById('srPodWrap');
        if (podWrap) podWrap.classList.toggle('hidden', tile !== 'pending-pod');
        const tatWrap = document.getElementById('srTatFiltersWrap');
        if (tatWrap) tatWrap.classList.toggle('hidden', tile !== 'overduetat');
        const dynWrap = document.getElementById('srTileFiltersWrap');
        if (dynWrap) {
            dynWrap.classList.toggle('hidden', !def);
            if (def && (tileChanged || forceFillDyn)) {
                const fillDyn = (num, cfg) => {
                    const w = document.getElementById(`srDyn${num}Wrap`);
                    const l = document.getElementById(`srDyn${num}Label`);
                    const s = document.getElementById(`srDyn${num}Select`);
                    if (!w || !l || !s) return;
                    if (!cfg) { w.classList.add('hidden'); s.innerHTML = ''; return; }
                    w.classList.remove('hidden');
                    l.textContent = cfg.label;
                    s.innerHTML = cfg.options.map(([v, t]) => `<option value="${_esc(v)}">${_esc(t)}</option>`).join('');
                    s.value = cfg.default;
                };
                fillDyn(1, def.f1);
                fillDyn(2, def.f2);
            }
        }
        return tileChanged;
    }

    function openReportModal(tile, opts = {}) {
        _ensureModal();
        _populateModalSelects();
        const showTileSelector = Boolean(opts?.showTileSelector);
        const tileSelWrap = document.getElementById('srTileSelectWrap');
        const tileSel = document.getElementById('srTileSelect');
        const targetLbl = document.getElementById('srTargetLabel');
        if (tileSelWrap) tileSelWrap.classList.toggle('hidden', !showTileSelector);
        if (targetLbl) targetLbl.classList.toggle('hidden', showTileSelector);
        if (tileSel) {
            tileSel.value = tile || 'all';
            tileSel.onchange = () => {
                const next = tileSel.value || 'all';
                _applyTileScopeUI(next, true);
                const tatCb = document.getElementById('srGrp_tat');
                if (tatCb) tatCb.checked = (next === 'overduetat');
            };
        }
        const tileChanged = _applyTileScopeUI(tile, false);
        if (!_modalInitialized) {
            _resetModalControls(tile);
            _modalInitialized = true;
        } else if (tileChanged) {
            const tatCb = document.getElementById('srGrp_tat');
            if (tatCb && tile === 'overduetat') tatCb.checked = true;
        }
        document.getElementById('srResetBtn').onclick = () => _resetModalControls(_currentModalTile || tile);

        const modal = document.getElementById('shipmentReportModal');
        modal.classList.remove('hidden');

        document.getElementById('srGenerateBtn').onclick = async () => {
            const activeRptTile = _currentModalTile || tile;
            const sendWa = !!document.getElementById('srSendWaChk')?.checked;
            const sendEmail = !!document.getElementById('srSendEmailChk')?.checked;
            const formats = ['srFmtPdf', 'srFmtXls', 'srFmtCsv', 'srFmtJson']
                .map(id => document.getElementById(id))
                .filter(el => el && el.checked)
                .map(el => el.value);
            if ((sendWa || sendEmail) && !formats.length) formats.push('pdf');
            const fClient = document.getElementById('srClientSelect')?.value || '';
            const mobile = document.getElementById('srSendMobile')?.value?.trim() || '';
            const email = document.getElementById('srSendEmail')?.value?.trim() || '';

            modal.classList.add('hidden');
            // If opened from the Reports tile on Shipments.html or Booking Desk (booking.html), reveal the report pane
            const splitWrapper = document.getElementById('splitViewWrapper');
            const acWrapper = document.getElementById('assignCarrierView');
            const bookingSplit = document.getElementById('splitView');
            if (splitWrapper && splitWrapper.style.display === 'none' && (!acWrapper || acWrapper.style.display === 'none')) {
                if (typeof showSplitView === 'function') showSplitView('Shipments Report');
                if (typeof applyFilters === 'function') applyFilters();
            } else if (!splitWrapper && bookingSplit) {
                const tilesView = document.getElementById('tilesView');
                if (tilesView) tilesView.style.display = 'none';
                if (acWrapper) acWrapper.style.display = 'none';
                bookingSplit.style.display = 'flex';
            }
            const reportMeta = _buildReport(activeRptTile);
            if (reportMeta && (sendWa || sendEmail)) {
                const hasTarget = !!fClient || (sendWa && !!mobile) || (sendEmail && !!email);
                if (!hasTarget) {
                    if (typeof showNotification === 'function') showNotification('All Clients selected with no custom mobile/email — send skipped', 'info');
                    return;
                }
                try {
                    await ShipmentPrinter.sendReport(reportMeta, {
                        formats,
                        sendWa,
                        sendEmail,
                        clientCode: fClient,
                        mobile,
                        email,
                    });
                } catch (err) {
                    if (typeof showNotification === 'function') showNotification(err.message || 'Failed to send report', 'error');
                }
            }
        };
    }

    function _resolvePeriodRange() {
        const period = document.getElementById('srPeriodSelect')?.value || '30d';
        const now = new Date();
        let start = '';
        let end = _toYmd(now);

        if (period === '30d') {
            const d = new Date(now.getTime() - 30 * 86400000);
            start = _toYmd(d);
        } else if (period === 'month') {
            start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        } else if (period === '3m') {
            const d = new Date(now.getFullYear(), now.getMonth() - 3, 1);
            start = _toYmd(d);
        } else if (period === 'cfy') {
            const fyStartYear = now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
            start = `${fyStartYear}-04-01`;
            end = `${fyStartYear + 1}-03-31`;
        } else if (period === 'all') {
            start = '';
            end = '';
        } else if (period === 'custom') {
            start = document.getElementById('srStartDate')?.value || '';
            end = document.getElementById('srEndDate')?.value || '';
        }
        return { start, end, period };
    }

    function _exportCsv(rows, title) {
        const headers = ['Sr', 'Date', 'AWB', 'Reference', 'Branch', 'Client', 'Consignee', 'Destination', 'Carrier', 'Mode', 'Pcs', 'Chg Wt', 'Amount', 'Status', 'Invoice'];
        const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = [
            headers.map(esc).join(','),
            ...rows.map((o, i) => [
                i + 1,
                _fmtDateStr(o.ORDER_DATE),
                o.AWB_NUMBER || '',
                o.REFERENCE || '',
                o.BRANCH || '',
                o.CODE || '',
                (typeof b2b2cDataMap !== 'undefined' && b2b2cDataMap.get(o.CONSIGNEE)?.NAME) || o.CONSIGNEE || '',
                o.DEST_CITY || '',
                o.CARRIER || '',
                o.MODE || '',
                o.PIECS || 1,
                (Number(o.CHG_WT) || 0).toFixed(2),
                (Number(o.TOTAL) || 0).toFixed(2),
                _getStatusLabel(o),
                o.INV_NUMBER || o.INVOICE_ID || '',
            ].map(esc).join(',')),
        ];
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function _buildReport(tile) {
        const isAssignTile = tile === 'assign-carrier';
        const isOverdueTile = tile === 'overduetat';
        const isExceptionsTile = tile === 'exceptions';
        const isPodTile = tile === 'pending-pod';
        const def = TILE_FILTER_DEFS[tile];
        const dyn1 = def?.f1 ? (document.getElementById('srDyn1Select')?.value || def.f1.default) : '';
        const dyn2 = def?.f2 ? (document.getElementById('srDyn2Select')?.value || def.f2.default) : '';
        const scope = isAssignTile ? (document.getElementById('srScopeSelect')?.value || 'unassigned') : 'all';
        const podScope = isPodTile ? (document.getElementById('srPodSelect')?.value || 'pending_pod') : 'all';
        const tatScope = isOverdueTile ? (document.getElementById('srTatScopeSelect')?.value || 'both_breached') : 'all';
        const minDelay = isOverdueTile ? parseInt(document.getElementById('srMinDelaySelect')?.value || '1', 10) : 0;
        const trackStateFilter = isOverdueTile ? (document.getElementById('srTrackStateSelect')?.value || '') : '';
        const orders = (typeof allOrders !== 'undefined' && Array.isArray(allOrders)) ? allOrders : [];
        const { start, end } = _resolvePeriodRange();
        const fBranch = document.getElementById('srBranchSelect')?.value || '';
        const fClient = document.getElementById('srClientSelect')?.value || '';
        const fCarrier = document.getElementById('srCarrierSelect')?.value || '';
        const fMode = document.getElementById('srModeSelect')?.value || '';
        const fDest = (document.getElementById('srDestInput')?.value || '').trim().toLowerCase();
        const fWMinRaw = document.getElementById('srWeightMin')?.value;
        const fWMaxRaw = document.getElementById('srWeightMax')?.value;
        const fWMin = (fWMinRaw !== '' && fWMinRaw !== undefined && fWMinRaw !== null) ? parseFloat(fWMinRaw) : null;
        const fWMax = (fWMaxRaw !== '' && fWMaxRaw !== undefined && fWMaxRaw !== null) ? parseFloat(fWMaxRaw) : null;
        const amountMode = document.getElementById('srAmtHideChk')?.checked
            ? 'hide'
            : (document.getElementById('srAmtDetailedChk')?.checked ? 'detailed' : 'total');
        const detailGroups = ['route', 'cargo', 'tat', 'invoice', 'cost'].filter(g => document.getElementById(`srGrp_${g}`)?.checked);
        const showTatCols = isOverdueTile || detailGroups.includes('tat');
        const hasRoute = detailGroups.includes('route');
        const hasCargo = detailGroups.includes('cargo');
        const hasInvoice = detailGroups.includes('invoice');
        const hasCost = detailGroups.includes('cost');
        const statusFilters = ['unassigned', 'booked', 'intransit', 'outfordelivery', 'exception', 'delivered']
            .filter(s => document.getElementById(`srSt_${s}`)?.checked);

        const startMs = start ? new Date(start + 'T00:00:00').getTime() : null;
        const endMs = end ? new Date(end + 'T23:59:59.999').getTime() : null;

        const rows = orders.filter(o => {
            const ms = _getOrderDateMs(o);
            if (startMs !== null && ms < startMs) return false;
            if (endMs !== null && ms > endMs) return false;
            if (fBranch && o.BRANCH !== fBranch) return false;
            if (fClient && o.CODE !== fClient) return false;
            if (fCarrier && o.CARRIER !== fCarrier) return false;
            if (fMode && o.MODE !== fMode) return false;
            if (fDest) {
                const cneeObj = (typeof b2b2cDataMap !== 'undefined') ? b2b2cDataMap.get(o.CONSIGNEE) : null;
                const destHay = [
                    o.DEST_CITY, o.DEST_PINCODE, o.DEST_COUNTRY, o.ZONE,
                    cneeObj?.CITY, cneeObj?.STATE, cneeObj?.COUNTRY, cneeObj?.PINCODE,
                ].filter(Boolean).join(' ').toLowerCase();
                if (!destHay.includes(fDest)) return false;
            }
            if (fWMin !== null && !isNaN(fWMin)) {
                const w = parseFloat(o.CHG_WT || o.WEIGHT || 0);
                if (w < fWMin) return false;
            }
            if (fWMax !== null && !isNaN(fWMax)) {
                const w = parseFloat(o.CHG_WT || o.WEIGHT || 0);
                if (w > fWMax) return false;
            }
            if (statusFilters.length) {
                const st = _getStatusLabel(o).toLowerCase();
                const bucket = (st === 'delivered' || st === 'likelydelivered') ? 'delivered'
                    : (st === 'unassigned' || st === 'booked' || st === 'outfordelivery' || st === 'exception') ? st
                    : 'intransit';
                if (!statusFilters.includes(bucket)) return false;
            }
            if (isAssignTile) {
                const st = _getStatusLabel(o);
                const isDel = st === 'DELIVERED' || st === 'LIKELYDELIVERED';
                const isUnassigned = (!String(o.AWB_NUMBER || '').trim() || !String(o.CARRIER || '').trim()) && !isDel;
                if (scope === 'unassigned' && !isUnassigned) return false;
                if (scope === 'assigned' && isUnassigned) return false;
            }
            if (isOverdueTile) {
                const tm = _getTatMetrics(o);
                if (!tm.tat) return false;
                if (tatScope === 'overdue_pending' && tm.bucket !== 'OVERDUE_PENDING') return false;
                if (tatScope === 'late_delivered' && tm.bucket !== 'LATE_DELIVERED') return false;
                if (tatScope === 'both_breached' && tm.bucket !== 'OVERDUE_PENDING' && tm.bucket !== 'LATE_DELIVERED') return false;
                if (tatScope === 'ontime_delivered' && tm.bucket !== 'ONTIME_DELIVERED') return false;
                if (minDelay > 0 && tm.delayDays < minDelay) return false;
                if (trackStateFilter) {
                    const st = _getStatusLabel(o).toLowerCase();
                    if (trackStateFilter === 'delivered' && st !== 'delivered' && st !== 'likelydelivered') return false;
                    else if (trackStateFilter === 'unassigned' && st !== 'unassigned' && st !== 'booked') return false;
                    else if (trackStateFilter === 'intransit' && (st === 'delivered' || st === 'likelydelivered' || st === 'outfordelivery' || st === 'unassigned' || st === 'exception')) return false;
                    else if (trackStateFilter !== 'delivered' && trackStateFilter !== 'unassigned' && trackStateFilter !== 'intransit' && st !== trackStateFilter) return false;
                }
            }
            if (isExceptionsTile) {
                const s = typeof shipmentsDataMap !== 'undefined' ? shipmentsDataMap.get(o.REFERENCE) : null;
                const stRaw = String(s?.state || s?.STATE || 'new').trim().toLowerCase();
                if (stRaw !== 'exception') return false;
            }
            if (isPodTile) {
                const st = _getStatusLabel(o);
                if (st !== 'DELIVERED' && st !== 'LIKELYDELIVERED') return false;
                const hasPod = _hasPod(o.REFERENCE);
                if (podScope === 'pending_pod' && hasPod) return false;
                if (podScope === 'uploaded_pod' && !hasPod) return false;
            }
            if (def) {
                const st = _getStatusLabel(o);
                const isDel = st === 'DELIVERED' || st === 'LIKELYDELIVERED';
                const s = typeof shipmentsDataMap !== 'undefined' ? shipmentsDataMap.get(o.REFERENCE) : null;
                const stRaw = String(s?.state || s?.STATE || 'new').trim().toLowerCase();
                if (tile === 'ofd') {
                    if (stRaw !== 'outfordelivery') return false;
                    if (dyn1 === 'collect' && o.TOPAY !== 'Yes' && !(parseFloat(o.COD) > 0)) return false;
                    if (dyn1 === 'tat_risk') {
                        const tm = _getTatMetrics(o);
                        const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
                        if (!tm.dueMs || tm.dueMs > todayEnd.getTime()) return false;
                    }
                } else if (tile === 'delivered') {
                    if (!isDel) return false;
                    if (dyn1 === 'ontime' && _getTatMetrics(o).bucket !== 'ONTIME_DELIVERED') return false;
                    if (dyn1 === 'late' && _getTatMetrics(o).bucket !== 'LATE_DELIVERED') return false;
                    if (dyn1 === 'pending_pod' && _hasPod(o.REFERENCE)) return false;
                    if (dyn1 === 'pod_uploaded' && !_hasPod(o.REFERENCE)) return false;
                } else if (tile === 'tat') {
                    const tm = _getTatMetrics(o);
                    if (!tm.dueMs) return false;
                    const today = new Date(); today.setHours(0, 0, 0, 0);
                    const winStart = dyn1 === 'tomorrow' ? new Date(today.getTime() + 86400000) : today;
                    const winEnd = new Date(today);
                    winEnd.setDate(today.getDate() + (dyn1 === 'today' ? 0 : dyn1 === 'tomorrow' ? 1 : 3));
                    winEnd.setHours(23, 59, 59, 999);
                    if (tm.dueMs < winStart.getTime() || tm.dueMs > winEnd.getTime()) return false;
                    if (dyn2 === 'pending' && isDel) return false;
                    if (dyn2 === 'delivered' && !isDel) return false;
                } else if (tile === 'topay') {
                    if (o.TOPAY !== 'Yes') return false;
                    if (dyn1 === 'undelivered' && isDel) return false;
                    if (dyn1 === 'delivered' && !isDel) return false;
                } else if (tile === 'cod') {
                    const codVal = parseFloat(o.COD) || 0;
                    if (!(codVal > 0)) return false;
                    if (dyn1 === 'undelivered' && isDel) return false;
                    if (dyn1 === 'delivered' && !isDel) return false;
                    if (codVal < (parseFloat(dyn2) || 0)) return false;
                } else if (tile === 'heavy') {
                    const wtVal = parseFloat(o.WEIGHT) || 0;
                    const minWt = parseFloat(dyn2) || 25;
                    if (!(wtVal > minWt)) return false;
                    if (dyn1 === 'undelivered' && isDel) return false;
                    if (dyn1 === 'delivered' && !isDel) return false;
                } else if (tile === 'highvalue') {
                    const decVal = parseFloat(o.VALUE) || 0;
                    const minVal = parseFloat(dyn2) || 100000;
                    if (!(decVal > minVal)) return false;
                    if (dyn1 === 'undelivered' && isDel) return false;
                    if (dyn1 === 'delivered' && !isDel) return false;
                } else if (tile === 'new-bookings') {
                    if (o.CARRIER && o.AWB_NUMBER) return false;
                    const hrs = dyn1 === '7d' ? 168 : dyn1 === '48h' ? 48 : 24;
                    const diff = Date.now() - ms;
                    if (diff < 0 || diff > hrs * 3600000) return false;
                } else if (tile === 'fov') {
                    if (o.FOV !== 'Yes') return false;
                    if (dyn1 === 'undelivered' && isDel) return false;
                    if (dyn1 === 'delivered' && !isDel) return false;
                    if ((parseFloat(o.VALUE) || 0) < (parseFloat(dyn2) || 0)) return false;
                }
            }
            return true;
        }).sort((a, b) => {
            if (isOverdueTile) return _getTatMetrics(b).delayDays - _getTatMetrics(a).delayDays;
            return _getOrderDateMs(b) - _getOrderDateMs(a);
        });

        let totPcs = 0, totWt = 0, totAmt = 0, delivered = 0, unassigned = 0, assigned = 0;
        let pendingOverdue = 0, lateDelivered = 0, onTimeDelivered = 0, sumDelay = 0, delayedCount = 0, overdueExceptions = 0, podPending = 0, podUploaded = 0;
        let totCod = 0, totDeclVal = 0, maxActWt = 0, sumActWt = 0, ofdCollect = 0, tatPending = 0;
        const carrierCounts = {};
        rows.forEach(o => {
            totPcs += parseInt(o.PIECS || 1, 10) || 0;
            totWt += Number(o.CHG_WT || 0);
            totAmt += Number(o.TOTAL || 0);
            totCod += parseFloat(o.COD) || 0;
            totDeclVal += parseFloat(o.VALUE) || 0;
            const actWt = parseFloat(o.WEIGHT) || 0;
            sumActWt += actWt;
            if (actWt > maxActWt) maxActWt = actWt;
            const st = _getStatusLabel(o);
            const isDel = st === 'DELIVERED' || st === 'LIKELYDELIVERED';
            if (isDel) delivered++;
            else tatPending++;
            if (st === 'UNASSIGNED') unassigned++;
            else assigned++;
            if (o.TOPAY === 'Yes' || (parseFloat(o.COD) > 0)) ofdCollect++;
            if (isOverdueTile) {
                const tm = _getTatMetrics(o);
                if (tm.bucket === 'OVERDUE_PENDING') pendingOverdue++;
                else if (tm.bucket === 'LATE_DELIVERED') lateDelivered++;
                else if (tm.bucket === 'ONTIME_DELIVERED') onTimeDelivered++;
                if (tm.delayDays > 0) { sumDelay += tm.delayDays; delayedCount++; }
            } else if (isExceptionsTile) {
                if (_getTatMetrics(o).bucket === 'OVERDUE_PENDING') overdueExceptions++;
            } else if (isPodTile || tile === 'delivered') {
                if (_hasPod(o.REFERENCE)) podUploaded++;
                else podPending++;
                if (tile === 'delivered') {
                    const tm = _getTatMetrics(o);
                    if (tm.bucket === 'LATE_DELIVERED') lateDelivered++;
                    else if (tm.bucket === 'ONTIME_DELIVERED') onTimeDelivered++;
                }
            }
            const c = o.CARRIER || 'Unassigned';
            carrierCounts[c] = (carrierCounts[c] || 0) + 1;
        });

        const periodText = (start || end) ? `${start || 'Start'} to ${end || 'Present'}` : 'All Time';
        const dynOptLabel = (num, val) => def?.[`f${num}`]?.options?.find(([v]) => v === val)?.[1] || val;
        const scopeLabel = isAssignTile
            ? (scope === 'unassigned' ? 'Unassigned Only' : scope === 'assigned' ? 'Assigned Only' : 'All Orders')
            : isOverdueTile
                ? `TAT: ${tatScope.replace('_', ' ').toUpperCase()}${minDelay > 0 ? ` (${minDelay}+ days late)` : ''}`
                : isPodTile
                    ? (podScope === 'pending_pod' ? 'Pending PODs Only' : podScope === 'uploaded_pod' ? 'POD Uploaded Only' : 'All Delivered')
                    : def
                        ? [def.f1 ? dynOptLabel(1, dyn1) : null, def.f2 ? dynOptLabel(2, dyn2) : null].filter(Boolean).join(' · ')
                        : null;
        const filterChips = [
            scopeLabel,
            statusFilters.length ? `Status: ${statusFilters.map(s => s.toUpperCase()).join(', ')}` : null,
            trackStateFilter ? `State: ${trackStateFilter}` : null,
            fBranch ? `Branch: ${fBranch}` : null,
            fClient ? `Client: ${fClient}` : null,
            fCarrier ? `Carrier: ${fCarrier}` : null,
            fMode ? `Mode: ${fMode}` : null,
        ].filter(Boolean).join(' · ') || 'All Filters';

        const rptTitle = isAssignTile
            ? 'Assign Carrier Report'
            : isOverdueTile
                ? 'Overdue TAT & Late Delivery Report'
                : isExceptionsTile
                    ? 'Exception Shipments Report'
                    : isPodTile
                        ? 'Pending PODs Report'
                        : def
                            ? def.reportTitle
                            : 'Total Shipments Report';
        const avgDelay = delayedCount ? (sumDelay / delayedCount).toFixed(1) : '0.0';
        const avgActWt = rows.length ? (sumActWt / rows.length).toFixed(1) : '0.0';
        const kpiLastLabel = isAssignTile
            ? 'Assigned / Unassigned'
            : isOverdueTile
                ? 'Pending / Late Deliv (Avg)'
                : isExceptionsTile
                    ? 'Overdue / In-TAT'
                    : isPodTile
                        ? 'POD Pending / Uploaded'
                        : tile === 'ofd'
                            ? 'COD / To-Pay OFD'
                            : tile === 'delivered'
                                ? 'On-Time / Late Deliv'
                                : tile === 'tat'
                                    ? 'Pending / Delivered'
                                    : tile === 'cod'
                                        ? 'Total COD Value'
                                        : tile === 'heavy'
                                            ? 'Max / Avg Actual Wt'
                                            : (tile === 'highvalue' || tile === 'fov' || tile === 'new-bookings')
                                                ? 'Declared Value'
                                                : 'Delivered / Unassigned';
        const kpiLastVal = isAssignTile
            ? `${assigned} / ${unassigned}`
            : isOverdueTile
                ? `${pendingOverdue} / ${lateDelivered} (${avgDelay}d)`
                : isExceptionsTile
                    ? `${overdueExceptions} / ${rows.length - overdueExceptions}`
                    : isPodTile
                        ? `${podPending} / ${podUploaded}`
                        : tile === 'ofd'
                            ? `${ofdCollect} / ${rows.length}`
                            : tile === 'delivered'
                                ? `${onTimeDelivered} / ${lateDelivered}`
                                : tile === 'tat'
                                    ? `${tatPending} / ${delivered}`
                                    : tile === 'cod'
                                        ? _fmtMoney(totCod)
                                        : tile === 'heavy'
                                            ? `${maxActWt.toFixed(1)} / ${avgActWt} kg`
                                            : (tile === 'highvalue' || tile === 'fov' || tile === 'new-bookings')
                                                ? _fmtMoney(totDeclVal)
                                                : `${delivered} / ${unassigned}`;

        const carrierSummaryHtml = Object.entries(carrierCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([c, n]) => `<span class="px-2 py-1 rounded bg-slate-100 text-slate-700 text-xs font-semibold">${_esc(c)}: <b>${n}</b></span>`)
            .join('');

        const tableRowsHtml = rows.slice(0, 500).map((o, idx) => {
            const cneeName = (typeof b2b2cDataMap !== 'undefined' && b2b2cDataMap.get(o.CONSIGNEE)?.NAME) || o.CONSIGNEE || '—';
            const cnorName = (typeof b2b2cDataMap !== 'undefined' && b2b2cDataMap.get(o.CONSIGNOR)?.NAME) || o.CONSIGNOR || '—';
            const st = _getStatusLabel(o);
            const stCls = st === 'DELIVERED' ? 'bg-green-100 text-green-800'
                : st === 'UNASSIGNED' ? 'bg-yellow-100 text-yellow-800'
                : st === 'EXCEPTION' ? 'bg-orange-100 text-orange-800'
                : 'bg-blue-100 text-blue-800';
            const tm = showTatCols ? _getTatMetrics(o) : null;
            const delayBadge = tm
                ? (tm.delayDays > 0
                    ? `<span class="px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold" style="font-size:10px;">+${tm.delayDays}d ${tm.bucket === 'LATE_DELIVERED' ? 'Late Deliv' : 'Overdue'}</span>`
                    : tm.tat
                        ? `<span class="px-1.5 py-0.5 rounded bg-green-100 text-green-700 font-bold" style="font-size:10px;">On Time</span>`
                        : '<span class="text-gray-400">—</span>')
                : '';
            const vasChg = (Number(o.AWB_CHG) || 0) + (Number(o.DEV_CHG) || 0) + (Number(o.PACK_CHG) || 0) + (Number(o.EWAY_CHG) || 0);
            const riskChg = (Number(o.FOV_CHG) || 0) + (Number(o.COD_CHG) || 0) + (Number(o.TOPAY_CHG) || 0);
            const gstAmt = (Number(o.CGST) || 0) + (Number(o.SGST) || 0) + (Number(o.IGST) || 0);
            const buyOther = (Number(o.BUY_FUEL_DEV) || 0) + (Number(o.BUY_CN_COST) || 0) + (Number(o.BUY_VAS) || 0) + (Number(o.OTHER_BUY_COST) || 0);
            const routeCells = hasRoute
                ? `<td class="px-2 py-2 text-gray-700">${_esc(o.BRANCH || '—')}</td>
                   <td class="px-2 py-2 text-gray-700">${_esc(o.ORIGIN_CITY || '—')}<div class="text-xs text-gray-400">${_esc(o.ORIGIN_PINCODE || '')}</div></td>
                   <td class="px-2 py-2 text-gray-700">${_esc(cnorName)}</td>
                   <td class="px-2 py-2 text-gray-600 font-mono">${_esc(o.DEST_PINCODE || '—')} ${o.ZONE ? `<span class="text-gray-400">(${_esc(o.ZONE)})</span>` : ''}</td>`
                : '';
            const cargoCells = hasCargo
                ? `<td class="px-2 py-2 text-right font-mono">${(Number(o.WEIGHT) || 0).toFixed(2)} kg</td>
                   <td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.VALUE)}</td>
                   <td class="px-2 py-2 text-right font-mono">${Number(o.COD) > 0 ? _fmtMoney(o.COD) : '—'}</td>
                   <td class="px-2 py-2 text-center">${[o.TOPAY === 'Yes' ? 'TP' : '', o.FOV === 'Yes' ? 'FOV' : ''].filter(Boolean).join('/') || '—'}</td>`
                : '';
            const tatCells = showTatCols
                ? `<td class="px-2 py-2 text-center font-mono whitespace-nowrap">${tm.tat ? `${tm.tat}d` : '—'}<div class="text-xs text-gray-500">${tm.dueMs ? `Due ${_fmtDateStr(tm.dueMs)}` : ''}</div></td>
                   <td class="px-2 py-2 text-center whitespace-nowrap">${delayBadge}</td>
                   <td class="px-2 py-2 text-center whitespace-nowrap text-gray-600">${o.TRANSIT_DATE ? _fmtDateStr(o.TRANSIT_DATE) : '—'}</td>`
                : '';
            const amtCells = amountMode === 'hide'
                ? ''
                : amountMode === 'detailed'
                    ? `<td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.FRIGHT)}</td>
                       <td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.FUEL_CHG)}</td>
                       <td class="px-2 py-2 text-right font-mono">${_fmtMoney(vasChg)}</td>
                       <td class="px-2 py-2 text-right font-mono">${_fmtMoney(riskChg)}</td>
                       <td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.TAXABLE)}</td>
                       <td class="px-2 py-2 text-right font-mono">${_fmtMoney(gstAmt)}</td>
                       <td class="px-2 py-2 text-right font-mono font-bold text-indigo-700">${_fmtMoney(o.TOTAL)}</td>`
                    : `<td class="px-2 py-2 text-right font-mono font-bold text-indigo-700">${_fmtMoney(o.TOTAL)}</td>`;
            const costCells = hasCost
                ? `<td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.BUY_FREIGHT)}</td>
                   <td class="px-2 py-2 text-right font-mono">${_fmtMoney(buyOther)}</td>
                   <td class="px-2 py-2 text-right font-mono">${_fmtMoney(o.BUY_GST)}</td>
                   <td class="px-2 py-2 text-right font-mono font-semibold text-rose-700">${_fmtMoney(o.TOTAL_BUY_COST)}</td>`
                : '';
            const invCells = hasInvoice
                ? `<td class="px-2 py-2 font-mono text-gray-700">${_esc(o.INV_NUMBER || o.INVOICE_ID || '—')}</td>
                   <td class="px-2 py-2 text-center whitespace-nowrap text-gray-600">${o.INVOICE_DATE ? _fmtDateStr(o.INVOICE_DATE) : '—'}</td>
                   <td class="px-2 py-2 text-gray-600">${_esc(o.USER_NAME || '—')}</td>`
                : '';
            return `
                <tr class="hover:bg-gray-50">
                    <td class="px-2 py-2 text-center text-gray-500 font-mono">${idx + 1}</td>
                    <td class="px-2 py-2 whitespace-nowrap text-gray-700">${_fmtDateStr(o.ORDER_DATE)}</td>
                    <td class="px-2 py-2 font-mono font-bold text-gray-900">${_esc(o.AWB_NUMBER || 'No AWB')}<div class="text-xs font-normal text-gray-500">${_esc(o.REFERENCE)}</div></td>
                    <td class="px-2 py-2 font-semibold text-gray-800">${_esc(o.CODE)}</td>
                    <td class="px-2 py-2 text-gray-700">${_esc(cneeName)}<div class="text-xs text-gray-500">${_esc(o.DEST_CITY || '')}</div></td>
                    <td class="px-2 py-2 text-gray-700 whitespace-nowrap">${_esc(o.CARRIER || '—')} / ${_esc(o.MODE || '—')}</td>
                    ${routeCells}
                    ${cargoCells}
                    ${tatCells}
                    <td class="px-2 py-2 text-right font-mono">${(Number(o.CHG_WT) || 0).toFixed(2)} kg</td>
                    ${amtCells}
                    ${costCells}
                    <td class="px-2 py-2 text-center"><span class="px-2 py-0.5 rounded font-bold ${stCls}" style="font-size:10px;">${_esc(st)}</span></td>
                    ${invCells}
                </tr>
            `;
        }).join('');

        const acVisible = document.getElementById('assignCarrierView')?.style.display !== 'none' && !document.getElementById('assignCarrierView')?.classList.contains('hidden');
        const useAcPane = isAssignTile && acVisible && !!document.getElementById('acReportView');
        const rptView = document.getElementById(useAcPane ? 'acReportView' : 'shipmentReportView');
        const detailView = document.getElementById(useAcPane ? 'ac-form-view' : 'detailView') || document.getElementById('ordersDetailView');
        const emptyView = document.getElementById(useAcPane ? 'ac-empty-view' : 'emptyView') || document.getElementById('ordersDetailEmpty');
        const listPane = document.getElementById(useAcPane ? 'ac-list-pane' : 'shipmentListPane') || document.getElementById('ordersListPane');
        const detailPane = document.getElementById(useAcPane ? 'ac-form-pane' : 'shipmentDetailPane') || document.getElementById('ordersDetailPane');
        if (!rptView) return;

        if (listPane) { listPane.classList.add('hidden'); listPane.style.display = 'none'; }
        if (detailPane) { detailPane.classList.remove('hidden'); detailPane.style.display = 'block'; }
        emptyView?.classList.add('hidden');
        detailView?.classList.add('hidden');
        rptView.classList.remove('hidden');

        rptView.innerHTML = `
            <div class="detail-card">
                <div class="detail-card-header flex flex-wrap justify-between items-center gap-3">
                    <div>
                        <h3 class="font-bold text-gray-900 text-base">📊 ${_esc(rptTitle)}</h3>
                        <p class="text-xs text-gray-500">Period: <b>${_esc(periodText)}</b> &middot; ${_esc(filterChips)}</p>
                    </div>
                    <div class="flex items-center gap-2">
                        <div class="relative inline-block text-left" id="srExportWrap">
                            <button id="srExportBtn" type="button" class="btn btn-sm bg-emerald-600 text-white font-semibold px-3 py-1.5 text-xs flex items-center gap-1">
                                <i class="fa-solid fa-file-arrow-down"></i><span>Export</span><i class="fa-solid fa-chevron-down ml-0.5" style="font-size:9px;"></i>
                            </button>
                            <div id="srExportMenu" class="hidden absolute right-0 mt-1 w-48 bg-white rounded-xl shadow-xl border border-gray-200 py-1 z-50 text-xs">
                                <button type="button" id="srExpPdfBtn" class="w-full text-left px-3 py-2 text-gray-700 hover:bg-gray-50 flex items-center gap-2 font-medium"><i class="fa-solid fa-file-pdf text-red-600 w-4 text-center"></i><span>Print / PDF</span></button>
                                <button type="button" id="srExpXlsBtn" class="w-full text-left px-3 py-2 text-gray-700 hover:bg-gray-50 flex items-center gap-2 font-medium"><i class="fa-solid fa-file-excel text-emerald-600 w-4 text-center"></i><span>Excel Sheet (.xls)</span></button>
                                <button type="button" id="srExpCsvBtn" class="w-full text-left px-3 py-2 text-gray-700 hover:bg-gray-50 flex items-center gap-2 font-medium"><i class="fa-solid fa-file-csv text-blue-600 w-4 text-center"></i><span>CSV Format (.csv)</span></button>
                                <button type="button" id="srExpJsonBtn" class="w-full text-left px-3 py-2 text-gray-700 hover:bg-gray-50 flex items-center gap-2 font-medium"><i class="fa-solid fa-file-code text-yellow-600 w-4 text-center"></i><span>Raw JSON (.json)</span></button>
                            </div>
                        </div>
                        <button id="srPrintBtn" type="button" class="btn btn-sm bg-indigo-600 text-white font-semibold px-3 py-1.5 text-xs flex items-center gap-1">
                            <i class="fa-solid fa-print"></i><span>Print</span>
                        </button>
                        <button id="srHideRptBtn" type="button" class="btn-ghost btn-sm text-xs">Close</button>
                    </div>
                </div>
                <div class="detail-card-body space-y-4">
                    <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
                        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-xs text-gray-500 font-semibold">Shipments</div><div class="text-lg font-bold text-gray-900 font-mono">${rows.length}</div></div>
                        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-xs text-gray-500 font-semibold">Pieces</div><div class="text-lg font-bold text-gray-900 font-mono">${totPcs}</div></div>
                        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200"><div class="text-xs text-gray-500 font-semibold">Total Chg Wt</div><div class="text-lg font-bold text-gray-900 font-mono">${totWt.toFixed(2)} kg</div></div>
                        ${amountMode === 'hide' ? '' : `<div class="p-3 rounded-lg bg-indigo-50 border border-indigo-200"><div class="text-xs text-indigo-700 font-semibold">Total Amount</div><div class="text-lg font-bold text-indigo-800 font-mono">${_fmtMoney(totAmt)}</div></div>`}
                        <div class="p-3 rounded-lg bg-green-50 border border-green-200"><div class="text-xs text-green-700 font-semibold">${_esc(kpiLastLabel)}</div><div class="text-sm font-bold text-green-800 font-mono mt-1">${_esc(kpiLastVal)}</div></div>
                    </div>

                    ${carrierSummaryHtml ? `<div class="flex flex-wrap gap-1.5">${carrierSummaryHtml}</div>` : ''}

                    <div class="overflow-x-auto border border-gray-200 rounded-lg">
                        <table class="w-full text-xs divide-y divide-gray-200">
                            <thead class="bg-gray-50 text-gray-600 font-bold uppercase" style="font-size:10px;">
                                <tr>
                                    <th class="px-2 py-2 text-center">#</th>
                                    <th class="px-2 py-2 text-left">Date</th>
                                    <th class="px-2 py-2 text-left">AWB / Ref</th>
                                    <th class="px-2 py-2 text-left">Client</th>
                                    <th class="px-2 py-2 text-left">Consignee / Dest</th>
                                    <th class="px-2 py-2 text-left">Carrier / Mode</th>
                                    ${hasRoute ? '<th class="px-2 py-2 text-left">Branch</th><th class="px-2 py-2 text-left">Origin</th><th class="px-2 py-2 text-left">Consignor</th><th class="px-2 py-2 text-left">Pin / Zone</th>' : ''}
                                    ${hasCargo ? '<th class="px-2 py-2 text-right">Act Wt</th><th class="px-2 py-2 text-right">Decl Val</th><th class="px-2 py-2 text-right">COD</th><th class="px-2 py-2 text-center">TP/FOV</th>' : ''}
                                    ${showTatCols ? '<th class="px-2 py-2 text-center">TAT / Due</th><th class="px-2 py-2 text-center">Delay</th><th class="px-2 py-2 text-center">Transit Dt</th>' : ''}
                                    <th class="px-2 py-2 text-right">Chg Wt</th>
                                    ${amountMode === 'hide' ? '' : amountMode === 'detailed' ? '<th class="px-2 py-2 text-right">Freight</th><th class="px-2 py-2 text-right">Fuel</th><th class="px-2 py-2 text-right">VAS/Oth</th><th class="px-2 py-2 text-right">Risk/COD</th><th class="px-2 py-2 text-right">Taxable</th><th class="px-2 py-2 text-right">GST</th><th class="px-2 py-2 text-right">Total</th>' : '<th class="px-2 py-2 text-right">Amount</th>'}
                                    ${hasCost ? '<th class="px-2 py-2 text-right">Buy Frt</th><th class="px-2 py-2 text-right">Buy Oth</th><th class="px-2 py-2 text-right">Buy GST</th><th class="px-2 py-2 text-right">Tot Buy</th>' : ''}
                                    <th class="px-2 py-2 text-center">Status</th>
                                    ${hasInvoice ? '<th class="px-2 py-2 text-left">Invoice / Batch</th><th class="px-2 py-2 text-center">Inv Date</th><th class="px-2 py-2 text-left">Booked By</th>' : ''}
                                </tr>
                            </thead>
                            <tbody class="bg-white divide-y divide-gray-100">
                                ${tableRowsHtml || '<tr><td colspan="9" class="p-6 text-center text-gray-400">No shipments match selected filters.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                    ${rows.length > 500 ? `<p class="text-xs text-gray-500">Showing first 500 of ${rows.length} shipments in preview. Use Export for full data.</p>` : ''}
                </div>
            </div>
        `;

        const reportMeta = {
            title: rptTitle,
            periodText,
            filterSummary: filterChips,
            filenameBase: `${rptTitle}_${periodText}`,
            kpis: [
                { label: 'Shipments', value: String(rows.length) },
                { label: 'Pieces', value: String(totPcs) },
                { label: 'Total Chg Wt', value: `${totWt.toFixed(2)} kg` },
                ...(amountMode === 'hide' ? [] : [{ label: 'Total Amount', value: _fmtMoney(totAmt) }]),
                { label: kpiLastLabel, value: kpiLastVal },
            ],
            rows,
            isTatReport: isOverdueTile,
            amountMode,
            detailGroups,
            meta: { report: rptTitle, period: periodText, filters: filterChips },
        };

        const expBtn = document.getElementById('srExportBtn');
        const expMenu = document.getElementById('srExportMenu');
        if (expBtn && expMenu) {
            expBtn.onclick = (e) => { e.stopPropagation(); expMenu.classList.toggle('hidden'); };
            document.addEventListener('click', (e) => {
                if (!expMenu.contains(e.target) && e.target !== expBtn) expMenu.classList.add('hidden');
            });
        }
        document.getElementById('srExpPdfBtn').onclick = () => { expMenu?.classList.add('hidden'); ShipmentPrinter.exportPDF(reportMeta); };
        document.getElementById('srExpXlsBtn').onclick = () => { expMenu?.classList.add('hidden'); ShipmentPrinter.exportXLS(reportMeta); };
        document.getElementById('srExpCsvBtn').onclick = () => { expMenu?.classList.add('hidden'); ShipmentPrinter.exportCSV(reportMeta); };
        document.getElementById('srExpJsonBtn').onclick = () => { expMenu?.classList.add('hidden'); ShipmentPrinter.exportJSON(reportMeta); };
        document.getElementById('srPrintBtn').onclick = () => ShipmentPrinter.printReport(reportMeta);
        document.getElementById('srHideRptBtn').onclick = () => {
            hideReportView();
            const splitWrapper = document.getElementById('splitViewWrapper');
            const tilesView = document.getElementById('tilesView');
            const bookingSplit = document.getElementById('splitView');
            if (!splitWrapper && tilesView && bookingSplit) {
                bookingSplit.style.display = 'none';
                tilesView.style.display = 'block';
                return;
            }
            const hasActive = useAcPane
                ? !!(document.getElementById('ac-reference')?.value)
                : (typeof currentSelectedRef !== 'undefined' && currentSelectedRef);
            if (hasActive) {
                detailView?.classList.remove('hidden');
            } else {
                emptyView?.classList.remove('hidden');
            }
        };
        return reportMeta;
    }

    return {
        syncTileButton,
        openReportModal,
        hideReportView,
    };
})();
window.ShipmentsReports = ShipmentsReports;
