/**
 * สร้าง object ของ placeholder → ค่า สำหรับเติมลง .docx template (docxtemplater)
 * ใช้ helper ชุดเดียวกับหน้า preview (lib/thai-format) เพื่อให้ค่าออกมาตรงกันเป๊ะ
 */
import type { Contract } from "@/types"
import { buyerFullName } from "@/lib/contract-doc"
import { computeMoney, wholeBaht } from "@/lib/contract-money"
import {
  bahtText,
  money,
  thaiDate,
  thaiDateParts,
  ageFromBirthDate,
  formatNationalId,
  firstInstallmentDate,
} from "@/lib/thai-format"

export interface PromoMasterData {
  licensePlate?: string
  pro1FreeCount?: number
  pro1TotalValue?: number
  pro1InstallmentValue?: number
  pro1Condition?: string
  pro1FreeAtInstallments?: string
  pro2RepairBudget?: number
  pro3AnnualPm?: number
}

/** "สบ.71-1515" → "71-1515" (เหมือน normPlate ใน component) */
export function normPlate(p?: string | null): string {
  return (p ?? "").replace(/^[^0-9]*/, "").trim()
}

const DOTS = "................"
const s = (v: unknown) => (v == null || v === "" ? DOTS : String(v))
const m = (v: number | null | undefined) => (v == null ? DOTS : money(v))
const bt = (v: number | null | undefined) => (v == null ? DOTS : bahtText(v))

/** ค่าทุก placeholder ของ template สัญญาซื้อขาย (templates/sale.docx) */
export function saleDocxData(c: Contract, promo: PromoMasterData | null): Record<string, string> {
  // ส่วนที่ 2 = ราคาขาย(บาทเต็ม) − ดาวน์ — คิดใหม่จากราคาที่ปัดแล้ว สัญญาเก่าที่เก็บสตางค์ไว้จะได้ตรงกัน
  const financeWhole = c.totalPrice ? computeMoney(c).financeAmount : c.financeAmount
  const dp = thaiDateParts(c.contractDate)
  const age = ageFromBirthDate(c.birthDate, c.contractDate)
  const plate = normPlate(c.licensePlate) || c.licensePlate || ""
  // วันเริ่มผ่อนงวดแรก = สิ้นเดือนถัดจาก startDate (เริ่ม 1 ม.ค. → 28 ก.พ.) — startDate ว่าง = เว้นเส้นประให้เติมมือ (ฝ่ายขายยืนยัน 2026-12-17)
  const firstPay = firstInstallmentDate(c.startDate)
  const downRemaining =
    c.remainingInstallment ??
    (c.downPayment != null && c.cashDown != null ? c.downPayment - c.cashDown : undefined)
  // payEveryLastDay ไม่ได้อยู่ใน type แต่ component อ้างถึง — รองรับไว้
  const payEveryLastDay = (c as unknown as { payEveryLastDay?: boolean }).payEveryLastDay
  const payDueText = payEveryLastDay ? "วันสุดท้ายของทุกเดือน" : "วันที่ 30 ของทุกเดือน"

  const pro1Every = promo?.pro1Condition?.match(/\d+/)?.[0] ?? "9"
  const pro1Value = promo?.pro1InstallmentValue ?? c.monthlyInstallment

  return {
    // header
    contractCode: s(c.contractCode),
    contractDay: dp ? String(dp.day) : DOTS,
    contractMonth: dp ? dp.monthName : DOTS,
    contractYearBE: dp ? String(dp.yearBE) : DOTS,
    // parties
    buyerName: s(buyerFullName(c)),
    age: age != null ? String(age) : DOTS,
    nationalId: c.nationalId ? formatNationalId(c.nationalId) : DOTS,
    driverAddress: s(c.driverAddress),
    // vehicle
    vehicleType: s(c.vehicleType),
    vehicleCharacteristic: s(c.vehicleCharacteristic),
    vehicleBrand: s(c.vehicleBrand),
    vehicleModel: s(c.vehicleModel),
    vehicleRegistrationDate: c.vehicleRegistrationDate ? thaiDate(c.vehicleRegistrationDate) : DOTS,
    vehicleColor: s(c.vehicleColor),
    licensePlate: s(plate),
    chassisNumber: s(c.chassisNumber),
    engineNumber: s(c.engineNumber),
    engineSize: s(c.engineSize),
    mileage: c.mileage ? money(c.mileage) : DOTS, // ว่าง = เส้นประให้เติมมือ (เหมือนช่องอื่น)
    // ข้อ 2 price
    // ราคาขายเป็นบาทเต็มเสมอ — สัญญาเก่าที่ snapshot มามีสตางค์ก็พิมพ์เป็นเลขกลม
    totalPrice: m(c.totalPrice == null ? c.totalPrice : wholeBaht(c.totalPrice)),
    totalPriceText: bt(c.totalPrice == null ? c.totalPrice : wholeBaht(c.totalPrice)),
    downPayment: m(c.downPayment),
    downPaymentText: bt(c.downPayment),
    cashDown: m(c.cashDown),
    cashDownText: bt(c.cashDown),
    downRemaining: m(downRemaining),
    downRemainingText: bt(downRemaining),
    downInstallmentAmt: m(c.downInstallmentAmt),
    downInstallmentAmtText: bt(c.downInstallmentAmt),
    downInstallmentCount: s(c.downInstallmentCount),
    firstPayDate: firstPay ? thaiDate(firstPay) : DOTS,
    payDueText,
    financeAmount: m(financeWhole),
    financeAmountText: bt(financeWhole),
    totalInstallments: s(c.totalInstallments),
    monthlyInstallment: m(c.monthlyInstallment),
    monthlyInstallmentText: bt(c.monthlyInstallment),
    // promo
    pro1Every,
    pro1Value: m(pro1Value),
    pro1ValueText: bt(pro1Value),
    pro1FreeAtInstallments: s(promo?.pro1FreeAtInstallments),
    pro1FreeCount: s(promo?.pro1FreeCount),
    pro1TotalValue: m(promo?.pro1TotalValue),
    pro1TotalValueText: bt(promo?.pro1TotalValue),
    pro2RepairBudget: m(promo?.pro2RepairBudget),
    pro2RepairBudgetText: bt(promo?.pro2RepairBudget),
    pro3AnnualPm: m(promo?.pro3AnnualPm),
    pro3AnnualPmText: bt(promo?.pro3AnnualPm),
  }
}

