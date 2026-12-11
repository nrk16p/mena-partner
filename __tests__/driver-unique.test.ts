import { describe, it, expect } from "vitest"
import type { Collection, Document } from "mongodb"
import { findDuplicateDriver, idDigits } from "@/lib/driver-unique"

/** collection ปลอม — จับ filter ที่ส่งเข้า findOne แล้วเทียบกับแถวตัวอย่างเอง */
function fakeCol(rows: Document[]) {
  const test = (cond: unknown, v: unknown) => (cond instanceof RegExp ? cond.test(String(v ?? "")) : cond === v)
  const col = {
    findOne: async (filter: { $or: Document[] }) =>
      rows.find((r) => filter.$or.some((c) => Object.entries(c).every(([k, cond]) => test(cond, r[k])))) ?? null,
  }
  return col as unknown as Collection<Document>
}

const rows = [{ firstName: "ไพฑูรย์", lastName: "แดงสีนวน", staffCode: "MTM167", nationalId: "2-4602-00017-50-3" }]

describe("กันพนักงานขับรถซ้ำ", () => {
  it("ชื่อ+นามสกุลตรงกัน = ซ้ำ แม้เว้นวรรคเกิน", async () => {
    expect((await findDuplicateDriver(fakeCol(rows), " ไพฑูรย์ ", "แดงสีนวน"))?.staffCode).toBe("MTM167")
  })
  it("ชื่อสะกดต่าง แต่เลขบัตรเดียวกัน = ซ้ำ (ไม่สนขีด)", async () => {
    expect((await findDuplicateDriver(fakeCol(rows), "ไพทูรย์", "แดงสีนวล", {}, "2460200017503"))?.staffCode).toBe("MTM167")
  })
  it("ชื่อต่าง เลขบัตรต่าง = ไม่ซ้ำ", async () => {
    expect(await findDuplicateDriver(fakeCol(rows), "สมชาย", "ใจดี", {}, "1101700230705")).toBeNull()
  })
  it("เลขบัตรไม่ครบ 13 หลัก ไม่เอามาเทียบ", async () => {
    expect(await findDuplicateDriver(fakeCol(rows), "สมชาย", "ใจดี", {}, "24602")).toBeNull()
    expect(await findDuplicateDriver(fakeCol(rows), "", "", {}, "")).toBeNull()
  })
  it("idDigits ตัดขีดและช่องว่าง", () => {
    expect(idDigits("2-4602-00017-50-3")).toBe("2460200017503")
  })
})
