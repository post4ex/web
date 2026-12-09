// ============================================================================
// SHIPMENT-PRINTER.JS — Backend-powered Print, PDF, Excel, CSV, JSON & Send
// Calls /api/shipments/report/export and /api/shipments/report/send
// ============================================================================

const ShipmentPrinter = (() => {
    function _getAuthToken() {
        if (typeof getSessionId === 'function') {
            const s = getSessionId();
            if (s) return s;
        }
        try {
            const raw = localStorage.getItem('loginData') || localStorage.getItem('post4ex_session') || localStorage.getItem('session') || '';
            if (raw) {
                const parsed = JSON.parse(raw);
                return parsed?.token || parsed?.SESSION_ID || parsed?.session_id || '';
            }
        } catch { /* ignore */ }
        return '';
    }

    function _buildHeaders() {
        const token = _getAuthToken();
        return {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        };
    }

    function _safeName(name) {
        return String(name || 'Shipments_Report').replace(/[^a-zA-Z0-9_-]/g, '_');
    }

    function _buildPayload(opts, extra = {}) {
        return {
            title: opts?.title || 'Shipments Report',
            period_text: opts?.periodText || 'All Time',
            filter_summary: opts?.filterSummary || 'All Filters',
            filename_base: _safeName(opts?.filenameBase || opts?.title || 'Shipments_Report'),
            is_tat_report: !!opts?.isTatReport,
            amount_mode: opts?.amountMode || 'total',
            detail_groups: Array.isArray(opts?.detailGroups) ? opts.detailGroups : [],
            kpis: Array.isArray(opts?.kpis) ? opts.kpis.map(k => ({ label: String(k.label || ''), value: String(k.value ?? '') })) : [],
            rows: Array.isArray(opts?.rows) ? opts.rows : [],
            meta: opts?.meta || {},
            ...extra,
        };
    }

    async function _fetchExport(opts, format, inline = false) {
        const resp = await fetch('/api/shipments/report/export', {
            method: 'POST',
            headers: _buildHeaders(),
            body: JSON.stringify(_buildPayload(opts, { format, inline })),
        });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            throw new Error(err.detail || `Report export failed (${resp.status})`);
        }
        const blob = await resp.blob();
        const cd = resp.headers.get('Content-Disposition') || '';
        const match = cd.match(/filename="?([^"]+)"?/i);
        const filename = match ? match[1] : `${_safeName(opts?.filenameBase)}.${format}`;
        return { blob, filename };
    }

    async function printReport(opts) {
        const tab = window.open('', '_blank');
        if (!tab) {
            if (typeof showNotification === 'function') showNotification('Allow popups to open report PDF in next tab', 'warning');
            return;
        }
        tab.document.write('<p style="font-family:sans-serif;padding:24px;color:#475569;">Generating report PDF...</p>');
        try {
            const { blob } = await _fetchExport(opts, 'pdf', true);
            const url = URL.createObjectURL(blob);
            tab.location.href = url;
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (err) {
            tab.close();
            if (typeof showNotification === 'function') showNotification(err.message || 'Print PDF failed', 'error');
        }
    }

    async function _downloadFormat(opts, format, label) {
        try {
            const { blob, filename } = await _fetchExport(opts, format, false);
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            if (typeof showNotification === 'function') showNotification(`${label} exported: ${filename}`, 'success');
        } catch (err) {
            if (typeof showNotification === 'function') showNotification(err.message || `${label} export failed`, 'error');
        }
    }

    function exportPDF(opts) {
        return _downloadFormat(opts, 'pdf', 'PDF');
    }

    function exportXLS(opts) {
        return _downloadFormat(opts, 'xls', 'Excel');
    }

    function exportCSV(opts) {
        return _downloadFormat(opts, 'csv', 'CSV');
    }

    function exportJSON(opts) {
        return _downloadFormat(opts, 'json', 'JSON');
    }

    async function sendReport(opts, { formats = ['pdf'], sendWa = false, sendEmail = false, clientCode = '', mobile = '', email = '' } = {}) {
        const resp = await fetch('/api/shipments/report/send', {
            method: 'POST',
            headers: _buildHeaders(),
            body: JSON.stringify(_buildPayload(opts, {
                formats,
                send_wa: !!sendWa,
                send_email: !!sendEmail,
                client_code: clientCode || null,
                mobile: mobile || null,
                email: email || null,
            })),
        });
        const res = await resp.json().catch(() => ({}));
        if (!resp.ok || res.status !== 'success') {
            throw new Error(res.detail || `Failed to send report (${resp.status})`);
        }
        const sentVia = [res.wa_sent ? 'WhatsApp' : null, res.email_sent ? 'Email' : null].filter(Boolean).join(' & ');
        if (typeof showNotification === 'function') {
            const fmtText = (res.formats || formats).map(f => f.toUpperCase()).join(', ');
            showNotification(
                sentVia ? `Report (${fmtText}) sent via ${sentVia}` : 'No valid WhatsApp/Email target found',
                sentVia ? 'success' : 'warning'
            );
        }
        return res;
    }

    return { printReport, exportPDF, exportXLS, exportCSV, exportJSON, sendReport };
})();
