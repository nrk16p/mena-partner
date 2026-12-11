#!/usr/bin/env node
/**
 * reset-commission-payments.mjs
 * ล้างรายการ "ทำจ่ายค่าคอม" ที่กดทดสอบไว้ ให้ทุกงวดกลับเป็น "ยังไม่ทำจ่าย"
 * (ฝ่ายขายเริ่มใช้หน้าค่าคอมจริง 2026-12-11 — ก่อนหน้านี้เป็นการกดเทสทั้งหมด)
 *
 * การทำจ่าย 1 ครั้งทิ้งร่องรอยไว้ 3 ที่ (ดู lib/commission-payment.ts → createPayment):
 *   commission_payments                  ใบทำจ่าย                         → ลบ
 *   quotations.commissionPayouts.t1/t2   ตราว่างวดนี้จ่ายแล้ว (กันจ่ายซ้ำ)  → ปลดออก
 *   quotations.timeline                  บรรทัด "ทำจ่ายค่าคอมงวดที่ …"      → ลบบรรทัดนั้น
 * ไม่แตะยอดค่าคอม / สถานะดีล / ข้อมูลอื่นของใบเสนอราคา
 *
 * DEFAULT = DRY-RUN: นับ + เขียนไฟล์ backup อย่างเดียว ไม่แตะ DB
 *   node scripts/reset-commission-payments.mjs           # dry-run + backup
 *   node scripts/reset-commission-payments.mjs --apply   # เขียนจริง
 *   node scripts/reset-commission-payments.mjs --restore backups/commission-reset-<ts>           # ดูว่าจะคืนอะไร
 *   node scripts/reset-commission-payments.mjs --restore backups/commission-reset-<ts> --apply   # คืนค่าจริง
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

const PAYMENTS = "commission_payments"
const QUOTES   = "quotations"
const MAX_MS   = 15000
const STAMP = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)
const fmt = (n) => Number(n || 0).toLocaleString("en-US")

/** บรรทัดในประวัติใบเสนอราคาที่ createPayment เขียนไว้ */
const isPayLine = (t) => typeof t?.action === "string" && t.action.startsWith("ทำจ่ายค่าคอมงวดที่")
const MARKED = { commissionPayouts: { $exists: true } }

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 })
await client.connect()
const db = client.db(DB)

