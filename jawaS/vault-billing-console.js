// ============================================================================
// WEBAPP/jawaS/vault-billing-console.js
// Billing Console Tile — Unbilled Batch Management (Merge, Split, Shift)
// Strictly manages unbilled batches (INV_NUMBER empty). Minimum role: MANAGER+
// ============================================================================

const VaultBillingConsole = (() => {
    let _batches = [];
    let _selectedBatchKeys = new Set();
    let _activeBatchKey = null;
    let _selectedRefs = new Set();

    function _esc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function _fmtMoney(n) {
        return '₹' + (parseFloat(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function _fmtDate(ms) {
        if (!ms) return 'N/A';
        try {
            const n = Number(ms);
            const d = new Date(n > 1e10 ? n : n * 1000);
            if (isNaN(d.getTime())) return String(ms);
            return d.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
        } catch {
            return String(ms);
        }
    }

    function _toast(msg, type = 'info') {
        if (typeof window.showNotification === 'function') {
            window.showNotification(msg, type);
        } else {
            alert(msg);
        }
    }

    async function load() {
        const searchEl = document.getElementById('vaultSearch');
        if (searchEl) {
            searchEl.value = '';
            searchEl.placeholder = 'Search unbilled batches by ID, client, branch...';
            searchEl.oninput = () => _renderList();
        }
        document.getElementById('vaultFilterBtn')?.classList.add('hidden');
        document.getElementById('vaultReportBtnContainer')?.classList.add('hidden');

        _selectedBatchKeys.clear();
        _selectedRefs.clear();
        _activeBatchKey = null;
        window.VaultPage?.showDetail?.(false);

        const ul = document.getElementById('vaultList');
        if (ul) {
            ul.innerHTML = `<li class="p-6 text-center text-gray-500 text-xs">Loading unbilled batches...</li>`;
        }

        try {
            const res = await callApi('/api/billing-console/unbilled', {}, 'GET');
            _batches = Array.isArray(res?.batches) ? res.batches : [];
            _renderList();
        } catch (err) {
            if (ul) {
                ul.innerHTML = `<li class="p-6 text-center text-red-600 text-xs font-semibold">Failed to load unbilled batches: ${_esc(err.message || err)}</li>`;
            }
        }
    }

    function _getFilteredBatches() {
        const q = (document.getElementById('vaultSearch')?.value || '').toLowerCase().trim();
        if (!q) return _batches;
        return _batches.filter(b =>
            String(b.batch_key || '').toLowerCase().includes(q) ||
            String(b.client_code || '').toLowerCase().includes(q) ||
            String(b.client_name || '').toLowerCase().includes(q) ||
            String(b.branch_code || '').toLowerCase().includes(q)
        );
    }

    function _renderList() {
        const ul = document.getElementById('vaultList');
        const msg = document.getElementById('vaultListMsg');
        if (!ul) return;

        const list = _getFilteredBatches();
        if (msg) {
            msg.textContent = `UnBilled Batches: ${list.length}`;
            msg.classList.remove('hidden');
        }

        // Top Merge Bar
        const selectedBatches = _batches.filter(b => _selectedBatchKeys.has(b.batch_key));
        const namedSelected = selectedBatches.filter(b => !b.is_legacy_ungrouped && b.invoice_id);
        const uniqueClients = new Set(selectedBatches.map(b => b.client_code));
        const uniqueBranches = new Set(selectedBatches.map(b => b.branch_code));
        const canMerge = selectedBatches.length >= 2 && uniqueClients.size === 1 && uniqueBranches.size === 1;
        const canBulkBill = namedSelected.length >= 1;
        const canBulkSend = namedSelected.length >= 1;
        const mergeMismatch = selectedBatches.length >= 2 && (uniqueClients.size > 1 || uniqueBranches.size > 1);

        let topBar = `
            <li class="sticky top-0 z-10 bg-indigo-50 border-b border-indigo-200 px-3 py-2 space-y-2">
                <div class="flex items-center justify-between gap-2">
                    <div class="text-xs font-semibold text-indigo-800" style="min-width:0;">
                        ${selectedBatches.length > 0
                            ? (mergeMismatch
                                ? `<span class="text-red-600"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Different client/branch for Merge</span>`
                                : `<span>${selectedBatches.length} batch(es) selected</span>`)
                            : `<span>Select batches to Merge / Bill / Send</span>`
                        }
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-1.5 w-full">
                    <button id="vbcMergeBtn" type="button" ${canMerge ? '' : 'disabled'}
                        class="btn btn-sm w-full justify-center px-1.5 py-1.5 text-xs font-bold rounded flex items-center gap-1 whitespace-nowrap ${canMerge ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}">
                        <i class="fa-solid fa-code-merge"></i>
                        <span>Merge (${selectedBatches.length})</span>
                    </button>
                    <button id="vbcBulkBillBtn" type="button" ${canBulkBill ? '' : 'disabled'}
                        class="btn btn-sm w-full justify-center px-1.5 py-1.5 text-xs font-bold rounded flex items-center gap-1 whitespace-nowrap ${canBulkBill ? 'bg-emerald-600 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}">
                        <i class="fa-solid fa-bolt"></i>
                        <span>Bill (${namedSelected.length})</span>
                    </button>
                    <button id="vbcBulkSendBtn" type="button" ${canBulkSend ? '' : 'disabled'}
                        class="btn btn-sm w-full justify-center px-1.5 py-1.5 text-xs font-bold rounded flex items-center gap-1 whitespace-nowrap ${canBulkSend ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}">
                        <i class="fa-solid fa-paper-plane"></i>
                        <span>Send (${namedSelected.length})</span>
                    </button>
                </div>
            </li>
        `;

        if (!list.length) {
            ul.innerHTML = topBar + `<li class="p-6 text-center text-gray-500 text-xs">No unbilled batches found.</li>`;
            return;
        }

        const itemsHtml = list.map(b => {
            const isSelected = b.batch_key === _activeBatchKey;
            const isChecked = _selectedBatchKeys.has(b.batch_key);
            return `
                <li data-bkey="${_esc(b.batch_key)}" class="vbc-batch-item px-3 py-2 border-b border-gray-100 cursor-pointer flex items-start gap-2 ${isSelected ? 'bg-indigo-50 border-indigo-300' : 'hover:bg-gray-50'}">
                    <input type="checkbox" class="vbc-batch-chk mt-1 rounded border-gray-300 text-indigo-600" data-bkey="${_esc(b.batch_key)}" ${isChecked ? 'checked' : ''}>
                    <div class="flex-1" style="min-width:0;">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-mono text-xs font-bold text-gray-900 truncate">${_esc(b.batch_key)}</span>
                            <span class="font-mono text-xs font-bold text-yellow-700 flex-shrink-0">${_fmtMoney(b.total_amount)}</span>
                        </div>
                        <div class="flex items-center justify-between gap-2 mt-1 text-xs text-gray-600">
                            <span class="truncate font-medium">${_esc(b.client_name)} (${_esc(b.client_code)})</span>
                            <span class="flex-shrink-0 font-mono px-2 bg-slate-100 text-slate-700 rounded" style="font-size:10px;">${_esc(b.branch_code)} · ${b.orders_count} ord</span>
                        </div>
                        <div class="flex items-center gap-1 mt-1 flex-wrap">
                            ${b.is_topay ? `<span class="px-1 bg-red-100 text-red-700 font-bold rounded" style="font-size:10px;">TOPAY</span>` : ''}
                            ${b.is_cod ? `<span class="px-1 bg-indigo-100 text-indigo-800 font-bold rounded" style="font-size:10px;">COD</span>` : ''}
                            ${b.is_legacy_ungrouped ? `<span class="px-1 bg-yellow-100 text-yellow-800 font-bold rounded" style="font-size:10px;">UNGROUPED</span>` : ''}
                            ${b.gst_inc === 'N' ? `<span class="px-1 bg-emerald-100 text-emerald-800 font-bold rounded" style="font-size:10px;">BOS (0% GST)</span>` : ''}
                        </div>
                    </div>
                </li>
            `;
        }).join('');

        ul.innerHTML = topBar + itemsHtml;

        document.getElementById('vbcMergeBtn')?.addEventListener('click', () => {
            if (canMerge) _openMergeModal(selectedBatches);
        });
        document.getElementById('vbcBulkBillBtn')?.addEventListener('click', () => {
            if (canBulkBill) _openBulkIssueModal(namedSelected);
        });
        document.getElementById('vbcBulkSendBtn')?.addEventListener('click', () => {
            if (canBulkSend) _openBulkSendModal(namedSelected);
        });

        ul.querySelectorAll('.vbc-batch-chk').forEach(chk => {
            chk.addEventListener('click', e => e.stopPropagation());
            chk.addEventListener('change', () => {
                const k = chk.dataset.bkey;
                if (chk.checked) _selectedBatchKeys.add(k);
                else _selectedBatchKeys.delete(k);
                _renderList();
            });
        });

        ul.querySelectorAll('.vbc-batch-item').forEach(li => {
            li.addEventListener('click', () => {
                _activeBatchKey = li.dataset.bkey;
                _selectedRefs.clear();
                _renderList();
                _renderDetail();
            });
        });
    }

    function _renderDetail() {
        const view = document.getElementById('vaultDetailView');
        if (!view) return;
        const batch = _batches.find(b => b.batch_key === _activeBatchKey);
        if (!batch) {
            window.VaultPage?.showDetail?.(false);
            return;
        }
        window.VaultPage?.showDetail?.(true);
        window.VaultPage?.showDetailPane?.();

        const otherBatches = _batches.filter(b =>
            b.batch_key !== batch.batch_key &&
            b.client_code === batch.client_code &&
            b.branch_code === batch.branch_code &&
            !b.is_legacy_ungrouped
        );

        const selCount = _selectedRefs.size;
        const canSplit = selCount > 0 && (batch.orders.length > selCount || batch.is_legacy_ungrouped);
        const canShift = selCount > 0 && otherBatches.length > 0;

        const rowsHtml = batch.orders.map((o, idx) => {
            const isChk = _selectedRefs.has(o.reference);
            return `
                <tr class="hover:bg-gray-50">
                    <td class="px-2 py-2 text-center whitespace-nowrap">
                        <input type="checkbox" class="vbc-ord-chk rounded border-gray-300 text-indigo-600" data-ref="${_esc(o.reference)}" ${isChk ? 'checked' : ''}>
                    </td>
                    <td class="px-2 py-2 text-center text-gray-500 font-mono whitespace-nowrap">${idx + 1}</td>
                    <td class="px-2 py-2 text-gray-700 whitespace-nowrap">${_fmtDate(o.order_date)}</td>
                    <td class="px-2 py-2 font-mono font-bold text-gray-900">
                        <div class="whitespace-nowrap">${_esc(o.awb_number || o.reference)}</div>
                        <div class="font-normal text-gray-500" style="font-size:10px;">${_esc(o.carrier || '')} &middot; ${_esc(o.reference)}</div>
                    </td>
                    <td class="px-2 py-2 text-gray-700">${_esc(o.dest_city || '—')}</td>
                    <td class="px-2 py-2 text-center font-mono whitespace-nowrap">${_esc(o.mode || '—')}</td>
                    <td class="px-2 py-2 text-right font-mono whitespace-nowrap">${(+o.chg_wt || 0).toFixed(2)} kg</td>
                    <td class="px-2 py-2 text-right font-mono font-bold text-indigo-700 whitespace-nowrap">${_fmtMoney(o.total)}</td>
                </tr>
            `;
        }).join('');

        const mobileHtml = batch.orders.map(o => {
            const isChk = _selectedRefs.has(o.reference);
            return `
                <label class="flex items-start gap-2 p-3 border border-gray-200 rounded-lg bg-white text-xs cursor-pointer">
                    <input type="checkbox" class="vbc-ord-chk mt-1 rounded border-gray-300 text-indigo-600 flex-shrink-0" data-ref="${_esc(o.reference)}" ${isChk ? 'checked' : ''}>
                    <div class="flex-1" style="min-width:0;">
                        <div class="flex justify-between gap-2 font-bold text-gray-900">
                            <span class="font-mono truncate">${_esc(o.awb_number || o.reference)}</span>
                            <span class="font-mono text-indigo-700 flex-shrink-0">${_fmtMoney(o.total)}</span>
                        </div>
                        <div class="text-gray-500 mt-1" style="font-size:11px;">${_fmtDate(o.order_date)} &middot; ${_esc(o.carrier || '')} &middot; ${_esc(o.dest_city || '')} &middot; ${(+o.chg_wt || 0).toFixed(2)} kg</div>
                    </div>
                </label>
            `;
        }).join('');

        view.innerHTML = `
            <div class="space-y-4">
                <!-- Batch Summary Header -->
                <div class="detail-card">
                    <div class="detail-card-body flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div style="min-width:0;">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="px-2 bg-yellow-100 text-yellow-800 font-bold uppercase rounded" style="font-size:10px;padding-top:2px;padding-bottom:2px;">UNBILLED CONSOLE</span>
                                <span class="font-mono text-base font-bold text-gray-900">${_esc(batch.batch_key)}</span>
                                <span class="px-2 bg-slate-100 text-slate-700 font-mono font-bold rounded" style="font-size:10px;padding-top:2px;padding-bottom:2px;">${_esc(batch.branch_code)}</span>
                            </div>
                            <p class="text-xs text-gray-600 mt-1 font-medium">${_esc(batch.client_name)} (<span class="font-mono font-bold">${_esc(batch.client_code)}</span>) &middot; ${batch.orders_count} shipments &middot; ${batch.total_chg_wt.toFixed(2)} kg</p>
                        </div>
                        <div class="flex items-center gap-3 flex-shrink-0">
                            <div class="text-right">
                                <span class="font-bold uppercase text-gray-400 block" style="font-size:10px;">Unbilled Total</span>
                                <span class="text-xl font-mono font-bold text-yellow-700">${_fmtMoney(batch.total_amount)}</span>
                            </div>
                            ${!batch.is_legacy_ungrouped ? `
                                <button id="vbcQuickIssueBtn" type="button" class="btn btn-sm bg-emerald-600 text-white font-bold text-xs px-3 py-2 flex items-center gap-1">
                                    <i class="fa-solid fa-bolt"></i> Issue Bill
                                </button>
                                ${batch.client_code === 'CASH' ? `
                                    <button id="vbcCashSettleBtn" type="button" class="btn btn-sm bg-yellow-500 text-white font-bold text-xs px-3 py-2 flex items-center gap-1">
                                        <i class="fa-solid fa-coins"></i> Cash Settle
                                    </button>
                                ` : ''}
                            ` : ''}
                        </div>
                    </div>
                </div>

                <!-- Action Toolbar -->
                <div class="detail-card">
                    <div class="detail-card-body bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                        <div class="text-xs font-semibold text-slate-700">
                            ${selCount > 0 ? `<span class="text-indigo-700 font-bold">${selCount} shipment(s) selected</span>` : `Select shipments below to Split into a new bill or Shift to another unbilled batch`}
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                            <button id="vbcSplitBtn" type="button" ${canSplit ? '' : 'disabled'}
                                class="btn btn-sm px-3 py-1 text-xs font-bold flex items-center gap-1 ${canSplit ? 'bg-yellow-500 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}">
                                <i class="fa-solid fa-scissors"></i>
                                <span>Split to New Bill (${selCount})</span>
                            </button>
                            <button id="vbcShiftBtn" type="button" ${canShift ? '' : 'disabled'}
                                class="btn btn-sm px-3 py-1 text-xs font-bold flex items-center gap-1 ${canShift ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}">
                                <i class="fa-solid fa-right-left"></i>
                                <span>Shift to Batch (${selCount})</span>
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Shipments Table / Mobile Cards -->
                <div class="detail-card">
                    <div class="detail-card-body">
                        <div class="overflow-x-auto hidden md:block">
                            <table class="w-full text-xs divide-y divide-gray-200">
                                <thead class="bg-gray-50 text-gray-600 font-bold uppercase" style="font-size:10px;">
                                    <tr>
                                        <th class="px-2 py-2 text-center" style="width:36px;">
                                            <input type="checkbox" id="vbcSelectAll" class="rounded border-gray-300 text-indigo-600" ${selCount > 0 && selCount === batch.orders.length ? 'checked' : ''}>
                                        </th>
                                        <th class="px-2 py-2 text-center" style="width:36px;">#</th>
                                        <th class="px-2 py-2 text-left">Date</th>
                                        <th class="px-2 py-2 text-left">AWB / Ref</th>
                                        <th class="px-2 py-2 text-left">Destination</th>
                                        <th class="px-2 py-2 text-center">Mode</th>
                                        <th class="px-2 py-2 text-right">Chg Wt</th>
                                        <th class="px-2 py-2 text-right">Total</th>
                                    </tr>
                                </thead>
                                <tbody class="bg-white divide-y divide-gray-100">${rowsHtml}</tbody>
                            </table>
                        </div>
                        <div class="space-y-2 md:hidden">${mobileHtml}</div>
                    </div>
                </div>
            </div>
        `;

        document.getElementById('vbcSelectAll')?.addEventListener('change', e => {
            if (e.target.checked) batch.orders.forEach(o => _selectedRefs.add(o.reference));
            else _selectedRefs.clear();
            _renderDetail();
        });

        view.querySelectorAll('.vbc-ord-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                const r = chk.dataset.ref;
                if (chk.checked) _selectedRefs.add(r);
                else _selectedRefs.delete(r);
                _renderDetail();
            });
        });

        document.getElementById('vbcSplitBtn')?.addEventListener('click', () => {
            if (canSplit) _openSplitModal(batch, Array.from(_selectedRefs));
        });

        document.getElementById('vbcShiftBtn')?.addEventListener('click', () => {
            if (canShift) _openShiftModal(batch, Array.from(_selectedRefs), otherBatches);
        });

        document.getElementById('vbcQuickIssueBtn')?.addEventListener('click', () => {
            _openQuickIssueModal(batch);
        });

        document.getElementById('vbcCashSettleBtn')?.addEventListener('click', async () => {
            if (!confirm(`Bill & settle ${batch.batch_key} (${_fmtMoney(batch.total_amount)}) into #3003 Cash In Hand?`)) return;
            try {
                const res = await callApi('/api/ledger/billing/cash-bill-settle', {
                    invoice_id: batch.invoice_id,
                    inv_date: Date.now(),
                });
                _toast(`Issued ${res.inv_number} & Cash Receipt ${res.rec_no}`, 'success');
                await load();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Cash bill & settle failed', 'error');
            }
        });
    }

    function _openMergeModal(selectedBatches) {
        const hasTopay = selectedBatches.some(b => b.is_topay);
        const hasNormal = selectedBatches.some(b => !b.is_topay);
        const namedTargets = selectedBatches.filter(b => !b.is_legacy_ungrouped).map(b => b.batch_key);
        const defaultTarget = namedTargets[0] || `${selectedBatches[0].client_code}-MERGED-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;

        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Merge ${selectedBatches.length} Unbilled Batches</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
                </div>
                ${hasTopay && hasNormal ? `<div class="p-2.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">⚠️ Mixing TOPAY and regular batches together.</div>` : ''}
                <div class="text-xs text-gray-600 space-y-1">
                    <p>Client: <b>${_esc(selectedBatches[0].client_name)} (${_esc(selectedBatches[0].client_code)})</b></p>
                    <p>Batches: <span class="font-mono">${selectedBatches.map(b => _esc(b.batch_key)).join(', ')}</span></p>
                </div>
                <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1">Target Batch ID *</label>
                    <input id="vbcMergeTarget" type="text" value="${_esc(defaultTarget)}" class="form-input text-xs w-full font-mono uppercase">
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcMergeConfirm" type="button" class="btn btn-sm bg-indigo-600 text-white hover:bg-indigo-700 font-bold">Confirm Merge</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('vbcMergeConfirm').onclick = async () => {
            const targetId = document.getElementById('vbcMergeTarget').value.trim();
            if (!targetId) return _toast('Target Batch ID is required', 'error');
            const btn = document.getElementById('vbcMergeConfirm');
            btn.disabled = true;
            try {
                const res = await callApi('/api/billing-console/merge', {
                    source_keys: selectedBatches.map(b => b.batch_key),
                    target_invoice_id: targetId,
                });
                modal.remove();
                _toast(`Merged ${res.updated} orders into ${res.target_invoice_id}`, 'success');
                await load();
                _activeBatchKey = res.target_invoice_id;
                _renderList();
                _renderDetail();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Merge failed', 'error');
                btn.disabled = false;
            }
        };
    }

    function _openSplitModal(batch, refs) {
        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Split ${refs.length} Shipment(s) to New Bill</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
                </div>
                <p class="text-xs text-gray-600">Selected shipments from <b>${_esc(batch.batch_key)}</b> will be moved into a separate unbilled batch.</p>
                <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1">New Batch ID (leave blank for auto)</label>
                    <input id="vbcSplitNewId" type="text" placeholder="Auto: ${batch.client_code}-DD-MM-YY-S1" class="form-input text-xs w-full font-mono uppercase">
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcSplitConfirm" type="button" class="btn btn-sm bg-amber-500 text-white hover:bg-amber-600 font-bold">Confirm Split</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('vbcSplitConfirm').onclick = async () => {
            const customId = document.getElementById('vbcSplitNewId').value.trim() || null;
            const btn = document.getElementById('vbcSplitConfirm');
            btn.disabled = true;
            try {
                const res = await callApi('/api/billing-console/split', {
                    references: refs,
                    new_invoice_id: customId,
                });
                modal.remove();
                _toast(`Split ${res.updated} shipment(s) into ${res.target_invoice_id}`, 'success');
                await load();
                _activeBatchKey = res.target_invoice_id;
                _renderList();
                _renderDetail();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Split failed', 'error');
                btn.disabled = false;
            }
        };
    }

    function _openShiftModal(batch, refs, otherBatches) {
        const opts = otherBatches.map(b =>
            `<option value="${_esc(b.batch_key)}">${_esc(b.batch_key)} (${b.orders_count} ord · ${_fmtMoney(b.total_amount)})</option>`
        ).join('');

        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Shift ${refs.length} Shipment(s) to Another Batch</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
                </div>
                <p class="text-xs text-gray-600">Only unbilled batches of <b>${_esc(batch.client_code)}</b> (${_esc(batch.branch_code)}) are shown:</p>
                <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1">Target Unbilled Batch *</label>
                    <select id="vbcShiftTarget" class="form-input text-xs w-full font-mono">${opts}</select>
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcShiftConfirm" type="button" class="btn btn-sm bg-indigo-600 text-white hover:bg-indigo-700 font-bold">Confirm Shift</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('vbcShiftConfirm').onclick = async () => {
            const targetId = document.getElementById('vbcShiftTarget').value;
            const btn = document.getElementById('vbcShiftConfirm');
            btn.disabled = true;
            try {
                const res = await callApi('/api/billing-console/shift', {
                    references: refs,
                    target_invoice_id: targetId,
                });
                modal.remove();
                _toast(`Shifted ${res.updated} shipment(s) to ${res.target_invoice_id}`, 'success');
                await load();
                _activeBatchKey = res.target_invoice_id;
                _renderList();
                _renderDetail();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Shift failed', 'error');
                btn.disabled = false;
            }
        };
    }

    function _openQuickIssueModal(batch) {
        const today = new Date().toISOString().slice(0, 10);
        const docLabel = batch.gst_inc === 'N' ? 'Bill of Supply' : 'Tax Invoice';

        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Issue ${docLabel} — ${_esc(batch.batch_key)}</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 hover:text-gray-700 font-bold">✕</button>
                </div>
                <p class="text-xs text-gray-600">Client: <b>${_esc(batch.client_name)}</b> · ${batch.orders_count} shipments · <b>${_fmtMoney(batch.total_amount)}</b></p>
                <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1">Invoice Date *</label>
                    <input id="vbcIssueDate" type="date" value="${today}" class="form-input text-xs w-full">
                </div>
                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <span class="block text-xs font-bold text-gray-700 mb-2">Send Bill To:</span>
                    <div class="flex flex-wrap items-center gap-4 text-xs font-semibold text-gray-800">
                        <label class="inline-flex items-center gap-1 cursor-pointer">
                            <input id="vbcSendClient" type="checkbox" checked class="rounded border-gray-300 text-emerald-600">
                            <span><i class="fa-brands fa-whatsapp text-emerald-600 mr-1"></i>Client</span>
                        </label>
                        <label class="inline-flex items-center gap-1 cursor-pointer">
                            <input id="vbcSendGroup" type="checkbox" class="rounded border-gray-300 text-emerald-600">
                            <span><i class="fa-solid fa-users text-indigo-600 mr-1"></i>Group</span>
                        </label>
                        <label class="inline-flex items-center gap-1 cursor-pointer">
                            <input id="vbcSendMail" type="checkbox" checked class="rounded border-gray-300 text-emerald-600">
                            <span><i class="fa-solid fa-envelope text-blue-600 mr-1"></i>Mail</span>
                        </label>
                    </div>
                    ${batch.is_topay ? `
                        <label class="flex items-center gap-1 pt-2 mt-2 border-t border-slate-200 text-xs font-semibold text-indigo-800 cursor-pointer">
                            <input id="vbcAutoSettleTopay" type="checkbox" class="rounded border-gray-300 text-indigo-600">
                            <span>Auto-settle TOPAY via #7016 Clearing</span>
                        </label>
                    ` : ''}
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcIssueConfirm" type="button" class="btn btn-sm bg-emerald-600 text-white hover:bg-emerald-700 font-bold">Confirm &amp; Issue</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('vbcIssueConfirm').onclick = async () => {
            const dt = document.getElementById('vbcIssueDate').value;
            if (!dt) return _toast('Invoice Date is required', 'error');
            const btn = document.getElementById('vbcIssueConfirm');
            btn.disabled = true;
            const sendClient = !!document.getElementById('vbcSendClient')?.checked;
            const sendGroup  = !!document.getElementById('vbcSendGroup')?.checked;
            const sendMail   = !!document.getElementById('vbcSendMail')?.checked;
            const autoTopay  = !!document.getElementById('vbcAutoSettleTopay')?.checked;
            try {
                const res = await callApi('/api/issueInvoice', {
                    invoice_id:        batch.invoice_id,
                    inv_date:          new Date(dt + 'T00:00:00Z').getTime(),
                    send_client:       sendClient,
                    send_group:        sendGroup,
                    send_mail:         sendMail,
                    auto_settle_topay: autoTopay,
                });
                modal.remove();
                _toast(`Issued ${res.inv_number} (${res.updated} shipments)`, 'success');
                await load();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Issue failed', 'error');
                btn.disabled = false;
            }
        };
    }

    function _openBulkIssueModal(batches) {
        const today = new Date().toISOString().slice(0, 10);
        const totalAmt = batches.reduce((s, b) => s + (+b.total_amount || 0), 0);
        const hasTopay = batches.some(b => b.is_topay);

        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Issue ${batches.length} Selected Batch(es)</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 font-bold">✕</button>
                </div>
                <p class="text-xs text-gray-600">Selected: <b>${batches.length} batches</b> &middot; Combined Total: <b>${_fmtMoney(totalAmt)}</b></p>
                <div>
                    <label class="block text-xs font-bold text-gray-700 mb-1">Invoice Date *</label>
                    <input id="vbcBulkIssueDate" type="date" value="${today}" class="form-input text-xs w-full">
                </div>
                <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                    <span class="block text-xs font-bold text-gray-700">Send Bills To:</span>
                    <div class="flex flex-wrap items-center gap-4 text-xs font-semibold text-gray-800">
                        <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBulkClient" type="checkbox" checked> Client WA</label>
                        <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBulkGroup" type="checkbox"> Group WA</label>
                        <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBulkMail" type="checkbox" checked> Mail</label>
                    </div>
                    ${hasTopay ? `
                        <label class="flex items-center gap-1 pt-2 border-t border-slate-200 text-xs font-semibold text-indigo-800 cursor-pointer">
                            <input id="vbcBulkAutoTopay" type="checkbox"> Auto-settle TOPAY batches via #7016
                        </label>
                    ` : ''}
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcBulkIssueConfirm" type="button" class="btn btn-sm bg-emerald-600 text-white font-bold">Confirm &amp; Issue</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        document.getElementById('vbcBulkIssueConfirm').onclick = async () => {
            const dt = document.getElementById('vbcBulkIssueDate').value;
            if (!dt) return _toast('Invoice Date is required', 'error');
            const btn = document.getElementById('vbcBulkIssueConfirm');
            btn.disabled = true;
            try {
                const res = await callApi('/api/billing-console/bulk-issue', {
                    invoice_ids: batches.map(b => b.invoice_id),
                    inv_date: new Date(dt + 'T00:00:00Z').getTime(),
                    send_client: !!document.getElementById('vbcBulkClient')?.checked,
                    send_group: !!document.getElementById('vbcBulkGroup')?.checked,
                    send_mail: !!document.getElementById('vbcBulkMail')?.checked,
                    auto_settle_topay: !!document.getElementById('vbcBulkAutoTopay')?.checked,
                });
                modal.remove();
                const ok = (res.issued || []).length;
                const fail = (res.failed || []).length;
                _toast(`Bulk Issued: ${ok} succeeded${fail ? `, ${fail} failed` : ''}`, fail ? 'warning' : 'success');
                _selectedBatchKeys.clear();
                await load();
                if (typeof getAppData === 'function') getAppData().catch(() => {});
            } catch (e) {
                _toast(e.message || 'Bulk issue failed', 'error');
                btn.disabled = false;
            }
        };
    }

    function _openBulkSendModal(batches) {
        document.getElementById('vbcModal')?.remove();
        const modal = document.createElement('div');
        modal.id = 'vbcModal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content max-w-md space-y-4">
                <div class="flex justify-between items-center border-b pb-2">
                    <h3 class="text-sm font-bold text-gray-900">Send ${batches.length} Selected Batch(es)</h3>
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="text-gray-400 font-bold">✕</button>
                </div>
                <div class="p-3 bg-gray-50 rounded border border-gray-200 space-y-2 text-xs font-medium text-gray-800">
                    <span class="block font-bold text-gray-700">Attachments to Send:</span>
                    <label class="flex items-center gap-2 cursor-pointer"><input id="vbcBSendPdf" type="checkbox" checked> Shipment List (PDF)</label>
                    <label class="flex items-center gap-2 cursor-pointer"><input id="vbcBSendXls" type="checkbox"> Excel Sheet (.xls)</label>
                    <label class="flex items-center gap-2 cursor-pointer"><input id="vbcBSendCsv" type="checkbox"> CSV Format (.csv)</label>
                    <label class="flex items-center gap-2 cursor-pointer"><input id="vbcBSendJson" type="checkbox"> Raw JSON (.json)</label>
                </div>
                <div class="p-3 bg-slate-50 rounded border border-slate-200 flex flex-wrap gap-4 text-xs font-semibold text-gray-800">
                    <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBSendClient" type="checkbox" checked> Client WA</label>
                    <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBSendGroup" type="checkbox"> Group WA</label>
                    <label class="inline-flex items-center gap-1 cursor-pointer"><input id="vbcBSendMail" type="checkbox" checked> Mail</label>
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t">
                    <button type="button" onclick="document.getElementById('vbcModal').remove()" class="btn-ghost btn-sm">Cancel</button>
                    <button id="vbcBulkSendConfirm" type="button" class="btn btn-sm bg-blue-600 text-white font-bold">Send Now</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        document.getElementById('vbcBulkSendConfirm').onclick = async () => {
            const incPdf = !!document.getElementById('vbcBSendPdf')?.checked;
            const incXls = !!document.getElementById('vbcBSendXls')?.checked;
            const incCsv = !!document.getElementById('vbcBSendCsv')?.checked;
            const incJson = !!document.getElementById('vbcBSendJson')?.checked;
            if (!incPdf && !incXls && !incCsv && !incJson) return _toast('Select at least one format', 'warning');
            const btn = document.getElementById('vbcBulkSendConfirm');
            btn.disabled = true;
            try {
                const res = await callApi('/api/billing-console/bulk-send', {
                    invoice_ids: batches.map(b => b.invoice_id),
                    include_invoice_pdf: false,
                    include_shipment_pdf: incPdf,
                    include_xls: incXls,
                    include_csv: incCsv,
                    include_json: incJson,
                    send_client: !!document.getElementById('vbcBSendClient')?.checked,
                    send_group: !!document.getElementById('vbcBSendGroup')?.checked,
                    send_mail: !!document.getElementById('vbcBSendMail')?.checked,
                });
                modal.remove();
                const ok = (res.sent || []).length;
                const fail = (res.failed || []).length;
                _toast(`Bulk Sent: ${ok} batch(es)${fail ? `, ${fail} failed` : ''}`, fail ? 'warning' : 'success');
                _selectedBatchKeys.clear();
                _renderList();
            } catch (e) {
                _toast(e.message || 'Bulk send failed', 'error');
                btn.disabled = false;
            }
        };
    }

    return { load };
})();
window.VaultBillingConsole = VaultBillingConsole;
