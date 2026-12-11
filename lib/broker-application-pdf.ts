import "server-only"
import { COMPANY } from "@/lib/contract-pdfmake-helpers"
import { seg } from "@/lib/pdfmake-printer"
import { COMMISSION_TIERS } from "@/lib/commission"
import { BROKER_CENTERS, BROKER_STATUS_LABEL, type BrokerStatus } from "@/lib/broker-application"

const INK = "#18181b", MUTED = "#71717a", RULE = "#d4d4d8", GOLD_DK = "#7A5C14"
const W = 483 // ความกว้างเนื้อหา A4 (595 − ขอบ 56×2)

/** ใบสมัครตามที่เก็บใน broker_applications (เอกสารเก่าบางใบไม่มีชื่อเล่น/อีเมล) */
export interface BrokerApplicationDoc {
  _id: string
  firstName: string
  lastName: string
  nickname?: string
  nationalId: string
  address: string
  phone: string
  email?: string
  lineId?: string
  position?: string
  company?: string
  bankAccountNo: string
  bankName: string
  bankAccountName?: string
  center: string
  centerOther?: string
  status: BrokerStatus
  reviewNote?: string
  reviewedBy?: string
  reviewedAt?: string
  createdAt: string
}

const thDate = (iso?: string) => {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" })
}
const fmtNid = (v: string) => v.replace(/^(\d)(\d{4})(\d{5})(\d{2})(\d)$/, "$1-$2-$3-$4-$5")
const fmtPhone = (v: string) => v.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3")

/** ชื่อไฟล์ตอนดาวน์โหลด — ไม่ใส่เลขบัตร/เลขบัญชี */
export const brokerApplicationFileName = (a: Pick<BrokerApplicationDoc, "firstName" | "lastName">) =>
  `ใบสมัครนายหน้า-${`${a.firstName} ${a.lastName}`.trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-")}.pdf`

