// ============================================================================
// SHIPMENTS.JS — Page Logic for Shipments.html
// ============================================================================

// --- GLOBAL STATE ---
let allOrders       = [];
let currentSelectedRef = null;
let activeTileFilter   = 'all'; // current tile selection
let activeTatFilter    = null;  // quick filter within TAT tile: null|'delivered'|'outfordelivery'|'intransit'
let b2b2cDataMap    = new Map(); // UID → B2B2C record
let productDataMap  = new Map(); // REFERENCE → [products]
let multiboxDataMap = new Map(); // REFERENCE → [boxes]
let uploadsDataMap  = new Map(); // REFERENCE → [uploads]
let modesDataMap    = new Map(); // SHORT → MODE name
let carriersDataMap = new Map(); // COMPANY_CODE → COMPANY_NAME
let branchDataMap   = new Map(); // BRANCH_CODE → branch record
let shipmentsDataMap = new Map(); // REFERENCE → SHIPMENTS record (state, status_raw, etc.)
let tatTrackStatuses = new Map(); // REFERENCE → state string (read from shipmentsDataMap, no network)

let ui = {};

// Track whether a sync refresh is in progress (for partial refresh)
let _syncRefreshInProgress = false;
let _filterListenersSetup = false;

// --- SHARED DOC ACTION BUTTONS ---
const _docIco = {
    print:    `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>`,
    mail:     `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>`,
    download: `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>`,
    whatsapp: `<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`,
    layout: `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
    upload: `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5-5m0 0l5 5m-5-5v12"/></svg>`,
};

function _uploadActionBtns(url, uploadUid) {
    const openFn = `previewFile('${url}', '${url.split('/').pop()}')`;
    const dlFn   = `(async()=>{try{const b=await fetchFileUrl('${url}');const a=document.createElement('a');a.href=b;a.download='${url.split('/').pop()}';a.click();}catch(e){showNotification('Download failed','error');}})()` ;
    const btns   = [
        `<button onclick="${openFn}" title="Open" class="doc-action-btn">${_docIco.print}</button>`,
        `<button onclick="${dlFn}"   title="Download" class="doc-action-btn">${_docIco.download}</button>`,
    ];
    // Delete button — only for MANAGER and above (level >= 50)
    const userLevel = ROLE_LEVELS[getUser().ROLE] || 0;
    if (userLevel >= ROLE_LEVELS['MANAGER']) {
        btns.push(`<button onclick="deleteUploadRecord('${uploadUid}', this)" title="Delete" class="p-1.5 text-red-400 rounded hover:bg-red-50"><svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>`);
    }
    return btns.join('');
}

// --- TILES ---
const _tileLabels = { all:'All Shipments', topay:'To Pay', cod:'COD', tat:'TAT Due (Next 3 Days)', overduetat:'Overdue TAT', heavy:'Heavy (>25 kg)', highvalue:'High Value (>1L)', exceptions:'Exception Shipments', 'pending-pod':'Pending PODs', ofd:'Out for Delivery', 'new-bookings':'New Bookings', fov:'FOV', delivered:'Delivered' };

function _isTatDue(order) {
    const tat = parseInt(order.TAT);
    if (!tat || !order.ORDER_DATE) return false;
    const orderMs = parseFloat(order.ORDER_DATE) > 1e10 ? parseFloat(order.ORDER_DATE) : parseFloat(order.ORDER_DATE) * 1000;
    const dueMs   = orderMs + tat * 86400000;
    const today   = new Date(); today.setHours(0,0,0,0);
    const limit   = new Date(today); limit.setDate(today.getDate() + 3); limit.setHours(23,59,59,999);
    return dueMs >= today.getTime() && dueMs <= limit.getTime();
}

function _isOverdueTat(order) {
    const tat = parseInt(order.TAT);
    if (!tat || !order.ORDER_DATE) return false;
    const orderMs = parseFloat(order.ORDER_DATE) > 1e10 ? parseFloat(order.ORDER_DATE) : parseFloat(order.ORDER_DATE) * 1000;
    const dueMs   = orderMs + tat * 86400000;
    const today   = new Date(); today.setHours(0,0,0,0);
    const monthAgo = new Date(today); monthAgo.setDate(today.getDate() - 30);
    // Overdue = past due date, but not older than 1 month
    if (!(dueMs < today.getTime() && dueMs >= monthAgo.getTime())) return false;
    // Exclude delivered orders
    const s = shipmentsDataMap.get(order.REFERENCE);
    const state = s?.state || s?.STATE || null;
    if (_isDelivered(state)) return false;
    return true;
}

const _isDelivered = st => st === 'delivered' || st === 'likelydelivered';

function _isNewBooking(order) {
    // New Bookings = no carrier/awb AND order date within 24 hours
    if (order.CARRIER && order.AWB_NUMBER) return false;
    if (!order.ORDER_DATE) return false;
    const orderMs = parseFloat(order.ORDER_DATE) > 1e10 ? parseFloat(order.ORDER_DATE) : parseFloat(order.ORDER_DATE) * 1000;
    const now = Date.now();
    const msSince = now - orderMs;
    return msSince >= 0 && msSince <= 86400000; // within 24 hours
}

function _hasPODUpload(ref) {
    const uploads = uploadsDataMap.get(ref) || [];
    return uploads.some(u => (u.UPLOAD_TYPE || '').toUpperCase() === 'POD');
}

function updateTileCounts(orders) {
    const counts = { all: orders.length, topay:0, cod:0, tat:0, overduetat:0, heavy:0, highvalue:0, exceptions:0, 'pending-pod':0, ofd:0, 'new-bookings':0, fov:0, delivered:0 };
    orders.forEach(o => {
        const s = shipmentsDataMap.get(o.REFERENCE);
        const state = s?.state || s?.STATE || null;

        // Exclude delivered from: To Pay, COD, FOV, Heavy, High Value
        const isDelivered = _isDelivered(state);

        if (o.TOPAY === 'Yes' && !isDelivered) counts.topay++;
        if (o.COD && parseFloat(o.COD) > 0 && !isDelivered) counts.cod++;
        if (_isTatDue(o)) counts.tat++;
        if (_isOverdueTat(o)) counts.overduetat++;
        if (parseFloat(o.WEIGHT) > 25 && !isDelivered) counts.heavy++;
        if (parseFloat(o.VALUE) > 100000 && !isDelivered) counts.highvalue++;
        // New tiles
        if (state === 'exception') counts.exceptions++;
        if (state === 'outfordelivery') counts.ofd++;
        if (isDelivered) counts.delivered++;
        if (_isNewBooking(o)) counts['new-bookings']++;
        if (o.FOV === 'Yes' && !isDelivered) counts.fov++;
        if (isDelivered && !_hasPODUpload(o.REFERENCE)) counts['pending-pod']++;
    });
    // Assign Carrier count = shipments where !CARRIER || !AWB_NUMBER and NOT delivered/likelydelivered (within 30 days)
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const assignCnt = orders.filter(o => {
        if (o.CARRIER && o.AWB_NUMBER) return false;
        const s = shipmentsDataMap.get(o.REFERENCE);
        const state = s?.state || s?.STATE || null;
        if (_isDelivered(state)) return false;
        const orderTs = parseDate(o.ORDER_DATE)?.getTime() || 0;
        return orderTs >= cutoff;
    }).length;
    const acEl = document.getElementById('cnt-assign-carrier');
    if (acEl) acEl.textContent = assignCnt;

    Object.keys(counts).forEach(k => {
        const el = document.getElementById(`cnt-${k}`);
        if (el) el.textContent = counts[k];
    });
}

// ── History API & State Management ──────────────────────────────────────
function _pushShipmentsHistoryState(view, tile) {
    try {
        const current = history.state;
        if (current && current.scope === 'shipments' && current.view === view && current.tile === tile) {
            return;
        }
        const hash = view === 'detail' ? `#${tile || ''}-detail` : (view === 'split' ? `#${tile || ''}` : '');
        const url = hash ? `${window.location.pathname}${window.location.search}${hash}` : `${window.location.pathname}${window.location.search}`;
        history.pushState({ scope: 'shipments', view, tile }, '', url);
    } catch (e) {
        console.warn('[Shipments] pushState notice:', e);
    }
}
window._pushShipmentsHistoryState = _pushShipmentsHistoryState;

function _applyRoleVisibility() {
    const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
    const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
    const acTile = document.querySelector('.tile[data-tile="assign-carrier"]');
    if (acTile) {
        acTile.style.display = isStaffPlus ? '' : 'none';
    }
}

function showTilesView(fromHistory = false) {
    _applyRoleVisibility();
    document.getElementById('tilesView').style.display = 'flex';
    document.getElementById('splitViewWrapper').style.display = 'none';
    document.getElementById('assignCarrierView').style.display = 'none';

    if (!fromHistory) {
        try {
            if (history.state && history.state.scope === 'shipments' && history.state.view !== 'tiles') {
                history.replaceState({ scope: 'shipments', view: 'tiles' }, '', window.location.pathname + window.location.search);
            }
        } catch (_) {}
    }
}

function showSplitView(label) {
    document.getElementById('tilesView').style.display = 'none';
    document.getElementById('splitViewWrapper').style.display = 'flex';
    document.getElementById('assignCarrierView').style.display = 'none';
    const titleEl = document.getElementById('splitTitle');
    if (titleEl) titleEl.textContent = label || 'Shipments';
}

function handleAssignCarrierTile(fromHistory = false) {
    const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
    const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
    if (!isStaffPlus) {
        showNotification('Access denied: Staff+ permission required', 'error');
        return;
    }
    // Show assign carrier view, hide tiles and normal split view
    document.getElementById('tilesView').style.display = 'none';
    document.getElementById('splitViewWrapper').style.display = 'none';
    document.getElementById('assignCarrierView').style.display = 'flex';
    if (!fromHistory) {
        _pushShipmentsHistoryState('split', 'assign-carrier');
    }
    // Initialize if not already done
    window.ShipmentsReports?.hideReportView?.();
    window.ShipmentsReports?.syncTileButton?.('assign-carrier');
    if (typeof initAssignCarrierTile === 'function') {
        const d = window._acData || window._lastAcData || (typeof appData !== 'undefined' ? appData : null);
        if (d) {
            window._lastAcData = d;
            initAssignCarrierTile(d);
        }
    }
}

function handleTileClick(tile, fromHistory = false) {
    // Reports utility tile — opens the shared ShipmentsReports modal with tile selector
    if (tile === 'reports') {
        if (window.ShipmentsReports?.openReportModal) {
            window.ShipmentsReports.openReportModal('all', { showTileSelector: true });
        }
        return;
    }
    // Special case: assign-carrier opens its own dedicated view (Staff+ only)
    if (tile === 'assign-carrier') {
        const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
        const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
        if (!isStaffPlus) {
            showNotification('Access denied: Staff+ permission required', 'error');
            return;
        }
        handleAssignCarrierTile(fromHistory);
        return;
    }
    activeTileFilter = tile;
    activeTatFilter  = null;
    tatTrackStatuses.clear();
    shipmentsDataMap.forEach((s, ref) => {
        const state = s.state || s.STATE;
        if (state) tatTrackStatuses.set(ref, state);
    });
    document.getElementById('tatQuickFilters').style.display = 'none';
    document.getElementById('tatQuickFilters').innerHTML = '';
    showSplitView(_tileLabels[tile] || 'Shipments');
    window.ShipmentsReports?.hideReportView?.();
    window.ShipmentsReports?.syncTileButton?.(tile);
    applyFilters();
    if (!fromHistory) {
        _pushShipmentsHistoryState('split', tile);
    }
}

function _tileFilterMatch(order) {
    if (activeTileFilter === 'all')   return true;
    if (activeTileFilter === 'topay') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return order.TOPAY === 'Yes' && !_isDelivered(state);
    }
    if (activeTileFilter === 'cod') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return order.COD && parseFloat(order.COD) > 0 && !_isDelivered(state);
    }
    if (activeTileFilter === 'tat') {
        if (!_isTatDue(order)) return false;
        if (activeTatFilter) {
            const st = tatTrackStatuses.get(order.REFERENCE);
            if (activeTatFilter === 'intransit') return st && !_isDelivered(st) && st !== 'outfordelivery';
            return activeTatFilter === 'delivered' ? _isDelivered(st) : st === activeTatFilter;
        }
        return true;
    }
    if (activeTileFilter === 'overduetat') {
        if (!_isOverdueTat(order)) return false;
        if (activeTatFilter) {
            const st = tatTrackStatuses.get(order.REFERENCE);
            if (activeTatFilter === 'intransit') return st && !_isDelivered(st) && st !== 'outfordelivery';
            return activeTatFilter === 'delivered' ? _isDelivered(st) : st === activeTatFilter;
        }
        return true;
    }
    if (activeTileFilter === 'heavy') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return parseFloat(order.WEIGHT) > 25 && !_isDelivered(state);
    }
    if (activeTileFilter === 'highvalue') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return parseFloat(order.VALUE)  > 100000 && !_isDelivered(state);
    }
    // New tiles
    if (activeTileFilter === 'exceptions') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return state === 'exception';
    }
    if (activeTileFilter === 'ofd') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return state === 'outfordelivery';
    }
    if (activeTileFilter === 'delivered') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return _isDelivered(state);
    }
    if (activeTileFilter === 'new-bookings') return _isNewBooking(order);
    if (activeTileFilter === 'fov') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return order.FOV === 'Yes' && !_isDelivered(state);
    }
    if (activeTileFilter === 'pending-pod') {
        const s = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        return _isDelivered(state) && !_hasPODUpload(order.REFERENCE);
    }
    return true;
}

