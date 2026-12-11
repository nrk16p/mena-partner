import { NextRequest, NextResponse } from "next/server"
import { ObjectId } from "mongodb"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import clientPromise from "@/lib/mongo"
import { resolveRole } from "@/lib/roles"
import { isAdminRole } from "@/lib/rbac"
import { renderPdfmake } from "@/lib/pdfmake-printer"
import { BROKER_COLL } from "@/lib/broker-application"
import { brokerApplicationDocDef, brokerApplicationFileName, type BrokerApplicationDoc } from "@/lib/broker-application-pdf"

export const runtime = "nodejs"
export const maxDuration = 30
const DB = process.env.MONGO_DB ?? "mena_partner"

/** GET /api/quotations/brokers/[id]/export — ใบสมัครนายหน้า 1 ใบเป็น PDF (แนบเอกสารชุดจ่าย)
 *  มีเลขบัตร + เลขบัญชี → แอดมินเท่านั้น เหมือนหน้ารายการใบสมัคร */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: "bad id" }, { status: 400 })
  const session = await getServerSession(authOptions)
  const email = (session?.user?.email ?? "").trim().toLowerCase()
  if (!isAdminRole(await resolveRole(email))) return NextResponse.json({ error: "เฉพาะแอดมิน" }, { status: 403 })

  const db = (await clientPromise).db(DB)
  const doc = await db.collection(BROKER_COLL).findOne({ _id: new ObjectId(id) })
  if (!doc) return NextResponse.json({ error: "ไม่พบใบสมัครนี้" }, { status: 404 })
  const a = { ...doc, _id: String(doc._id) } as unknown as BrokerApplicationDoc

  const pdf = await renderPdfmake(brokerApplicationDocDef(a))
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(brokerApplicationFileName(a))}`,
      "Cache-Control": "private, no-store",
    },
  })
}
