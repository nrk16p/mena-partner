import { describe, it, expect, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ContractDocument } from "@/components/contract-document"
import { saleDocxData } from "@/lib/contract-docx"
import type { Contract } from "@/types"

// next/font มีแต่ตอน build ของ Next — ในเทสต์คืน className ว่าง
vi.mock("next/font/google", () => ({ Sarabun: () => ({ className: "", style: {} }) }))

// วันเริ่มชำระงวดแรก = สิ้นเดือนถัดจาก "วันที่เริ่มต้น" ทั้งหน้าเว็บและ PDF/Word
// (ฝ่ายขายยืนยัน 2026-12-17: MTM238 เริ่ม 1 ม.ค. 2570 → งวดแรก 28 ก.พ. 2570)
const base = { contractCode: "MTM238", contractDate: "2027-01-01", downPayment: 100000, cashDown: 5000, totalInstallments: 96 } as unknown as Contract
const render = (c: Contract) => renderToStaticMarkup(createElement(ContractDocument, { contract: c }))

describe("สัญญาซื้อขาย — วันเริ่มชำระงวดแรก", () => {
  it("เริ่ม 1 ม.ค. 2570 → 28 ก.พ. 2570 (MTM238)", () => {
    const c = { ...base, startDate: "2027-01-01" } as Contract
    expect(render(c)).toContain("28 กุมภาพันธ์ 2570")
    expect(render(c)).not.toContain("1 มกราคม 2570 และ")
    expect(saleDocxData(c, null).firstPayDate).toBe("28 กุมภาพันธ์ 2570")
  })
  it("นับจากวันที่เริ่มต้น ไม่ใช่วันทำสัญญา (MTM228 เริ่ม 1 เม.ย. → 31 พ.ค.)", () => {
    const c = { ...base, startDate: "2027-04-01" } as Contract
    expect(render(c)).toContain("31 พฤษภาคม 2570")
    expect(render(c)).not.toContain("28 กุมภาพันธ์ 2570")
    expect(saleDocxData(c, null).firstPayDate).toBe("31 พฤษภาคม 2570")
  })
  it("ยังไม่กรอกวันที่เริ่มต้น = เว้นเส้นประให้เติม ไม่เดาวันเอง", () => {
    expect(render(base)).not.toContain("28 กุมภาพันธ์ 2570")
    expect(saleDocxData(base, null).firstPayDate).not.toMatch(/2570/)
  })
})
