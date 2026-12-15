import type { Db, Document } from "mongodb"

/**
 * โปรโมชั่นตั้งต้นรายคัน — รวมสองแหล่งให้เป็นรูปเดียว (แถวละคัน pro1…/pro2…/pro3…)
 *   promotion_master   ชุดตั้งต้นที่ seed ไว้ (ไม่มีหน้าจอไหนแก้)
 *   promotion_entries  ที่ฝ่ายขายเพิ่ม/แก้ผ่านหน้า /promotions
 * เดิมเอกสารแนบท้าย/สัญญา/ใบเสนอราคา/Catalog อ่านแต่ promotion_master → รถที่ใส่โปรฯ ผ่านหน้าจอขึ้นว่าง (2026-12-15)
 * กติกา: รายการที่ "เปิดใช้" ใน promotion_entries ทับค่าตั้งต้นของโปรฯ ประเภทเดียวกัน · ช่องที่ว่างหรือ 0 ไม่เอามาทับ
 *        รายการที่ถูกปิดใช้ไม่เอามาคิด (ค่าตั้งต้นยังอยู่ตามเดิม)
 * ไฟล์นี้ pure ยกเว้น loadPromoMasters — mergePromoMasters เทสต์ได้โดยไม่ต้องมี DB
 */

const plateKey = (p: unknown) => String(p ?? "").replace(/^[^0-9]*/, "").trim()
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined)
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined)
const time = (v: unknown) => (v instanceof Date ? v.getTime() : new Date(String(v ?? 0)).getTime() || 0)

/** ช่องของ promotion_master ที่ได้จากรายการหนึ่งใน promotion_entries */
function fieldsOfEntry(e: Document): Record<string, unknown> {
  const d = (e.details ?? {}) as Record<string, unknown>
  switch (e.proType) {
    case "pro1": return {
      pro1FreeCount: num(d.freeCount), pro1TotalValue: num(d.totalValue), pro1InstallmentValue: num(d.installmentValue),
      pro1Condition: str(d.condition), pro1FreeAtInstallments: str(d.freeAtInstallments),
    }
    case "pro2": return { pro2RepairBudget: num(d.repairBudget) }
    case "pro3": return { pro3AnnualPm: num(d.annualPm), pro3Pm1: num(d.pm1), pro3Pm2: num(d.pm2), pro3Pm3: num(d.pm3) }
    default: return {}
  }
}

export function mergePromoMasters(masters: Document[], entries: Document[]): Document[] {
  const byPlate = new Map<string, Document>()
  for (const m of masters) byPlate.set(plateKey(m.licensePlate), { ...m })
  // เก่าก่อน ใหม่ทีหลัง — ถ้าคันเดียวมีโปรฯ ประเภทเดียวกันหลายรายการ รายการที่แก้ล่าสุดชนะ
  const active = entries.filter((e) => e.active !== false).sort((a, b) => time(a.updatedAt) - time(b.updatedAt))
  for (const e of active) {
    const key = plateKey(e.licensePlate)
    if (!key) continue
    const row = byPlate.get(key) ?? { licensePlate: e.licensePlate }
    for (const [k, v] of Object.entries(fieldsOfEntry(e))) if (v !== undefined) row[k] = v
    byPlate.set(key, row)
  }
  return [...byPlate.values()]
}

/** โปรโมชั่นตั้งต้นทุกคัน (รวมที่เพิ่มผ่านหน้า /promotions แล้ว) — ใช้แทนการอ่าน promotion_master ตรง ๆ */
export async function loadPromoMasters(db: Db): Promise<Document[]> {
  const [masters, entries] = await Promise.all([
    db.collection("promotion_master").find({}).toArray(),
    db.collection("promotion_entries").find({ active: { $ne: false } }, { projection: { licensePlate: 1, proType: 1, active: 1, details: 1, updatedAt: 1 } }).toArray(),
  ])
  return mergePromoMasters(masters, entries)
}
