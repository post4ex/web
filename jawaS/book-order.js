// ============================================================================
// jawaS/book-order.js — BookOrder.html page logic
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
    if (window.NavigationGuard) NavigationGuard.enable();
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
    window._getCurrentCarrierBuyCost = () => currentCarrierBuyCost;

    // Origin-country hook for core/book-order.js (sender contact is the origin).
    window._getBookingGlobals = () => ({
        receiver: selectedContacts.receiver || null,
        sender: selectedContacts.sender || null,
        destCountry: (selectedContacts.receiver?.COUNTRY || '').trim(),
        countryCode: /^[A-Z]{2}$/.test(String(selectedContacts.receiver?.ZONE || '').trim().toUpperCase()) ? String(selectedContacts.receiver.ZONE).trim().toUpperCase() : '',
        originCountry: (selectedContacts.sender?.COUNTRY || '').trim(),
        originCountryCode: /^[A-Z]{2}$/.test(String(selectedContacts.sender?.ZONE || '').trim().toUpperCase()) ? String(selectedContacts.sender.ZONE).trim().toUpperCase() : '',
        bookingType: '',
        shipmentType: (() => {
            const isDoxChecked = !!document.getElementById('payment_global')?.checked;
            const doxProd = consignmentProducts.find(p => String(p?.type || '').toUpperCase() === 'DOX');
            if (isDoxChecked || doxProd) {
                const env = String(doxProd?.docNo || '').trim().toUpperCase();
                return env ? `DOX/${env}` : 'DOX';
            }
            return 'NONDOX';
        })(),
    });

    // Show COST + info icon column ONLY for Manager+
    const summaryCostCol = document.getElementById('summaryCostCol');
    if (isManagerPlus && summaryCostCol) {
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
        carrierSelect.innerHTML = '<option value="">Select Carrier</option>';
        if (appData.CARRIERS) {
            Object.values(appData.CARRIERS).forEach(carrier => {
                const option = document.createElement('option');
                option.value = carrier.COMPANY_CODE;
                option.textContent = carrier.COMPANY_CODE;
                carrierSelect.appendChild(option);
            });
        }
    }

    function setBookingFieldsLocked(locked) {
        const fieldsToLock = [
            'order_date', 'sender_name', 'receiver_name',
            'transport_type', 'carrier_select', 'payment_global',
            'payment_topay', 'payment_cod', 'payment_fov'
        ];
        fieldsToLock.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                if (locked && id === 'carrier_select' && element.value === '') return;
                element.disabled = locked;
                element.classList.toggle('bg-gray-200', locked);
                element.classList.toggle('cursor-not-allowed', locked);
            }
        });
        isBookingLocked = locked;
    }

    function toggleWeightProductEntry(locked) {
        const fields = [
            actualWeightInput, lengthInput, breadthInput, heightInput,
            productNameInput, docNoInput, ewayBillInput, productTypeSelect, amountInput,
            document.getElementById('pcs_count')
        ].filter(Boolean);
        fields.forEach(field => {
            field.disabled = locked;
            field.classList.toggle('bg-gray-200', locked);
            field.classList.toggle('cursor-not-allowed', locked);
        });
    }

    function areMainDetailsComplete() {
        return customerNameSelect.value && selectedContacts.sender && selectedContacts.receiver && transportTypeSelect.value && carrierSelect.value;
    }

    function checkMainDetailsAndToggleInputs() {
        toggleWeightProductEntry(!areMainDetailsComplete());
        // also toggle mobile add buttons
        const complete = areMainDetailsComplete();
        const boxBtn  = document.getElementById('mobileBoxPopup')  ? document.querySelector('[onclick*="mobileBoxPopup"]')  : null;
        const prodBtn = document.getElementById('mobileProdPopup') ? document.querySelector('[onclick*="mobileProdPopup"]') : null;
        if (boxBtn)  { boxBtn.disabled  = !complete; boxBtn.classList.toggle('opacity-40', !complete);  boxBtn.classList.toggle('cursor-not-allowed', !complete); }
        if (prodBtn) { prodBtn.disabled = !complete; prodBtn.classList.toggle('opacity-40', !complete); prodBtn.classList.toggle('cursor-not-allowed', !complete); }
    }

    function resetForNextBooking() {
        if (window.NavigationGuard) NavigationGuard.markClean();
        const savChecked = document.getElementById('payment_sav')?.checked;
        const doxChecked = document.getElementById('payment_global')?.checked;
        consignmentBoxes = [];
        consignmentProducts = [];
        ['awb', 'actual_weight', 'length', 'breadth', 'height', 'product_name', 'doc_no', 'eway_bill', 'amount'].forEach(id => document.getElementById(id).value = '');
        if (selectedCustomerDetails?.PRODUCT) {
            productNameInput.value = selectedCustomerDetails.PRODUCT;
            const mProd = document.getElementById('m_product_name');
            if (mProd) mProd.value = selectedCustomerDetails.PRODUCT;
        }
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
        if (window.NavigationGuard) NavigationGuard.markClean();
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

    function updateCarrierBuyCost() {
        const carrierCode = carrierSelect?.value?.trim() || '';
        const carrierObj  = carrierCode && appData?.CARRIERS
            ? (appData.CARRIERS[carrierCode] || Object.values(appData.CARRIERS).find(c => c && c.COMPANY_CODE === carrierCode))
            : null;
        const zone        = selectedContacts.receiver?.ZONE || '';
        const mode        = transportTypeSelect?.value || '';
        const actualWgt   = parseFloat(summaryTotals.totalWgt) || 0;

        if (window.CarrierCalc && carrierObj && mode && zone && actualWgt > 0) {
            currentCarrierBuyCost = window.CarrierCalc.calculateCarrierBuyCost({
                carrierDetails: carrierObj,
                ratesData:      appData.RATES,
                mode,
                receiverZone:   zone,
                actualWeight:   actualWgt,
                boxes:          consignmentBoxes,
                declaredValue:  summaryTotals.totalAmount || 0,
                options: {
                    cod:   !!document.getElementById('payment_cod')?.checked,
                    topay: !!document.getElementById('payment_topay')?.checked,
                    fov:   !!document.getElementById('payment_fov')?.checked,
                },
            });
        } else {
            currentCarrierBuyCost = null;
        }

        if (isManagerPlus) {
            const costEl = document.getElementById('display_buy_cost');
            if (costEl) {
                costEl.textContent = currentCarrierBuyCost
                    ? Number(currentCarrierBuyCost.TOTAL_BUY_COST || 0).toFixed(2)
                    : '---';
            }
        }
    }

    function openCarrierCostModal() {
        if (!isManagerPlus) return;
        const modal = document.getElementById('carrierCostModal');
        const body  = document.getElementById('carrierCostModalBody');
        if (!modal || !body) return;

        if (!currentCarrierBuyCost) {
            body.innerHTML = '<p class="text-gray-500 text-center py-4">Select carrier, mode, consignee &amp; weight first.</p>';
        } else {
            const c = currentCarrierBuyCost;
            const b = c.breakdown || {};
            const row = (lbl, val, sub = '') => `
                <div class="flex justify-between items-center py-1 border-b border-gray-100">
                    <span class="text-gray-600">${lbl}${sub ? ` <span class="text-[11px] text-gray-400">(${sub})</span>` : ''}</span>
                    <span class="font-mono font-semibold text-gray-800">₹${Number(val || 0).toFixed(2)}</span>
                </div>`;

            // Compute other available carriers for the same mode, zone, weight, boxes & options
            const zone      = selectedContacts.receiver?.ZONE || '';
            const mode      = transportTypeSelect?.value || '';
            const actualWgt = parseFloat(summaryTotals.totalWgt) || 0;
            const others    = [];
            if (window.CarrierCalc && appData?.CARRIERS && mode && zone && actualWgt > 0) {
                Object.values(appData.CARRIERS).forEach(otherObj => {
                    if (!otherObj || !otherObj.COMPANY_CODE || otherObj.COMPANY_CODE === c.CARRIER) return;
                    const res = window.CarrierCalc.calculateCarrierBuyCost({
                        carrierDetails: otherObj,
                        ratesData:      appData.RATES,
                        mode,
                        receiverZone:   zone,
                        actualWeight:   actualWgt,
                        boxes:          consignmentBoxes,
                        declaredValue:  summaryTotals.totalAmount || 0,
                        options: {
                            cod:   !!document.getElementById('payment_cod')?.checked,
                            topay: !!document.getElementById('payment_topay')?.checked,
                            fov:   !!document.getElementById('payment_fov')?.checked,
                        },
                    });
                    if (res && res.appliedRate !== null && res.appliedRate !== undefined && res.TOTAL_BUY_COST > 0) {
                        others.push(res);
                    }
                });
                others.sort((a, b2) => a.TOTAL_BUY_COST - b2.TOTAL_BUY_COST);
            }

            const othersHtml = others.length ? `
                <div class="border-t border-gray-200 pt-3 mt-2">
                    <div class="flex items-center justify-between mb-2">
                        <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Other Available Carriers (${others.length})</span>
                        <span class="text-[11px] text-gray-400">Sorted lowest first</span>
                    </div>
                    <div class="space-y-2">
                        ${others.map((o, idx) => {
                            const isCheapest = idx === 0 && o.TOTAL_BUY_COST < c.TOTAL_BUY_COST;
                            return `
                                <div class="p-2.5 rounded-lg border ${isCheapest ? 'border-emerald-300 bg-emerald-50/50' : 'border-gray-200 bg-gray-50/70'}">
                                    <div class="flex items-center justify-between gap-2">
                                        <div>
                                            <span class="font-bold font-mono text-gray-900 text-xs">${o.CARRIER}</span>
                                            <span class="text-[11px] text-gray-500 font-mono ml-1">${o.rateUid} @ ₹${o.appliedRate}</span>
                                            ${isCheapest ? '<span class="ml-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-semibold">Cheapest</span>' : ''}
                                        </div>
                                        <div class="flex items-center gap-2">
                                            <span class="font-mono font-bold text-sm ${isCheapest ? 'text-emerald-700' : 'text-indigo-700'}">₹${Number(o.TOTAL_BUY_COST).toFixed(2)}</span>
                                            ${!isBookingLocked ? `<button type="button" class="switch-carrier-cost-btn text-[11px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 hover:bg-indigo-200 font-semibold" data-carrier="${o.CARRIER}">Use</button>` : ''}
                                        </div>
                                    </div>
                                    <div class="text-[11px] text-gray-500 font-mono mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                                        <span>Wt:${o.chargeableWeight}kg(÷${o.volDivisor})</span>
                                        <span>Fr:₹${o.BUY_FREIGHT}</span>
                                        <span>CN:₹${o.BUY_CN_COST}</span>
                                        <span>F+D:₹${o.BUY_FUEL_DEV}</span>
                                        <span>VAS:₹${o.BUY_VAS}</span>
                                        <span>Oth:₹${o.OTHER_BUY_COST}</span>
                                        <span>GST:₹${o.BUY_GST}</span>
                                    </div>
                                    ${o.warnings?.length ? `<div class="text-[10px] text-amber-700 mt-1">${o.warnings.join(', ')}</div>` : ''}
                                </div>`;
                        }).join('')}
                    </div>
                </div>` : `
                <div class="border-t border-gray-200 pt-2.5 mt-2 text-xs text-gray-400 text-center">
                    No other carriers have an active ${mode} rate for ${zone}.
                </div>`;

            body.innerHTML = `
                <div class="bg-indigo-50/60 rounded-lg p-2.5 text-xs grid grid-cols-2 gap-1.5 border border-indigo-200">
                    <div><span class="text-gray-500">Selected:</span> <strong class="font-mono text-indigo-900">${c.CARRIER}</strong></div>
                    <div><span class="text-gray-500">Mode / Zone:</span> <strong class="font-mono">${c.MODE} / ${c.ZONE}</strong></div>
                    <div><span class="text-gray-500">Actual / Vol:</span> <strong class="font-mono">${c.actualWeight} / ${c.volumetricWeight} kg</strong></div>
                    <div><span class="text-gray-500">Carrier Chg Wt:</span> <strong class="font-mono text-indigo-700">${c.chargeableWeight} kg (÷${c.volDivisor})</strong></div>
                    <div class="col-span-2"><span class="text-gray-500">Rate UID / Rate:</span> <strong class="font-mono">${c.rateUid} @ ₹${c.appliedRate ?? '—'}</strong>${c.addRate != null ? ` <span class="text-gray-400">(+₹${c.addRate}/500g)</span>` : ''}</div>
                </div>
                <div class="pt-1">
                    ${row('BUY_FREIGHT', c.BUY_FREIGHT)}
                    ${row('BUY_CN_COST', c.BUY_CN_COST)}
                    ${row('BUY_FUEL_DEV', c.BUY_FUEL_DEV, `Fuel ₹${b.fuel || 0} + Dev ₹${b.dev || 0}`)}
                    ${row('BUY_VAS', c.BUY_VAS, `COD ₹${b.cod || 0} + ToPay ₹${b.topay || 0} + FOV ₹${b.fov || 0}`)}
                    ${row('OTHER_BUY_COST', c.OTHER_BUY_COST, `Heavy ₹${b.heavyPiece || 0} + Del ₹${b.delivery || 0} + Pack ₹${b.packing || 0}`)}
                    ${row('BUY_GST', c.BUY_GST)}
                    <div class="flex justify-between items-center pt-2 text-base font-bold text-indigo-900">
                        <span>TOTAL_BUY_COST</span>
                        <span class="font-mono">₹${Number(c.TOTAL_BUY_COST || 0).toFixed(2)}</span>
                    </div>
                </div>
                ${c.warnings?.length ? `<div class="bg-amber-50 border border-amber-200 text-amber-800 rounded p-2 text-xs">${c.warnings.join('<br>')}</div>` : ''}
                ${othersHtml}
                <div id="srLiveRatesBox" class="border-t border-gray-200 pt-3 mt-2">
                    <div class="flex items-center justify-between mb-2">
                        <span class="text-xs font-bold text-sky-700 uppercase tracking-wider">Shiprocket Live Rates</span>
                        <span id="srLiveRatesStatus" class="text-[11px] text-gray-400">Checking...</span>
                    </div>
                    <div id="srLiveRatesList" class="space-y-2 text-xs text-gray-500">Loading live Shiprocket rates...</div>
                </div>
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

            // Async fetch Shiprocket live rates (non-blocking — does not affect local CarrierCalc)
            const srcPin = String(selectedContacts.sender?.PINCODE || '').trim();
            const dstPin = String(selectedContacts.receiver?.PINCODE || '').trim();
            const srList = document.getElementById('srLiveRatesList');
            const srStatus = document.getElementById('srLiveRatesStatus');
            if (srList && srStatus) {
                if (!srcPin || !dstPin || !(actualWgt > 0)) {
                    srStatus.textContent = '—';
                    srList.innerHTML = '<div class="text-gray-400 text-center py-1">Origin/dest pincode &amp; weight required for Shiprocket rates.</div>';
                } else {
                    const b0 = consignmentBoxes[0] || {};
                    const token = typeof getSessionId === 'function' ? getSessionId() : '';
                    const reqBody = {
                        aggregator: 'shiprocket',
                        pickup_postcode: srcPin,
                        delivery_postcode: dstPin,
                        weight: actualWgt,
                        cod: document.getElementById('payment_cod')?.checked ? 1 : 0,
                        length: parseFloat(b0.length || b0.LENGTH) || null,
                        breadth: parseFloat(b0.breadth || b0.BREADTH) || null,
                        height: parseFloat(b0.height || b0.HIGHT) || null,
                        declared_value: parseFloat(summaryTotals.totalAmount || 0) || 0,
                    };
                    fetch('/api/aggregators/calculate-raw', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(token ? { Authorization: `Bearer ${token}` } : {}),
                        },
                        body: JSON.stringify(reqBody),
                        cache: 'no-store',
                    })
                        .then(r => r.json().then(j => ({ ok: r.ok, j })))
                        .then(({ ok, j }) => {
                            if (!ok || j.status === 'error') throw new Error(j.detail || j.message || 'Failed');
                            const list = (j.data && j.data.rates) || [];
                            srStatus.textContent = `${list.length} option(s)`;
                            if (!list.length) {
                                srList.innerHTML = '<div class="text-gray-400 text-center py-1">No serviceable Shiprocket couriers for this route.</div>';
                                return;
                            }
                            srList.innerHTML = list.map((r, i) => `
                                <div class="p-2.5 rounded-lg border ${i === 0 ? 'border-sky-300 bg-sky-50/50' : 'border-gray-200 bg-gray-50/70'}">
                                    <div class="flex items-center justify-between gap-2">
                                        <div class="min-w-0">
                                            <span class="font-bold text-gray-900 text-xs">${String(r.courierName || 'Courier')}</span>
                                            <span class="text-[10px] text-gray-500 ml-1">${String(r.courierType || 'Surface')}</span>
                                            ${i === 0 ? '<span class="ml-1 text-[10px] bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded font-semibold">Lowest</span>' : ''}
                                        </div>
                                        <span class="font-mono font-bold text-sm text-sky-700 shrink-0">₹${Number(r.totalCharge || 0).toFixed(2)}</span>
                                    </div>
                                    <div class="text-[11px] text-gray-500 font-mono mt-1 flex flex-wrap gap-x-2">
                                        <span>ChgWt:${r.weight ?? '—'}kg</span>
                                        <span>Fr:₹${Number(r.courierCharge || 0).toFixed(2)}</span>
                                        ${Number(r.codCharges || 0) > 0 ? `<span>COD:₹${Number(r.codCharges).toFixed(2)}</span>` : ''}
                                        ${r.etd ? `<span>ETD:${String(r.etd)}</span>` : ''}
                                    </div>
                                </div>`).join('');
                        })
                        .catch(err => {
                            srStatus.textContent = 'Error';
                            srList.innerHTML = `<div class="text-red-600 text-xs py-1">Shiprocket error: ${String(err.message || err)}</div>`;
                        });
                }
            }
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
        const frightVal = calculateFreight(
            transportTypeSelect.value,
            parseFloat(document.getElementById('display_rate').textContent),
            parseFloat(document.getElementById('display_add_rate').textContent),
            parseFloat(document.getElementById('display_weight_ceiling').textContent),
            parseFloat(document.getElementById('display_weight_zone').textContent)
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
        _applyBookingLockUI();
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
            selectedContacts.receiver?.ZONE,
            appData.RATES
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
        const isAnyGlobal = (typeof isInternationalDestination === 'function') && (
            isInternationalDestination(selectedContacts.receiver, destPincodeInput?.value) ||
            isInternationalDestination(selectedContacts.sender, originPincodeInput?.value)
        );
        document.getElementById('display_global').textContent = isAnyGlobal ? 'Yes' : 'No';
        document.getElementById('display_code').textContent = selectedCustomerDetails.CODE || '---';
        document.getElementById('display_user_name').textContent = getUser().NAME || '---';
        document.getElementById('display_branch').textContent = selectedCustomerDetails.BRANCH || '---';
    }

    function revalidateMode() {
        if (userMadeInitialModeChoice && isBookingLocked) return;
        let initialMode = transportTypeSelect.value;
        let newMode = initialMode;
        let message = '';
        let temporaryUnlock = false;
        const weightChangeLimit = parseFloat(selectedCustomerDetails.WEIGHT_CHANGE);
        const expressOption = Array.from(transportTypeSelect.options).find(opt => opt.text.toUpperCase() === 'EXPRESS');
        if (!isNaN(weightChangeLimit) && expressOption && !userMadeInitialModeChoice) {
            if (summaryTotals.totalChgWt > weightChangeLimit && initialMode === expressOption.value) {
                newMode = selectedContacts.receiver?.MODE || newMode;
                message = newMode !== initialMode ? `Mode auto-switched to ${newMode} based on weight.` : `Weight exceeds Express limit (${weightChangeLimit}kg). Please select a new mode.`;
                if (newMode === initialMode) temporaryUnlock = true;
            } else if (summaryTotals.totalChgWt <= weightChangeLimit && initialMode !== expressOption.value) {
                newMode = expressOption.value;
                message = `Weight is within limit. Mode reverted to Express.`;
            }
        }
        if (newMode !== initialMode) transportTypeSelect.value = newMode;
        const receiverZone = selectedContacts.receiver?.ZONE;
        if (receiverZone && appData.MODES) {
            const currentModeData = appData.MODES[transportTypeSelect.value];
            if (currentModeData && currentModeData[receiverZone] === 'N') {
                const surfaceOption = Object.values(appData.MODES).find(m => m.MODE.toUpperCase() === 'SURFACE');
                if (surfaceOption) {
                    transportTypeSelect.value = surfaceOption.SHORT;
                    message = `Mode ${currentModeData.MODE} not available for ${receiverZone}. Switched to Surface. Select another mode if needed.`;
                    temporaryUnlock = true;
                }
            }
        }
        if (transportTypeSelect.value !== initialMode) renderMultiboxTable();
        modeChangeMessage.textContent = message;
        if (isBookingLocked) {
            transportTypeSelect.disabled = temporaryUnlock ? false : true;
            transportTypeSelect.classList.toggle('bg-gray-200', !temporaryUnlock);
            transportTypeSelect.classList.toggle('cursor-not-allowed', !temporaryUnlock);
            wasModeUnlocked = temporaryUnlock;
        }
        updateDisplayTables();
    }

    function renderMultiboxTable() {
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
        if (window.NavigationGuard) NavigationGuard.markDirty();
        actualWeightInput.value = '';
        lengthInput.value = '';
        breadthInput.value = '';
        heightInput.value = '';
        if (pcsInput) pcsInput.value = '';
    }

    function renderProductTable() {
        productTableBody.innerHTML = '';
        let totalAmount = 0;
        consignmentProducts.forEach((product, index) => {
            const row = document.createElement('tr');
            row.classList.add('hover:bg-gray-50');
            row.innerHTML = `
                <td class="p-2 border border-gray-400">${index + 1}</td>
                <td class="p-2 border border-gray-400">${product.name}</td>
                <td class="p-2 border border-gray-400">${product.docNo}</td>
                <td class="p-2 border border-gray-400">${product.ewayBill}</td>
                <td class="p-2 border border-gray-400">${product.type}</td>
                <td class="p-2 border border-gray-400">₹${product.amount.toFixed(2)}</td>
            `;
            productTableBody.appendChild(row);
            totalAmount += product.amount;
        });
        summaryTotals.totalAmount = totalAmount;
        updateSummaryDisplay();
        updateAndDisplayCharges();
    }

    function addProductEntry() {
        const productName = productNameInput.value.trim();
        const docNo = docNoInput.value.trim();
        const ewayBill = ewayBillInput.value.trim();
        const productType = productTypeSelect.value;
        const amount = parseFloat(amountInput.value);
        ewayStatusMessage.textContent = '';
        if (!productName || !docNo || !amountInput.value) {
            ewayStatusMessage.textContent = 'Product, DocNo and Amount fields are required.';
            return;
        }
        if (amount >= 50000 && !ewayBill) {
            ewayStatusMessage.textContent = 'EWay Bill is mandatory for invoice value ₹50,000 and above.';
            return;
        }
        if (ewayBill && !/^\d{12}$/.test(ewayBill)) {
            ewayStatusMessage.textContent = 'EWay bill must be a 12-digit numeric number.';
            return;
        }
        consignmentProducts.push({ name: productName, docNo, ewayBill, type: productType, amount: amount || 0 });
        if (!isBookingLocked) setBookingFieldsLocked(true);
        renderProductTable();
        if (window.NavigationGuard) NavigationGuard.markDirty();
        productNameInput.value = selectedCustomerDetails?.PRODUCT || '';
        docNoInput.value = '';
        ewayBillInput.value = '';
        amountInput.value = '';
        productTypeSelect.value = 'INV';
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
        _applyBookingLockUI();
    }

    function _getClientBookingLockReason(newOrderTotal = 0) {
        if (!selectedCustomerDetails || !selectedCustomerDetails.CODE) return '';
        const c = selectedCustomerDetails;
        const masterStatus = String(c.STATUS || 'ACTIVE').trim().toUpperCase();
        if (['BLOCKED', 'INACTIVE', 'DISCONTINUED', 'DELETED'].includes(masterStatus)) {
            return `Account '${c.CODE}' is ${masterStatus}. New order booking is disabled.`;
        }
        if (String(c['20_DAYS_LIMIT'] || 'N').trim().toUpperCase() === 'Y' && Number(c.OLDEST_UNPAID_DAYS || 0) > 20) {
            return `20-Days Limit Exceeded: Oldest unpaid bill is ${c.OLDEST_UNPAID_DAYS} days old.`;
        }
        const unpaidLimit = parseInt(c.UNPAID_BILL_LIMIT || 0, 10);
        const unpaidCount = parseInt(c.UNPAID_BILLS_COUNT || 0, 10);
        if (unpaidLimit > 0 && unpaidCount >= unpaidLimit) {
            return `Unpaid Bill Limit Reached: ${unpaidCount} open bill(s) / Limit ${unpaidLimit}.`;
        }
        const creditLimit = parseFloat(c.CREDIT_LIMIT || 0);
        const crossAllowed = ['yes', 'y'].includes(String(c.CROSS_LIMIT || '').trim().toLowerCase());
        const exposure = parseFloat(c.USED_LIMIT || 0) + parseFloat(newOrderTotal || 0);
        if (creditLimit > 0 && !crossAllowed && exposure > creditLimit) {
            return `Credit Limit Crossed: Exposure ₹${exposure.toLocaleString('en-IN')} exceeds Limit ₹${creditLimit.toLocaleString('en-IN')}.`;
        }
        if (c.LOCK_STATUS && c.LOCK_STATUS !== 'ACTIVE') {
            return (Array.isArray(c.LOCK_REASONS) && c.LOCK_REASONS[0]) || `Booking locked (${c.LOCK_STATUS}).`;
        }
        return '';
    }

    function _applyBookingLockUI() {
        if (editOrderRef || !bookButton || !bookingMessage) return;
        const orderTotal = parseFloat(document.getElementById('display_total')?.textContent) || 0;
        const reason = _getClientBookingLockReason(orderTotal);
        if (reason) {
            if (!editOrderRef) {
            const currentTotal = parseFloat(document.getElementById('display_total')?.textContent) || 0;
            const lockReason = _getClientBookingLockReason(currentTotal);
            if (lockReason) {
                bookingMessage.textContent = lockReason;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100 font-semibold';
                return;
            }
        }
        bookButton.disabled = true;
            bookButton.classList.add('opacity-50', 'cursor-not-allowed');
            bookingMessage.textContent = reason;
            bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100 font-semibold';
        } else {
            bookButton.disabled = false;
            bookButton.classList.remove('opacity-50', 'cursor-not-allowed');
            if (bookingMessage.className.includes('bg-red-100')) {
                bookingMessage.textContent = '';
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2';
            }
        }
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
                addNewLi.classList.add('active');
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
        try { await deleteOrder(ref); } catch(e) { alert('Delete failed: ' + e.message); }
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
        consignmentProducts = prods.map(p => ({
            name:     p.PRODUCT    || '',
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
                                <button onclick="window.miniUploader?.setReference('${ref}')" title="Upload" style="padding:4px;border:none;background:transparent;cursor:pointer;color:#15803d;border-radius:4px;" onmouseover="this.style.background='#f0fdf4'" onmouseout="this.style.background='transparent'"><svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5-5m0 0l5 5m-5-5v12"/></svg></button>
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
        const getAwbBtn = document.getElementById('getAwbButton');
        if (awbInput) awbInput.closest('.relative.flex-grow').classList.add('hidden');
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

    // No direct init call — rely on appDataLoaded event which fires after SW sync.
    // This avoids double-init race with the event listener above.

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
        if (isBookingLocked && carrierSelect.value !== '') {
            carrierSelect.disabled = true;
            carrierSelect.classList.add('bg-gray-200', 'cursor-not-allowed');
        }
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
        document.getElementById(id).addEventListener('change', () => {
            updateDisplayTables();
            updateAndDisplayCharges();
        });
    });

    // AWB Enter handler: "E"/"EDIT" shortcut OR existing ref/AWB → EditOrder (only when form is blank)
    // Only works for STAFF+ users
    document.getElementById('awb')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            if ((ROLE_LEVELS[userRole] || 0) < ROLE_LEVELS['MANAGER']) return; // only MANAGER+ can use edit shortcuts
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
            if (window.NavigationGuard) NavigationGuard.markClean();
        }
    });
    clearMultiboxButton.addEventListener('dblclick', () => {
        consignmentBoxes = [];
        renderMultiboxTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            if (window.NavigationGuard) NavigationGuard.markClean();
        }
    });
    clearProductsButton.addEventListener('click', () => {
        consignmentProducts.pop();
        renderProductTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            if (window.NavigationGuard) NavigationGuard.markClean();
        }
    });
    clearProductsButton.addEventListener('dblclick', () => {
        consignmentProducts = [];
        renderProductTable();
        if (consignmentBoxes.length === 0 && consignmentProducts.length === 0) {
            setBookingFieldsLocked(false);
            if (window.NavigationGuard) NavigationGuard.markClean();
        }
    });
    clearAllButton.addEventListener('click', () => {
        if (window.NavigationGuard) NavigationGuard.markClean();
        consignmentBoxes = [];
        consignmentProducts = [];
        renderMultiboxTable();
        renderProductTable();
        setBookingFieldsLocked(false);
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
        if (!editOrderRef) {
            const currentTotal = parseFloat(document.getElementById('display_total')?.textContent) || 0;
            const lockReason = _getClientBookingLockReason(currentTotal);
            if (lockReason) {
                bookingMessage.textContent = lockReason;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-red-700 bg-red-100 font-semibold';
                return;
            }
        }
        bookButton.disabled = true;
        if (editOrderRef) {
            bookButton.textContent = 'Updating...';
            try {
                const savedEditRef = editOrderRef;
                const payload = buildEditPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, editOrderRef, selectedCustomerDetails.BILL_CYCLE);
                await submitEditOrder(payload);
                bookingMessage.textContent = `Updated! Ref: ${savedEditRef} — waiting for server confirmation...`;
                bookingMessage.className = 'p-2 text-sm text-center rounded-md mt-2 text-blue-700 bg-blue-50';
                const confirmed = await waitForRefInOrders(savedEditRef);
                editOrderRef = null;
                document.getElementById('editOrderBanner')?.remove();
                bookButton.style.backgroundColor = '';
                bookButton.textContent = 'Book';
                resetForNextBooking();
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
                const confirmed = await waitForRefInOrders(result.reference);
                resetForNextBooking();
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
    window._areMainDetailsComplete = areMainDetailsComplete;
    window._doxRenderEntry = function(wgt, l, b, h, type) {
        const selectedModeOption = transportTypeSelect.options[transportTypeSelect.selectedIndex];
        const volIngr = parseFloat(selectedModeOption?.dataset.volIngr) || 5000;
        consignmentBoxes = recalculateAllBoxWeights([{ actualWeight: wgt, length: l, breadth: b, height: h }], volIngr);
        consignmentBoxes[0].boxNum = 1;
        consignmentProducts = [{ name: 'Documents/Papers', docNo: type, ewayBill: '', type: 'DOX', amount: 100 }];
        if (!isBookingLocked) setBookingFieldsLocked(true);
        renderMultiboxTable();
        renderProductTable();
        if (window.NavigationGuard) NavigationGuard.markDirty();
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
