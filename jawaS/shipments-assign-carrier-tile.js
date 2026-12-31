// shipments-assign-carrier-tile.js
// Assign Carrier tile logic for Shipments.html
// Namespaced IDs to avoid collisions with the shipments page
// Depends on: core/assign-carrier-api.js (updateOrder)

function initAssignCarrierTile(data) {
    if (!data) {
        data = window._lastAcData || window.appData || null;
    }
    if (!data) return;
    window._lastAcData = data;

    // --- DOM refs ---
    const form            = document.getElementById('ac-form');
    const submitButton    = document.getElementById('ac-submit-btn');
    const buttonText      = document.getElementById('ac-btn-text');
    const spinner         = document.getElementById('ac-spinner');
    const responseMessage = document.getElementById('ac-response');
    const placeholder     = document.getElementById('ac-placeholder');
    const listEl          = document.getElementById('ac-list');
    const searchInput     = document.getElementById('ac-search');
    const referenceInput  = document.getElementById('ac-reference');
    const carrierSelect   = document.getElementById('ac-carrier');
    const awbInput        = document.getElementById('ac-awb');
    const emptyView       = document.getElementById('ac-empty-view');
    const formView        = document.getElementById('ac-form-view');
    const mainPane        = document.getElementById('ac-form-pane');
    const aside           = document.getElementById('ac-list-pane');
    const backToListBtn   = document.getElementById('ac-back-to-list');
    const backToTilesBtn  = document.getElementById('ac-back-to-tiles-btn');

    // Validation error elements
    const carrierErrorEl  = document.getElementById('ac-carrier-error');
    const awbErrorEl      = document.getElementById('ac-awb-error');

    // Manual vs Calculate vs Sync (API) tabs
    const tabManual       = document.getElementById('ac-tab-manual');
    const tabCalc         = document.getElementById('ac-tab-calc');
    const tabSync         = document.getElementById('ac-tab-sync');
    const calcContainer   = document.getElementById('ac-calc-container');
    const syncContainer   = document.getElementById('ac-sync-container');
    const canSyncApi      = Boolean(window.AggregatorSync?.isManagerPlus?.());
    if (tabCalc) tabCalc.classList.toggle('hidden', !canSyncApi);
    if (tabSync) tabSync.classList.toggle('hidden', !canSyncApi);

    function _switchAcTab(mode) {
        const isCalc = mode === 'calc' && canSyncApi && calcContainer;
        const isSync = mode === 'sync' && canSyncApi && syncContainer;
        const isManual = !isCalc && !isSync;
        tabManual?.classList.toggle('active', isManual);
        tabCalc?.classList.toggle('active', isCalc);
        tabSync?.classList.toggle('active', isSync);
        form.classList.toggle('hidden', !isManual);
        calcContainer?.classList.toggle('hidden', !isCalc);
        syncContainer?.classList.toggle('hidden', !isSync);
        if (isCalc && referenceInput.value) {
            window.AggregatorSync.mountCalculator?.(calcContainer, referenceInput.value);
        }
        if (isSync && referenceInput.value) {
            window.AggregatorSync.mount(syncContainer, referenceInput.value, {
                onSuccess: (res) => {
                    if (res.carrier_code) carrierSelect.value = res.carrier_code;
                    if (res.final_awb) awbInput.value = res.final_awb;
                    _markFieldInvalid(carrierSelect, carrierErrorEl, true);
                    _markFieldInvalid(awbInput, awbErrorEl, true);
                },
            });
        }
    }

    if (!form._acTabsBound) {
        form._acTabsBound = true;
        tabManual?.addEventListener('click', () => _switchAcTab('manual'));
        tabCalc?.addEventListener('click', () => _switchAcTab('calc'));
        tabSync?.addEventListener('click', () => _switchAcTab('sync'));
    }

    // --- VALIDATION HELPERS ---
    function _showError(el, show) {
        if (!el) return;
        el.classList.toggle('hidden', !show);
    }

    function _markFieldInvalid(inputEl, errorEl, isValid) {
        if (!inputEl) return;
        inputEl.classList.toggle('border-red-400', !isValid);
        inputEl.classList.toggle('border-gray-300', isValid);
        _showError(errorEl, !isValid);
    }

    function _validateCarrier() {
        const valid = carrierSelect.value !== '';
        _markFieldInvalid(carrierSelect, carrierErrorEl, valid);
        return valid;
    }

    function _validateAwb() {
        const val = awbInput.value.trim();
        const valid = val.length > 0;
        _markFieldInvalid(awbInput, awbErrorEl, valid);
        return valid;
    }

    function _validateForm() {
        const carrierValid = _validateCarrier();
        const awbValid = _validateAwb();
        return carrierValid && awbValid;
    }

    // --- Barcode Scanner Setup ---
    const awbScanner = document.getElementById('ac-awb-scanner');
    if (awbScanner && !form._acInitialized) {
        // Handle mobile clipping by moving modal to body-level if needed
        const scanWrap = awbScanner.querySelector('.scan-wrap');
        if (scanWrap) awbScanner.parentElement.after(scanWrap);
        
        awbScanner.addEventListener('scanned', e => {
            awbInput.value = e.detail.value;
            _validateAwb();
        });
        
        awbScanner.addEventListener('scan-error', e => {
            responseMessage.textContent = e.detail.message;
            responseMessage.className   = 'mt-4 p-4 text-sm rounded-md bg-red-100 text-red-800';
            responseMessage.classList.remove('hidden');
        });
    }

    if (!form._acInitialized) {
        // --- Real-time validation on blur and input ---
        carrierSelect.addEventListener('change', _validateCarrier);
        awbInput.addEventListener('input', _validateAwb);
        awbInput.addEventListener('blur', _validateAwb);
    }

    // --- STATE ---
    let allShipments = [];
    let activeEl     = null;

    // --- Build carrier options ONLY when carrier list actually changes (prevents dropdown flicker/reset) ---
    const carrierCodes = Object.values(data.CARRIERS || {})
        .map(c => String(c?.COMPANY_CODE || '').trim())
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i)
        .sort((a, b) => a.localeCompare(b));
    const carrierSig = carrierCodes.join('|');
    if (carrierSelect.dataset.sig !== carrierSig) {
        const prevCarrierVal = carrierSelect.value;
        carrierSelect.innerHTML = '<option value="">Select a carrier</option>';
        carrierCodes.forEach(code => {
            const o = document.createElement('option');
            o.value = code;
            o.textContent = code;
            carrierSelect.appendChild(o);
        });
        carrierSelect.dataset.sig = carrierSig;
        if (prevCarrierVal && carrierCodes.includes(prevCarrierVal)) {
            carrierSelect.value = prevCarrierVal;
        }
    }

    // --- Name lookup ---
    const b2b2cData   = Object.values(data.B2B2C || {});
    const ordersData  = Object.values(data.ORDERS  || {});
    const nameLookup  = new Map(b2b2cData.map(c => [c.UID, c.NAME]));
    const processed   = ordersData.map(s => ({
        ...s,
        CONSIGNOR: nameLookup.get(s.CONSIGNOR) || s.CONSIGNOR,
        CONSIGNEE: nameLookup.get(s.CONSIGNEE) || s.CONSIGNEE,
    }));

    // --- 1. Filter: Last 30 Days (with fallback if no recent orders exist) ---
    const byDate       = (a, b) => (parseDate(b.ORDER_DATE)?.getTime() || 0) - (parseDate(a.ORDER_DATE)?.getTime() || 0);
    const cutoff       = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const within30Days = processed.filter(s => (parseDate(s.ORDER_DATE)?.getTime() || 0) >= cutoff);
    const targetPool   = within30Days.length ? within30Days : processed;

    // --- 2. Delivery check map ---
    const shipmentsObj = data.SHIPMENTS || {};
    const getShipmentState = s => {
        const ref = s.REFERENCE;
        const sh = shipmentsObj[ref] || (typeof shipmentsDataMap !== 'undefined' ? shipmentsDataMap.get(ref) : null);
        return String(sh?.state || sh?.STATE || '').toLowerCase().trim();
    };
    const isDeliveredOrLikely = s => {
        const st = getShipmentState(s);
        return st === 'delivered' || st === 'likelydelivered';
    };

    // --- 3. Prioritize: Unassigned & Pending first, followed by orders with AWB (or delivered unassigned) ---
    const isNoAwbPending = s => {
        const unassigned = !String(s.AWB_NUMBER || '').trim() || !String(s.CARRIER || '').trim();
        return unassigned && !isDeliveredOrLikely(s);
    };

    const noAwbOrders  = targetPool.filter(isNoAwbPending).sort(byDate);
    const otherOrders  = targetPool.filter(s => !isNoAwbPending(s)).sort(byDate);
    allShipments       = [...noAwbOrders, ...otherOrders];

    // --- SELECT ---
    function selectShipment(shipment, li) {
        listEl.querySelectorAll('li.selected').forEach(el => el.classList.remove('selected'));
        li.classList.add('selected');
        activeEl = li;
        form._acActiveEl = li;

        referenceInput.value = shipment.REFERENCE || '';
        const orderDateEl    = document.getElementById('ac-order-date');
        const transitDateEl  = document.getElementById('ac-transit-date');

        if (orderDateEl)   orderDateEl.value   = fmtDate(shipment.ORDER_DATE, 'input');
        if (transitDateEl) transitDateEl.value = shipment.TRANSIT_DATE && shipment.TRANSIT_DATE !== 0 ? fmtDate(shipment.TRANSIT_DATE, 'input') : '';
        carrierSelect.value = shipment.CARRIER    || '';
        awbInput.value      = shipment.AWB_NUMBER || '';

        // Clear validation state on new selection
        _markFieldInvalid(carrierSelect, carrierErrorEl, true);
        _markFieldInvalid(awbInput, awbErrorEl, true);
        responseMessage.classList.add('hidden');
        _switchAcTab('manual');

        emptyView.classList.add('hidden');
        document.getElementById('acReportView')?.classList.add('hidden');
        formView.classList.remove('hidden');
        mainPane.classList.remove('hidden');
        aside.classList.add('hidden');
        aside.classList.add('md:flex');
        if (typeof window._pushShipmentsHistoryState === 'function') {
            window._pushShipmentsHistoryState('detail', 'assign-carrier');
        }
    }

    // --- RENDER ---
    function renderList(orders) {
        listEl.innerHTML = '';
        if (!orders.length) {
            listEl.innerHTML = '<li class="text-center text-gray-500 border-none cursor-default">No shipments found.</li>';
            placeholder.classList.add('hidden');
            listEl.classList.remove('hidden');
            return;
        }
        orders.forEach(order => {
            const ref = order.REFERENCE;
            if (!ref) return;
            const li = document.createElement('li');
            const inc = (!order.CARRIER || !order.AWB_NUMBER) && !isDeliveredOrLikely(order);
            if (inc) li.classList.add('incomplete');
            li.innerHTML = [
                `<strong>${order.AWB_NUMBER || 'No AWB'}</strong>`,
                `<span class="sv-item-sub">${order.CONSIGNOR || 'Unknown'} → ${order.CONSIGNEE || 'Unknown'}</span>`,
                `<div class="sv-item-meta"><span>Ref: ${ref} | ${fmtDate(order.ORDER_DATE)}</span><span>${order.CARRIER || 'No Carrier'}</span></div>`,
            ].join('');
            li.dataset.ref = ref;
            li.addEventListener('click', () => selectShipment(order, li));
            listEl.appendChild(li);
        });
        placeholder.classList.add('hidden');
        listEl.classList.remove('hidden');

        // --- Restore selection if previous reference was open ---
        const prevRef = referenceInput?.value;
        if (prevRef) {
            const matchLi = listEl.querySelector(`li[data-ref="${prevRef}"]`);
            if (matchLi) {
                matchLi.classList.add('selected');
                activeEl = matchLi;
            }
        }
    }

    // Preserve scroll position if list was already scrolled
    const prevScrollTop = listEl ? listEl.scrollTop : 0;
    form._allShipments = allShipments;
    form._renderList = renderList;
    const currentQ = searchInput?.value?.toLowerCase()?.trim() || '';
    if (currentQ) {
        renderList(allShipments.filter(s =>
            String(s.REFERENCE  || '').toLowerCase().includes(currentQ) ||
            String(s.AWB_NUMBER || '').toLowerCase().includes(currentQ) ||
            (s.CONSIGNOR || '').toLowerCase().includes(currentQ) ||
            (s.CONSIGNEE || '').toLowerCase().includes(currentQ)
        ));
    } else {
        renderList(allShipments);
    }
    if (listEl && prevScrollTop) listEl.scrollTop = prevScrollTop;

    // --- SEARCH & NAVIGATION & SUBMIT (Only bind once) ---
    if (!form._acInitialized) {
        form._acInitialized = true;

        searchInput.addEventListener('input', () => {
            const q = searchInput.value.toLowerCase();
            const currentList = form._allShipments || [];
            const filtered = currentList.filter(s =>
                String(s.REFERENCE  || '').toLowerCase().includes(q) ||
                String(s.AWB_NUMBER || '').toLowerCase().includes(q) ||
                (s.CONSIGNOR || '').toLowerCase().includes(q) ||
                (s.CONSIGNEE || '').toLowerCase().includes(q)
            );
            (form._renderList || renderList)(filtered);
        });

        // mobile back-to-list
        backToListBtn.addEventListener('click', () => {
            if (history.state && history.state.scope === 'shipments' && history.state.view === 'detail') {
                history.back();
            } else {
                mainPane.classList.add('hidden');
                aside.classList.remove('hidden');
            }
        });

        // back-to-tiles
        backToTilesBtn.addEventListener('click', () => {
            if (history.state && history.state.scope === 'shipments' && (history.state.view === 'split' || history.state.view === 'detail')) {
                history.back();
            } else {
                document.getElementById('assignCarrierView').style.display = 'none';
                document.getElementById('tilesView').style.display = 'flex';
            }
        });

        // --- FORM SUBMIT ---
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (form._submitting) return;

            // Case 2: Manager+ with Delhivery/DTDC/BlueDart/Xpressbees and empty AWB -> Sync (API) flow
            if (
                canSyncApi &&
                awbInput.value.trim() === '' &&
                window.AggregatorSync?.isAutoSyncCarrier?.(carrierSelect.value)
            ) {
                _switchAcTab('sync');
                return;
            }

            // Run validation before submit
            if (!_validateForm()) {
                responseMessage.textContent = 'Please fix the highlighted fields before submitting.';
                responseMessage.className   = 'mt-4 p-4 text-sm rounded-md bg-red-100 text-red-800';
                responseMessage.classList.remove('hidden');
                // Focus first invalid field
                if (carrierSelect.value === '') {
                    carrierSelect.focus();
                } else {
                    awbInput.focus();
                }
                return;
            }

            form._submitting       = true;
            submitButton.disabled  = true;
            buttonText.textContent = 'Updating...';
            spinner.classList.remove('hidden');
            responseMessage.classList.add('hidden');

            const reference = referenceInput.value;
            const fields    = {};
            const fieldNames = [
                { name: 'ORDER_DATE',   el: document.getElementById('ac-order-date') },
                { name: 'TRANSIT_DATE', el: document.getElementById('ac-transit-date') },
                { name: 'CARRIER',      el: carrierSelect },
                { name: 'AWB_NUMBER',   el: awbInput },
            ];
            fieldNames.forEach(({ name, el }) => {
                if (!el || !el.value) return;
                if (name === 'ORDER_DATE' || name === 'TRANSIT_DATE') {
                    const ms = toUnix(el.value);
                    if (ms) fields[name] = ms;
                } else {
                    fields[name] = el.value;
                }
            });
            const acClient = document.getElementById('ac-opt-client')?.checked;
            const acGroups = document.getElementById('ac-opt-groups')?.checked;
            fields.notify = {
                consignor: !!document.getElementById('ac-opt-consignor')?.checked,
                consignee: !!document.getElementById('ac-opt-consignee')?.checked,
                ...(acClient || acGroups ? { client: !!acClient, groups: !!acGroups } : {}),
            };

            try {
                await updateOrder(reference, fields);
                responseMessage.textContent = 'Order updated successfully.';
                responseMessage.className   = 'mt-4 p-4 text-sm rounded-md bg-green-100 text-green-800';
                const curActiveEl = form._acActiveEl || listEl.querySelector(`li[data-ref="${reference}"]`);
                if (curActiveEl) {
                    curActiveEl.classList.add('border-green-400', 'bg-green-50');
                    setTimeout(() => curActiveEl?.classList.remove('border-green-400', 'bg-green-50'), 2000);
                }
            } catch (error) {
                responseMessage.textContent = `Error: ${error.message}`;
                responseMessage.className   = 'mt-4 p-4 text-sm rounded-md bg-red-100 text-red-800';
            } finally {
                form._submitting       = false;
                submitButton.disabled  = false;
                buttonText.textContent = 'Update Order';
                spinner.classList.add('hidden');
                responseMessage.classList.remove('hidden');
            }
        });
    }
}

