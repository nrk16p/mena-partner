import { describe, it, expect, vi } from "vitest"

// lib/deal-cron นำเข้า "server-only" + mongo ได้ตอนรันจริง — เทสต์สนใจเฉพาะ logic ตัดสินใจ
vi.mock("server-only", () => ({}))

const { dealDailyActions } = await import("@/lib/deal-cron")

const NOW = new Date("2026-09-24T03:00:00Z")
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString()

describe("งานรายวันของไปป์ไลน์", () => {
  it("พักติดตามและเลยวันนัดแล้ว → ต้องเตือน", () => {
    expect(dealDailyActions({ stage: "ON_HOLD", nextFollowUpDate: "2026-09-20", lastActivityAt: daysAgo(3) }, NOW).followUpDue).toBe(true)
    expect(dealDailyActions({ stage: "ON_HOLD", nextFollowUpDate: "2026-10-20", lastActivityAt: daysAgo(3) }, NOW).followUpDue).toBe(false)
  })

  it("เงียบครบ 30 วัน → ปิดอัตโนมัติ · 29 วันยังไม่ปิด", () => {
    expect(dealDailyActions({ stage: "QUOTED", lastActivityAt: daysAgo(30) }, NOW).autoClose).toBe(true)
    expect(dealDailyActions({ stage: "QUOTED", lastActivityAt: daysAgo(29) }, NOW).autoClose).toBe(false)
  })

  it("ดีลที่พักติดตามก็โดนกฎ 30 วันเหมือนกัน", () => {
    expect(dealDailyActions({ stage: "ON_HOLD", lastActivityAt: daysAgo(45) }, NOW).autoClose).toBe(true)
  })

  it("ขั้นส่งมอบได้รับยกเว้นกฎ 30 วัน (กำลังรอครบ 90 วัน)", () => {
    const d = { stage: "DELIVERED", deliveredAt: daysAgo(40), lastActivityAt: daysAgo(40) }
    expect(dealDailyActions(d, NOW).autoClose).toBe(false)
    expect(dealDailyActions(d, NOW).complete).toBe(false)
  })

  it("พักติดตามไว้ และยังไม่ถึงวันนัด → ห้ามปิดอัตโนมัติ แม้เงียบเกิน 30 วัน", () => {
    const d = { stage: "ON_HOLD", nextFollowUpDate: "2026-11-15", lastActivityAt: daysAgo(45) }
    expect(dealDailyActions(d, NOW).autoClose).toBe(false)
    expect(dealDailyActions(d, NOW).waitingOnPlan).toBe(true)
  })

  it("พักติดตามแล้วเลยวันนัดมาแล้ว → กลับมาโดนกฎ 30 วันตามเดิม", () => {
    const d = { stage: "ON_HOLD", nextFollowUpDate: "2026-09-01", lastActivityAt: daysAgo(45) }
    expect(dealDailyActions(d, NOW).autoClose).toBe(true)
    expect(dealDailyActions(d, NOW).followUpDue).toBe(true)
  })

  it("เซ็นสัญญาแล้วรอส่งมอบ → ยกเว้นกฎ 30 วัน (ลูกค้ายังอยู่ แค่รอรถ)", () => {
    expect(dealDailyActions({ stage: "CONTRACT_SIGNED", lastActivityAt: daysAgo(60) }, NOW).autoClose).toBe(false)
  })

  it("ขั้นก่อนวางจอง ยังปิดอัตโนมัติเหมือนเดิม", () => {
    for (const stage of ["LEAD", "QUALIFIED", "QUOTED", "VIEWING_SCHEDULED"]) {
      expect(dealDailyActions({ stage, lastActivityAt: daysAgo(31) }, NOW).autoClose).toBe(true)
    }
  })

  it("ตั้งแต่วางจองแล้วขึ้นไป ไม่ปิดอัตโนมัติ แม้เงียบนานแค่ไหน", () => {
    for (const stage of ["RESERVED", "TRAINING", "CONTRACT_SCHEDULED", "CONTRACT_SIGNED", "DELIVERED"]) {
      expect(dealDailyActions({ stage, lastActivityAt: daysAgo(120), deliveredAt: daysAgo(10) }, NOW).autoClose).toBe(false)
    }
  })

  it("พักติดตามจากขั้นวางจองแล้ว เลยวันนัดมาแล้ว → ยังไม่ปิด แต่ยังเตือนให้ติดตาม", () => {
    const d = { stage: "ON_HOLD", stageBeforeHold: "RESERVED", nextFollowUpDate: "2026-09-01", lastActivityAt: daysAgo(60) }
    expect(dealDailyActions(d, NOW).autoClose).toBe(false)
    expect(dealDailyActions(d, NOW).followUpDue).toBe(true)
  })

  it("ต่ออายุ 15 วัน: ยังไม่ครบไม่ปิด · ครบแล้วยังเงียบ → ปิดอีกรอบ", () => {
    const ext = (n: number) => ({ stage: "QUOTED", lastActivityAt: daysAgo(n), quietExtendedAt: daysAgo(n), quietExtendedUntil: daysAgo(n - 15) })
    expect(dealDailyActions(ext(14), NOW).autoClose).toBe(false)
    expect(dealDailyActions(ext(15), NOW).autoClose).toBe(true)
  })

  it("ต่ออายุแล้วมีความเคลื่อนไหว → กลับไปนับ 30 วันจากความเคลื่อนไหวล่าสุด", () => {
    const d = { stage: "QUOTED", quietExtendedAt: daysAgo(40), quietExtendedUntil: daysAgo(25), lastActivityAt: daysAgo(20) }
    expect(dealDailyActions(d, NOW).autoClose).toBe(false)
    expect(dealDailyActions({ ...d, lastActivityAt: daysAgo(30) }, NOW).autoClose).toBe(true)
  })

  it("ส่งมอบครบ 90 วัน → ขยับจบให้เอง", () => {
    const d = { stage: "DELIVERED", deliveredAt: daysAgo(90), lastActivityAt: daysAgo(90) }
    expect(dealDailyActions(d, NOW).complete).toBe(true)
    expect(dealDailyActions(d, NOW).autoClose).toBe(false)
  })

  it("ดีลที่ปิด/จบแล้ว ไม่ต้องทำอะไรอีก", () => {
    for (const stage of ["CLOSED_LOST", "COMPLETED_90D"]) {
      const r = dealDailyActions({ stage, lastActivityAt: daysAgo(400) }, NOW)
      expect([r.autoClose, r.complete, r.followUpDue]).toEqual([false, false, false])
    }
  })

  it("ไม่มีวันเคลื่อนไหวเลย → ถือว่าเงียบ (ปิดอัตโนมัติ)", () => {
    expect(dealDailyActions({ stage: "LEAD" }, NOW).autoClose).toBe(true)
  })
})
