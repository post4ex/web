// orders.js — Orders page controller (mirrors vault.js / admin.js pattern)

const OrdersPage = (() => {

    let _activeTile = null;
    let _selectedEditRef = null;
    const _isMobile = () => window.innerWidth < 768;

    function _mountBookOrderView(targetParent) {
        const view = document.getElementById('pickupBookOrderView');
        const anchor = document.getElementById('pickupBookOrderAnchor');
        if (!view || !anchor) return;
        if (targetParent) {
            if (view.parentElement !== targetParent) targetParent.appendChild(view);
            view.classList.remove('overflow-y-auto', 'p-1');
        } else {
            if (view.parentElement !== anchor.parentElement) anchor.after(view);
            view.classList.add('overflow-y-auto', 'p-1');
        }
    }

    function _fmtOrderDate(val) {
        if (!val) return '';
        const d = new Date(Number(val) || val);
        return isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    function _renderEditOrderList(query = '') {
        const listEl = document.getElementById('ordersList');
        const msgEl = document.getElementById('ordersListMsg');
        if (!listEl || !msgEl) return;

        const orders = typeof window.pickupGetOrders === 'function' ? window.pickupGetOrders() : [];
        const b2b2c = typeof window.pickupGetB2B2C === 'function' ? window.pickupGetB2B2C() : {};
        const q = String(query || '').trim().toLowerCase();

        const getContactName = (code) => {
            if (!code) return 'Unknown';
            return b2b2c[code]?.NAME || code;
        };

        const filtered = orders
            .filter(o => {
                if (!o || !o.REFERENCE) return false;
                if (!q) return true;
                const cnor = getContactName(o.CONSIGNOR);
                const cnee = getContactName(o.CONSIGNEE);
                return [o.REFERENCE, o.AWB_NUMBER, o.CODE, o.DEST_CITY, cnor, cnee]
                    .some(v => String(v || '').toLowerCase().includes(q));
            })
            .sort((a, b) => Number(b.ORDER_DATE || 0) - Number(a.ORDER_DATE || 0));

        listEl.innerHTML = '';
        if (!filtered.length) {
            msgEl.textContent = orders.length ? 'No matching orders.' : 'Loading orders…';
            msgEl.classList.remove('hidden');
            return;
        }
        msgEl.classList.add('hidden');

        filtered.forEach(o => {
            const ref = o.REFERENCE;
            const cnor = getContactName(o.CONSIGNOR);
            const cnee = getContactName(o.CONSIGNEE);
            const li = document.createElement('li');
            li.dataset.ref = ref;
            if (String(ref) === String(_selectedEditRef)) li.classList.add('selected');
            li.innerHTML = `
                <strong>${o.AWB_NUMBER || 'No AWB'}</strong>
                <span class="block text-xs text-gray-600 truncate mt-0.5">${cnor} &rarr; ${cnee}</span>
                <div class="flex justify-between items-center text-[11px] text-gray-400 mt-1">
                    <span>Ref: ${ref} | ${_fmtOrderDate(o.ORDER_DATE)}</span>
                    <span>${o.CODE || ''}</span>
                </div>
            `;
            li.addEventListener('click', () => {
                _selectedEditRef = ref;
                listEl.querySelectorAll('li').forEach(el => el.classList.toggle('selected', el === li));
                const detailView = document.getElementById('ordersDetailView');
                const bookView = document.getElementById('pickupBookOrderView');
                _mountBookOrderView(detailView);
                bookView?.classList.remove('hidden');
                showDetail(true);
                document.getElementById('ordersListPane').style.display = 'none';
                document.getElementById('ordersDetailPane').style.display = 'block';
                if (_isMobile() && _activeTile) _pushHistoryState('detail', _activeTile);
                if (typeof window.pickupPrefillEditOrder === 'function') window.pickupPrefillEditOrder(ref);
            });
            listEl.appendChild(li);
        });
    }

    function _userLevel() { return ROLE_LEVELS[getUser().ROLE] || 0; }
    function _can(role)   { return _userLevel() >= (ROLE_LEVELS[role] || 0); }

    const TILE_MIN_ROLE = {
        'pickup-request': 'CLIENT',
        'book-order':     'CLIENT',
        'book-global':    'CLIENT',
        'edit-order':     'CLIENT',
        'assign-carrier': 'STAFF',
    };

    const TILE_LABELS = {
        'pickup-request': 'Pickup Request',
        'book-order':     'Book Order',
        'book-global':    'Book Global',
        'edit-order':     'Edit Order',
        'assign-carrier': 'Assign Carrier',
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
        document.getElementById('tilesView').style.display = 'flex';
        document.getElementById('splitView').classList.remove('active');
        _mountBookOrderView(null);
        document.getElementById('pickupBookOrderView')?.classList.add('hidden');
        document.getElementById('pickupBookIntlView')?.classList.add('hidden');
        document.getElementById('ordersDetailPane').style.display = 'none';
        document.getElementById('ordersListPane').style.display = 'flex';
        _activeTile = null;
        _selectedEditRef = null;

        if (!fromHistory) {
            try {
                if (history.state && history.state.scope === 'orders' && history.state.view !== 'tiles') {
                    history.replaceState({ scope: 'orders', view: 'tiles' }, '', window.location.pathname + window.location.search);
                }
            } catch (_) {}
        }
    }

    function _showSplit(title) {
        document.getElementById('tilesView').style.display = 'none';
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

    // ── RBAC tile hiding ──────────────────────────────────────────────────────
    function _hideTilesByRole() {
        document.querySelectorAll('[data-tile]').forEach(tile => {
            const minRole = TILE_MIN_ROLE[tile.dataset.tile];
            if (minRole && !_can(minRole)) tile.classList.add('hidden');
        });
    }

    // ── Tile activation ───────────────────────────────────────────────────────
    async function _activateTile(name, fromHistory = false) {
        const minRole = TILE_MIN_ROLE[name];
        if (minRole && !_can(minRole)) return;
        _activeTile = name;
        if (name === 'book-order') {
            document.getElementById('tilesView').style.display = 'none';
            document.getElementById('splitView').classList.remove('active');
            _mountBookOrderView(null);
            document.getElementById('pickupBookIntlView')?.classList.add('hidden');
            document.getElementById('pickupBookOrderView')?.classList.remove('hidden');
            if (!fromHistory) {
                _pushHistoryState('split', name);
            }
            if (typeof window.pickupSetEditUiMode === 'function') window.pickupSetEditUiMode(false);
            if (typeof window.pickupResetBookForm === 'function') window.pickupResetBookForm();
            return;
        }
        if (name === 'book-global') {
            document.getElementById('tilesView').style.display = 'none';
            document.getElementById('splitView').classList.remove('active');
            _mountBookOrderView(null);
            document.getElementById('pickupBookOrderView')?.classList.add('hidden');
            document.getElementById('pickupBookIntlView')?.classList.remove('hidden');
            if (!fromHistory) {
                _pushHistoryState('split', name);
            }
            if (typeof window.pickupIntlResetForm === 'function') window.pickupIntlResetForm();
            return;
        }
        document.getElementById('pickupBookIntlView')?.classList.add('hidden');
        if (name === 'edit-order') {
            _selectedEditRef = null;
            _mountBookOrderView(null);
            document.getElementById('pickupBookOrderView')?.classList.add('hidden');
            _showSplit(TILE_LABELS[name] || name);
            if (!fromHistory) {
                _pushHistoryState('split', name);
            }
            document.getElementById('ordersAddBtn').classList.add('hidden');
            const emptyMsg = document.querySelector('#ordersDetailEmpty p');
            if (emptyMsg) emptyMsg.textContent = 'Select an order to edit.';
            if (typeof window.pickupSetEditUiMode === 'function') window.pickupSetEditUiMode(true);
            if (typeof window.pickupResetBookForm === 'function') window.pickupResetBookForm();
            _renderEditOrderList('');
            return;
        }
        _mountBookOrderView(null);
        document.getElementById('pickupBookOrderView')?.classList.add('hidden');
        _showSplit(TILE_LABELS[name] || name);
        if (!fromHistory) {
            _pushHistoryState('split', name);
        }
        document.getElementById('ordersAddBtn').classList.add('hidden');
        document.getElementById('ordersListMsg').textContent = 'Coming soon.';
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
        document.getElementById('pickupBookOrderBackBtn')?.addEventListener('click', _handleBackToTiles);
        document.getElementById('backToListBtn')?.addEventListener('click', _handleBackToList);

        document.getElementById('ordersSearch')?.addEventListener('input', (e) => {
            if (_activeTile === 'edit-order') {
                _renderEditOrderList(e.target.value);
            }
        });

        window.pickupOnEditDone = (reason) => {
            if (_activeTile !== 'edit-order') return;
            _selectedEditRef = null;
            _mountBookOrderView(null);
            document.getElementById('pickupBookOrderView')?.classList.add('hidden');
            showDetail(false);
            document.getElementById('ordersListPane').style.display = 'flex';
            document.getElementById('ordersDetailPane').style.display = _isMobile() ? 'none' : 'block';
            _renderEditOrderList(document.getElementById('ordersSearch')?.value || '');
        };

        window.addEventListener('appDataLoaded', () => {
            if (_activeTile === 'edit-order') {
                _renderEditOrderList(document.getElementById('ordersSearch')?.value || '');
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

    return { showDetail, showDetailPane, showListPane, can: _can, activeTile: () => _activeTile };
})();

window.OrdersPage = OrdersPage;
