// assign-global.js — Assign Global tile controller (posts international orders)

function initAssignGlobalTile(data) {
    if (!data) data = window._lastAgData || window.appData || null;
    if (!data) return;
    window._lastAgData = data;

    const listEl         = document.getElementById('ag-list');
    const placeholder    = document.getElementById('ag-placeholder');
    const searchInput    = document.getElementById('ag-search');
    const emptyView      = document.getElementById('ag-empty-view');
    const formView       = document.getElementById('ag-form-view');
    const listPane       = document.getElementById('ag-list-pane');
    const formPane       = document.getElementById('ag-form-pane');
    const backToListBtn  = document.getElementById('ag-back-to-list');
    const backToTilesBtn = document.getElementById('ag-back-to-tiles-btn');
    const form           = document.getElementById('ag-form');
    const refInput       = document.getElementById('ag-reference');
    const summaryEl      = document.getElementById('ag-order-summary');
    const shipTypeSel    = document.getElementById('ag-shipment-type');
    const docTypeSel     = document.getElementById('ag-doc-type');
    const docNoInput     = document.getElementById('ag-doc-no');
    const fetchRatesBtn  = document.getElementById('ag-fetch-rates-btn');
    const ratesBox       = document.getElementById('ag-rates-box');
    const submitBtn      = document.getElementById('ag-submit-btn');
    const btnText        = document.getElementById('ag-btn-text');
    const spinner        = document.getElementById('ag-spinner');
    const responseEl     = document.getElementById('ag-response');
    const intlAwbInput   = document.getElementById('ag-intl-awb');

    // Submit button label follows the manual-AWB field: filled = save only,
    // blank = post booking. Called on select + input; _submitIntl finally re-syncs it.
    const _syncAgSubmitMode = () => {
        const hasManual = !!(intlAwbInput?.value?.trim());
        if (btnText && !submitBtn?.disabled) btnText.textContent = hasManual ? 'Save Intl AWB' : 'Post';
        const hint = document.getElementById('ag-intl-awb-hint');
        if (hint) hint.textContent = hasManual
            ? 'Manual AWB bharne par sirf data save hoga — post nahi hoga.'
            : 'Blank chhodne par booking post hogi. AWB bharne par sirf data save hoga, post nahi hoga.';
    };

    if (!form || !listEl) return;

    const b2b2cMap = new Map(Object.values(data.B2B2C || {}).filter(c => c?.UID).map(c => [c.UID, c]));
    const boxesAll = Object.values(data.MULTIBOX || {});
    const prodsAll = Object.values(data.PRODUCTS || {});

    const isIndianPin = (p) => /^[0-9]{6}$/.test(String(p || '').trim());
    const isForeignPincode = (p) => {
        const v = String(p || '').trim();
        return v && v !== '0000' && !isIndianPin(v);
    };
    const normCountry = (v) => String(v || '').trim().toUpperCase();

    const isIntlOrder = (o) => {
        if (!o || !o.REFERENCE) return false;
        const cnee = b2b2cMap.get(o.CONSIGNEE);
        const cnor = b2b2cMap.get(o.CONSIGNOR);
        const zone = normCountry(o.ZONE || cnee?.ZONE);
        const cneeGlobal = normCountry(cnee?.GLOBAL) === 'Y';
        const ctry = normCountry(cnee?.COUNTRY);
        const is2LetterCountry = /^[A-Z]{2}$/.test(zone) && zone !== 'IN';
        // NOTE: o.GLOBAL ('Yes'/'No') alone is NOT used — old domestic orders
        // carry GLOBAL='Yes' with Indian pincodes, which polluted this list.
        const destCountry = normCountry(o.DEST_COUNTRY);
        const destCountryCode = normCountry(o.DEST_COUNTRY_CODE) || normCountry(o.DEST_COUNTRY);
        const destIsForeign = (destCountry && destCountry !== 'INDIA') || (destCountryCode && destCountryCode !== 'IN' && destCountryCode !== 'INDIA');
        const cnorCountry = normCountry(cnor?.COUNTRY);
        const originIsForeign =
            (cnorCountry && cnorCountry !== 'INDIA' && cnorCountry !== 'IN') ||
            isForeignPincode(o.ORIGIN_PINCODE) ||
            isForeignPincode(cnor?.PINCODE);
        const shipTypeText = `${normCountry(o.BOOKING_TYPE)} ${normCountry(o.SHIPMENT_TYPE)}`;
        const typeSaysIntl = /EXPORT|IMPORT|INTL|GLOBAL/.test(shipTypeText);
        return cneeGlobal || (ctry && ctry !== 'INDIA' && ctry !== 'IN') || is2LetterCountry || destIsForeign || typeSaysIntl || isForeignPincode(o.DEST_PINCODE) || isForeignPincode(cnee?.PINCODE) || originIsForeign;
    };

    const byDate = (a, b) => (parseDate(b.ORDER_DATE)?.getTime() || 0) - (parseDate(a.ORDER_DATE)?.getTime() || 0);
    const intlOrders = Object.values(data.ORDERS || {}).filter(isIntlOrder);
    // INTL leg complete = INTL_AWB present. Domestic AWB_NUMBER/CARRIER is
    // the nearby-airport leg (e.g. Dehradun->Delhi) — it does NOT mean the
    // international leg is booked, so assignment must key off INTL_AWB only.
    const unassigned = intlOrders.filter(o => !String(o.INTL_AWB || '').trim()).sort(byDate);
    const assigned   = intlOrders.filter(o =>  String(o.INTL_AWB || '').trim()).sort(byDate);
    const allGlobal  = [...unassigned, ...assigned];

    let selectedOrder = null;
    let selectedRate  = null;

    function _renderRates(list) {
        if (!ratesBox) return;
        if (!list.length) {
            ratesBox.innerHTML = '<p class="text-xs text-amber-700 bg-amber-50 p-2 rounded">No rates returned for this destination/weight.</p>';
            ratesBox.classList.remove('hidden');
            return;
        }
        ratesBox.innerHTML = list.map((r, i) => `
            <label class="flex items-center justify-between p-2 border rounded cursor-pointer hover:bg-indigo-50 ${i === 0 ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200'}">
                <span class="flex items-center gap-2 text-xs">
                    <input type="radio" name="ag_rate" value="${i}" ${i === 0 ? 'checked' : ''}>
                    <span><b class="text-gray-800">${r.product_name}</b> <span class="text-gray-500">(${r.product_code}) · ${r.tat_days}d · ${r.chargeable_weight}kg</span></span>
                </span>
                <span class="font-mono text-xs font-semibold text-indigo-700">₹${Number(r.total_with_gst || r.cost || 0).toFixed(2)}</span>
            </label>
        `).join('');
        ratesBox.classList.remove('hidden');
        selectedRate = list[0];
        ratesBox.querySelectorAll('input[name="ag_rate"]').forEach(radio => {
            radio.addEventListener('change', () => {
                selectedRate = list[Number(radio.value)] || null;
            });
        });
    }

    function selectGlobalOrder(order, li) {
        selectedOrder = order;
        selectedRate  = null;
        form._agSelectedOrder = order;
        listEl.querySelectorAll('li.selected').forEach(el => el.classList.remove('selected'));
        li?.classList.add('selected');

        const cnor = b2b2cMap.get(order.CONSIGNOR) || {};
        const cnee = b2b2cMap.get(order.CONSIGNEE) || {};
        const boxes = boxesAll.filter(b => String(b.REFERENCE) === String(order.REFERENCE));
        const prods = prodsAll.filter(p => String(p.REFERENCE) === String(order.REFERENCE) && p.DOC_TYPE !== 'EWB');

        refInput.value = order.REFERENCE || '';
        if (intlAwbInput) intlAwbInput.value = (order.INTL_AWB || '').trim();
        _syncAgSubmitMode();
        docNoInput.value = cnor.GSTIN || cnor.PAN || cnor.AADHAAR || '';
        if (cnor.GSTIN) docTypeSel.value = '4';
        else if (cnor.PAN) docTypeSel.value = '1';
        else if (cnor.AADHAAR) docTypeSel.value = '2';

        if (summaryEl) {
            summaryEl.innerHTML = `
                <div class="grid grid-cols-2 gap-2 text-xs text-gray-700">
                    <div><span class="text-gray-400">Client:</span> <b>${order.CODE || ''}</b></div>
                    <div><span class="text-gray-400">Date:</span> <b>${fmtDate(order.ORDER_DATE)}</b></div>
                    <div><span class="text-gray-400">Weight:</span> <b>${order.WEIGHT || 0} kg (Chg: ${order.CHG_WT || 0} kg)</b></div>
                    <div><span class="text-gray-400">Value:</span> <b>₹${order.VALUE || 0} (${boxes.length || order.PIECS || 1} box)</b></div>
                    <div class="col-span-2"><span class="text-gray-400">Domestic leg:</span> <b>${order.CARRIER || '-'} / ${order.AWB_NUMBER || '-'}</b></div>
                    <div class="col-span-2"><span class="text-gray-400">Intl leg:</span> <b>${order.INTL_CARRIER || '-'} / ${order.INTL_AWB || 'Not booked'}</b></div>
                    <div class="col-span-2"><span class="text-gray-400">From:</span> <b>${cnor.NAME || order.CONSIGNOR}</b> (${cnor.CITY || order.ORIGIN_CITY || ''}, ${cnor.PINCODE || order.ORIGIN_PINCODE || ''})</div>
                    <div class="col-span-2"><span class="text-gray-400">To:</span> <b>${cnee.NAME || order.CONSIGNEE}</b> (${cnee.CITY || order.DEST_CITY || ''}, ${cnee.COUNTRY || order.ZONE || ''})</div>
                    <div class="col-span-2"><span class="text-gray-400">Products:</span> ${prods.map(p => `${p.PRODUCT} [HSN:${p.HSN_CODE || '-'} x${p.QTY || 1}]`).join(', ') || '—'}</div>
                </div>
            `;
        }

        if (ratesBox) { ratesBox.innerHTML = ''; ratesBox.classList.add('hidden'); }
        if (responseEl) responseEl.classList.add('hidden');
        emptyView?.classList.add('hidden');
        formView?.classList.remove('hidden');
        formPane?.classList.remove('hidden');
        listPane?.classList.add('hidden', 'md:flex');
    }

    function renderList(orders) {
        listEl.innerHTML = '';
        if (!orders.length) {
            listEl.innerHTML = '<li class="text-center text-gray-500 border-none cursor-default">No global orders found.</li>';
            placeholder?.classList.add('hidden');
            listEl.classList.remove('hidden');
            return;
        }
        orders.forEach(order => {
            const cnor = b2b2cMap.get(order.CONSIGNOR)?.NAME || order.CONSIGNOR || 'Unknown';
            const cneeObj = b2b2cMap.get(order.CONSIGNEE);
            const cnee = cneeObj?.NAME || order.CONSIGNEE || 'Unknown';
            const li = document.createElement('li');
            if (!String(order.INTL_AWB || '').trim()) li.classList.add('incomplete');
            li.dataset.ref = order.REFERENCE;
            li.innerHTML = `
                <strong>${order.INTL_AWB || 'Pending'} - ${order.CODE || ''}</strong>
                ${order.INTL_CARRIER || order.AWB_NUMBER ? `<span class="sv-item-sub">Domestic: ${order.CARRIER || '-'} / ${order.AWB_NUMBER || '-'}${order.INTL_CARRIER ? ` · Intl: ${order.INTL_CARRIER}` : ''}</span>` : ''}
                <span class="sv-item-sub">${cnor} &rarr;<br>${cnee} - ${cneeObj?.COUNTRY || order.DEST_CITY || order.ZONE || ''}</span>
                <div class="sv-item-meta"><span>Ref: ${order.REFERENCE} | ${fmtDate(order.ORDER_DATE)}</span><span>${order.CHG_WT || order.WEIGHT || 0} kg</span></div>
            `;
            li.addEventListener('click', () => selectGlobalOrder(order, li));
            listEl.appendChild(li);
        });
        placeholder?.classList.add('hidden');
        listEl.classList.remove('hidden');
    }

    form._agAll = allGlobal;
    form._agRender = renderList;
    const qInit = searchInput?.value?.trim().toLowerCase() || '';
    renderList(qInit ? allGlobal.filter(o =>
        [o.REFERENCE, o.AWB_NUMBER, o.INTL_AWB, o.CODE, o.DEST_CITY, o.ZONE, b2b2cMap.get(o.CONSIGNOR)?.NAME, b2b2cMap.get(o.CONSIGNEE)?.NAME]
            .some(v => String(v || '').toLowerCase().includes(qInit))
    ) : allGlobal);

    if (!form._agInitialized) {
        form._agInitialized = true;

        intlAwbInput?.addEventListener('input', _syncAgSubmitMode);

        searchInput?.addEventListener('input', () => {
            const q = searchInput.value.trim().toLowerCase();
            const src = form._agAll || [];
            (form._agRender || renderList)(!q ? src : src.filter(o =>
                [o.REFERENCE, o.AWB_NUMBER, o.INTL_AWB, o.CODE, o.DEST_CITY, o.ZONE, b2b2cMap.get(o.CONSIGNOR)?.NAME, b2b2cMap.get(o.CONSIGNEE)?.NAME]
                    .some(v => String(v || '').toLowerCase().includes(q))
            ));
        });

        backToListBtn?.addEventListener('click', () => {
            formPane?.classList.add('hidden');
            listPane?.classList.remove('hidden');
        });

        backToTilesBtn?.addEventListener('click', () => {
            // Go back through history (like Assign Carrier) so popstate lands
            // on orders.js _showTiles(), which clears body.ac-open — without
            // that, the page stays in scrollable/100vh-split mode and the
            // footer sticks mid-screen after returning to the tiles.
            if (history.state && history.state.scope === 'orders' && (history.state.view === 'split' || history.state.view === 'detail')) {
                history.back();
            } else if (typeof window.OrdersPage === 'object' && window.OrdersPage && typeof window.OrdersPage._showTiles === 'function') {
                window.OrdersPage._showTiles();
            } else {
                document.body.classList.remove('ac-open');
                window.scrollTo(0, 0);
                document.getElementById('assignGlobalView').style.display = 'none';
                document.getElementById('tilesView').style.display = 'flex';
            }
        });

        fetchRatesBtn?.addEventListener('click', async () => {
            const order = form._agSelectedOrder;
            if (!order) return;
            const cnor = b2b2cMap.get(order.CONSIGNOR) || {};
            const cnee = b2b2cMap.get(order.CONSIGNEE) || {};
            const boxes = boxesAll.filter(b => String(b.REFERENCE) === String(order.REFERENCE));
            const prods = prodsAll.filter(p => String(p.REFERENCE) === String(order.REFERENCE) && p.DOC_TYPE !== 'EWB');
            fetchRatesBtn.disabled = true;
            fetchRatesBtn.textContent = 'Fetching...';
            try {
                const res = await callApi('/api/intl/get-rates', {
                    origin_pincode: cnor.PINCODE || order.ORIGIN_PINCODE || '248001',
                    destination_pincode: cnee.PINCODE || order.DEST_PINCODE || '0000',
                    country_code: cnee.ZONE || order.ZONE || '',
                    country_name: cnee.COUNTRY || '',
                    city: cnee.CITY || order.DEST_CITY || '',
                    state: cnee.CODE_STATE || cnee.STATE || '',
                    state_name: cnee.STATE || '',
                    shipment_type: shipTypeSel?.value || '1',
                    boxes: boxes.map(b => ({ actualWeight: b.WEIGHT, length: b.LENGTH, breadth: b.BREADTH, height: b.HIGHT })),
                    products: prods.map(p => ({ name: p.PRODUCT, hsnCode: p.HSN_CODE, qty: p.QTY, amount: p.AMOUNT })),
                }, 'POST');
                _renderRates(res?.data || []);
            } catch (err) {
                if (ratesBox) {
                    ratesBox.innerHTML = `<p class="text-xs text-red-700 bg-red-50 p-2 rounded">${err.message}</p>`;
                    ratesBox.classList.remove('hidden');
                }
            } finally {
                fetchRatesBtn.disabled = false;
                fetchRatesBtn.textContent = 'Fetch Rates';
            }
        });

        const _submitIntl = async () => {
            const order = form._agSelectedOrder;
            if (!order) return;
            submitBtn.disabled = true;
            btnText.textContent = 'Posting...';
            spinner?.classList.remove('hidden');
            responseEl?.classList.add('hidden');
            // Manual Intl AWB filled -> data update ONLY, no external post
            // is made at all (user already has the AWB from the airline/agent).
            const manualAwb = (intlAwbInput?.value?.trim() || '');
            if (manualAwb) {
                try {
                    if (typeof updateOrder === 'function') {
                        await updateOrder(order.REFERENCE, {
                            INTL_AWB: manualAwb,
                            INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || order.INTL_CARRIER || 'Intl',
                        });
                    }
                    order.INTL_AWB = manualAwb;
                    order.INTL_CARRIER = selectedRate?.product_name || selectedRate?.courier_name || order.INTL_CARRIER || 'Intl';
                    try { (form._agRender || renderList)(form._agAll || []); } catch (_) {}
                    if (summaryEl) selectGlobalOrder(order, null);
                    responseEl.textContent = `Intl AWB saved (no post): ${manualAwb}`;
                    responseEl.className = 'mt-2 p-3 text-sm rounded-md bg-green-100 text-green-800';
                    responseEl.classList.remove('hidden');
                } catch (err) {
                    responseEl.textContent = `Error: ${err.message}`;
                    responseEl.className = 'mt-2 p-3 text-sm rounded-md bg-red-100 text-red-800';
                    responseEl.classList.remove('hidden');
                } finally {
                    submitBtn.disabled = false;
                    _syncAgSubmitMode();
                    spinner?.classList.add('hidden');
                }
                return;
            }
            try {
                const res = await callApi('/api/intl/book', {
                    reference: order.REFERENCE,
                    courier_id: selectedRate?.courier_id || null,
                    product_code: selectedRate?.product_code || '',
                    shipment_type: shipTypeSel?.value || '1',
                    consignor_doc_type: docTypeSel?.value || '1',
                    consignor_doc_no: docNoInput?.value?.trim() || '',
                }, 'POST');
                if (res.awb && typeof updateOrder === 'function') {
                    // Intl leg ONLY — domestic CARRIER/AWB_NUMBER (nearby-airport
                    // leg) must stay untouched; both AWBs are needed downstream.
                    await updateOrder(order.REFERENCE, { INTL_AWB: res.awb, INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || 'Intl' });
                }
                responseEl.textContent = `Booked! AWB: ${res.awb || 'Generated'}`;
                responseEl.className = 'mt-2 p-3 text-sm rounded-md bg-green-100 text-green-800';
                responseEl.classList.remove('hidden');
            } catch (err) {
                responseEl.textContent = `Error: ${err.message}`;
                responseEl.className = 'mt-2 p-3 text-sm rounded-md bg-red-100 text-red-800';
                responseEl.classList.remove('hidden');
            } finally {
                submitBtn.disabled = false;
                _syncAgSubmitMode();
                spinner?.classList.add('hidden');
            }
        };

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            _submitIntl();
        });
    }
}
