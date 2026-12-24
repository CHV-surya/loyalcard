/**
 * End-to-End Multi-Business Verification Suite (MANHAR + ATTACH with Vizag & Bobbili).
 *
 * Tests against real Neon PostgreSQL:
 * - Business & location registry
 * - Independent MANHAR & ATTACH Admin resolution
 * - Independent customers with the same mobile number across businesses
 * - Registration approval isolation & business-scoped bill-number uniqueness
 * - Cross-business access blocking (registrations, billing, search bill, deletion)
 * - ATTACH Admin location filtering (All Locations / Vizag / Bobbili) on Dashboard, Customers, Registrations, Bills
 * - Independent business-specific Store Settings (ATTACH change has zero effect on MANHAR)
 * - Full cleanup of temporary test data
 */
import { config } from "dotenv"
config({ path: ".env.local" })

import crypto from "node:crypto"
import { and, eq, inArray, like, or } from "drizzle-orm"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

async function main() {
  const { getDb } = await import("./index")
  const {
    businesses,
    businessLocations,
    campaignAudiences,
    customerNotifications,
    customerProfiles,
    loyaltyMemberships,
    membershipTierAssignments,
    notificationPreferences,
    stampTransactions,
    storeBills,
    users,
  } = await import("./schema")
  const {
    resolveAuthorizedLocationFilter,
    resolveBusinessById,
    resolveLocationForBusiness,
  } = await import("@/lib/business-scope")
  const { registrationApprovalService } = await import(
    "@/server/services/registration-approval.service"
  )
  const { billingService } = await import("@/server/services/billing.service")
  const { dashboardService } = await import(
    "@/server/services/dashboard.service"
  )
  const { customerDeletionService } = await import(
    "@/server/services/customer-deletion.service"
  )
  const { storeSettingsService } = await import(
    "@/server/services/store-settings.service"
  )
  const { storeRepository } = await import(
    "@/server/repositories/store.repository"
  )
  const db = getDb()
  const runId = crypto.randomBytes(4).toString("hex")
  const createdCustomerIds: string[] = []
  const createdBillIds: string[] = []

  const origAttachSettings = await storeSettingsService.getStoreSettings(
    db,
    ATTACH_BUSINESS_ID
  )
  const origManharSettings = await storeSettingsService.getStoreSettings(
    db,
    MANHAR_BUSINESS_ID
  )

  try {
    console.log(`\n[multi-business:verify] Starting run ${runId}...`)

    // Pre-clean any stale records from an interrupted prior run
    const staleRows = await db
      .select({ id: customerProfiles.id })
      .from(customerProfiles)
      .where(
        or(
          like(customerProfiles.fullName, "MANHAR Patron %"),
          like(customerProfiles.fullName, "ATTACH % Patron %")
        )
      )
    if (staleRows.length > 0) {
      const staleIds = staleRows.map((r) => r.id)
      await db.delete(campaignAudiences).where(inArray(campaignAudiences.customerId, staleIds))
      await db.delete(storeBills).where(inArray(storeBills.customerId, staleIds))
      await db.delete(customerNotifications).where(inArray(customerNotifications.customerId, staleIds))
      await db.delete(notificationPreferences).where(inArray(notificationPreferences.customerId, staleIds))
      await db.delete(membershipTierAssignments).where(inArray(membershipTierAssignments.customerId, staleIds))
      await db.delete(stampTransactions).where(inArray(stampTransactions.customerId, staleIds))
      await db.delete(loyaltyMemberships).where(inArray(loyaltyMemberships.customerId, staleIds))
      await db.delete(customerProfiles).where(inArray(customerProfiles.id, staleIds))
    }

    // 1. Verify businesses & locations exist
    const manharBiz = await resolveBusinessById(MANHAR_BUSINESS_ID)
    const attachBiz = await resolveBusinessById(ATTACH_BUSINESS_ID)
    assert(manharBiz.business.code === "MANHAR", "MANHAR business missing")
    assert(manharBiz.locations.length === 0, "MANHAR should have 0 locations")
    assert(attachBiz.business.code === "ATTACH", "ATTACH business missing")
    assert(attachBiz.locations.length === 2, "ATTACH must have 2 locations (Vizag & Bobbili)")
    const vizagLoc = await resolveLocationForBusiness(ATTACH_BUSINESS_ID, "VIZAG")
    const bobbiliLoc = await resolveLocationForBusiness(ATTACH_BUSINESS_ID, "BOBBILI")
    assert(vizagLoc?.id === ATTACH_VIZAG_LOCATION_ID, "Vizag location mismatch")
    assert(bobbiliLoc?.id === ATTACH_BOBBILI_LOCATION_ID, "Bobbili location mismatch")
    const foreignLocCheck = await resolveLocationForBusiness(MANHAR_BUSINESS_ID, "VIZAG")
    assert(foreignLocCheck === null, "MANHAR must not resolve ATTACH locations")
    console.log("  ✓ MANHAR & ATTACH businesses and Vizag/Bobbili locations verified")

    // 2. Verify MANHAR Admin and ATTACH Admin exist in separate business scopes
    const [manharAdmin] = await db
      .select()
      .from(users)
      .where(and(eq(users.businessId, MANHAR_BUSINESS_ID), eq(users.role, "admin")))
      .limit(1)
    const [attachAdmin] = await db
      .select()
      .from(users)
      .where(and(eq(users.businessId, ATTACH_BUSINESS_ID), eq(users.role, "admin")))
      .limit(1)
    assert(manharAdmin, "MANHAR Admin must exist")
    assert(attachAdmin, "ATTACH Admin must exist")
    assert(manharAdmin.id !== attachAdmin.id, "MANHAR and ATTACH Admins must be separate accounts")
    console.log("  ✓ Separate MANHAR Admin and ATTACH Admin accounts verified")

    // 3. Create pending customers: MANHAR + ATTACH Vizag (SAME phone!) + ATTACH Bobbili
    const sharedDigits = `98${Math.floor(10000000 + Math.random() * 89999999)}`
    const bobbiliDigits = `97${Math.floor(10000000 + Math.random() * 89999999)}`

    const [manharCust] = await db
      .insert(customerProfiles)
      .values({
        businessId: MANHAR_BUSINESS_ID,
        locationId: null,
        fullName: `MANHAR Patron ${runId}`,
        phone: `+91 ${sharedDigits}`,
        phoneNormalized: `91${sharedDigits}`,
        email: `m.${runId}@mobile.manhar.local`,
        birthday: "1992-05-10",
        registrationDate: "2026-12-24",
        status: "inactive",
        approvalStatus: "PENDING_APPROVAL",
      })
      .returning()
    createdCustomerIds.push(manharCust.id)

    const [vizagCust] = await db
      .insert(customerProfiles)
      .values({
        businessId: ATTACH_BUSINESS_ID,
        locationId: ATTACH_VIZAG_LOCATION_ID,
        fullName: `ATTACH Vizag Patron ${runId}`,
        phone: `+91 ${sharedDigits}`,
        phoneNormalized: `91${sharedDigits}`, // Same phone in ATTACH!
        email: `av.${runId}@mobile.attach.local`,
        birthday: "1993-08-12",
        registrationDate: "2026-12-24",
        status: "inactive",
        approvalStatus: "PENDING_APPROVAL",
      })
      .returning()
    createdCustomerIds.push(vizagCust.id)

    const [bobbiliCust] = await db
      .insert(customerProfiles)
      .values({
        businessId: ATTACH_BUSINESS_ID,
        locationId: ATTACH_BOBBILI_LOCATION_ID,
        fullName: `ATTACH Bobbili Patron ${runId}`,
        phone: `+91 ${bobbiliDigits}`,
        phoneNormalized: `91${bobbiliDigits}`,
        email: `ab.${runId}@mobile.attach.local`,
        birthday: "1995-03-19",
        registrationDate: "2026-12-24",
        status: "inactive",
        approvalStatus: "PENDING_APPROVAL",
      })
      .returning()
    createdCustomerIds.push(bobbiliCust.id)

    for (const cid of createdCustomerIds) {
      await db.insert(notificationPreferences).values({ customerId: cid })
    }
    console.log("  ✓ Same mobile number created independently in MANHAR and ATTACH (Vizag)")

    // 4. Registration listing isolation & ATTACH location filter
    const manharRegs = await registrationApprovalService.listAdminRegistrations({
      businessId: MANHAR_BUSINESS_ID,
    })
    assert(
      manharRegs.requests.some((r) => r.id === manharCust.id) &&
        !manharRegs.requests.some((r) => r.id === vizagCust.id || r.id === bobbiliCust.id),
      "MANHAR registrations must only show MANHAR customers"
    )

    const attachAllRegs = await registrationApprovalService.listAdminRegistrations({
      businessId: ATTACH_BUSINESS_ID,
    })
    assert(
      attachAllRegs.requests.some((r) => r.id === vizagCust.id) &&
        attachAllRegs.requests.some((r) => r.id === bobbiliCust.id) &&
        !attachAllRegs.requests.some((r) => r.id === manharCust.id),
      "ATTACH All Locations must show Vizag + Bobbili and ZERO MANHAR"
    )

    const attachVizagRegs = await registrationApprovalService.listAdminRegistrations({
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_VIZAG_LOCATION_ID,
    })
    assert(
      attachVizagRegs.requests.some((r) => r.id === vizagCust.id) &&
        !attachVizagRegs.requests.some((r) => r.id === bobbiliCust.id || r.id === manharCust.id),
      "ATTACH Vizag filter must show ONLY Vizag"
    )

    const attachBobbiliRegs = await registrationApprovalService.listAdminRegistrations({
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_BOBBILI_LOCATION_ID,
    })
    assert(
      attachBobbiliRegs.requests.some((r) => r.id === bobbiliCust.id) &&
        !attachBobbiliRegs.requests.some((r) => r.id === vizagCust.id || r.id === manharCust.id),
      "ATTACH Bobbili filter must show ONLY Bobbili"
    )
    console.log("  ✓ Registration isolation and All/Vizag/Bobbili filtering verified")

    // 5. Cross-business approval blocked + business-scoped first-purchase bill numbers
    let crossApproveBlocked = false
    try {
      await registrationApprovalService.reviewRegistrationAtomic({
        businessId: ATTACH_BUSINESS_ID,
        customerId: manharCust.id,
        decision: "approve",
        manualBillNumber: `CROSS-${runId}`,
        adminUserId: attachAdmin.id,
        adminName: "ATTACH Admin",
      })
    } catch {
      crossApproveBlocked = true
    }
    assert(crossApproveBlocked, "ATTACH Admin must be blocked from approving MANHAR customer")

    const sharedFirstBill = `FIRST-${runId.toUpperCase()}`
    await registrationApprovalService.reviewRegistrationAtomic({
      businessId: MANHAR_BUSINESS_ID,
      customerId: manharCust.id,
      decision: "approve",
      manualBillNumber: sharedFirstBill,
      adminUserId: manharAdmin.id,
      adminName: "MANHAR Admin",
    })
    await registrationApprovalService.reviewRegistrationAtomic({
      businessId: ATTACH_BUSINESS_ID,
      customerId: vizagCust.id,
      decision: "approve",
      manualBillNumber: sharedFirstBill, // Same bill number allowed in ATTACH!
      adminUserId: attachAdmin.id,
      adminName: "ATTACH Admin",
    })
    await registrationApprovalService.reviewRegistrationAtomic({
      businessId: ATTACH_BUSINESS_ID,
      customerId: bobbiliCust.id,
      decision: "approve",
      manualBillNumber: `BOB-${runId.toUpperCase()}`,
      adminUserId: attachAdmin.id,
      adminName: "ATTACH Admin",
    })
    console.log("  ✓ Cross-business approval blocked & business-scoped bill numbers verified")

    // 6. Independent ATTACH Billing + Cross-Business Billing Blocking + Location Filtering
    let crossBillBlocked = false
    try {
      await billingService.confirmBillAtomic({
        businessId: MANHAR_BUSINESS_ID,
        customerOrMembershipId: vizagCust.id,
        manualBillNumber: `X-BILL-${runId}`,
        regularItemsAmountInr: 1500,
        offerItemsAmountInr: 0,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        staffUserId: manharAdmin.id,
        staffName: "MANHAR Admin",
        staffRole: "admin",
        bypassDuplicateCooldown: true,
      })
    } catch {
      crossBillBlocked = true
    }
    assert(crossBillBlocked, "MANHAR Admin must NOT be able to bill an ATTACH customer")

    const vizagBillNo = `AT-VIZ-${runId.toUpperCase()}`
    const vizagBillRes = await billingService.confirmBillAtomic({
      businessId: ATTACH_BUSINESS_ID,
      customerOrMembershipId: vizagCust.id,
      manualBillNumber: vizagBillNo,
      regularItemsAmountInr: 1500,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 100,
      offerItemDiscountInr: 0,
      staffUserId: attachAdmin.id,
      staffName: "ATTACH Admin",
      staffRole: "admin",
      bypassDuplicateCooldown: true,
    })
    createdBillIds.push(vizagBillRes.bill.id)
    assert(vizagBillRes.badgeEarned === true, "ATTACH Vizag ₹1,500 bill must earn 2nd badge")
    const [vizagMemAfter] = await db
      .select({ currentStamps: loyaltyMemberships.currentStamps })
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, vizagCust.id))
      .limit(1)
    assert(
      vizagMemAfter?.currentStamps === 2,
      `Expected 2 badges, got ${vizagMemAfter?.currentStamps}`
    )

    // Verify Bill Search isolation across businesses and locations
    const foundByAttachAll = await billingService.searchBillByNumber(vizagBillNo, {
      businessId: ATTACH_BUSINESS_ID,
    })
    const foundByAttachVizag = await billingService.searchBillByNumber(vizagBillNo, {
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_VIZAG_LOCATION_ID,
    })
    const foundByAttachBobbili = await billingService.searchBillByNumber(vizagBillNo, {
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_BOBBILI_LOCATION_ID,
    })
    const foundByManhar = await billingService.searchBillByNumber(vizagBillNo, {
      businessId: MANHAR_BUSINESS_ID,
    })
    assert(Boolean(foundByAttachAll), "ATTACH All Locations must find Vizag bill")
    assert(Boolean(foundByAttachVizag), "ATTACH Vizag filter must find Vizag bill")
    assert(foundByAttachBobbili === null, "ATTACH Bobbili filter must NOT see Vizag bill")
    assert(foundByManhar === null, "MANHAR must NEVER see ATTACH bill")

    // Verify Dashboard statistics isolation & location filtering
    const dashManhar = await dashboardService.getLiveDashboardData("30d", undefined, {
      businessId: MANHAR_BUSINESS_ID,
    })
    const dashAttachAll = await dashboardService.getLiveDashboardData("30d", undefined, {
      businessId: ATTACH_BUSINESS_ID,
    })
    const dashAttachVizag = await dashboardService.getLiveDashboardData("30d", undefined, {
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_VIZAG_LOCATION_ID,
    })
    const dashAttachBobbili = await dashboardService.getLiveDashboardData("30d", undefined, {
      businessId: ATTACH_BUSINESS_ID,
      locationId: ATTACH_BOBBILI_LOCATION_ID,
    })

    const getKpiVal = (d: typeof dashAttachAll, id: string) => {
      const raw = d.kpis.find((k) => k.id === id)?.value ?? "0"
      return Number(String(raw).replace(/[^0-9.-]/g, "")) || 0
    }

    assert(getKpiVal(dashManhar, "total-customers") >= 1, "MANHAR dashboard must include MANHAR customer")
    assert(getKpiVal(dashAttachAll, "total-customers") === 2, "ATTACH All Locations dashboard must show 2 customers")
    assert(getKpiVal(dashAttachVizag, "total-customers") === 1, "ATTACH Vizag dashboard must show 1 customer")
    assert(getKpiVal(dashAttachBobbili, "total-customers") === 1, "ATTACH Bobbili dashboard must show 1 customer")
    assert(getKpiVal(dashAttachVizag, "stamps-issued") === 2, "ATTACH Vizag must show 2 stamps (1 approval + 1 bill)")
    assert(getKpiVal(dashAttachBobbili, "stamps-issued") === 1, "ATTACH Bobbili must show 1 stamp (approval only)")
    console.log("  ✓ Independent ATTACH billing, badge progression, bill search, and dashboard location filtering verified")

    // 7. Verify authorized location query helper never leaks foreign locations
    const manharFilterTest = resolveAuthorizedLocationFilter(
      manharBiz.locations,
      "https://example.com/api/admin/dashboard?location=VIZAG"
    )
    assert(manharFilterTest.locationId === null, "MANHAR must ignore ATTACH location query param")
    const attachFilterTest = resolveAuthorizedLocationFilter(
      attachBiz.locations,
      "https://example.com/api/admin/dashboard?location=BOBBILI"
    )
    assert(attachFilterTest.locationId === ATTACH_BOBBILI_LOCATION_ID, "ATTACH must resolve BOBBILI filter")

    // 8. Independent Business Store Settings (modifying ATTACH never affects MANHAR)
    await storeRepository.upsertSettings({
      businessId: ATTACH_BUSINESS_ID,
      storeKey: "attach_flagship",
      storeTitle: `ATTACH Custom ${runId}`,
      silverBirthdayBenefitInr: 650,
    })
    const updatedAttach = await storeSettingsService.getStoreSettings(db, ATTACH_BUSINESS_ID)
    const afterManhar = await storeSettingsService.getStoreSettings(db, MANHAR_BUSINESS_ID)
    assert(updatedAttach.storeTitle === `ATTACH Custom ${runId}`, "ATTACH settings update must persist")
    assert(updatedAttach.silverBirthdayBenefitInr === 650, "ATTACH birthday config update must persist")
    assert(
      afterManhar.storeTitle === origManharSettings.storeTitle &&
        afterManhar.silverBirthdayBenefitInr === origManharSettings.silverBirthdayBenefitInr,
      "Changing ATTACH Store Settings must NOT affect MANHAR Store Settings"
    )
    console.log("  ✓ Independent business Store Settings verified (zero cross-business impact)")

    // 9. Cross-business deletion blocked
    const crossDelete = await customerDeletionService.permanentlyDeleteCustomer(
      manharCust.id,
      ATTACH_BUSINESS_ID
    )
    assert(crossDelete.deleted === false, "ATTACH Admin must be blocked from deleting MANHAR customer")
    console.log("  ✓ Cross-business deletion blocked")

    console.log("\n[multi-business:verify] ALL MULTI-BUSINESS CHECKS PASSED!\n")
  } finally {
    // Restore ATTACH settings & clean up all temporary test records
    await storeRepository
      .upsertSettings({
        businessId: ATTACH_BUSINESS_ID,
        storeKey: "attach_flagship",
        storeTitle: origAttachSettings.storeTitle,
        silverBirthdayBenefitInr: origAttachSettings.silverBirthdayBenefitInr,
      })
      .catch(() => {})

    if (createdBillIds.length > 0) {
      await db.delete(storeBills).where(inArray(storeBills.id, createdBillIds))
    }
    if (createdCustomerIds.length > 0) {
      await db
        .delete(campaignAudiences)
        .where(inArray(campaignAudiences.customerId, createdCustomerIds))
      await db
        .delete(storeBills)
        .where(inArray(storeBills.customerId, createdCustomerIds))
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
      await db
        .delete(notificationPreferences)
        .where(inArray(notificationPreferences.customerId, createdCustomerIds))
      await db
        .delete(membershipTierAssignments)
        .where(inArray(membershipTierAssignments.customerId, createdCustomerIds))
      await db
        .delete(stampTransactions)
        .where(inArray(stampTransactions.customerId, createdCustomerIds))
      await db
        .delete(loyaltyMemberships)
        .where(inArray(loyaltyMemberships.customerId, createdCustomerIds))
      await db
        .delete(customerProfiles)
        .where(inArray(customerProfiles.id, createdCustomerIds))
    }

    // Sanity check businesses & locations remain intact
    const bizCount = (await db.select().from(businesses)).length
    const locCount = (await db.select().from(businessLocations)).length
    console.log(
      `[multi-business:verify] Cleanup complete. Businesses: ${bizCount}, Locations: ${locCount}.`
    )
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[multi-business:verify] FAILED:", err)
    process.exit(1)
  })