// --- DATA INITIALIZATION ---
function initializePageWithData(appData) {
    if (!appData || !appData.ORDERS) {
        ui.statusMessage.textContent = 'No shipment data found.';
        return;
    }
    try {
        // Detect if this is a sync refresh (appDataRefreshed) vs initial load
        const isSyncRefresh = !!_syncRefreshInProgress;
        if (!isSyncRefresh) {
            // Full reinit on initial load
            allOrders = Object.values(appData.ORDERS);
            allOrders.sort((a, b) => (parseDate(b.ORDER_DATE)?.getTime() || 0) - (parseDate(a.ORDER_DATE)?.getTime() || 0));

            b2b2cDataMap.clear(); productDataMap.clear(); multiboxDataMap.clear();
            uploadsDataMap.clear(); modesDataMap.clear(); carriersDataMap.clear(); branchDataMap.clear();

            if (appData.B2B2C)
                Object.values(appData.B2B2C).forEach(c => b2b2cDataMap.set(c.UID, c));

            if (appData.PRODUCTS)
                Object.values(appData.PRODUCTS).forEach(p => {
                    const r = p.REFERENCE; if (!r) return;
                    if (!productDataMap.has(r)) productDataMap.set(r, []);
                    productDataMap.get(r).push(p);
                });

            if (appData.MULTIBOX)
                Object.values(appData.MULTIBOX).forEach(b => {
                    const r = b.REFERENCE; if (!r) return;
                    if (!multiboxDataMap.has(r)) multiboxDataMap.set(r, []);
                    multiboxDataMap.get(r).push(b);
                });

            if (appData.UPLOADS)
                Object.values(appData.UPLOADS).forEach(u => {
                    const r = u.REFERENCE; if (!r) return;
                    if (!uploadsDataMap.has(r)) uploadsDataMap.set(r, []);
                    uploadsDataMap.get(r).push(u);
                });

            if (appData.MODES)
                Object.values(appData.MODES).forEach(m => modesDataMap.set(m.SHORT, m.MODE));

            if (appData.CARRIERS)
                Object.values(appData.CARRIERS).forEach(c => carriersDataMap.set(c.COMPANY_CODE, c.COMPANY_NAME));

            if (appData.BRANCHES)
                Object.values(appData.BRANCHES).forEach(b => { if (b.BRANCH_CODE) branchDataMap.set(b.BRANCH_CODE, b); });

            if (appData.SHIPMENTS)
                Object.values(appData.SHIPMENTS).forEach(s => { if (s.REFERENCE) shipmentsDataMap.set(s.REFERENCE, s); });

            populateFilters(allOrders);
            setupFilterListeners();
            updateTileCounts(allOrders);
            const inSplitView = document.getElementById('splitViewWrapper')?.style.display === 'flex';
            const deepRef = new URLSearchParams(window.location.search).get('ref');
            if (deepRef && !window._deepLinkHandled) {
                const targetOrder = allOrders.find(o => String(o.REFERENCE) === String(deepRef));
                if (targetOrder) {
                    window._deepLinkHandled = true;
                    handleTileClick('all');
                    const li = ui.shipmentList?.querySelector(`li[data-ref="${CSS.escape(String(deepRef))}"]`) || null;
                    handleShipmentSelection(targetOrder.REFERENCE, li);
                } else if (!inSplitView) {
                    showTilesView();
                }
            } else if (!inSplitView) {
                showTilesView();
            }
            // Store data for assign carrier tile (lazy init when tile is clicked)
            window._acData = appData;
        } else {
            // Sync refresh: rebuild allOrders from fresh data so deletes, updates,
            // and new orders are immediately reflected without a page reload
            allOrders = Object.values(appData.ORDERS);
            allOrders.sort((a, b) => (parseDate(b.ORDER_DATE)?.getTime() || 0) - (parseDate(a.ORDER_DATE)?.getTime() || 0));

            // Clear accumulating maps to prevent duplicate entries on each sync
            productDataMap.clear();
            multiboxDataMap.clear();
            uploadsDataMap.clear();

            if (appData.B2B2C)
                Object.values(appData.B2B2C).forEach(c => b2b2cDataMap.set(c.UID, c));

            if (appData.PRODUCTS)
                Object.values(appData.PRODUCTS).forEach(p => {
                    const r = p.REFERENCE; if (!r) return;
                    if (!productDataMap.has(r)) productDataMap.set(r, []);
                    productDataMap.get(r).push(p);
                });

            if (appData.MULTIBOX)
                Object.values(appData.MULTIBOX).forEach(b => {
                    const r = b.REFERENCE; if (!r) return;
                    if (!multiboxDataMap.has(r)) multiboxDataMap.set(r, []);
                    multiboxDataMap.get(r).push(b);
                });

            if (appData.UPLOADS)
                Object.values(appData.UPLOADS).forEach(u => {
                    const r = u.REFERENCE; if (!r) return;
                    if (!uploadsDataMap.has(r)) uploadsDataMap.set(r, []);
                    uploadsDataMap.get(r).push(u);
                });

            if (appData.SHIPMENTS)
                Object.values(appData.SHIPMENTS).forEach(s => { if (s.REFERENCE) shipmentsDataMap.set(s.REFERENCE, s); });

            if (appData.MODES)
                Object.values(appData.MODES).forEach(m => modesDataMap.set(m.SHORT, m.MODE));

            if (appData.CARRIERS)
                Object.values(appData.CARRIERS).forEach(c => carriersDataMap.set(c.COMPANY_CODE, c.COMPANY_NAME));

            // Update assign carrier data so the tile gets fresh data when opened
            window._acData = appData;
            const acView = document.getElementById('assignCarrierView');
            if (acView && acView.style.display !== 'none' && typeof initAssignCarrierTile === 'function') {
                initAssignCarrierTile(appData);
            }

            updateTileCounts(allOrders);
            _applyRoleVisibility();
        }

        _applyRoleVisibility();
        applyFilters();
        ui.statusMessage.textContent = '';
    } catch (err) {
        ui.statusMessage.textContent = 'Failed to process data.';
        console.error('Data processing error:', err);
    }
}

let _dataListenersRegistered = false;

async function loadFromIndexedDB() {
    if (!_dataListenersRegistered) {
        _dataListenersRegistered = true;
        const onData = e => {
            _syncRefreshInProgress = true;
            try {
                initializePageWithData(e.detail.data);
            } catch (err) {
                console.error('[Shipments] Error during data refresh:', err);
            } finally {
                _syncRefreshInProgress = false;
            }
        };
        // Use only appDataRefreshed to avoid double render per sync cycle
        window.addEventListener('appDataRefreshed', onData);
    }
    try {
        await new Promise(resolve => {
            if (window.appDB && window.appDB.db) return resolve();
            window.addEventListener('indexedDBReady', resolve, { once: true });
            setTimeout(resolve, 5000);
        });
        const appData = await getAppData();
        if (appData && appData.ORDERS && Object.keys(appData.ORDERS).length > 0) {
            initializePageWithData(appData);
        } else {
            ui.statusMessage.textContent = 'Syncing...';
            const timedOut = await new Promise(resolve => {
                const tid = setTimeout(() => resolve(true), 15000);
                window.addEventListener('appDataRefreshed', () => {
                    clearTimeout(tid);
                    resolve(false);
                }, { once: true });
            });
            if (timedOut) {
                ui.statusMessage.innerHTML = 'Data load timed out. <button class="text-blue-600 underline cursor-pointer hover:text-blue-800" onclick="loadFromIndexedDB()">Retry</button>';
                return;
            }
        }
    } catch (err) {
        ui.statusMessage.textContent = 'Error loading data.';
        console.error(err);
    }
}

// --- FILTERS ---
function populateFilters(orders) {
    const curBranch  = ui.filterBranch?.value  || '';
    const curCode    = ui.filterCode?.value    || '';
    const curCarrier = ui.filterCarrier?.value || '';

    ui.filterBranch.length = 1; ui.filterCode.length = 1; ui.filterCarrier.length = 1;
    const branches = [...new Set(orders.map(o => o.BRANCH).filter(Boolean))];
    const codes    = [...new Set(orders.map(o => o.CODE).filter(Boolean))];
    const carriers = [...new Set(orders.map(o => o.CARRIER).filter(Boolean))];
    branches.sort().forEach(v => ui.filterBranch.add(new Option(v, v)));
    codes.sort().forEach(v => ui.filterCode.add(new Option(v, v)));
    carriers.sort().forEach(v => ui.filterCarrier.add(new Option(v, v)));

    if (curBranch)  ui.filterBranch.value  = curBranch;
    if (curCode)    ui.filterCode.value    = curCode;
    if (curCarrier) ui.filterCarrier.value = curCarrier;
}

function _syncClearBtnVisibility() {
    if (!ui.clearSearchBtn) return;
    const hasSearch = !!(ui.searchShipments?.value?.trim());
    const hasQuick = !!activeTatFilter;
    const hasModal = !!(ui.filterStartDate?.value || ui.filterEndDate?.value || ui.filterBranch?.value || ui.filterCode?.value || ui.filterCarrier?.value);
    ui.clearSearchBtn.style.display = (hasSearch || hasQuick || hasModal) ? 'flex' : 'none';
}

function setupFilterListeners() {
    if (_filterListenersSetup) return;
    _filterListenersSetup = true;

    ui.searchShipments.addEventListener('input', () => {
        _syncClearBtnVisibility();
        applyFilters();
    });

    if (ui.clearSearchBtn) {
        ui.clearSearchBtn.addEventListener('click', () => {
            ui.searchShipments.value = '';
            if (activeTatFilter) {
                activeTatFilter = null;
                _updateTatPills();
            }
            ui.filterStartDate.value = '';
            ui.filterEndDate.value   = '';
            ui.filterBranch.value    = '';
            ui.filterCode.value      = '';
            ui.filterCarrier.value   = '';
            _syncClearBtnVisibility();
            applyFilters();
            ui.searchShipments.focus();
        });
    }

    ui.filterToggleBtn.addEventListener('click', () => ui.filterModal.classList.remove('hidden'));
    ui.applyFiltersBtn.addEventListener('click', () => {
        _syncClearBtnVisibility();
        applyFilters();
        ui.filterModal.classList.add('hidden');
    });
    document.getElementById('close-filter-modal').addEventListener('click', () => ui.filterModal.classList.add('hidden'));
    ui.resetFiltersBtn.addEventListener('click', () => {
        ui.filterStartDate.value = ''; ui.filterEndDate.value = '';
        ui.filterBranch.value = ''; ui.filterCode.value = ''; ui.filterCarrier.value = '';
        _syncClearBtnVisibility();
        applyFilters();
    });
    ui.filterModal.addEventListener('click', e => { if (e.target === ui.filterModal) ui.filterModal.classList.add('hidden'); });

    const chargesModal = document.getElementById('chargesModal');
    if (chargesModal) {
        document.getElementById('close-charges-modal')?.addEventListener('click', () => chargesModal.classList.add('hidden'));
        document.getElementById('close-charges-modal-btn')?.addEventListener('click', () => chargesModal.classList.add('hidden'));
        chargesModal.addEventListener('click', e => { if (e.target === chargesModal) chargesModal.classList.add('hidden'); });
    }
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            const cm = document.getElementById('chargesModal');
            if (cm && !cm.classList.contains('hidden')) cm.classList.add('hidden');
        }
    });
}

function applyFilters() {
    let startDate = ui.filterStartDate.value;
    let endDate   = ui.filterEndDate.value;
    const branch  = ui.filterBranch.value;
    const code    = ui.filterCode.value;
    const carrier = ui.filterCarrier.value;
    const searchTerm = ui.searchShipments.value.toLowerCase().trim();

    const isAnyFilterApplied = startDate || endDate || branch || code || carrier || searchTerm;
    let statusText = `Displaying {count} of ${allOrders.length} records.`;

    if (!isAnyFilterApplied) {
        const today = new Date(); const currentDay = today.getDate(); let firstDay;
        if (currentDay <= 10 && today.getMonth() > 0)
            firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        else if (currentDay <= 10 && today.getMonth() === 0)
            firstDay = new Date(today.getFullYear() - 1, 11, 1);
        else
            firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
        startDate  = firstDay.toISOString().split('T')[0];
        statusText = `Displaying {count} of ${allOrders.length} records (default view from ${startDate}).`;
    }

    const filteredOrders = allOrders.filter(order => {
        const orderDate = parseDate(order.ORDER_DATE);
        if (!orderDate) return false;
        const sdMatch  = !startDate || orderDate >= new Date(startDate + 'T00:00:00Z');
        const edMatch  = !endDate   || orderDate <= new Date(endDate   + 'T23:59:59Z');
        const bMatch   = !branch    || order.BRANCH  === branch;
        const cMatch   = !code      || order.CODE    === code;
        const carMatch = !carrier   || order.CARRIER === carrier;
        const sMatch   = !searchTerm ||
            String(order.REFERENCE  || '').toLowerCase().includes(searchTerm) ||
            String(order.AWB_NUMBER || '').toLowerCase().includes(searchTerm) ||
            String(order.INVOICE_ID || '').toLowerCase().includes(searchTerm) ||
            String(order.INV_NUMBER || '').toLowerCase().includes(searchTerm) ||
            (b2b2cDataMap.get(order.CONSIGNOR)?.NAME || order.CONSIGNOR || '').toLowerCase().includes(searchTerm) ||
            (b2b2cDataMap.get(order.CONSIGNEE)?.NAME || order.CONSIGNEE || '').toLowerCase().includes(searchTerm) ||
            (b2b2cDataMap.get(order.CONSIGNEE)?.CITY || order.DEST_CITY || '').toLowerCase().includes(searchTerm) ||
            (b2b2cDataMap.get(order.CONSIGNEE)?.PINCODE || order.DEST_PINCODE || '').toLowerCase().includes(searchTerm) ||
            (b2b2cDataMap.get(order.CONSIGNOR)?.CITY || order.ORIGIN_CITY || '').toLowerCase().includes(searchTerm);
        const tileMatch = _tileFilterMatch(order);
        return sdMatch && edMatch && bMatch && cMatch && carMatch && sMatch && tileMatch;
    });

    if (activeTileFilter === 'tat' || activeTileFilter === 'overduetat') {
        const orderMs = o => parseFloat(o.ORDER_DATE) > 1e10 ? parseFloat(o.ORDER_DATE) : parseFloat(o.ORDER_DATE) * 1000;
        filteredOrders.sort((a, b) => (orderMs(a) + parseInt(a.TAT||0)*86400000) - (orderMs(b) + parseInt(b.TAT||0)*86400000));
    }
    if (activeTileFilter === 'heavy')     filteredOrders.sort((a, b) => parseFloat(b.WEIGHT||0) - parseFloat(a.WEIGHT||0));
    if (activeTileFilter === 'highvalue') filteredOrders.sort((a, b) => parseFloat(b.VALUE||0)  - parseFloat(a.VALUE||0));

    renderShipmentList(filteredOrders);
    _fetchTatTrackStatuses(filteredOrders);
    ui.statusMessage.textContent = '';
    if (typeof _syncClearBtnVisibility === 'function') _syncClearBtnVisibility();

    // Selection persistence: during sync refreshes, only update live sections of the detail pane
    const isSyncRefresh = _syncRefreshInProgress;

    if (isMobileView()) {
        const detailVisible = !ui.shipmentDetailPane.classList.contains('hidden');
        if (!detailVisible) {
            ui.shipmentListPane.classList.remove('hidden');
            ui.shipmentDetailPane.classList.add('hidden');
        }
        if (currentSelectedRef && !filteredOrders.find(o => o.REFERENCE === currentSelectedRef))
            currentSelectedRef = null;
    } else {
        if (currentSelectedRef) {
            const currentOrder = filteredOrders.find(o => o.REFERENCE === currentSelectedRef);
            if (currentOrder) {
                if (isSyncRefresh) {
                    // Update the selected state on the list item without resetting detail view
                    ui.shipmentList.querySelectorAll('li.selected').forEach(li => li.classList.remove('selected'));
                    const selectedLi = ui.shipmentList.querySelector(`li[data-ref="${currentSelectedRef}"]`);
                    if (selectedLi) selectedLi.classList.add('selected');

                    // In-memory status update: only update header badge if available, skip network fetch
                    const s = shipmentsDataMap.get(currentOrder.REFERENCE);
                    if (s) {
                        const sc = _stateConfig[s.state || s.STATE] || _stateConfig.intransit;
                        const badge = `<span class="status-badge ${sc.cls}">${sc.label}</span>`;
                        const titleEl = ui.trackingStatusContainer?.querySelector('.detail-card-header h3');
                        if (titleEl) {
                            const latestDate = s.booked_date || '';
                            titleEl.innerHTML = `Tracking Status &nbsp;${badge}${latestDate ? `<span class="text-xs font-normal text-gray-400 ml-1">${latestDate}</span>` : ''}`;
                        }
                    }
                } else {
                    handleShipmentSelection(currentSelectedRef, ui.shipmentList.querySelector(`li[data-ref="${currentSelectedRef}"]`));
                }
            } else {
                currentSelectedRef = null;
                ui.emptyView.classList.remove('hidden');
                ui.detailView.classList.add('hidden');
            }
        } else {
            ui.emptyView.classList.remove('hidden');
            ui.detailView.classList.add('hidden');
        }
    }
}

