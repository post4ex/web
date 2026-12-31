// ============================================================================
// jawaS/book-order.js — BookOrder.html page logic
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    if (typeof NavigationGuard !== 'undefined') {
        NavigationGuard.enable();
    }
    
    const timestampInput = document.getElementById('timestamp');
    const orderDateInput = document.getElementById('order_date');
    const senderNameInput = document.getElementById('sender_name');
    const senderDetailsDisplay = document.getElementById('senderDetailsDisplay');
    const senderAutocompleteResults = document.getElementById('sender_autocomplete_results');
    const receiverNameInput = document.getElementById('receiver_name');
    const receiverDetailsDisplay = document.getElementById('receiverDetailsDisplay');
    const receiverAutocompleteResults = document.getElementById('receiver_autocomplete_results');
    const originPincodeInput = document.getElementById('origin_pincode');
    const destPincodeInput = document.getElementById('dest_pincode');
    const actualWeightInput = document.getElementById('actual_weight');
    const lengthInput = document.getElementById('length');
    const breadthInput = document.getElementById('breadth');
    const heightInput = document.getElementById('height');
    const multiboxTableBody = document.getElementById('multiboxTableBody');
    const clearMultiboxButton = document.getElementById('clearMultiboxButton');
    const multiboxErrorMessage = document.getElementById('multiboxErrorMessage');
    const modeChangeMessage = document.getElementById('modeChangeMessage');
    const productTableBody = document.getElementById('productTableBody');
    const productNameInput = document.getElementById('product_name');
    const productHsnCodeInput = document.getElementById('product_hsn_code');
    const productHsnWrap = document.getElementById('product_hsn_wrap');
    const productHsnManual = document.getElementById('product_hsn_manual');
    const productHsnLookupMsg = document.getElementById('product_hsn_lookup_msg');
    const productQtyInput = document.getElementById('product_qty');
    const docNoInput = document.getElementById('doc_no');
    const ewayBillInput = document.getElementById('eway_bill');
    const productTypeSelect = document.getElementById('product_type');
    const amountInput = document.getElementById('amount');
    const ewayStatusMessage = document.getElementById('ewayStatusMessage');
    const clearProductsButton = document.getElementById('clearProductsButton');
    const clearAllButton = document.getElementById('clearAllButton');
    const bookButton = document.getElementById('book_button');
    const cancelButton = document.getElementById('cancel_button');
    const getAwbButton = document.getElementById('getAwbButton');
    const customerNameSelect = document.getElementById('customer_name');
    const transportTypeSelect = document.getElementById('transport_type');
    const carrierSelect = document.getElementById('carrier_select');
    const bookingMessage = document.getElementById('bookingMessage');

    let isBookingLocked = false;
    let currentCalcUid = null;
    let lastBookedRef  = null;
    let wasModeUnlocked = false;

    // --- ROLE ---
    const userRole      = getUser().ROLE || 'GUEST';
    const isClient      = (ROLE_LEVELS[userRole] || 0) < ROLE_LEVELS['STAFF'];
    const isManagerPlus = (ROLE_LEVELS[userRole] || 0) >= ROLE_LEVELS['MANAGER'];
    const canDelete     = (ROLE_LEVELS[userRole] || 0) >= ROLE_LEVELS['ADMIN'];

    let currentCarrierBuyCost = null;
    let _lastIntlCarrier = '';
    let _isCalcMode = false;
    let intlRates = [];
    let intlRatesKey = '';
    let intlRatesFetching = false;
    window._getCurrentCarrierBuyCost = () => currentCarrierBuyCost;

    // Expose receiver/sender globals so core/book-order.js can mark the
    // booking GLOBAL='Yes' for international destinations (override the
    // Dox-checkbox based display value, which is wrong for BookIntl).
    window._getBookingGlobals = () => ({
        receiver: selectedContacts.receiver || null,
        sender: selectedContacts.sender || null,
        destCountry: _isCalcMode
            ? (document.getElementById('calc_dest_country')?.value || '').trim()
            : ((selectedContacts.receiver?.COUNTRY || '').trim() || (typeof _calcCountryMeta !== 'undefined' && _calcCountryMeta?.country_name) || ''),
        countryCode: (typeof _calcCountryMeta !== 'undefined' && _calcCountryMeta?.country_code) || '',
        originCountry: (selectedContacts.sender?.COUNTRY || '').trim(),
        originCountryCode: /^[A-Z]{2}$/.test(String(selectedContacts.sender?.ZONE || '').trim().toUpperCase()) ? String(selectedContacts.sender.ZONE).trim().toUpperCase() : '',
        bookingType: 'INTL',
        shipmentType: (typeof _getSelectedShipmentTypeLabel === 'function' ? _getSelectedShipmentTypeLabel() : '') || '',
    });

    // Show COST + info icon column on BookIntl
    const summaryCostCol = document.getElementById('summaryCostCol');
    if (summaryCostCol) {
        summaryCostCol.classList.remove('hidden');
    }
    let userMadeInitialModeChoice = false;
    let appData = {};
    let consignmentBoxes = [];
    let consignmentProducts = [];
    let selectedCustomerDetails = {};
    let selectedContacts = { sender: null, receiver: null };
    let summaryTotals = { totalWgt: 0, totalChgWt: 0, boxCount: 0, totalAmount: 0 };

    function initializeAppLogic(eventDetail) {
        if (!eventDetail || !eventDetail.data) {
            bookingMessage.textContent = 'Application data could not be loaded.';
            bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100';
            return;
        }
        appData = eventDetail.data;
        updateAllDropdowns();
        setupAutocomplete(senderNameInput, senderAutocompleteResults, senderDetailsDisplay, 'sender');
        setupAutocomplete(receiverNameInput, receiverAutocompleteResults, receiverDetailsDisplay, 'receiver');
        if (customerNameSelect.options.length === 2) {
            customerNameSelect.selectedIndex = 1;
            handleCustomerSelectionChange();
        }
        // Edit mode detection
        const editRef = sessionStorage.getItem('editOrderRef');
        if (editRef) prefillEditOrder(editRef);
    }

    function handleDataRefresh(eventDetail) {
        console.log('Booking Page: App data refreshed. Preserving selections.');
        if (!eventDetail || !eventDetail.data) return;
        appData = eventDetail.data;
        updateAllDropdowns();
        // Hide last booked card if its order was deleted via SSE
        if (lastBookedRef && !Object.values(appData.ORDERS || {}).some(o => String(o.REFERENCE) === String(lastBookedRef))) {
            const lbs = document.getElementById('lastBookedSection');
            if (lbs) { lbs.classList.add('hidden'); document.getElementById('lastBookedCard').innerHTML = ''; }
            lastBookedRef = null;
        }
    }

    function updateAllDropdowns() {
        const selectedCustomer = customerNameSelect.value;
        const selectedCarrier = carrierSelect.value;
        const selectedMode = transportTypeSelect.value;
        populateCustomerDropdown();
        populateCarrierDropdown();
        populateModeDropdown(selectedContacts.receiver?.ZONE);
        customerNameSelect.value = selectedCustomer;
        carrierSelect.value = selectedCarrier;
        transportTypeSelect.value = selectedMode;
    }

    function populateCustomerDropdown() {
        customerNameSelect.innerHTML = '<option value="">Select Customer</option>';
        if (appData.B2B) {
            Object.values(appData.B2B).forEach(client => {
                const option = document.createElement('option');
                option.value = client.CODE;
                option.textContent = client.B2B_NAME;
                customerNameSelect.appendChild(option);
            });
        }
    }

    function populateModeDropdown(zone) {
        transportTypeSelect.innerHTML = '<option value="">Select Mode</option>';
        if (appData.MODES) {
            Object.values(appData.MODES).forEach(mode => {
                const isAvailableForZone = !zone || mode[zone] === 'Y';
                const option = document.createElement('option');
                option.value = mode.SHORT;
                option.textContent = mode.MODE;
                option.dataset.volIngr = mode.VOL_INGR;
                option.dataset.minWt = mode.MIN_WT;
                option.disabled = !isAvailableForZone;
                transportTypeSelect.appendChild(option);
            });
        }
    }

    function populateCarrierDropdown() {
        if (intlRatesFetching || intlRates.length > 0) return;
        carrierSelect.innerHTML = '<option value="">Add Box &amp; Product first</option>';
        intlRatesKey = '';
    }

    function setBookingFieldsLocked(locked) {
        const fieldsToLock = [
            'order_date', 'sender_name', 'receiver_name',
            'transport_type', 'payment_global',
            'payment_topay', 'payment_cod', 'payment_fov'
        ];
        fieldsToLock.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                element.disabled = locked;
                element.classList.toggle('bg-gray-200', locked);
                element.classList.toggle('cursor-not-allowed', locked);
            }
        });
        isBookingLocked = locked;
    }

    function updateCarrierLock() {
        if (!carrierSelect) return;
        const ready = consignmentBoxes.length > 0 && consignmentProducts.length > 0;
        carrierSelect.disabled = !ready;
        carrierSelect.classList.toggle('bg-gray-200', !ready);
        carrierSelect.classList.toggle('cursor-not-allowed', !ready);
        if (ready) {
            fetchIntlRatesIfNeeded();
        } else {
            intlRates = [];
            intlRatesKey = '';
            currentCarrierBuyCost = null;
            carrierSelect.innerHTML = '<option value="">Add Box &amp; Product first</option>';
            const costEl = document.getElementById('display_buy_cost');
            if (costEl) costEl.textContent = '---';
        }
    }

    function toggleWeightProductEntry(locked) {
        const fields = [
            actualWeightInput, lengthInput, breadthInput, heightInput,
            productNameInput, productHsnManual, productQtyInput, docNoInput, ewayBillInput, productTypeSelect, amountInput,
            document.getElementById('pcs_count')
        ].filter(Boolean);
        fields.forEach(field => {
            field.disabled = locked;
            field.classList.toggle('bg-gray-200', locked);
            field.classList.toggle('cursor-not-allowed', locked);
        });
    }

    function arePartyDetailsComplete() {
        if (_isCalcMode) {
            const origOk = /^[0-9]{6}$/.test((document.getElementById('calc_origin_pincode')?.value || '').trim());
            const ctryOk = Boolean((document.getElementById('calc_dest_country')?.value || '').trim());
            return origOk && ctryOk;
        }
        return Boolean(customerNameSelect.value && selectedContacts.sender && selectedContacts.receiver);
    }

    function areMainDetailsComplete() {
        return Boolean(arePartyDetailsComplete() && carrierSelect.value);
    }

    function checkMainDetailsAndToggleInputs() {
        const partyReady = arePartyDetailsComplete();
        toggleWeightProductEntry(!partyReady);
        // also toggle mobile add buttons
        const boxBtn  = document.getElementById('mobileBoxPopup')  ? document.querySelector('[onclick*="mobileBoxPopup"]')  : null;
        const prodBtn = document.getElementById('mobileProdPopup') ? document.querySelector('[onclick*="mobileProdPopup"]') : null;
        if (boxBtn)  { boxBtn.disabled  = !partyReady; boxBtn.classList.toggle('opacity-40', !partyReady);  boxBtn.classList.toggle('cursor-not-allowed', !partyReady); }
        if (prodBtn) { prodBtn.disabled = !partyReady; prodBtn.classList.toggle('opacity-40', !partyReady); prodBtn.classList.toggle('cursor-not-allowed', !partyReady); }
        updateCarrierLock();
    }

    function resetForNextBooking() {
        NavigationGuard.markClean();
        const savChecked = document.getElementById('payment_sav')?.checked;
        const doxChecked = document.getElementById('payment_global')?.checked;
        consignmentBoxes = [];
        consignmentProducts = [];
        ['awb', 'actual_weight', 'length', 'breadth', 'height', 'product_name', 'doc_no', 'eway_bill', 'amount'].forEach(id => document.getElementById(id).value = '');
        ['payment_global', 'payment_pcs', 'payment_topay', 'payment_cod', 'payment_fov'].forEach(id => document.getElementById(id).checked = false);
        if (savChecked && doxChecked) {
            document.getElementById('payment_global').checked = true;
            document.getElementById('dox_weight').value = '0.1';
            document.getElementById('m_dox_weight').value = '0.1';
        }
        if (!savChecked) {
            document.getElementById('receiver_name').value = '';
            selectedContacts.receiver = null;
            receiverDetailsDisplay.innerHTML = `<span class="italic text-gray-500">Enter receiver details manually.</span>`;
            carrierSelect.value = '';
        }
        transportTypeSelect.value = '';
        userMadeInitialModeChoice = false;
        wasModeUnlocked = false;
        renderMultiboxTable();
        renderProductTable();
        setBookingFieldsLocked(false);
        toggleWeightProductEntry(true);
        updateDisplayTables();
        // Reset dox UI (skip if SAV+Dox preserved)
        if (!(savChecked && doxChecked)) {
            document.getElementById('desktopBoxRow') && (document.getElementById('desktopBoxRow').style.display = '');
            document.getElementById('doxEnvelopeRow') && (document.getElementById('doxEnvelopeRow').style.display = 'none');
            document.getElementById('desktopProductRow') && (document.getElementById('desktopProductRow').style.display = '');
            document.getElementById('ewayStatusMessage')?.classList.remove('hidden');
            document.getElementById('mobileAddBoxBtn')?.classList.remove('hidden');
            document.getElementById('mobileAddProdBtn')?.classList.remove('hidden');
            document.getElementById('mobileNormalBoxFields')?.classList.remove('hidden');
            document.getElementById('mobileDoxFields')?.classList.add('hidden');
        }
        // Reset pcs UI
        const pcsEl = document.getElementById('pcs_count'); if (pcsEl) { pcsEl.style.display = 'none'; pcsEl.value = ''; }
        const mPcsWrap = document.getElementById('m_pcs_wrap'); if (mPcsWrap) mPcsWrap.style.display = 'none';
        const mPcsEl = document.getElementById('m_pcs_count'); if (mPcsEl) mPcsEl.value = '';
        const mPcsCb = document.getElementById('m_payment_pcs'); if (mPcsCb) mPcsCb.checked = false;
    }

    function resetFullForm() {
        _setCalcMode(false);
        _setShipmentTypeCheckbox('1');
        NavigationGuard.markClean();
        consignmentBoxes = [];
        consignmentProducts = [];
        renderMultiboxTable();
        renderProductTable();
        setBookingFieldsLocked(false);
        userMadeInitialModeChoice = false;
        document.getElementById('bookingForm').reset();
        orderDateInput.value = fmtDate(new Date(), 'input');
        senderDetailsDisplay.innerHTML = `<span class="italic text-gray-500">Select a customer to autofill sender.</span>`;
        receiverDetailsDisplay.innerHTML = `<span class="italic text-gray-500">Enter receiver details manually.</span>`;
        bookingMessage.textContent = '';
        bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2';
        selectedContacts = { sender: null, receiver: null };
        selectedCustomerDetails = {};
        updateDisplayTables();
        currentCalcUid = null;
        updateAndDisplayCharges();
        toggleWeightProductEntry(true);
        // Reset dox UI
        document.getElementById('desktopBoxRow') && (document.getElementById('desktopBoxRow').style.display = '');
        document.getElementById('doxEnvelopeRow') && (document.getElementById('doxEnvelopeRow').style.display = 'none');
        document.getElementById('desktopProductRow') && (document.getElementById('desktopProductRow').style.display = '');
        document.getElementById('ewayStatusMessage')?.classList.remove('hidden');
        document.getElementById('mobileAddBoxBtn')?.classList.remove('hidden');
        document.getElementById('mobileAddProdBtn')?.classList.remove('hidden');
        document.getElementById('mobileNormalBoxFields')?.classList.remove('hidden');
        // Reset pcs UI
        const pcsEl2 = document.getElementById('pcs_count'); if (pcsEl2) { pcsEl2.style.display = 'none'; pcsEl2.value = ''; }
        const mPcsWrap2 = document.getElementById('m_pcs_wrap'); if (mPcsWrap2) mPcsWrap2.style.display = 'none';
        const mPcsEl2 = document.getElementById('m_pcs_count'); if (mPcsEl2) mPcsEl2.value = '';
        const mPcsCb2 = document.getElementById('m_payment_pcs'); if (mPcsCb2) mPcsCb2.checked = false;
        document.getElementById('mobileDoxFields')?.classList.add('hidden');
    }

    function updateTimestamp() {
        const now = new Date();
        timestampInput.value = `${fmtDate(now, 'input')} ${fmtDate(now, 'time')}`;
        updateDisplayTables();
    }

    function _syncCarrierCostFromSelection() {
        const selectedName = carrierSelect?.value?.trim() || '';
        const match = intlRates.find(r => r.product_name === selectedName) || null;
        const baseCost = match ? Number(match.cost || 0) : 0;
        const buyGst = match ? Number(match.gst ?? (baseCost * 0.18)) : 0;
        const totalBuy = match ? Number(match.total_with_gst ?? (baseCost + buyGst)) : 0;
        currentCarrierBuyCost = match ? {
            ...match,
            CARRIER: match.product_name,
            BUY_FREIGHT: baseCost,
            BUY_GST: buyGst,
            TOTAL_BUY_COST: totalBuy,
        } : null;
        const costEl = document.getElementById('display_buy_cost');
        if (costEl) {
            costEl.textContent = match ? baseCost.toFixed(2) : (intlRatesFetching ? '...' : '---');
        }
        if (selectedName !== _lastIntlCarrier || (match && document.getElementById('display_rate')?.textContent === '---')) {
            _lastIntlCarrier = selectedName;
            updateHelperTable();
        }
    }

    async function fetchIntlRatesIfNeeded(force = false) {
        if (consignmentBoxes.length === 0 || consignmentProducts.length === 0) return;
        if (!_isCalcMode && (!selectedContacts.sender || !selectedContacts.receiver)) return;

        const origPin = _isCalcMode
            ? (document.getElementById('calc_origin_pincode')?.value || '').trim()
            : (originPincodeInput?.value || selectedContacts.sender?.PINCODE || '').trim();
        const destPin = _isCalcMode
            ? ((document.getElementById('calc_dest_zip')?.value || '0000').trim() || '0000')
            : ((destPincodeInput?.value || selectedContacts.receiver?.PINCODE || '0000').trim() || '0000');
        const countryName = _isCalcMode
            ? (document.getElementById('calc_dest_country')?.value || '').trim()
            : (selectedContacts.receiver?.COUNTRY || '').trim();
        const city = _isCalcMode
            ? (document.getElementById('calc_dest_city')?.value || '').trim()
            : (selectedContacts.receiver?.CITY || '').trim();
        const stateName = _isCalcMode ? '' : (selectedContacts.receiver?.STATE || '').trim();
        const shipType = _getSelectedShipmentType();
        if (!/^[0-9]{6}$/.test(origPin) || !countryName) return;

        const reqKey = JSON.stringify({
            origPin, destPin, countryName, city, shipType,
            boxes: consignmentBoxes.map(b => [b.actualWeight, b.length, b.breadth, b.height]),
            prods: consignmentProducts.map(p => [p.name, p.hsnCode, p.qty, p.amount]),
        });
        if (!force && reqKey === intlRatesKey) return;
        intlRatesKey = reqKey;

        const prevCarrier = carrierSelect?.value || '';
        intlRatesFetching = true;
        const costEl = document.getElementById('display_buy_cost');
        if (costEl) costEl.textContent = '...';
        if (carrierSelect) {
            carrierSelect.innerHTML = '<option value="">Fetching international rates...</option>';
        }

        try {
            const res = await callApi('/api/intl/get-rates', {
                origin_pincode:      origPin,
                destination_pincode: destPin,
                country_name:        countryName,
                city,
                state_name:          stateName,
                shipment_type:       shipType,
                boxes:               consignmentBoxes,
                products:            consignmentProducts,
            }, 'POST');
            intlRatesFetching = false;
            intlRates = Array.isArray(res?.data) ? res.data : [];

            if (!intlRates.length) {
                carrierSelect.innerHTML = '<option value="">No international carriers available</option>';
                _syncCarrierCostFromSelection();
                return;
            }

            carrierSelect.innerHTML = '<option value="">Select Carrier</option>';
            intlRates.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.product_name;
                opt.textContent = `${r.product_name} — ₹${Number(r.cost || 0).toFixed(2)} (${r.tat_days}d)`;
                carrierSelect.appendChild(opt);
            });

            if (prevCarrier && intlRates.some(r => r.product_name === prevCarrier)) {
                carrierSelect.value = prevCarrier;
            } else {
                carrierSelect.value = intlRates[0].product_name;
            }
            _syncCarrierCostFromSelection();
            updateDisplayTables();
        } catch (err) {
            intlRatesFetching = false;
            intlRates = [];
            if (carrierSelect) carrierSelect.innerHTML = '<option value="">Rate fetch failed</option>';
            _syncCarrierCostFromSelection();
            console.warn('[BookIntl] get-rates failed:', err?.message || err);
        }
    }

    function updateCarrierBuyCost() {
        _syncCarrierCostFromSelection();
    }

    function openCarrierCostModal() {
        const modal = document.getElementById('carrierCostModal');
        const body  = document.getElementById('carrierCostModalBody');
        if (!modal || !body) return;

        if (intlRatesFetching) {
            body.innerHTML = '<p class="text-gray-500 text-center py-4">Fetching live international rates...</p>';
        } else if (!currentCarrierBuyCost && !intlRates.length) {
            body.innerHTML = '<p class="text-gray-500 text-center py-4">Select consignor, consignee (with Country) and add Box &amp; Product first.</p>';
        } else {
            const c = currentCarrierBuyCost || intlRates[0];
            const row = (lbl, val) => `
                <div class="flex justify-between items-center py-1 border-b border-gray-100">
                    <span class="text-gray-600">${lbl}</span>
                    <span class="font-mono font-semibold text-gray-800">₹${Number(val || 0).toFixed(2)}</span>
                </div>`;

            const others = intlRates.filter(o => o.product_name !== c.product_name);
            const othersHtml = others.length ? `
                <div class="border-t border-gray-200 pt-3 mt-2">
                    <div class="flex items-center justify-between mb-2">
                        <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Other International Carriers (${others.length})</span>
                        <span class="text-[11px] text-gray-400">Sorted lowest first</span>
                    </div>
                    <div class="space-y-2">
                        ${others.map((o, idx) => {
                            const isCheapest = idx === 0 && o.cost < c.cost;
                            return `
                                <div class="p-2.5 rounded-lg border ${isCheapest ? 'border-emerald-300 bg-emerald-50/50' : 'border-gray-200 bg-gray-50/70'}">
                                    <div class="flex items-center justify-between gap-2">
                                        <div>
                                            <span class="font-bold text-gray-900 text-xs">${o.product_name}</span>
                                            <span class="text-[11px] text-gray-500 font-mono ml-1">${o.product_code} &bull; TAT ${o.tat_days}d</span>
                                            ${isCheapest ? '<span class="ml-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-semibold">Cheapest</span>' : ''}
                                        </div>
                                        <div class="flex items-center gap-2">
                                            <span class="font-mono font-bold text-sm ${isCheapest ? 'text-emerald-700' : 'text-indigo-700'}">₹${Number(o.cost).toFixed(2)}</span>
                                            <button type="button" class="switch-carrier-cost-btn text-[11px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 hover:bg-indigo-200 font-semibold" data-carrier="${o.product_name}">Use</button>
                                        </div>
                                    </div>
                                    <div class="text-[11px] text-gray-500 font-mono mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                                        <span>ChgWt: ${Number(o.chargeable_weight).toFixed(2)} kg</span>
                                        <span>Max Inv: ₹${Number(o.max_invoice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                        <span>GST: ₹${Number(o.gst).toFixed(2)}</span>
                                    </div>
                                </div>`;
                        }).join('')}
                    </div>
                </div>` : '';

            body.innerHTML = `
                <div class="bg-indigo-50/60 rounded-lg p-2.5 text-xs grid grid-cols-2 gap-1.5 border border-indigo-200">
                    <div><span class="text-gray-500">Carrier:</span> <strong class="text-indigo-900">${c.product_name}</strong></div>
                    <div><span class="text-gray-500">Product Type:</span> <strong class="font-mono">${c.product_code}</strong></div>
                    <div><span class="text-gray-500">TAT:</span> <strong class="font-mono">${c.tat_days} Days</strong></div>
                    <div><span class="text-gray-500">Chargeable Wt:</span> <strong class="font-mono text-indigo-700">${Number(c.chargeable_weight).toFixed(2)} Kg</strong></div>
                    <div class="col-span-2"><span class="text-gray-500">Max Invoice Value:</span> <strong class="font-mono">₹${Number(c.max_invoice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>
                </div>
                <div class="pt-1">
                    ${(c.charges || []).map(ch => row(ch.name, ch.amount)).join('')}
                    <div class="flex justify-between items-center pt-2 text-base font-bold text-indigo-900">
                        <span>COST (Excl. GST)</span>
                        <span class="font-mono">₹${Number(c.cost || 0).toFixed(2)}</span>
                    </div>
                    <div class="flex justify-between items-center text-xs text-gray-500 pt-0.5">
                        <span>GST</span>
                        <span class="font-mono">₹${Number(c.gst || 0).toFixed(2)} (Total: ₹${Number(c.total_with_gst || 0).toFixed(2)})</span>
                    </div>
                </div>
                ${othersHtml}
            `;

            body.querySelectorAll('.switch-carrier-cost-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const nextCarrier = btn.dataset.carrier;
                    if (carrierSelect && nextCarrier) {
                        carrierSelect.value = nextCarrier;
                        carrierSelect.dispatchEvent(new Event('change'));
                        openCarrierCostModal();
                    }
                });
            });
        }
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }

    function closeCarrierCostModal() {
        document.getElementById('carrierCostModal')?.classList.add('hidden');
        document.body.style.overflow = '';
    }

    document.getElementById('carrierCostInfoBtn')?.addEventListener('click', openCarrierCostModal);
    document.getElementById('closeCarrierCostModalBtn')?.addEventListener('click', closeCarrierCostModal);
    document.getElementById('carrierCostModal')?.addEventListener('click', (e) => {
        if (e.target.id === 'carrierCostModal') closeCarrierCostModal();
    });

    function updateAndDisplayCharges() {
        const baseCost = Number(currentCarrierBuyCost?.cost || 0);
        const frightVal = calculateFreight(
            baseCost,
            parseFloat(document.getElementById('display_rate').textContent),
            parseFloat(document.getElementById('display_add_rate').textContent)
        );
        const charges = calculateAllCharges(
            frightVal,
            summaryTotals,
            selectedCustomerDetails,
            {
                cod: document.getElementById('payment_cod'),
                topay: document.getElementById('payment_topay'),
                fov: document.getElementById('payment_fov')
            },
            consignmentProducts,
            parseFloat(document.getElementById('display_chg_wt').textContent) || 0,
            appData.BRANCHES
        );
        for (const key in charges) {
            const element = document.getElementById(`display_${key}`);
            if (element) element.textContent = charges[key];
        }
        updateCarrierBuyCost();
        // Auto-save to CALC_HISTORY on Calculator page
        if (document.getElementById('calcHistoryList') && window.appDB) {
            if (!currentCalcUid) currentCalcUid = 'CALC_' + Date.now();
            const rec = {
                CALC_UID: currentCalcUid, TIME_STAMP: Date.now(),
                order_date: orderDateInput?.value || '',
                customer_name: customerNameSelect?.value || '',
                transport_type: transportTypeSelect?.value || '',
                origin_pincode: document.getElementById('origin_pincode')?.value || '',
                dest_pincode: document.getElementById('dest_pincode')?.value || '',
                boxes: consignmentBoxes, products: consignmentProducts,
                payment_global: document.getElementById('payment_global')?.checked || false,
                payment_topay:  document.getElementById('payment_topay')?.checked  || false,
                payment_cod:    document.getElementById('payment_cod')?.checked    || false,
                payment_fov:    document.getElementById('payment_fov')?.checked    || false,
                display_weight: document.getElementById('display_weight')?.textContent || '',
                display_chg_wt: document.getElementById('display_chg_wt')?.textContent || '',
                display_total:  document.getElementById('display_total')?.textContent  || '',
            };
            window.appDB.putSheet('CALC_HISTORY', { [currentCalcUid]: rec })
                .then(async () => {
                    // Keep only latest 10 entries
                    const all = await window.IndexedDBManager.getAll('CALC_HISTORY');
                    if (all.length > 10) {
                        all.sort((a, b) => a.TIME_STAMP - b.TIME_STAMP);
                        const toDelete = all.slice(0, all.length - 10);
                        const tx = window.appDB.db.transaction(['CALC_HISTORY'], 'readwrite');
                        const store = tx.objectStore('CALC_HISTORY');
                        toDelete.forEach(r => store.delete(r.CALC_UID));
                    }
                    window._loadCalcHistory && window._loadCalcHistory();
                }).catch(() => {});
        }
    }

    function updateHelperTable() {
        const helperData = getHelperTableData(
            parseFloat(document.getElementById('display_chg_wt').textContent) || 0,
            selectedCustomerDetails,
            transportTypeSelect.value,
            currentCarrierBuyCost
        );
        for (const key in helperData) {
            const element = document.getElementById(`display_${key}`);
            if (element) element.textContent = helperData[key];
        }
        updateAndDisplayCharges();
    }

    function updateSummaryDisplay() {
        const selectedModeOption = transportTypeSelect.options[transportTypeSelect.selectedIndex];
        const respMinWt = (selectedCustomerDetails?.RESP_MIN_WT || 'Y').toUpperCase().trim() !== 'N';
        const minWt = (respMinWt && selectedModeOption && selectedModeOption.dataset.minWt) ? parseFloat(selectedModeOption.dataset.minWt) : 0;
        const finalTotalChgWt = Math.max(summaryTotals.totalChgWt, minWt);
        document.getElementById('display_weight').textContent = summaryTotals.totalWgt ? summaryTotals.totalWgt.toFixed(2) : '---';
        document.getElementById('display_chg_wt').textContent = finalTotalChgWt ? finalTotalChgWt.toFixed(2) : '---';
        document.getElementById('display_pieces').textContent = summaryTotals.boxCount || '---';
        document.getElementById('display_value').textContent = summaryTotals.totalAmount ? `₹${summaryTotals.totalAmount.toFixed(2)}` : '---';
        updateHelperTable();
    }

    function updateDisplayTables() {
        document.getElementById('display_timestamp').textContent = timestampInput.value || '---';
        document.getElementById('display_order_date').textContent = orderDateInput.value || '---';
        document.getElementById('display_transit_date').textContent = orderDateInput.value || '---';
        document.getElementById('display_carrier').textContent = carrierSelect.value || '---';
        document.getElementById('display_awb_number').textContent = document.getElementById('awb').value || '---';
        document.getElementById('display_consignor').textContent = selectedContacts.sender?.UID || '---';
        document.getElementById('display_origin_pincode').textContent = originPincodeInput.value || '---';
        document.getElementById('display_origin_city').textContent = selectedContacts.sender?.CITY || '---';
        { const el = document.getElementById('display_origin_country'); if (el) el.textContent = (selectedContacts.sender?.COUNTRY || '').trim() || '---'; }
        { const el = document.getElementById('display_origin_country_code'); if (el) el.textContent = /^[A-Z]{2}$/.test(String(selectedContacts.sender?.ZONE || '').trim().toUpperCase()) ? String(selectedContacts.sender.ZONE).trim().toUpperCase() : '---'; }
        document.getElementById('display_consignee').textContent = selectedContacts.receiver?.UID || '---';
        document.getElementById('display_dest_pincode').textContent = destPincodeInput.value || '---';
        document.getElementById('display_dest_city').textContent = selectedContacts.receiver?.CITY || '---';
        const selectedModeOption = transportTypeSelect.options[transportTypeSelect.selectedIndex];
        const selectedModeText = selectedModeOption ? selectedModeOption.text.toUpperCase().replace(/ /g, '_') : '';
        const tatColumnName = `${selectedModeText}_TAT`;
        document.getElementById('display_tat').textContent = (selectedContacts.receiver && selectedModeText && selectedContacts.receiver[tatColumnName]) || '---';
        document.getElementById('display_mode').textContent = transportTypeSelect.value || '---';
        document.getElementById('display_zone').textContent = selectedContacts.receiver?.ZONE || '---';
        ['cod', 'topay', 'fov'].forEach(type => {
            document.getElementById(`display_${type}`).textContent = document.getElementById(`payment_${type}`).checked ? 'Yes' : 'No';
        });
        const g = typeof window._getBookingGlobals === 'function' ? window._getBookingGlobals() : null;
        const isAnyGlobal = (typeof isInternationalDestination === 'function') && (
            isInternationalDestination(selectedContacts.receiver, destPincodeInput?.value, g?.destCountry, g?.countryCode) ||
            isInternationalDestination(selectedContacts.sender, originPincodeInput?.value, g?.originCountry, g?.originCountryCode)
        );
        document.getElementById('display_global').textContent = isAnyGlobal ? 'Yes' : 'No';
        document.getElementById('display_code').textContent = selectedCustomerDetails.CODE || '---';
        document.getElementById('display_user_name').textContent = getUser().NAME || '---';
        document.getElementById('display_branch').textContent = selectedCustomerDetails.BRANCH || '---';
    }

    function revalidateMode() {
        if (userMadeInitialModeChoice && isBookingLocked) return;
        let initialMode = transportTypeSelect.value;
        if (modeChangeMessage) modeChangeMessage.textContent = '';
        return;
        updateDisplayTables();
    }

    function renderMultiboxTable() {
        updateCarrierLock();
        multiboxTableBody.innerHTML = '';
        let totalWgt = 0, totalVolWt = 0, calculatedTotalChgWt = 0;
        consignmentBoxes.forEach(box => {
            const row = document.createElement('tr');
            row.classList.add('hover:bg-gray-50');
            row.innerHTML = `
                <td class="p-2 border border-gray-400">${box.boxNum}</td>
                <td class="p-2 border border-gray-400">${box.actualWeight}</td>
                <td class="p-2 border border-gray-400">${box.length}</td>
                <td class="p-2 border border-gray-400">${box.breadth}</td>
                <td class="p-2 border border-gray-400">${box.height}</td>
                <td class="p-2 border border-gray-400">${box.volWeight.toFixed(2)}</td>
                <td class="p-2 border border-gray-400">${box.chargeWeight.toFixed(2)}</td>
            `;
            multiboxTableBody.appendChild(row);
            totalWgt += box.actualWeight;
            totalVolWt += box.volWeight;
            calculatedTotalChgWt += box.chargeWeight;
        });
        summaryTotals.totalWgt = totalWgt;
        summaryTotals.totalChgWt = calculatedTotalChgWt;
        summaryTotals.boxCount = consignmentBoxes.length;
        updateSummaryDisplay();
        revalidateMode();
    }

    function addMultiboxEntry() {
        const actualWeight = parseFloat(actualWeightInput.value);
        const length = parseFloat(lengthInput.value);
        const breadth = parseFloat(breadthInput.value);
        const height = parseFloat(heightInput.value);
        const pcsInput = document.getElementById('pcs_count');
        const pcs = (pcsInput && pcsInput.style.display !== 'none' && parseInt(pcsInput.value) > 0) ? parseInt(pcsInput.value) : 1;
        const selectedModeOption = transportTypeSelect.options[transportTypeSelect.selectedIndex];
        const volIngr = parseFloat(selectedModeOption.dataset.volIngr);
        multiboxErrorMessage.textContent = '';
        if (!actualWeight || !length || !breadth || !height) {
            multiboxErrorMessage.textContent = 'Please fill all Wgt, L, B, and H fields to add a box.';
            return;
        }
        const newBoxes = Array.from({ length: pcs }, () => ({ actualWeight, length, breadth, height }));
        consignmentBoxes = recalculateAllBoxWeights(
            [...consignmentBoxes, ...newBoxes],
            volIngr
        );
        consignmentBoxes.forEach((box, index) => box.boxNum = index + 1);
        if (!isBookingLocked) {
            setBookingFieldsLocked(true);
            // Clear last booked card when new booking starts
            const lbs = document.getElementById('lastBookedSection');
            if (lbs) { lbs.classList.add('hidden'); document.getElementById('lastBookedCard').innerHTML = ''; }
        } else if (wasModeUnlocked) {
            transportTypeSelect.disabled = true;
            transportTypeSelect.classList.add('bg-gray-200', 'cursor-not-allowed');
            wasModeUnlocked = false;
            modeChangeMessage.textContent = '';
        }
        renderMultiboxTable();
        NavigationGuard.markDirty();
        actualWeightInput.value = '';
        lengthInput.value = '';
        breadthInput.value = '';
        heightInput.value = '';
        if (pcsInput) pcsInput.value = '';
    }

    function renderProductTable() {
        updateCarrierLock();
        productTableBody.innerHTML = '';
        let totalAmount = 0;
        consignmentProducts.forEach((product, index) => {
            const row = document.createElement('tr');
            row.classList.add('hover:bg-gray-50');
            row.innerHTML = `
                <td class="p-2 border border-gray-400">${index + 1}</td>
                <td class="p-2 border border-gray-400">${product.name}${product.hsnCode ? `<div class="text-[11px] text-gray-500 font-mono">HSN: ${product.hsnCode}</div>` : ''}</td>
                <td class="p-2 border border-gray-400">${product.docNo}</td>
                <td class="p-2 border border-gray-400">${product.ewayBill}</td>
                <td class="p-2 border border-gray-400">${product.type} <span class="text-xs text-gray-500">(Qty: ${product.qty || 1})</span></td>
                <td class="p-2 border border-gray-400">₹${product.amount.toFixed(2)}</td>
            `;
            productTableBody.appendChild(row);
            totalAmount += product.amount;
        });
        summaryTotals.totalAmount = totalAmount;
        updateSummaryDisplay();
        updateAndDisplayCharges();
    }

    function _extractHsnFromText(txt) {
        const m = String(txt || '').match(/\(HSN:\s*([0-9]{4,10})\)/i);
        return m ? m[1] : '';
    }

    function _setHsnSlide(open) {
        if (!productHsnWrap) return;
        if (open) {
            productHsnWrap.style.maxWidth = '115px';
            productHsnWrap.style.opacity = '1';
            productHsnWrap.style.borderLeftWidth = '1px';
            productHsnWrap.style.pointerEvents = 'auto';
        } else {
            productHsnWrap.style.maxWidth = '0';
            productHsnWrap.style.opacity = '0';
            productHsnWrap.style.borderLeftWidth = '0';
            productHsnWrap.style.pointerEvents = 'none';
        }
    }

    function _applyIntlHsnGuard(status, reason) {
        const st = String(status || 'ALLOWED').toUpperCase();
        if (productNameInput) {
            productNameInput.dataset.intlStatus = st;
            productNameInput.dataset.intlReason = reason || '';
        }
        const hintEl = document.getElementById('hsnHintMessage');
        if (st === 'PROHIBITED') {
            ewayStatusMessage.textContent = `⛔ BLOCKED (Prohibited in International Shipping): ${reason || 'Item not allowed'}`;
            if (hintEl) {
                hintEl.textContent = `⛔ PROHIBITED: ${reason || 'Blocked for international courier'}`;
                hintEl.className = 'text-xs text-red-700 font-bold px-2';
                hintEl.classList.remove('hidden');
            }
        } else if (st === 'RESTRICTED') {
            ewayStatusMessage.textContent = '';
            if (hintEl) {
                hintEl.textContent = `⚠ RESTRICTED WARNING: ${reason || 'Extra customs/DGR docs may be required'}`;
                hintEl.className = 'text-xs text-amber-700 font-semibold px-2';
                hintEl.classList.remove('hidden');
            }
        } else {
            ewayStatusMessage.textContent = '';
        }
    }

    function _resetHsnExpand() {
        if (productHsnCodeInput) productHsnCodeInput.value = '';
        if (productNameInput) {
            delete productNameInput.dataset.intlStatus;
            delete productNameInput.dataset.intlReason;
        }
        if (productHsnManual) {
            productHsnManual.value = '';
            delete productHsnManual.dataset.hsnDesc;
        }
        _setHsnSlide(false);
    }

    productNameInput?.addEventListener('hsn:selected', (e) => {
        const item = e.detail || {};
        _resetHsnExpand();
        if (productHsnCodeInput) productHsnCodeInput.value = item.hsn || '';
        _applyIntlHsnGuard(item.intl_status, item.intl_reason);
    });

    productNameInput?.addEventListener('input', () => {
        const extracted = _extractHsnFromText(productNameInput.value);
        if (productHsnCodeInput) productHsnCodeInput.value = extracted || productNameInput.dataset.hsn || '';
        if (extracted || productNameInput.dataset.hsn) _setHsnSlide(false);
    });

    productNameInput?.addEventListener('blur', () => {
        setTimeout(() => {
            const val = productNameInput.value.trim();
            if (!val) { _setHsnSlide(false); return; }
            const hsn = productHsnCodeInput?.value?.trim() || productNameInput.dataset.hsn || _extractHsnFromText(val);
            if (!hsn) {
                _setHsnSlide(true);
            }
        }, 180);
    });

    let _manualHsnTimer = null;
    productHsnManual?.addEventListener('input', () => {
        const code = productHsnManual.value.trim();
        if (productHsnCodeInput) productHsnCodeInput.value = code;
        delete productHsnManual.dataset.hsnDesc;
        clearTimeout(_manualHsnTimer);
        if (code.length < 4) return;
        _manualHsnTimer = setTimeout(async () => {
            try {
                if (typeof callApi !== 'function') return;
                const res = await callApi(`/api/hsn/search?q=${encodeURIComponent(code)}&limit=5`, {}, 'GET');
                const list = Array.isArray(res?.data) ? res.data : [];
                const match = list.find(x => String(x.hsn || '').startsWith(code)) || list[0];
                if (match) {
                    const desc = String(match.description || '').trim();
                    const shortDesc = desc.length > 45 ? desc.slice(0, 45).trim() : desc;
                    productHsnManual.dataset.hsnDesc = shortDesc;
                    if (productHsnCodeInput) productHsnCodeInput.value = match.hsn || code;
                    _applyIntlHsnGuard(match.intl_status, match.intl_reason);
                }
            } catch { /* ignore */ }
        }, 200);
    });

    productHsnManual?.addEventListener('blur', () => {
        const code = productHsnManual.value.trim();
        if (code) {
            if (productHsnCodeInput) productHsnCodeInput.value = productHsnCodeInput.value || code;
            const manualDesc = productHsnManual.dataset?.hsnDesc?.trim();
            const curName = productNameInput.value.trim();
            if (manualDesc && curName && !curName.toLowerCase().includes(manualDesc.toLowerCase())) {
                productNameInput.value = `${curName} (${manualDesc})`;
            }
            _setHsnSlide(false);
        }
    });

    productHsnManual?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'Tab') {
            if (productHsnManual.value.trim()) {
                e.preventDefault();
                _setHsnSlide(false);
                docNoInput?.focus();
            }
        }
    });

    function addProductEntry() {
        let productName = productNameInput.value.trim();
        const docNo = docNoInput.value.trim();
        const qty = Math.max(1, parseInt(productQtyInput?.value, 10) || 1);
        const ewayBill = ewayBillInput.value.trim();
        const productType = productTypeSelect?.value || 'INV';
        const amount = parseFloat(amountInput.value);
        ewayStatusMessage.textContent = '';
        if (!productName || !docNo || !amountInput.value) {
            ewayStatusMessage.textContent = 'Product, DocNo and Amount fields are required.';
            return;
        }
        let hsnCode = (productHsnCodeInput?.value || productNameInput.dataset.hsn || _extractHsnFromText(productName) || productHsnManual?.value || '').trim();
        if (!hsnCode) {
            _setHsnSlide(true);
            productHsnManual?.focus();
            ewayStatusMessage.textContent = 'Please enter HSN Code for custom product.';
            return;
        }
        if ((productNameInput.dataset.intlStatus || '').toUpperCase() === 'PROHIBITED') {
            ewayStatusMessage.textContent = `⛔ Cannot add prohibited HSN (${hsnCode}): ${productNameInput.dataset.intlReason || 'Blocked in international shipping'}`;
            return;
        }
        const manualDesc = productHsnManual?.dataset?.hsnDesc?.trim();
        if (manualDesc && !productName.toLowerCase().includes(manualDesc.toLowerCase())) {
            productName = `${productName} (${manualDesc})`;
        } else if (productNameInput.dataset.hsnDesc && productName.includes(`(HSN: ${hsnCode})`)) {
            productName = productName.replace(/\s*\(HSN:\s*[^)]+\)\s*$/i, '').trim();
        }
        if (amount >= 50000 && !ewayBill) {
            ewayStatusMessage.textContent = 'EWay Bill is mandatory for invoice value ₹50,000 and above.';
            return;
        }
        if (ewayBill && !/^\d{12}$/.test(ewayBill)) {
            ewayStatusMessage.textContent = 'EWay bill must be a 12-digit numeric number.';
            return;
        }
        consignmentProducts.push({ name: productName, hsnCode, docNo, qty, ewayBill, type: productType, amount: amount || 0 });
        if (!isBookingLocked) setBookingFieldsLocked(true);
        renderProductTable();
        NavigationGuard.markDirty();
        productNameInput.value = selectedCustomerDetails?.PRODUCT || '';
        delete productNameInput.dataset.hsn;
        delete productNameInput.dataset.hsnDesc;
        _resetHsnExpand();
        docNoInput.value = '';
        if (productQtyInput) productQtyInput.value = '1';
        ewayBillInput.value = '';
        amountInput.value = '';
        if (productTypeSelect) productTypeSelect.value = 'INV';
    }

    function _hasWpGroup(val) {
        if (!val) return false;
        if (Array.isArray(val)) return val.some(v => String(v || '').trim().length > 0);
        const s = String(val).trim();
        if (!s || s === '[]' || s === 'null' || s === 'undefined') return false;
        if (s.startsWith('[')) {
            try {
                const parsed = JSON.parse(s);
                return Array.isArray(parsed) && parsed.some(v => String(v || '').trim().length > 0);
            } catch { /* fall through */ }
        }
        return s.split(',').some(v => v.trim().length > 0);
    }

    function _isOrderDateOlderThanOneDay(dateStr) {
        const val = String(dateStr || '').trim();
        if (!val) return false;
        const d = new Date(val + 'T00:00:00');
        if (isNaN(d.getTime())) return false;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return (today - d) > 86400000;
    }

    function _phoneTail10(v) {
        const d = String(v || '').replace(/\D/g, '');
        return d.length >= 10 ? d.slice(-10) : d;
    }

    function _parseListJs(val) {
        if (!val) return [];
        if (Array.isArray(val)) return val.map(v => String(v || '').trim()).filter(Boolean);
        const s = String(val).trim();
        if (!s || s === '[]' || s === 'null' || s === 'undefined') return [];
        if (s.startsWith('[')) {
            try {
                const parsed = JSON.parse(s);
                if (Array.isArray(parsed)) return parsed.map(v => String(v || '').trim()).filter(Boolean);
            } catch { /* fall through */ }
        }
        return s.split(',').map(v => v.trim()).filter(Boolean);
    }

    function _isConsignorInAlerts(cnorMobile, wpAlerts) {
        const cTail = _phoneTail10(cnorMobile);
        if (!cTail) return false;
        return _parseListJs(wpAlerts).some(a => _phoneTail10(a) === cTail);
    }

    function _syncBookingNotifyCheckboxes(client) {
        const targetClient  = client !== undefined ? client : selectedCustomerDetails;
        const optFrightZero = document.getElementById('opt_fright_zero');
        const optConsignor  = document.getElementById('opt_consignor');
        const optConsignee  = document.getElementById('opt_consignee');
        const optClient     = document.getElementById('opt_client');
        const optGroups     = document.getElementById('opt_groups');

        if (_isOrderDateOlderThanOneDay(orderDateInput?.value)) {
            if (optFrightZero) optFrightZero.checked = false;
            if (optConsignor)  optConsignor.checked  = false;
            if (optConsignee)  optConsignee.checked  = false;
            if (optClient)     optClient.checked     = false;
            if (optGroups)     optGroups.checked     = false;
            return;
        }

        const isTopay = !!document.getElementById('payment_topay')?.checked;
        const isCod   = !!document.getElementById('payment_cod')?.checked;
        const isClientConsignee = String(targetClient?.B2B2C_TYPE || '').trim().toUpperCase() === 'CONSIGNEE';
        const cnorMobile = selectedContacts.sender?.MOBILE || '';
        const cnorIsExternal = !!_phoneTail10(cnorMobile) && !_isConsignorInAlerts(cnorMobile, targetClient?.WP_ALERTS);

        if (optFrightZero) optFrightZero.checked = !isTopay;
        if (optConsignor)  optConsignor.checked  = cnorIsExternal;
        if (optConsignee)  optConsignee.checked  = isTopay || isCod || isClientConsignee;

        if (!targetClient || !targetClient.CODE) {
            if (optGroups) optGroups.checked = false;
            if (optClient) optClient.checked = false;
            return;
        }
        const hasGroup = _hasWpGroup(targetClient.WP_GROUP);
        if (optGroups) optGroups.checked = hasGroup;
        if (optClient) optClient.checked = !hasGroup;
    }
    window._syncBookingNotifyCheckboxes = _syncBookingNotifyCheckboxes;

    function handleCustomerSelectionChange() {
        const selectedCustomerCode = customerNameSelect.value;
        selectedCustomerDetails = appData.B2B?.[selectedCustomerCode] || {};
        _syncBookingNotifyCheckboxes(selectedCustomerDetails);

        // Default product fill
        productNameInput.value = selectedCustomerDetails.PRODUCT || '';
        const mProdName = document.getElementById('m_product_name');
        if (mProdName) mProdName.value = selectedCustomerDetails.PRODUCT || '';

        // Reset sender
        senderNameInput.value = '';
        originPincodeInput.value = '';
        selectedContacts.sender = null;
        senderDetailsDisplay.innerHTML = `<span class="italic text-gray-500">Select a customer to autofill sender.</span>`;

        // Reset receiver
        receiverNameInput.value = '';
        destPincodeInput.value = '';
        selectedContacts.receiver = null;
        receiverDetailsDisplay.innerHTML = `<span class="italic text-gray-500">Enter receiver details manually.</span>`;

        const b2b2cType = (selectedCustomerDetails.B2B2C_TYPE || '').toUpperCase().trim();
        const b2b2cCode = (selectedCustomerDetails.B2B2C_CODE || '').trim();

        if (b2b2cCode && appData.B2B2C) {
            const contactDetails = appData.B2B2C[b2b2cCode] || Object.values(appData.B2B2C).find(c => c.UID === b2b2cCode);
            if (contactDetails) {
                if (b2b2cType === 'CONSIGNOR') {
                    senderNameInput.value = contactDetails.NAME || '';
                    originPincodeInput.value = contactDetails.PINCODE || '';
                    selectedContacts.sender = contactDetails;
                    displayContactDetails(contactDetails, senderDetailsDisplay);
                    _syncBookingNotifyCheckboxes(selectedCustomerDetails);
                } else if (b2b2cType === 'CONSIGNEE') {
                    receiverNameInput.value = contactDetails.NAME || '';
                    destPincodeInput.value = contactDetails.PINCODE || '';
                    selectedContacts.receiver = contactDetails;
                    displayContactDetails(contactDetails, receiverDetailsDisplay);
                    if (carrierSelect && contactDetails.CARRIER) carrierSelect.value = contactDetails.CARRIER;
                }
            }
        }

        populateModeDropdown(selectedContacts.receiver?.ZONE || null);
        const expressOption = Array.from(transportTypeSelect.options).find(opt => opt.text.toUpperCase() === 'EXPRESS');
        if (expressOption) transportTypeSelect.value = expressOption.value;
        updateDisplayTables();
        checkMainDetailsAndToggleInputs();
    }

    function displayContactDetails(contact, displayElement) {
        if (contact) {
            displayElement.innerHTML = `
                <p class="text-xs text-gray-600">${contact.ADDRESS || ''}</p>
                <p class="text-xs text-gray-600">${contact.CITY || ''}, ${contact.STATE || ''} - ${contact.PINCODE || ''}</p>
                <p class="text-xs text-gray-600">Ph: ${contact.MOBILE || ''}</p>
            `;
        } else {
            displayElement.innerHTML = `<span class="italic text-gray-500">No details found.</span>`;
        }
    }

    function setupAutocomplete(inputElement, resultsElement, displayElement, type) {
        let currentResults = [];
        let highlightedIndex = 0;

        function applySelection(index) {
            if (index < 0 || index >= currentResults.length) return false;
            const item = currentResults[index];
            if (item.isAddNew) {
                if (window.openAddContactModal) {
                    window.openAddContactModal(type, inputElement, displayElement);
                }
                resultsElement.classList.add('hidden');
                return true;
            }
            const contact = item.contact;
            if (!contact) return false;

            inputElement.value = contact.NAME;
            displayContactDetails(contact, displayElement);
            if (type === 'sender') {
                selectedContacts.sender = contact;
                originPincodeInput.value = contact.PINCODE || '';
                _syncBookingNotifyCheckboxes(selectedCustomerDetails);
            } else {
                selectedContacts.receiver = contact;
                destPincodeInput.value = contact.PINCODE || '';
                if (carrierSelect && contact.CARRIER) carrierSelect.value = contact.CARRIER;
                populateModeDropdown(contact.ZONE);
            }
            resultsElement.classList.add('hidden');
            revalidateMode();
            updateDisplayTables();
            checkMainDetailsAndToggleInputs();
            return true;
        }

        function updateHighlight(newIndex) {
            if (currentResults.length === 0) return;
            highlightedIndex = (newIndex + currentResults.length) % currentResults.length;
            currentResults.forEach((item, idx) => {
                if (idx === highlightedIndex) {
                    item.el.classList.add('active');
                    item.el.scrollIntoView({ block: 'nearest' });
                } else {
                    item.el.classList.remove('active');
                }
            });
        }

        function renderResults(filteredList) {
            resultsElement.innerHTML = '';
            currentResults = [];
            highlightedIndex = 0;

            filteredList.forEach((contact, idx) => {
                const li = document.createElement('li');
                li.className = 'ac-contact-item group';
                
                const textSpan = document.createElement('div');
                textSpan.className = 'ac-contact-text';

                // Line 1: Name
                const nameDiv = document.createElement('div');
                nameDiv.className = 'ac-contact-name';
                nameDiv.textContent = contact.NAME || '';
                textSpan.appendChild(nameDiv);

                // Line 2: Address
                const addrDiv = document.createElement('div');
                addrDiv.className = 'ac-contact-address';
                addrDiv.textContent = contact.ADDRESS || 'No street address';
                textSpan.appendChild(addrDiv);

                // Line 3: Destination & Mobile
                const metaDiv = document.createElement('div');
                metaDiv.className = 'ac-contact-meta';
                
                const locSpan = document.createElement('span');
                const locParts = [];
                if (contact.CITY) locParts.push(contact.CITY);
                if (contact.PINCODE) locParts.push(contact.PINCODE);
                locSpan.textContent = locParts.join(' - ') || 'N/A';
                metaDiv.appendChild(locSpan);

                if (contact.MOBILE) {
                    const dotSpan = document.createElement('span');
                    dotSpan.className = 'ac-contact-divider';
                    dotSpan.textContent = '•';
                    metaDiv.appendChild(dotSpan);

                    const mobSpan = document.createElement('span');
                    mobSpan.className = 'ac-contact-mobile';
                    mobSpan.textContent = `Ph: ${contact.MOBILE}`;
                    metaDiv.appendChild(mobSpan);
                }
                textSpan.appendChild(metaDiv);

                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'ac-edit-btn';
                editBtn.title = 'Edit contact';
                editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="m5.433 13.917 1.262-3.155A4 4 0 0 1 7.58 9.42l6.92-6.918a2.121 2.121 0 0 1 3 3l-6.92 6.918c-.383.383-.84.685-1.343.886l-3.154 1.262a.5.5 0 0 1-.65-.65Z"/></svg>';
                editBtn.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (window.openEditContactModal) {
                        window.openEditContactModal(contact, type, inputElement, displayElement);
                    } else if (window.openAddContactModal) {
                        window.openAddContactModal(type, inputElement, displayElement, contact);
                    }
                    resultsElement.classList.add('hidden');
                });

                li.appendChild(textSpan);
                li.appendChild(editBtn);

                // Pre-select and highlight the top result by default
                if (idx === 0) {
                    li.classList.add('active');
                }

                li.addEventListener('mousedown', (e) => {
                    // Only select if not clicking on the edit button
                    if (!e.target.closest('button')) {
                        e.preventDefault();
                        applySelection(idx);
                    }
                });
                resultsElement.appendChild(li);
                currentResults.push({ isAddNew: false, contact, el: li });
            });

            // Add '+ Add New Contact' row
            const addNewLi = document.createElement('li');
            addNewLi.className = 'p-2 bg-gray-50 text-gray-700 font-semibold cursor-pointer hover:bg-gray-100 transition-colors border-t border-gray-200';
            addNewLi.textContent = '+ Add New Contact';
            const addIndex = currentResults.length;
            if (filteredList.length === 0) {
                addNewLi.classList.add('active', 'bg-blue-100', 'text-blue-900');
            }
            addNewLi.addEventListener('mousedown', (e) => {
                e.preventDefault();
                applySelection(addIndex);
            });
            resultsElement.appendChild(addNewLi);
            currentResults.push({ isAddNew: true, contact: null, el: addNewLi });

            resultsElement.classList.remove('hidden');
        }

        inputElement.addEventListener('input', () => {
            const query = inputElement.value.trim().toLowerCase();
            resultsElement.innerHTML = '';
            resultsElement.classList.add('hidden');
            currentResults = [];

            if (type === 'sender') {
                selectedContacts.sender = null;
                _syncBookingNotifyCheckboxes(selectedCustomerDetails);
            }
            if (type === 'receiver') {
                selectedContacts.receiver = null;
                populateModeDropdown(null);
            }
            updateDisplayTables();
            checkMainDetailsAndToggleInputs();

            if (query.length < 1 || !appData.B2B2C) return;
            const customerCode = selectedCustomerDetails.CODE;
            if (!customerCode) return;

            const customerSpecificContacts = Object.values(appData.B2B2C).filter(contact => contact.CODE === customerCode);
            const filteredResults = customerSpecificContacts.filter(contact =>
                (contact.NAME && contact.NAME.toLowerCase().includes(query)) ||
                (contact.PINCODE && contact.PINCODE.toString().includes(query)) ||
                (contact.CITY && contact.CITY.toLowerCase().includes(query)) ||
                (contact.MOBILE && contact.MOBILE.toString().includes(query)) ||
                (contact.ADDRESS && contact.ADDRESS.toLowerCase().includes(query))
            );

            // Sort so items starting with query are listed at the very top
            filteredResults.sort((a, b) => {
                const aName = (a.NAME || '').toLowerCase().startsWith(query);
                const bName = (b.NAME || '').toLowerCase().startsWith(query);
                if (aName && !bName) return -1;
                if (!aName && bName) return 1;
                return 0;
            });

            renderResults(filteredResults);
        });

        inputElement.addEventListener('keydown', (e) => {
            if (resultsElement.classList.contains('hidden') || currentResults.length === 0) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                updateHighlight(highlightedIndex + 1);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                updateHighlight(highlightedIndex - 1);
            } else if (e.key === 'Enter' || e.key === 'Tab') {
                if (currentResults.length > 0) {
                    e.preventDefault();
                    const success = applySelection(highlightedIndex);
                    if (success) {
                        // Advance focus to next field
                        if (type === 'sender' && receiverNameInput) {
                            receiverNameInput.focus();
                        } else if (type === 'receiver') {
                            if (actualWeightInput && actualWeightInput.offsetParent !== null) {
                                actualWeightInput.focus();
                            } else if (transportTypeSelect) {
                                transportTypeSelect.focus();
                            }
                        }
                    }
                }
            } else if (e.key === 'Escape') {
                resultsElement.classList.add('hidden');
            }
        });

        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            if (!inputElement.contains(e.target) && !resultsElement.contains(e.target)) {
                resultsElement.classList.add('hidden');
            }
        });
    }

    
    function lookupModeName(shortCode) {
        if (!appData.MODES || !shortCode) return shortCode;
        const modeEntry = appData.MODES[shortCode];
        return modeEntry ? modeEntry.MODE : shortCode;
    }

    function lookupContactName(uid) {
        if (!appData.B2B2C || !uid) return 'N/A';
        const contact = appData.B2B2C[uid];
        return contact ? contact.NAME : uid;
    }



    window.boShowInfo = (ref) => {
        const p = _boGetParts(ref); if (!p) return;

        // set globals that shipments render functions depend on
        currentSelectedRef = ref;
        allOrders          = Object.values(appData.ORDERS || {});

        // wire ui references to modal containers (shipments bootstrap didn't run here)
        ui.documentCenterContainer  = document.getElementById('documentCenterContainer');
        ui.shipmentDetailsContainer = document.getElementById('shipmentDetailsContainer');
        ui.productBoxDetailsContainer = document.getElementById('productBoxDetailsContainer');
        ui.trackingStatusContainer  = document.getElementById('trackingStatusContainer');
        ui.consignorDetailsContainer = document.getElementById('boInfoConsignor');
        ui.consigneeDetailsContainer = document.getElementById('boInfoConsignee');
        ui.trackingHistoryContainer  = document.getElementById('trackingHistoryContainer');

        // render all panes
        renderDocumentCenter(p.order);
        renderShipmentDetails(p.order);
        renderPartyDetails('Consignor', p.cnor?.NAME || p.order.CONSIGNOR, p.order.ORIGIN_CITY, p.cnor?.PINCODE || p.order.ORIGIN_PINCODE, p.cnor?.ADDRESS || '', p.cnor?.MOBILE || '', ui.consignorDetailsContainer);
        renderPartyDetails('Consignee', p.cnee?.NAME || p.order.CONSIGNEE, p.order.DEST_CITY,   p.cnee?.PINCODE || p.order.DEST_PINCODE,   p.cnee?.ADDRESS || '', p.cnee?.MOBILE || '', ui.consigneeDetailsContainer);
        renderProductAndBoxDetails(p.order);
        renderTrackingStatus(p.order);

        document.getElementById('boInfoModal').classList.remove('hidden');
    };

    document.getElementById('boInfoModalClose').addEventListener('click', () => {
        document.getElementById('boInfoModal').classList.add('hidden');
    });
    document.getElementById('boInfoModal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('boInfoModal'))
            document.getElementById('boInfoModal').classList.add('hidden');
    });

    window.boEditOrder = (ref) => {
        if (typeof prefillEditOrder === 'function') {
            // Already on BookOrder.html — prefill directly
            prefillEditOrder(ref);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            // Coming from another page
            sessionStorage.setItem('editOrderRef', ref);
            window.location.href = 'BookOrder.html';
        }
    };
    window.boDeleteOrder = async (ref) => {
        if (!confirm(`Delete order ${ref}? This cannot be undone.`)) return;
        try {
            await deleteOrder(ref);   // OTP auto-asked inside callApi
        } catch(e) {
            if (e.message !== 'OTP action cancelled') alert('Delete failed: ' + e.message);
        }
    };

    function _boSetupMaps() {
        b2b2cDataMap.clear();
        modesDataMap.clear();
        carriersDataMap.clear();
        productDataMap.clear();
        multiboxDataMap.clear();
        uploadsDataMap.clear();
        Object.values(appData.B2B2C    || {}).forEach(c => b2b2cDataMap.set(c.UID, c));
        Object.values(appData.MODES    || {}).forEach(m => modesDataMap.set(m.SHORT, m.MODE));
        Object.values(appData.CARRIERS || {}).forEach(c => carriersDataMap.set(c.COMPANY_CODE, c.COMPANY_NAME));
        Object.values(appData.PRODUCTS || {}).forEach(p => { const r = String(p.REFERENCE); if (!r) return; if (!productDataMap.has(r)) productDataMap.set(r, []); productDataMap.get(r).push(p); });
        Object.values(appData.MULTIBOX || {}).forEach(b => { const r = String(b.REFERENCE); if (!r) return; if (!multiboxDataMap.has(r)) multiboxDataMap.set(r, []); multiboxDataMap.get(r).push(b); });
        Object.values(appData.UPLOADS  || {}).forEach(u => { const r = String(u.REFERENCE); if (!r) return; if (!uploadsDataMap.has(r)) uploadsDataMap.set(r, []); uploadsDataMap.get(r).push(u); });
    }

    function _boGetParts(ref) {
        _boSetupMaps();
        const order = Object.values(appData.ORDERS || {}).find(o => String(o.REFERENCE) === String(ref));
        if (!order) return null;
        const branchMap = new Map();
        Object.values(appData.BRANCHES || {}).forEach(b => { if (b.BRANCH_CODE) branchMap.set(b.BRANCH_CODE, b); });
        return {
            order,
            cnor:   b2b2cDataMap.get(order.CONSIGNOR),
            cnee:   b2b2cDataMap.get(order.CONSIGNEE),
            prods:  productDataMap.get(String(ref))  || [],
            boxes:  multiboxDataMap.get(String(ref)) || [],
            branch: branchMap.get(order.BRANCH),
            awb:    order.AWB_NUMBER || ref
        };
    }

    window.boPrintAll = (ref) => {
        const p = _boGetParts(ref); if (!p) return;
        const pieces = p.boxes.length > 0 ? p.boxes.length : (p.order.PIECS || 1);
        const layout = window._labelLayout || '4up-portrait';
        const isPortrait = layout === '4up-portrait';
        const pageStyle = `<style>
            @page label-page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}
            @page doc-page{size:A4 portrait;margin:8mm;}
            .label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}
            ${isPortrait ? `
            .label-logo{font-size:13px!important;}
            .label-cell{padding:2px 4px!important;font-size:10px!important;}
            .label-row:nth-child(1) .label-cell{font-size:10px!important;}
            .label-row:nth-child(2) .label-cell{font-size:11px!important;}
            .font-xxl{font-size:18px!important;}
            .label-header-sm{font-size:8px!important;}
            .barcode-container{padding:2px 6px!important;}
            .barcode-container svg{height:55px!important;width:100%!important;}
            .barcode-number{font-size:12px!important;letter-spacing:1px!important;}
            .label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}
            .consignee-details div:nth-child(2){font-size:20px!important;}
            .consignee-details div:nth-child(3){font-size:14px!important;}
            .consignee-details div:nth-child(4){font-size:14px!important;}
            ` : ''}
            .label-section{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;page:label-page;}
            .receipt-wrapper,.ps-wrapper{page-break-before:always;break-before:always;page:doc-page;}</style>`;
        let labelHtml = pageStyle + getLabelStyles() + '<div class="label-section">';
        if (p.boxes.length > 0) {
            for (let i = 0; i < pieces; i++) { labelHtml += buildLabel(p.order, p.cnor, p.cnee, p.prods, p.boxes, { type:'box', index:i }); }
            labelHtml += buildLabel(p.order, p.cnor, p.cnee, p.prods, p.boxes, { type:'summary' });
        } else {
            labelHtml += buildLabel(p.order, p.cnor, p.cnee, p.prods, [], { type:'box', index:0 });
        }
        labelHtml += '</div>';
        const html = labelHtml
            + buildReceipt(p.order, p.cnor, p.cnee, p.prods, p.branch)
            + buildPOD(p.order, p.cnor, p.cnee, p.prods, p.branch)
            + buildOfficeCopy(p.order, p.cnor, p.cnee, p.prods, p.branch)
            + buildDocsAndBox(p.order, p.cnor, p.cnee, p.prods, p.boxes);
        _openInNewTab(`All Docs - ${p.awb}`, html);
    };

    window.boPrint = (type, ref) => {
        const p = _boGetParts(ref); if (!p) return;
        if (type === 'label') {
            const pieces = p.boxes.length > 0 ? p.boxes.length : (p.order.PIECS || 1);
            const layout = window._labelLayout || '4up-portrait';
            const isPortrait = layout === '4up-portrait';
            const pageStyle = `<style>@page{size:A4 ${isPortrait?'portrait':'landscape'};margin:8mm;}body{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;align-content:flex-start;row-gap:${isPortrait?'6mm':'0'};column-gap:0;margin:0;padding:0;}.label-wrapper{width:${isPortrait?'48.5%':'49%'};max-width:${isPortrait?'48.5%':'49%'}!important;border:1px solid #000!important;box-shadow:none!important;margin:0;padding:0;box-sizing:border-box;page-break-inside:avoid;height:${isPortrait?'136mm':'192mm'}!important;display:flex;flex-direction:column;overflow:hidden;}${isPortrait ? `.label-logo{font-size:13px!important;}.label-cell{padding:2px 4px!important;font-size:10px!important;}.label-row:nth-child(1) .label-cell{font-size:10px!important;}.label-row:nth-child(2) .label-cell{font-size:11px!important;}.font-xxl{font-size:18px!important;}.label-header-sm{font-size:8px!important;}.barcode-container{padding:2px 6px!important;}.barcode-container svg{height:55px!important;width:100%!important;}.barcode-number{font-size:12px!important;letter-spacing:1px!important;}.label-table td,.label-table th{padding:1px 3px!important;font-size:9px!important;}.consignee-details div:nth-child(2){font-size:20px!important;}.consignee-details div:nth-child(3){font-size:14px!important;}.consignee-details div:nth-child(4){font-size:14px!important;}` : ''}</style>`;
            let html = pageStyle + getLabelStyles();
            if (p.boxes.length > 0) {
                for (let i = 0; i < pieces; i++) { html += buildLabel(p.order, p.cnor, p.cnee, p.prods, p.boxes, { type:'box', index:i }); }
                html += buildLabel(p.order, p.cnor, p.cnee, p.prods, p.boxes, { type:'summary' });
            } else {
                html += buildLabel(p.order, p.cnor, p.cnee, p.prods, [], { type:'box', index:0 });
            }
            _openInNewTab(`Label - ${p.awb}`, html);
        }
        else if (type === 'receipt')  _openInNewTab(`Receipt - ${p.awb}`,     buildReceipt(p.order, p.cnor, p.cnee, p.prods, p.branch));
        else if (type === 'pod')      _openInNewTab(`POD - ${p.awb}`,         buildPOD(p.order, p.cnor, p.cnee, p.prods, p.branch));
        else if (type === 'office')   _openInNewTab(`Office Copy - ${p.awb}`, buildOfficeCopy(p.order, p.cnor, p.cnee, p.prods, p.branch));
        else if (type === 'docs')     _openInNewTab(`Docs+Box - ${p.awb}`,    buildDocsAndBox(p.order, p.cnor, p.cnee, p.prods, p.boxes));
    };

    // --- EDIT ORDER ---
    let editOrderRef = null;

    async function prefillEditOrder(ref) {
        editOrderRef = ref;
        sessionStorage.removeItem('editOrderRef');

        const order = Object.values(appData.ORDERS || {}).find(o => String(o.REFERENCE) === String(ref));
        if (!order) { showNotification('Order not found: ' + ref, 'error'); return; }

        const boxes    = Object.values(appData.MULTIBOX  || {}).filter(b => String(b.REFERENCE) === String(ref));
        const prods    = Object.values(appData.PRODUCTS  || {}).filter(p => String(p.REFERENCE) === String(ref));

        // Show edit banner
        const banner = document.createElement('div');
        banner.id = 'editOrderBanner';
        banner.className = 'p-2 text-sm text-center font-semibold bg-yellow-100 text-yellow-800 border-b border-yellow-300';
        banner.textContent = 'Editing Order: ' + ref;
        document.querySelector('main')?.prepend(banner);

        // Change Book button
        if (bookButton) {
            bookButton.textContent = 'Update Order';
        }

        // Fill date
        if (orderDateInput && order.ORDER_DATE) orderDateInput.value = fmtDate(order.ORDER_DATE, 'input');

        // Fill customer
        if (customerNameSelect && order.CODE) {
            customerNameSelect.value = order.CODE;
            handleCustomerSelectionChange();
        }

        // Fill AWB + carrier
        if (document.getElementById('awb')) document.getElementById('awb').value = order.AWB_NUMBER || '';
        await new Promise(r => setTimeout(r, 300));
        if (carrierSelect) carrierSelect.value = order.CARRIER || '';

        // Fill mode
        if (transportTypeSelect) { transportTypeSelect.value = order.MODE || ''; transportTypeSelect.dispatchEvent(new Event('change')); }

        // Fill payments
        document.getElementById('payment_global').checked = order.GLOBAL === 'Yes';
        document.getElementById('payment_topay').checked  = order.TOPAY  === 'Yes';
        document.getElementById('payment_cod').checked    = order.COD    === 'Yes';
        document.getElementById('payment_fov').checked    = order.FOV    === 'Yes';

        // Fill sender (consignor)
        const cnor = Object.values(appData.B2B2C || {}).find(c => c.UID === order.CONSIGNOR);
        if (cnor && senderNameInput) {
            senderNameInput.value = cnor.NAME || '';
            selectedContacts.sender = cnor;
            originPincodeInput.value = cnor.PINCODE || '';
            senderDetailsDisplay.innerHTML = `<div class=text-sm><strong>${cnor.NAME}</strong><br>${cnor.ADDRESS||''}, ${cnor.CITY||''} - ${cnor.PINCODE||''}<br>${cnor.MOBILE||''}</div>`;
        }

        // Fill receiver (consignee)
        const cnee = Object.values(appData.B2B2C || {}).find(c => c.UID === order.CONSIGNEE);
        if (cnee && receiverNameInput) {
            receiverNameInput.value = cnee.NAME || '';
            selectedContacts.receiver = cnee;
            destPincodeInput.value = cnee.PINCODE || '';
            receiverDetailsDisplay.innerHTML = `<div class=text-sm><strong>${cnee.NAME}</strong><br>${cnee.ADDRESS||''}, ${cnee.CITY||''} - ${cnee.PINCODE||''}<br>${cnee.MOBILE||''}</div>`;
            populateModeDropdown(cnee.ZONE);
            transportTypeSelect.value = order.MODE || '';
        }

        // Fill multibox
        consignmentBoxes = boxes.map((b, i) => ({
            boxNum:       b.BOX_NUM || (i + 1),
            actualWeight: parseFloat(b.WEIGHT)  || 0,
            length:       parseFloat(b.LENGTH)  || 0,
            breadth:      parseFloat(b.BREADTH) || 0,
            height:       parseFloat(b.HIGHT)   || 0,
            volWeight:    parseFloat(b.VOLUME)  || 0,
            chargeWeight: parseFloat(b.CHG_WT)  || 0,
        }));

        // Fill products
        consignmentProducts = prods.filter(p => p.DOC_TYPE !== 'EWB').map(p => ({
            name:     p.PRODUCT    || '',
            hsnCode:  p.HSN_CODE   || '',
            qty:      parseFloat(p.QTY) || 1,
            docNo:    p.DOC_NUMBER || '',
            ewayBill: p.EWAY_IF ? String(p.EWAY_IF) : '',
            type:     p.DOC_TYPE   || 'INV',
            amount:   parseFloat(p.AMOUNT) || 0,
        }));

        renderMultiboxTable();
        renderProductTable();
        // In edit mode — unlock all fields so user can edit freely
        setBookingFieldsLocked(false);
        toggleWeightProductEntry(false);
        // Enable dox mode if any product is DOX
        const isDoxOrder = consignmentProducts.some(p => p.type === 'DOX');
        if (isDoxOrder) {
            document.getElementById('payment_global').checked = true;
            document.getElementById('payment_global').dispatchEvent(new Event('change'));
        }
        updateDisplayTables();
    }

