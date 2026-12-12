#!/usr/bin/env node
/**
 * remove-duplicate-drivers.mjs
 * ลบแถวพนักงานขับรถที่คีย์ซ้ำ (รหัสพนักงาน + รหัสสัญญาเดียวกัน) — ผู้ใช้เลือกแถวที่เก็บไว้ 2026-12-13
 *
 *   MTM167  เก็บ …8a94fb (คีย์ใหม่ 11 ธ.ค. เอกสาร/วันเริ่มงานชุดใหม่) + แก้วันเกิดเป็น 1993-04-25   ลบ …a1f567 (แถวเก่า)
 *   MTM172  เก็บ …7219e0 (active)                  ลบ …a1f56b (inactive)
 *
 * ช่องที่แถวที่เก็บยังว่าง แต่แถวที่จะลบมีค่า → ยกค่ามาใส่แถวที่เก็บก่อนลบ (ไม่ทับช่องที่มีค่าอยู่แล้ว)
 * สัญญา (contracts.driverId) ที่ชี้มาแถวที่จะลบ → ย้ายไปชี้แถวที่เก็บไว้ก่อนลบ
 * ไม่แตะกลุ่ม "ชื่อเดียวกันแต่คนละรหัสสัญญา" (คนเดียวถือหลายสัญญา)
 *
 * DEFAULT = DRY-RUN: อ่าน + เขียนไฟล์ backup อย่างเดียว ไม่แตะ DB
 *   node scripts/remove-duplicate-drivers.mjs           # dry-run + backup
 *   node scripts/remove-duplicate-drivers.mjs --apply   # เขียนจริง
 *   node scripts/remove-duplicate-drivers.mjs --restore backups/driver-dedupe-<ts> [--apply]   # ย้อนกลับ
 */
import { MongoClient, ObjectId } from "mongodb"
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
for (const f of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(ROOT, f), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "")
    }
  } catch { /* file not found — skip */ }
}
const uri = process.env.MONGO_URI
const DB  = process.env.MONGO_DB ?? "mena_partner"
if (!uri) { console.error("MONGO_URI not set (check .env.local)"); process.exit(1) }

const APPLY   = process.argv.includes("--apply")
const restIdx = process.argv.indexOf("--restore")
const RESTORE = restIdx >= 0 ? process.argv[restIdx + 1] : null
const MAX_MS  = 15000
const STAMP   = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)

/** คู่ที่จะจัดการ — ระบุด้วยรหัสพนักงาน + 6 ตัวท้ายของ _id (กันลบผิดแถว) */
const PAIRS = [
  { staffCode: "MTM167", keep: "8a94fb", remove: "a1f567", set: { birthDate: "1993-04-25" } },   // 2036 = คีย์ปีผิด
  { staffCode: "MTM172", keep: "7219e0", remove: "a1f56b" },
]
const SKIP = new Set(["_id", "createdAt", "updatedAt"])
const empty = (v) => v === null || v === undefined || v === "" || v === false
const show = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" && v.length > 40 ? v.slice(0, 37) + "…" : JSON.stringify(v))

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 })
await client.connect()
const db = client.db(DB)
const drivers = db.collection("drivers"), contracts = db.collection("contracts")