// --- RENDER LIST: Surgical DOM + Scroll Anchoring ---
function renderShipmentList(orders) {
    const container = ui.shipmentList;
    const listContainer = ui.shipmentListContainer;

    // --- Scroll Anchoring: save scrollTop before DOM mutations ---
    const savedScrollTop = listContainer ? listContainer.scrollTop : 0;

    // --- Handle empty case ---
    if (orders.length === 0) {
        // Only replace if not already the empty state
        const isEmptyMsg = container.querySelector('li[class*="cursor-default"]');
        if (!isEmptyMsg) {
            container.innerHTML = `<li class="text-center text-gray-500 border-none hover:bg-transparent cursor-default">No orders match filters.</li>`;
        }
        if (listContainer) listContainer.scrollTop = savedScrollTop;
        return;
    }

    // --- Map existing items by data-ref ---
    const existingByRef = new Map();
    container.querySelectorAll('li[data-ref]').forEach(li => {
        existingByRef.set(li.dataset.ref, li);
    });

    const newRefs = new Set();
    orders.forEach(o => { if (o.REFERENCE) newRefs.add(o.REFERENCE); });

    // --- Remove stale items (no longer in filtered results) ---
    existingByRef.forEach((li, ref) => {
        if (!newRefs.has(ref)) {
            li.remove();
            existingByRef.delete(ref);
        }
    });

    // --- Insert/update items in correct order ---
    // anchor starts at the beginning; we insert before it for each item
    let anchor = container.firstChild;

    orders.forEach(order => {
        const ref = order.REFERENCE;
        if (!ref) return;

        let li = existingByRef.get(ref);
        if (li) {
            // Update selected state
            li.classList.toggle('selected', String(ref) === String(currentSelectedRef));
            // Refresh content for field-updated orders (AWB, consignor/consignee)
            const cnor = b2b2cDataMap.get(order.CONSIGNOR)?.NAME || order.CONSIGNOR || 'Unknown';
            const cnee = b2b2cDataMap.get(order.CONSIGNEE)?.NAME || order.CONSIGNEE || 'Unknown';
            const strongEl = li.querySelector('strong');
            if (strongEl) strongEl.textContent = order.AWB_NUMBER || 'No AWB';
            const subEl = li.querySelector('.sv-item-sub');
            if (subEl) subEl.textContent = `${cnor} → ${cnee}`;
            existingByRef.delete(ref); // Track that we've placed it
        } else {
            // Create new node
            li = document.createElement('li');
            const cnor = b2b2cDataMap.get(order.CONSIGNOR)?.NAME || order.CONSIGNOR || 'Unknown';
            const cnee = b2b2cDataMap.get(order.CONSIGNEE)?.NAME || order.CONSIGNEE || 'Unknown';
            li.innerHTML = `<strong>${order.AWB_NUMBER || 'No AWB'}</strong><span class="sv-item-sub">${cnor} &rarr; ${cnee}</span><div class="sv-item-meta"><span>Ref: ${ref} | ${fmtDate(order.ORDER_DATE)}</span><span id="st-${ref}"></span></div>`;
            li.dataset.ref = ref;
            li.addEventListener('click', () => handleShipmentSelection(ref, li));
            if (String(ref) === String(currentSelectedRef)) li.classList.add('selected');
        }

        // Place at the correct position
        if (anchor !== li) {
            container.insertBefore(li, anchor);
        }
        anchor = li.nextSibling;
    });

    // --- Scroll Anchoring: restore scrollTop ---
    if (listContainer) listContainer.scrollTop = savedScrollTop;
}

async function _fetchTatTrackStatuses(orders) {
    // State is already in shipmentsDataMap — no network call needed
    orders.forEach(order => {
        const s     = shipmentsDataMap.get(order.REFERENCE);
        const state = s?.state || s?.STATE || null;
        if (state) tatTrackStatuses.set(order.REFERENCE, state);
        const el = document.getElementById(`st-${order.REFERENCE}`);
        if (el) {
            const cfg = state ? (_stateConfig[state] || _stateConfig.intransit) : null;
            el.innerHTML = cfg ? `<span class="px-1.5 py-0.5 rounded text-xs ${cfg.cls}">${cfg.label}</span>` : '';
        }
    });

    if (activeTileFilter === 'tat' || activeTileFilter === 'overduetat') {
        _renderTatQuickFilters();
    } else {
        const el = document.getElementById('tatQuickFilters');
        if (el) { el.style.display = 'none'; el.innerHTML = ''; }
    }
}

function _renderTatQuickFilters() {
    const pills = [
        { key: 'delivered',     label: 'Delivered',        cls: 'bg-green-100 text-green-800'   },
        { key: 'outfordelivery',label: 'OFD',              cls: 'bg-blue-100 text-blue-800'     },
        { key: 'intransit',     label: 'In Transit',       cls: 'bg-yellow-100 text-yellow-800' },
    ];
    const el = document.getElementById('tatQuickFilters');
    el.innerHTML = pills.map(p => `
        <button data-tqf="${p.key}" class="tqf-pill px-2 py-0.5 rounded-full text-xs font-medium border ${p.cls} border-transparent opacity-60 hover:opacity-100 transition-opacity">${p.label}</button>
    `).join('');
    el.querySelectorAll('.tqf-pill').forEach(btn => btn.addEventListener('click', () => {
        activeTatFilter = activeTatFilter === btn.dataset.tqf ? null : btn.dataset.tqf;
        _updateTatPills();
        applyFilters();
    }));
    el.style.display = 'flex';
    _updateTatPills();
}

function _updateTatPills() {
    document.querySelectorAll('.tqf-pill').forEach(btn => {
        btn.classList.toggle('opacity-100', btn.dataset.tqf === activeTatFilter);
        btn.classList.toggle('opacity-60',  btn.dataset.tqf !== activeTatFilter);
        btn.classList.toggle('ring-2',      btn.dataset.tqf === activeTatFilter);
        btn.classList.toggle('ring-offset-1', btn.dataset.tqf === activeTatFilter);
    });
}

// --- MOBILE HELPERS ---
const isMobileView = () => window.innerWidth < 768;

function showDetailView(fromHistory = false) {
    if (isMobileView()) {
        ui.shipmentListPane.classList.add('hidden');
        ui.shipmentDetailPane.classList.remove('hidden');
        if (!fromHistory && activeTileFilter) {
            _pushShipmentsHistoryState('detail', activeTileFilter);
        }
    }
    ui.emptyView.classList.add('hidden');
    window.ShipmentsReports?.hideReportView?.();
    ui.detailView.classList.remove('hidden');
}

// --- SELECTION HANDLER ---
function handleShipmentSelection(ref, selectedLi) {
    currentSelectedRef = ref;
    ui.shipmentList.querySelectorAll('li.selected').forEach(li => li.classList.remove('selected'));
    if (selectedLi) selectedLi.classList.add('selected');

    const order = allOrders.find(o => o.REFERENCE === ref);
    if (!order) {
        ui.emptyView.classList.remove('hidden');
        ui.detailView.classList.add('hidden');
        return;
    }

    renderDocumentCenter(order);
    renderShipmentDetails(order);
    const cnor = b2b2cDataMap.get(order.CONSIGNOR) || {};
    const cnee = b2b2cDataMap.get(order.CONSIGNEE) || {};
    renderPartyDetails('Consignor', cnor.NAME || order.CONSIGNOR, cnor.CITY || order.ORIGIN_CITY, cnor.PINCODE || order.ORIGIN_PINCODE, cnor.STATE || '', cnor.MOBILE || '', ui.consignorDetailsContainer, cnor.ADDRESS || '');
    renderPartyDetails('Consignee', cnee.NAME || order.CONSIGNEE, cnee.CITY || order.DEST_CITY,   cnee.PINCODE || order.DEST_PINCODE,   cnee.STATE || '', cnee.MOBILE || '', ui.consigneeDetailsContainer, cnee.ADDRESS || '');
    renderProductAndBoxDetails(order);

    const toggleBtn = document.getElementById('toggleUploadsBtn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            const uploadsDiv = document.getElementById('uploadsContainer');
            const icon = toggleBtn.querySelector('svg');
            if (uploadsDiv) uploadsDiv.classList.toggle('hidden');
            if (icon) icon.classList.toggle('rotate-180');
        });
    }

    renderTrackingStatus(order);
    renderTrackingHistory(order);
    showDetailView();
}

// --- RENDER: SHIPMENT DETAILS ---
function renderShipmentDetails(order) {
    const carrier = carriersDataMap.get(order.CARRIER) || order.CARRIER || 'N/A';
    const mode    = modesDataMap.get(order.MODE) || order.MODE || 'N/A';
    const d = [
        {l:'Mode',      v:mode},          {l:'Zone',      v:order.ZONE},
        {l:'TAT',       v:order.TAT},      {l:'Wt(kg)',    v:order.WEIGHT},
        {l:'ChgWt(kg)', v:order.CHG_WT != null && order.CHG_WT !== '' ? parseFloat(order.CHG_WT).toFixed(2) : order.CHG_WT},   {l:'Pcs',       v:order.PIECS},
        {l:'Value',     v:order.VALUE},    {l:'COD',       v:order.COD},
        {l:'ToPay',     v:order.TOPAY},    {l:'FOV',       v:order.FOV}
    ];
    const visible = d.filter(i => i.v !== undefined && i.v !== null && i.v !== '');
    let h = `<table class="w-full text-xs border-collapse border border-gray-200">`;
    h += `<tr><td class="border border-gray-200 px-2 py-1 text-gray-500 bg-gray-50 w-1/4">Carrier</td><td class="border border-gray-200 px-2 py-1 font-semibold text-gray-800" colspan="3">${carrier}</td></tr>`;
    for (let i = 0; i < visible.length; i += 2) {
        const a = visible[i], b = visible[i + 1];
        h += `<tr>`;
        h += `<td class="border border-gray-200 px-2 py-1 text-gray-500 bg-gray-50 w-1/4">${a.l}</td>`;
        h += `<td class="border border-gray-200 px-2 py-1 font-semibold text-gray-800 w-1/4">${a.v}</td>`;
        if (b) {
            h += `<td class="border border-gray-200 px-2 py-1 text-gray-500 bg-gray-50 w-1/4">${b.l}</td>`;
            h += `<td class="border border-gray-200 px-2 py-1 font-semibold text-gray-800 w-1/4">${b.v}</td>`;
        } else {
            h += `<td class="border border-gray-200 px-2 py-1" colspan="2"></td>`;
        }
        h += `</tr>`;
    }
    h += `</table>`;

    const userRole    = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
    const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
    const canDelete   = (ROLE_LEVELS[userRole] || 0) >= ROLE_LEVELS['ADMIN'];

    const infoBtn   = isStaffPlus ? `<button id="chargesInfoBtn" title="Charges Breakdown" class="p-1.5 text-blue-600 rounded hover:bg-blue-50 transition-colors"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></button>` : '';
    const assignBtn = isStaffPlus ? `<button id="assignCarrierOrderBtn" title="Assign Carrier" class="p-1.5 text-amber-600 rounded hover:bg-amber-50 transition-colors"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"/></svg></button>` : '';
    const _shRec    = shipmentsDataMap?.get(order.REFERENCE);
    const _shState  = String(_shRec?.STATE || _shRec?.state || '').trim().toLowerCase();
    const isOnTrace = !!(_shRec?.ON_TRACE);
    const isTrulyDelivered = _shState === 'delivered'; // allow 'likelydelivered'
    const traceBtn  = isTrulyDelivered ? '' : `<button id="traceOrderBtn" title="${isOnTrace ? 'On Trace (Manage Subscribers)' : 'Put Shipment on Trace'}" class="p-1.5 ${isOnTrace ? 'text-emerald-600 bg-emerald-50' : 'text-gray-500'} rounded hover:bg-emerald-50 transition-colors"><svg class="w-4 h-4" fill="${isOnTrace ? 'currentColor' : 'none'}" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/></svg></button>`;
    const editBtn   = !order.INV_NUMBER ? `<button id="editOrderBtn"  title="Edit"   class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>` : '';
    const copyBtn  = `<button id="copyOrderBtn"  title="Copy"   class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg></button>`;
    const shareBtn = `<button id="shareOrderBtn" title="Share"  class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg></button>`;
    const mailBtn  = `<button id="mailOrderBtn"  title="Email"  class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.mail}</button>`;
    const waBtn    = `<button id="waOrderBtn"    title="WhatsApp" class="p-1.5 doc-action-btn--wa rounded hover:bg-green-50">${_docIco.whatsapp}</button>`;
    const delBtn   = canDelete ? `<button id="deleteOrderBtn" title="Delete" class="p-1.5 text-red-500 rounded hover:bg-red-50"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>` : '';

    ui.shipmentDetailsContainer.innerHTML = `<div class="detail-card-header flex justify-between items-center"><h3 class="font-semibold text-gray-700">Shipment Details</h3><div class="flex items-center gap-0.5">${infoBtn}${assignBtn}${traceBtn}${editBtn}${copyBtn}${shareBtn}${mailBtn}${waBtn}${delBtn}</div></div><div class="detail-card-body">${h}</div>`;

    function _buildOrderText() {
        const cnor  = b2b2cDataMap.get(order.CONSIGNOR) || {};
        const cnee  = b2b2cDataMap.get(order.CONSIGNEE) || {};
        const prods = productDataMap.get(order.REFERENCE)  || [];
        const boxes = multiboxDataMap.get(order.REFERENCE) || [];
        const totalChgWt = boxes.reduce((s, b) => s + parseFloat(b.CHG_WT || 0), 0);
        return [
            `Date: ${fmtDate(order.ORDER_DATE)}, AWB: ${order.AWB_NUMBER || 'N/A'},`,
            `Carrier: ${carriersDataMap.get(order.CARRIER) || order.CARRIER || 'N/A'}`,
            order.TOPAY === 'Yes' ? `ToPay: Yes (${order.TOTAL || 'N/A'})` : null,
            order.COD && parseFloat(order.COD) > 0 ? `COD: ${order.COD}` : null,
            ``,
            `Consignee: ${cnee.NAME || order.CONSIGNEE || 'N/A'}`,
            cnee.ADDRESS ? `  ${cnee.ADDRESS}` : null,
            cnee.CITY    ? `  ${cnee.CITY} - ${cnee.PINCODE || ''}` : null,
            cnee.MOBILE  ? `  Ph: ${cnee.MOBILE}` : null,
            ``,
            `Consignor: ${cnor.NAME || order.CONSIGNOR || 'N/A'}`,
            cnor.CITY   ? `  ${cnor.CITY} - ${cnor.PINCODE || ''}` : null,
            cnor.MOBILE ? `  Ph: ${cnor.MOBILE}` : null,
            prods.length > 0 ? `` : null,
            prods.length > 0 ? `Products: Value: ${order.VALUE || 'N/A'}` : null,
            ...prods.map(p => `  ${p.PRODUCT || 'N/A'} | Doc: ${p.DOC_NUMBER || 'N/A'} | Amt: ${p.AMOUNT || 0}`),
            boxes.length > 0 ? `` : null,
            boxes.length > 0 ? `Boxes:  Pcs: ${order.PIECS || 'N/A'},  Wt: ${order.WEIGHT ? parseFloat(order.WEIGHT).toFixed(2) : 'N/A'} kg, Chg: ${totalChgWt.toFixed(2)} kg` : null,
            ...boxes.map(b => `  Box#${b.BOX_NUM || 'N/A'} | Wt:${parseFloat(b.WEIGHT || 0).toFixed(2)} | ${parseFloat(b.LENGTH)||0}x${parseFloat(b.BREADTH)||0}x${parseFloat(b.HIGHT)||0} | ChgWt:${parseFloat(b.CHG_WT||0).toFixed(2)}`),
            (() => {
                const last = (window._lastTrackingResult?.movements || [])[0];
                if (!last?.activity) return null;
                return `\nLast Activity:\n  ${[last.date, last.time, last.location, last.activity].filter(Boolean).join(' | ')}`;
            })(),
        ].filter(l => l !== null).join('\n');
    }

    if (isStaffPlus) {
        document.getElementById('chargesInfoBtn')?.addEventListener('click', () => showShipmentCharges(order));
        document.getElementById('assignCarrierOrderBtn')?.addEventListener('click', () => window.openAssignCarrierModal?.(order));
    }
    document.getElementById('traceOrderBtn')?.addEventListener('click', () => window.TraceModal?.open(order.REFERENCE));
    document.getElementById('editOrderBtn')?.addEventListener('click', () => {
        sessionStorage.setItem('editOrderRef', order.REFERENCE);
        window.open(`EditOrder.html?ref=${encodeURIComponent(order.REFERENCE)}`, '_blank');
    });
    document.getElementById('copyOrderBtn').addEventListener('click', () => {
        navigator.clipboard.writeText(_buildOrderText())
            .then(() => showNotification('✅ Copied to clipboard', 'success', 1500))
            .catch(() => showNotification('❌ Copy failed', 'error'));
    });
    document.getElementById('shareOrderBtn').addEventListener('click', async () => {
        const text = _buildOrderText();
        if (navigator.share) {
            try {
                await navigator.share({ title: `Shipment ${order.AWB_NUMBER || order.REFERENCE}`, text });
            } catch (e) {
                if (e.name !== 'AbortError') showNotification('❌ Share failed', 'error');
            }
        } else {
            navigator.clipboard.writeText(text)
                .then(() => showNotification('✅ Copied (share not supported)', 'info', 2000))
                .catch(() => showNotification('❌ Share not supported', 'error'));
        }
    });
    document.getElementById('mailOrderBtn').addEventListener('click', () => mailSelectedShipment());
    document.getElementById('waOrderBtn').addEventListener('click',   () => waSelectedShipment());

    if (canDelete) {
        document.getElementById('deleteOrderBtn').addEventListener('click', async () => {
            if (!confirm(`Delete order ${order.REFERENCE}? This cannot be undone.`)) return;
            try {
                await deleteOrder(order.REFERENCE);
                showNotification(`✅ Order ${order.REFERENCE} deleted`, 'success');
                currentSelectedRef = null;
                ui.detailView.classList.add('hidden');
                ui.emptyView.classList.remove('hidden');
            } catch (err) {
                showNotification(`❌ Delete failed: ${err.message}`, 'error');
            }
        });
    }
}

