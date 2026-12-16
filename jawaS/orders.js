// orders.js — Booking page controller (mirrors vault.js / admin.js pattern)

const OrdersPage = (() => {

    let _activeTile = null;
    const _isMobile = () => window.innerWidth < 768;

    // Assign Carrier shares Shipments.html's view + tile controller
    let _acData = null;
    let _acDataPromise = null;

    function _userLevel() { return ROLE_LEVELS[getUser().ROLE] || 0; }
    function _can(role)   { return _userLevel() >= (ROLE_LEVELS[role] || 0); }

    const TILE_MIN_ROLE = {
        'pickup-request': 'CLIENT',
        'book-order':     'CLIENT',
        'book-global':    'CLIENT',
        'edit-order':     'STAFF',
        'assign-carrier': 'STAFF',
        'assign-global':  'STAFF',
    };

    const TILE_LABELS = {
        'pickup-request': 'Request Pickup',
        'book-order':     'Book Order',
        'book-global':    'Book Global',
        'edit-order':     'Edit Order',
        'assign-carrier': 'Assign Carrier',
        'assign-global':  'Assign Global',
    };

    const TILE_ROUTES = {
        'book-order':  'BookOrder.html',
        'book-global': 'BookIntl.html',
        'edit-order':  'EditOrder.html',
    };

    // ── History API & State Management ──────────────────────────────────────
    function _pushHistoryState(view, tile) {
        try {
            const current = history.state;
            if (current && current.scope === 'orders' && current.view === view && current.tile === tile) {
                return;
            }
            const hash = view === 'detail' ? `#${tile || ''}-detail` : (view === 'split' ? `#${tile || ''}` : '');
            const url = hash ? `${window.location.pathname}${window.location.search}${hash}` : `${window.location.pathname}${window.location.search}`;
            history.pushState({ scope: 'orders', view, tile }, '', url);
        } catch (e) {
            console.warn('[Orders] pushState notice:', e);
        }
    }

    // ── View switching ────────────────────────────────────────────────────────
    function _showTiles(fromHistory = false) {
        document.body.classList.remove('ac-open');
        window.scrollTo(0, 0);
        document.getElementById('tilesView').style.display = 'flex';
        document.getElementById('splitView').classList.remove('active');
        document.getElementById('assignCarrierView').style.display = 'none';
        const agView = document.getElementById('assignGlobalView');
        if (agView) agView.style.display = 'none';
        document.getElementById('ordersDetailPane').style.display = 'none';
        document.getElementById('ordersListPane').style.display = 'flex';
        _activeTile = null;

        if (!fromHistory) {
            try {
                if (history.state && history.state.scope === 'orders' && history.state.view !== 'tiles') {
                    history.replaceState({ scope: 'orders', view: 'tiles' }, '', window.location.pathname + window.location.search);
                }
            } catch (_) {}
        }
    }

    function _showSplit(title) {
        document.body.classList.remove('ac-open');
        window.scrollTo(0, 0);
        document.getElementById('tilesView').style.display = 'none';
        document.getElementById('assignCarrierView').style.display = 'none';
        document.getElementById('splitView').classList.add('active');
        document.getElementById('splitTitle').textContent = title;
        showDetail(false);
        document.getElementById('ordersList').innerHTML = '';
        document.getElementById('ordersListMsg').textContent = 'Loading…';
        document.getElementById('ordersSearch').value = '';
        document.getElementById('ordersListPane').style.display = 'flex';
        document.getElementById('ordersDetailPane').style.display = _isMobile() ? 'none' : 'block';
    }

    function showListPane() {
        document.getElementById('ordersListPane').style.display = 'flex';
        document.getElementById('ordersDetailPane').style.display = 'none';
    }

    function showDetailPane(fromHistory = false) {
        if (_isMobile()) {
            document.getElementById('ordersListPane').style.display = 'none';
            document.getElementById('ordersDetailPane').style.display = 'block';
            if (!fromHistory && _activeTile) {
                _pushHistoryState('detail', _activeTile);
            }
        } else {
            document.getElementById('ordersListPane').style.display = 'flex';
            document.getElementById('ordersDetailPane').style.display = 'block';
        }
    }

    function showDetail(show) {
        document.getElementById('ordersDetailEmpty').classList.toggle('hidden', show);
        document.getElementById('ordersDetailView').classList.toggle('hidden', !show);
    }

    // ── Assign Carrier (shared Shipments.html view + jawaS/shipments-assign-carrier-tile.js) ──
    function _pushAssignCarrierState(view, tile) {
        try {
            const current = history.state;
            if (current && current.scope === 'shipments' && current.view === view && current.tile === tile) return;
            const hash = view === 'detail' ? `#${tile || ''}-detail` : (view === 'split' ? `#${tile || ''}` : '');
            history.pushState(
                { scope: 'shipments', view, tile },
                '',
                `${window.location.pathname}${window.location.search}${hash}`
            );
        } catch (e) {
            console.warn('[Orders] assign-carrier pushState notice:', e);
        }
    }
    // The shared tile controller pushes detail history through this hook.
    window._pushShipmentsHistoryState = _pushAssignCarrierState;

    function _showAssignCarrierView() {
        document.getElementById('tilesView').style.display = 'none';
        document.getElementById('splitView').classList.remove('active');
        // Let the page scroll like Shipments.html does for this view.
        document.body.classList.add('ac-open');
        const acView = document.getElementById('assignCarrierView');
        if (acView) acView.style.display = 'flex';
    }

    function _resetAcPanes() {
        const listPane = document.getElementById('ac-list-pane');
        const formPane = document.getElementById('ac-form-pane');
        if (!listPane || !formPane) return;
        listPane.classList.remove('hidden');
        if (_isMobile()) formPane.classList.add('hidden');
        else formPane.classList.remove('hidden');
    }

    // shipments-reports.js reads these as globals; expose the same shape Shipments.html uses
    function _publishAcReportData(data) {
        if (!data) return;
        window.allOrders = Object.values(data.ORDERS || {});
        window.shipmentsDataMap = new Map(
            Object.values(data.SHIPMENTS || {})
                .filter(s => s && s.REFERENCE)
                .map(s => [s.REFERENCE, s])
        );
        const uploads = new Map();
        Object.values(data.UPLOADS || {}).forEach(u => {
            const r = u && u.REFERENCE;
            if (!r) return;
            if (!uploads.has(r)) uploads.set(r, []);
            uploads.get(r).push(u);
        });
        window.uploadsDataMap = uploads;
    }

    async function _waitForAppDB() {
        if (window.appDB && window.appDB.db) return;
        await new Promise(resolve => {
            window.addEventListener('indexedDBReady', resolve, { once: true });
            setTimeout(resolve, 5000);
        });
    }

    async function _initAssignCarrier() {
        try {
            let data = _acData;
            if (!data) {
                await _waitForAppDB();
                _acDataPromise = _acDataPromise || getAppData();
                data = await _acDataPromise;
                _acDataPromise = null;
            }
            if (!data) return;
            _acData = data;
            window._acData = data;
            window._lastAcData = data;
            _publishAcReportData(data);
            if (typeof initAssignCarrierTile === 'function') initAssignCarrierTile(data);
        } catch (err) {
            _acDataPromise = null;
            console.error('[Orders] Assign Carrier init failed:', err);
        }
    }

    async function _openAssignCarrier(fromHistory = false) {
        _activeTile = 'assign-carrier';
        _showAssignCarrierView();
        if (!fromHistory) _pushAssignCarrierState('split', 'assign-carrier');
        window.ShipmentsReports?.hideReportView?.();
        window.ShipmentsReports?.syncTileButton?.('assign-carrier');
        _resetAcPanes();
        document.getElementById('ac-empty-view')?.classList.remove('hidden');
        document.getElementById('ac-form-view')?.classList.add('hidden');
        document.getElementById('acReportView')?.classList.add('hidden');
        await _initAssignCarrier();
    }

    function _showAssignGlobalView() {
        document.body.classList.add('ac-open');
        document.getElementById('tilesView').style.display = 'none';
        document.getElementById('splitView').classList.remove('active');
        document.getElementById('assignCarrierView').style.display = 'none';
        const agView = document.getElementById('assignGlobalView');
        if (agView) agView.style.display = 'flex';
    }

    async function _openAssignGlobal(fromHistory = false) {
        _activeTile = 'assign-global';
        _showAssignGlobalView();
        if (!fromHistory) _pushHistoryState('split', 'assign-global');
        const listPane = document.getElementById('ag-list-pane');
        const formPane = document.getElementById('ag-form-pane');
        if (listPane) listPane.classList.remove('hidden');
        if (formPane) formPane.classList.toggle('hidden', _isMobile());
        document.getElementById('ag-empty-view')?.classList.remove('hidden');
        document.getElementById('ag-form-view')?.classList.add('hidden');
        if (!_acData) {
            await _waitForAppDB();
            _acDataPromise = _acDataPromise || getAppData();
            _acData = await _acDataPromise;
            _acDataPromise = null;
        }
        if (_acData && typeof initAssignGlobalTile === 'function') initAssignGlobalTile(_acData);
    }

    // ── RBAC tile hiding ──────────────────────────────────────────────────────
    function _hideTilesByRole() {
        document.querySelectorAll('[data-tile]').forEach(tile => {
            const minRole = TILE_MIN_ROLE[tile.dataset.tile];
            if (minRole && !_can(minRole)) tile.classList.add('hidden');
        });
    }

    // ── Tile activation ───────────────────────────────────────────────────────
    function _syncPickupNewBtn() {
        const btn = document.getElementById('pickupNewBtn');
        if (!btn) return;
        btn.classList.toggle('hidden', _activeTile !== 'pickup-request');
    }

    function _initPickupNewButton() {
        document.getElementById('pickupNewBtn')?.addEventListener('click', () => {
            const detailView = document.getElementById('ordersDetailView');
            detailView.innerHTML = `
                <div class="detail-card">
                    <div class="detail-card-header text-sm font-semibold text-gray-700">New Pickup Request</div>
                    <div class="detail-card-body text-sm text-gray-500">Pickup request form will be built here.</div>
                </div>`;
            showDetail(true);
            showDetailPane();
        });
    }

    async function _activateTile(name, fromHistory = false) {
        const minRole = TILE_MIN_ROLE[name];
        if (minRole && !_can(minRole)) return;
        if (TILE_ROUTES[name]) {
            window.location.href = TILE_ROUTES[name];
            return;
        }
        if (name === 'reports') {
            if (window.ShipmentsReports?.openReportModal) {
                window.ShipmentsReports.openReportModal('all', { showTileSelector: true });
            }
            return;
        }
        if (name === 'assign-carrier') {
            await _openAssignCarrier(fromHistory);
            return;
        }
        if (name === 'assign-global') {
            await _openAssignGlobal(fromHistory);
            return;
        }
        _activeTile = name;
        _showSplit(TILE_LABELS[name] || name);
        if (!fromHistory) {
            _pushHistoryState('split', name);
        }
        document.getElementById('ordersAddBtn').classList.add('hidden');
        document.getElementById('ordersListMsg').textContent = name === 'pickup-request' ? 'No pickup requests yet.' : 'Coming soon.';
        _syncPickupNewBtn();
    }

    function _init() {
        _hideTilesByRole();
        document.querySelectorAll('[data-tile]').forEach(tile =>
            tile.addEventListener('click', () => _activateTile(tile.dataset.tile))
        );

        function _handleBackToTiles() {
            if (history.state && history.state.scope === 'orders' && (history.state.view === 'split' || history.state.view === 'detail')) {
                history.back();
            } else {
                _showTiles();
            }
        }

        function _handleBackToList() {
            if (_isMobile()) {
                if (history.state && history.state.scope === 'orders' && history.state.view === 'detail') {
                    history.back();
                } else {
                    showListPane();
                }
            }
        }

        document.getElementById('backToTilesBtn')?.addEventListener('click', _handleBackToTiles);
        _initPickupNewButton();
        document.getElementById('backToListBtn')?.addEventListener('click', _handleBackToList);

        // Keep the Assign Carrier list in sync with live data (same as Shipments.html)
        window.addEventListener('appDataRefreshed', (e) => {
            const data = e?.detail?.data;
            if (!data) return;
            _acData = data;
            window._acData = data;
            window._lastAcData = data;
            _publishAcReportData(data);
            const acView = document.getElementById('assignCarrierView');
            if (acView && acView.style.display !== 'none' && typeof initAssignCarrierTile === 'function') {
                try { initAssignCarrierTile(data); }
                catch (err) { console.error('[Orders] Assign Carrier refresh failed:', err); }
            }
            const agView = document.getElementById('assignGlobalView');
            if (agView && agView.style.display !== 'none' && typeof initAssignGlobalTile === 'function') {
                try { initAssignGlobalTile(data); }
                catch (err) { console.error('[Orders] Assign Global refresh failed:', err); }
            }
        });

        // Initial base history state & deep-link hydration
        if (!history.state || history.state.scope !== 'orders') {
            const initialHash = (window.location.hash || '').replace(/^#/, '');
            history.replaceState({ scope: 'orders', view: 'tiles' }, '', window.location.pathname + window.location.search);
            if (initialHash) {
                const targetTile = initialHash.replace(/-detail$/, '');
                if (document.querySelector(`.tile[data-tile="${targetTile}"]`)) {
                    _activateTile(targetTile);
                }
            }
        }

        window.addEventListener('popstate', (e) => {
            const state = e.state;
            if (state && state.scope === 'shipments') {
                if (state.view === 'detail') {
                    _activeTile = 'assign-carrier';
                    _showAssignCarrierView();
                    if (_isMobile()) {
                        document.getElementById('ac-list-pane')?.classList.add('hidden');
                        document.getElementById('ac-form-pane')?.classList.remove('hidden');
                    }
                } else if (state.view === 'split') {
                    _activeTile = 'assign-carrier';
                    _showAssignCarrierView();
                    _resetAcPanes();
                } else {
                    _showTiles(true);
                }
                return;
            }
            if (!state || state.scope !== 'orders' || state.view === 'tiles') {
                _showTiles(true);
            } else if (state.view === 'split') {
                if (_activeTile !== state.tile) {
                    _activateTile(state.tile, true);
                }
                showListPane();
            } else if (state.view === 'detail') {
                if (_activeTile !== state.tile) {
                    _activateTile(state.tile, true);
                }
                showDetailPane(true);
            }
        });
    }

    document.addEventListener('DOMContentLoaded', _init);

    return { showDetail, showDetailPane, showListPane, can: _can, activeTile: () => _activeTile, _showTiles: () => _showTiles() };
})();

window.OrdersPage = OrdersPage;