try {
  if (RESTORE) {
    const dir = resolve(ROOT, RESTORE)
    console.log(`↩︎  restore จาก ${dir}   โหมด: ${APPLY ? "APPLY" : "DRY-RUN"}\n`)
    const b = JSON.parse(readFileSync(resolve(dir, "driver-dedupe.json"), "utf8"))
    for (const d of b.removedDrivers) {
      const { _id, ...rest } = d
      for (const k of ["createdAt", "updatedAt"]) if (typeof rest[k] === "string") rest[k] = new Date(rest[k])
      if (APPLY) await drivers.replaceOne({ _id: new ObjectId(_id) }, rest, { upsert: true })
      console.log(`   คนขับ ${rest.staffCode} …${_id.slice(-6)} ${APPLY ? "คืนแล้ว" : "จะคืน"}`)
    }
    for (const f of b.filledFields ?? []) {
      if (APPLY) await drivers.updateOne({ _id: new ObjectId(f._id) }, { $unset: Object.fromEntries(f.fields.map((k) => [k, ""])) })
      console.log(`   แถวที่เก็บ …${f._id.slice(-6)} ${APPLY ? "ถอนช่องที่ยกมาแล้ว" : "จะถอนช่องที่ยกมา"}: ${f.fields.join(", ")}`)
    }
    for (const f of b.fixedFields ?? []) {
      if (APPLY) await drivers.updateOne({ _id: new ObjectId(f._id) }, { $set: Object.fromEntries(Object.entries(f.fix).map(([k, v]) => [k, v.from])) })
      console.log(`   แถวที่เก็บ …${f._id.slice(-6)} ${APPLY ? "คืนค่าเดิมแล้ว" : "จะคืนค่าเดิม"}: ${Object.keys(f.fix).join(", ")}`)
    }
    for (const c of b.relinkedContracts) {
      if (APPLY) await contracts.updateOne({ _id: new ObjectId(c._id) }, { $set: { driverId: c.driverId } })
      console.log(`   สัญญา ${c.contractCode} ${APPLY ? "ชี้กลับแถวเดิมแล้ว" : "จะชี้กลับแถวเดิม"}`)
    }
    if (!APPLY) console.log("\n(dry-run — ใส่ --apply เพื่อคืนค่าจริง)")
    process.exit(0)
  }

  console.log(`DB: ${DB}   โหมด: ${APPLY ? "APPLY (เขียนจริง)" : "DRY-RUN (ไม่แตะ DB)"}\n`)
  const rows = await drivers.find({ staffCode: { $in: PAIRS.map((p) => p.staffCode) } }, { maxTimeMS: MAX_MS }).toArray()

  const plan = []
  for (const p of PAIRS) {
    const mine = rows.filter((r) => r.staffCode === p.staffCode)
    const keep = mine.find((r) => String(r._id).endsWith(p.keep))
    const remove = mine.find((r) => String(r._id).endsWith(p.remove))
    console.log(`${p.staffCode} — พบ ${mine.length} แถว`)
    if (mine.length !== 2 || !keep || !remove) {
      console.log("   ✗ ไม่ตรงกับที่ตกลงไว้ (ต้องมี 2 แถว และเจอทั้งแถวเก็บ/แถวลบ) — ข้ามคู่นี้\n")
      continue
    }
    console.log(`   เก็บ …${p.keep}  ${keep.prefix ?? ""}${keep.firstName} ${keep.lastName} · ${keep.status}`)
    console.log(`   ลบ  …${p.remove}  ${remove.prefix ?? ""}${remove.firstName} ${remove.lastName} · ${remove.status}`)
    // ช่องที่แถวจะลบมีค่า แต่แถวที่เก็บว่างหรือไม่เหมือนกัน — ให้เห็นก่อนว่าจะเสียอะไร
    const lost = Object.keys(remove).filter((k) => !SKIP.has(k) && !empty(remove[k]) && JSON.stringify(remove[k]) !== JSON.stringify(keep[k]))
    if (!lost.length) console.log("   ข้อมูลในแถวที่จะลบ มีครบในแถวที่เก็บแล้ว")
    const fill = {}
    const fix = {}
    for (const [k, v] of Object.entries(p.set ?? {})) if (keep[k] !== v) { fix[k] = { from: keep[k] ?? null, to: v }; console.log(`   แก้ค่า: ${k.padEnd(14)} ${show(keep[k])} → ${show(v)}`) }
    for (const k of lost) {
      if (k in fix) continue
      if (empty(keep[k]) && k !== "status") { fill[k] = remove[k]; console.log(`   ยกมาใส่: ${k.padEnd(14)} ${show(remove[k])}`) }
      else console.log(`   ค่าไม่ตรงกัน (ใช้ของแถวที่เก็บ): ${k.padEnd(14)} ลบ=${show(remove[k])}  ·  เก็บ=${show(keep[k])}`)
    }
    const linked = await contracts
      .find({ driverId: { $in: [String(remove._id), remove._id] } }, { projection: { contractCode: 1, driverId: 1 }, maxTimeMS: MAX_MS })
      .toArray()
    console.log(linked.length
      ? `   สัญญาที่ชี้มาแถวที่จะลบ: ${linked.map((c) => c.contractCode).join(", ")} → จะย้ายไปชี้แถวที่เก็บ`
      : "   ไม่มีสัญญาชี้มาแถวที่จะลบ")
    console.log("")
    plan.push({ keep, remove, linked, fill, fix })
  }

  const backupDir = resolve(ROOT, "backups", `driver-dedupe-${STAMP}`)
  mkdirSync(backupDir, { recursive: true })
  writeFileSync(resolve(backupDir, "driver-dedupe.json"), JSON.stringify({
    removedDrivers: plan.map((x) => ({ ...x.remove, _id: String(x.remove._id) })),
    fixedFields: plan.filter((x) => Object.keys(x.fix).length).map((x) => ({ _id: String(x.keep._id), fix: x.fix })),
    filledFields: plan.filter((x) => Object.keys(x.fill).length).map((x) => ({ _id: String(x.keep._id), fields: Object.keys(x.fill) })),
    relinkedContracts: plan.flatMap((x) => x.linked.map((c) => ({ _id: String(c._id), contractCode: c.contractCode, driverId: c.driverId }))),
  }, null, 1))
  console.log(`backup → ${backupDir}`)

  if (!APPLY) { console.log("\n(dry-run — ยังไม่เขียนอะไรลง DB · ใส่ --apply เพื่อเขียนจริง)"); process.exit(0) }
  if (!plan.length) { console.log("\nไม่มีคู่ที่ตรงเงื่อนไข — ไม่ได้เขียนอะไร"); process.exit(0) }

  console.log("")
  for (const x of plan) {
    for (const c of x.linked) await contracts.updateOne({ _id: c._id }, { $set: { driverId: String(x.keep._id) } })
    const $set = { ...x.fill, ...Object.fromEntries(Object.entries(x.fix).map(([k, v]) => [k, v.to])) }
    if (Object.keys($set).length) await drivers.updateOne({ _id: x.keep._id }, { $set: { ...$set, updatedAt: new Date() } })
    const r = await drivers.deleteOne({ _id: x.remove._id })
    console.log(`${x.remove.staffCode}  แก้ค่า ${Object.keys(x.fix).length} ช่อง · ยกข้อมูล ${Object.keys(x.fill).length} ช่อง · ย้ายสัญญา ${x.linked.length} ใบ · ลบแถวซ้ำ ${r.deletedCount} แถว`)
  }
  console.log("\nตรวจซ้ำหลังเขียน:")
  for (const p of PAIRS) {
    const n = await drivers.countDocuments({ staffCode: p.staffCode }, { maxTimeMS: MAX_MS })
    console.log(`   ${p.staffCode} เหลือ ${n} แถว ${n === 1 ? "✓" : "✗"}`)
  }
} finally {
  await client.close()
}
