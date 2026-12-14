# QuickCut – Multiple-Service Booking Architecture

**Shared Calculator:** [salon.ts](file:///d:/my-first-website/hair cut app/packages/shared/src/utils/salon.ts) (`calculateMultiServiceSummary`)  
**Customer UI:** [ShopServicesSection.tsx](file:///d:/my-first-website/hair cut app/apps/customer/src/components/ShopDetail/ShopServicesSection.tsx), [JoinQueueFooter.tsx](file:///d:/my-first-website/hair cut app/apps/customer/src/components/ShopDetail/JoinQueueFooter.tsx), [ShopDetailModal.tsx](file:///d:/my-first-website/hair cut app/apps/customer/src/components/ShopDetailModal.tsx)  
**Staff Execution:** [QueueItemCard.tsx](file:///d:/my-first-website/hair cut app/apps/staff/src/components/QueueItemCard.tsx), [staffQueueService.ts](file:///d:/my-first-website/hair cut app/apps/staff/src/services/staffQueueService.ts)

---

## 1. Core Invariants

- **Single Ticket & Single Fee:** Selecting 1, 2, 3, or 4+ services creates strictly **one** queue entry (`queue_entries`) or appointment (`appointments`) and charges **one** customer convenience fee (`₹5` default in paid mode, `₹0` in Super Admin zero-fee testing mode).
- **No Owner Commission:** Owner haircut/beauty service revenue remains `100%` of `final_service_price_paise` (`calculateOwnerCommission` returns `0`).
- **Price & Duration Snapshot:** Every selected service writes an immutable snapshot row into `queue_entry_services` (`service_name_snapshot`, `price_snapshot_paise`, `duration_snapshot_minutes`, `sequence_number`). Future price updates in Owner settings never alter past revenue.

---

## 2. Live Queue Compatibility vs. Appointment-Only Services

- Long or private-room services (e.g., `Bridal Makeup`, `Bridal Package`, `Keratin Treatment`, `Hair Smoothing`, `Nail Extensions`) have `supports_live_queue = false` and `supports_appointments = true`.
- When a customer adds an appointment-required service to their cart, `calculateMultiServiceSummary` marks `allSupportLiveQueue = false`, guiding the booking footer directly to the **Book Appointment** slot selector rather than the walk-in live queue.

---

## 3. Sequential Staff Execution & Transfers

- Inside the Staff App (`apps/staff`), each multi-service booking expands cleanly into sequential stage rows (`pending` -> `in_service` -> `completed`).
- A stylist finishing stage 1 (e.g., Hair Wash) can mark stage 1 complete or transfer stage 2 to another qualified stylist in the same salon via `update_booking_service_stage` without duplicating queue numbers or fees.