/**
 * ใบสมัครนายหน้า / เซลล์ขายรถร่วม (pdfmake) — A4 หน้าเดียว เรียงข้อตามแบบฟอร์มกระดาษเดิม
 * ใช้แนบเอกสารชุดจ่ายค่าคอม · ข้อ 4–5 (เงื่อนไขจ่าย) ดึงอัตราจาก COMMISSION_TIERS ตัวเดียวกับหน้าค่าคอม
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function brokerApplicationDocDef(a: BrokerApplicationDoc): any {
  const label = (t: string) => ({ text: seg(t), color: MUTED, fontSize: 9.5 })
  // ช่องกรอก: ป้ายกำกับ + ค่า มีเส้นใต้เหมือนเส้นประในใบกระดาษ
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const field = (t: string, value: any, width: number | string = "*") => ({
    width,
    stack: [
      label(t),
      { text: value || "—", fontSize: 10.5, margin: [0, 0, 0, 1] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: typeof width === "number" ? width : 232, y2: 0, lineWidth: 0.4, lineColor: RULE }] },
    ],
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = (...cols: any[]) => ({ columns: cols, columnGap: 18, margin: [0, 0, 0, 4] })
  const section = (n: number, t: string) => ({ text: seg(`${n}. ${t}`), bold: true, fontSize: 11.5, margin: [0, 8, 0, 4] })
  const box = (on: boolean) => ({
    canvas: [
      { type: "rect", x: 0, y: 2, w: 9, h: 9, lineWidth: 0.7, lineColor: INK },
      ...(on ? [{ type: "polyline", lineWidth: 1.4, lineColor: INK, points: [{ x: 1.8, y: 6.5 }, { x: 4, y: 9 }, { x: 7.6, y: 3.6 }] }] : []),
    ],
    width: 13,
  })
  const centers = BROKER_CENTERS.flatMap((c) => [
    box(a.center === c.key),
    { text: seg(c.key === "other" && a.center === "other" && a.centerOther ? `อื่น ๆ: ${a.centerOther}` : c.label), width: "auto", margin: [0, 0, 16, 0] },
  ])

  const tiers = COMMISSION_TIERS.map((t, i) => {
    const from = i === 0 ? 1 : (COMMISSION_TIERS[i - 1].upTo ?? 0) + 1
    const range = t.upTo === null ? `รถคันที่ ${from} เป็นต้นไป` : `รถคันที่ ${from} ถึงคันที่ ${t.upTo}`
    return { text: seg(`5.${i + 1} ${range} ได้รับค่าคอมมิชชั่นในอัตราคันละ ${t.rate.toLocaleString("en-US")} บาท`) }
  })
  const fullName = `${a.firstName} ${a.lastName}`.trim()

  return {
    pageSize: "A4",
    pageMargins: [56, 36, 56, 44],
    info: { title: `ใบสมัครนายหน้า ${fullName}` },
    defaultStyle: { font: "Sarabun", fontSize: 10, lineHeight: 1.15, color: INK },
    footer: () => ({
      columns: [
        { text: seg(`${COMPANY.name} · พิมพ์จากระบบ Mena Partner จากข้อมูลที่ผู้สมัครกรอกผ่านหน้าเว็บ`), color: MUTED, fontSize: 8 },
        { text: `Ref ${a._id.slice(-8).toUpperCase()}`, alignment: "right", color: MUTED, fontSize: 8, width: 90 },
      ],
      margin: [56, 14, 56, 0],
    }),
    content: [
      { text: seg(COMPANY.name), fontSize: 13, bold: true, color: GOLD_DK, alignment: "center" },
      { text: seg("แบบฟอร์มใบสมัครเป็นนายหน้า หรือเซลล์ขายรถร่วม"), fontSize: 13, bold: true, alignment: "center", margin: [0, 3, 0, 0] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 0.8, lineColor: GOLD_DK }], margin: [0, 8, 0, 6] },
      { text: [{ text: seg("วันที่สมัคร  "), color: MUTED }, { text: seg(thDate(a.createdAt)), bold: true }], alignment: "right" },

      section(1, "ข้อมูลผู้สมัคร"),
      row(field("ชื่อ", seg(a.firstName + (a.nickname ? ` (${a.nickname})` : ""))), field("นามสกุล", seg(a.lastName))),
      row(field("เลขบัตรประชาชน 13 หลัก", fmtNid(a.nationalId)), field("เบอร์โทรศัพท์", fmtPhone(a.phone))),
      row(field("ที่อยู่ตามบัตรประชาชน", seg(a.address), W)),
      row(field("อีเมล", a.email ?? ""), field("LINE ID", a.lineId ?? "")),
      row(field("ตำแหน่งงาน", seg(a.position ?? "")), field("บริษัท", seg(a.company ?? ""))),

      section(2, "ข้อมูลการรับเงิน"),
      row(field("เลขที่บัญชี", a.bankAccountNo, 130), field("ธนาคาร", seg(a.bankName), 130), field("ชื่อบัญชี", seg(a.bankAccountName ?? ""), 187)),

      { columns: [{ text: seg("3. สังกัดศูนย์"), bold: true, fontSize: 11.5, width: "auto", margin: [0, 0, 14, 0] }, ...centers], margin: [0, 8, 0, 0] },

      section(4, "ขั้นตอนการจ่ายค่าคอมมิชชั่น"),
      { margin: [14, 0, 0, 0], stack: [
        { text: seg("4.1 บริษัทจะดำเนินการจ่ายค่าคอมมิชชั่นส่วนแรก 1,000 บาท เมื่อ พจร ปฏิบัติงานครบ 1 เดือน นับจากวันเริ่มวิ่งงาน") },
        { text: seg("4.2 บริษัทจะดำเนินการจ่ายค่าคอมมิชชั่นส่วนที่เหลือ เมื่อ พจร ปฏิบัติงานครบ 3 เดือน นับจากวันที่เริ่มวิ่งงาน") },
      ] },

      section(5, "หลักเกณฑ์การจ่ายค่าคอมมิชชั่น"),
      { margin: [14, 0, 0, 0], stack: [
        { text: seg("บริษัทกำหนดอัตราค่าคอมมิชชั่นแบบขั้นบันได (Tier Commission) โดยคำนวณตามจำนวนรถที่สามารถขายได้สะสม ดังนี้") },
        ...tiers,
        { text: seg(`5.${tiers.length + 1} กรณีที่นายหน้า หรือเซลล์ขายรถร่วม มียอดจำหน่ายสะสมตั้งแต่ 20 คันขึ้นไป ภายในโครงการหรือระยะเวลาที่บริษัทกำหนด จะได้รับเงินรางวัลพิเศษ (Top Seller Bonus) เพิ่มเติมอีกจำนวน 5,000 บาท`) },
      ] },

      section(6, "การยืนยันข้อมูล"),
      { margin: [14, 0, 0, 0], stack: [
        { columns: [box(true), { text: seg("ข้าพเจ้าขอยืนยันว่าข้อมูลเป็นความจริงทุกประการ") }] },
        { columns: [box(true), { text: seg(`ยินยอมให้${COMPANY.name} เก็บเลขบัตรประชาชน ที่อยู่ และเลขบัญชีนี้ เพื่อใช้จ่ายค่าคอมมิชชั่น`) }], margin: [0, 2, 0, 0] },
        { text: seg(`ผู้สมัครติ๊กยืนยันทั้งสองข้อผ่านหน้าเว็บเมื่อ ${thDate(a.createdAt)}`), color: MUTED, fontSize: 9, margin: [13, 2, 0, 0] },
      ] },

      { columns: [
        { width: "*", stack: [
          { text: [{ text: seg("ผลการพิจารณา  "), color: MUTED }, { text: seg(BROKER_STATUS_LABEL[a.status] ?? a.status), bold: true }] },
          ...(a.status !== "pending" ? [{ text: seg(`โดย ${a.reviewedBy || "—"} เมื่อ ${thDate(a.reviewedAt)}`), fontSize: 9, color: MUTED }] : []),
          ...(a.reviewNote ? [{ text: seg(`หมายเหตุ: ${a.reviewNote}`), fontSize: 9, color: MUTED }] : []),
        ] },
        { width: 210, stack: [
          { canvas: [{ type: "line", x1: 0, y1: 0, x2: 210, y2: 0, lineWidth: 0.5, lineColor: INK }] },
          { text: seg(`( ${fullName} )`), alignment: "center", margin: [0, 4, 0, 0] },
          { text: seg("ผู้สมัคร"), alignment: "center", fontSize: 9, color: MUTED },
        ] },
      ], margin: [0, 26, 0, 0], unbreakable: true },
    ],
  }
}
