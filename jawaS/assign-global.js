// assign-global.js — Assign Global tile controller (posts international orders)

const _AG_SHIPMENT_TYPE_IDS = {
    '1': '1', 'parcel / sample': '1', 'parcel': '1', 'sample': '1',
    '2': '2', 'courier document': '2', 'dox': '2', 'document': '2', 'doc': '2',
    '4': '4', 'commercial': '4',
    '5': '5', 'cargo commercial': '5',
    '6': '6', 'e-commerce': '6', 'ecommerce': '6',
    '7': '7', 'csb v': '7',
    '8': '8', 'fair & exhibition': '8',
};

window.resolveIntlShipmentTypeId = function(val) {
    const k = String(val || '').trim().toLowerCase();
    return _AG_SHIPMENT_TYPE_IDS[k] || '1';
};

window.isGlobalShipmentOrder = function(o, b2b2cLookup) {
    if (!o || !o.REFERENCE) return false;
    const getContact = (uid) => {
        if (!uid) return null;
        if (b2b2cLookup instanceof Map) return b2b2cLookup.get(uid);
        if (b2b2cLookup && typeof b2b2cLookup === 'object') return b2b2cLookup[uid];
        return null;
    };
    const isIndianPin = (p) => /^[0-9]{6}$/.test(String(p || '').trim());
    const isForeignPincode = (p) => {
        const v = String(p || '').trim();
        return v && v !== '0000' && !isIndianPin(v);
    };
    const normCountry = (v) => String(v || '').trim().toUpperCase();
    const cnee = getContact(o.CONSIGNEE);
    const cnor = getContact(o.CONSIGNOR);
    const zone = normCountry(o.ZONE || cnee?.ZONE);
    const cneeGlobal = normCountry(cnee?.GLOBAL) === 'Y';
    const ctry = normCountry(cnee?.COUNTRY);
    const is2LetterCountry = /^[A-Z]{2}$/.test(zone) && zone !== 'IN';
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

async function _agFetchRates(order, cnor, cnee, boxes, prods, shipType) {
    const isImport = String(order.BOOKING_TYPE || '').trim().toUpperCase() === 'IMPORT';
    const foreignParty = isImport ? cnor : cnee;
    const indianParty = isImport ? cnee : cnor;
    return await callApi('/api/intl/get-rates', {
        origin_pincode: indianParty.PINCODE || (isImport ? order.DEST_PINCODE : order.ORIGIN_PINCODE) || '248001',
        destination_pincode: foreignParty.PINCODE || (isImport ? order.ORIGIN_PINCODE : order.DEST_PINCODE) || '0000',
        country_code: foreignParty.ZONE || (isImport ? order.ORIGIN_COUNTRY_CODE : order.DEST_COUNTRY_CODE) || order.ZONE || '',
        country_name: foreignParty.COUNTRY || (isImport ? order.ORIGIN_COUNTRY : order.DEST_COUNTRY) || '',
        city: foreignParty.CITY || (isImport ? order.ORIGIN_CITY : order.DEST_CITY) || '',
        state: foreignParty.CODE_STATE || foreignParty.STATE || '',
        state_name: foreignParty.STATE || '',
        shipment_type: shipType || '1',
        booking_type: isImport ? '2' : '1',
        boxes: boxes.map(b => ({ actualWeight: b.WEIGHT, length: b.LENGTH, breadth: b.BREADTH, height: b.HIGHT })),
        products: prods.map(p => ({ name: p.PRODUCT, hsnCode: p.HSN_CODE, qty: p.QTY, amount: p.AMOUNT })),
    }, 'POST');
}

window.mountAssignGlobalForm = function(containerEl, order, opts = {}) {
    if (!containerEl || !order) return;
    const data = window._lastAgData || window._lastAcData || window.appData || {};
    const b2b2cMap = typeof b2b2cDataMap !== 'undefined' && b2b2cDataMap.size
        ? b2b2cDataMap
        : new Map(Object.values(data.B2B2C || {}).filter(c => c?.UID).map(c => [c.UID, c]));
    const cnor = b2b2cMap.get(order.CONSIGNOR) || {};
    const cnee = b2b2cMap.get(order.CONSIGNEE) || {};
    const boxes = (typeof multiboxDataMap !== 'undefined' && multiboxDataMap.size)
        ? (multiboxDataMap.get(order.REFERENCE) || [])
        : Object.values(data.MULTIBOX || {}).filter(b => String(b.REFERENCE) === String(order.REFERENCE));
    const prods = ((typeof productDataMap !== 'undefined' && productDataMap.size)
        ? (productDataMap.get(order.REFERENCE) || [])
        : Object.values(data.PRODUCTS || {}).filter(p => String(p.REFERENCE) === String(order.REFERENCE)))
        .filter(p => p.DOC_TYPE !== 'EWB');

    const kycPairs = [];
    if (cnor.PAN)     kycPairs.push({ type: '1', no: String(cnor.PAN).trim() });
    if (cnor.AADHAAR) kycPairs.push({ type: '2', no: String(cnor.AADHAAR).trim() });
    if (cnor.GSTIN)   kycPairs.push({ type: '4', no: String(cnor.GSTIN).trim() });
    const allUploads = Object.values(data.UPLOADS || {});
    const kycUploads = allUploads.filter(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'KYC' && (String(u.REFERENCE || '') === String(order.REFERENCE) || (order.CONSIGNOR && String(u.CUSTOMER_UID || '') === String(order.CONSIGNOR))));
    const prodUploads = allUploads.filter(u => String(u.UPLOAD_TYPE || '').toUpperCase() === 'PRODUCT' && String(u.REFERENCE || '') === String(order.REFERENCE));
    const defaultDocType  = kycPairs[0]?.type || '1';
    const defaultDocNo    = kycPairs[0]?.no   || '';
    const defaultDocType2 = kycPairs[1]?.type || (defaultDocType !== '2' ? '2' : '1');
    const defaultDocNo2   = kycPairs[1]?.no   || '';
    const defaultTaxOpt   = order.TAX_PAYMENT_OPT || 'Not Applicable';
    const defaultGstApp   = order.GST_APP_INV || 'No';

    containerEl.innerHTML = `
        <div class="space-y-4">
            <div class="flex items-center justify-between gap-2">
                <p class="text-xs text-gray-500">Fetch international rates &amp; post global booking.</p>
                <button type="button" data-ag="fetch-rates" class="btn btn-sm shrink-0">Fetch Global Rates</button>
            </div>
            <div class="p-3 bg-gray-50 border border-gray-200 rounded text-xs text-gray-700">
                <div class="grid grid-cols-2 gap-2">
                    <div><span class="text-gray-400">Client:</span> <b>${order.CODE || ''}</b></div>
                    <div><span class="text-gray-400">Date:</span> <b>${fmtDate(order.ORDER_DATE)}</b></div>
                    <div><span class="text-gray-400">Weight:</span> <b>${order.WEIGHT || 0} kg (Chg: ${order.CHG_WT || 0} kg)</b></div>
                    <div><span class="text-gray-400">Value:</span> <b>₹${order.VALUE || 0} (${boxes.length || order.PIECS || 1} box)</b></div>
                    <div class="col-span-2"><span class="text-gray-400">From:</span> <b>${cnor.NAME || order.CONSIGNOR}</b> (${cnor.CITY || order.ORIGIN_CITY || ''}, ${cnor.PINCODE || order.ORIGIN_PINCODE || ''})</div>
                    <div class="col-span-2"><span class="text-gray-400">To:</span> <b>${cnee.NAME || order.CONSIGNEE}</b> (${cnee.CITY || order.DEST_CITY || ''}, ${cnee.COUNTRY || order.ZONE || ''})</div>
                    <div class="col-span-2"><span class="text-gray-400">Products:</span> ${prods.map(p => `${p.PRODUCT} [HSN:${p.HSN_CODE || '-'} x${p.QTY || 1}]`).join(', ') || '—'}</div>
                </div>
            </div>
            <div data-ag="rates-box" class="hidden space-y-2"></div>
            <form data-ag="form" class="space-y-3">
                <div class="flex flex-wrap items-center justify-evenly sm:justify-between gap-x-3 gap-y-2 border border-gray-300 p-2 rounded">
                    <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                        <input data-ag="opt-consignor" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                        <span class="text-sm text-gray-700 whitespace-nowrap">Consignor</span>
                    </label>
                    <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                        <input data-ag="opt-consignee" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                        <span class="text-sm text-gray-700 whitespace-nowrap">Consignee</span>
                    </label>
                    <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                        <input data-ag="opt-client" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                        <span class="text-sm text-gray-700 whitespace-nowrap">Client</span>
                    </label>
                    <label class="inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1">
                        <input data-ag="opt-groups" type="checkbox" class="h-4 w-4 text-blue-600 border-gray-300 rounded">
                        <span class="text-sm text-gray-700 whitespace-nowrap">Groups</span>
                    </label>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="text-xs font-medium text-gray-700">Reference ID</label>
                        <input type="text" data-ag="ref" readonly value="${order.REFERENCE || ''}" class="mt-1 form-input bg-gray-100 text-sm">
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Shipment Type</label>
                        <select data-ag="ship-type" class="mt-1 form-input bg-white text-sm">
                            <option value="1">Parcel / Sample</option>
                            <option value="2">Courier Document</option>
                            <option value="4">Commercial</option>
                            <option value="5">Cargo Commercial</option>
                            <option value="6">E-commerce</option>
                            <option value="7">CSB V</option>
                            <option value="8">Fair &amp; Exhibition</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Consignor KYC 1 Type</label>
                        <select data-ag="doc-type" class="mt-1 form-input bg-white text-sm">
                            <option value="1" ${defaultDocType === '1' ? 'selected' : ''}>PAN</option>
                            <option value="2" ${defaultDocType === '2' ? 'selected' : ''}>Aadhaar</option>
                            <option value="4" ${defaultDocType === '4' ? 'selected' : ''}>GSTIN</option>
                            <option value="5">Passport</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Consignor KYC 1 Number</label>
                        <input type="text" data-ag="doc-no" value="${defaultDocNo}" class="mt-1 form-input text-sm" placeholder="PAN / Aadhaar / GSTIN">
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Consignor KYC 2 Type</label>
                        <select data-ag="doc-type-2" class="mt-1 form-input bg-white text-sm">
                            <option value="1" ${defaultDocType2 === '1' ? 'selected' : ''}>PAN</option>
                            <option value="2" ${defaultDocType2 === '2' ? 'selected' : ''}>Aadhaar</option>
                            <option value="4" ${defaultDocType2 === '4' ? 'selected' : ''}>GSTIN</option>
                            <option value="5">Passport</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Consignor KYC 2 Number</label>
                        <input type="text" data-ag="doc-no-2" value="${defaultDocNo2}" class="mt-1 form-input text-sm" placeholder="2nd ID (required)">
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Tax Payment (LUT / IGST)</label>
                        <select data-ag="tax-opt" class="mt-1 form-input bg-white text-sm">
                            <option value="Not Applicable" ${defaultTaxOpt === 'Not Applicable' ? 'selected' : ''}>Not Applicable</option>
                            <option value="LUT" ${defaultTaxOpt === 'LUT' ? 'selected' : ''}>LUT</option>
                            <option value="IGST Paid" ${defaultTaxOpt === 'IGST Paid' ? 'selected' : ''}>IGST Paid</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">GST Applicable on Invoice</label>
                        <select data-ag="gst-app" class="mt-1 form-input bg-white text-sm">
                            <option value="No" ${defaultGstApp === 'No' ? 'selected' : ''}>No</option>
                            <option value="Yes" ${defaultGstApp === 'Yes' ? 'selected' : ''}>Yes</option>
                        </select>
                    </div>
                    <div class="sm:col-span-2 flex items-center justify-between gap-2 p-2 rounded border ${kycUploads.length >= 2 && prodUploads.length >= 1 ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-800'} text-xs">
                        <span>Docs — <b>KYC:</b> ${kycUploads.length}/2 &bull; <b>Product/Inv:</b> ${prodUploads.length}/1</span>
                        ${typeof window.miniUploader?.setReference === 'function' ? `<button type="button" data-ag="open-upload" class="px-2 py-0.5 rounded bg-white border border-current font-semibold hover:opacity-80">Upload Docs</button>` : ''}
                    </div>
                    <div class="sm:col-span-2">
                        <label class="text-xs font-medium text-gray-700">Manual Intl AWB (optional)</label>
                        <input type="text" data-ag="intl-awb" value="${order.INTL_AWB || ''}" class="mt-1 form-input text-sm" placeholder="Leave blank for auto international AWB">
                    </div>
                </div>
                <div class="flex gap-3 pt-1">
                    <button type="button" data-ag="preview" class="btn-ghost flex-1">Preview Payload</button>
                    <button type="submit" data-ag="submit" class="btn flex-1 flex justify-center items-center disabled:opacity-45">Post</button>
                </div>
            </form>
            <div data-ag="resp" class="hidden"></div>
        </div>
    `;

    let selectedRate = null;
    const fetchBtn   = containerEl.querySelector('[data-ag="fetch-rates"]');
    const ratesBox   = containerEl.querySelector('[data-ag="rates-box"]');
    const form       = containerEl.querySelector('[data-ag="form"]');
    const shipTypeEl = containerEl.querySelector('[data-ag="ship-type"]');
    const docTypeEl  = containerEl.querySelector('[data-ag="doc-type"]');
    const docNoEl    = containerEl.querySelector('[data-ag="doc-no"]');
    const docType2El = containerEl.querySelector('[data-ag="doc-type-2"]');
    const docNo2El   = containerEl.querySelector('[data-ag="doc-no-2"]');
    const taxOptEl   = containerEl.querySelector('[data-ag="tax-opt"]');
    const gstAppEl   = containerEl.querySelector('[data-ag="gst-app"]');
    containerEl.querySelector('[data-ag="open-upload"]')?.addEventListener('click', () => window.miniUploader?.setReference(order.REFERENCE));
    if (shipTypeEl && order.SHIPMENT_TYPE) shipTypeEl.value = window.resolveIntlShipmentTypeId(order.SHIPMENT_TYPE);
    const intlAwbEl  = containerEl.querySelector('[data-ag="intl-awb"]');
    const previewBtn = containerEl.querySelector('[data-ag="preview"]');
    const submitBtn  = containerEl.querySelector('[data-ag="submit"]');
    const respEl     = containerEl.querySelector('[data-ag="resp"]');

    intlAwbEl?.addEventListener('input', () => {
        if (submitBtn && !submitBtn.disabled) submitBtn.textContent = intlAwbEl.value.trim() ? 'Save Intl AWB' : 'Post';
    });

    fetchBtn?.addEventListener('click', async () => {
        fetchBtn.disabled = true;
        fetchBtn.textContent = 'Fetching...';
        try {
            const res = await _agFetchRates(order, cnor, cnee, boxes, prods, shipTypeEl?.value);
            const list = res?.data || [];
            if (!list.length) {
                ratesBox.innerHTML = '<p class="text-xs text-amber-700 bg-amber-50 p-2 rounded">No international rates returned for this destination/weight.</p>';
                ratesBox.classList.remove('hidden');
                selectedRate = null;
                return;
            }
            ratesBox.innerHTML = list.map((r, i) => `
                <label class="flex items-center justify-between p-2 border rounded cursor-pointer hover:bg-indigo-50 ${i === 0 ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200'}">
                    <span class="flex items-center gap-2 text-xs">
                        <input type="radio" name="ag_modal_rate" value="${i}" ${i === 0 ? 'checked' : ''}>
                        <span><b class="text-gray-800">${r.product_name}</b> <span class="text-gray-500">(${r.product_code}) · ${r.tat_days}d · ${r.chargeable_weight}kg</span></span>
                    </span>
                    <span class="font-mono text-xs font-semibold text-indigo-700">₹${Number(r.total_with_gst || r.cost || 0).toFixed(2)}</span>
                </label>
            `).join('');
            ratesBox.classList.remove('hidden');
            selectedRate = list[0];
            ratesBox.querySelectorAll('input[name="ag_modal_rate"]').forEach(r => {
                r.addEventListener('change', () => { selectedRate = list[Number(r.value)] || null; });
            });
        } catch (err) {
            ratesBox.innerHTML = `<p class="text-xs text-red-700 bg-red-50 p-2 rounded">${err.message}</p>`;
            ratesBox.classList.remove('hidden');
        } finally {
            fetchBtn.disabled = false;
            fetchBtn.textContent = 'Fetch Global Rates';
        }
    });

    const run = async (dryRun) => {
        const manualAwb = (intlAwbEl?.value || '').trim();
        const agClient = !!containerEl.querySelector('[data-ag="opt-client"]')?.checked;
        const agGroups = !!containerEl.querySelector('[data-ag="opt-groups"]')?.checked;
        const notify = {
            consignor: !!containerEl.querySelector('[data-ag="opt-consignor"]')?.checked,
            consignee: !!containerEl.querySelector('[data-ag="opt-consignee"]')?.checked,
            ...(agClient || agGroups ? { client: agClient, groups: agGroups } : {}),
        };
        submitBtn.disabled = true;
        if (previewBtn) previewBtn.disabled = true;
        submitBtn.textContent = dryRun ? 'Previewing...' : (manualAwb ? 'Saving...' : 'Posting...');
        respEl.classList.add('hidden');
        try {
            if (!dryRun && manualAwb) {
                if (typeof updateOrder === 'function') {
                    await updateOrder(order.REFERENCE, { INTL_AWB: manualAwb, INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || 'Intl', notify });
                }
                respEl.textContent = `Saved Intl AWB: ${manualAwb}`;
                respEl.className = 'p-3 text-sm rounded-md bg-green-100 text-green-800';
                if (typeof opts.onBooked === 'function') opts.onBooked({ awb: manualAwb });
            } else {
                const res = await callApi('/api/intl/book', {
                    reference: order.REFERENCE,
                    courier_id: selectedRate?.courier_id || null,
                    product_code: selectedRate?.product_code || '',
                    shipment_type: shipTypeEl?.value || '1',
                    consignor_doc_type:   docTypeEl?.value || '1',
                    consignor_doc_no:     docNoEl?.value?.trim() || '',
                    consignor_doc_type_2: docType2El?.value || '2',
                    consignor_doc_no_2:   docNo2El?.value?.trim() || '',
                    tax_payment_opt:      taxOptEl?.value || 'Not Applicable',
                    gst_app_inv:          gstAppEl?.value || 'No',
                    dry_run: dryRun,
                }, 'POST');
                if (dryRun) {
                    respEl.innerHTML = `<div class="font-semibold mb-1">Payload Preview (Dry Run)</div><pre class="text-[11px] overflow-x-auto bg-white p-2 rounded border">${JSON.stringify(res.payload, null, 2)}</pre>`;
                    respEl.className = 'p-3 text-xs rounded-md bg-blue-50 text-blue-900 border border-blue-200';
                } else {
                    if (res?.awb && typeof updateOrder === 'function') {
                        const patch = {
                            INTL_AWB: res.awb,
                            INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || 'Intl',
                            notify,
                        };
                        if (res.skart_product_id) patch.SKART_PRODUCT_ID = res.skart_product_id;
                        if (res.skart_order_id)   patch.SKART_ORDER_ID   = res.skart_order_id;
                        if (res.skart_pickup_id)  patch.SKART_PICKUP_ID  = res.skart_pickup_id;
                        await updateOrder(order.REFERENCE, patch);
                    }
                    respEl.textContent = `Global booking confirmed! AWB: ${res?.awb || 'Generated'}`;
                    respEl.className = 'p-3 text-sm rounded-md bg-green-100 text-green-800';
                    if (typeof opts.onBooked === 'function') opts.onBooked(res);
                }
            }
            respEl.classList.remove('hidden');
        } catch (err) {
            respEl.textContent = `Error: ${err.message}`;
            respEl.className = 'p-3 text-sm rounded-md bg-red-100 text-red-800';
            respEl.classList.remove('hidden');
        } finally {
            submitBtn.disabled = false;
            if (previewBtn) previewBtn.disabled = false;
            submitBtn.textContent = (intlAwbEl?.value || '').trim() ? 'Save Intl AWB' : 'Post';
        }
    };

    previewBtn?.addEventListener('click', () => run(true));
    form?.addEventListener('submit', (e) => { e.preventDefault(); run(false); });
};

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
    };

    // WhatsApp audience checkboxes (same set as Assign Carrier). Backend
    // _send_carrier_assigned_wa gates every target type on this payload.
    const _collectAgNotify = () => {
        const agc = !!document.getElementById('ag-opt-client')?.checked;
        const agg = !!document.getElementById('ag-opt-groups')?.checked;
        return {
            consignor: !!document.getElementById('ag-opt-consignor')?.checked,
            consignee: !!document.getElementById('ag-opt-consignee')?.checked,
            ...(agc || agg ? { client: agc, groups: agg } : {}),
        };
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

    const isIntlOrder = (o) => window.isGlobalShipmentOrder(o, b2b2cMap);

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
                            notify:   _collectAgNotify(),
                        });
                    }
                    order.INTL_AWB = manualAwb;
                    try { (form._agRender || renderList)(form._agAll || []); } catch (_) {}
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
                    notify: _collectAgNotify(),
                }, 'POST');
                if (res.awb && typeof updateOrder === 'function') {
                    // Intl leg ONLY — domestic CARRIER/AWB_NUMBER (nearby-airport
                    // leg) must stay untouched; both AWBs are needed downstream.
                    const patch = {
                        INTL_AWB: res.awb,
                        INTL_CARRIER: selectedRate?.product_name || selectedRate?.courier_name || 'Intl',
                        notify: _collectAgNotify(),
                    };
                    if (res.skart_product_id) patch.SKART_PRODUCT_ID = res.skart_product_id;
                    if (res.skart_order_id)   patch.SKART_ORDER_ID   = res.skart_order_id;
                    if (res.skart_pickup_id)  patch.SKART_PICKUP_ID  = res.skart_pickup_id;
                    await updateOrder(order.REFERENCE, patch);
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
