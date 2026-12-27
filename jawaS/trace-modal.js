// ============================================================================
// TRACE-MODAL.JS — Reusable Per-Shipment Trace Subscription Modal (WEBAPP)
// Uses /api/shipments/trace/options and POST /api/shipments/trace
// ============================================================================

(function () {
    function _esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    async function _fetch(url, method = 'GET', body = null) {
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

    async function open(reference, opts = {}) {
        if (!reference) return;
        let modal = document.getElementById('shipmentTraceModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'shipmentTraceModal';
            modal.className = 'modal-overlay hidden';
            modal.innerHTML = `
                <div class="modal-content max-w-md w-full space-y-4">
                    <div class="flex justify-between items-center border-b border-gray-200 pb-3">
                        <h3 class="text-base font-bold text-gray-800">🔔 Trace Shipment Subscriptions</h3>
                        <button type="button" id="traceModalClose" class="btn-close" aria-label="Close">✕</button>
                    </div>
                    <div id="traceModalBody" class="space-y-3 text-sm text-gray-700">Loading...</div>
                </div>`;
            document.body.appendChild(modal);
            modal.querySelector('#traceModalClose')?.addEventListener('click', () => modal.classList.add('hidden'));
            modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
        }

        const bodyEl = modal.querySelector('#traceModalBody');
        bodyEl.innerHTML = '<div class="text-center py-4 text-gray-500">Loading trace options...</div>';
        modal.classList.remove('hidden');

        try {
            const res = await _fetch(`/api/shipments/trace/options?reference=${encodeURIComponent(reference)}`);
            const d = res.data || {};
            const groups = d.groups || [];
            const staff = d.staff || [];

            bodyEl.innerHTML = `
                <div class="flex items-center justify-between p-2.5 rounded-lg border ${d.on_trace ? 'bg-emerald-50 border-emerald-200' : 'bg-gray-50 border-gray-200'}">
                    <span class="font-semibold text-xs text-gray-800">Ref: ${_esc(d.reference)}</span>
                    <span class="text-xs font-bold ${d.on_trace ? 'text-emerald-700' : 'text-gray-500'}">
                        ${d.on_trace ? `● ON TRACE (${d.phones_count} WA / ${d.emails_count} Mail)` : '○ Not Traced'}
                    </span>
                </div>
                <div class="space-y-1.5">
                    <div class="text-xs font-bold text-gray-500 uppercase tracking-wider">Select Recipients to Notify</div>
                    ${groups.map(g => `
                        <label class="flex items-center justify-between p-2 rounded border border-gray-200 hover:bg-gray-50 cursor-pointer">
                            <span class="flex items-center gap-2">
                                <input type="checkbox" class="trace-target-cb h-4 w-4 text-sky-600 rounded" value="${_esc(g.id)}">
                                <span class="text-xs font-medium text-gray-800">${_esc(g.label)}</span>
                            </span>
                            <span class="text-[11px] text-gray-400">${_esc(g.count)} contact(s)</span>
                        </label>`).join('')}
                </div>
                ${staff.length ? `
                <div class="space-y-1.5">
                    <div class="text-xs font-bold text-gray-500 uppercase tracking-wider">Branch Staff</div>
                    <div class="max-h-32 overflow-y-auto space-y-1 border border-gray-200 rounded p-2">
                        ${staff.map(s => `
                            <label class="flex items-center gap-2 text-xs cursor-pointer">
                                <input type="checkbox" class="trace-staff-cb h-3.5 w-3.5 text-sky-600 rounded" value="${_esc(s.staff_code)}">
                                <span>${_esc(s.name)} <span class="text-gray-400">(${_esc(s.staff_code)})</span></span>
                            </label>`).join('')}
                    </div>
                </div>` : ''}
                ${d.can_add_extra ? `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                        <label class="block text-[11px] font-semibold text-gray-600 mb-0.5">Extra Phones (comma-sep)</label>
                        <input id="traceExtraPhones" type="text" class="form-input w-full text-xs" placeholder="9198xxxxxxxx">
                    </div>
                    <div>
                        <label class="block text-[11px] font-semibold text-gray-600 mb-0.5">Extra Emails (comma-sep)</label>
                        <input id="traceExtraEmails" type="text" class="form-input w-full text-xs" placeholder="a@b.com">
                    </div>
                </div>` : ''}
                <div id="traceModalMsg" class="hidden p-2.5 text-xs rounded-md"></div>
                <div class="flex items-center gap-2 pt-1">
                    <button type="button" id="traceSubBtn" class="btn flex-1 text-xs">Add / Update Trace</button>
                    ${d.on_trace ? '<button type="button" id="traceClearBtn" class="px-3 py-2 rounded-md border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-semibold">Stop Trace</button>' : ''}
                </div>`;

            const msgEl = bodyEl.querySelector('#traceModalMsg');
            const showMsg = (txt, tone) => {
                msgEl.className = `p-2.5 text-xs rounded-md ${tone === 'error' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`;
                msgEl.textContent = txt;
                msgEl.classList.remove('hidden');
            };

            bodyEl.querySelector('#traceSubBtn')?.addEventListener('click', async () => {
                const targets = Array.from(bodyEl.querySelectorAll('.trace-target-cb:checked')).map(cb => cb.value);
                const staff_codes = Array.from(bodyEl.querySelectorAll('.trace-staff-cb:checked')).map(cb => cb.value);
                const ep = (bodyEl.querySelector('#traceExtraPhones')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
                const ee = (bodyEl.querySelector('#traceExtraEmails')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
                try {
                    const out = await _fetch('/api/shipments/trace', 'POST', {
                        reference, action: 'subscribe', targets, staff_codes, extra_phones: ep, extra_emails: ee,
                    });
                    showMsg(`Trace active (${out.phones_count} WA, ${out.emails_count} Mail).`, 'success');
                    opts.onChanged?.(out);
                } catch (err) {
                    showMsg(err.message, 'error');
                }
            });

            bodyEl.querySelector('#traceClearBtn')?.addEventListener('click', async () => {
                try {
                    const out = await _fetch('/api/shipments/trace', 'POST', { reference, action: 'clear' });
                    showMsg('Trace stopped & cleared.', 'success');
                    opts.onChanged?.(out);
                } catch (err) {
                    showMsg(err.message, 'error');
                }
            });
        } catch (err) {
            bodyEl.innerHTML = `<div class="p-3 rounded bg-red-50 text-red-700 text-xs">${_esc(err.message)}</div>`;
        }
    }

    window.TraceModal = { open };
})();