try {
  if (RESTORE) {
    // ── โหมดย้อนกลับ ────────────────────────────────────────────────────────
    const dir = resolve(ROOT, RESTORE)
    console.log(`↩︎  restore จาก ${dir}   โหมด: ${APPLY ? "APPLY" : "DRY-RUN"}\n`)
    const payments = JSON.parse(readFileSync(resolve(dir, `${PAYMENTS}.json`), "utf8"))
    const quotes   = JSON.parse(readFileSync(resolve(dir, `${QUOTES}.json`), "utf8"))
    let p = 0, q = 0
    for (const d of payments) {
      const { _id, ...rest } = d
      if (APPLY) await db.collection(PAYMENTS).replaceOne({ _id: new ObjectId(_id) }, rest, { upsert: true })
      p++
    }
    for (const d of quotes) {
      const op = { $set: { commissionPayouts: d.commissionPayouts } }
      // คืนบรรทัดประวัติที่ลบไป แล้วเรียงตามเวลาเหมือนเดิม (ไม่ทับบรรทัดที่เพิ่มมาหลังล้าง)
      if (d.removedTimeline?.length) op.$push = { timeline: { $each: d.removedTimeline, $sort: { at: 1 } } }
      if (APPLY) await db.collection(QUOTES).updateOne({ _id: new ObjectId(d._id) }, op)
      q++
    }
    console.log(`   ${PAYMENTS.padEnd(20)} ${APPLY ? "คืน" : "จะคืน"} ${fmt(p)} ใบ`)
    console.log(`   ${QUOTES.padEnd(20)} ${APPLY ? "คืนตรา" : "จะคืนตรา"} ${fmt(q)} ใบ`)
    if (!APPLY) console.log("\n(dry-run — ใส่ --apply เพื่อคืนค่าจริง)")
    process.exit(0)
  }

  // ── นับ + backup ─────────────────────────────────────────────────────────
  console.log(`DB: ${DB}   โหมด: ${APPLY ? "APPLY (เขียนจริง)" : "DRY-RUN (ไม่แตะ DB)"}\n`)

  const payments = await db.collection(PAYMENTS).find({}, { maxTimeMS: MAX_MS }).toArray()
  const quotes = await db.collection(QUOTES)
    .find(MARKED, { projection: { quotationNo: 1, customerName: 1, salesName: 1, licensePlate: 1, commissionPayouts: 1, timeline: 1 }, maxTimeMS: MAX_MS })
    .toArray()

  const backupDir = resolve(ROOT, "backups", `commission-reset-${STAMP}`)
  mkdirSync(backupDir, { recursive: true })
  writeFileSync(resolve(backupDir, `${PAYMENTS}.json`),
    JSON.stringify(payments.map((d) => ({ ...d, _id: String(d._id) })), null, 1))
  writeFileSync(resolve(backupDir, `${QUOTES}.json`),
    JSON.stringify(quotes.map((d) => ({
      _id: String(d._id), quotationNo: d.quotationNo, commissionPayouts: d.commissionPayouts,
      removedTimeline: (d.timeline ?? []).filter(isPayLine),
    })), null, 1))

  console.log(`ใบทำจ่าย (${PAYMENTS}) — ${fmt(payments.length)} ใบ  รวม ฿${fmt(payments.reduce((a, p) => a + (Number(p.total) || 0), 0))}`)
  for (const p of payments) {
    console.log(`   ${String(p.paidAt ?? "").padEnd(11)} ${String(p.cycleLabel ?? p.cycle ?? "").padEnd(14)} ${String(p.salesName ?? "").padEnd(28)} ${String((p.items ?? []).length).padStart(2)} งวด  ฿${fmt(p.total).padStart(9)}  บันทึกโดย ${p.createdBy?.email ?? "?"} เมื่อ ${String(p.createdAt ?? "").slice(0, 10)}`)
  }

  let marks = 0, markSum = 0, lines = 0
  console.log(`\nใบเสนอราคาที่มีตราจ่ายแล้ว (${QUOTES}) — ${fmt(quotes.length)} ใบ`)
  for (const q of quotes) {
    const t = q.commissionPayouts ?? {}
    const parts = []
    for (const k of ["t1", "t2"]) if (t[k]) { marks++; markSum += Number(t[k].amount) || 0; parts.push(`งวด ${k[1]} ฿${fmt(t[k].amount)} (${t[k].paidAt})`) }
    const n = (q.timeline ?? []).filter(isPayLine).length
    lines += n
    console.log(`   ${String(q.quotationNo ?? q._id).padEnd(16)} ${String(q.licensePlate ?? "").padEnd(9)} ${String(q.salesName ?? "").padEnd(24)} ${parts.join(" · ") || "(ตราว่าง)"}  · ประวัติ ${n} บรรทัด`)
  }
  console.log(`\nรวม: ตรางวดที่จ่ายแล้ว ${fmt(marks)} งวด ฿${fmt(markSum)} · บรรทัดประวัติที่จะลบ ${fmt(lines)} บรรทัด`)

  // ตราที่ชี้ไปใบทำจ่ายที่ไม่มีอยู่แล้ว / ใบทำจ่ายที่ไม่มีตรา — บอกไว้ให้รู้ (ล้างทั้งคู่อยู่ดี)
  const payIds = new Set(payments.map((p) => String(p._id)))
  const orphan = quotes.flatMap((q) => ["t1", "t2"].filter((k) => q.commissionPayouts?.[k] && !payIds.has(String(q.commissionPayouts[k].paymentId))).map((k) => `${q.quotationNo} ${k}`))
  if (orphan.length) console.log(`หมายเหตุ: ตราที่ไม่มีใบทำจ่ายคู่กัน ${orphan.length} งวด — ${orphan.join(", ")}`)

  console.log(`\nbackup → ${backupDir}`)

  if (!APPLY) {
    console.log("\n(dry-run — ยังไม่เขียนอะไรลง DB · ใส่ --apply เพื่อเขียนจริง)")
    process.exit(0)
  }

  // ── เขียนจริง ─────────────────────────────────────────────────────────────
  console.log("")
  const now = new Date().toISOString()
  let cleared = 0
  for (const q of quotes) {
    const r = await db.collection(QUOTES).updateOne(
      { _id: q._id },
      {
        $unset: { commissionPayouts: "" },
        $pull: { timeline: { action: { $regex: "^ทำจ่ายค่าคอมงวดที่" } } },
        $set: { updatedAt: now },
      },
    )
    cleared += r.modifiedCount
  }
  console.log(`${QUOTES.padEnd(20)} ปลดตรา ${fmt(cleared)} / ${fmt(quotes.length)} ใบ`)
  const del = payments.length
    ? await db.collection(PAYMENTS).deleteMany({ _id: { $in: payments.map((p) => p._id) } })
    : { deletedCount: 0 }
  console.log(`${PAYMENTS.padEnd(20)} ลบ ${fmt(del.deletedCount)} / ${fmt(payments.length)} ใบ`)

  // ── ยืนยันผล ─────────────────────────────────────────────────────────────
  const leftMarks = await db.collection(QUOTES).countDocuments(MARKED, { maxTimeMS: MAX_MS })
  const leftPays  = await db.collection(PAYMENTS).countDocuments({}, { maxTimeMS: MAX_MS })
  console.log(`\nตรวจซ้ำหลังเขียน: ตราจ่ายแล้วเหลือ ${leftMarks} ใบ · ใบทำจ่ายเหลือ ${leftPays} ใบ`)
  console.log(leftMarks === 0 && leftPays === 0 ? "✓ ทุกงวดกลับเป็นยังไม่ทำจ่ายแล้ว" : "✗ ยังเหลือค้าง — ตรวจอีกรอบ")
} finally {
  await client.close()
}