// build functions ของเอกสารชนิดอื่น (แยกไฟล์ — ใช้ normPlate/PromoMasterData จากไฟล์นี้)
import { hireDocxData } from "@/lib/contract-docx-hire"
import { guaranteeDocxData } from "@/lib/contract-docx-guarantee"
import { creditorDocxData } from "@/lib/contract-docx-creditor"

/** ทะเบียนเอกสาร → ไฟล์ template + ตัวสร้างข้อมูล + ชื่อไฟล์ */
export const DOCX_TEMPLATES = {
  sale: {
    file: "sale.docx",
    build: saleDocxData,
    filename: (c: Contract) =>
      `สัญญาซื้อขาย-${c.contractCode}-${normPlate(c.licensePlate) || "รถ"}.docx`,
  },
  hire: {
    file: "hire.docx",
    build: hireDocxData,
    filename: (c: Contract) =>
      `สัญญาว่าจ้าง-${c.contractCode}-${normPlate(c.licensePlate) || "รถ"}.docx`,
  },
  guarantee: {
    file: "guarantee.docx",
    build: guaranteeDocxData,
    filename: (c: Contract) =>
      `สัญญาค้ำประกัน-${c.contractCode}-${normPlate(c.licensePlate) || "รถ"}.docx`,
  },
  creditor: {
    file: "creditor.docx",
    build: creditorDocxData,
    filename: (c: Contract) =>
      `เปิดรหัสเจ้าหนี้-${c.contractCode}-${normPlate(c.licensePlate) || "รถ"}.docx`,
  },
} as const

export type DocxType = keyof typeof DOCX_TEMPLATES
