import type { Collection, Document, Filter } from "mongodb"

/**
 * ชื่อพนักงานขับรถห้ามซ้ำ (ผู้ใช้สั่ง 2026-11-23) — ชื่อ+นามสกุลเดียวกัน ไม่สนตัวพิมพ์/ช่องว่างซ้อน
 * ไม่นับคำนำหน้า (นาย/นาง) เพราะคนเดียวกันอาจถูกคีย์คำนำหน้าต่างกัน
 */
const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const norm = (v?: string | null) => String(v ?? "").trim().replace(/\s+/g, " ")
const exact = (v: string) => new RegExp(`^\\s*${esc(v).replace(/ /g, "\\s+")}\\s*$`, "i")

export type DuplicateDriver = { firstName?: string; lastName?: string; staffCode?: string; nationalId?: string }

/** เลขบัตร 13 หลัก — อาจถูกคีย์แบบติดกันหรือมีขีด/เว้นวรรค จึงเทียบเฉพาะตัวเลข */
export const idDigits = (v?: string | null) => String(v ?? "").replace(/\D/g, "")
const idPattern = (digits: string) => new RegExp(`^\\D*${digits.split("").join("\\D*")}\\D*$`)

/** หาคนที่ชื่อซ้ำ — except = เงื่อนไขกันตัวเองออก เช่น { _id: { $ne: id } } */
export async function findDuplicateDriver(
  col: Collection<Document>, firstName?: string | null, lastName?: string | null, except: Filter<Document> = {},
  nationalId?: string | null,
): Promise<DuplicateDriver | null> {
  const f = norm(firstName), l = norm(lastName)
  const id = idDigits(nationalId)
  // คนเดียวกันถูกคีย์ซ้ำโดยสะกดชื่อต่างกันได้ → เลขบัตร 13 หลักตรงกันก็นับว่าซ้ำ (ผู้ใช้สั่ง 2026-12-11)
  const or: Filter<Document>[] = []
  if (f && l) or.push({ firstName: exact(f), lastName: exact(l) })
  if (id.length === 13) or.push({ nationalId: idPattern(id) })
  if (!or.length) return null
  return (await col.findOne(
    { $or: or, ...except },
    { projection: { firstName: 1, lastName: 1, staffCode: 1, nationalId: 1 } },
  )) as DuplicateDriver | null
}

export const duplicateDriverMessage = (d: DuplicateDriver) =>
  `${d.firstName ?? ""} ${d.lastName ?? ""} มีในระบบแล้ว${d.staffCode ? ` (รหัส ${d.staffCode})` : ""} ชื่อหรือเลขบัตรประชาชนซ้ำกับคนนี้ เพิ่มซ้ำไม่ได้`
