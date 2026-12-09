// ============================================================================
// HSN-AUTOCOMPLETE.JS — Live Product Name <-> HSN & Category Autocomplete
// Queries GET /api/hsn/search?q=... (backed by SQLite FTS5 + hsn_master.json)
// ============================================================================

(function () {
    function _esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function _shortDesc(desc, maxLen = 45) {
        const clean = String(desc || '').trim();
        if (clean.length <= maxLen) return clean;
        const cut = clean.slice(0, maxLen);
        const lastSpace = cut.lastIndexOf(' ');
        return (lastSpace > 15 ? cut.slice(0, lastSpace) : cut).trim();
    }

    function attachHsnAutocomplete(inputId, resultsId, hintId) {
        const input = document.getElementById(inputId);
        const list  = document.getElementById(resultsId);
        if (!input || !list) return;

        let timer = null;
        let items = [];
        let activeIdx = -1;
        let suppressNext = false;

        function closeList() {
            list.classList.add('hidden');
            list.innerHTML = '';
            items = [];
            activeIdx = -1;
        }

        function setActive(idx) {
            const lis = list.querySelectorAll('li');
            lis.forEach((li, i) => li.classList.toggle('active', i === idx));
            activeIdx = idx;
            if (idx >= 0 && lis[idx]) {
                lis[idx].scrollIntoView({ block: 'nearest' });
            }
        }

        function selectItem(item) {
            if (!item) return;
            suppressNext = true;
            const short = _shortDesc(item.description);
            input.value = `${short} (HSN: ${item.hsn})`;
            input.dataset.hsn = item.hsn || '';
            input.dataset.hsnDesc = short;
            input.title = `${item.category} | HSN: ${item.hsn} | GST: ${item.gst}%`;
            if (hintId) {
                const hintEl = document.getElementById(hintId);
                if (hintEl) {
                    const intlSt = String(item.intl_status || 'ALLOWED').toUpperCase();
                    const intlReason = item.intl_reason ? ` — ${item.intl_reason}` : '';
                    hintEl.textContent = `${item.category} • HSN: ${item.hsn} • GST: ${item.gst}%${intlSt !== 'ALLOWED' ? ` • [${intlSt}]${intlReason}` : ''}`;
                    hintEl.className = intlSt === 'PROHIBITED'
                        ? 'text-xs text-red-700 font-semibold px-2'
                        : intlSt === 'RESTRICTED'
                            ? 'text-xs text-amber-700 font-semibold px-2'
                            : 'text-xs text-blue-600 px-2';
                    hintEl.classList.remove('hidden');
                }
            }
            closeList();
            input.dispatchEvent(new CustomEvent('hsn:selected', { detail: { ...item, short } }));
        }

        function render(results) {
            items = results || [];
            activeIdx = -1;
            if (!items.length) {
                closeList();
                return;
            }
            list.innerHTML = items.map((item, idx) => {
                const st = String(item.intl_status || 'ALLOWED').toUpperCase();
                const badge = st === 'PROHIBITED'
                    ? '<span style="background:#fee2e2;color:#b91c1c;padding:1px 5px;border-radius:4px;font-size:10px;font-weight:700;margin-left:4px;">PROHIBITED</span>'
                    : st === 'RESTRICTED'
                        ? '<span style="background:#fef3c7;color:#b45309;padding:1px 5px;border-radius:4px;font-size:10px;font-weight:700;margin-left:4px;">RESTRICTED</span>'
                        : '';
                return `
                <li class="ac-contact-item" data-idx="${idx}">
                    <div class="ac-contact-text">
                        <div class="ac-contact-name" title="${_esc(item.description)}">${_esc(item.description)}${badge}</div>
                        <div class="ac-contact-meta">
                            <span class="ac-contact-mobile">HSN: ${_esc(item.hsn)}</span>
                            <span class="ac-contact-divider">&bull;</span>
                            <span>${_esc(item.category)}</span>
                            <span class="ac-contact-divider">&bull;</span>
                            <span>GST ${_esc(item.gst)}%</span>
                        </div>
                    </div>
                </li>
            `;
            }).join('');
            list.classList.remove('hidden');
        }

        list.addEventListener('mousedown', (e) => {
            const li = e.target.closest('li[data-idx]');
            if (!li) return;
            e.preventDefault();
            const idx = parseInt(li.getAttribute('data-idx'), 10);
            if (!isNaN(idx) && items[idx]) selectItem(items[idx]);
        });

        input.addEventListener('input', () => {
            if (suppressNext) {
                suppressNext = false;
                return;
            }
            input.dataset.hsn = '';
            input.dataset.hsnDesc = '';
            const q = input.value.trim();
            if (hintId && !q) {
                const hintEl = document.getElementById(hintId);
                if (hintEl) hintEl.textContent = '';
            }
            clearTimeout(timer);
            if (q.length < 2) {
                closeList();
                return;
            }
            timer = setTimeout(async () => {
                try {
                    if (typeof callApi !== 'function') return;
                    const res = await callApi(`/api/hsn/search?q=${encodeURIComponent(q)}&limit=10`, {}, 'GET');
                    if (res && Array.isArray(res.data)) {
                        render(res.data);
                    }
                } catch (_) {
                    closeList();
                }
            }, 220);
        });

        input.addEventListener('keydown', (e) => {
            if (list.classList.contains('hidden') || !items.length) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((activeIdx + 1) % items.length);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive(activeIdx <= 0 ? items.length - 1 : activeIdx - 1);
            } else if (e.key === 'Enter' && activeIdx >= 0) {
                e.preventDefault();
                e.stopPropagation();
                selectItem(items[activeIdx]);
            } else if (e.key === 'Escape') {
                closeList();
            }
        });

        input.addEventListener('blur', () => {
            setTimeout(closeList, 150);
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        attachHsnAutocomplete('product_name', 'product_autocomplete_results', 'hsnHintMessage');
        attachHsnAutocomplete('m_product_name', 'm_product_autocomplete_results', 'm_hsnHintMessage');
        attachHsnAutocomplete('intl__product_name', 'intl__product_autocomplete_results', 'intl__hsnHintMessage');
    });
})();
