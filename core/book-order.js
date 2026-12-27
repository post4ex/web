// ============================================================================
// BOOK-ORDER.JS (core) — Booking API: payload builder + API call
// ============================================================================

// International-order detection for the GLOBAL flag.
// GLOBAL must mean "origin or destination is outside India", NOT the Dox
// (document) checkbox — on BookIntl the Dox checkbox is `payment_global`,
// so a non-Dox international parcel used to be saved GLOBAL='No' and a
// domestic Dox booking GLOBAL='Yes'. The destination is judged from the
// receiver contact: foreign COUNTRY, GLOBAL='Y' on the contact, a 2-letter
// country-code ZONE, or a foreign-format (non 6-digit Indian) dest pincode.
// `destCountry`/`countryCode` may be passed when known (BookIntl calc mode).
function isInternationalDestination(contact, destPincode, destCountry, countryCode) {
    const norm = (v) => String(v || '').trim().toUpperCase();
    const ctry = norm(contact?.COUNTRY || destCountry);
    if (ctry && ctry !== 'INDIA' && ctry !== 'IN') return true;
    const code = norm(countryCode);
    if (code && code !== 'IN' && code !== 'INDIA') return true;
    if (['Y', 'YES', '1', 'TRUE'].includes(norm(contact?.GLOBAL))) return true;
    const zone = norm(contact?.ZONE);
    if (/^[A-Z]{2}$/.test(zone) && zone !== 'IN') return true;
    const pin = String(destPincode || contact?.PINCODE || '').trim();
    if (pin && pin !== '0000' && !/^[0-9]{6}$/.test(pin)) return true;
    return false;
}

function buildBookingPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, billCycle) {
    const code      = document.getElementById('display_code').textContent || '';
    const orderDate = toUnix(orderDateInput.value);

    // Helper to convert "---" to appropriate values
    const cleanValue = (val, type = 'string') => {
        if (val === '---' || val === undefined || val === null) {
            if (type === 'number') return 0;
            if (type === 'float') return 0.0;
            return '';
        }
        if (type === 'number' || type === 'float') {
            const num = parseFloat(val);
            return isNaN(num) ? 0 : num;
        }
        return val;
    };

    const orderData = {
        INVOICE_ID:     generateInvoiceId(
            code,
            billCycle || '',
            orderDate,
            document.getElementById('payment_topay')?.checked,
            document.getElementById('payment_cod')?.checked
        ),
        CODE:           code,
        BRANCH:         cleanValue(document.getElementById('display_branch').textContent),
        ORDER_DATE:     orderDate,
        CARRIER:        cleanValue(document.getElementById('display_carrier').textContent),
        AWB_NUMBER:     document.getElementById('awb').value.trim(),
        TRANSIT_DATE:   toUnix(orderDateInput.value),
        CONSIGNOR:      cleanValue(document.getElementById('display_consignor').textContent),
        ORIGIN_CITY:    cleanValue(document.getElementById('display_origin_city').textContent),
        ORIGIN_COUNTRY: '',        // filled from _getBookingGlobals()/display cell below
        ORIGIN_COUNTRY_CODE: '',
        INTL_CARRIER:   '',        // international leg — Assign Global only, never the booking form
        INTL_AWB:       '',
        ORIGIN_PINCODE: cleanValue(document.getElementById('display_origin_pincode').textContent),
        CONSIGNEE:      cleanValue(document.getElementById('display_consignee').textContent),
        DEST_CITY:      cleanValue(document.getElementById('display_dest_city').textContent),
        DEST_PINCODE:   cleanValue(document.getElementById('display_dest_pincode').textContent),
        // TAT is a double precision column in ORDERS — must be numeric. The
        // summary shows '---'/'N' when the receiver has no TAT for the mode;
        // sending that raw string made the DB insert fail with
        // 'invalid input syntax for type double precision'.
        TAT:            cleanValue(document.getElementById('display_tat').textContent, 'float'),
        ZONE:           cleanValue(document.getElementById('display_zone').textContent),
        MODE:           cleanValue(document.getElementById('display_mode').textContent),
        GLOBAL:         cleanValue(document.getElementById('display_global').textContent),
        COD:            cleanValue(document.getElementById('display_cod').textContent),
        TOPAY:          cleanValue(document.getElementById('display_topay').textContent),
        FOV:            cleanValue(document.getElementById('display_fov').textContent),
        WEIGHT:         cleanValue(document.getElementById('display_weight').textContent, 'float'),
        CHG_WT:         cleanValue(document.getElementById('display_chg_wt').textContent, 'float'),
        PIECS:          cleanValue(document.getElementById('display_pieces').textContent, 'number'),
        VALUE:          summaryTotals.totalAmount || 0,
        FRIGHT:         cleanValue(document.getElementById('display_fright').textContent, 'float'),
        FUEL_CHG:       cleanValue(document.getElementById('display_fuel_chg').textContent, 'float'),
        COD_CHG:        cleanValue(document.getElementById('display_cod_chg').textContent, 'float'),
        TOPAY_CHG:      cleanValue(document.getElementById('display_topay_chg').textContent, 'float'),
        FOV_CHG:        cleanValue(document.getElementById('display_fov_chg').textContent, 'float'),
        EWAY_CHG:       cleanValue(document.getElementById('display_eway_chg').textContent, 'float'),
        AWB_CHG:        cleanValue(document.getElementById('display_awb_chg').textContent, 'float'),
        PACK_CHG:       cleanValue(document.getElementById('display_pack_chg').textContent, 'float'),
        DEV_CHG:        cleanValue(document.getElementById('display_dev_chg').textContent, 'float'),
        TAXABLE:        cleanValue(document.getElementById('display_taxable').textContent, 'float'),
        SGST:           cleanValue(document.getElementById('display_sgst').textContent, 'float'),
        CGST:           cleanValue(document.getElementById('display_cgst').textContent, 'float'),
        IGST:           cleanValue(document.getElementById('display_igst').textContent, 'float'),
        TOTAL:          cleanValue(document.getElementById('display_total').textContent, 'float'),
    };

    // Silently seed carrier buy-cost fields (calculated independently via CarrierCalc)
    const buyCost = typeof window._getCurrentCarrierBuyCost === 'function'
        ? window._getCurrentCarrierBuyCost()
        : null;
    orderData.BUY_FREIGHT    = buyCost?.BUY_FREIGHT    ?? 0;
    orderData.BUY_CN_COST    = buyCost?.BUY_CN_COST    ?? 0;
    orderData.BUY_FUEL_DEV   = buyCost?.BUY_FUEL_DEV   ?? 0;
    orderData.BUY_VAS        = buyCost?.BUY_VAS        ?? 0;
    orderData.OTHER_BUY_COST = buyCost?.OTHER_BUY_COST ?? 0;
    orderData.BUY_GST        = buyCost?.BUY_GST        ?? 0;
    orderData.TOTAL_BUY_COST = buyCost?.TOTAL_BUY_COST ?? 0;

    // Origin country from the summary display cell (domestic pages set it
    // from the sender contact; BookIntl hook above/below overrides when present).
    // INTL_CARRIER/INTL_AWB deliberately stay '' — only Assign Global fills them.
    try {
        const ocEl = document.getElementById('display_origin_country');
        if (ocEl) {
            const ocv = (ocEl.textContent || '').trim();
            if (ocv && ocv !== '---') orderData.ORIGIN_COUNTRY = ocv.toUpperCase();
        }
    } catch (_) {}
    if (!orderData.ORIGIN_COUNTRY) {
        try {
            const oe = document.getElementById('display_origin_country_code');
            if (oe && /^[A-Z]{2}$/.test((oe.textContent || '').trim().toUpperCase())) {
                orderData.ORIGIN_COUNTRY_CODE = oe.textContent.trim().toUpperCase();
            }
        } catch (_) {}
    }

    // GLOBAL = international (origin/destination outside India), not Dox.
    // Pages with a receiver contact (BookIntl) expose it via
    // window._getBookingGlobals(); the generic builder falls back to the
    // display value (domestic pages keep their manual checkbox behaviour).
    try {
        const globals = typeof window._getBookingGlobals === 'function' ? window._getBookingGlobals() : null;
        if (globals) {
            const intlDest = isInternationalDestination(globals.receiver, orderData.DEST_PINCODE, globals.destCountry, globals.countryCode);
            const intlOrig = isInternationalDestination(globals.sender, orderData.ORIGIN_PINCODE, globals.originCountry, globals.originCountryCode);
            orderData.GLOBAL = (intlDest || intlOrig) ? 'Yes' : 'No';
            orderData.ORIGIN_COUNTRY = (globals.originCountry || '').trim().toUpperCase();
            const oc = (globals.originCountryCode || '').trim().toUpperCase();
            orderData.ORIGIN_COUNTRY_CODE = /^[A-Z]{2}$/.test(oc) ? oc : '';
            // INTL_* stay blank here — Assign Global writes them after the
            // intl booking (Intl AWB + carrier), domestic CARRIER/AWB_NUMBER
            // is the nearby-airport leg and must stay untouched.
            orderData.INTL_CARRIER = '';
            orderData.INTL_AWB = '';
            orderData.DEST_COUNTRY      = globals.destCountry      || orderData.DEST_COUNTRY      || '';
            orderData.DEST_COUNTRY_CODE = globals.countryCode      || orderData.DEST_COUNTRY_CODE || '';
            const rawBt = String(globals.bookingType || orderData.BOOKING_TYPE || '').trim().toUpperCase();
            if (orderData.GLOBAL === 'Yes') {
                orderData.BOOKING_TYPE = intlOrig ? 'IMPORT' : 'EXPORT';
            } else {
                orderData.BOOKING_TYPE = rawBt === 'REVERSE' ? 'REVERSE' : 'FORWARD';
            }
            orderData.SHIPMENT_TYPE     = globals.shipmentType     || orderData.SHIPMENT_TYPE     || '';
            orderData.CURRENCY          = orderData.CURRENCY       || 'INR';
        }
    } catch (_) { /* never block a booking on the GLOBAL derivation */ }
    if (!orderData.CURRENCY) orderData.CURRENCY = 'INR';
    const prodJoined = (consignmentProducts || []).map(p => String(p?.name || '').trim()).filter(Boolean).join(' + ');
    const stVal = String(orderData.SHIPMENT_TYPE || '').trim();
    orderData.EXPORT_TYPE = stVal && prodJoined ? `${stVal} (${prodJoined})` : (prodJoined || stVal);

    const payload = {
        order: orderData,
        multibox: consignmentBoxes.map(box => ({
            WEIGHT:  box.actualWeight,
            LENGTH:  box.length,
            BREADTH: box.breadth,
            HIGHT:   box.height,
            VOLUME:  box.volWeight,
            CHG_WT:  box.chargeWeight
        })),
        products: consignmentProducts.map(p => ({
                DOC_NUMBER: p.docNo,
                DOC_TYPE:   p.type || 'INV',
                PRODUCT:    p.name,
                HSN_CODE:   p.hsnCode || '',
                QTY:        Number(p.qty) || 1,
                AMOUNT:     p.amount || 0,
                EWAY_IF:    p.ewayBill || ''
            }))
    };

    const optFrightZero = document.getElementById('opt_fright_zero');
    const optClient     = document.getElementById('opt_client');
    const optGroups     = document.getElementById('opt_groups');
    const optConsignor  = document.getElementById('opt_consignor');
    const optConsignee  = document.getElementById('opt_consignee');
    const optEmail      = document.getElementById('opt_email');
    const notify = {};
    if (optFrightZero) notify.fright_zero = optFrightZero.checked;
    if (optClient)     notify.client      = optClient.checked;
    if (optGroups)     notify.groups      = optGroups.checked;
    if (optConsignor)  notify.consignor   = optConsignor.checked;
    if (optConsignee)  notify.consignee   = optConsignee.checked;
    if (optEmail)      notify.email       = optEmail.checked;
    if (Object.keys(notify).length > 0) {
        payload.notify = notify;
    }

    return payload;
}

async function submitBookOrder(payload) {
    return await callApi('/api/bookOrder', payload, 'POST', 60000);
}

function buildEditPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, reference, billCycle) {
    const payload = buildBookingPayload(consignmentBoxes, consignmentProducts, summaryTotals, orderDateInput, billCycle);
    payload.order.REFERENCE    = reference;
    payload.deleteMultibox     = true;
    payload.deleteProducts     = true;
    return payload;
}

async function submitEditOrder(payload, writeToken = '') {
    return await callApi('/api/editOrder', { ...payload, write_token: writeToken }, 'PUT', 60000);
}

async function deleteOrder(reference, writeToken = '') {
    return await callApi('/api/deleteOrder', { reference, write_token: writeToken }, 'DELETE');
}
