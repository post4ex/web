// jawaS/book-order-add-contact.js
// Inline Add / Edit Contact modal for BookOrder.html and EditOrder.html
// Depends on: core/b2b2c-api.js, utils/searchpin.js
// Communicates with book-order.js via window.bookOrderCtx

import { searchPin } from '../utils/searchpin.js';

const modal      = document.getElementById('addContactModal');
const overlay    = document.getElementById('addContactOverlay');
const form       = document.getElementById('addContactModalForm');
const titleEl    = document.getElementById('addContactTitle');
const errorEl    = document.getElementById('addContactError');
const saveBtn    = document.getElementById('addContactSaveBtn');
const cancelBtn  = document.getElementById('addContactCancelBtn');
const spinner    = document.getElementById('addContactSpinner');
const carrierDL  = document.getElementById('addContactCarrierList');
const pinStatus  = document.getElementById('ac_pincode_status');

const fields = {
    name:       document.getElementById('ac_name'),
    mobile:     document.getElementById('ac_mobile'),
    pincode:    document.getElementById('ac_pincode'),
    address:    document.getElementById('ac_address'),
    email:      document.getElementById('ac_email'),
    gst:        document.getElementById('ac_gstin'),
    pan:        document.getElementById('ac_pan'),
    aadhaar:    document.getElementById('ac_aadhaar'),
    carrier:    document.getElementById('ac_carrier'),
    branch:     document.getElementById('ac_branch'),
    code:       document.getElementById('ac_code'),
    city:       document.getElementById('ac_city'),
    state:      document.getElementById('ac_state'),
    stateCode:  document.getElementById('ac_state_code'),
    gstCode:    document.getElementById('ac_gst_code'),
    zone:       document.getElementById('ac_zone'),
    oda:        document.getElementById('ac_oda'),
    expressTat: document.getElementById('ac_express_tat'),
    airlineTat: document.getElementById('ac_airline_tat'),
    surfaceTat: document.getElementById('ac_surface_tat'),
    premiumTat: document.getElementById('ac_premium_tat'),
    global:      document.getElementById('ac_global'),
    country:     document.getElementById('ac_country'),
    countryWrap: document.getElementById('ac_country_wrap'),
};

const LOGISTICS_FIELDS = ['zone', 'oda', 'expressTat', 'airlineTat', 'surfaceTat', 'premiumTat'];
const TAT_FIELDS = ['airlineTat', 'surfaceTat', 'premiumTat'];

let addContactType = null; // 'sender' | 'receiver'
let editingUid = null;     // UID when in edit mode
let selectedCountryMeta = null; // { country_id, country_code, country_name, pincode_avail, city_avail }

function isGlobalContactMode() {
    if (fields.global && fields.global.checked) return true;
    if (selectedCountryMeta && selectedCountryMeta.country_code && selectedCountryMeta.country_code !== 'IN') return true;
    return false;
}

function applyCountryFieldRules(meta) {
    selectedCountryMeta = meta || null;
    if (!meta) return;
    const isIntl = meta.country_code && meta.country_code !== 'IN';
    if (fields.global && isIntl) fields.global.checked = true;

    const pinAvail = Number(meta.pincode_avail ?? 1);
    if (fields.city) {
        fields.city.readOnly = false;
        fields.city.classList.remove('bg-gray-50');
        fields.city.classList.add('bg-white');
    }
    if (fields.state) {
        fields.state.readOnly = false;
        fields.state.classList.remove('bg-gray-50');
        fields.state.classList.add('bg-white');
    }

    if (pinAvail === 1) {
        if (fields.pincode) {
            fields.pincode.readOnly = false;
            fields.pincode.placeholder = isIntl ? 'Zip / Pincode *' : 'Pincode *';
            fields.pincode.classList.remove('bg-gray-100', 'cursor-not-allowed');
            fields.pincode.classList.add('bg-white');
            fields.pincode.focus();
        }
        if (fields.city) fields.city.placeholder = 'City';
    } else {
        if (fields.pincode) {
            fields.pincode.value = '';
            fields.pincode.readOnly = true;
            fields.pincode.placeholder = 'No Pincode (City only)';
            fields.pincode.classList.add('bg-gray-100', 'cursor-not-allowed');
            fields.pincode.classList.remove('bg-white');
            if (pinStatus) pinStatus.textContent = '';
        }
        if (fields.city) {
            fields.city.placeholder = 'City *';
            fields.city.focus();
        }
    }
}

