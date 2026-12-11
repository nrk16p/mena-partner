import { describe, it, expect } from "vitest"
import { writeFileSync } from "node:fs"
import { renderPdfmake } from "@/lib/pdfmake-printer"
import { brokerApplicationDocDef, brokerApplicationFileName, type BrokerApplicationDoc } from "@/lib/broker-application-pdf"

// ข้อมูลสมมติ — เลขบัตรผ่าน checksum แต่ไม่ใช่ของใคร
const sample: BrokerApplicationDoc = {
  _id: "6750aa11bb22cc33dd44ee55",
  firstName: "สมชาย", lastName: "ใจดี", nickname: "ชาย",
  nationalId: "1101700230705", address: "99/9 หมู่ 4 ตำบลทับกวาง อำเภอแก่งคอย จังหวัดสระบุรี 18260",
  phone: "0812345678", email: "somchai@example.com", lineId: "somchai.j", position: "พนักงานขับรถ", company: "",
  bankAccountNo: "1234567890", bankName: "กสิกรไทย", bankAccountName: "สมชาย ใจดี",
  center: "other", centerOther: "ศูนย์ชลบุรี", status: "approved",
  reviewedBy: "admin@example.com", reviewedAt: "2026-12-02T03:00:00.000Z", createdAt: "2026-12-01T02:30:00.000Z",
}

describe("ใบสมัครนายหน้า PDF", () => {
  it("เรนเดอร์ได้ และจบในหน้าเดียว", async () => {
    const pdf = await renderPdfmake(brokerApplicationDocDef(sample))
    if (process.env.BROKER_PDF_OUT) writeFileSync(process.env.BROKER_PDF_OUT, pdf)
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-")
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length).toBe(1)
  })

  it("ใบเก่าที่ไม่มีชื่อเล่น/อีเมล/ชื่อบัญชี ก็เรนเดอร์ได้", async () => {
    const old: BrokerApplicationDoc = { ...sample, center: "slb", centerOther: "", status: "pending" }
    for (const k of ["nickname", "email", "bankAccountName", "lineId"] as const) delete old[k]
    const pdf = await renderPdfmake(brokerApplicationDocDef(old))
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-")
  })

  it("ชื่อไฟล์ไม่มีเลขบัตรหรืออักขระต้องห้าม", () => {
    expect(brokerApplicationFileName({ firstName: "สมชาย", lastName: "ใจ/ดี" })).toBe("ใบสมัครนายหน้า-สมชาย-ใจดี.pdf")
  })
})