// --- SHOW CHARGES BREAKDOWN MODAL ---
function showShipmentCharges(orderOrRef) {
    const userRole    = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
    const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
    if (!isStaffPlus) {
        showNotification('Access denied: Staff+ permission required', 'error');
        return;
    }

    let order = orderOrRef;
    if (typeof orderOrRef === 'string') {
        order = allOrders.find(o => String(o.REFERENCE) === String(orderOrRef)) || {};
    }
    if (!order || !order.REFERENCE) return;

    const modal = document.getElementById('chargesModal');
    const subtitle = document.getElementById('chargesModalSubtitle');
    const body = document.getElementById('chargesModalBody');
    if (!modal || !body) return;

    if (subtitle) {
        subtitle.textContent = `Ref: ${order.REFERENCE}${order.AWB_NUMBER ? ' | AWB: ' + order.AWB_NUMBER : ''}`;
    }

    const fmt = (v) => parseFloat(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const gstTotal = (parseFloat(order.CGST || 0) + parseFloat(order.SGST || 0) + parseFloat(order.IGST || 0));

    // Billing / Invoice Details Block
    const invId   = order.INVOICE_ID || null;
    const invNo   = order.INV_NUMBER || null;
    const invDate = order.INVOICE_DATE ? fmtDate(order.INVOICE_DATE) : null;
    const hasInvoiceInfo = invId || invNo || invDate;

    const invoiceInfoHtml = hasInvoiceInfo ? `
        <div class="bg-blue-50/70 border border-blue-200/80 rounded-lg p-2.5 text-xs text-gray-700 mb-3">
            <div class="font-bold text-blue-900 uppercase tracking-wide text-[10px] mb-1.5 flex items-center justify-between">
                <span>Billing &amp; Invoice Info</span>
                ${invNo ? '<span class="bg-blue-200/80 text-blue-900 px-1.5 py-0.2 rounded font-semibold text-[10px]">Billed</span>' : '<span class="bg-gray-200 text-gray-600 px-1.5 py-0.2 rounded font-medium text-[10px]">Unbilled</span>'}
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div><span class="text-gray-500 text-[11px] block">Invoice ID:</span><span class="font-semibold text-gray-800">${invId || '—'}</span></div>
                <div><span class="text-gray-500 text-[11px] block">Invoice No:</span><span class="font-semibold text-gray-800">${invNo || '—'}</span></div>
                <div><span class="text-gray-500 text-[11px] block">Invoice Date:</span><span class="font-semibold text-gray-800">${invDate || '—'}</span></div>
            </div>
        </div>
    ` : '';

    const chargeItems = [
        { label: 'Freight (Base)', val: +order.FRIGHT || 0, isBase: true },
        { label: 'Fuel Surcharge', val: +order.FUEL_CHG || 0 },
        { label: 'Docket / Dev Charge', val: +order.DEV_CHG || 0 },
        { label: 'AWB Charge', val: +order.AWB_CHG || 0 },
        { label: 'Packaging Charge', val: +order.PACK_CHG || 0 },
        { label: 'COD Charge', val: +order.COD_CHG || 0 },
        { label: 'ToPay Charge', val: +order.TOPAY_CHG || 0 },
        { label: 'FOV / Insurance Charge', val: +order.FOV_CHG || 0 },
        { label: 'E-Way Bill Charge', val: +order.EWAY_CHG || 0 },
    ];

    // Filter out zero-amount items
    const nonZeroCharges = chargeItems.filter(item => Math.abs(item.val) > 0.001);

    const taxItems = [
        { label: 'CGST', val: +order.CGST || 0 },
        { label: 'SGST', val: +order.SGST || 0 },
        { label: 'IGST', val: +order.IGST || 0 },
    ].filter(item => Math.abs(item.val) > 0.001);

    let desktopRowsHtml = '';
    if (nonZeroCharges.length === 0) {
        desktopRowsHtml += `
            <tr>
                <td colspan="2" class="border border-gray-200 px-3 py-2 text-center text-gray-400 italic">No base/handling charges applied</td>
            </tr>
        `;
    } else {
        nonZeroCharges.forEach(item => {
            desktopRowsHtml += `
                <tr>
                    <td class="border border-gray-200 px-3 py-1.5 ${item.isBase ? 'text-gray-700 font-medium' : 'text-gray-600'}">${item.label}</td>
                    <td class="border border-gray-200 px-3 py-1.5 text-right ${item.isBase ? 'font-semibold text-gray-900' : 'font-medium text-gray-800'}">₹${fmt(item.val)}</td>
                </tr>
            `;
        });
    }

    desktopRowsHtml += `
        <tr class="bg-gray-50 font-semibold text-gray-800 border-t border-gray-300">
            <td class="border border-gray-200 px-3 py-2">Taxable Subtotal</td>
            <td class="border border-gray-200 px-3 py-2 text-right text-gray-900">₹${fmt(order.TAXABLE)}</td>
        </tr>
    `;

    taxItems.forEach(t => {
        desktopRowsHtml += `
            <tr>
                <td class="border border-gray-200 px-3 py-1.5 text-gray-600">${t.label}</td>
                <td class="border border-gray-200 px-3 py-1.5 text-right font-medium text-gray-800">₹${fmt(t.val)}</td>
            </tr>
        `;
    });

    desktopRowsHtml += `
        <tr class="bg-blue-50 font-bold text-blue-900 border-t-2 border-blue-300">
            <td class="border border-gray-200 px-3 py-2 text-sm">Grand Total</td>
            <td class="border border-gray-200 px-3 py-2 text-right text-blue-700 text-sm font-bold">₹${fmt(order.TOTAL)}</td>
        </tr>
    `;

    // Desktop: Clean Financial Table View
    const desktopTable = `
        <div class="hidden md:block">
            <table class="w-full text-xs border-collapse border border-gray-200">
                <thead>
                    <tr class="bg-gray-100/80 text-gray-700">
                        <th class="border border-gray-200 px-3 py-2 text-left font-semibold">Charge Head</th>
                        <th class="border border-gray-200 px-3 py-2 text-right font-semibold">Amount (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${desktopRowsHtml}
                </tbody>
            </table>
        </div>
    `;

    // Mobile: Card View
    const freightItems = [
        { label: 'Freight:', val: +order.FRIGHT || 0 },
        { label: 'Fuel Charge:', val: +order.FUEL_CHG || 0 },
        { label: 'Docket / Dev:', val: +order.DEV_CHG || 0 },
        { label: 'AWB Charge:', val: +order.AWB_CHG || 0 },
        { label: 'Packaging Charge:', val: +order.PACK_CHG || 0 }
    ].filter(i => Math.abs(i.val) > 0.001);

    const vasItems = [
        { label: 'COD Charge:', val: +order.COD_CHG || 0 },
        { label: 'ToPay Charge:', val: +order.TOPAY_CHG || 0 },
        { label: 'FOV / Insurance:', val: +order.FOV_CHG || 0 },
        { label: 'E-Way Bill:', val: +order.EWAY_CHG || 0 }
    ].filter(i => Math.abs(i.val) > 0.001);

    const mobileCards = `
        <div class="md:hidden space-y-3">
            <!-- Hero Total Card -->
            <div class="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-xl p-3.5 text-white shadow-sm">
                <div class="flex justify-between items-start">
                    <div>
                        <div class="text-[10px] uppercase tracking-wider text-blue-200 font-semibold">Grand Total</div>
                        <div class="text-2xl font-black mt-0.5">₹${fmt(order.TOTAL)}</div>
                    </div>
                    <div class="text-right">
                        <div class="text-[10px] uppercase tracking-wider text-blue-200 font-semibold">Taxable Amount</div>
                        <div class="text-sm font-bold text-blue-100 mt-0.5">₹${fmt(order.TAXABLE)}</div>
                    </div>
                </div>
                ${gstTotal > 0.001 ? `
                    <div class="mt-2.5 pt-2 border-t border-white/20 flex justify-between text-xs text-blue-100 font-medium">
                        <span>GST (Taxes Total):</span>
                        <span class="font-bold">₹${fmt(gstTotal)}</span>
                    </div>
                ` : ''}
            </div>

            ${freightItems.length > 0 ? `
                <!-- Card 1: Freight & Handling -->
                <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-xs">
                    <div class="text-xs font-bold text-gray-700 uppercase tracking-wide border-b pb-1.5 mb-2 flex justify-between items-center">
                        <span>Freight &amp; Handling</span>
                        <span class="text-[10px] text-gray-500 font-semibold bg-gray-100 px-1.5 py-0.5 rounded">Base</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 text-xs">
                        ${freightItems.map(item => `
                            <div class="bg-gray-50/80 p-2 rounded border border-gray-100">
                                <span class="text-gray-500 text-[11px]">${item.label}</span>
                                <div class="font-bold text-gray-800 mt-0.5">₹${fmt(item.val)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}

            ${vasItems.length > 0 ? `
                <!-- Card 2: Value Added Services -->
                <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-xs">
                    <div class="text-xs font-bold text-gray-700 uppercase tracking-wide border-b pb-1.5 mb-2 flex justify-between items-center">
                        <span>Value Added Services</span>
                        <span class="text-[10px] text-gray-400 font-semibold bg-gray-100 px-1.5 py-0.5 rounded">VAS</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 text-xs">
                        ${vasItems.map(item => `
                            <div class="bg-gray-50/80 p-2 rounded border border-gray-100">
                                <span class="text-gray-500 text-[11px]">${item.label}</span>
                                <div class="font-bold text-gray-800 mt-0.5">₹${fmt(item.val)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}

            ${taxItems.length > 0 ? `
                <!-- Card 3: Taxes Breakdown -->
                <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-xs">
                    <div class="text-xs font-bold text-gray-700 uppercase tracking-wide border-b pb-1.5 mb-2 flex justify-between items-center">
                        <span>Taxes Breakdown</span>
                        <span class="text-[10px] text-gray-400 font-semibold bg-gray-100 px-1.5 py-0.5 rounded">GST</span>
                    </div>
                    <div class="grid grid-cols-${taxItems.length > 2 ? 3 : taxItems.length} gap-2 text-xs">
                        ${taxItems.map(t => `
                            <div class="bg-gray-50/80 p-2 rounded border border-gray-100 text-center">
                                <span class="text-gray-500 text-[11px]">${t.label}</span>
                                <div class="font-bold text-gray-800 mt-0.5">₹${fmt(t.val)}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}
        </div>
    `;

    let buyCostHtml = '';
    if (isManagerPlus) {
        const buyTotal  = +order.TOTAL_BUY_COST || 0;
        const sellTotal = +order.TOTAL || 0;
        const margin    = sellTotal - buyTotal;
        const buyRows = [
            { label: 'Buy Freight',      val: +order.BUY_FREIGHT || 0 },
            { label: 'Buy CN Cost',      val: +order.BUY_CN_COST || 0 },
            { label: 'Buy Fuel + Dev',   val: +order.BUY_FUEL_DEV || 0 },
            { label: 'Buy VAS',          val: +order.BUY_VAS || 0 },
            { label: 'Other Buy Cost',   val: +order.OTHER_BUY_COST || 0 },
            { label: 'Buy GST',          val: +order.BUY_GST || 0 },
        ];
        buyCostHtml = `
            <details class="mt-4 border border-indigo-200 rounded-xl bg-indigo-50/40 overflow-hidden">
                <summary class="cursor-pointer px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-indigo-900 bg-indigo-50 hover:bg-indigo-100/70 select-none">
                    <span>Carrier Buy Cost (${order.CARRIER || '—'})</span>
                    <span class="font-mono flex items-center gap-2">
                        <span>₹${fmt(buyTotal)}</span>
                        <span class="text-[11px] px-1.5 py-0.5 rounded ${margin >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}">
                            Margin: ₹${fmt(margin)}
                        </span>
                    </span>
                </summary>
                <div class="p-3 bg-white border-t border-indigo-100 text-xs space-y-1.5">
                    ${buyRows.map(r => `
                        <div class="flex justify-between items-center py-1 border-b border-gray-100">
                            <span class="text-gray-600">${r.label}</span>
                            <span class="font-mono font-semibold text-gray-800">₹${fmt(r.val)}</span>
                        </div>
                    `).join('')}
                    <div class="flex justify-between items-center pt-1.5 font-bold text-indigo-900 text-sm">
                        <span>Total Buy Cost</span>
                        <span class="font-mono">₹${fmt(buyTotal)}</span>
                    </div>
                </div>
            </details>
        `;
    }

    body.innerHTML = invoiceInfoHtml + desktopTable + mobileCards + buyCostHtml;
    modal.classList.remove('hidden');
}
window.showShipmentCharges = showShipmentCharges;

// --- TRACKING STATE CONFIG ---
const _stateConfig = {
    delivered:       { label: 'Delivered',        cls: 'bg-green-100 text-green-800' },
    likelydelivered: { label: 'Delivered',        cls: 'bg-green-100 text-green-800' },
    rto:             { label: 'RTO',              cls: 'bg-red-100 text-red-800'       },
    outfordelivery:  { label: 'Out for Delivery', cls: 'bg-blue-100 text-blue-800'     },
    exception:       { label: 'Exception',        cls: 'bg-orange-100 text-orange-800' },
    intransit:       { label: 'In Transit',       cls: 'bg-yellow-100 text-yellow-800' },
    pending:         { label: 'Pending',          cls: 'bg-gray-100 text-gray-600'     },
    booked:          { label: 'Booked',           cls: 'bg-indigo-100 text-indigo-800' },
    pickup:          { label: 'Pickup',           cls: 'bg-purple-100 text-purple-800' },
    deleted:         { label: 'Deleted',          cls: 'bg-red-100 text-red-800'       },
};

// --- RESET TRACKING (ADMIN+) — wipe all movements + revert shipment to pickup ---
const _resetMovIco = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>`;

window.resetShipmentTracking = async function (reference) {
    if (!reference) return;
    if (!confirm(`Delete ALL tracking movements of ${reference} and reset the shipment to 'Pickup'?\n\nOrder / AWB / Carrier records will NOT be touched. This cannot be undone.`)) return;
    try {
        const res = await window.deleteShipmentMovements(reference);
        showNotification(`\u2705 ${res.deleted} movements deleted — shipment back to Pickup`, 'success', 4000);
        // Refresh the live tracking pane + history from the (now empty) cache.
        const orderObj = shipmentsDataMap.get(reference);
        if (orderObj) {
            await _fetchAndRenderTracking(orderObj, false, true);
        } else {
            const historyEl = document.getElementById('liveTrackingHistory');
            if (historyEl) historyEl.innerHTML = `<p class="text-sm text-gray-400">No movement history available.</p>`;
        }
        return true;
    } catch (err) {
        if (err && err.message !== 'OTP action cancelled')
            showNotification(`\u274c Reset failed: ${err.message}`, 'error');
        return false;
    }
};

// --- RENDER: TRACKING STATUS ---
function renderTrackingStatus(order) {
    const userRole  = (typeof getUser === 'function' && getUser().ROLE) || 'GUEST';
    const isAdmin   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['ADMIN'] || 90);
    const resetBtn  = isAdmin
        ? `<button onclick="resetShipmentTracking('${order.REFERENCE}')" title="Reset Tracking (delete all movements)" class="p-1.5 text-orange-500 rounded hover:bg-orange-50">${_resetMovIco}</button>`
        : '';
    const copyIcon = order.AWB_NUMBER ? `<button data-copy="${order.AWB_NUMBER}" onclick="navigator.clipboard.writeText(this.dataset.copy).then(() => showNotification('AWB Copied','success',1000))" class="ml-1 text-gray-400 hover:text-gray-600 focus:outline-none" title="Copy AWB"><svg class="w-3 h-3 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"></path></svg></button>` : '';
    const staticGrid = `<div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm mb-3">
        <div><div class="text-gray-500 text-xs">AWB Number</div><div class="font-semibold text-gray-800">${order.AWB_NUMBER || 'N/A'}${copyIcon}</div></div>
        <div><div class="text-gray-500 text-xs">Order Date</div><div class="font-semibold text-gray-800">${fmtDate(order.ORDER_DATE)}</div></div>
        <div><div class="text-gray-500 text-xs">Transit Date</div><div class="font-semibold text-gray-800">${fmtDate(order.TRANSIT_DATE)}</div></div>
        <div><div class="text-gray-500 text-xs">Document Date</div><div class="font-semibold text-gray-800">${order.INVOICE_DATE && order.INVOICE_DATE !== '0' && order.INVOICE_DATE !== 0 ? fmtDate(order.INVOICE_DATE) : 'N/A'}</div></div>
    </div>`;

    const headerBtns = [
        `<button onclick="console.warn('ticket not implemented')" title="Ticket" class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"/></svg></button>`,
        `<button onclick="UpdateStatusModal.open('${order.REFERENCE}', '${order.STATUS || order.STATE || ''}')" title="Update Status / Mark" class="p-1.5 text-gray-500 rounded hover:bg-gray-100 hover:text-blue-600 transition-colors"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></button>`,
        `<button onclick="mailSelectedShipmentTracking()" title="Mail" class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.mail}</button>`,
        `<button onclick="waSelectedShipmentTracking()" title="WhatsApp" class="p-1.5 doc-action-btn--wa rounded hover:bg-green-50">${_docIco.whatsapp}</button>`,
        `<button id="refreshTrackingBtn" title="Refresh Tracking" class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg></button>`,
        resetBtn,
    ].join('');

    ui.trackingStatusContainer.innerHTML = `
        <div class="detail-card-header flex justify-between items-center">
            <h3 class="font-semibold text-gray-700">Tracking Status</h3>
            <div class="flex items-center gap-0.5">${headerBtns}</div>
        </div>
        <div class="detail-card-body">
            ${staticGrid}
            <div id="liveTrackingStatus"><p class="text-xs text-gray-400">Live status not loaded.</p></div>
        </div>`;

    document.getElementById('refreshTrackingBtn').addEventListener('click', () => _fetchAndRenderTracking(order, true));

    if (order.AWB_NUMBER && order.CARRIER)
        _fetchAndRenderTracking(order, false);
}

function _sortMovements(movements) {
    if (!movements || !movements.length) return [];
    return movements.map((m, i) => ({ m, i })).sort((a, b) => {
        const aStamp = a.m.activity_stamp || a.m.ACTIVITY_STAMP || 0;
        const bStamp = b.m.activity_stamp || b.m.ACTIVITY_STAMP || 0;
        if (aStamp !== bStamp) return bStamp - aStamp;
        const aTs = a.m.time_stamp || a.m.TIME_STAMP || 0;
        const bTs = b.m.time_stamp || b.m.TIME_STAMP || 0;
        if (aTs !== bTs) return bTs - aTs;
        return a.i - b.i;
    }).map(x => x.m);
}

async function _fetchAndRenderTracking(order, live = false, silent = false) {
    const statusEl  = document.getElementById('liveTrackingStatus');
    if (!statusEl) return;

    if (!order.AWB_NUMBER || !order.CARRIER) {
        statusEl.innerHTML = `<p class="text-xs text-gray-400">No AWB or carrier assigned.</p>`;
        return;
    }

    if (!silent) {
        statusEl.innerHTML = `<p class="text-xs text-gray-400 animate-pulse">Fetching live status…</p>`;
    }

    try {
        let result;
        if (live) {
            result = await trackShipmentLive(order.REFERENCE);
        } else {
            // Use cached shipment from IDB — only movements need a network call
            const cachedShipment = shipmentsDataMap.get(order.REFERENCE);
            if (cachedShipment) {
                const movResult = await trackShipment(order.REFERENCE); // calls /api/movements only
                const normShipment = Object.fromEntries(Object.entries(cachedShipment).map(([k, v]) => [k.toLowerCase(), v]));
                result = { shipment: normShipment, movements: movResult.movements || [] };
            } else {
                result = await trackShipment(order.REFERENCE);
            }
        }

        const rawShipment = result.shipment || {};
        const s = Object.fromEntries(
            Object.entries(rawShipment).map(([k, v]) => [k.toLowerCase(), v])
        );
        const movements = _sortMovements(result.movements || []);
        const lastMov = movements[0] || {};
        window._lastTrackingResult = { ...result, movements };

        // --- update card header title with status + date ---
        const sc         = _stateConfig[s.state] || _stateConfig.intransit;
        const badge      = `<span class="status-badge ${sc.cls}">${sc.label}</span>`;
        const latestDate = movements[0]?.date || '';
        const latestTime = movements[0]?.time || '';
        const dateStr    = [latestDate, latestTime].filter(Boolean).join(' ');
        const titleEl    = ui.trackingStatusContainer.querySelector('.detail-card-header h3');
        if (titleEl) titleEl.innerHTML = `Tracking Status &nbsp;${badge}${dateStr ? `<span class="text-xs font-normal text-gray-400 ml-1">${dateStr}</span>` : ''}`;

        // --- live status body ---
        const rows = [
            s.status_raw      ? `<div class="sm:col-span-2"><div class="text-gray-500 text-xs">Status</div><div class="font-semibold text-gray-800">${s.status_raw}</div></div>` : '',
            s.carrier_origin      ? `<div><div class="text-gray-500 text-xs">Origin</div><div class="font-semibold text-gray-800">${s.carrier_origin}</div></div>` : '',
            s.carrier_destination ? `<div><div class="text-gray-500 text-xs">Destination</div><div class="font-semibold text-gray-800">${s.carrier_destination}</div></div>` : '',
            s.booked_date     ? `<div><div class="text-gray-500 text-xs">Booked</div><div class="font-semibold text-gray-800">${s.booked_date}</div></div>` : '',
            s.additional_info ? `<div class="sm:col-span-2"><div class="text-gray-500 text-xs">Info</div><div class="text-gray-700 text-xs">${s.additional_info}</div></div>` : '',
        ].filter(Boolean).join('');
        statusEl.innerHTML = `<div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">${rows}</div>`;

        // --- POD icon button ---
        const podBtnContainer = document.getElementById('trackingPodBtn');
        if (podBtnContainer) podBtnContainer.remove();
        if (s.pod_image) {
            if (s.pod_image.startsWith('data:')) window._podInlineData = s.pod_image;
            const podSrc   = s.pod_image.startsWith('data:') ? '__inline__' : s.pod_image;
            const isInline = s.pod_image.startsWith('data:');
            const podBtn   = document.createElement('button');
            podBtn.id      = 'trackingPodBtn';
            podBtn.title   = 'Show POD Image';
            podBtn.className = 'p-1.5 text-indigo-600 rounded hover:bg-indigo-50';
            podBtn.innerHTML = `<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>`;
            podBtn.onclick = () => _showPodImage(podSrc, isInline);
            const refreshBtn = document.getElementById('refreshTrackingBtn');
            refreshBtn.parentNode.insertBefore(podBtn, refreshBtn);
        }

        // --- history ---
        _renderTrackingHistoryData(movements);

    } catch (err) {
        statusEl.innerHTML = `<p class="text-xs text-red-500">${err.message}</p>`;
        const historyEl = document.getElementById('liveTrackingHistory');
        if (historyEl) historyEl.innerHTML = '';
    }
}

// --- POD IMAGE VIEWER ---
function _showPodImage(src, isInline) {
    const url = isInline ? window._podInlineData : src;
    if (!url) return;
    const popup = document.getElementById('podImagePopup');
    const img   = document.getElementById('podImageEl');
    img.src = url;
    popup.classList.remove('hidden');
}

// --- RENDER: PARTY DETAILS ---
function renderPartyDetails(label, name, city, pincode, state, mobile, container, address) {
    const d = [{l:'Name',v:name},{l:'City',v:city},{l:'Pincode',v:pincode},{l:'State',v:state},{l:'Address',v:address},{l:'Mobile',v:mobile}];
    let h = `<div class="space-y-2 text-sm">`;
    d.forEach(i => {
        if (i.v) h += `<div class="flex justify-between"><span class="text-gray-500">${i.l}:</span><span class="font-medium text-right">${i.v}</span></div>`;
    });
    h += `</div>`;
    container.innerHTML = `<div class="detail-card-header"><h3 class="font-semibold text-gray-700">${label} Details</h3></div><div class="detail-card-body">${h}</div>`;
}

// --- RENDER: TRACKING HISTORY ---
function renderTrackingHistory(order) {
    const userRole = (typeof getUser === 'function' && getUser().ROLE) || 'GUEST';
    const isAdmin  = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['ADMIN'] || 90);
    const resetBtn = isAdmin
        ? `<button onclick="resetShipmentTracking('${order.REFERENCE}')" title="Reset Tracking (delete all movements)" class="p-1.5 text-orange-500 rounded hover:bg-orange-50">${_resetMovIco}</button>`
        : '';
    ui.trackingHistoryContainer.innerHTML = `
        <div class="detail-card-header flex justify-between items-center">
            <h3 class="font-semibold text-gray-700">Tracking History</h3>
            <div class="flex items-center gap-0.5">${resetBtn}</div>
        </div>
        <div class="detail-card-body"><div id="liveTrackingHistory"><p class="text-sm text-gray-400">Loading…</p></div></div>`;
}

function _renderTrackingHistoryData(movements) {
    const el = document.getElementById('liveTrackingHistory');
    if (!el) return;
    if (!movements || !movements.length) {
        el.innerHTML = `<p class="text-sm text-gray-400">No movement history available.</p>`;
        return;
    }

    const trackMovs  = (window._lastTrackingResult && window._lastTrackingResult.track_movements) ? window._lastTrackingResult.track_movements : movements.filter(m => String(m.move_type || m.MOVE_TYPE || 'TRACK').toUpperCase() === 'TRACK');
    const systemMovs = (window._lastTrackingResult && window._lastTrackingResult.system_movements) ? window._lastTrackingResult.system_movements : movements.filter(m => String(m.move_type || m.MOVE_TYPE || '').toUpperCase() === 'SYSTEM');

    const getRN = m => Number(m.row_number ?? m.ROW_NUMBER ?? 0);

    // Both TRACK and SYSTEM sorted descending by ROW_NUMBER (max row on top down to 1)
    trackMovs.sort((a, b) => getRN(b) - getRN(a));
    systemMovs.sort((a, b) => getRN(b) - getRN(a));

    function _renderSection(title, items, isSystem = false) {
        if (!items.length) return '';
        let h = `<div class="mb-4">
            <h4 class="text-xs font-bold ${isSystem ? 'text-green-700' : 'text-blue-800'} uppercase tracking-wider mb-2 flex items-center gap-1">
                ${isSystem ? '⚙️ SYSTEM & BOOKING EVENTS' : '📍 COURIER TRACKING SCANS'} (${items.length})
            </h4>`;
        
        // Mobile cards
        h += `<div class="space-y-2 sm:hidden">`;
        items.forEach(m => {
            h += `<div class="p-3 ${isSystem ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'} rounded-md border text-xs">
                <div class="font-semibold text-gray-800">
                    <span>${m.activity || 'N/A'}</span>
                </div>
                <div class="text-gray-500 mt-1">${[m.date, m.time].filter(Boolean).join(' ')}</div>
                ${m.location ? `<div class="text-gray-600 mt-0.5">📍 ${m.location}</div>` : ''}
            </div>`;
        });
        h += `</div>`;

        // Desktop table
        let rows = '';
        items.forEach(m => {
            rows += `<tr>
                <td class="px-3 py-2 whitespace-nowrap font-medium text-gray-700">${m.date || ''}</td>
                <td class="px-3 py-2 whitespace-nowrap text-gray-500">${m.time || ''}</td>
                <td class="px-3 py-2 text-gray-600">${m.location || ''}</td>
                <td class="px-3 py-2 font-medium text-gray-800">${m.activity || ''}</td>
            </tr>`;
        });

        h += `<div class="hidden sm:block overflow-x-auto border rounded-md">
            <table class="min-w-full text-xs divide-y divide-gray-200">
                <thead class="${isSystem ? 'bg-green-50' : 'bg-gray-50'}"><tr>
                    <th class="px-3 py-2 text-left font-medium text-gray-500 uppercase">Date</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500 uppercase">Time</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500 uppercase">Location</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500 uppercase">Activity</th>
                </tr></thead>
                <tbody class="bg-white divide-y divide-gray-200">${rows}</tbody>
            </table>
        </div></div>`;
        return h;
    }

    let html = _renderSection('TRACK', trackMovs, false) + _renderSection('SYSTEM', systemMovs, true);
    el.innerHTML = html || `<p class="text-sm text-gray-400">No movement history available.</p>`;
}

// --- RENDER: PRODUCT, BOX & UPLOADS ---
function renderProductAndBoxDetails(order) {
    const r = order.REFERENCE;
    const p = productDataMap.get(r)  || [];
    const b = multiboxDataMap.get(r) || [];
    const u = uploadsDataMap.get(r)  || [];
    let h_body = '';

    if (p.length === 0 && b.length === 0 && u.length === 0) {
        h_body = `<p class="text-sm text-gray-500">No product, box, or upload details.</p>`;
    } else {
        h_body = `<div class="grid grid-cols-1 md:grid-cols-2 gap-6">`;

        // Products
        if (p.length > 0) {
            h_body += `<div><h4 class="font-medium text-sm mb-2 text-gray-600">Product</h4>`;
            h_body += `<div class="space-y-2 text-sm sm:hidden">`;
            p.forEach(i => {
                const docUpload  = u.find(up => up.UPLOAD_TYPE === 'Product' && up.DOC_NUMBER === i.DOC_NUMBER && up.DOC_TYPE?.toUpperCase() !== 'EWB');
                const ewayUpload = u.find(up => up.UPLOAD_TYPE === 'Product' && up.DOC_NUMBER === i.EWAY_IF    && up.DOC_TYPE?.toUpperCase() === 'EWB');
                const docCell    = docUpload  ? `<a href="${docUpload.FILE_URL}"  target="_blank" class="text-blue-600 hover:underline">${i.DOC_NUMBER||'N/A'}</a>`  : (i.DOC_NUMBER||'N/A');
                const ewayCell   = ewayUpload ? `<a href="${ewayUpload.FILE_URL}" target="_blank" class="text-blue-600 hover:underline">${i.EWAY_IF||'N/A'}</a>` : (i.EWAY_IF||'N/A');
                h_body += `<div class="p-3 bg-gray-50 rounded-md border">
                    <div class="font-semibold text-gray-800">${i.PRODUCT||'N/A'}</div>
                    <div class="flex justify-between mt-1 pt-1 border-t"><span class="text-gray-500">Doc#:</span><span class="font-medium text-gray-700">${docCell}</span></div>
                    <div class="flex justify-between mt-1"><span class="text-gray-500">EWay:</span><span class="font-medium text-gray-700">${ewayCell}</span></div>
                    <div class="flex justify-between mt-1"><span class="text-gray-500">Amt:</span><span class="font-medium text-gray-700">${parseFloat(i.AMOUNT||0).toFixed(2)}</span></div>
                </div>`;
            });
            h_body += `</div>`;
            h_body += `<div class="hidden sm:block border rounded-md overflow-hidden"><table class="min-w-full text-xs divide-y divide-gray-200"><thead class="bg-gray-50"><tr><th class="px-2 py-1 text-left font-medium text-gray-500 uppercase">Product</th><th class="px-2 py-1 text-left font-medium text-gray-500 uppercase">Doc#</th><th class="px-2 py-1 text-left font-medium text-gray-500 uppercase">EWay</th><th class="px-2 py-1 text-right font-medium text-gray-500 uppercase">Amt</th></tr></thead><tbody class="bg-white divide-y divide-gray-200">`;
            p.forEach(i => {
                const docUpload  = u.find(up => up.UPLOAD_TYPE === 'Product' && up.DOC_NUMBER === i.DOC_NUMBER && up.DOC_TYPE?.toUpperCase() !== 'EWB');
                const ewayUpload = u.find(up => up.UPLOAD_TYPE === 'Product' && up.DOC_NUMBER === i.EWAY_IF    && up.DOC_TYPE?.toUpperCase() === 'EWB');
                const docCell    = docUpload  ? `<a href="${docUpload.FILE_URL}"  target="_blank" class="text-blue-600 hover:underline">${i.DOC_NUMBER||'N/A'}</a>`  : (i.DOC_NUMBER||'N/A');
                const ewayCell   = ewayUpload ? `<a href="${ewayUpload.FILE_URL}" target="_blank" class="text-blue-600 hover:underline">${i.EWAY_IF||'N/A'}</a>` : (i.EWAY_IF||'N/A');
                h_body += `<tr><td class="px-2 py-1">${i.PRODUCT||'N/A'}</td><td class="px-2 py-1">${docCell}</td><td class="px-2 py-1">${ewayCell}</td><td class="px-2 py-1 text-right">${parseFloat(i.AMOUNT||0).toFixed(2)}</td></tr>`;
            });
            h_body += `</tbody></table></div></div>`;
        } else {
            h_body += `<div><h4 class="font-medium text-sm mb-2 text-gray-600">Product</h4><p class="text-xs text-gray-500">None</p></div>`;
        }

        // Multibox
        if (b.length > 0) {
            h_body += `<div><h4 class="font-medium text-sm mb-2 text-gray-600">MultiBox</h4>`;
            h_body += `<div class="space-y-2 text-sm sm:hidden">`;
            b.forEach(i => {
                const lbh = `${parseFloat(i.LENGTH)||0}*${parseFloat(i.BREADTH)||0}*${parseFloat(i.HIGHT)||0}`;
                h_body += `<div class="p-3 bg-gray-50 rounded-md border">
                    <div class="font-semibold text-gray-800">Box#: ${i.BOX_NUM||'N/A'}</div>
                    <div class="flex justify-between mt-1 pt-1 border-t"><span class="text-gray-500">Weight:</span><span class="font-medium text-gray-700">${i.WEIGHT||0}</span></div>
                    <div class="flex justify-between mt-1"><span class="text-gray-500">L*B*H:</span><span class="font-medium text-gray-700">${lbh}</span></div>
                    <div class="flex justify-between mt-1"><span class="text-gray-500">Chg Wt:</span><span class="font-medium text-gray-700">${parseFloat(i.CHG_WT||0).toFixed(2)}</span></div>
                </div>`;
            });
            h_body += `</div>`;
            h_body += `<div class="hidden sm:block border rounded-md overflow-hidden"><table class="min-w-full text-xs divide-y divide-gray-200"><thead class="bg-gray-50"><tr><th class="px-2 py-1 text-left font-medium text-gray-500 uppercase">Weight</th><th class="px-2 py-1 text-left font-medium text-gray-500 uppercase">L*B*H</th><th class="px-2 py-1 text-right font-medium text-gray-500 uppercase">Chg Wt</th><th class="px-2 py-1 text-right font-medium text-gray-500 uppercase">Box#</th></tr></thead><tbody class="bg-white divide-y divide-gray-200">`;
            b.forEach(i => {
                const lbh = `${parseFloat(i.LENGTH)||0}*${parseFloat(i.BREADTH)||0}*${parseFloat(i.HIGHT)||0}`;
                h_body += `<tr><td class="px-2 py-1">${i.WEIGHT||0}</td><td class="px-2 py-1">${lbh}</td><td class="px-2 py-1 text-right">${parseFloat(i.CHG_WT||0).toFixed(2)}</td><td class="px-2 py-1 text-right">${i.BOX_NUM||'N/A'}</td></tr>`;
            });
            h_body += `</tbody></table></div></div>`;
        } else {
            h_body += `<div><h4 class="font-medium text-sm mb-2 text-gray-600">MultiBox</h4><p class="text-xs text-gray-500">None</p></div>`;
        }

        h_body += `</div>`;

        // Uploads
        if (u.length > 0) {
            h_body += `<div id="uploadsContainer"><hr class="my-4"><h4 class="font-medium text-sm mb-2 text-gray-600">Uploads</h4>`;
            h_body += `<div class="space-y-2 text-sm sm:hidden">`;
            u.forEach(up => {
                const ud  = fmtDate(up.TIME_STAMP, 'full');
                const idt = up.AWB_NUMBER || up.KYC_NUMBER || up.REFERENCE;
                let det = '';
                if (up.UPLOAD_TYPE==='MultiBox')  det = `Child:${up.CHILD_AWB||'N/A'}`;
                else if (up.UPLOAD_TYPE==='KYC')  det = `${up.CUSTOMER_UID||'N/A'}(${up.KYC_TYPE||'N/A'})`;
                else if (up.UPLOAD_TYPE==='Product') det = `${up.DOC_NUMBER||'N/A'}(${up.DOC_TYPE||'N/A'})`;
                else det = up.STATUS_REMARK || 'N/A';
                h_body += `<div class="p-3 bg-gray-50 rounded-md border">
                    <div class="flex justify-between items-center">
                        <span class="font-semibold text-gray-800">${up.UPLOAD_TYPE||'N/A'}</span>
                        <span class="text-xs text-gray-500">${ud}</span>
                    </div>
                    <div class="flex justify-between mt-1 pt-1 border-t"><span class="text-gray-500">ID:</span><span class="font-medium text-gray-700">${idt||'N/A'}</span></div>
                    <div class="flex justify-between mt-1"><span class="text-gray-500">Details:</span><span class="font-medium text-gray-700 text-right">${det}</span></div>
                    <div class="flex gap-1 mt-2">${_uploadActionBtns(up.FILE_URL, up.UPLOAD_UID)}</div>
                </div>`;
            });
            h_body += `</div>`;
            h_body += `<div class="hidden sm:block overflow-x-auto border rounded-md"><table id="uploadsTable" class="min-w-full text-xs divide-y divide-gray-200"><thead class="bg-gray-50"><tr><th class="px-4 py-2 text-left font-medium text-gray-500 uppercase">Type</th><th class="px-4 py-2 text-left font-medium text-gray-500 uppercase">ID</th><th class="px-4 py-2 text-left font-medium text-gray-500 uppercase">Details</th><th class="px-4 py-2 text-left font-medium text-gray-500 uppercase">Date</th><th class="px-4 py-2 text-center font-medium text-gray-500 uppercase">File</th></tr></thead><tbody class="bg-white divide-y divide-gray-200">`;
            u.forEach(up => {
                const ud  = fmtDate(up.TIME_STAMP, 'full');
                const idt = up.AWB_NUMBER || up.KYC_NUMBER || up.REFERENCE;
                let det = '';
                if (up.UPLOAD_TYPE==='MultiBox')  det = `Child:${up.CHILD_AWB||'N/A'}`;
                else if (up.UPLOAD_TYPE==='KYC')  det = `${up.CUSTOMER_UID||'N/A'}(${up.KYC_TYPE||'N/A'})`;
                else if (up.UPLOAD_TYPE==='Product') det = `${up.DOC_NUMBER||'N/A'}(${up.DOC_TYPE||'N/A'})`;
                else det = up.STATUS_REMARK || 'N/A';
                h_body += `<tr><td class="px-4 py-2">${up.UPLOAD_TYPE||'N/A'}</td><td class="px-4 py-2">${idt||'N/A'}</td><td class="px-4 py-2">${det}</td><td class="px-4 py-2">${ud}</td><td class="px-4 py-2"><div class="flex gap-1">${_uploadActionBtns(up.FILE_URL, up.UPLOAD_UID)}</div></td></tr>`;
            });
            h_body += `</tbody></table></div></div>`;
        } else {
            h_body += `<hr class="my-4"><h4 class="font-medium text-sm mb-2 text-gray-600">Uploads</h4><p class="text-xs text-gray-500">None</p>`;
        }
    }

    let h_header = `<div class="detail-card-header flex justify-between items-center"><h3 class="font-semibold text-gray-700">Product, Box & Upload Details</h3><div class="flex items-center gap-0.5">`;
    // Upload button always visible
    h_header += `<button id="uploadToRefBtn" onclick="window.miniUploader?.setReference('${r}')" title="Upload" class="p-1.5 text-green-600 rounded hover:bg-green-50"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5-5m0 0l5 5m-5-5v12"/></svg></button>`;
    if (u.length > 0) {
        h_header += [
            `<button onclick="printSelectedShipmentDocsAndBox()" title="Print Docs+Box" class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.print}</button>`,
            `<button onclick="mailSelectedShipmentUploads()" title="Mail All"  class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.mail}</button>`,
            `<button onclick="waSelectedShipmentUploads()"  title="WhatsApp All" class="p-1.5 doc-action-btn--wa rounded hover:bg-green-50">${_docIco.whatsapp}</button>`,
            `<button id="toggleUploadsBtn" title="Toggle Uploads" class="p-1.5 text-gray-500 rounded hover:bg-gray-100"><svg class="w-4 h-4 transition-transform rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg></button>`,
        ].join('');
    }
    h_header += `</div></div>`;

    ui.productBoxDetailsContainer.innerHTML = `${h_header}<div class="detail-card-body">${h_body}</div>`;
}

async function mailSelectedShipmentTracking() {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    const result    = window._lastTrackingResult || {};
    const s         = result.shipment  || {};
    const movements = result.movements || [];
    const sc        = _stateConfig[s.state] || _stateConfig.intransit;

    const statusRow = s.status_raw ? `<tr><td style='padding:8px 10px;font-weight:bold;background:#f5f5f5'>Status</td><td style='padding:8px 10px'>${s.status_raw}</td></tr>` : '';
    const originRow = s.carrier_origin ? `<tr><td style='padding:8px 10px;font-weight:bold'>Origin</td><td style='padding:8px 10px'>${s.carrier_origin}</td></tr>` : '';
    const destRow   = s.carrier_destination ? `<tr><td style='padding:8px 10px;font-weight:bold;background:#f5f5f5'>Destination</td><td style='padding:8px 10px;background:#f5f5f5'>${s.carrier_destination}</td></tr>` : '';

    const movRows = movements.map(m =>
        `<tr><td style='border:1px solid #ddd;padding:5px'>${m.date||''}</td><td style='border:1px solid #ddd;padding:5px'>${m.time||''}</td><td style='border:1px solid #ddd;padding:5px'>${m.location||''}</td><td style='border:1px solid #ddd;padding:5px'>${m.activity||''}</td></tr>`
    ).join('');
    const movTable = movements.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>Movement History</h3>
        <table style='border-collapse:collapse;width:100%;font-size:12px'>
        <thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Date</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Time</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Location</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Activity</th></tr></thead>
        <tbody>${movRows}</tbody></table>` : '<p style="font-size:12px;color:#999">No movement history available.</p>';

    const label = order.AWB_NUMBER || order.REFERENCE;
    _openShipmentNotifyModal('mail', `Email Tracking · ${label}`, order, async (toCsv) => {
        try {
            await callApi('/api/mailOrder', {
                reference: order.REFERENCE,
                to: toCsv,
                template: 'SHIPMENT_TRACKING',
                template_vars: {
                    STATUS_LABEL: sc.label,
                    STATUS_ROW:   statusRow,
                    ORIGIN_ROW:   originRow,
                    DEST_ROW:     destRow,
                    MOV_TABLE:    movTable,
                },
            });
            showNotification(`✅ Email sent to ${toCsv}`, 'success');
        } catch (e) {
            showNotification(`❌ ${e.message}`, 'error');
        }
    });
}

async function mailSelectedShipmentUploads() {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    const r        = order.REFERENCE;
    const prods    = productDataMap.get(r)  || [];
    const boxes    = multiboxDataMap.get(r) || [];
    const uploads  = uploadsDataMap.get(r)  || [];

    // build products table
    const prodTable = prods.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>Products</h3>
        <table style='border-collapse:collapse;width:100%;font-size:12px'>
        <thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5;text-align:left'>Product</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5;text-align:left'>Doc#</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5;text-align:left'>EWay</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5;text-align:right'>Amount</th></tr></thead>
        <tbody>${prods.map(p=>`<tr><td style='border:1px solid #ddd;padding:5px'>${p.PRODUCT||''}</td><td style='border:1px solid #ddd;padding:5px'>${p.DOC_NUMBER||''}</td><td style='border:1px solid #ddd;padding:5px'>${p.EWAY_IF||''}</td><td style='border:1px solid #ddd;padding:5px;text-align:right'>${parseFloat(p.AMOUNT||0).toFixed(2)}</td></tr>`).join('')}</tbody></table>` : '';

    // build multibox table
    const boxTable = boxes.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>MultiBox</h3>
        <table style='border-collapse:collapse;width:100%;font-size:12px'>
        <thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Box#</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Weight</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>L×B×H</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5;text-align:right'>ChgWt</th></tr></thead>
        <tbody>${boxes.map(b=>`<tr><td style='border:1px solid #ddd;padding:5px'>${b.BOX_NUM||''}</td><td style='border:1px solid #ddd;padding:5px'>${b.WEIGHT||0}</td><td style='border:1px solid #ddd;padding:5px'>${parseFloat(b.LENGTH||0)}×${parseFloat(b.BREADTH||0)}×${parseFloat(b.HIGHT||0)}</td><td style='border:1px solid #ddd;padding:5px;text-align:right'>${parseFloat(b.CHG_WT||0).toFixed(2)}</td></tr>`).join('')}</tbody></table>` : '';

    // build uploads table
    const uplTable = uploads.length ? `<h3 style='font-size:13px;color:#1a237e;margin:16px 0 6px'>Uploads</h3>
        <table style='border-collapse:collapse;width:100%;font-size:12px'>
        <thead><tr><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Type</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Doc#/ID</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Details</th><th style='border:1px solid #ddd;padding:5px;background:#f5f5f5'>Date</th></tr></thead>
        <tbody>${uploads.map(u=>{
            const idt = u.AWB_NUMBER||u.KYC_NUMBER||u.REFERENCE||'';
            let det = u.UPLOAD_TYPE==='MultiBox'?`Child:${u.CHILD_AWB||''}`:u.UPLOAD_TYPE==='KYC'?`${u.CUSTOMER_UID||''}(${u.KYC_TYPE||''})`:u.UPLOAD_TYPE==='Product'?`${u.DOC_NUMBER||''}(${u.DOC_TYPE||''})`:u.STATUS_REMARK||'';
            return `<tr><td style='border:1px solid #ddd;padding:5px'>${u.UPLOAD_TYPE||''}</td><td style='border:1px solid #ddd;padding:5px'>${idt}</td><td style='border:1px solid #ddd;padding:5px'>${det}</td><td style='border:1px solid #ddd;padding:5px'>${u.TIME_STAMP||''}</td></tr>`;
        }).join('')}</tbody></table>` : '';

    // fetch upload files as base64 attachments
    const attachments = [];
    for (const u of uploads) {
        if (!u.FILE_URL) continue;
        try {
            const blobUrl  = await fetchFileUrl(u.FILE_URL);
            const resp     = await fetch(blobUrl);
            const buf      = await resp.arrayBuffer();
            const b64      = btoa(String.fromCharCode(...new Uint8Array(buf)));
            const mime     = resp.headers.get('content-type') || 'application/octet-stream';
            const filename = u.FILE_URL.split('/').pop();
            attachments.push({ name: filename, b64, mime });
            URL.revokeObjectURL(blobUrl);
        } catch { /* skip failed fetches */ }
    }

    const label = order.AWB_NUMBER || order.REFERENCE;
    _openShipmentNotifyModal('mail', `Email Uploads · ${label}`, order, async (toCsv) => {
        try {
            await callApi('/api/mailOrder', {
                reference: r,
                to: toCsv,
                template: 'SHIPMENT_UPLOADS',
                template_vars: { PRODUCTS_TABLE: prodTable, MULTIBOX_TABLE: boxTable, UPLOADS_TABLE: uplTable },
                attachments,
            });
            showNotification(`✅ Email sent to ${toCsv}`, 'success');
        } catch (e) {
            showNotification(`❌ ${e.message}`, 'error');
        }
    });
}

// --- MAIL HELPER ---
async function mailSelectedShipment(attachment = null, templateVars = {}) {
    const order = _getSelectedOrder ? _getSelectedOrder() : allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    const label = order.AWB_NUMBER || order.REFERENCE;
    const docLabel = templateVars?.DOC_LABEL ? ` ${templateVars.DOC_LABEL}` : '';
    _openShipmentNotifyModal('mail', `Email${docLabel || ' Shipment'} · ${label}`, order, async (toCsv) => {
        try {
            const payload = {
                reference: order.REFERENCE,
                to: toCsv,
                template: attachment ? 'SHIPMENT_DOC' : 'SHIPMENT_DETAIL',
                template_vars: templateVars,
            };
            if (attachment) { payload.attachment_b64 = attachment.b64; payload.attachment_name = attachment.name; }
            await callApi('/api/mailOrder', payload);
            showNotification(`✅ Email sent to ${toCsv}`, 'success');
        } catch (e) {
            showNotification(`❌ ${e.message}`, 'error');
        }
    });
}

function _docToAttachment(title, bodyHtml) {
    const jsSrc = typeof getJsBarcodeSrc === 'function' ? getJsBarcodeSrc() : '';
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title></head><body>${bodyHtml}<script src="${jsSrc}"><\/script></body></html>`;
    const b64  = btoa(unescape(encodeURIComponent(html)));
    return { b64, name: `${title}.html` };
}


function renderDocumentCenter(order) {
    const r = order.REFERENCE;
    function actionBtns(printFn, dlFn, mailFn, waFn) {
        return [
            `<button onclick="${printFn}()" title="Print" class="doc-action-btn">${_docIco.print}</button>`,
            `<button onclick="${mailFn}()" title="Mail" class="doc-action-btn">${_docIco.mail}</button>`,
            `<button onclick="${dlFn}()" title="Download" class="doc-action-btn">${_docIco.download}</button>`,
            `<button onclick="${waFn}()" title="WhatsApp" class="doc-action-btn doc-action-btn--wa">${_docIco.whatsapp}</button>`,
        ].join('');
    }

    const docs = [
        { label: 'Label',       sys: actionBtns('printSelectedShipmentLabel',     'downloadSelectedShipmentLabel',     'mailSelectedShipmentLabel',     'waSelectedShipmentLabel') },
        { label: 'Receipt',     sys: actionBtns('printSelectedShipmentReceipt',    'downloadSelectedShipmentReceipt',   'mailSelectedShipmentReceipt',   'waSelectedShipmentReceipt') },
        { label: 'POD',         sys: actionBtns('printSelectedShipmentPOD',        'downloadSelectedShipmentPOD',       'mailSelectedShipmentPOD',       'waSelectedShipmentPOD') },
        { label: 'Office Copy', sys: actionBtns('printSelectedShipmentOfficeCopy', 'downloadSelectedShipmentOfficeCopy','mailSelectedShipmentOfficeCopy','waSelectedShipmentOfficeCopy') },
        { label: 'Docs + Box',  sys: actionBtns('printSelectedShipmentDocsAndBox', 'downloadSelectedShipmentDocsAndBox','mailSelectedShipmentDocsAndBox','waSelectedShipmentDocsAndBox') },
    ];

    let h = `<div class="divide-y divide-gray-100">`;
    docs.forEach(d => {
        h += `<div class="flex items-center gap-2 py-1.5 px-2">
            <span class="font-medium text-gray-700 text-xs w-24 shrink-0">${d.label}</span>
            <div class="flex flex-1 gap-1.5">${d.sys}</div>
        </div>`;
    });
    h += `</div>`;

    if (!window._labelLayout) window._labelLayout = '2up-landscape';
    const curLayout = window._labelLayout;
    const isPortrait = curLayout === '4up-portrait';

    const headerBtns = [
        `<button onclick="window.miniUploader?.setReference('${r}')" title="Upload" class="p-1.5 text-green-600 rounded hover:bg-green-50">${_docIco.upload}</button>`,
        `<button onclick="toggleLabelLayout()" id="layout-toggle-btn" title="${isPortrait ? '2×2 Portrait — tap for 1×2' : '1×2 Landscape — tap for 2×2'}" class="p-1.5 rounded ${isPortrait ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-100'}">${_docIco.layout}</button>`,
        `<button onclick="printSelectedShipmentAll()" title="Print All" class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.print}</button>`,
        `<button onclick="downloadSelectedShipmentAll()" title="Download All" class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.download}</button>`,
        `<button onclick="mailSelectedShipment()"        title="Mail All"     class="p-1.5 text-gray-500 rounded hover:bg-gray-100">${_docIco.mail}</button>`,
        `<button onclick="waSelectedShipment()"          title="WhatsApp All" class="p-1.5 doc-action-btn--wa rounded hover:bg-green-50">${_docIco.whatsapp}</button>`,
    ].join('');

    ui.documentCenterContainer.innerHTML = `<div class="detail-card-header flex justify-between items-center"><h3 class="font-semibold text-gray-700">Document Center</h3><div class="flex items-center gap-0.5">${headerBtns}</div></div><div class="detail-card-body p-0 px-2 py-2">${h}</div>`;
}

// --- NOTIFY RECIPIENT POPUP (Consignor / Consignee / Client checkbox strip) ---
async function _resolveClientRecord(code) {
    if (!code) return {};
    try {
        if (typeof getAppData === 'function') {
            const b2b = await getAppData('B2B');
            const list = Array.isArray(b2b) ? b2b : Object.values(b2b || {});
            const found = list.find(c => String(c?.CODE || '').toUpperCase() === String(code).toUpperCase());
            if (found) return found;
        }
    } catch (_) {}
    return {};
}

function _parseGroupList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map(x => String(x || '').trim()).filter(Boolean);
    const s = String(raw).trim();
    if (!s) return [];
    if (s.startsWith('[')) {
        try {
            const arr = JSON.parse(s);
            if (Array.isArray(arr)) return arr.map(x => String(x || '').trim()).filter(Boolean);
        } catch (_) {}
    }
    return s.split(',').map(x => x.trim()).filter(Boolean);
}

async function _openShipmentNotifyModal(channel, title, order, onConfirm) {
    if (!order) return;
    const cnor = b2b2cDataMap.get(order.CONSIGNOR) || {};
    const cnee = b2b2cDataMap.get(order.CONSIGNEE) || {};
    const client = await _resolveClientRecord(order.CODE);
    const pick = (rec, isClient = false) => channel === 'mail'
        ? String(rec?.EMAIL || '').trim()
        : String((isClient ? (rec?.MOBILE_NUMBER || rec?.MOBILE) : rec?.MOBILE) || '').trim();
    const groupIds = channel === 'wa' ? _parseGroupList(client?.WP_GROUP) : [];

    const targets = [
        { key: 'consignor', label: 'Consignor', name: cnor.NAME || order.CONSIGNOR || 'Consignor', contact: pick(cnor) },
        { key: 'consignee', label: 'Consignee', name: cnee.NAME || order.CONSIGNEE || 'Consignee', contact: pick(cnee) },
        { key: 'client',    label: 'Client',    name: client.B2B_NAME || client.NAME || order.CODE || 'Client', contact: pick(client, true) },
        ...(channel === 'wa' ? [{ key: 'groups', label: 'Groups', name: client.B2B_NAME || client.NAME || order.CODE || 'Client Groups', contact: groupIds.join(','), display: groupIds.length ? `${groupIds.length} group(s)` : '' }] : []),
    ];
    if (!targets.some(t => t.contact)) {
        showNotification(
            channel === 'mail'
                ? 'No email address on file for consignor, consignee, or client.'
                : 'No mobile number or group on file for consignor, consignee, or client.',
            'error'
        );
        return;
    }

    document.getElementById('shipmentNotifyModal')?.remove();
    const hasParties = Boolean(targets[0].contact || targets[1].contact);
    const modal = document.createElement('div');
    modal.id = 'shipmentNotifyModal';
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4';
    const isWa = channel === 'wa';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div class="px-4 py-3 border-b border-slate-100 bg-slate-50">
          <div class="text-sm font-extrabold text-slate-900">${title}</div>
          <div class="text-[11px] text-slate-500">Choose ${isWa ? 'WhatsApp' : 'Email'} recipients</div>
        </div>
        <div class="p-4 space-y-3">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">NOTIFY (${isWa ? 'WHATSAPP' : 'EMAIL'})</div>
          <div class="space-y-2">
            ${targets.map((t, idx) => {
                const disabled = !t.contact;
                const checked = !disabled && (idx < 2 ? true : (idx === 2 ? !hasParties : (!hasParties && !targets[2].contact)));
                return `
                  <label class="flex items-center gap-3 px-3 py-2.5 rounded-xl border text-xs ${disabled ? 'opacity-45 cursor-not-allowed bg-slate-50 border-slate-200' : 'cursor-pointer bg-slate-50 border-slate-200 hover:border-indigo-300'}">
                    <input type="checkbox" class="snm-chk rounded" data-contact="${t.contact.replace(/"/g, '&quot;')}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-slate-800">${t.label}</span>
                        <span class="text-[11px] font-semibold ${t.contact ? (isWa ? 'text-emerald-600' : 'text-indigo-600') : 'text-slate-400'}">${t.display || t.contact || 'Not on file'}</span>
                      </div>
                      ${t.name && t.name !== t.label ? `<div class="text-[11px] text-slate-500 truncate">${t.name}</div>` : ''}
                    </div>
                  </label>
                `;
            }).join('')}
          </div>
          <div class="flex gap-2 pt-2">
            <button type="button" id="snmCancelBtn" class="flex-1 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="button" id="snmSendBtn" class="flex-1 py-2 rounded-lg text-xs font-bold text-white ${isWa ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-indigo-600 hover:bg-indigo-700'}">Send</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#snmCancelBtn').onclick = close;
    modal.querySelector('#snmSendBtn').onclick = async () => {
        const picked = [...modal.querySelectorAll('.snm-chk:checked')]
            .flatMap(el => String(el.dataset.contact || '').split(',').map(x => x.trim()).filter(Boolean));
        const unique = [...new Set(picked)];
        if (!unique.length) {
            showNotification(`Select at least one ${isWa ? 'WhatsApp' : 'email'} recipient.`, 'error');
            return;
        }
        const btn = modal.querySelector('#snmSendBtn');
        btn.disabled = true;
        btn.textContent = 'Sending...';
        try {
            await onConfirm(unique.join(','));
            close();
        } finally {
            if (document.body.contains(modal)) {
                btn.disabled = false;
                btn.textContent = 'Send';
            }
        }
    };
}

// --- WHATSAPP HELPERS ---
async function _waOrder(payload) {
    const order = allOrders.find(o => o.REFERENCE === payload.reference)
        || (_getSelectedOrder ? _getSelectedOrder() : null);
    if (!order) return;
    const label = order.AWB_NUMBER || order.REFERENCE;
    const tplTitle = payload.template === 'SHIPMENT_TRACKING' ? 'WhatsApp Tracking'
        : payload.template === 'SHIPMENT_UPLOADS' ? 'WhatsApp Uploads'
        : 'WhatsApp Shipment';
    _openShipmentNotifyModal('wa', `${tplTitle} · ${label}`, order, async (toCsv) => {
        try {
            const res = await callApi('/api/waOrder', { ...payload, to: toCsv });
            showNotification(`✅ WhatsApp sent to ${res.sent_to?.join(', ')}`, 'success');
        } catch (e) {
            showNotification(`❌ ${e.message}`, 'error');
        }
    });
}

function _getWaMobiles(order) {
    const cnor = b2b2cDataMap.get(order.CONSIGNOR) || {};
    const cnee = b2b2cDataMap.get(order.CONSIGNEE) || {};
    return [cnor.MOBILE, cnee.MOBILE].filter(Boolean).join(',');
}

async function waSelectedShipment() {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    await _waOrder({ reference: order.REFERENCE, to: _getWaMobiles(order), template: 'SHIPMENT_DETAIL', audience: 'b2b' });
}

async function waSelectedShipmentTracking() {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    const result    = window._lastTrackingResult || {};
    const s         = result.shipment  || {};
    const movements = result.movements || [];
    const sc        = _stateConfig[s.state] || _stateConfig.intransit;

    const trackMovs  = movements.filter(m => String(m.move_type || m.MOVE_TYPE || 'TRACK').toUpperCase() === 'TRACK');
    const systemMovs = movements.filter(m => String(m.move_type || m.MOVE_TYPE || '').toUpperCase() === 'SYSTEM');

    const getRN = m => Number(m.row_number ?? m.ROW_NUMBER ?? 0);

    // Both TRACK and SYSTEM sorted descending by ROW_NUMBER (max row on top down to 1)
    trackMovs.sort((a, b) => getRN(b) - getRN(a));
    systemMovs.sort((a, b) => getRN(b) - getRN(a));

    let movText = '';
    if (trackMovs.length) {
        movText += '📍 *COURIER TRACKING SCANS*\n';
        movText += trackMovs.map(m => {
            const rn = getRN(m);
            const badge = rn > 0 ? `#${rn} ` : '';
            return `  ${badge}${[m.date, m.time].filter(Boolean).join(' ')} | ${m.location || ''} | ${m.activity || ''}`;
        }).join('\n');
    }
    if (systemMovs.length) {
        if (movText) movText += '\n\n';
        movText += '⚙️ *SYSTEM & BOOKING EVENTS*\n';
        movText += systemMovs.map(m => {
            const rn = getRN(m);
            const badge = rn > 0 ? `SYS #${rn} ` : '';
            return `  ${badge}${[m.date, m.time].filter(Boolean).join(' ')} | ${m.location || ''} | ${m.activity || ''}`;
        }).join('\n');
    }
    if (!movText) movText = 'No history';

    await _waOrder({
        reference: order.REFERENCE,
        to: _getWaMobiles(order),
        template: 'SHIPMENT_TRACKING',
        audience: 'b2b',
        template_vars: {
            status:      sc.label + (s.status_raw ? ` — ${s.status_raw}` : ''),
            origin_line: s.carrier_origin      ? `Origin: ${s.carrier_origin}\n`      : '',
            dest_line:   s.carrier_destination ? `Dest: ${s.carrier_destination}\n`   : '',
            movements:   movText,
        },
    });
}

async function waSelectedShipmentUploads() {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    const uploads     = uploadsDataMap.get(order.REFERENCE) || [];
    const uploadTypes = [...new Set(uploads.map(u => u.UPLOAD_TYPE).filter(Boolean))].join(', ') || 'None';
    const fileUrls    = uploads
        .filter(u => u.FILE_URL)
        .map(u => ({ url: u.FILE_URL, caption: `${u.UPLOAD_TYPE} — ${order.AWB_NUMBER || order.REFERENCE}`, filename: u.FILE_URL.split('/').pop() }));
    await _waOrder({
        reference: order.REFERENCE,
        to: _getWaMobiles(order),
        template: 'SHIPMENT_UPLOADS',
        audience: 'b2b',
        template_vars: { upload_types: uploadTypes },
        file_urls: fileUrls,
    });
}

// Doc center per-doc WA — sends shipment detail + file
async function waSelectedShipmentLabel()      { await _waSelectedShipmentDoc('Label'); }
async function waSelectedShipmentReceipt()    { await _waSelectedShipmentDoc('Receipt'); }
async function waSelectedShipmentPOD()        { await _waSelectedShipmentDoc('POD'); }
async function waSelectedShipmentOfficeCopy() { await _waSelectedShipmentDoc('OfficeCopy'); }
async function waSelectedShipmentDocsAndBox() { await _waSelectedShipmentDoc('DocsAndBox'); }

async function _waSelectedShipmentDoc(docType) {
    const order = allOrders.find(o => o.REFERENCE === currentSelectedRef);
    if (!order) return;
    
    // Map doc-center label to actual UPLOAD_TYPE in database
    const typeMap = {
        'Receipt':     'Reciept',  // backend typo
        'POD':         'POD',
        'Label':       null,       // no upload type exists
        'OfficeCopy':  null,       // no upload type exists
        'DocsAndBox':  null        // no upload type exists
    };
    
    const uploadType = typeMap[docType];
    const uploads    = uploadsDataMap.get(order.REFERENCE) || [];
    const relevant   = uploadType ? uploads.filter(u => u.UPLOAD_TYPE === uploadType && u.FILE_URL) : [];
    const fileUrls   = relevant.map(u => ({
        url:      u.FILE_URL,
        caption:  `${docType} — ${order.AWB_NUMBER || order.REFERENCE}`,
        filename: u.FILE_URL.split('/').pop(),
    }));
    
    await _waOrder({
        reference: order.REFERENCE,
        to: _getWaMobiles(order),
        template: 'SHIPMENT_DETAIL',
        audience: 'b2b',
        file_urls: fileUrls,  // empty array if no uploads exist
    });
}

// --- LABEL LAYOUT TOGGLE ---
function toggleLabelLayout() {
    const newLayout = window._labelLayout === '4up-portrait' ? '2up-landscape' : '4up-portrait';
    setLabelLayout(newLayout);
}

function setLabelLayout(layout) {
    window._labelLayout = layout;
    const btn = document.getElementById('layout-toggle-btn');
    if (btn) {
        const isPortrait = layout === '4up-portrait';
        btn.classList.toggle('bg-blue-100', isPortrait);
        btn.classList.toggle('text-blue-700', isPortrait);
        btn.classList.toggle('text-gray-500', !isPortrait);
        btn.classList.toggle('hover:bg-gray-100', !isPortrait);
        btn.title = isPortrait ? '2×2 Portrait — tap for 1×2' : '1×2 Landscape — tap for 2×2';
    }
}

// --- LIVE SYNCING INDICATOR ---
function showSyncingIndicator(show) {
    const indicator = document.getElementById('liveSyncingIndicator');
    if (!indicator) return;
    if (show) {
        indicator.classList.remove('hidden');
    } else {
        indicator.classList.add('hidden');
    }
}

// Watch for appDataRefreshed to show syncing indicator briefly
let _syncIndicatorTimer = null;
window.addEventListener('appDataRefreshed', () => {
    showSyncingIndicator(true);
    clearTimeout(_syncIndicatorTimer);
    _syncIndicatorTimer = setTimeout(() => showSyncingIndicator(false), 1500);
});

// --- BOOTSTRAP ---
document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('shipmentListPane')) return; // not on Shipments.html — render functions still available
    ui = {
        statusMessage:              document.getElementById('status-message'),
        shipmentList:               document.getElementById('shipmentList'),
        shipmentListContainer:      document.getElementById('shipmentListContainer'),
        shipmentListPane:           document.getElementById('shipmentListPane'),
        shipmentDetailPane:         document.getElementById('shipmentDetailPane'),
        backToListBtn:              document.getElementById('backToListBtn'),
        searchShipments:            document.getElementById('searchShipments'),
        clearSearchBtn:             document.getElementById('clearSearchBtn'),
        filterToggleBtn:            document.getElementById('filterToggleBtn'),
        filterModal:                document.getElementById('filterModal'),
        filterStartDate:            document.getElementById('filter-start-date'),
        filterEndDate:              document.getElementById('filter-end-date'),
        filterBranch:               document.getElementById('filter-branch'),
        filterCode:                 document.getElementById('filter-code'),
        filterCarrier:              document.getElementById('filter-carrier'),
        resetFiltersBtn:            document.getElementById('reset-filters'),
        applyFiltersBtn:            document.getElementById('apply-filters'),
        detailView:                 document.getElementById('detailView'),
        emptyView:                  document.getElementById('emptyView'),
        shipmentDetailsContainer:   document.getElementById('shipmentDetailsContainer'),
        trackingStatusContainer:    document.getElementById('trackingStatusContainer'),
        consignorDetailsContainer:  document.getElementById('consignorDetailsContainer'),
        consigneeDetailsContainer:  document.getElementById('consigneeDetailsContainer'),
        productBoxDetailsContainer: document.getElementById('productBoxDetailsContainer'),
        trackingHistoryContainer:   document.getElementById('trackingHistoryContainer'),
        documentCenterContainer:    document.getElementById('documentCenterContainer'),
    };

    function _handleBackToTiles() {
        if (history.state && history.state.scope === 'shipments' && (history.state.view === 'split' || history.state.view === 'detail')) {
            history.back();
        } else {
            showTilesView();
        }
    }

    function _handleBackToList() {
        if (isMobileView()) {
            if (history.state && history.state.scope === 'shipments' && history.state.view === 'detail') {
                history.back();
            } else {
                ui.shipmentListPane.classList.remove('hidden');
                ui.shipmentDetailPane.classList.add('hidden');
            }
        }
    }

    ui.backToListBtn?.addEventListener('click', _handleBackToList);
    document.getElementById('backToTilesBtn')?.addEventListener('click', _handleBackToTiles);

    // Initial base history state & deep-link hydration
    if (!history.state || history.state.scope !== 'shipments') {
        const initialHash = (window.location.hash || '').replace(/^#/, '');
        history.replaceState({ scope: 'shipments', view: 'tiles' }, '', window.location.pathname + window.location.search);
        if (initialHash) {
            let targetTile = initialHash.replace(/-detail$/, '');
            const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
            const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
            if (targetTile === 'assign-carrier' && !isStaffPlus) targetTile = 'all';
            if (targetTile === 'assign-carrier' || document.querySelector(`.tile[data-tile="${targetTile}"]`)) {
                handleTileClick(targetTile);
            }
        }
    }

    window.addEventListener('popstate', (e) => {
        const state = e.state;
        if (!state || state.scope !== 'shipments' || state.view === 'tiles') {
            showTilesView(true);
        } else if (state.view === 'split') {
            let targetTile = state.tile;
            const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
            const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
            if (targetTile === 'assign-carrier' && !isStaffPlus) targetTile = 'all';
            if (activeTileFilter !== targetTile) {
                handleTileClick(targetTile, true);
            }
            if (isMobileView()) {
                ui.shipmentListPane.classList.remove('hidden');
                ui.shipmentDetailPane.classList.add('hidden');
            }
        } else if (state.view === 'detail') {
            let targetTile = state.tile;
            const userRole = (typeof getUser === 'function' && getUser()?.ROLE) || 'GUEST';
            const isStaffPlus   = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['STAFF'] || 10);
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= (ROLE_LEVELS['MANAGER'] || 50);
            if (targetTile === 'assign-carrier' && !isStaffPlus) targetTile = 'all';
            if (activeTileFilter !== targetTile) {
                handleTileClick(targetTile, true);
            }
            showDetailView(true);
        }
    });

    document.querySelectorAll('.tile[data-tile]').forEach(tile => {
        tile.addEventListener('click', () => handleTileClick(tile.dataset.tile));
    });

    _applyRoleVisibility();

    if (window.AppRefresh && typeof window.AppRefresh.unregister === 'function') {
        window.AppRefresh.unregister();
    }

    loadFromIndexedDB();
});

window.onShipmentStatusUpdated = function(reference, newStatus) {
    if (currentSelectedRef && String(currentSelectedRef) === String(reference)) {
        const order = allOrders.find(o => String(o.REFERENCE) === String(reference));
        if (order) _fetchAndRenderTracking(order, true);
    }
};
