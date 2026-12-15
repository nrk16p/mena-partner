import { computeMoney, wholeBaht } from "@/lib/contract-money"

/**
 * ดึงราคาจากหน้าราคาขายเข้าสัญญา (ผู้ใช้สั่ง 2026-12-15 — MTM222 ได้ราคาของรถกลุ่มอื่นติดมาตั้งแต่สร้าง)
 * ตัวตั้งต้น 4 ช่องมาจากหน้าราคาขาย · เงินดาวน์ชำระแล้วคงค่าที่กรอกในสัญญา · ช่องที่เหลือคำนวณด้วยสูตรเดียวกับหน้าแก้สัญญา
 * pure — เทสต์ได้โดยไม่ต้องมี DB
 */

export interface PriceRowForReprice {
  totalSalePrice?: number | null
  downPayment?: number | null
  downInstallmentCount?: number | null
  financeInstallments?: number | null
}

export const REPRICE_FIELDS = [
  "totalPrice", "downPayment", "downInstallmentCount", "totalInstallments",
  "remainingInstallment", "downInstallmentAmt", "financeAmount", "monthlyInstallment",
] as const
export type RepriceField = (typeof REPRICE_FIELDS)[number]

export const REPRICE_LABEL: Record<RepriceField, string> = {
  totalPrice: "ราคาขายรถ",
  downPayment: "เงินดาวน์รวม",
  downInstallmentCount: "จำนวนงวดดาวน์",
  totalInstallments: "จำนวนงวดรวม",
  remainingInstallment: "เงินดาวน์คงเหลือ",
  downInstallmentAmt: "ค่างวดดาวน์/เดือน",
  financeAmount: "ยอดเงินค่างวด",
  monthlyInstallment: "ค่างวดรายเดือน",
}

const n = (v: unknown) => Number(v ?? 0) || 0

export function repriceFromPriceList(contract: Record<string, unknown>, price: PriceRowForReprice) {
  const base = {
    totalPrice: wholeBaht(price.totalSalePrice),
    downPayment: n(price.downPayment),
    cashDown: n(contract.cashDown),
    downInstallmentCount: n(price.downInstallmentCount),
    totalInstallments: n(price.financeInstallments),
  }
  const next: Record<RepriceField, number> = { ...base, ...computeMoney(base) }
  delete (next as Record<string, number>).cashDown
  const changes: Partial<Record<RepriceField, { from: number; to: number }>> = {}
  for (const k of REPRICE_FIELDS) {
    const from = n(contract[k])
    if (Math.abs(from - next[k]) > 0.005) changes[k] = { from, to: next[k] }
  }
  return { set: next, changes }
}
