import { NextRequest, NextResponse } from "next/server"
import { ObjectId } from "mongodb"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import clientPromise from "@/lib/mongo"
import { logActivity } from "@/lib/activity-log"
import { hasPerm } from "@/lib/rbac"
import { normPlate } from "@/lib/contract-docx"
import { REPRICE_LABEL, repriceFromPriceList, type PriceRowForReprice, type RepriceField } from "@/lib/contract-reprice"

const DB = process.env.MONGO_DB ?? "mena_partner"
type Ctx = { params: Promise<{ id: string }> }

/** ดึงราคาจากหน้าราคาขายเข้าสัญญา — GET = ดูตัวเลขเก่า/ใหม่ก่อน · POST = บันทึก (แอดมินเท่านั้น, เก็บ log) */
async function load(id: string) {
  if (!ObjectId.isValid(id)) return { error: NextResponse.json({ error: "id invalid" }, { status: 400 }) }
  const session = await getServerSession(authOptions)
  const role = (session?.user as { role?: string } | undefined)?.role
  if (!hasPerm(role, "lock")) return { error: NextResponse.json({ error: "ดึงราคาใหม่ได้เฉพาะแอดมิน" }, { status: 403 }) }
  const db = (await clientPromise).db(DB)
  const contract = await db.collection("contracts").findOne({ _id: new ObjectId(id) })
  if (!contract) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) }
  const plate = normPlate(contract.licensePlate as string)
  const prices = await db.collection("master_price_list").find({}, { projection: { licensePlate: 1, totalSalePrice: 1, downPayment: 1, downInstallmentCount: 1, financeInstallments: 1 } }).toArray()
  const price = plate ? prices.find((p) => normPlate(p.licensePlate as string) === plate) : undefined
  if (!price) return { error: NextResponse.json({ error: `ไม่พบราคาขายของทะเบียน ${contract.licensePlate ?? "-"} ในหน้าราคาขาย` }, { status: 404 }) }
  return { session, db, contract, price, ...repriceFromPriceList(contract, price as PriceRowForReprice) }
}

const view = (changes: Partial<Record<RepriceField, { from: number; to: number }>>) =>
  Object.entries(changes).map(([k, v]) => ({ key: k, label: REPRICE_LABEL[k as RepriceField], ...v }))

export async function GET(_req: NextRequest, { params }: Ctx) {
  const r = await load((await params).id)
  if ("error" in r) return r.error
  return NextResponse.json({ licensePlate: r.price.licensePlate, locked: !!r.contract.locked, changes: view(r.changes) })
}

export async function POST(_req: NextRequest, { params }: Ctx) {
  const r = await load((await params).id)
  if ("error" in r) return r.error
  if (r.contract.locked) {
    return NextResponse.json({ error: `สัญญาถูกล็อคโดย ${(r.contract.locked as { by?: string }).by ?? "แอดมิน"} — ปลดล็อคก่อนจึงจะดึงราคาใหม่ได้` }, { status: 423 })
  }
  if (Object.keys(r.changes).length === 0) return NextResponse.json({ ok: true, set: r.set, changes: [] })
  const now = new Date().toISOString()
  await r.db.collection("contracts").updateOne({ _id: r.contract._id }, { $set: { ...r.set, updatedAt: now } })
  await logActivity({
    entity: "contract",
    entityId: r.contract.contractCode as string,
    action: "reprice",
    changes: r.changes,
    editedBy: { email: r.session?.user?.email ?? "unknown", name: r.session?.user?.name ?? undefined },
  })
  return NextResponse.json({ ok: true, set: r.set, changes: view(r.changes) })
}