// --- PINCODE HELPERS ---

function clearDerivedFields() {
    ['city', 'state', 'stateCode', 'gstCode', 'gst', 'pan', 'aadhaar', 'zone', 'oda', 'expressTat', 'airlineTat', 'surfaceTat', 'premiumTat'].forEach(k => { if (fields[k]) fields[k].value = ''; });
}

function lockLogisticsFields() {
    ['zone', 'oda', 'expressTat', 'airlineTat', 'surfaceTat', 'premiumTat'].forEach(k => {
        if (fields[k]) {
            fields[k].readOnly = true;
            fields[k].classList.add('bg-gray-50');
            fields[k].classList.remove('bg-white');
        }
    });
}

function unlockLogisticsFields() {
    ['zone', 'oda', 'expressTat', 'airlineTat', 'surfaceTat', 'premiumTat'].forEach(k => {
        if (fields[k]) {
            fields[k].readOnly = false;
            fields[k].classList.remove('bg-gray-50');
            fields[k].classList.add('bg-white');
        }
    });
}

async function lookupPincode(pincode) {
    if (!pinStatus) return;
    pinStatus.textContent = '…';

    const result = await searchPin(pincode);
    if (result && result.found) {
        if (fields.city) fields.city.value             = result.CITY || '';
        if (fields.state) fields.state.value           = result.STATE || '';
        if (fields.stateCode) fields.stateCode.value   = result.STATE_CODE || '';
        if (fields.gstCode) fields.gstCode.value       = result.GST_CODE || '';
        if (fields.zone) fields.zone.value             = result.ZONE || '';
        if (fields.oda) fields.oda.value               = result.ODA || '';
        if (fields.expressTat) fields.expressTat.value = result.EXPRESS_TAT !== 'N' ? (result.EXPRESS_TAT || '') : '';
        if (fields.airlineTat) fields.airlineTat.value = result.AIRLINE_TAT !== 'N' ? (result.AIRLINE_TAT || '') : '';
        if (fields.surfaceTat) fields.surfaceTat.value = result.SURFACE_TAT !== 'N' ? (result.SURFACE_TAT || '') : '';
        if (fields.premiumTat) fields.premiumTat.value = result.PREMIUM_TAT !== 'N' ? (result.PREMIUM_TAT || '') : '';
        
        // if from API fallback, ZONE/TAT will be null — unlock for manual entry
        if (result.ZONE === null) {
            unlockLogisticsFields();
            pinStatus.innerHTML = '<span class="text-yellow-500" title="City/State filled. Zone, ODA and TAT must be entered manually.">⚠</span>';
        } else {
            lockLogisticsFields();
            pinStatus.innerHTML = '<span class="text-green-500">✔</span>';
        }
        return;
    }

    // not found anywhere
    clearDerivedFields();
    lockLogisticsFields();
    if (pinStatus) pinStatus.innerHTML = '<span class="text-red-500">✖</span>';
}

// --- CARRIER DATALIST ---

function populateCarrierList(carriers) {
    if (!carrierDL) return;
    carrierDL.innerHTML = '';
    Object.values(carriers || {}).forEach(c => {
        if (!c.COMPANY_CODE) return;
        const opt = document.createElement('option');
        opt.value = c.COMPANY_CODE;
        carrierDL.appendChild(opt);
    });
}

// --- OPEN / CLOSE ---

