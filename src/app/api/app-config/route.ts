// src/app/api/app-config/route.ts
// 모든 PC/기기 간 공용 설정(권한자 목록 등) 실시간 동기화 API

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function ensureAppConfigTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "AppConfig" (
      "key" TEXT PRIMARY KEY,
      "value" TEXT NOT NULL,
      "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `).catch(() => {});
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const key = (searchParams.get('key') || 'custom_agents').trim();
    await ensureAppConfigTable();

    const rows = await prisma.$queryRawUnsafe<Array<{ key: string; value: string }>>(
      `SELECT "key", "value" FROM "AppConfig" WHERE "key" = $1 LIMIT 1`,
      key
    ).catch(() => []);

    if (!rows || rows.length === 0) {
      return NextResponse.json(
        { key, value: null },
        { headers: { 'Cache-Control': 'private, no-cache, no-store, must-revalidate' } }
      );
    }

    let parsed: any = rows[0].value;
    try {
      parsed = JSON.parse(rows[0].value);
    } catch {}

    return NextResponse.json(
      { key: rows[0].key, value: parsed },
      { headers: { 'Cache-Control': 'private, no-cache, no-store, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message || '설정 조회 실패' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const key = String(body.key || 'custom_agents').trim();
    const valueStr = typeof body.value === 'string' ? body.value : JSON.stringify(body.value ?? null);
    await ensureAppConfigTable();

    await prisma.$executeRawUnsafe(
      `INSERT INTO "AppConfig" ("key", "value", "updatedAt")
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = CURRENT_TIMESTAMP`,
      key,
      valueStr
    );

    return NextResponse.json({ success: true, key });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || '설정 저장 실패' }, { status: 500 });
  }
}
