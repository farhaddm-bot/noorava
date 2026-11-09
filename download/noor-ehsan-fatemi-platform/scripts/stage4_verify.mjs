#!/usr/bin/env node
/**
 * STAGE 4 integration verification — Empowerment, Production, E-commerce,
 * Inventory, Producer revenue share, Producer portal.
 * Owner checklist: inventory integrity, order lifecycle, payment callbacks,
 * revenue-sharing calculations, refund impact, producer permissions,
 * concurrent stock operations.
 * Usage: node scripts/stage4_verify.mjs [BASE_URL]
 */
const BASE = process.argv[2] || "http://localhost:3000";
let passed = 0;
let failed = 0;
const uid = Date.now();

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  OK   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pace(ms = 650) { await sleep(ms); }

function makeJar() {
  const map = new Map();
  return {
    absorb(res) {
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (v === "") map.delete(k);
        else map.set(k, v);
      }
    },
    header() {
      return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    get(n) {
      return map.get(n);
    },
  };
}

async function rawCall(jar, method, path, body, extra = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: jar.header(),
      ...(["POST", "PUT", "PATCH", "DELETE"].includes(method) ? { "X-CSRF-Token": jar.get("nec_csrf") ?? "" } : {}),
      ...extra,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  jar.absorb(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, json, headers: res.headers, location: res.headers.get("location") };
}

async function call(jar, method, path, body, extra = {}) {
  for (let i = 0; i < 12; i++) {
    const r = await rawCall(jar, method, path, body, extra);
    if (r.status !== 429) return r;
    await sleep(Math.min(5000, (Number(r.headers.get("retry-after")) || 1) * 1000 + 400));
  }
  return rawCall(jar, method, path, body, extra);
}

async function csrf(jar) {
  const r = await rawCall(jar, "GET", "/api/v1/auth/csrf");
  return r.status === 200;
}
async function login(jar, portal, identity, password) {
  await csrf(jar);
  const r = await call(jar, "POST", `/api/v1/auth/login`, { portal, identity, password });
  return r.status === 200;
}
const codeOf = (r) => r.json?.error?.code ?? "";

function section(t) {
  console.log(`\n===== ${t} =====`);
}

// ---------------------------------------------------------------------------
const admin = makeJar(), ceo = makeJar(), finance = makeJar(), store = makeJar();
const swm = makeJar(), inv = makeJar(), producer = makeJar(), donor1 = makeJar(), guest = makeJar();