export function openAddContactModal(type, inputEl, displayEl, editContact = null) {
    const ctx = window.bookOrderCtx;
    if (!ctx) return;

    addContactType = type;
    editingUid = editContact ? (editContact.UID || null) : null;
    selectedCountryMeta = null;
    if (fields.countryWrap) fields.countryWrap.classList.add('hidden');
    if (fields.pincode) {
        fields.pincode.readOnly = false;
        fields.pincode.placeholder = 'Pincode *';
        fields.pincode.classList.remove('bg-gray-100', 'cursor-not-allowed');
    }
    if (fields.city) {
        fields.city.readOnly = true;
        fields.city.placeholder = 'City';
        fields.city.classList.add('bg-gray-50');
        fields.city.classList.remove('bg-white');
    }
    if (fields.state) {
        fields.state.readOnly = true;
        fields.state.classList.add('bg-gray-50');
        fields.state.classList.remove('bg-white');
    }

    form.reset();
    clearDerivedFields();
    lockLogisticsFields();
    if (pinStatus) pinStatus.textContent = '';
    errorEl.textContent = '';
    errorEl.classList.add('hidden');

    const customerCode = editContact?.CODE || ctx.selectedCustomerDetails?.CODE || '';
    const customerBranch = editContact?.BRANCH || ctx.selectedCustomerDetails?.BRANCH || '';

    fields.branch.value = customerBranch;
    fields.code.value   = customerCode;

    populateCarrierList(ctx.appData?.CARRIERS);

    if (editContact) {
        titleEl.textContent = `Edit Contact: ${editContact.NAME || ''} (${editContact.UID || ''})`;
        if (saveBtn) saveBtn.childNodes[0].textContent = 'Update Contact ';

        fields.name.value    = editContact.NAME || '';
        
        // Handle leading 91 dynamically: extract bare 10 digits for the input
        let rawMobile = String(editContact.MOBILE || '').replace(/\D/g, '');
        if (rawMobile.length === 12 && rawMobile.startsWith('91')) {
            rawMobile = rawMobile.slice(2);
        }
        fields.mobile.value  = rawMobile.slice(0, 10);

        fields.pincode.value = editContact.PINCODE || '';
        fields.address.value = editContact.ADDRESS || '';
        fields.email.value   = editContact.EMAIL || '';
        fields.gst.value     = editContact.GSTIN || '';
        fields.pan.value     = editContact.PAN || '';
        fields.aadhaar.value = editContact.AADHAAR || '';
        fields.carrier.value = editContact.CARRIER || '';
        fields.city.value    = editContact.CITY || '';
        fields.state.value   = editContact.STATE || '';
        fields.stateCode.value = editContact.CODE_STATE || '';
        fields.gstCode.value   = editContact.GST_CODE || '';
        fields.zone.value      = editContact.ZONE || '';
        fields.oda.value       = editContact.ODA || '';
        fields.expressTat.value = editContact.EXPRESS_TAT || '';
        fields.airlineTat.value = editContact.AIRLINE_TAT || '';
        fields.surfaceTat.value = editContact.SURFACE_TAT || '';
        fields.premiumTat.value = editContact.PREMIUM_TAT || '';
        const isGlob = String(editContact.GLOBAL || '').toUpperCase() === 'Y';
        if (fields.global) fields.global.checked = isGlob;
        if (fields.countryWrap) fields.countryWrap.classList.toggle('hidden', !isGlob);
        if (fields.country) {
            fields.country.value = editContact.COUNTRY || (isGlob ? '' : 'INDIA');
            fields.country.readOnly = false;
            fields.country.classList.remove('bg-gray-100', 'cursor-not-allowed');
            fields.country.classList.add('bg-white');
        }

        // Lock non-editable fields per API definition (NAME, PINCODE, GSTIN, PAN, AADHAAR, LOGISTICS)
        ['name', 'pincode', 'gst', 'pan', 'aadhaar'].forEach(k => {
            if (fields[k]) {
                fields[k].readOnly = true;
                fields[k].classList.add('bg-gray-100', 'cursor-not-allowed');
                fields[k].classList.remove('bg-white');
            }
        });
        lockLogisticsFields();

        // Enable editable fields (MOBILE, ADDRESS, EMAIL, CARRIER)
        ['mobile', 'address', 'email', 'carrier'].forEach(k => {
            if (fields[k]) {
                fields[k].readOnly = false;
                fields[k].classList.remove('bg-gray-100', 'cursor-not-allowed');
                fields[k].classList.add('bg-white');
            }
        });
    } else {
        titleEl.textContent = `Add Contact for ${customerCode}`;
        if (saveBtn) saveBtn.childNodes[0].textContent = 'Save ';

        // Unlock all primary fields for new entry
        ['name', 'mobile', 'pincode', 'address', 'email', 'gst', 'pan', 'aadhaar', 'carrier'].forEach(k => {
            if (fields[k]) {
                fields[k].readOnly = false;
                fields[k].classList.remove('bg-gray-100', 'cursor-not-allowed');
                fields[k].classList.add('bg-white');
            }
        });
        lockLogisticsFields();
    }

    modal._inputEl   = inputEl;
    modal._displayEl = displayEl;
    modal.classList.remove('hidden');
    
    if (editContact) {
        fields.mobile.focus();
    } else {
        fields.name.focus();
    }
}

