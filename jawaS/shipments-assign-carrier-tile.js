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
            fields.notify = {
                consignor: !!document.getElementById('ac-opt-consignor')?.checked,
                consignee: !!document.getElementById('ac-opt-consignee')?.checked,
                client:    document.getElementById('ac-opt-client') ? !!document.getElementById('ac-opt-client').checked : true,
                groups:    document.getElementById('ac-opt-groups') ? !!document.getElementById('ac-opt-groups').checked : true,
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