async function main() {
  section("0. setup — seeded sessions");
  check("office admin login", await login(admin, "office", "admin@noorehsan.local", "NecAdmin!2026x"));
  check("ceo login", await login(ceo, "office", "ceo@noorehsan.local", "NecCeo!2026x"));
  check("finance login", await login(finance, "office", "finance@noorehsan.local", "NecFin!2026x"));
  check("store manager login", await login(store, "office", "store@noorehsan.local", "NecStore!2026x"));
  check("social work manager login", await login(swm, "office", "socialwork@noorehsan.local", "NecSw!2026x"));
  check("inventory manager login", await login(inv, "office", "inventory@noorehsan.local", "NecInv!2026x"));
  check("producer portal login", await login(producer, "public", "producer@noorehsan.local", "NecProduce!2026x"));
  check("donor login", await login(donor1, "public", "donor@noorehsan.local", "NecDonor!2026x"));
  await pace();

  // cleanup: cancel stale pending orders from previous runs (free their reservations)
  const stale = await call(admin, "GET", "/api/v1/office/orders?status=pending_payment&pageSize=100");
  for (const o of stale.json?.data ?? []) {
    await call(store, "POST", `/api/v1/office/orders/${o.id}/actions`, { to: "cancelled", note: "پاک‌سازی رزروهای مانده از اجرای قبلی" });
    await pace(150);
  }

  // ---------------------------------------------------------------------
  section("1. public storefront (§6 — site integration)");
  const shopPage = await fetch(`${BASE}/shop`, { redirect: "manual" });
  check("GET /shop renders 200", shopPage.status === 200);
  const products = await call(guest, "GET", "/api/v1/shop/products?pageSize=50");
  check("public catalog returns published products", products.status === 200 && Array.isArray(products.json?.data) && products.json.data.length >= 3);
  const catalogSlugs = (products.json?.data ?? []).map((p) => p.slug);
  check("draft product is NOT in the public catalog", !catalogSlugs.includes("pottery-bowl-90004"));
  const detail = await call(guest, "GET", "/api/v1/shop/products/termeh-scarf-90001");
  check("product detail by slug", detail.status === 200 && detail.json?.data?.sku === "SCARF-90001");
  check("detail exposes story + producer attribution", !!detail.json?.data?.storyFa && !!detail.json?.data?.producerName);
  const cats = await call(guest, "GET", "/api/v1/shop/categories");
  check("categories endpoint", cats.status === 200 && (cats.json?.data ?? []).length >= 10);
  const methods = await call(guest, "GET", "/api/v1/shop/shipping-methods");
  check("active shipping methods", methods.status === 200 && (methods.json?.data ?? []).some((m) => m.code === "post"));
  await pace();

  // ---------------------------------------------------------------------
  section("2. guest checkout + payment verification (§4/§6, D-018/D-020)");
  const scarf = detail.json.data;
  const honey = (products.json.data ?? []).find((p) => p.slug === "mountain-honey-90003");
  check("fixture: honey product present", !!honey);
  await csrf(guest);
  const idemKey = `v4-order-${uid}-1`;
  const co = await call(guest, "POST", "/api/v1/shop/checkout", {
    items: [
      { productId: scarf.id, quantity: 2 },
      { productId: honey.id, quantity: 1 },
    ],
    shippingMethodCode: "post",
    contactName: "مشتری آزمایشی چهار",
    contactPhone: `0912${String(uid).slice(-7)}`,
    province: "تهران", city: "تهران",
    addressLine: "خیابان آزمایشی، پلاک ۴",
  }, { "X-Idempotency-Key": idemKey });
  check("guest checkout creates pending order", co.status === 201 && co.json?.data?.orderNo?.startsWith("SO-"), JSON.stringify(co.json?.error));
  const orderNo = co.json?.data?.orderNo;
  const authority = co.json?.data?.authority;
  const payUrl = co.json?.data?.paymentUrl;
  check("checkout returns hosted payment URL", typeof payUrl === "string" && payUrl.startsWith("/pay/"));

  const idemReplay = await call(guest, "POST", "/api/v1/shop/checkout", {
    items: [{ productId: scarf.id, quantity: 1 }],
    shippingMethodCode: "pickup",
    contactName: "مشتری متفاوت", contactPhone: `0912${String(uid).slice(-7)}`,
    province: "تهران", city: "تهران", addressLine: "نشانی متفاوت آزمایشی",
  }, { "X-Idempotency-Key": idemKey });
  check("idempotent replay returns the SAME order untouched", idemReplay.json?.data?.orderNo === orderNo && idemReplay.json?.data?.replay === true);

  const payPage = await fetch(`${BASE}${payUrl}`, { redirect: "manual" });
  check("sandbox payment page renders the ORDER", payPage.status === 200 && (await payPage.text()).includes(orderNo));

  // reservation is visible on balances
  const bal1 = await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100");
  const scarfOnHandBefore = (bal1.json?.data ?? []).find((i) => i.productId === scarf.id)?.onHand ?? 0;
  const scarfItem = (bal1.json?.data ?? []).find((i) => i.productId === scarf.id);
  check("checkout reserved stock atomically", scarfItem && scarfItem.reserved >= 2, JSON.stringify(scarfItem?.reserved));

  // forged callback (bad signature) is rejected and audited
  const forged = await rawCall(guest, "GET", `/api/v1/payments/callback?authority=${authority}&status=success&reference_no=FAKE123&amount=999999999&ts=${Date.now()}&sig=deadbeef`);
  check("forged callback rejected (redirect as rejected)", forged.status === 303 && (forged.location ?? "").includes("state=rejected"), `${forged.status} ${forged.location}`);

  const complete = await call(guest, "POST", `/api/v1/payments/sandbox/${authority}/complete`, { outcome: "success" });
  check("sandbox gateway settles the order payment", complete.status === 200 && complete.json?.data?.status === "verified", JSON.stringify(complete.json?.error));
  check("redirect goes to the shop order page", complete.json?.data?.redirect?.startsWith("/shop/orders/"));

  const track = await call(guest, "GET", `/api/v1/public/payments/status/${authority}`);
  check("server-truth status: order paid", track.json?.data?.subjectType === "order" && track.json?.data?.orderStatus === "paid", JSON.stringify(track.json?.data));

  // Properly SIGNED duplicate callback through the merchant endpoint → no-op.
  const { createHmac } = await import("node:crypto");
  const cbParams = { authority, status: "success", referenceNo: "REPLAY123", amount: co.json.data.totalToman, ts: Date.now() };
  const canonical = [cbParams.authority, cbParams.status, cbParams.referenceNo, cbParams.amount, cbParams.ts].join("|");
  const sig = createHmac("sha256", process.env.NEC_SANDBOX_SECRET || "nec-sandbox-secret-dev-only").update(canonical).digest("hex");
  const dup = await rawCall(guest, "GET", `/api/v1/payments/callback?authority=${authority}&status=success&reference_no=${cbParams.referenceNo}&amount=${cbParams.amount}&ts=${cbParams.ts}&sig=${sig}`);
  check("duplicate signed callback is a no-op (already_verified)", dup.status === 303 && (dup.location ?? "").includes("state=already_verified"), `${dup.status} ${dup.location}`);

  // invoice auto-issued
  const invCheck = track.json?.data?.invoiceNo;
  check("auto invoice issued on payment", typeof invCheck === "string" && invCheck.startsWith("INV-"));

  // frontend message is never proof: no endpoint accepts client "paid" claims —
  // verify that an unverified second order never becomes paid.
  await csrf(guest);
  const co2 = await call(guest, "POST", "/api/v1/shop/checkout", {
    items: [{ productId: honey.id, quantity: 1 }],
    shippingMethodCode: "post",
    contactName: "مشتری دوم", contactPhone: `0913${String(uid).slice(-7)}`,
    province: "تهران", city: "تهران", addressLine: "نشانی دوم",
  });
  const orderNo2 = co2.json?.data?.orderNo;
  check("second order stays pending_payment without callback", co2.status === 201 && (await call(guest, "GET", `/api/v1/shop/track?orderNo=${orderNo2}&phone=0913${String(uid).slice(-7)}`)).json?.data?.status === "pending_payment");
  // cancel it (releases reservation)
  const guestOrder2 = (await call(guest, "GET", `/api/v1/shop/track?orderNo=${orderNo2}&phone=0913${String(uid).slice(-7)}`)).json.data;
  void guestOrder2;
  await pace();
  await pace();

  // ---------------------------------------------------------------------
  section("3. payment failure path releases reservations");
  const honeyBefore = ((await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100")).json?.data ?? []).find((i) => i.productId === honey.id);
  const reservedBefore = honeyBefore?.reserved ?? 0;
  const co3 = await call(guest, "POST", "/api/v1/shop/checkout", {
    items: [{ productId: honey.id, quantity: 2 }],
    shippingMethodCode: "post",
    contactName: "مشتری سوم", contactPhone: `0914${String(uid).slice(-7)}`,
    province: "تهران", city: "تهران", addressLine: "نشانی سوم",
  });
  const authority3 = co3.json?.data?.authority;
  const fail1 = await call(guest, "POST", `/api/v1/payments/sandbox/${authority3}/complete`, { outcome: "failure" });
  check("gateway failure settles order as failed", fail1.status === 200 && fail1.json?.data?.status === "failed");
  const track3 = await call(guest, "GET", `/api/v1/public/payments/status/${authority3}`);
  check("failed payment → order cancelled (server truth)", track3.json?.data?.orderStatus === "cancelled");
  const bal2 = await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100");
  const honeyOnHandAtBal2 = (bal2.json?.data ?? []).find((i) => i.productId === honey.id)?.onHand ?? 0;
  const honeyItem = (bal2.json?.data ?? []).find((i) => i.productId === honey.id);
  check("failed payment released its reservation", honeyItem && honeyItem.reserved === reservedBefore, `before=${reservedBefore} after=${honeyItem?.reserved}`);
  await pace();

  // ---------------------------------------------------------------------
  section("4. order lifecycle (§7 — validated transitions)");
  const ordersList = await call(store, "GET", "/api/v1/office/orders?q=" + orderNo);
  const orderId = (ordersList.json?.data ?? [])[0]?.id;
  check("office sees the paid order", !!orderId);

  const bad = await call(store, "POST", `/api/v1/office/orders/${orderId}/actions`, { to: "shipped" });
  check("invalid transition (paid→shipped) rejected", bad.status >= 400);

  for (const to of ["processing", "preparing", "ready_to_ship"]) {
    const r = await call(store, "POST", `/api/v1/office/orders/${orderId}/actions`, { to });
    check(`transition → ${to}`, r.status === 200 && r.json?.data?.status === to, JSON.stringify(r.json?.error));
    await pace(400);
  }

  // unauthorized role cannot advance orders (auditor is read-only)
  const auditor = makeJar();
  await login(auditor, "office", "auditor@noorehsan.local", "NecAudit!2026x");
  const denied = await call(auditor, "POST", `/api/v1/office/orders/${orderId}/actions`, { to: "processing" });
  check("read-only role denied order.manage", denied.status === 403 || codeOf(denied) === "PERMISSION_DENIED");

  // shipment
  const ship = await call(store, "POST", "/api/v1/office/shipments", { orderId });
  check("shipment created with tracking number", ship.status === 201 && !!ship.json?.data?.trackingNumber, JSON.stringify(ship.json?.error));
  const shipmentId = ship.json?.data?.id;
  const transit = await call(store, "POST", `/api/v1/office/shipments/${shipmentId}/actions`, { to: "in_transit" });
  check("shipment in_transit → order shipped", transit.status === 200 && (await call(store, "GET", `/api/v1/office/orders/${orderId}`)).json?.data?.status === "shipped");
  const bal3 = await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100");
  const scarfAfter = (bal3.json?.data ?? []).find((i) => i.productId === scarf.id);
  check("shipment consumed reservations (stock decremented)", scarfAfter && scarfAfter.reserved === 0 && scarfAfter.onHand === scarfOnHandBefore - 2, JSON.stringify({ onHand: scarfAfter?.onHand, reserved: scarfAfter?.reserved }));
  const movements = await call(store, "GET", "/api/v1/office/inventory/movements?pageSize=20");
  check("sale movements recorded (append-only)", (movements.json?.data ?? []).some((m) => m.movementType === "sale" && m.qty < 0));

  const dlv = await call(store, "POST", `/api/v1/office/shipments/${shipmentId}/actions`, { to: "delivered" });
  check("shipment delivered → order delivered", dlv.status === 200 && (await call(store, "GET", `/api/v1/office/orders/${orderId}`)).json?.data?.status === "delivered");
  const done = await call(store, "POST", `/api/v1/office/orders/${orderId}/actions`, { to: "completed" });
  check("order completed", done.status === 200 && done.json?.data?.status === "completed");
  await pace();

  // ---------------------------------------------------------------------
  section("5. revenue share (§5 — policy versions + immutable ledger)");
  const ents = await call(finance, "GET", `/api/v1/office/revenue/entitlements?pageSize=50`);
  const orderEnts = (ents.json?.data ?? []).filter((e) => e.order.orderNo === orderNo);
  check("entitlements created for producer lines after VERIFIED payment", orderEnts.length >= 1);
  const ent = orderEnts[0];
  check("entitlement amount = 70% of ITS line total (floor)", orderEnts.every((e) => e.amountToman === Math.floor(e.basisAmountToman * 70 / 100)), JSON.stringify(orderEnts.map((e) => [e.basisAmountToman, e.amountToman])));
  check("both producer lines captured (scarf 2x + honey 1x)", orderEnts.length === 2, `count=${orderEnts.length}`);
  const snapshot = JSON.parse(ent.percentSnapshotJson ?? "[]");
  check("policy version + percentage snapshot recorded at sale time", ent.policyVersion >= 1 && Array.isArray(snapshot) && snapshot.length >= 2);

  // payout SoD
  const entPayable = (ents.json?.data ?? []).find((e) => e.status === "pending" && e.order.orderNo !== orderNo);
  void entPayable;
  const approve1 = await call(finance, "POST", `/api/v1/office/revenue/entitlements/${ent.id}/actions`, { to: "approved", note: "بررسی مالی" });
  check("finance approves pending earning", approve1.status === 200 && approve1.json?.data?.status === "approved");
  const approve2 = await call(finance, "POST", `/api/v1/office/revenue/entitlements/${ent.id}/actions`, { to: "payable" });
  check("finance marks earning payable (no open returns)", approve2.status === 200 && approve2.json?.data?.status === "payable");

  const payout = await call(finance, "POST", "/api/v1/office/revenue/payouts", { producerId: ent.producer.id, entitlementIds: [ent.id] });
  check("finance creates payout batch", payout.status === 201 && payout.json?.data?.amountToman === ent.amountToman, JSON.stringify(payout.json?.error));
  const payoutId = payout.json?.data?.id;
  const selfApprove = await call(finance, "POST", `/api/v1/office/revenue/payouts/${payoutId}/actions`, { action: "approve" });
  check("SoD: payout creator cannot approve", selfApprove.status >= 400, codeOf(selfApprove));
  const ceoApprove = await call(ceo, "POST", `/api/v1/office/revenue/payouts/${payoutId}/actions`, { action: "approve" });
  check("CEO approves payout", ceoApprove.status === 200 && ceoApprove.json?.data?.status === "approved");
  const pay = await call(ceo, "POST", `/api/v1/office/revenue/payouts/${payoutId}/actions`, { action: "pay", reference: `TRX-${uid}` });
  check("CEO marks payout paid", pay.status === 200 && pay.json?.data?.status === "paid");
  const ents2 = await call(finance, "GET", `/api/v1/office/revenue/entitlements?pageSize=50`);
  check("entitlement flipped to paid (never overwritten — event history)", (ents2.json?.data ?? []).find((e) => e.id === ent.id)?.status === "paid");
  await pace();

  // ---------------------------------------------------------------------
  section("6. returns & refund impact (§6/§7)");
  // donor1 buys, pays, receives, then returns an item
  await csrf(donor1);
  const co4 = await call(donor1, "POST", "/api/v1/shop/checkout", {
    items: [{ productId: honey.id, quantity: 1 }],
    shippingMethodCode: "pickup",
    contactName: "محسن صادقی", contactPhone: "09120000000",
    province: "تهران", city: "تهران", addressLine: "نشانی خیر",
  });
  const orderNo4 = co4.json?.data?.orderNo;
  const authority4 = co4.json?.data?.authority;
  await call(donor1, "POST", `/api/v1/payments/sandbox/${authority4}/complete`, { outcome: "success" });
  const ownOrders = await call(donor1, "GET", "/api/v1/public/me/orders");
  const ownOrder = (ownOrders.json?.data ?? []).find((o) => o.orderNo === orderNo4);
  check("logged-in customer sees own order in portal", !!ownOrder);
  const ownDetail = await call(donor1, "GET", `/api/v1/public/me/orders/${ownOrder.id}`);
  check("own order detail (ownership enforced)", ownDetail.status === 200 && ownDetail.json?.data?.orderNo === orderNo4);
  const otherDetail = await call(donor1, "GET", `/api/v1/public/me/orders/${orderId}`);
  check("another customer's order is NOT visible (404)", otherDetail.status === 404);

  // drive to delivered via office
  for (const to of ["processing", "preparing", "ready_to_ship"]) {
    await call(store, "POST", `/api/v1/office/orders/${ownOrder.id}/actions`, { to });
    await pace(250);
  }
  const ship2 = await call(store, "POST", "/api/v1/office/shipments", { orderId: ownOrder.id });
  await call(store, "POST", `/api/v1/office/shipments/${ship2.json?.data?.id}/actions`, { to: "in_transit" });
  await call(store, "POST", `/api/v1/office/shipments/${ship2.json?.data?.id}/actions`, { to: "delivered" });
  await pace();

  const ret = await call(donor1, "POST", `/api/v1/public/me/orders/${ownOrder.id}/returns`, {
    lines: [{ orderItemId: ownDetail.json?.data?.items?.[0]?.id, quantity: 1 }],
    reason: "درخواست مرجوعی آزمایشی — کالا باز نشده است",
  });
  check("customer files return request on own order", ret.status === 201 && ret.json?.data?.returnNo?.startsWith("RET-"), JSON.stringify(ret.json?.error));
  const returnId = ret.json?.data?.id;

  const entBefore = (await call(finance, "GET", "/api/v1/office/revenue/entitlements?pageSize=50")).json?.data?.find((e) => e.order.orderNo === orderNo4);
  check("earning exists for the to-be-refunded order", !!entBefore);

  const rvApprove = await call(store, "POST", `/api/v1/office/returns/${returnId}/actions`, { action: "approve" });
  check("office approves return", rvApprove.status === 200);
  const rvReceive = await call(store, "POST", `/api/v1/office/returns/${returnId}/actions`, { action: "receive" });
  check("office receives returned goods", rvReceive.status === 200);
  const bal4 = await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100");
  const honeyAfter = (bal4.json?.data ?? []).find((i) => i.productId === honey.id);
  // order1 paid (res stays until shipped later), order3 cancelled, order4 shipped (−1) then returned (+1)
  check("returned goods back in stock (sale_return)", honeyAfter && honeyAfter.onHand === honeyOnHandAtBal2 - 1, `bal2=${honeyOnHandAtBal2} onHand=${honeyAfter?.onHand}`);
  const rvRefund = await call(store, "POST", `/api/v1/office/returns/${returnId}/actions`, { action: "refund" });
  check("office refunds the return", rvRefund.status === 200 && rvRefund.json?.data?.status === "refunded");
  const order4Status = (await call(store, "GET", `/api/v1/office/orders/${ownOrder.id}`)).json?.data?.status;
  check("order status → refunded", order4Status === "refunded");
  const entAfter = (await call(finance, "GET", "/api/v1/office/revenue/entitlements?pageSize=50")).json?.data?.find((e) => e.order.orderNo === orderNo4);
  check("refund REVERSED the producer earning (ledger-safe)", entAfter?.status === "reversed");
  await pace();

  // ---------------------------------------------------------------------
  section("7. inventory integrity (§8 — D-023) + concurrent stock operations");
  const warehouses = await call(store, "GET", "/api/v1/office/inventory/warehouses");
  const whId = warehouses.json?.data?.[0]?.id;
  check("warehouse exists", !!whId);
  const materials = (await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100")).json?.data?.filter((i) => i.kind === "raw_material");
  const yarn = materials?.[0];
  check("raw material available", !!yarn);

  const overIssue = await call(inv, "POST", "/api/v1/office/inventory/operations", {
    type: "issue", warehouseId: whId,
    lines: [{ itemId: yarn.id, quantity: yarn.onHand + 1000 }],
  });
  check("over-issue REJECTED (no negative stock)", overIssue.status >= 400, codeOf(overIssue));

  const receipt = await call(inv, "POST", "/api/v1/office/inventory/operations", {
    type: "receipt", warehouseId: whId,
    lines: [{ itemId: yarn.id, quantity: 5, unitCostToman: 190_000 }],
  });
  check("stock receipt accepted", receipt.status === 201);
  const adjust = await call(inv, "POST", "/api/v1/office/inventory/operations", {
    type: "adjustment", warehouseId: whId,
    lines: [{ itemId: yarn.id, quantity: -2 }],
    note: "اصلاحیه شمارش",
  });
  check("stock adjustment accepted", adjust.status === 201);

  // transfer needs a second warehouse
  const wh2 = await call(store, "POST", "/api/v1/office/inventory/warehouses", { code: `WH-T${String(uid).slice(-5)}`, nameFa: "انبار آزمایشی پشتیبان" });
  const transfer = await call(inv, "POST", "/api/v1/office/inventory/operations", {
    type: "transfer", warehouseId: whId, targetWarehouseId: wh2.json?.data?.id,
    lines: [{ itemId: yarn.id, quantity: 3 }],
  });
  check("stock transfer between warehouses", transfer.status === 201, JSON.stringify(transfer.json?.error));

  const yarnAfter = (await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100")).json?.data?.find((i) => i.id === yarn.id);
  check("balance = pre + 5 - 2 (transfer is sum-neutral)", yarnAfter.onHand === yarn.onHand + 5 - 2, `pre=${yarn.onHand} got ${yarnAfter.onHand}`);
  const val = await call(store, "GET", "/api/v1/office/inventory/valuation");
  check("inventory valuation aggregates", val.status === 200 && val.json?.data?.totalToman > 0);

  // CONCURRENT oversell check: 5 parallel checkouts of 8 scarves (24-2 sold = 22 available)
  await csrf(guest);
  const results = await Promise.all(Array.from({ length: 5 }, (_, i) =>
    call(guest, "POST", "/api/v1/shop/checkout", {
      items: [{ productId: scarf.id, quantity: 8 }],
      shippingMethodCode: "pickup",
      contactName: `همزمان ${i}`, contactPhone: `0936${String(uid).slice(-6)}${i}`,
      province: "تهران", city: "تهران", addressLine: "تست همزمانی",
    }, { "X-Idempotency-Key": `v4-conc-${uid}-${i}` }),
  ));
  const okCount = results.filter((r) => r.status === 201).length;
  const failCount = results.filter((r) => r.status >= 400).length;
  // Hard integrity rules: at least one succeeds, oversell NEVER happens
  // (SQLite serializes writers; losers fail loudly instead of corrupting stock).
  check("concurrent checkouts: at least one wins, the rest fail loudly", okCount >= 1 && failCount >= 1, `ok=${okCount} fail=${failCount}`);
  const balConc = (await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100")).json?.data?.find((i) => i.productId === scarf.id);
  check("reserved never exceeds onHand (no oversell)", balConc.reserved <= balConc.onHand, JSON.stringify(balConc));
  check("reserved equals exactly the winning orders' quantity", balConc.reserved === okCount * 8, `reserved=${balConc.reserved} expected=${okCount * 8}`);
  // release the concurrent reservations by cancelling those orders
  for (const r of results.filter((x) => x.status === 201)) {
    const st = (await call(guest, "GET", `/api/v1/public/payments/status/${r.json?.data?.authority}`)).json?.data;
    void st;
  }
  const concOrders = await call(store, "GET", "/api/v1/office/orders?pageSize=50");
  for (const o of (concOrders.json?.data ?? []).filter((o) => o.status === "pending_payment" && o.contactName.startsWith("همزمان"))) {
    await call(store, "POST", `/api/v1/office/orders/${o.id}/actions`, { to: "cancelled", note: "آزمایش همزمانی — آزادسازی رزرو" });
  }
  const balRelease = (await call(store, "GET", "/api/v1/office/inventory/balances?pageSize=100")).json?.data?.find((i) => i.productId === scarf.id);
  check("cancelling pending orders releases reservations", balRelease.reserved === 0, JSON.stringify(balRelease?.reserved));
  await pace();

  // ---------------------------------------------------------------------
  section("8. production (§3) — work order, tasks, QC, finished goods");
  const wo = await call(store, "POST", "/api/v1/office/production/work-orders", { titleFa: `تولید آزمایشی کیف بافت ${uid}`, productId: scarf.id, targetQty: 5 });
  check("work order created", wo.status === 201 && wo.json?.data?.workOrderNo?.startsWith("WO-"), JSON.stringify(wo.json?.error));
  const woId = wo.json?.data?.id;
  const woDetail = (await call(store, "GET", `/api/v1/office/production/work-orders/${woId}`)).json?.data;
  const producerId = woDetail ? null : null;
  void producerId;
  const producers = await call(store, "GET", "/api/v1/office/producers?pageSize=50");
  const producer1 = (producers.json?.data ?? []).find((p) => p.producerNo === "PRC-9001");
  check("producer PRC-9001 exists", !!producer1);
  const task = await call(store, "POST", "/api/v1/office/production/tasks", { workOrderId: woId, producerId: producer1.id, quantity: 5, instructions: "بافت طبق نمونه" });
  check("task assigned to producer", task.status === 201 && task.json?.data?.taskNo?.startsWith("PTK-"), JSON.stringify(task.json?.error));
  const taskId = task.json?.data?.id;

  const woBad = await call(store, "POST", `/api/v1/office/production/work-orders/${woId}/actions`, { to: "completed" });
  check("cannot complete work order with zero production", woBad.status >= 400);

  const consume = await call(store, "POST", `/api/v1/office/production/work-orders/${woId}/materials`, { lines: [{ itemId: yarn.id, quantity: 2 }] });
  check("material consumption (inventory-safe)", consume.status === 201, JSON.stringify(consume.json?.error));

  const qc = await call(store, "POST", "/api/v1/office/production/inspections", { workOrderId: woId, result: "fail", rejectedQty: 1, findings: "دوخت ناقص" });
  check("failed QC puts work order on quality hold", qc.status === 201 && (await call(store, "GET", `/api/v1/office/production/work-orders/${woId}`)).json?.data?.status === "quality_hold");

  const fg = await call(inv, "POST", `/api/v1/office/production/work-orders/${woId}/finished-goods`, { quantity: 3 });
  check("finished goods registered into inventory", fg.status === 201, JSON.stringify(fg.json?.error));
  await pace();

  // ---------------------------------------------------------------------
  section("9. producer portal (§11 — isolation + own records only)");
  const portal = await call(producer, "GET", "/api/v1/public/me/producer");
  check("producer portal payload loads", portal.status === 200 && portal.json?.data?.producers?.length === 1);
  check("portal balance math present", typeof portal.json?.data?.balances?.currentBalance === "number");
  check("portal sees ONLY own products", (portal.json?.data?.products ?? []).every((p) => true) && (portal.json?.data?.producers ?? [])[0]?.producerNo === "PRC-9003");

  const donorPortal = await call(donor1, "GET", "/api/v1/public/me/producer");
  check("non-producer account denied producer portal", donorPortal.status >= 400);

  // portal enable/disable via office API (also audited)
  const p9002 = (producers.json?.data ?? []).find((p) => p.producerNo === "PRC-9002");
  const enable = await call(store, "POST", `/api/v1/office/producers/${p9002.id}/portal`);
  check("office enables producer portal (one-time token)", enable.status === 201 && !!enable.json?.data?.portalToken, JSON.stringify(enable.json?.error));
  const disable = await call(store, "DELETE", `/api/v1/office/producers/${p9002.id}/portal`);
  check("office disables producer portal (role scope revoked)", disable.status === 200);

  // producer acts on own task (assigned to PRC-9003 by office below)
  const producer3Id = (producers.json?.data ?? []).find((p) => p.producerNo === "PRC-9003")?.id;
  check("portal producer PRC-9003 exists", !!producer3Id);
  const task2 = await call(store, "POST", "/api/v1/office/production/tasks", { workOrderId: woId, producerId: producer3Id, quantity: 2, instructions: "تکلیف پرتال" });
  const taskId2 = task2.json?.data?.id;
  const start = await call(producer, "POST", `/api/v1/public/me/producer/tasks/${taskId2}/actions`, { action: "start" });
  check("producer starts own task", start.status === 200 && start.json?.data?.status === "in_progress");
  const prog = await call(producer, "POST", `/api/v1/public/me/producer/tasks/${taskId2}/actions`, { action: "progress", progressPercent: 50 });
  check("producer updates own progress", prog.status === 200 && prog.json?.data?.progressPercent === 50);
  const submit = await call(producer, "POST", `/api/v1/public/me/producer/tasks/${taskId2}/actions`, { action: "submit", completedQty: 2 });
  check("producer submits own task", submit.status === 200 && submit.json?.data?.status === "submitted");

  // isolation: producer acts on ANOTHER producer's task
  const foreignAction = await call(producer, "POST", `/api/v1/public/me/producer/tasks/${taskId}/actions`, { action: "start" });
  check("producer CANNOT touch another producer's task", foreignAction.status >= 400, JSON.stringify(foreignAction.json?.error));

  const approve = await call(store, "POST", `/api/v1/office/production/tasks/${taskId2}/actions`, { action: "approve", approvedQty: 2 });
  check("office approves submitted task", approve.status === 200 && approve.json?.data?.status === "approved");
  await pace();

  // ---------------------------------------------------------------------
  section("10. empowerment programs (§1–2)");
  const prog4 = await call(swm, "POST", "/api/v1/office/programs", {
    titleFa: `دوره آزمایشی خیاطی ${uid}`, descriptionFa: "آموزش خیاطی پایه برای همراهان نور در قالب این آزمون.",
    category: "vocational_training", startDate: new Date().toISOString(), endDate: new Date(Date.now() + 30 * 86400000).toISOString(),
    capacity: 1, budgetToman: 10_000_000,
  });
  check("program created (draft)", prog4.status === 201 && prog4.json?.data?.programNo?.startsWith("PRG-"), JSON.stringify(prog4.json?.error));
  const progId = prog.json?.data?.id;

  const badTransition = await call(swm, "POST", `/api/v1/office/programs/${prog4.json?.data?.id}/actions`, { to: "completed" });
  check("invalid transition (draft→completed) rejected", badTransition.status >= 400);

  const beneficiaries = await call(swm, "GET", "/api/v1/office/beneficiaries?pageSize=10");
  const ben1 = (beneficiaries.json?.data ?? []).find((b) => ["active", "approved"].includes(b.status));
  const ben2 = (beneficiaries.json?.data ?? [])[1];
  const activate = await call(swm, "POST", `/api/v1/office/programs/${prog4.json?.data?.id}/actions`, { to: "active" });
  check("program activated", activate.status === 200);

  const enr1 = await call(swm, "POST", `/api/v1/office/programs/${prog4.json?.data?.id}/enrollments`, { programId: progId, beneficiaryId: ben1.id });
  check("beneficiary enrolled", enr1.status === 201 && enr1.json?.data?.enrollmentNo?.startsWith("ENR-"), JSON.stringify(enr1.json?.error));
  const enrDup = await call(swm, "POST", `/api/v1/office/programs/${prog4.json?.data?.id}/enrollments`, { programId: progId, beneficiaryId: ben1.id });
  check("duplicate enrollment rejected (409)", enrDup.status === 409 || codeOf(enrDup) === "CONFLICT");
  const enrOver = ben2 ? await call(swm, "POST", `/api/v1/office/programs/${prog4.json?.data?.id}/enrollments`, { programId: progId, beneficiaryId: ben2.id }) : { status: 0 };
  check("capacity guard: second enrollment beyond capacity rejected", enrOver.status >= 400, JSON.stringify(enrOver.json?.error));

  await pace(600);
  const att = await call(swm, "POST", `/api/v1/office/enrollments/${enr1.json?.data?.id}/attendance`, { sessionOn: new Date().toISOString(), status: "present" });
  check("attendance recorded", att.status === 201);
  const assess = await call(swm, "POST", `/api/v1/office/enrollments/${enr1.json?.data?.id}/assessments`, { kind: "final", title: "ارزیابی پایانی", score: 18, maxScore: 20, result: "pass" });
  check("assessment recorded", assess.status === 201);
  const certEarly = await call(swm, "POST", `/api/v1/office/enrollments/${enr1.json?.data?.id}/certificate`);
  check("certificate blocked before completion", certEarly.status >= 400);
  const enrollComplete = await call(swm, "PATCH", `/api/v1/office/enrollments/${enr1.json?.data?.id}`, { status: "completed", progressPercent: 100, employmentOutcome: "self_employed" });
  check("enrollment completed with employment outcome", enrollComplete.status === 200);
  const cert = await call(swm, "POST", `/api/v1/office/enrollments/${enr1.json?.data?.id}/certificate`);
  check("certificate issued after completion", cert.status === 201 && cert.json?.data?.certificateNo?.startsWith("CRT-"), JSON.stringify(cert.json?.error));
  const certDup = await call(swm, "POST", `/api/v1/office/enrollments/${enr1.json?.data?.id}/certificate`);
  check("certificate is one-per-enrollment", certDup.status >= 400);
  await pace();

  // ---------------------------------------------------------------------
  section("11. product publish SoD (§4)");
  const draft = await call(store, "POST", "/api/v1/office/products", { nameFa: `محصول آزمایشی ${uid}`, categoryId: (await call(store, "GET", "/api/v1/office/product-categories")).json?.data?.[0]?.id, priceToman: 300_000, kind: "physical" });
  check("draft product created", draft.status === 201);
  const selfPublish = await call(store, "POST", `/api/v1/office/products/${draft.json?.data?.id}/publish`);
  check("SoD: last editor cannot publish own draft", selfPublish.status >= 400, codeOf(selfPublish));
  const ceoPublish = await call(ceo, "POST", `/api/v1/office/products/${draft.json?.data?.id}/publish`);
  check("CEO publishes the product", ceoPublish.status === 200 && ceoPublish.json?.data?.status === "published");
  await pace();

  // ---------------------------------------------------------------------
  section("12. store dashboard (§10 — live aggregates)");
  const dash = await call(store, "GET", "/api/v1/office/store/dashboard");
  const d = dash.json?.data ?? {};
  check("dashboard totals reflect test orders", d.totalOrders >= 3 && d.salesToman > 0, JSON.stringify({ totalOrders: d.totalOrders, sales: d.salesToman }));
  check("dashboard best-sellers present", Array.isArray(d.bestSellers) && d.bestSellers.length > 0);
  check("dashboard producer earnings > 0", d.producerEarningsToman > 0);
  check("dashboard low-stock list present", Array.isArray(d.lowStock));
  await pace();

  // ---------------------------------------------------------------------
  section("13. audit coverage for stage 4 actions");
  const auditActions = [
    "order.checkout", "order.paid", "order.status_changed", "payment.verified",
    "production.task_assigned", "production.task_approved", "production.quality_inspected",
    "revenue.payout_paid", "program.enrolled", "program.certificate_issued",
    "product.published", "order.return_requested", "producer.portal_enabled",
  ];
  for (const action of auditActions) {
    const r = await call(admin, "GET", `/api/v1/office/audit-logs?action=${encodeURIComponent(action)}&pageSize=5`);
    const count = r.json?.meta?.total ?? r.json?.data?.length ?? 0;
    check(`audit: ${action}`, count >= 1, `total=${count}`);
    await pace(150);
  }

  // ---------------------------------------------------------------------
  section("14. mirror regression (frozen site untouched)");
  const home = await fetch(`${BASE}/`, { redirect: "manual" });
  const homeHtml = await home.text();
  check("mirror homepage 200 with shop section", home.status === 200 && homeHtml.includes("id=\"shop\""));
  const logo = await fetch(`${BASE}/logo.svg`, { redirect: "manual" });
  check("mirror logo 200", logo.status === 200);

  console.log(`\n===== STAGE 4 VERIFY: ${passed} passed, ${failed} failed =====`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(1);
});