function renderLastBooked(ref) {
        const section = document.getElementById('lastBookedSection');
        const card    = document.getElementById('lastBookedCard');
        if (!section || !card) return;
        const order = Object.values(appData.ORDERS || {}).find(o => String(o.REFERENCE) === String(ref));
        if (!order) return;
        const cnor = lookupContactName(order.CONSIGNOR);
        const cnee = lookupContactName(order.CONSIGNEE);
        card.innerHTML = `
            <div style="padding:0.75rem;border-radius:0.5rem;border:1px solid #e5e7eb;line-height:1.6;">
                <div class="bo-li-wrap">
                    <div class="bo-li-main">
                        <div style="flex:1;min-width:0;">
                            <strong style="color:#4338ca;display:block;font-size:0.875rem;font-weight:600;">${order.AWB_NUMBER || 'No AWB'}</strong>
                            <span style="font-size:0.75rem;color:#6b7280;">${cnor} &rarr; ${cnee}</span>
                            <div class="bo-li-grid" style="margin-top:4px;">
                                <span><span style="color:#9ca3af;">Ref</span> <b>${ref}</b></span>
                                <span><span style="color:#9ca3af;">Date</span> <b>${fmtDate(order.ORDER_DATE)}</b></span>
                                <span><span style="color:#9ca3af;">Dest</span> <b>${order.DEST_CITY || 'N/A'} ${order.DEST_PINCODE || ''}</b></span>
                                <span><span style="color:#9ca3af;">Carrier</span> <b>${order.CARRIER || 'N/A'}</b></span>
                                <span><span style="color:#9ca3af;">Mode</span> <b>${lookupModeName(order.MODE) || order.MODE || 'N/A'}</b></span>
                                <span><span style="color:#9ca3af;">TAT</span> <b>${order.TAT || 'N/A'}</b></span>
                                <span><span style="color:#9ca3af;">Zone</span> <b>${order.ZONE || 'N/A'}</b></span>
                                <span><span style="color:#9ca3af;">Wt</span> <b>${order.WEIGHT || 0} kg</b></span>
                                <span><span style="color:#9ca3af;">ChgWt</span> <b>${order.CHG_WT ? parseFloat(order.CHG_WT).toFixed(2) : '0.00'} kg</b></span>
                                <span><span style="color:#9ca3af;">Pcs</span> <b>${order.PIECS || 0}</b></span>
                                <span><span style="color:#9ca3af;">Value</span> <b>&#8377;${order.VALUE ? parseFloat(order.VALUE).toFixed(2) : '0.00'}</b></span>
                                ${(order.COD && parseFloat(order.COD) > 0) ? `<span><span style="color:#9ca3af;">COD</span> <b>${order.COD}</b></span>` : ''}
                                ${(order.TOPAY && order.TOPAY !== 'No') ? `<span><span style="color:#9ca3af;">ToPay</span> <b>${order.TOPAY}</b></span>` : ''}
                                ${(order.FOV && parseFloat(order.FOV) > 0) ? `<span><span style="color:#9ca3af;">FOV</span> <b>${order.FOV}</b></span>` : ''}
                            </div>
                        </div>
                        <div class="bo-li-btns">
                            <div class="bo-action-row">
                                ${!isClient ? `<button onclick="boEditOrder('${ref}')" title="Edit" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#6b7280;border-radius:4px;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>` : ''}
                                ${canDelete ? `<button onclick="boDeleteOrder('${ref}')" title="Delete" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#ef4444;border-radius:4px;" onmouseover="this.style.background='#fef2f2'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></button>` : ''}
                                <button onclick="boPrintAll('${ref}')" title="Print All" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#6b7280;border-radius:4px;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg></button>
                                <button onclick="boShowInfo('${ref}')" title="Info" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#4338ca;border-radius:4px;" onmouseover="this.style.background='#eef2ff'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></button>
                                <button onclick="window.miniUploader?.setReference('${ref}')" title="Upload" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#15803d;border-radius:4px;" onmouseover="this.style.background='#f0fdf4'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg></button>
                            </div>
                            <div class="bo-print-row">
                                <button onclick="boPrint('receipt','${ref}')"  style="padding:3px 5px;border:none;background:#f9fafb;cursor:pointer;color:#6b7280;border-radius:4px;font-size:0.6rem;font-weight:600;" onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f9fafb'">RCP</button>
                                <button onclick="boPrint('label','${ref}')"    style="padding:3px 5px;border:none;background:#f9fafb;cursor:pointer;color:#6b7280;border-radius:4px;font-size:0.6rem;font-weight:600;" onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f9fafb'">LBL</button>
                                <button onclick="boPrint('pod','${ref}')"      style="padding:3px 5px;border:none;background:#f9fafb;cursor:pointer;color:#6b7280;border-radius:4px;font-size:0.6rem;font-weight:600;" onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f9fafb'">POD</button>
                                <button onclick="boPrint('office','${ref}')"   style="padding:3px 5px;border:none;background:#f9fafb;cursor:pointer;color:#6b7280;border-radius:4px;font-size:0.6rem;font-weight:600;" onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f9fafb'">OFC</button>
                                <button onclick="boPrint('docs','${ref}')"     style="padding:3px 5px;border:none;background:#f9fafb;cursor:pointer;color:#6b7280;border-radius:4px;font-size:0.6rem;font-weight:600;" onmouseover="this.style.background='#e5e7eb'" onmouseout="this.style.background='#f9fafb'">DOC+BOX</button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>`;
        section.classList.remove('hidden');
        lastBookedRef = ref;
    }

    async function waitForRefInOrders(ref, timeoutMs = 15000) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            if (appData.ORDERS && Object.values(appData.ORDERS).some(o => String(o.REFERENCE) === String(ref))) return true;
            await new Promise(r => setTimeout(r, 500));
        }
        return false;
    }

    // --- MAIN INITIALIZATION & EVENT LISTENERS ---

    if (isClient) {
        const awbInput = document.getElementById('awb');
        awbInput?.closest('.relative.flex-grow')?.classList.add('hidden');
        if (getAwbBtn) getAwbBtn.classList.add('hidden');
    }

    window.addEventListener('appDataLoaded', (e) => initializeAppLogic(e.detail));
    window.addEventListener('appDataRefreshed', (e) => handleDataRefresh(e.detail));

    // --- CALC HISTORY ---
    async function loadCalcHistory() { window._loadCalcHistory = loadCalcHistory;
        const listEl = document.getElementById('calcHistoryList');
        if (!listEl || !window.appDB) return;
        try {
            const all = await window.IndexedDBManager.getAll('CALC_HISTORY');
            if (!all || !all.length) { listEl.innerHTML = '<li class="text-center text-gray-500 text-sm">No history yet.</li>'; return; }
            all.sort((a, b) => b.TIME_STAMP - a.TIME_STAMP);
            listEl.innerHTML = '';
            all.forEach(c => {
                const li = document.createElement('li');
                li.style.cssText = 'padding:0.75rem;border-radius:0.5rem;border:1px solid #e5e7eb;line-height:1.6;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;';
                li.innerHTML = `
                    <div style="flex:1;min-width:0;font-size:0.75rem;color:#374151;">
                        <strong style="color:#4338ca;font-size:0.875rem;">${c.customer_name || 'N/A'}</strong>
                        <span style="color:#6b7280;"> &mdash; ${fmtDate(c.TIME_STAMP, 'full')}</span>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;">
                            <span>Mode: <b>${c.transport_type || 'N/A'}</b></span>
                            <span>Wt: <b>${c.display_chg_wt || '---'}</b></span>
                            <span>Total: <b>${c.display_total || '---'}</b></span>
                            <span>${c.origin_pincode || '?'} &rarr; ${c.dest_pincode || '?'}</span>
                        </div>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:3px;flex-shrink:0;">
                        <button onclick="calcHistoryBookIt('${c.CALC_UID}')"  style="padding:3px 8px;border:none;background:#15803d;color:#fff;border-radius:4px;font-size:0.65rem;cursor:pointer;">Book It</button>
                        <button onclick="calcHistoryLoad('${c.CALC_UID}')"    style="padding:3px 8px;border:none;background:#1d4ed8;color:#fff;border-radius:4px;font-size:0.65rem;cursor:pointer;">Load</button>
                        <button onclick="calcHistoryDelete('${c.CALC_UID}')" style="padding:3px 8px;border:none;background:#dc2626;color:#fff;border-radius:4px;font-size:0.65rem;cursor:pointer;">Delete</button>
                    </div>`;
                listEl.appendChild(li);
            });
        } catch(e) { console.warn('Calc history load failed', e); }
    }

    window.calcHistoryBookIt = async (calcUid) => {
        const all = await window.IndexedDBManager.getAll('CALC_HISTORY');
        const rec = all.find(c => c.CALC_UID === calcUid);
        if (rec) { localStorage.setItem('calcToBook', JSON.stringify(rec)); window.location.href = 'BookOrder.html'; }
    };

    window.calcHistoryLoad = async (calcUid) => {
        const all = await window.IndexedDBManager.getAll('CALC_HISTORY');
        const rec = all.find(c => c.CALC_UID === calcUid);
        if (!rec) return;
        customerNameSelect.value = rec.customer_name || '';
        customerNameSelect.dispatchEvent(new Event('change'));
        if (originPincodeInput) originPincodeInput.value = rec.origin_pincode || '';
        if (destPincodeInput)   destPincodeInput.value   = rec.dest_pincode   || '';
        if (destPincodeInput)   destPincodeInput.dispatchEvent(new Event('input'));
        orderDateInput.value = rec.order_date || '';
        document.getElementById('payment_global').checked = !!rec.payment_global;
        document.getElementById('payment_topay').checked  = !!rec.payment_topay;
        document.getElementById('payment_cod').checked    = !!rec.payment_cod;
        document.getElementById('payment_fov').checked    = !!rec.payment_fov;
        consignmentBoxes    = rec.boxes    || [];
        consignmentProducts = rec.products || [];
        renderMultiboxTable();
        renderProductTable();
        setTimeout(() => { transportTypeSelect.value = rec.transport_type || ''; transportTypeSelect.dispatchEvent(new Event('change')); }, 500);
    };

    window.calcHistoryDelete = async (calcUid) => {
        if (!confirm('Delete this calculation?')) return;
        const tx = window.appDB.db.transaction(['CALC_HISTORY'], 'readwrite');
        tx.objectStore('CALC_HISTORY').delete(calcUid);
        tx.oncomplete = loadCalcHistory;
    };

    window.calcHistoryClearAll = async () => {
        if (!confirm('Clear all calculation history?')) return;
        const tx = window.appDB.db.transaction(['CALC_HISTORY'], 'readwrite');
        tx.objectStore('CALC_HISTORY').clear();
        tx.oncomplete = loadCalcHistory;
    };

    window.addEventListener('indexedDBReady', loadCalcHistory);
    if (window.appDB?.db) loadCalcHistory();

    // Expose context for book-order-add-contact.js
    window.bookOrderCtx = {
        get appData()                { return appData; },
        get selectedCustomerDetails(){ return selectedCustomerDetails; },
        get selectedContacts()       { return selectedContacts; },
        get originPincodeInput()     { return originPincodeInput; },
        get destPincodeInput()       { return destPincodeInput; },
        get carrierSelect()          { return carrierSelect; },
        displayContactDetails,
        populateModeDropdown,
        revalidateMode,
        updateDisplayTables,
        checkMainDetailsAndToggleInputs,
    };

    const waitForDB = async () => {
        if (window.appDB && window.appDB.db) return;
        await new Promise(resolve => {
            const t = setTimeout(resolve, 3000);
            window.addEventListener('indexedDBReady', () => { clearTimeout(t); resolve(); }, { once: true });
        });
    };
    waitForDB().then(async () => {
        const data = await getAppData();
        if (data) initializeAppLogic({ data });
    });

    customerNameSelect.addEventListener('change', handleCustomerSelectionChange);

    transportTypeSelect.addEventListener('change', () => {
        if (!isBookingLocked) userMadeInitialModeChoice = true;
        consignmentBoxes = recalculateAllBoxWeights(consignmentBoxes, parseFloat(transportTypeSelect.options[transportTypeSelect.selectedIndex].dataset.volIngr));
        renderMultiboxTable();
        if (isBookingLocked) {
            transportTypeSelect.disabled = true;
            transportTypeSelect.classList.add('bg-gray-200', 'cursor-not-allowed');
            wasModeUnlocked = false;
            modeChangeMessage.textContent = '';
        }
        checkMainDetailsAndToggleInputs();
        updateCarrierBuyCost();
    });

    carrierSelect.addEventListener('change', () => {
        checkMainDetailsAndToggleInputs();
        updateCarrierBuyCost();
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.autocomplete-container')) {
            senderAutocompleteResults.classList.add('hidden');
            receiverAutocompleteResults.classList.add('hidden');
        }
    });

    ['order_date', 'carrier_select', 'awb', 'sender_name', 'origin_pincode', 'receiver_name', 'dest_pincode', 'transport_type'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', updateDisplayTables);
    });
    if (orderDateInput) {
        const _onOrderDateChange = () => _syncBookingNotifyCheckboxes(selectedCustomerDetails);
        orderDateInput.addEventListener('change', _onOrderDateChange);
        orderDateInput.addEventListener('input', _onOrderDateChange);
    }

    // AWB pattern validation — warns user if AWB doesn't match selected carrier/weight/mode
    // Does NOT block submission — informational only
    function validateAwbPattern() {
        const hint    = document.getElementById('bookingMessage');
        const awbVal  = document.getElementById('awb')?.value?.trim();
        if (!hint) return;
        if (!awbVal) { hint.className = 'p-2 text-sm text-center rounded-md mt-2'; hint.textContent = ''; return; }

        const carrier  = carrierSelect?.value?.trim()   || '';
        const mode     = transportTypeSelect?.value?.trim() || '';
        const weight   = parseFloat(actualWeightInput?.value || 0);
        const isCOD    = document.getElementById('payment_cod')?.checked;
        const isTopay  = document.getElementById('payment_topay')?.checked;

        // Detect carrier from AWB
        const detectedCarrier  = typeof detectCarrierFromAWB  === 'function' ? detectCarrierFromAWB(awbVal)  : null;
        // Detect product directly from AWB series — independent of form values
        const awbProduct       = typeof detectProductFromAWB  === 'function' ? detectProductFromAWB(awbVal)  : null;
        // Detect expected product from current form values
        const expectedProduct  = typeof detectProductCode === 'function' ? detectProductCode({
            CARRIER: carrier, MODE: mode, WEIGHT: weight,
            COD: isCOD ? 'Y' : '0', TOPAY: isTopay ? 'Y' : 'N', TOPAY_CHG: 0
        }) : null;

        const carrierMismatch = detectedCarrier && carrier &&
            detectedCarrier.toLowerCase() !== carrier.toLowerCase();
        const productMismatch = expectedProduct && awbProduct && expectedProduct !== awbProduct;

        if (!detectedCarrier) {
            hint.className = 'p-2 text-sm text-center rounded-md mt-2 bg-yellow-50 text-yellow-700';
            hint.textContent = '⚠ AWB pattern not recognised — verify carrier manually';
        } else if (carrierMismatch) {
            hint.className = 'p-2 text-sm text-center rounded-md mt-2 bg-red-50 text-red-600';
            hint.textContent = `⚠ AWB looks like ${detectedCarrier} but carrier selected is ${carrier}`;
        } else if (productMismatch) {
            hint.className = 'p-2 text-sm text-center rounded-md mt-2 bg-orange-50 text-orange-600';
            hint.textContent = `⚠ AWB series matches ${awbProduct} but shipment needs ${expectedProduct}`;
        } else {
            hint.className = 'p-2 text-sm text-center rounded-md mt-2 bg-green-50 text-green-600';
            hint.textContent = `✓ AWB pattern matches ${expectedProduct || detectedCarrier}`;
        }
    }

    document.getElementById('awb')?.addEventListener('blur',   validateAwbPattern);
    document.getElementById('awb')?.addEventListener('input',  validateAwbPattern);
    carrierSelect?.addEventListener('change',        validateAwbPattern);
    transportTypeSelect?.addEventListener('change',  validateAwbPattern);
    actualWeightInput?.addEventListener('input',     validateAwbPattern);
    document.getElementById('payment_cod')?.addEventListener('change',   validateAwbPattern);
    document.getElementById('payment_topay')?.addEventListener('change', validateAwbPattern);

    ['payment_global', 'payment_topay', 'payment_cod', 'payment_fov'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => {
            if (id === 'payment_global') {
                const isDox = !!document.getElementById('payment_global')?.checked;
                if (isDox) {
                    _setShipmentTypeCheckbox('');
                } else if (!document.querySelector('input[name="intl_shipment_type"]:checked')) {
                    _setShipmentTypeCheckbox('1');
                }
            }
            updateDisplayTables();
            updateAndDisplayCharges();
            if (id === 'payment_global') fetchIntlRatesIfNeeded(true);
        });
    });

    document.querySelectorAll('input[name="intl_shipment_type"]').forEach(cb => {
        cb.addEventListener('change', () => {
            if (cb.checked) {
                _setShipmentTypeCheckbox(cb.value);
            } else {
                _setShipmentTypeCheckbox('1');
            }
            const doxCb = document.getElementById('payment_global');
            if (doxCb && doxCb.checked) {
                doxCb.checked = false;
                doxCb.dispatchEvent(new Event('change'));
                return;
            }
            fetchIntlRatesIfNeeded(true);
        });
    });

    // AWB Enter handler: "E"/"EDIT" shortcut OR existing ref/AWB → EditOrder (only when form is blank)
    document.getElementById('awb')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const val = e.target.value.trim();
            if (!val) return;

            // Both shortcuts only work when the form is completely blank
            const formBlank = !customerNameSelect.value
                && !senderNameInput.value
                && !receiverNameInput.value
                && !transportTypeSelect.value
                && !carrierSelect.value
                && consignmentBoxes.length === 0
                && consignmentProducts.length === 0
                && !document.getElementById('payment_global')?.checked
                && !document.getElementById('payment_topay')?.checked
                && !document.getElementById('payment_cod')?.checked
                && !document.getElementById('payment_fov')?.checked;
            if (!formBlank) return;

            // "E" or "EDIT" (case-insensitive) → navigate to empty EditOrder
            if (/^(e|edit)$/i.test(val)) {
                e.preventDefault();
                window.location.href = 'EditOrder.html';
                return;
            }

            // Match by REFERENCE or AWB_NUMBER → prefill edit order
            if (appData.ORDERS) {
                const match = Object.values(appData.ORDERS).find(o =>
                    String(o.REFERENCE) === val || String(o.AWB_NUMBER) === val
                );
                if (match) {
                    e.preventDefault();
                    const ref = match.REFERENCE;
                    if (typeof prefillEditOrder === 'function') {
                        prefillEditOrder(ref);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    } else {
                        sessionStorage.setItem('editOrderRef', ref);
                        window.location.href = 'EditOrder.html';
                    }
                    return;
                }
            }
        }
    });

    actualWeightInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); lengthInput.focus(); } });
    lengthInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); breadthInput.focus(); } });
    breadthInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); heightInput.focus(); } });
    heightInput.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); addMultiboxEntry(); actualWeightInput.focus(); } });
    productNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); docNoInput.focus(); } });
    docNoInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ewayBillInput.focus(); } });
    ewayBillInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); amountInput.focus(); } });
    amountInput.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); addProductEntry(); productNameInput.focus(); } });

    document.getElementById('addBoxButton')?.addEventListener('click', () => { addMultiboxEntry(); actualWeightInput.focus(); });
    document.getElementById('addProductButton')?.addEventListener('click', () => { addProductEntry(); productNameInput.focus(); });

    clearMultiboxButton.addEventListener('click', () => {
        consignmentBoxes.pop();
        renderMultiboxTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            NavigationGuard.markClean();
        }
    });
    clearMultiboxButton.addEventListener('dblclick', () => {
        consignmentBoxes = [];
        renderMultiboxTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            NavigationGuard.markClean();
        }
    });
    clearProductsButton.addEventListener('click', () => {
        consignmentProducts.pop();
        renderProductTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            NavigationGuard.markClean();
        }
    });
    clearProductsButton.addEventListener('dblclick', () => {
        consignmentProducts = [];
        renderProductTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            NavigationGuard.markClean();
        }
    });
    clearAllButton.addEventListener('click', () => {
        consignmentBoxes = [];
        consignmentProducts = [];
        renderMultiboxTable();
        renderProductTable();
        setBookingFieldsLocked(false);
        NavigationGuard.markClean();
    });

    cancelButton.addEventListener('click', resetFullForm);

    const bookItButton = document.getElementById('book_it_button');
    if (bookItButton) {
        bookItButton.addEventListener('click', async () => {
            const calcUid = 'CALC_' + Date.now();
            const record = {
                CALC_UID:       calcUid,
                TIME_STAMP:     Date.now(),
                order_date:     orderDateInput.value,
                customer_name:  customerNameSelect.value,
                transport_type: transportTypeSelect.value,
                origin_pincode: originPincodeInput?.value || '',
                dest_pincode:   destPincodeInput?.value || '',
                boxes:          consignmentBoxes,
                products:       consignmentProducts,
                payment_global: document.getElementById('payment_global').checked,
                payment_topay:  document.getElementById('payment_topay').checked,
                payment_cod:    document.getElementById('payment_cod').checked,
                payment_fov:    document.getElementById('payment_fov').checked,
                display_weight: document.getElementById('display_weight').textContent,
                display_chg_wt: document.getElementById('display_chg_wt').textContent,
                display_total:  document.getElementById('display_total').textContent,
            };
            if (window.appDB) await window.appDB.putSheet('CALC_HISTORY', { [calcUid]: record });
            localStorage.setItem('calcToBook', JSON.stringify(record));
            window.location.href = 'BookOrder.html';
        });
    }

    bookButton.addEventListener('click', async () => {
        bookingMessage.textContent = '';
        bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2';
        if (!areMainDetailsComplete() || (consignmentBoxes.length === 0 && consignmentProducts.length === 0)) {
            bookingMessage.textContent = 'Please fill all required fields (Customer, Sender, Receiver, Mode, Carrier) and add at least one box or product.';
            bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100';
            return;
        }
        bookButton.disabled = true;
        if (editOrderRef) {
            bookButton.textContent = 'Updating...';
            try {
                const savedEditRef = editOrderRef;
                const payload = buildEditPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, editOrderRef, selectedCustomerDetails.BILL_CYCLE);
                await submitEditOrder(payload);   // OTP auto-asked inside callApi
                bookingMessage.textContent = `Updated! Ref: ${savedEditRef} — waiting for server confirmation...`;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-blue-700 bg-blue-50';
                editOrderRef = null;
                document.getElementById('editOrderBanner')?.remove();
                bookButton.style.backgroundColor = '';
                bookButton.textContent = 'Book';
                resetForNextBooking();
                const confirmed = await waitForRefInOrders(savedEditRef);
                if (confirmed) {
                    bookingMessage.textContent = `Order ${savedEditRef} updated successfully!`;
                    bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-green-700 bg-green-100';
                    renderLastBooked(savedEditRef);
                } else {
                    bookingMessage.textContent = `Updated (Ref: ${savedEditRef}) — server confirmation pending.`;
                    bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-yellow-700 bg-yellow-50';
                }
            } catch (error) {
                bookingMessage.textContent = `Update failed: ${error.message}`;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100';
            } finally {
                bookButton.disabled = false;
                bookButton.textContent = editOrderRef ? 'Update Order' : 'Book';
            }
        } else {
            bookButton.textContent = 'Booking...';
            try {
                const payload = buildBookingPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, selectedCustomerDetails.BILL_CYCLE);
                const result = await submitBookOrder(payload);
                bookingMessage.textContent = `Booked! Ref: ${result.reference} — waiting for server confirmation...`;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-blue-700 bg-blue-50';
                resetForNextBooking();
                const confirmed = await waitForRefInOrders(result.reference);
                if (confirmed) {
                    bookingMessage.textContent = `Booked successfully! Reference: ${result.reference}`;
                    bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-green-700 bg-green-100';
                    renderLastBooked(result.reference);
                } else {
                    bookingMessage.textContent = `Booked (Ref: ${result.reference}) — server confirmation pending.`;
                    bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-yellow-700 bg-yellow-50';
                }
            } catch (error) {
                bookingMessage.textContent = `Booking failed: ${error.message}`;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100';
            } finally {
                bookButton.disabled = false;
                bookButton.textContent = 'Book';
            }
        }
    });

    if (getAwbButton) {
        getAwbButton.addEventListener('click', () => {
            bookingMessage.textContent = 'AWB fetch logic not implemented yet.';
            bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-blue-700 bg-blue-100';
        });
    }
    let _calcCountryMeta = null;

    function _getSelectedShipmentType() {
        if (document.getElementById('payment_global')?.checked) return '2';
        const checked = document.querySelector('input[name="intl_shipment_type"]:checked');
        return checked?.value || '1';
    }

    function _getSelectedShipmentTypeLabel() {
        if (document.getElementById('payment_global')?.checked) return 'Courier Document';
        const checked = document.querySelector('input[name="intl_shipment_type"]:checked');
        const label = checked?.closest('label')?.querySelector('span')?.textContent?.trim();
        return label || 'Parcel / Sample';
    }

    function _setShipmentTypeCheckbox(val) {
        const target = val == null ? '' : String(val);
        document.querySelectorAll('input[name="intl_shipment_type"]').forEach(cb => {
            cb.checked = (cb.value === target);
        });
    }

    function _setCalcMode(active) {
        _isCalcMode = !!active;
        document.getElementById('senderContactBox')?.classList.toggle('hidden', _isCalcMode);
        document.getElementById('receiverContactBox')?.classList.toggle('hidden', _isCalcMode);
        document.getElementById('calcSenderBox')?.classList.toggle('hidden', !_isCalcMode);
        document.getElementById('calcReceiverBox')?.classList.toggle('hidden', !_isCalcMode);
        const calcBtn = document.getElementById('calculate_button');
        calcBtn?.classList.toggle('active', _isCalcMode);
        if (bookButton) bookButton.disabled = _isCalcMode;
        if (_isCalcMode) {
            const origEl = document.getElementById('calc_origin_pincode');
            const ctryEl = document.getElementById('calc_dest_country');
            const zipEl = document.getElementById('calc_dest_zip');
            const cityEl = document.getElementById('calc_dest_city');
            if (origEl && !origEl.value) {
                origEl.value = (originPincodeInput?.value || selectedContacts.sender?.PINCODE || '').trim();
            }
            if (origEl && /^[0-9]{6}$/.test(origEl.value.trim())) {
                _lookupCalcOriginPin(origEl.value.trim());
            }
            if (ctryEl && !ctryEl.value && selectedContacts.receiver?.COUNTRY) {
                ctryEl.value = selectedContacts.receiver.COUNTRY;
                _resolveCalcCountryCode(ctryEl.value);
            }
            if (zipEl && !zipEl.value && selectedContacts.receiver?.PINCODE) {
                zipEl.value = selectedContacts.receiver.PINCODE;
            }
            if (cityEl && !cityEl.value && selectedContacts.receiver?.CITY) {
                cityEl.value = selectedContacts.receiver.CITY;
            }
        } else {
            _calcCountryMeta = null;
            ['calc_origin_pincode', 'calc_dest_country', 'calc_dest_zip', 'calc_dest_city'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            const infoEl = document.getElementById('calc_origin_pin_info');
            if (infoEl) infoEl.innerHTML = 'Enter 6-digit origin pincode to see City, State &amp; Zone.';
            ['calc_country_results', 'calc_zip_results', 'calc_city_results'].forEach(id => {
                document.getElementById(id)?.classList.add('hidden');
            });
        }
        checkMainDetailsAndToggleInputs();
    }

    async function _lookupCalcOriginPin(pin) {
        const infoEl = document.getElementById('calc_origin_pin_info');
        if (!infoEl) return;
        if (!/^[0-9]{6}$/.test(pin)) {
            infoEl.innerHTML = '<span class="text-gray-500">Enter 6-digit origin pincode to see City, State &amp; Zone.</span>';
            return;
        }
        infoEl.innerHTML = '<span class="text-emerald-700">Looking up pincode...</span>';
        try {
            if (typeof window.searchPin === 'function') {
                const res = await window.searchPin(pin);
                if (res && res.found) {
                    const loc = [res.CITY, res.STATE].filter(Boolean).join(', ');
                    const badges = [
                        res.ZONE ? `<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">Zone ${res.ZONE}</span>` : '',
                        res.ODA === 'Y' ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">ODA</span>' : '',
                    ].filter(Boolean).join(' ');
                    infoEl.innerHTML = `<div class="font-semibold text-gray-800">${loc || pin}</div><div class="mt-0.5 flex flex-wrap gap-1 text-[11px]">${badges || '<span class="text-emerald-700">Serviceable</span>'}</div>`;
                    return;
                }
            }
            infoEl.innerHTML = `<span class="text-amber-700">Pincode ${pin} not in local map (rate check still works)</span>`;
        } catch {
            infoEl.innerHTML = `<span class="text-gray-500">Origin: ${pin}</span>`;
        }
    }

    async function _resolveCalcCountryCode(name) {
        const q = String(name || '').trim();
        if (!q || (_calcCountryMeta && _calcCountryMeta.country_name?.toLowerCase() === q.toLowerCase())) {
            return _calcCountryMeta;
        }
        try {
            const res = await callApi(`/api/intl/countries?q=${encodeURIComponent(q)}`, {}, 'GET');
            const list = Array.isArray(res?.data) ? res.data : [];
            const exact = list.find(c => (c.country_name || '').toLowerCase() === q.toLowerCase()) || list[0];
            if (exact) {
                _calcCountryMeta = exact;
                return exact;
            }
        } catch { /* ignore */ }
        return null;
    }

    document.getElementById('calculate_button')?.addEventListener('click', async () => {
        if (!_isCalcMode) {
            _setCalcMode(true);
        }
        await fetchIntlRatesIfNeeded(true);
        updateHelperTable();
        updateAndDisplayCharges();
    });

    (function _wireCalcInputs() {
        const origEl = document.getElementById('calc_origin_pincode');
        const ctryEl = document.getElementById('calc_dest_country');
        const ctryRes = document.getElementById('calc_country_results');
        const zipEl = document.getElementById('calc_dest_zip');
        const zipRes = document.getElementById('calc_zip_results');
        const cityEl = document.getElementById('calc_dest_city');
        const cityRes = document.getElementById('calc_city_results');

        const onCalcChange = () => {
            if (!_isCalcMode) return;
            checkMainDetailsAndToggleInputs();
            fetchIntlRatesIfNeeded(false);
        };

        origEl?.addEventListener('input', () => {
            const pin = origEl.value.trim();
            _lookupCalcOriginPin(pin);
            onCalcChange();
        });

        let ctryTimer = null;
        ctryEl?.addEventListener('input', () => {
            _calcCountryMeta = null;
            onCalcChange();
            if (!ctryRes) return;
            clearTimeout(ctryTimer);
            const q = ctryEl.value.trim();
            if (q.length < 2) { ctryRes.classList.add('hidden'); ctryRes.innerHTML = ''; return; }
            ctryTimer = setTimeout(async () => {
                try {
                    const res = await callApi(`/api/intl/countries?q=${encodeURIComponent(q)}`, {}, 'GET');
                    const list = Array.isArray(res?.data) ? res.data : [];
                    if (!list.length) { ctryRes.classList.add('hidden'); return; }
                    ctryRes.innerHTML = list.slice(0, 12).map((c, i) => {
                        const nm = c.country_name || c.name || c.COUNTRY || '';
                        const sub = [c.country_code, c.isd_code ? `+${c.isd_code}` : '', c.region].filter(Boolean).join(' • ');
                        return `<li class="px-3 py-1.5 text-xs hover:bg-emerald-50 cursor-pointer border-b border-gray-100" data-idx="${i}"><div class="font-semibold text-gray-800">${nm}</div><div class="text-[11px] text-gray-500">${sub}</div></li>`;
                    }).join('');
                    ctryRes.classList.remove('hidden');
                    ctryRes.querySelectorAll('li').forEach(li => {
                        li.onclick = () => {
                            const meta = list[Number(li.dataset.idx)];
                            _calcCountryMeta = meta;
                            ctryEl.value = meta?.country_name || meta?.name || '';
                            ctryRes.classList.add('hidden');
                            if (meta && Number(meta.pincode_avail ?? 1) === 0 && zipEl) {
                                zipEl.value = '0000';
                            }
                            onCalcChange();
                        };
                    });
                } catch { ctryRes.classList.add('hidden'); }
            }, 200);
        });

        const attachIntlPinAc = (inp, resEl, paramName) => {
            let timer = null;
            inp?.addEventListener('input', () => {
                onCalcChange();
                if (!resEl) return;
                clearTimeout(timer);
                const q = inp.value.trim();
                if (q.length < 2) { resEl.classList.add('hidden'); resEl.innerHTML = ''; return; }
                timer = setTimeout(async () => {
                    const meta = _calcCountryMeta || await _resolveCalcCountryCode(ctryEl?.value);
                    if (!meta?.country_code) { resEl.classList.add('hidden'); return; }
                    try {
                        const zipParam = (paramName === 'city' && Number(meta.pincode_avail ?? 1) === 0) ? '&zipcode=0000' : '';
                        const res = await callApi(`/api/intl/pincode?country_code=${encodeURIComponent(meta.country_code)}${zipParam}&${paramName}=${encodeURIComponent(q)}`, {}, 'GET');
                        const list = Array.isArray(res?.data) ? res.data : [];
                        if (!list.length) { resEl.classList.add('hidden'); return; }
                        resEl.innerHTML = list.slice(0, 15).map((r, i) => `
                            <li class="px-3 py-1.5 text-xs hover:bg-emerald-50 cursor-pointer border-b border-gray-100" data-idx="${i}">
                                <div class="font-semibold text-gray-800">${r.city_area || r.zipcode || ''}</div>
                                <div class="text-[11px] text-gray-500">${[r.zipcode, r.state].filter(Boolean).join(' • ')}</div>
                            </li>
                        `).join('');
                        resEl.classList.remove('hidden');
                        resEl.querySelectorAll('li').forEach(li => {
                            li.onclick = () => {
                                const r = list[Number(li.dataset.idx)];
                                if (r) {
                                    if (cityEl && r.city_area) cityEl.value = r.city_area;
                                    if (zipEl && r.zipcode) zipEl.value = r.zipcode;
                                }
                                resEl.classList.add('hidden');
                                onCalcChange();
                            };
                        });
                    } catch { resEl.classList.add('hidden'); }
                }, 220);
            });
        };

        attachIntlPinAc(zipEl, zipRes, 'zipcode');
        attachIntlPinAc(cityEl, cityRes, 'city');

        document.addEventListener('click', (e) => {
            if (ctryRes && !ctryRes.contains(e.target) && e.target !== ctryEl) ctryRes.classList.add('hidden');
            if (zipRes && !zipRes.contains(e.target) && e.target !== zipEl) zipRes.classList.add('hidden');
            if (cityRes && !cityRes.contains(e.target) && e.target !== cityEl) cityRes.classList.add('hidden');
        });
    })();

    updateTimestamp();
    orderDateInput.value = fmtDate(new Date(), 'input');
    setInterval(updateTimestamp, 60000);
    updateDisplayTables();
    updateSummaryDisplay();
    toggleWeightProductEntry(true);
    checkMainDetailsAndToggleInputs();
    // expose for mobile popup bridge
    window._addMultiboxEntry      = addMultiboxEntry;
    window._addProductEntry       = addProductEntry;
    window._areMainDetailsComplete = arePartyDetailsComplete;
    window._doxRenderEntry = function(wgt, l, b, h, type) {
        const selectedModeOption = transportTypeSelect.options[transportTypeSelect.selectedIndex];
        const volIngr = parseFloat(selectedModeOption?.dataset.volIngr) || 5000;
        consignmentBoxes = recalculateAllBoxWeights([{ actualWeight: wgt, length: l, breadth: b, height: h }], volIngr);
        consignmentBoxes[0].boxNum = 1;
        consignmentProducts = [{ name: 'Documents/Papers', docNo: type, ewayBill: '', type: 'DOX', amount: 100 }];
        if (!isBookingLocked) setBookingFieldsLocked(true);
        renderMultiboxTable();
        renderProductTable();
        NavigationGuard.markDirty();
    };

    // Expose charge recalc helpers for EditOrder.html editable fields
    window.updateAndDisplayCharges = updateAndDisplayCharges;
    window.recalcTotalsFromCharges = (frightVal, otherCharges) => {
        const subtotal = frightVal + otherCharges;
        let sgst = 0, cgst = 0, igst = 0;
        // Determine within-state vs inter-state by comparing B2B.GST_CODE with Branch.GST_CODE
        let isWithinState = false;
        const customerGstCode = selectedCustomerDetails.GST_CODE;
        const branchesData = appData.BRANCHES;
        if (customerGstCode && branchesData) {
            const branchCode = selectedCustomerDetails.BRANCH;
            if (branchCode) {
                const branch = Object.values(branchesData).find(b => b.BRANCH_CODE === branchCode);
                const branchGstCode = branch?.GST_CODE;
                if (branchGstCode && branchGstCode === customerGstCode) {
                    isWithinState = true;
                }
            }
        }
        // International billing always charges 18% GST regardless of client GST_INC
        if (isWithinState) sgst = cgst = subtotal * 0.09;
        else igst = subtotal * 0.18;
        const total = subtotal + sgst + cgst + igst;
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v.toFixed(2); };
        set('display_other_chg', otherCharges);
        set('display_taxable', subtotal);
        set('display_sgst', sgst); set('display_cgst', cgst); set('display_igst', igst);
        set('display_gst_total', sgst + cgst + igst);
        set('display_total', total);
    };
    window.updateChargesFromFright = (frightVal) => {
        // Recalculate fright-dependent charges
        if (Object.keys(selectedCustomerDetails).length > 0) {
            const fuel = frightVal * (parseFloat(selectedCustomerDetails['FUEL_CHARGES']) || 0);
            const dev  = frightVal * (parseFloat(selectedCustomerDetails['DEV_CHARGES'])  || 0);
            const topayEl = document.getElementById('payment_topay');
            const topay = topayEl?.checked && selectedCustomerDetails['PCT_TOPAY_IF']
                ? Math.max(150, frightVal * parseFloat(selectedCustomerDetails['PCT_TOPAY_IF']))
                : parseFloat(document.getElementById('display_topay_chg')?.textContent) || 0;
            const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v.toFixed(2); };
            set('display_fuel_chg', fuel);
            set('display_dev_chg', dev);
            set('display_topay_chg', topay);
        }
        const otherChargeIds = ['display_fuel_chg','display_cod_chg','display_topay_chg','display_fov_chg','display_eway_chg','display_awb_chg','display_pack_chg','display_dev_chg'];
        const other = otherChargeIds.reduce((s, id) => s + (parseFloat(document.getElementById(id)?.textContent) || 0), 0);
        window.recalcTotalsFromCharges(frightVal, other);
    };
});