export function openEditContactModal(contact, type, inputEl, displayEl) {
    openAddContactModal(type, inputEl, displayEl, contact);
}

// Attach globally for convenience
window.openAddContactModal = openAddContactModal;
window.openEditContactModal = openEditContactModal;

function closeModal() {
    modal.classList.add('hidden');
    addContactType = null;
    editingUid = null;
}

// --- EVENT LISTENERS ---

if (fields.pincode) {
    fields.pincode.addEventListener('input', async () => {
        // Only run lookup if not in edit mode
        if (editingUid) return;
        if (isGlobalContactMode()) {
            if (pinStatus) pinStatus.textContent = '';
            return;
        }
        const val = fields.pincode.value.trim();
        if (val.length === 6 && /^\d{6}$/.test(val)) {
            await lookupPincode(val);
        } else {
            clearDerivedFields();
            lockLogisticsFields();
            if (pinStatus) pinStatus.textContent = '';
        }
    });
}

if (fields.mobile) {
    fields.mobile.addEventListener('input', () => {
        fields.mobile.value = fields.mobile.value.replace(/\D/g, '').slice(0, 10);
    });
}

if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
if (overlay) overlay.addEventListener('click', closeModal);

if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
        errorEl.classList.add('hidden');

        const name    = fields.name.value.trim();
        const mobile  = fields.mobile.value.trim();
        const address = fields.address.value.trim();
        const pincode = fields.pincode.value.trim();
        const zone    = fields.zone.value.trim();

        if (!mobile || !address) {
            errorEl.textContent = 'Mobile and Address are required.';
            errorEl.classList.remove('hidden');
            return;
        }
        if (mobile.length !== 10) {
            errorEl.textContent = 'Mobile number must be exactly 10 digits.';
            errorEl.classList.remove('hidden');
            return;
        }

        if (!editingUid) {
            const globalMode = isGlobalContactMode();
            const pinRequired = !globalMode || Number(selectedCountryMeta?.pincode_avail ?? 1) === 1;
            if (!name || (pinRequired && !pincode)) {
                errorEl.textContent = pinRequired ? 'Name and Pincode are required.' : 'Name is required.';
                errorEl.classList.remove('hidden');
                return;
            }
            if (!fields.city.value.trim()) {
                errorEl.textContent = globalMode
                    ? 'City is required.'
                    : 'Pincode not resolved — enter a valid pincode.';
                errorEl.classList.remove('hidden');
                return;
            }
            if (!globalMode && !zone) {
                errorEl.textContent = 'Zone is required. Enter it manually if not auto-filled.';
                errorEl.classList.remove('hidden');
                return;
            }
        }

        let payload;
        if (editingUid) {
            payload = {
                MOBILE:  '91' + mobile,
                ADDRESS: address,
                EMAIL:   fields.email.value.trim() || null,
                CARRIER: fields.carrier.value.trim() || null,
                ...(fields.global ? { GLOBAL: fields.global.checked ? 'Y' : 'N' } : {}),
                ...(fields.country ? { COUNTRY: (fields.global?.checked ? fields.country.value.trim().toUpperCase() : 'INDIA') || 'INDIA' } : {}),
            };
        } else {
            payload = {
                NAME:        name,
                MOBILE:      '91' + mobile,
                ADDRESS:     address,
                PINCODE:     pincode,
                EMAIL:       fields.email.value.trim() || null,
                GSTIN:       fields.gst.value.trim().toUpperCase() || null,
                PAN:         fields.pan.value.trim().toUpperCase() || null,
                AADHAAR:     fields.aadhaar.value.trim() || null,
                CARRIER:     fields.carrier.value.trim() || null,
                BRANCH:      fields.branch.value,
                CODE:        fields.code.value,
                CITY:        fields.city.value,
                STATE:       fields.state.value,
                CODE_STATE:  fields.stateCode.value,
                GST_CODE:    fields.gstCode.value,
                ZONE:        zone || (isGlobalContactMode() ? (selectedCountryMeta?.country_code || 'INTL') : ''),
                ODA:         fields.oda.value.trim() || null,
                EXPRESS_TAT: fields.expressTat.value,
                AIRLINE_TAT: fields.airlineTat.value,
                SURFACE_TAT: fields.surfaceTat.value,
                PREMIUM_TAT: fields.premiumTat.value,
                ...(fields.global ? { GLOBAL: fields.global.checked ? 'Y' : 'N' } : {}),
                ...(fields.country ? { COUNTRY: (fields.global?.checked ? fields.country.value.trim().toUpperCase() : 'INDIA') || 'INDIA' } : {}),
            };
        }

        saveBtn.disabled = true;
        if (spinner) spinner.classList.remove('hidden');

        try {
            let result;
            if (editingUid) {
                result = await b2b2cUpdate(editingUid, payload);   // OTP auto-asked inside callApi
            } else {
                result = await b2b2cCreate(payload);
            }
            const record = result.record || { ...payload, UID: editingUid || result.uid };
            const uid = editingUid || result.uid || record.UID;

            const ctx = window.bookOrderCtx;
            if (ctx && ctx.appData && ctx.appData.B2B2C) {
                ctx.appData.B2B2C[uid] = { ...(ctx.appData.B2B2C[uid] || {}), ...record };
            }

            const inputEl   = modal._inputEl;
            const displayEl = modal._displayEl;
            if (inputEl) inputEl.value = record.NAME;
            if (ctx && ctx.displayContactDetails && displayEl) {
                ctx.displayContactDetails(record, displayEl);
            }
            if (ctx && ctx.selectedContacts && addContactType) {
                ctx.selectedContacts[addContactType] = record;
            }

            if (ctx) {
                if (addContactType === 'sender') {
                    if (ctx.originPincodeInput) ctx.originPincodeInput.value = record.PINCODE || '';
                } else if (addContactType === 'receiver') {
                    if (ctx.destPincodeInput) ctx.destPincodeInput.value = record.PINCODE || '';
                    if (ctx.carrierSelect) ctx.carrierSelect.value    = record.CARRIER || '';
                    if (ctx.populateModeDropdown) ctx.populateModeDropdown(record.ZONE);
                }

                if (ctx.revalidateMode) ctx.revalidateMode();
                if (ctx.updateDisplayTables) ctx.updateDisplayTables();
                if (ctx.checkMainDetailsAndToggleInputs) ctx.checkMainDetailsAndToggleInputs();
            }

            closeModal();

        } catch (err) {
            if (err.message === 'OTP action cancelled') { closeModal(); return; }
            errorEl.textContent = err.message || 'Failed to save contact.';
            errorEl.classList.remove('hidden');
        } finally {
            saveBtn.disabled = false;
            if (spinner) spinner.classList.add('hidden');
        }
    });

    if (fields.global) {
        fields.global.addEventListener('change', () => {
            const on = fields.global.checked;
            if (fields.countryWrap) fields.countryWrap.classList.toggle('hidden', !on);
            if (on) {
                if (fields.country) {
                    if (fields.country.value.trim().toUpperCase() === 'INDIA') fields.country.value = '';
                    fields.country.focus();
                }
            } else {
                selectedCountryMeta = null;
                if (fields.country) fields.country.value = '';
                if (fields.pincode) {
                    fields.pincode.readOnly = false;
                    fields.pincode.placeholder = 'Pincode *';
                    fields.pincode.classList.remove('bg-gray-100', 'cursor-not-allowed');
                    fields.pincode.classList.add('bg-white');
                }
                if (fields.city) {
                    fields.city.readOnly = true;
                    fields.city.placeholder = 'City';
                    fields.city.classList.add('bg-gray-50');
                    fields.city.classList.remove('bg-white');
                }
                if (fields.state) {
                    fields.state.readOnly = true;
                    fields.state.classList.add('bg-gray-50');
                    fields.state.classList.remove('bg-white');
                }
            }
        });
    }

    // --- COUNTRY AUTOCOMPLETE (BookIntl) ---
    const countryInput = fields.country;
    const countryList  = document.getElementById('ac_country_autocomplete_results');
    if (countryInput && countryList) {
        let cTimer = null;
        let cItems = [];
        let cIdx = -1;
        const closeCountryList = () => {
            countryList.classList.add('hidden');
            countryList.innerHTML = '';
            cItems = [];
            cIdx = -1;
        };
        const selectCountry = (item) => {
            if (!item) return;
            countryInput.value = item.country_name || '';
            countryInput.dataset.countryId = item.country_id || '';
            countryInput.dataset.countryCode = item.country_code || '';
            closeCountryList();
            applyCountryFieldRules(item);
        };
        countryList.addEventListener('mousedown', (e) => {
            const li = e.target.closest('li[data-idx]');
            if (!li) return;
            e.preventDefault();
            const idx = parseInt(li.getAttribute('data-idx'), 10);
            if (!isNaN(idx) && cItems[idx]) selectCountry(cItems[idx]);
        });
        countryInput.addEventListener('input', () => {
            const q = countryInput.value.trim();
            clearTimeout(cTimer);
            if (q.length < 2) { closeCountryList(); return; }
            cTimer = setTimeout(async () => {
                try {
                    if (typeof callApi !== 'function') return;
                    const res = await callApi(`/api/skart/countries?q=${encodeURIComponent(q)}`, {}, 'GET');
                    cItems = Array.isArray(res?.data) ? res.data : [];
                    cIdx = -1;
                    if (!cItems.length) { closeCountryList(); return; }
                    countryList.innerHTML = cItems.map((it, i) => `
                        <li class="ac-contact-item" data-idx="${i}">
                            <div class="ac-contact-text">
                                <div class="ac-contact-name">${it.country_name || ''}</div>
                                <div class="ac-contact-meta">
                                    <span class="ac-contact-mobile">${it.country_code || ''}</span>
                                    <span class="ac-contact-divider">&bull;</span>
                                    <span>+${it.isd_code || ''}</span>
                                    <span class="ac-contact-divider">&bull;</span>
                                    <span>${it.region || ''}</span>
                                </div>
                            </div>
                        </li>
                    `).join('');
                    countryList.classList.remove('hidden');
                } catch (_) { closeCountryList(); }
            }, 220);
        });
        countryInput.addEventListener('keydown', (e) => {
            if (countryList.classList.contains('hidden') || !cItems.length) return;
            const lis = countryList.querySelectorAll('li');
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                cIdx = (cIdx + 1) % cItems.length;
                lis.forEach((li, i) => li.classList.toggle('active', i === cIdx));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                cIdx = cIdx <= 0 ? cItems.length - 1 : cIdx - 1;
                lis.forEach((li, i) => li.classList.toggle('active', i === cIdx));
            } else if (e.key === 'Enter' && cIdx >= 0) {
                e.preventDefault();
                selectCountry(cItems[cIdx]);
            }
        });
        countryInput.addEventListener('blur', () => setTimeout(closeCountryList, 150));
    }

    // --- INTERNATIONAL ZIPCODE & CITY AUTOCOMPLETE (BookIntl) ---
    function attachIntlPincodeAutocomplete(inputEl, listEl, buildParams) {
        if (!inputEl || !listEl) return;
        let tmr = null;
        let rows = [];
        let idx = -1;
        const closeList = () => {
            listEl.classList.add('hidden');
            listEl.innerHTML = '';
            rows = [];
            idx = -1;
        };
        const selectRow = (row) => {
            if (!row) return;
            const pinAvail = Number(selectedCountryMeta?.pincode_avail ?? 1);
            if (fields.city)      fields.city.value      = (row.city_area || '').toUpperCase();
            if (fields.state)     fields.state.value     = row.state || '';
            if (fields.stateCode) fields.stateCode.value = row.state_code || '';
            if (fields.pincode && pinAvail === 1 && row.zipcode) {
                fields.pincode.value = row.zipcode;
            }
            closeList();
        };
        listEl.addEventListener('mousedown', (e) => {
            const li = e.target.closest('li[data-idx]');
            if (!li) return;
            e.preventDefault();
            const i = parseInt(li.getAttribute('data-idx'), 10);
            if (!isNaN(i) && rows[i]) selectRow(rows[i]);
        });
        inputEl.addEventListener('input', () => {
            if (!isGlobalContactMode() || !selectedCountryMeta?.country_code) {
                closeList();
                return;
            }
            const q = inputEl.value.trim();
            clearTimeout(tmr);
            if (q.length < 2) { closeList(); return; }
            tmr = setTimeout(async () => {
                try {
                    if (typeof callApi !== 'function') return;
                    const qs = buildParams(selectedCountryMeta, q);
                    const res = await callApi(`/api/skart/intl-pincode?${qs}`, {}, 'GET');
                    rows = Array.isArray(res?.data) ? res.data : [];
                    idx = -1;
                    if (!rows.length) { closeList(); return; }
                    listEl.innerHTML = rows.map((r, i) => `
                        <li class="ac-contact-item" data-idx="${i}">
                            <div class="ac-contact-text">
                                <div class="ac-contact-name">${r.city_area || r.zipcode || ''}</div>
                                <div class="ac-contact-meta">
                                    <span class="ac-contact-mobile">${r.zipcode || ''}</span>
                                    <span class="ac-contact-divider">&bull;</span>
                                    <span>${r.state || ''}${r.state_code ? ` (${r.state_code})` : ''}</span>
                                </div>
                            </div>
                        </li>
                    `).join('');
                    listEl.classList.remove('hidden');
                } catch (_) { closeList(); }
            }, 220);
        });
        inputEl.addEventListener('keydown', (e) => {
            if (listEl.classList.contains('hidden') || !rows.length) return;
            const lis = listEl.querySelectorAll('li');
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                idx = (idx + 1) % rows.length;
                lis.forEach((li, i) => li.classList.toggle('active', i === idx));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                idx = idx <= 0 ? rows.length - 1 : idx - 1;
                lis.forEach((li, i) => li.classList.toggle('active', i === idx));
            } else if (e.key === 'Enter' && idx >= 0) {
                e.preventDefault();
                selectRow(rows[idx]);
            }
        });
        inputEl.addEventListener('blur', () => setTimeout(closeList, 150));
    }

    attachIntlPincodeAutocomplete(
        fields.pincode,
        document.getElementById('ac_pincode_autocomplete_results'),
        (meta, q) => `country_code=${encodeURIComponent(meta.country_code)}&zipcode=${encodeURIComponent(q)}`
    );
    attachIntlPincodeAutocomplete(
        fields.city,
        document.getElementById('ac_city_autocomplete_results'),
        (meta, q) => {
            const pinAvail = Number(meta.pincode_avail ?? 1);
            const zipParam = pinAvail === 0 ? '&zipcode=0000' : '';
            return `country_code=${encodeURIComponent(meta.country_code)}${zipParam}&city=${encodeURIComponent(q)}`;
        }
    );
}

