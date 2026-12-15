import { describe, it, expect } from "vitest"
import { repriceFromPriceList } from "@/lib/contract-reprice"

// MTM222 / สบ.71-2379 ตามข้อมูลจริง 15/12/69
const contract = {
  totalPrice: 1698591, downPayment: 100000, cashDown: 1999, remainingInstallment: 98001,
  downInstallmentCount: 36, downInstallmentAmt: 2722.25, financeAmount: 1598591,
  monthlyInstallment: 16651.99, totalInstallments: 96,
}
const price = { totalSalePrice: 1295514, downPayment: 100000, downInstallmentCount: 36, financeInstallments: 72 }

describe("ดึงราคาจากหน้าราคาขายเข้าสัญญา", () => {
  it("ตัวตั้งต้นมาจากหน้าราคาขาย ดาวน์ชำระแล้วคงค่าเดิม ช่องที่เหลือคำนวณใหม่", () => {
    const { set, changes } = repriceFromPriceList(contract, price)
    expect(set).toMatchObject({
      totalPrice: 1295514, downPayment: 100000, totalInstallments: 72, downInstallmentCount: 36,
      remainingInstallment: 98001, downInstallmentAmt: 2722.25, financeAmount: 1195514, monthlyInstallment: 16604.36,
    })
    expect(set).not.toHaveProperty("cashDown")
    expect(Object.keys(changes).sort()).toEqual(["financeAmount", "monthlyInstallment", "totalInstallments", "totalPrice"])
    expect(changes.totalPrice).toEqual({ from: 1698591, to: 1295514 })
  })

  it("ราคาตรงอยู่แล้ว = ไม่มีอะไรเปลี่ยน", () => {
    const { set } = repriceFromPriceList(contract, price)
    expect(repriceFromPriceList({ ...contract, ...set }, price).changes).toEqual({})
  })

  it("ราคาขายมีสตางค์ ปัดเป็นบาทเต็มเหมือนตอนสร้างสัญญา", () => {
    expect(repriceFromPriceList(contract, { ...price, totalSalePrice: 1295514.4 }).set.totalPrice).toBe(1295514)
  })
})