// Mobile popup bridge functions — called from inline onclick in HTML
window.mobileAddBox = function() {
    const isDox = document.getElementById('payment_global')?.checked;
    if (isDox) {
        const DOX_SIZES = { DL: { l:22, b:11 }, A4: { l:32, b:25 }, BG: { l:40, b:30 } };
        const wgt = parseFloat(document.getElementById('m_dox_weight').value);
        const type = ['DL','A4','BG'].find(t => document.getElementById('m_dox_' + t.toLowerCase())?.checked);
        const errEl = document.getElementById('mobileBoxError');
        if (!wgt || wgt <= 0 || !type) { errEl.textContent = 'Enter weight and select envelope type.'; errEl.classList.remove('hidden'); return; }
        if (wgt > 2) { errEl.textContent = 'Dox weight cannot exceed 2 kg.'; errEl.classList.remove('hidden'); return; }
        errEl.classList.add('hidden');
        const h = wgt <= 0.1 ? 0.5 : wgt <= 0.5 ? 1 : wgt <= 1.0 ? 2 : 3;
        const size = DOX_SIZES[type];
        if (typeof window._doxRenderEntry === 'function') window._doxRenderEntry(wgt, size.l, size.b, h, type);
        document.getElementById('m_dox_weight').value = '';
        ['m_dox_dl','m_dox_a4','m_dox_bg'].forEach(id => document.getElementById(id).checked = false);
        document.getElementById('mobileBoxPopup').classList.add('hidden');
        return;
    }
    document.getElementById('actual_weight').value = document.getElementById('m_actual_weight').value;
    document.getElementById('length').value        = document.getElementById('m_length').value;
    document.getElementById('breadth').value       = document.getElementById('m_breadth').value;
    document.getElementById('height').value        = document.getElementById('m_height').value;
    const mPcs = document.getElementById('m_pcs_count');
    const dPcs = document.getElementById('pcs_count');
    if (mPcs && dPcs) dPcs.value = mPcs.value;
    if (typeof window._addMultiboxEntry === 'function') window._addMultiboxEntry();
    const err = document.getElementById('multiboxErrorMessage').textContent;
    if (err) {
        const el = document.getElementById('mobileBoxError');
        el.textContent = err;
        el.classList.remove('hidden');
        return;
    }
    ['m_actual_weight','m_length','m_breadth','m_height'].forEach(id => document.getElementById(id).value = '');
    if (document.getElementById('m_pcs_count')) document.getElementById('m_pcs_count').value = '';
    document.getElementById('mobileBoxError').classList.add('hidden');
    // popup stays open for next entry
};

window.mobileAddProduct = function() {
    document.getElementById('product_name').value  = document.getElementById('m_product_name').value;
    document.getElementById('doc_no').value        = document.getElementById('m_doc_no').value;
    document.getElementById('eway_bill').value     = document.getElementById('m_eway_bill').value;
    document.getElementById('product_type').value  = document.getElementById('m_product_type').value;
    document.getElementById('amount').value        = document.getElementById('m_amount').value;
    if (typeof window._addProductEntry === 'function') window._addProductEntry();
    const err = document.getElementById('ewayStatusMessage').textContent;
    if (err) {
        const el = document.getElementById('mobileProdError');
        el.textContent = err;
        el.classList.remove('hidden');
        return;
    }
    ['m_doc_no','m_eway_bill','m_amount'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('m_product_name').value = (typeof selectedCustomerDetails !== 'undefined' && selectedCustomerDetails?.PRODUCT) ? selectedCustomerDetails.PRODUCT : '';
    document.getElementById('m_product_type').value = 'INV';
    document.getElementById('mobileProdError').classList.add('hidden');
    // popup stays open for next entry
};
