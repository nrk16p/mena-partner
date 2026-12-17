import { describe, it, expect, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ContractDocument } from "@/components/contract-document"
import type { Contract } from "@/types"

// next/font มีแต่ตอน build ของ Next — ในเทสต์คืน className ว่าง
vi.mock("next/font/google", () => ({ Sarabun: () => ({ className: "", style: {} }) }))

// หน้าตัวอย่างสัญญาซื้อขายต้องใช้ "วันที่เริ่มต้น" เป็นวันเริ่มชำระงวดแรก เหมือน PDF/Word (ผู้ใช้แจ้ง 2026-12-17, MTM228)
const base = { contractCode: "MTM228", contractDate: "2027-01-01", downPayment: 100000, cashDown: 100000, totalInstallments: 96 } as unknown as Contract

describe("สัญญาซื้อขาย — วันเริ่มชำระงวดแรก", () => {
  it("ใช้วันที่เริ่มต้น ไม่ใช่วันทำสัญญา", () => {
    const html = renderToStaticMarkup(createElement(ContractDocument, { contract: { ...base, startDate: "2027-04-01" } as Contract }))
    expect(html).toContain("1 เมษายน 2570")
    expect(html).not.toContain("28 กุมภาพันธ์ 2570")
  })
  it("ยังไม่กรอกวันที่เริ่มต้น = เว้นเส้นประให้เติม ไม่เดาวันเอง", () => {
    const html = renderToStaticMarkup(createElement(ContractDocument, { contract: base }))
    expect(html).not.toContain("28 กุมภาพันธ์ 2570")
  })
})
