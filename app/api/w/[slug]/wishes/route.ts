import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { guests, weddings, wishes } from '@/lib/db/schema'
import { and, eq, desc, ilike } from 'drizzle-orm'

async function getWedding(slug: string) {
  const [wedding] = await db.select().from(weddings).where(eq(weddings.slug, slug)).limit(1)
  return wedding
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const wedding = await getWedding(slug)
  if (!wedding) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const data = await db.select().from(wishes).where(eq(wishes.weddingId, wedding.id)).orderBy(desc(wishes.createdAt))
  return NextResponse.json(data)
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const wedding = await getWedding(slug)
  if (!wedding) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const { guestName, message, attendance, guestCode } = body
  const allowedAttendance = ['hadir', 'tidak_hadir', 'ragu']
  if (typeof guestName !== 'string' || !guestName.trim() || typeof message !== 'string' || !message.trim()) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  }
  if (guestCode && (typeof guestCode !== 'string' || guestCode.length > 160)) {
    return NextResponse.json({ error: 'Invalid guest code' }, { status: 400 })
  }
  if (guestCode && !allowedAttendance.includes(attendance)) {
    return NextResponse.json({ error: 'Attendance confirmation is required' }, { status: 400 })
  }
  if (attendance != null && !allowedAttendance.includes(attendance)) {
    return NextResponse.json({ error: 'Invalid attendance' }, { status: 400 })
  }

  const response = await db.transaction(async (tx) => {
    if (guestCode) {
      const [guest] = await tx.select({ id: guests.id }).from(guests)
        .where(and(eq(guests.weddingId, wedding.id), ilike(guests.invitationCode, guestCode)))
        .limit(1)
      if (!guest) return null

      await tx.update(guests).set({
        isAttended: attendance === 'hadir' ? 1 : attendance === 'tidak_hadir' ? 0 : null,
      }).where(and(eq(guests.id, guest.id), eq(guests.weddingId, wedding.id)))
    }

    const [newWish] = await tx.insert(wishes).values({
      weddingId: wedding.id,
      guestName: guestName.trim(),
      message: message.trim(),
      attendance: attendance || 'hadir',
    }).returning()
    return newWish
  })

  if (!response) return NextResponse.json({ error: 'Guest not found' }, { status: 404 })
  return NextResponse.json(response)
}