// Per-order Assign Carrier popup modal (for Shipment Details across all shipment tiles)
window.openAssignCarrierModal = function(order) {
    if (!order || !order.REFERENCE) return;

    let modal = document.getElementById('acPopupModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'acPopupModal';
        modal.className = 'modal-overlay hidden';
        modal.innerHTML = `
            <div class="modal-content max-w-lg w-full space-y-4">
                <div class="flex justify-between items-center border-b border-gray-200 pb-3 gap-2">
                    <div class="toggle-group">
                        <button id="acp-tab-carrier" type="button" class="toggle-btn active">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0"/></svg>
                            <span>Manual</span>
                        </button>
                        <button id="acp-tab-calc" type="button" class="toggle-btn hidden">
                            <span>Calculate</span>
                        </button>
                        <button id="acp-tab-sync" type="button" class="toggle-btn hidden">
                            <span>Sync (API)</span>
                        </button>
                        <button id="acp-tab-global" type="button" class="toggle-btn hidden">
                            <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 21a9 9 0 100-18 9 9 0 000 18z"/><path stroke-linecap="round" stroke-linejoin="round" d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 010 18M12 3a14.5 14.5 0 000 18"/></svg>
                            <span>Assign Global</span>
                        </button>
                    </div>
                    <button id="acp-close" type="button" class="btn-close" aria-label="Close">✕</button>
                </div>
                <div id="acp-pane-carrier">
                <form id="acp-form" class="space-y-4">
                    <div class="flex flex-wrap items-center justify-evenly sm:justify-between gap-x-3 gap-y-2 border border-gray-300 p-2 rounded">
                        <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                            <input id="acp-opt-consignor" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                            <span class="text-sm text-gray-700 whitespace-nowrap">Consignor</span>
                        </label>
                        <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                            <input id="acp-opt-consignee" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                            <span class="text-sm text-gray-700 whitespace-nowrap">Consignee</span>
                        </label>
                        <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                            <input id="acp-opt-client" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                            <span class="text-sm text-gray-700 whitespace-nowrap">Client</span>
                        </label>
                        <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                            <input id="acp-opt-groups" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                            <span class="text-sm text-gray-700 whitespace-nowrap">Groups</span>
                        </label>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Reference ID</label>
                        <input type="text" id="acp-reference" readonly class="mt-1 form-input bg-gray-100 text-sm">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="text-xs font-medium text-gray-700">Carrier <span class="text-red-500">*</span></label>
                            <select id="acp-carrier" class="mt-1 form-input bg-white text-sm" required>
                                <option value="">Select a carrier</option>
                            </select>
                        </div>
                        <div>
                            <label class="text-xs font-medium text-gray-700">AWB Number</label>
                            <input type="text" id="acp-awb" class="mt-1 form-input text-sm" placeholder="AWB number (blank for API sync)">
                        </div>
                        <div>
                            <label class="text-xs font-medium text-gray-700">Order Date</label>
                            <input type="date" id="acp-order-date" class="mt-1 form-input text-sm">
                        </div>
                        <div>
                            <label class="text-xs font-medium text-gray-700">Transit Date</label>
                            <input type="date" id="acp-transit-date" class="mt-1 form-input text-sm">
                        </div>
                    </div>
                    <button type="submit" id="acp-submit-btn" class="btn w-full flex justify-center items-center disabled:opacity-45">
                        <span id="acp-btn-text">Update Order</span>
                    </button>
                </form>
                <div id="acp-response" class="hidden mt-3 p-3 text-sm rounded-md"></div>
                </div>
                <div id="acp-pane-calc" class="hidden"></div>
                <div id="acp-pane-sync" class="hidden"></div>
                <div id="acp-pane-global" class="hidden"></div>
            </div>
        `;
        document.body.appendChild(modal);

        const close = () => modal.classList.add('hidden');
        modal.querySelector('#acp-close')?.addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });

        const switchTab = (tab) => {
            const isGlob = tab === 'global';
            const isCalc = tab === 'calc' && Boolean(window.AggregatorSync?.isManagerPlus?.());
            const isSync = tab === 'sync' && Boolean(window.AggregatorSync?.isManagerPlus?.());
            const isCarrier = !isGlob && !isCalc && !isSync;
            const cTab = modal.querySelector('#acp-tab-carrier');
            const caTab = modal.querySelector('#acp-tab-calc');
            const sTab = modal.querySelector('#acp-tab-sync');
            const gTab = modal.querySelector('#acp-tab-global');
            const cPane = modal.querySelector('#acp-pane-carrier');
            const caPane = modal.querySelector('#acp-pane-calc');
            const sPane = modal.querySelector('#acp-pane-sync');
            const gPane = modal.querySelector('#acp-pane-global');
            cTab?.classList.toggle('active', isCarrier);
            if (caTab && !caTab.classList.contains('hidden')) caTab.classList.toggle('active', isCalc);
            if (sTab && !sTab.classList.contains('hidden')) sTab.classList.toggle('active', isSync);
            if (gTab && !gTab.classList.contains('hidden')) gTab.classList.toggle('active', isGlob);
            cPane?.classList.toggle('hidden', !isCarrier);
            caPane?.classList.toggle('hidden', !isCalc);
            sPane?.classList.toggle('hidden', !isSync);
            gPane?.classList.toggle('hidden', !isGlob);
            if (isCalc && modal._currentOrder?.REFERENCE && caPane) {
                window.AggregatorSync.mountCalculator?.(caPane, modal._currentOrder.REFERENCE);
            }
            if (isSync && modal._currentOrder?.REFERENCE && sPane) {
                window.AggregatorSync.mount(sPane, modal._currentOrder.REFERENCE, {
                    onSuccess: (res) => {
                        const cSel = modal.querySelector('#acp-carrier');
                        const aInp = modal.querySelector('#acp-awb');
                        if (res.carrier_code && cSel) cSel.value = res.carrier_code;
                        if (res.final_awb && aInp) aInp.value = res.final_awb;
                    },
                });
            }
        };
        modal._switchTab = switchTab;
        modal.querySelector('#acp-tab-carrier')?.addEventListener('click', () => switchTab('carrier'));
        modal.querySelector('#acp-tab-calc')?.addEventListener('click', () => switchTab('calc'));
        modal.querySelector('#acp-tab-sync')?.addEventListener('click', () => switchTab('sync'));
        modal.querySelector('#acp-tab-global')?.addEventListener('click', () => {
            switchTab('global');
            if (modal._currentOrder && typeof window.mountAssignGlobalForm === 'function') {
                window.mountAssignGlobalForm(modal.querySelector('#acp-pane-global'), modal._currentOrder, {
                    onBooked: () => setTimeout(() => modal.classList.add('hidden'), 800),
                });
            }
        });

        modal.querySelector('#acp-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = modal.querySelector('#acp-submit-btn');
            const btnText   = modal.querySelector('#acp-btn-text');
            const respEl    = modal.querySelector('#acp-response');
            const ref       = modal.querySelector('#acp-reference')?.value || '';
            const carrier   = modal.querySelector('#acp-carrier')?.value || '';
            const awb       = (modal.querySelector('#acp-awb')?.value || '').trim();
            if (
                awb === '' &&
                window.AggregatorSync?.isManagerPlus?.() &&
                window.AggregatorSync?.isAutoSyncCarrier?.(carrier)
            ) {
                modal._switchTab?.('sync');
                return;
            }
            if (!carrier || !awb) {
                respEl.textContent = 'Carrier and AWB Number are required.';
                respEl.className = 'p-3 text-sm rounded-md bg-red-100 text-red-800';
                respEl.classList.remove('hidden');
                return;
            }
            const fields = { CARRIER: carrier, AWB_NUMBER: awb };
            const od = modal.querySelector('#acp-order-date')?.value;
            const td = modal.querySelector('#acp-transit-date')?.value;
            if (od) { const ms = toUnix(od); if (ms) fields.ORDER_DATE = ms; }
            if (td) { const ms = toUnix(td); if (ms) fields.TRANSIT_DATE = ms; }
            const acpClient = !!modal.querySelector('#acp-opt-client')?.checked;
            const acpGroups = !!modal.querySelector('#acp-opt-groups')?.checked;
            fields.notify = {
                consignor: !!modal.querySelector('#acp-opt-consignor')?.checked,
                consignee: !!modal.querySelector('#acp-opt-consignee')?.checked,
                ...(acpClient || acpGroups ? { client: acpClient, groups: acpGroups } : {}),
            };

            submitBtn.disabled = true;
            btnText.textContent = 'Updating...';
            respEl.classList.add('hidden');
            try {
                await updateOrder(ref, fields);
                respEl.textContent = 'Order updated successfully.';
                respEl.className = 'p-3 text-sm rounded-md bg-green-100 text-green-800';
                respEl.classList.remove('hidden');
                setTimeout(() => modal.classList.add('hidden'), 600);
            } catch (err) {
                respEl.textContent = `Error: ${err.message}`;
                respEl.className = 'p-3 text-sm rounded-md bg-red-100 text-red-800';
                respEl.classList.remove('hidden');
            } finally {
                submitBtn.disabled = false;
                btnText.textContent = 'Update Order';
            }
        });
    }

    // Populate carrier dropdown strictly from CARRIERS data (COMPANY_CODE only)
    const carrierSel = modal.querySelector('#acp-carrier');
    const rawCarriers = window._lastAcData?.CARRIERS || window.appData?.CARRIERS;
    const codes = rawCarriers
        ? Array.from(new Set(
            Object.values(rawCarriers).map(c => String(c?.COMPANY_CODE || '').trim()).filter(Boolean)
          )).sort((a, b) => a.localeCompare(b))
        : (typeof carriersDataMap !== 'undefined'
            ? Array.from(carriersDataMap.keys()).map(k => String(k || '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b))
            : []);
    if (carrierSel) {
        carrierSel.innerHTML = '<option value="">Select a carrier</option>' + codes.map(c => `<option value="${c}">${c}</option>`).join('');
        carrierSel.value = order.CARRIER || '';
    }

    modal._currentOrder = order;
    const isGlobal = typeof window.isGlobalShipmentOrder === 'function'
        && window.isGlobalShipmentOrder(order, typeof b2b2cDataMap !== 'undefined' ? b2b2cDataMap : (window._lastAcData?.B2B2C || window.appData?.B2B2C));
    const gTabBtn = modal.querySelector('#acp-tab-global');
    if (gTabBtn) gTabBtn.classList.toggle('hidden', !isGlobal);
    const caTabBtn = modal.querySelector('#acp-tab-calc');
    if (caTabBtn) caTabBtn.classList.toggle('hidden', !Boolean(window.AggregatorSync?.isManagerPlus?.()));
    const sTabBtn = modal.querySelector('#acp-tab-sync');
    if (sTabBtn) sTabBtn.classList.toggle('hidden', !Boolean(window.AggregatorSync?.isManagerPlus?.()));
    modal._switchTab?.('carrier');

    modal.querySelector('#acp-reference').value    = order.REFERENCE || '';
    modal.querySelector('#acp-awb').value          = order.AWB_NUMBER || '';
    modal.querySelector('#acp-order-date').value   = order.ORDER_DATE ? fmtDate(order.ORDER_DATE, 'input') : '';
    modal.querySelector('#acp-transit-date').value = (order.TRANSIT_DATE && order.TRANSIT_DATE !== 0) ? fmtDate(order.TRANSIT_DATE, 'input') : '';
    modal.querySelector('#acp-response')?.classList.add('hidden');
    modal.classList.remove('hidden');
};
