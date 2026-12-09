// Scoped copy of utils/intl-calculations.js for pickups.html Book Global tile
window.PickupIntlCalc = (() => {
// ============================================================================
// INTL-CALCULATIONS.JS — Dedicated calculation engine for BookIntl.html
// sKart API base rates are Ex-GST:
//   FRIGHT = baseCost + (baseCost * ratePct / 100) + addFlat
//   Default: ratePct = 20 (%), addFlat = 100 (₹) — both editable in Helper Table
//   GST: Always 18% on Taxable Amount regardless of client GST_INC setting
// ============================================================================

function calculateFreight(baseCost, ratePct, addFlat) {
    const base = Number(baseCost) || 0;
    if (!(base > 0)) return 0;
    const pct = isNaN(ratePct) ? 20 : Number(ratePct);
    const flat = isNaN(addFlat) ? 100 : Number(addFlat);
    const fright = base + (base * pct / 100) + flat;
    return fright > 0 ? fright : 0;
}

function getHelperTableData(chgWt, selectedCustomerDetails, transportType, skartMatch) {
    const wt = Math.max(Number(chgWt) || 0, Number(skartMatch?.chargeable_weight || 0));
    const weightCeiling = skartMatch?.chargeable_weight
        ? Math.max(Number(chgWt) || 0, Number(skartMatch.chargeable_weight))
        : (Math.ceil(wt * 2) / 2);

    const weightZone = skartMatch?.product_code || 'INTL';
    const customerCode = selectedCustomerDetails?.CODE || 'INTL';
    const rateUid = skartMatch
        ? `${customerCode}-${skartMatch.product_code || 'INTL'}`
        : '---';

    return {
        weight_ceiling: weightCeiling.toFixed(2),
        weight_zone:    weightZone,
        rate_uid:       rateUid,
        rate:           skartMatch ? '20' : '---',
        add_rate:       skartMatch ? '100' : '---',
    };
}

function calculateAllCharges(frightValue, summaryTotals, selectedCustomerDetails, paymentCheckboxes, consignmentProducts, chgWt, branchesData) {
    const totalValue    = Number(summaryTotals?.totalAmount || 0);
    const codCheckbox   = paymentCheckboxes?.cod;
    const topayCheckbox = paymentCheckboxes?.topay;
    const fovCheckbox   = paymentCheckboxes?.fov;

    let codCharge = 0, topayCharge = 0, fovCharge = 0, awbCharge = 0,
        fuelCharge = 0, ewayCharge = 0, packCharge = 0, devCharge = 0;

    if (selectedCustomerDetails && Object.keys(selectedCustomerDetails).length > 0) {
        const codMin = parseFloat(selectedCustomerDetails['COD_MIN_CHARGE']) || 150;
        const topayMin = parseFloat(selectedCustomerDetails['TOPAY_MIN_CHARGE']) || 150;
        const fovMin = parseFloat(selectedCustomerDetails['FOV_MIN_CHARGE']) || 100;

        if (codCheckbox?.checked && selectedCustomerDetails['PCT_COD_IF'])
            codCharge = Math.max(codMin, totalValue * parseFloat(selectedCustomerDetails['PCT_COD_IF']));
        if (topayCheckbox?.checked && selectedCustomerDetails['PCT_TOPAY_IF'])
            topayCharge = Math.max(topayMin, frightValue * parseFloat(selectedCustomerDetails['PCT_TOPAY_IF']));
        if (fovCheckbox?.checked && selectedCustomerDetails['PCT_FOV_IF'])
            fovCharge = Math.max(fovMin, totalValue * parseFloat(selectedCustomerDetails['PCT_FOV_IF']));

        awbCharge  = parseFloat(selectedCustomerDetails['AWB_CHARGES'])    || 0;
        fuelCharge = frightValue * (parseFloat(selectedCustomerDetails['FUEL_CHARGES']) || 0);
        ewayCharge = (consignmentProducts || []).filter(p => p.type === 'EWB').length * (parseFloat(selectedCustomerDetails['EWAY_IF']) || 0);
        packCharge = chgWt * (parseFloat(selectedCustomerDetails['PACKING_CHARGES']) || 0);
        devCharge  = frightValue * (parseFloat(selectedCustomerDetails['DEV_CHARGES']) || 0);
    }

    const otherCharges  = fuelCharge + codCharge + topayCharge + fovCharge + ewayCharge + awbCharge + packCharge + devCharge;
    const taxableAmount = frightValue + otherCharges;

    // Determine within-state vs inter-state by comparing B2B.GST_CODE with Branch.GST_CODE
    let isWithinState = false;
    const customerGstCode = selectedCustomerDetails?.GST_CODE;
    if (customerGstCode && branchesData) {
        const branchCode = selectedCustomerDetails.BRANCH;
        if (branchCode) {
            const branch = Object.values(branchesData).find(b => b.BRANCH_CODE === branchCode);
            const branchGstCode = branch?.GST_CODE;
            if (branchGstCode && branchGstCode === customerGstCode) {
                isWithinState = true;
            }
        }
    }

    // International billing always charges 18% GST (Ex-GST rates + 18% GST payable to sKart)
    let sgst = 0, cgst = 0, igst = 0;
    if (isWithinState) {
        sgst = cgst = taxableAmount * 0.09;
    } else {
        igst = taxableAmount * 0.18;
    }
    const total = taxableAmount + sgst + cgst + igst;

    return {
        fright:    frightValue.toFixed(2),
        other_chg: otherCharges.toFixed(2),
        gst_total: (sgst + cgst + igst).toFixed(2),
        total:     total.toFixed(2),
        fuel_chg:  fuelCharge.toFixed(2),
        cod_chg:   codCharge.toFixed(2),
        topay_chg: topayCharge.toFixed(2),
        fov_chg:   fovCharge.toFixed(2),
        eway_chg:  ewayCharge.toFixed(2),
        awb_chg:   awbCharge.toFixed(2),
        pack_chg:  packCharge.toFixed(2),
        dev_chg:   devCharge.toFixed(2),
        taxable:   taxableAmount.toFixed(2),
        sgst:      sgst.toFixed(2),
        cgst:      cgst.toFixed(2),
        igst:      igst.toFixed(2),
    };
}

function recalculateAllBoxWeights(consignmentBoxes, volIngr) {
    const volDivisor = volIngr || 5000;
    consignmentBoxes.forEach(box => {
        box.volWeight    = (box.length * box.breadth * box.height) / volDivisor;
        box.chargeWeight = Math.max(box.actualWeight, box.volWeight);
    });
    return consignmentBoxes;
}

    return { calculateFreight, getHelperTableData, calculateAllCharges, recalculateAllBoxWeights };
})();
