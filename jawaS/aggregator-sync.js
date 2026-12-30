// ============================================================================
// AGGREGATOR-SYNC.JS — Self-built reusable Aggregator Sync UI (Tabs + Modal)
// RBAC: Manager+ only (ROLE_LEVELS >= 50).
// ============================================================================

(function () {
    const TARGET_CARRIERS = ['DELHIVERY', 'DTDC', 'BLUEDART', 'XPRESSBEES'];

    function isManagerPlus() {
        try {
            const user = typeof getUser === 'function' ? getUser() : null;
            const role = String(user?.ROLE || '').toUpperCase();
            const levels = typeof ROLE_LEVELS !== 'undefined' ? ROLE_LEVELS : { MANAGER: 50 };
            return (levels[role] || 0) >= (levels['MANAGER'] || 50);
        } catch (_) {
            return false;
        }
    }

    function isAutoSyncCarrier(carrierCode) {
        const up = String(carrierCode || '').trim().toUpperCase();
        return TARGET_CARRIERS.some(k => up.includes(k));
    }

    function _esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    async function _apiFetch(url, method = 'GET', body = null) {
        const token = typeof getSessionId === 'function' ? getSessionId() : '';
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;
        const opts = { method, headers, cache: 'no-store' };
        if (body !== null && method !== 'GET') opts.body = JSON.stringify(body);
        const res = await fetch(url, opts);
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.status === 'error') {
            throw new Error(json.detail || json.message || `Request failed (${res.status})`);
        }
        return json;
    }

    function _buildHtml(uid) {
        return `
        <div id="${uid}-root" class="space-y-4">
            <div id="${uid}-preview" class="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-700">
                <div class="flex items-center justify-between">
                    <span class="font-semibold text-sky-900">Loading order preview...</span>
                    <span id="${uid}-seg-badge" class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-semibold">—</span>
                </div>
            </div>

            <!-- Section 1: Aggregator & Parameters -->
            <div class="rounded-lg border border-gray-200 p-4 space-y-3 bg-gray-50/50">
                <div class="flex items-center justify-between gap-2">
                    <div class="text-xs font-semibold uppercase tracking-wide text-gray-500">1. Aggregator &amp; Pickup Setup</div>
                    <div id="${uid}-wallet" class="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Wallet: —</div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="text-xs font-medium text-gray-700">Aggregator</label>
                        <select id="${uid}-agg" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="bigship">Bigship Direct</option>
                            <option value="shiprocket">Shiprocket</option>
                            <option value="nimbuspost">NimbusPost v2</option>
                            <option value="delhivery">Delhivery Direct (Coming soon)</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Pickup Warehouse</label>
                        <select id="${uid}-wh" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="">Loading warehouses...</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Segment Rule</label>
                        <select id="${uid}-seg" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="">Auto (&gt;30kg or &gt;1pc = B2B)</option>
                            <option value="domestic_b2b">Domestic B2B (LRN)</option>
                            <option value="domestic_b2c">Domestic B2C (AWB)</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Risk Type</label>
                        <select id="${uid}-risk" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="2">Owner Risk</option>
                            <option value="1">Third Party Insurance</option>
                            <option value="3">Carrier Risk</option>
                        </select>
                    </div>
                </div>
                <button type="button" id="${uid}-save-btn" class="btn w-full flex items-center justify-center gap-2 text-sm">
                    <span>Save Draft Order &amp; Fetch Couriers</span>
                </button>
            </div>

            <!-- Section 2: Courier Selection & Execution -->
            <div id="${uid}-exec-box" class="hidden rounded-lg border border-gray-200 p-4 space-y-3 bg-white">
                <div class="flex items-center justify-between">
                    <div class="text-xs font-semibold uppercase tracking-wide text-gray-500">2. Select Courier &amp; Execute</div>
                    <span id="${uid}-draft-id" class="text-xs font-mono text-gray-600"></span>
                </div>
                <div id="${uid}-rates" class="max-h-60 overflow-y-auto space-y-2"></div>
                <div class="flex items-center gap-2">
                    <button type="button" id="${uid}-exec-btn" disabled class="btn flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-45">
                        <span>Execute &amp; Manifest Selected Courier</span>
                    </button>
                    <button type="button" id="${uid}-del-btn" class="px-3 py-2 rounded-md border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 text-sm font-medium shrink-0">
                        Delete Draft
                    </button>
                </div>
            </div>

            <div id="${uid}-msg" class="hidden p-3 text-sm rounded-md"></div>
        </div>`;
    }

    function mount(container, reference, options = {}) {
        if (!container) return;
        if (!isManagerPlus()) {
            container.innerHTML = `<div class="p-4 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">Manager+ role required to use Aggregator Sync.</div>`;
            return;
        }

        const uid = 'aggsync-' + Math.random().toString(36).slice(2, 8);
        container.innerHTML = _buildHtml(uid);

        const previewEl = document.getElementById(`${uid}-preview`);
        const walletEl  = document.getElementById(`${uid}-wallet`);
        const aggSel    = document.getElementById(`${uid}-agg`);
        const whSel     = document.getElementById(`${uid}-wh`);
        const segSel    = document.getElementById(`${uid}-seg`);
        const riskSel   = document.getElementById(`${uid}-risk`);
        const saveBtn   = document.getElementById(`${uid}-save-btn`);
        const execBox   = document.getElementById(`${uid}-exec-box`);
        const draftIdEl = document.getElementById(`${uid}-draft-id`);
        const ratesEl   = document.getElementById(`${uid}-rates`);
        const execBtn   = document.getElementById(`${uid}-exec-btn`);
        const delBtn    = document.getElementById(`${uid}-del-btn`);
        const msgEl     = document.getElementById(`${uid}-msg`);

        let state = {
            reference,
            customOrderId: '',
            segmentType: '',
            selectedCourier: null,
            walletBalance: null,
            isReassign: false,
            isManifested: false,
            rates: [],
        };

        function _syncDelBtn() {
            if (!delBtn) return;
            delBtn.textContent = state.isManifested ? 'Cancel Manifested Order' : 'Delete Draft';
        }

        function _adjustedTotal(r, riskTypeId) {
            const rawTotal = parseFloat(r.total ?? r.total_freight ?? r.totalCharge ?? 0) || 0;
            const defaultRisk = parseFloat(r.riskCharge ?? r.riskType ?? 0) || 0;
            const riskCharges = Array.isArray(r.riskCharges) ? r.riskCharges : [];
            if (!riskCharges.length) return { total: rawTotal, risk: defaultRisk, hasRiskOptions: false };
            const matched = riskCharges.find(rc => parseInt(rc.typeId || 0, 10) === parseInt(riskTypeId || 2, 10));
            if (!matched) return { total: rawTotal, risk: defaultRisk, hasRiskOptions: true };
            const selectedRisk = parseFloat(matched.chargeValue || 0) || 0;
            return {
                total: Math.round((rawTotal - defaultRisk + selectedRisk) * 100) / 100,
                risk: selectedRisk,
                hasRiskOptions: true,
            };
        }

        function showMsg(text, tone = 'info') {
            const cls = tone === 'error'
                ? 'bg-red-100 text-red-800 border border-red-200'
                : tone === 'success'
                    ? 'bg-green-100 text-green-800 border border-green-200'
                    : 'bg-blue-50 text-blue-800 border border-blue-200';
            msgEl.className = `p-3 text-sm rounded-md ${cls}`;
            msgEl.innerHTML = text;
            msgEl.classList.remove('hidden');
        }

        function renderRates(rates) {
            state.rates = Array.isArray(rates) ? rates : [];
            state.selectedCourier = null;
            execBtn.disabled = true;
            draftIdEl.textContent = `Draft ID: ${state.customOrderId} (${state.segmentType})`;
            const riskId = parseInt(riskSel.value, 10) || 2;
            if (!state.rates.length) {
                ratesEl.innerHTML = '<div class="text-sm text-gray-500 p-2">No serviceable couriers returned.</div>';
            } else {
                ratesEl.innerHTML = state.rates.map((r, idx) => {
                    const cid = r.courierId ?? r.courier_partner_id ?? '';
                    const cname = r.courierName || 'Courier';
                    const adj = _adjustedTotal(r, riskId);
                    const total = adj.total.toFixed(2);
                    const base = parseFloat(r.base_freight ?? r.courierCharge ?? 0) || 0;
                    const tat = r.tat ? `${r.tat}d` : '—';
                    const zone = r.zone || '';
                    const riskNote = adj.hasRiskOptions
                        ? ` · Base: ₹${base.toFixed(2)} · Risk: ₹${adj.risk.toFixed(2)}`
                        : '';
                    return `
                    <label class="flex items-center justify-between gap-3 p-2.5 rounded border border-gray-200 hover:border-sky-400 cursor-pointer">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <input type="radio" name="${uid}-courier" value="${idx}" class="h-4 w-4 text-sky-600">
                            <div class="min-w-0">
                                <div class="font-semibold text-sm text-gray-800 truncate">${_esc(cname)}</div>
                                <div class="text-xs text-gray-500">${_esc(r.courierType || 'Surface')} · TAT: ${_esc(tat)} ${zone ? '· ' + _esc(zone) : ''}${riskNote}</div>
                            </div>
                        </div>
                        <div class="text-right shrink-0">
                            <div class="font-bold text-sm text-gray-900">₹${_esc(total)}</div>
                            <div class="text-[11px] text-gray-400">ID: ${_esc(cid)}</div>
                        </div>
                    </label>`;
                }).join('');

                ratesEl.querySelectorAll(`input[name="${uid}-courier"]`).forEach(radio => {
                    radio.addEventListener('change', () => {
                        const r = state.rates[parseInt(radio.value, 10)];
                        const totalVal = _adjustedTotal(r, parseInt(riskSel.value, 10) || 2).total;
                        state.selectedCourier = {
                            courierId: String(r.courierId ?? r.courier_partner_id ?? ''),
                            courierName: String(r.courierName || ''),
                            total: totalVal,
                        };
                        execBtn.disabled = false;
                        if (state.walletBalance !== null && totalVal > state.walletBalance) {
                            showMsg(`Warning: Selected courier charge (₹${totalVal.toFixed(2)}) exceeds Bigship wallet balance (₹${state.walletBalance.toFixed(2)}).`, 'error');
                        } else if (msgEl.classList.contains('bg-red-100')) {
                            msgEl.classList.add('hidden');
                        }
                    });
                });
            }
            execBox.classList.remove('hidden');
        }

        riskSel.addEventListener('change', () => {
            if (state.customOrderId && state.rates.length) {
                renderRates(state.rates);
            }
        });

        async function loadBalance(agg) {
            if (!walletEl) return;
            walletEl.textContent = 'Wallet: ...';
            try {
                const res = await _apiFetch(`/api/aggregators/balance?aggregator=${encodeURIComponent(agg)}`);
                const b = res.data || {};
                state.walletBalance = typeof b.balance === 'number' ? b.balance : null;
                walletEl.textContent = `Wallet: ${b.currency || '₹'}${b.balance_display ?? '—'}`;
            } catch (_) {
                state.walletBalance = null;
                walletEl.textContent = 'Wallet: —';
            }
        }

        async function loadWarehouses(agg) {
            whSel.innerHTML = '<option value="">Loading warehouses...</option>';
            try {
                const whRes = await _apiFetch(`/api/aggregators/warehouses?aggregator=${encodeURIComponent(agg)}`);
                const whs = whRes.data || [];
                whSel.innerHTML = whs.length
                    ? whs.map(w => `<option value="${_esc(w.warehouseId)}">${_esc(w.warehouseName)} (${_esc(w.pincode)} - ${_esc(w.city)})</option>`).join('')
                    : '<option value="">No warehouse found</option>';
            } catch (_) {
                whSel.innerHTML = '<option value="">No warehouse found</option>';
            }
        }

        aggSel.addEventListener('change', () => {
            const agg = aggSel.value;
            loadBalance(agg);
            loadWarehouses(agg);
            state.customOrderId = '';
            state.selectedCourier = null;
            execBox.classList.add('hidden');
            msgEl.classList.add('hidden');
        });

        async function loadInitial() {
            try {
                const [prevRes, whRes] = await Promise.all([
                    _apiFetch(`/api/aggregators/order-preview?reference=${encodeURIComponent(reference)}`),
                    _apiFetch(`/api/aggregators/warehouses?aggregator=bigship`),
                    loadBalance(aggSel.value),
                ]);
                const p = prevRes.data || {};
                state.isReassign = !!p.is_reassign;
                const segLabel = p.segment_type === 'domestic_b2b' ? 'B2B (LRN)' : 'B2C (AWB)';
                previewEl.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-semibold text-sky-900">Ref: ${_esc(p.reference)} | ${_esc(p.weight)} kg | ${_esc(p.pcs)} pcs | ₹${_esc(p.value)} (${_esc(p.payment_mode)})</span>
                        <span class="px-2 py-0.5 rounded bg-sky-600 text-white font-semibold">${segLabel}</span>
                    </div>
                    <div class="mt-1 text-slate-600">
                        ${_esc(p.consignor?.name)} (${_esc(p.consignor?.pincode)}) → ${_esc(p.consignee?.name)} (${_esc(p.consignee?.city)} - ${_esc(p.consignee?.pincode)})
                        ${p.segment_type === 'domestic_b2b' && !p.has_invoice_upload ? '<span class="ml-2 text-amber-700 font-medium">(Auto PDF invoice fallback ready)</span>' : ''}
                    </div>`;

                const whs = whRes.data || [];
                whSel.innerHTML = whs.length
                    ? whs.map(w => `<option value="${_esc(w.warehouseId)}">${_esc(w.warehouseName)} (${_esc(w.pincode)} - ${_esc(w.city)})</option>`).join('')
                    : '<option value="">No warehouse found</option>';

                if (p.existing_draft && p.existing_draft.custom_order_id) {
                    const d = p.existing_draft;
                    if (d.warehouse_id) whSel.value = String(d.warehouse_id);
                    if (d.segment_type) segSel.value = d.segment_type;
                    state.customOrderId = d.custom_order_id;
                    state.segmentType = d.segment_type || p.segment_type;
                    renderRates(d.rates || []);
                    showMsg(`Existing draft loaded (<b>${_esc(state.customOrderId)}</b>). Select a courier to manifest, or click Save to refresh rates.`, 'info');
                }
            } catch (err) {
                showMsg(`Init error: ${_esc(err.message)}`, 'error');
            }
        }

        saveBtn.addEventListener('click', async () => {
            const agg = aggSel.value;
            const whRaw = String(whSel.value || '').trim();
            const whId = /^\d+$/.test(whRaw) ? parseInt(whRaw, 10) : whRaw;
            if ((agg === 'bigship' || agg === 'nimbuspost') && !whId) {
                showMsg('Please select a Pickup Warehouse first.', 'error');
                return;
            }
            msgEl.classList.add('hidden');
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving draft & fetching couriers...';
            try {
                const res = await _apiFetch('/api/aggregators/save-order', 'POST', {
                    aggregator: agg,
                    reference,
                    warehouse_id: whId || 0,
                    segment_type: segSel.value || null,
                });
                const d = res.data || {};
                state.customOrderId = d.custom_order_id || '';
                state.segmentType = d.segment_type || '';
                state.isManifested = false;
                _syncDelBtn();
                renderRates(d.rates || []);
                showMsg(
                    `${d.reused_draft ? 'Existing draft reused' : 'Draft order saved'} (<b>${_esc(state.customOrderId)}</b>). Select a courier to manifest.`,
                    'info'
                );
            } catch (err) {
                showMsg(`Save Order failed: ${_esc(err.message)}`, 'error');
            } finally {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save Draft Order & Fetch Couriers';
            }
        });

        execBtn.addEventListener('click', async () => {
            if (!state.customOrderId || !state.selectedCourier) return;
            msgEl.classList.add('hidden');
            execBtn.disabled = true;
            execBtn.textContent = 'Executing & manifesting...';
            try {
                async function _doExec(writeToken) {
                    return _apiFetch('/api/aggregators/execute-carrier', 'POST', {
                        aggregator: aggSel.value,
                        reference,
                        custom_order_id: state.customOrderId,
                        courier_id: state.selectedCourier.courierId,
                        courier_name: state.selectedCourier.courierName,
                        segment_type: state.segmentType || null,
                        risk_type_id: parseInt(riskSel.value, 10) || 2,
                        write_token: writeToken || '',
                    });
                }
                let res;
                if (state.isReassign && typeof window.OtpGate !== 'undefined') {
                    const wt = await window.OtpGate.ask(
                        { otp_type: 'order_write', title: 'Re-assign Carrier (2FA / OTP)' },
                        reference
                    );
                    res = await _doExec(wt);
                } else {
                    try {
                        res = await _doExec('');
                    } catch (innerErr) {
                        const m = String(innerErr?.message || '').toUpperCase();
                        if ((m.includes('2FA') || m.includes('OTP')) && typeof window.OtpGate !== 'undefined') {
                            state.isReassign = true;
                            const wt = await window.OtpGate.ask(
                                { otp_type: 'order_write', title: 'Re-assign Carrier (2FA / OTP)' },
                                reference
                            );
                            res = await _doExec(wt);
                        } else {
                            throw innerErr;
                        }
                    }
                }
                const d = res.data || {};
                state.isManifested = true;
                _syncDelBtn();
                const labelLink = d.label_url
                    ? ` <a href="${_esc(d.label_url)}" target="_blank" rel="noopener" class="underline font-semibold ml-2">Download Label PDF</a>`
                    : '';
                showMsg(
                    `Manifested! Carrier: <b>${_esc(d.carrier_code)}</b> | AWB/LRN: <b>${_esc(d.final_awb)}</b>${labelLink}`,
                    'success'
                );
                if (typeof options.onSuccess === 'function') {
                    options.onSuccess(d);
                }
            } catch (err) {
                showMsg(`Execute failed: ${_esc(err.message)}`, 'error');
                execBtn.disabled = false;
            } finally {
                execBtn.textContent = 'Execute & Manifest Selected Courier';
            }
        });

        delBtn.addEventListener('click', async () => {
            if (!state.customOrderId) return;
            msgEl.classList.add('hidden');

            async function _doDelete(confirmCancel, writeToken) {
                const delRes = await _apiFetch('/api/aggregators/delete-draft', 'POST', {
                    aggregator: aggSel.value,
                    reference,
                    custom_order_id: state.customOrderId,
                    confirm_cancel: !!confirmCancel,
                    write_token: writeToken || '',
                });
                const dd = delRes.data || {};
                state.customOrderId = '';
                state.selectedCourier = null;
                state.isManifested = false;
                _syncDelBtn();
                ratesEl.innerHTML = '';
                execBox.classList.add('hidden');
                if (dd.remote_cancelled) {
                    showMsg(`Order cancelled on ${_esc(aggSel.value)} and local cache cleared. (${_esc(dd.remote_message || 'OK')})`, 'success');
                } else {
                    showMsg(`Local draft cleared. ${_esc(dd.remote_message || 'Draft was not manifested.')}`, 'info');
                }
            }

            async function _confirmAndCancel(reasonText) {
                const ok = window.confirm(
                    `WARNING: ${reasonText || 'This order is already MANIFESTED.'}\n\nContinuing will CANCEL the live shipment on ${aggSel.value}. Are you sure?`
                );
                if (!ok) return;
                let writeToken = '';
                if (typeof window.OtpGate !== 'undefined') {
                    writeToken = await window.OtpGate.ask(
                        { otp_type: 'order_write', title: 'Cancel Manifested Order (2FA / OTP)' },
                        reference
                    );
                }
                await _doDelete(true, writeToken);
            }

            delBtn.disabled = true;
            delBtn.textContent = state.isManifested ? 'Cancelling...' : 'Deleting...';
            try {
                if (state.isManifested) {
                    await _confirmAndCancel('This order is already MANIFESTED.');
                } else {
                    try {
                        await _doDelete(false, '');
                    } catch (innerErr) {
                        const msg = String(innerErr?.message || '');
                        if (msg.toUpperCase().includes('MANIFESTED')) {
                            state.isManifested = true;
                            await _confirmAndCancel(msg);
                        } else {
                            throw innerErr;
                        }
                    }
                }
            } catch (err) {
                showMsg(`Delete Draft failed: ${_esc(err.message)}`, 'error');
            } finally {
                delBtn.disabled = false;
                _syncDelBtn();
            }
        });

        loadInitial();
    }

    function mountCalculator(container, reference) {
        if (!container) return;
        if (!isManagerPlus()) {
            container.innerHTML = `<div class="p-4 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm">Manager+ role required to use Rate Calculator.</div>`;
            return;
        }
        const uid = 'aggcalc-' + Math.random().toString(36).slice(2, 8);
        container.innerHTML = `
        <div class="space-y-4">
            <div id="${uid}-preview" class="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-700">
                Loading order preview...
            </div>
            <div class="rounded-lg border border-gray-200 p-4 space-y-3 bg-gray-50/50">
                <div class="flex items-center justify-between gap-2">
                    <div class="text-xs font-semibold uppercase tracking-wide text-gray-500">Rate Calculator (No Draft Created)</div>
                    <div id="${uid}-wallet" class="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Wallet: —</div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="text-xs font-medium text-gray-700">Aggregator</label>
                        <select id="${uid}-agg" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="bigship">Bigship Direct</option>
                            <option value="shiprocket">Shiprocket</option>
                            <option value="nimbuspost">NimbusPost v2</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Pickup Warehouse</label>
                        <select id="${uid}-wh" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="">Loading warehouses...</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Segment Rule</label>
                        <select id="${uid}-seg" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="">Auto (&gt;30kg or &gt;1pc = B2B)</option>
                            <option value="domestic_b2b">Domestic B2B</option>
                            <option value="domestic_b2c">Domestic B2C</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs font-medium text-gray-700">Risk Type</label>
                        <select id="${uid}-risk" class="mt-1 form-input bg-white text-sm w-full">
                            <option value="2">Owner Risk</option>
                            <option value="1">Third Party Insurance</option>
                            <option value="3">Carrier Risk</option>
                        </select>
                    </div>
                </div>
                <button type="button" id="${uid}-btn" class="btn w-full flex items-center justify-center gap-2 text-sm">
                    <span>Calculate Live Rates</span>
                </button>
            </div>
            <div id="${uid}-results" class="hidden space-y-2 max-h-72 overflow-y-auto"></div>
            <div id="${uid}-local-others" class="border-t border-gray-200 pt-3 space-y-2"></div>
            <div id="${uid}-msg" class="hidden p-3 text-sm rounded-md"></div>
        </div>`;

        const previewEl = document.getElementById(`${uid}-preview`);
        const walletEl  = document.getElementById(`${uid}-wallet`);
        const aggSel    = document.getElementById(`${uid}-agg`);
        const whSel     = document.getElementById(`${uid}-wh`);
        const segSel    = document.getElementById(`${uid}-seg`);
        const riskSel   = document.getElementById(`${uid}-risk`);
        const calcBtn   = document.getElementById(`${uid}-btn`);
        const resEl     = document.getElementById(`${uid}-results`);
        const localEl   = document.getElementById(`${uid}-local-others`);
        const msgEl     = document.getElementById(`${uid}-msg`);

        function renderLocalBookOrderRates() {
            if (!localEl) return;
            const data = window._lastAcData || window._acData || window.appData || {};
            const ordersMap = data.ORDERS || {};
            const order = ordersMap[reference] || Object.values(ordersMap).find(o => String(o?.REFERENCE) === String(reference));
            if (!window.CarrierCalc || !order || !data.CARRIERS || !data.RATES) {
                localEl.innerHTML = '<div class="text-xs text-gray-400">Local rate list unavailable.</div>';
                return;
            }
            const b2b2cMap = data.B2B2C || {};
            const consignee = b2b2cMap[order.CONSIGNEE] || Object.values(b2b2cMap).find(c => String(c?.UID) === String(order.CONSIGNEE)) || {};
            const ratesArr = Array.isArray(data.RATES) ? data.RATES : Object.values(data.RATES);
            const zone = order.ZONE || consignee.ZONE || '';
            const mode = order.MODE || '';
            const actualWgt = parseFloat(order.WEIGHT || order.CHG_WT || 0) || 0;
            const boxes = Object.values(data.MULTIBOX || {})
                .filter(b => String(b?.REFERENCE) === String(reference))
                .map(b => ({
                    actualWeight: parseFloat(b.WEIGHT || 0) || 0,
                    length: parseFloat(b.LENGTH || 0) || 0,
                    breadth: parseFloat(b.BREADTH || 0) || 0,
                    height: parseFloat(b.HIGHT || b.HEIGHT || 0) || 0,
                }));
            const others = [];
            if (mode && zone && actualWgt > 0) {
                Object.values(data.CARRIERS).forEach(cObj => {
                    if (!cObj || !cObj.COMPANY_CODE) return;
                    const res = window.CarrierCalc.calculateCarrierBuyCost({
                        carrierDetails: cObj,
                        ratesData: ratesArr,
                        mode,
                        receiverZone: zone,
                        actualWeight: actualWgt,
                        boxes,
                        declaredValue: parseFloat(order.VALUE || 0) || 0,
                        options: {
                            cod: String(order.COD || '').toLowerCase() === 'yes',
                            topay: String(order.TOPAY || '').toLowerCase() === 'yes',
                            fov: String(order.FOV || '').toLowerCase() === 'yes',
                        },
                    });
                    if (res && res.appliedRate !== null && res.appliedRate !== undefined && res.TOTAL_BUY_COST > 0) {
                        others.push(res);
                    }
                });
                others.sort((a, b) => a.TOTAL_BUY_COST - b.TOTAL_BUY_COST);
            }
            if (!others.length) {
                localEl.innerHTML = `<div class="text-xs text-gray-400">No local BookOrder rates for ${mode || '—'} / ${zone || '—'}.</div>`;
                return;
            }
            localEl.innerHTML = `
                <div class="flex items-center justify-between">
                    <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Other Carriers — BookOrder Rates (${others.length})</span>
                    <span class="text-[11px] text-gray-400">Sorted lowest first</span>
                </div>
                <div class="space-y-2 max-h-60 overflow-y-auto">
                    ${others.map((o, idx) => `
                        <div class="p-2.5 rounded-lg border ${idx === 0 ? 'border-emerald-300 bg-emerald-50/50' : 'border-gray-200 bg-gray-50/70'}">
                            <div class="flex items-center justify-between gap-2">
                                <div>
                                    <span class="font-bold font-mono text-gray-900 text-xs">${_esc(o.CARRIER)}</span>
                                    <span class="text-[11px] text-gray-500 font-mono ml-1">${_esc(o.rateUid)} @ ₹${_esc(o.appliedRate)}</span>
                                    ${idx === 0 ? '<span class="ml-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-semibold">Cheapest</span>' : ''}
                                </div>
                                <span class="font-mono font-bold text-sm ${idx === 0 ? 'text-emerald-700' : 'text-indigo-700'}">₹${Number(o.TOTAL_BUY_COST).toFixed(2)}</span>
                            </div>
                            <div class="text-[11px] text-gray-500 font-mono mt-1 flex flex-wrap gap-x-2">
                                <span>Wt:${_esc(o.chargeableWeight)}kg(÷${_esc(o.volDivisor)})</span>
                                <span>Fr:₹${_esc(o.BUY_FREIGHT)}</span>
                                <span>CN:₹${_esc(o.BUY_CN_COST)}</span>
                                <span>F+D:₹${_esc(o.BUY_FUEL_DEV)}</span>
                                <span>VAS:₹${_esc(o.BUY_VAS)}</span>
                                <span>Oth:₹${_esc(o.OTHER_BUY_COST)}</span>
                                <span>GST:₹${_esc(o.BUY_GST)}</span>
                            </div>
                        </div>`).join('')}
                </div>`;
        }

        function showMsg(text, tone = 'info') {
            const cls = tone === 'error'
                ? 'bg-red-100 text-red-800 border border-red-200'
                : 'bg-blue-50 text-blue-800 border border-blue-200';
            msgEl.className = `p-3 text-sm rounded-md ${cls}`;
            msgEl.innerHTML = text;
            msgEl.classList.remove('hidden');
        }

        async function loadCalcAggData(agg) {
            walletEl.textContent = 'Wallet: ...';
            whSel.innerHTML = '<option value="">Loading warehouses...</option>';
            resEl.innerHTML = '';
            resEl.classList.add('hidden');
            msgEl.classList.add('hidden');
            const [whRes, balRes] = await Promise.all([
                _apiFetch(`/api/aggregators/warehouses?aggregator=${encodeURIComponent(agg)}`).catch(() => ({ data: [] })),
                _apiFetch(`/api/aggregators/balance?aggregator=${encodeURIComponent(agg)}`).catch(() => ({ data: {} })),
            ]);
            const whs = whRes.data || [];
            whSel.innerHTML = whs.length
                ? whs.map(w => `<option value="${_esc(w.warehouseId)}">${_esc(w.warehouseName)} (${_esc(w.pincode)})</option>`).join('')
                : '<option value="">Order Origin Pincode</option>';
            const b = balRes.data || {};
            walletEl.textContent = `Wallet: ${b.currency || '₹'}${b.balance_display ?? '—'}`;
        }

        aggSel.addEventListener('change', () => {
            loadCalcAggData(aggSel.value);
        });

        async function init() {
            try {
                const [prevRes] = await Promise.all([
                    _apiFetch(`/api/aggregators/order-preview?reference=${encodeURIComponent(reference)}`),
                    loadCalcAggData(aggSel.value),
                ]);
                const p = prevRes.data || {};
                const segLabel = p.segment_type === 'domestic_b2b' ? 'B2B' : 'B2C';
                previewEl.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-semibold text-sky-900">Ref: ${_esc(p.reference)} | ${_esc(p.weight)} kg | ${_esc(p.pcs)} pcs | ₹${_esc(p.value)} (${_esc(p.payment_mode)})</span>
                        <span class="px-2 py-0.5 rounded bg-sky-600 text-white font-semibold">${segLabel}</span>
                    </div>
                    <div class="mt-1 text-slate-600">${_esc(p.consignor?.pincode)} → ${_esc(p.consignee?.city)} (${_esc(p.consignee?.pincode)})</div>`;
            } catch (err) {
                showMsg(`Init error: ${_esc(err.message)}`, 'error');
            }
        }

        calcBtn.addEventListener('click', async () => {
            msgEl.classList.add('hidden');
            calcBtn.disabled = true;
            calcBtn.textContent = 'Calculating...';
            try {
                const whRaw = String(whSel.value || '').trim();
                const res = await _apiFetch('/api/aggregators/calculate', 'POST', {
                    aggregator: aggSel.value,
                    reference,
                    warehouse_id: whRaw ? (/^\d+$/.test(whRaw) ? parseInt(whRaw, 10) : whRaw) : null,
                    segment_type: segSel.value || null,
                    risk_type_id: parseInt(riskSel.value, 10) || 2,
                });
                const d = res.data || {};
                const rates = d.rates || [];
                if (!rates.length) {
                    resEl.innerHTML = '<div class="text-sm text-gray-500 p-2">No serviceable couriers found.</div>';
                } else {
                    resEl.innerHTML = rates.map(r => {
                        const cname = r.courierName || 'Courier';
                        const total = r.totalCharge ?? r.total ?? 0;
                        const base = r.courierCharge ?? r.base_freight ?? 0;
                        const lr = r.lrCost ?? 0;
                        const tat = r.tat ? `${r.tat}d` : '—';
                        const zone = r.zone || '';
                        return `
                        <div class="flex items-center justify-between gap-3 p-2.5 rounded border border-gray-200 bg-white">
                            <div class="min-w-0">
                                <div class="font-semibold text-sm text-gray-800 truncate">${_esc(cname)}</div>
                                <div class="text-xs text-gray-500">${_esc(r.courierType || 'Surface')} · TAT: ${_esc(tat)} ${zone ? '· ' + _esc(zone) : ''} · Wt: ${_esc(r.weight ?? '—')}kg</div>
                                <div class="text-[11px] text-gray-400">Base: ₹${_esc(base)}${parseFloat(lr) > 0 ? ' · LR: ₹' + _esc(lr) : ''}${parseFloat(r.oda || 0) > 0 ? ' · ODA: ₹' + _esc(r.oda) : ''}${parseFloat(r.pickup_Charge || 0) > 0 ? ' · Pickup: ₹' + _esc(r.pickup_Charge) : ''}</div>
                            </div>
                            <div class="text-right shrink-0">
                                <div class="font-bold text-sm text-sky-700">₹${_esc(total)}</div>
                                <div class="text-[11px] text-gray-400">ID: ${_esc(r.courier_partner_id ?? r.courierId ?? '')}</div>
                            </div>
                        </div>`;
                    }).join('');
                }
                resEl.classList.remove('hidden');
                showMsg(`${rates.length} courier rate(s) fetched for ${_esc(d.source_pincode)} → ${_esc(d.dest_pincode)} (${_esc(d.segment_type)}).`, 'info');
            } catch (err) {
                showMsg(`Calculate failed: ${_esc(err.message)}`, 'error');
            } finally {
                calcBtn.disabled = false;
                calcBtn.textContent = 'Calculate Live Rates';
            }
        });

        init();
        renderLocalBookOrderRates();
    }

    function openModal(reference, options = {}) {
        let modal = document.getElementById('aggregatorSyncModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'aggregatorSyncModal';
            modal.className = 'modal-overlay hidden';
            modal.innerHTML = `
                <div class="modal-content max-w-xl w-full space-y-4">
                    <div class="flex justify-between items-center border-b border-gray-200 pb-3">
                        <h3 class="text-lg font-bold text-gray-800">Aggregator Sync</h3>
                        <button type="button" id="aggSyncModalClose" class="btn-close" aria-label="Close">✕</button>
                    </div>
                    <div id="aggSyncModalBody"></div>
                </div>`;
            document.body.appendChild(modal);
            document.getElementById('aggSyncModalClose').addEventListener('click', () => {
                modal.classList.add('hidden');
            });
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.classList.add('hidden');
            });
        }
        const body = document.getElementById('aggSyncModalBody');
        modal.classList.remove('hidden');
        mount(body, reference, options);
    }

    window.AggregatorSync = {
        isManagerPlus,
        isAutoSyncCarrier,
        mount,
        mountCalculator,
        openModal,
    };
})();
