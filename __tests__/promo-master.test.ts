import { describe, it, expect } from "vitest"
import { mergePromoMasters } from "@/lib/promo-master"

const master = [{ licensePlate: "สบ.71-4440", pro1FreeCount: 10, pro1TotalValue: 100000, pro2RepairBudget: 30000, pro3AnnualPm: 9000 }]
const entry = (over: Record<string, unknown>) => ({ licensePlate: "สบ.71-4441", active: true, updatedAt: "2026-12-15T04:00:00Z", ...over })
const find = (rows: Record<string, unknown>[], plate: string) => rows.find((r) => String(r.licensePlate).endsWith(plate))

describe("รวมโปรโมชั่นตั้งต้นกับที่เพิ่มผ่านหน้า /promotions", () => {
  it("คันที่มีแต่ใน promotion_entries ก็ได้โปรฯ ครบสามข้อ", () => {
    const rows = mergePromoMasters(master, [
      entry({ proType: "pro1", details: { freeCount: 9, totalValue: 150288, installmentValue: 16699, condition: "9 ฟรี 1", freeAtInstallments: "10, 20" } }),
      entry({ proType: "pro2", details: { repairBudget: 80000 } }),
      entry({ proType: "pro3", details: { annualPm: 12011 } }),
    ])
    expect(find(rows, "71-4441")).toMatchObject({
      pro1FreeCount: 9, pro1TotalValue: 150288, pro1Condition: "9 ฟรี 1", pro1FreeAtInstallments: "10, 20",
      pro2RepairBudget: 80000, pro3AnnualPm: 12011,
    })
    expect(rows).toHaveLength(2)
  })

  it("วงเงิน 0 หรือช่องว่าง = ยังไม่ได้กรอก ไม่เอามาใส่ (เอกสารจะเว้นเส้นประให้)", () => {
    const rows = mergePromoMasters([], [entry({ proType: "pro2", details: { repairBudget: 0 } })])
    expect(find(rows, "71-4441")?.pro2RepairBudget).toBeUndefined()
  })

  it("รายการที่เปิดใช้ทับค่าตั้งต้นเฉพาะโปรฯ ประเภทนั้น · สะกดทะเบียนมี/ไม่มี สบ. ก็จับคู่ได้", () => {
    const rows = mergePromoMasters(master, [{ licensePlate: "71-4440", proType: "pro2", active: true, details: { repairBudget: 50000 } }])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ pro1TotalValue: 100000, pro2RepairBudget: 50000, pro3AnnualPm: 9000 })
  })

  it("รายการที่ปิดใช้ไม่เอามาคิด · หลายรายการประเภทเดียวกัน ตัวที่แก้ล่าสุดชนะ", () => {
    const rows = mergePromoMasters(master, [
      { licensePlate: "สบ.71-4440", proType: "pro3", active: false, details: { annualPm: 1 } },
      { licensePlate: "สบ.71-4440", proType: "pro2", active: true, updatedAt: "2026-12-15T05:00:00Z", details: { repairBudget: 60000 } },
      { licensePlate: "สบ.71-4440", proType: "pro2", active: true, updatedAt: "2026-12-01T05:00:00Z", details: { repairBudget: 40000 } },
    ])
    expect(rows[0]).toMatchObject({ pro3AnnualPm: 9000, pro2RepairBudget: 60000 })
  })
})
