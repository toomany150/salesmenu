// src/lib/prisma.ts

// 1. Prisma 클라이언트 로드 전 DATABASE_URL 환경변수 기본값 사전 보장
if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.trim()) {
  process.env.DATABASE_URL = 'file:./prisma/dev.db';
}

import { PrismaClient } from '@prisma/client';

function ensureDatabaseUrl(): string {
  const isVercel = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const currentUrl = process.env.DATABASE_URL?.trim();

  // 원격 PostgreSQL / MySQL 등의 URL이 명시되어 있는 경우
  if (currentUrl && !currentUrl.startsWith('file:')) {
    let optimizedUrl = currentUrl;
    // Supabase Pooler 최적화: 5432 포트(세션 모드)는 최대 15개 연결 제한으로 EMAXCONNSESSION 발생 위험이 있으므로
    // 트랜잭션 풀러 포트인 6543 및 pgbouncer=true, connection_limit=1로 자동 보정하여 무제한 안전 접속 보장
    if (optimizedUrl.includes('pooler.supabase.com:5432')) {
      optimizedUrl = optimizedUrl.replace('pooler.supabase.com:5432', 'pooler.supabase.com:6543');
    }
    if (optimizedUrl.includes('pooler.supabase.com:6543')) {
      if (!optimizedUrl.includes('pgbouncer=true')) {
        optimizedUrl += optimizedUrl.includes('?') ? '&pgbouncer=true' : '?pgbouncer=true';
      }
      if (!optimizedUrl.includes('connection_limit=')) {
        // Vercel 서버리스 다중 인스턴스가 Supabase 무료 연결 한도를 포화시키지 않도록 안전하게 제한
        optimizedUrl += isVercel ? '&connection_limit=3' : '&connection_limit=5';
      }
      if (!optimizedUrl.includes('pool_timeout=')) {
        optimizedUrl += '&pool_timeout=20';
      }
    }
    process.env.DATABASE_URL = optimizedUrl;
    return optimizedUrl;
  }

  // Vercel Serverless 환경: 루트 파일시스템은 읽기 전용이므로 /tmp에 SQLite 복사 및 탑재
  if (isVercel) {
    const tmpDbPath = '/tmp/dev.db';
    try {
      const fs = eval("require('fs')");
      const path = eval("require('path')");
      if (!fs.existsSync(tmpDbPath)) {
        const candidates = [
          path.join(process.cwd(), 'prisma', 'dev.db'),
          path.join(process.cwd(), 'prisma', 'seed.db'),
          path.resolve('./prisma/dev.db'),
          path.resolve('./prisma/seed.db'),
        ];
        for (const candidate of candidates) {
          if (fs.existsSync(candidate)) {
            try {
              fs.copyFileSync(candidate, tmpDbPath);
              break;
            } catch (copyErr) {
              console.warn('Failed to copy candidate db:', candidate, copyErr);
            }
          }
        }
      }
    } catch (e) {
      console.warn('Notice: Could not copy seed DB to /tmp:', e);
    }
    const vercelDbUrl = `file:${tmpDbPath}`;
    process.env.DATABASE_URL = vercelDbUrl;
    return vercelDbUrl;
  }

  // 로컬 개발 환경: prisma/dev.db 가 없으면 prisma/seed.db 에서 복사 및 절대 경로 반환
  try {
    const fs = eval("require('fs')");
    const path = eval("require('path')");
    const localDevDb = path.join(process.cwd(), 'prisma', 'dev.db');
    if (!fs.existsSync(localDevDb)) {
      const seedPath = path.join(process.cwd(), 'prisma', 'seed.db');
      if (fs.existsSync(seedPath)) {
        try {
          fs.copyFileSync(seedPath, localDevDb);
        } catch (copyErr) {
          console.warn('Failed to copy seed.db:', copyErr);
        }
      }
    }
    const absoluteDbUrl = `file:${localDevDb.replace(/\\/g, '/')}`;
    process.env.DATABASE_URL = absoluteDbUrl;
    return absoluteDbUrl;
  } catch (e) {}

  const localUrl = currentUrl || 'file:./dev.db';
  process.env.DATABASE_URL = localUrl;
  return localUrl;
}

const activeDbUrl = ensureDatabaseUrl();

const globalForPrisma = global as unknown as { prisma: PrismaClient; dbInitialized?: boolean };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    datasources: {
      db: {
        url: activeDbUrl,
      },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

// 프로덕션(Vercel warm 컨테이너)에서도 단일 PrismaClient 인스턴스 재사용하여 연결 풀 누수 방지
globalForPrisma.prisma = prisma;

/**
 * SQLite 데이터베이스 자가 치유(Self-healing) 및 누락 테이블/컬럼 자동 생성 함수
 * 어떤 환경(Vercel 서버리스 /tmp, 로컬 신규 환경 등)에서도
 * 'The table main.User does not exist' 오류를 원천 차단합니다.
 */
let isInitializingSchema = false;

export async function ensureDatabaseSchema(force = false): Promise<void> {
  if (!force && (globalForPrisma.dbInitialized || isInitializingSchema)) {
    return;
  }
  isInitializingSchema = true;

  try {
    // SQLite DB인지 확인
    if (activeDbUrl.startsWith('file:')) {
      // 1. User 테이블 존재 여부 확인
      const userTableCheck = await prisma.$queryRawUnsafe<any[]>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='User';"
      ).catch(() => []);

      if (!userTableCheck || userTableCheck.length === 0) {
        console.log('[DB Init] User 테이블이 없어 자동 생성을 시작합니다...');
        // User 테이블 생성
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "User" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "username" TEXT NOT NULL,
            "password" TEXT NOT NULL,
            "name" TEXT NOT NULL,
            "role" TEXT NOT NULL DEFAULT 'AGENT',
            "phone" TEXT,
            "isActive" BOOLEAN NOT NULL DEFAULT true,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);

        await prisma.$executeRawUnsafe(`
          CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");
        `);
        await prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");
        `);

        // 기본 관리자 및 소공 계정 자동 생성
        await prisma.$executeRawUnsafe(`
          INSERT OR IGNORE INTO "User" ("id", "username", "password", "name", "role", "phone", "isActive", "createdAt", "updatedAt")
          VALUES 
            ('usr-admin', 'admin', '159753tma#', '개업공인중개사 (대표)', 'ADMIN', '010-1234-5678', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
            ('usr-agent1', 'agent1', '1234', '김소공 실장', 'AGENT', '010-2345-6789', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
            ('usr-agent2', 'agent2', '1234', '이소공 실장', 'AGENT', '010-3456-7890', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
        `);
      }

      // 1-1. User 테이블 canAccessAllData 컬럼 자동 보정
      try {
        const userCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("User");`).catch(() => []);
        const existingUserCols = new Set(userCols ? userCols.map((c: any) => c.name) : []);
        if (!existingUserCols.has('canAccessAllData')) {
          await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "canAccessAllData" BOOLEAN DEFAULT 0;`);
        }
      } catch (userColErr) {}
      const logTableCheck = await prisma.$queryRawUnsafe<any[]>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='AccessLog';"
      ).catch(() => []);

      if (!logTableCheck || logTableCheck.length === 0) {
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "AccessLog" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "userId" TEXT,
            "userName" TEXT NOT NULL,
            "userRole" TEXT NOT NULL,
            "action" TEXT NOT NULL,
            "targetType" TEXT,
            "targetId" TEXT,
            "details" TEXT,
            "ipAddress" TEXT,
            "userAgent" TEXT,
            "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT "AccessLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
          );
        `);
        await prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "AccessLog_userId_idx" ON "AccessLog"("userId");
        `);
        await prisma.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS "AccessLog_action_idx" ON "AccessLog"("action");
        `);
      }

      // 3. Customer & Property 테이블의 추가 컬럼 자동 보정
      try {
        const custCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("Customer");`).catch(() => []);
        const existingCustCols = new Set(custCols ? custCols.map((c: any) => c.name) : []);
        if (!existingCustCols.has('assignedAgents')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "assignedAgents" TEXT;`);
        if (!existingCustCols.has('subType')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "subType" TEXT;`);
        if (!existingCustCols.has('price')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "price" REAL;`);
        if (!existingCustCols.has('negotiablePrice')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "negotiablePrice" REAL;`);
        if (!existingCustCols.has('deposit')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "deposit" REAL;`);
        if (!existingCustCols.has('negotiableDeposit')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "negotiableDeposit" REAL;`);
        if (!existingCustCols.has('monthlyRent')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "monthlyRent" REAL;`);
        if (!existingCustCols.has('negotiableMonthlyRent')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "negotiableMonthlyRent" REAL;`);
        if (!existingCustCols.has('premium')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "premium" REAL;`);
        if (!existingCustCols.has('negotiablePremium')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "negotiablePremium" REAL;`);
        if (!existingCustCols.has('transactionType')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "transactionType" TEXT;`);
        if (!existingCustCols.has('isPinned')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "isPinned" BOOLEAN DEFAULT false;`);
        if (!existingCustCols.has('receiptDate')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "receiptDate" DATETIME DEFAULT CURRENT_TIMESTAMP;`);
        if (!existingCustCols.has('inflowPath')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "inflowPath" TEXT;`);
        if (!existingCustCols.has('gender')) await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN "gender" TEXT;`);
      } catch (colErr) {}

      try {
        const propCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("Property");`).catch(() => []);
        const existingPropCols = new Set(propCols ? propCols.map((c: any) => c.name) : []);
        if (!existingPropCols.has('propertyName')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "propertyName" TEXT;`);
        if (!existingPropCols.has('inflowPath')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "inflowPath" TEXT;`);
        if (!existingPropCols.has('assignedAgents')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "assignedAgents" TEXT;`);
        if (!existingPropCols.has('negotiablePrice')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "negotiablePrice" REAL;`);
        if (!existingPropCols.has('negotiableDeposit')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "negotiableDeposit" REAL;`);
        if (!existingPropCols.has('negotiableMonthlyRent')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "negotiableMonthlyRent" REAL;`);
        if (!existingPropCols.has('collateral')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "collateral" TEXT;`);
        if (!existingPropCols.has('purchasePrice')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "purchasePrice" TEXT;`);
        if (!existingPropCols.has('currentMarketPrice')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "currentMarketPrice" TEXT;`);
        if (!existingPropCols.has('marketPriceBasis')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "marketPriceBasis" TEXT;`);
        if (!existingPropCols.has('ownerSameAsCustomer')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerSameAsCustomer" BOOLEAN DEFAULT 1;`);
        if (!existingPropCols.has('ownerCustomerId')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerCustomerId" TEXT;`);
        if (!existingPropCols.has('ownerName')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerName" TEXT;`);
        if (!existingPropCols.has('ownerGender')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerGender" TEXT;`);
        if (!existingPropCols.has('ownerPhone')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerPhone" TEXT;`);
        if (!existingPropCols.has('ownerCarrier')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "ownerCarrier" TEXT;`);
        if (!existingPropCols.has('advertisingPlatforms')) await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN "advertisingPlatforms" TEXT;`);
      } catch (colErr) {}

      // PostgreSQL 환경 대응 안전 마이그레이션 (ADD COLUMN IF NOT EXISTS)
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "propertyName" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerSameAsCustomer" BOOLEAN DEFAULT true;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerCustomerId" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerName" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerGender" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerPhone" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerCarrier" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "gender" TEXT;`).catch(() => {});
        await prisma.$executeRawUnsafe(`ALTER TABLE "ApartmentDetail" ADD COLUMN IF NOT EXISTS "pyeongType" TEXT;`).catch(() => {});
      } catch (pgColErr) {}

      try {
        const storeCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("StoreDetail");`).catch(() => []);
        const existingStoreCols = new Set(storeCols ? storeCols.map((c: any) => c.name) : []);
        if (!existingStoreCols.has('isVacantStore')) await prisma.$executeRawUnsafe(`ALTER TABLE "StoreDetail" ADD COLUMN "isVacantStore" BOOLEAN DEFAULT false;`);
        if (!existingStoreCols.has('previousTenantLicenseRevoked')) await prisma.$executeRawUnsafe(`ALTER TABLE "StoreDetail" ADD COLUMN "previousTenantLicenseRevoked" TEXT;`);
        if (!existingStoreCols.has('previousTenantBizRegRevoked')) await prisma.$executeRawUnsafe(`ALTER TABLE "StoreDetail" ADD COLUMN "previousTenantBizRegRevoked" TEXT;`);
        if (!existingStoreCols.has('monthlyRevenue')) await prisma.$executeRawUnsafe(`ALTER TABLE "StoreDetail" ADD COLUMN "monthlyRevenue" REAL;`);
        if (!existingStoreCols.has('leaseStatusList')) await prisma.$executeRawUnsafe(`ALTER TABLE "StoreDetail" ADD COLUMN "leaseStatusList" TEXT;`);
      } catch (colErr) {}

      try {
        const houseCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("HouseDetail");`).catch(() => []);
        const existingHouseCols = new Set(houseCols ? houseCols.map((c: any) => c.name) : []);
        if (!existingHouseCols.has('leaseStatusList')) await prisma.$executeRawUnsafe(`ALTER TABLE "HouseDetail" ADD COLUMN "leaseStatusList" TEXT;`);
      } catch (colErr) {}

      try {
        const demandCols = await prisma.$queryRawUnsafe<any[]>(`PRAGMA table_info("CustomerDemand");`).catch(() => []);
        const existingDemandCols = new Set(demandCols ? demandCols.map((c: any) => c.name) : []);
        if (!existingDemandCols.has('residenceType')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "residenceType" TEXT;`);
        if (!existingDemandCols.has('moveOutPlanDate')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "moveOutPlanDate" TEXT;`);
        if (!existingDemandCols.has('jeonseContractPeriod')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "jeonseContractPeriod" TEXT;`);
        if (!existingDemandCols.has('jeonseRemainingPeriod')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "jeonseRemainingPeriod" TEXT;`);
        if (!existingDemandCols.has('jeonseRenewalClaimUsed')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "jeonseRenewalClaimUsed" TEXT;`);
        if (!existingDemandCols.has('monthlyContractPeriod')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "monthlyContractPeriod" TEXT;`);
        if (!existingDemandCols.has('monthlyRemainingPeriod')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "monthlyRemainingPeriod" TEXT;`);
        if (!existingDemandCols.has('monthlyRenewalClaimUsed')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "monthlyRenewalClaimUsed" TEXT;`);
        if (!existingDemandCols.has('loanRequirement')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "loanRequirement" TEXT;`);
        if (!existingDemandCols.has('minPreferredArea')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "minPreferredArea" REAL;`);
        if (!existingDemandCols.has('minPreferredAreaPy')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "minPreferredAreaPy" REAL;`);
        if (!existingDemandCols.has('maxPreferredArea')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "maxPreferredArea" REAL;`);
        if (!existingDemandCols.has('maxPreferredAreaPy')) await prisma.$executeRawUnsafe(`ALTER TABLE "CustomerDemand" ADD COLUMN "maxPreferredAreaPy" REAL;`);
      } catch (colErr) {}
    } else {
      // 4. PostgreSQL (Supabase / Production) 환경:
      // 매 콜드 스타트마다 37개의 ALTER TABLE을 병렬 실행하면 Property 테이블에 ACCESS EXCLUSIVE LOCK이 연속으로 걸려
      // 일반 findUnique/SELECT/UPDATE 쿼리가 statement timeout(57014)으로 중단됩니다.
      // 따라서 information_schema.columns 1회 읽기 조회 후 실제로 누락된 컬럼이 있을 때만 최소 실행합니다.
      if (force) {
        const existingCols = await prisma.$queryRawUnsafe<Array<{ table_name: string; column_name: string }>>(`
          SELECT table_name, column_name
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN ('StoreDetail','HouseDetail','User','Customer','CustomerDemand','Property','ApartmentDetail')
        `).catch(() => []);
        const have = new Set(existingCols.map((c) => `${c.table_name}.${c.column_name}`));
        const pgMigrations: Array<[string, string]> = [
          ['StoreDetail.isVacantStore', `ALTER TABLE "StoreDetail" ADD COLUMN IF NOT EXISTS "isVacantStore" BOOLEAN DEFAULT false;`],
          ['StoreDetail.previousTenantLicenseRevoked', `ALTER TABLE "StoreDetail" ADD COLUMN IF NOT EXISTS "previousTenantLicenseRevoked" TEXT;`],
          ['StoreDetail.previousTenantBizRegRevoked', `ALTER TABLE "StoreDetail" ADD COLUMN IF NOT EXISTS "previousTenantBizRegRevoked" TEXT;`],
          ['StoreDetail.monthlyRevenue', `ALTER TABLE "StoreDetail" ADD COLUMN IF NOT EXISTS "monthlyRevenue" DOUBLE PRECISION;`],
          ['StoreDetail.leaseStatusList', `ALTER TABLE "StoreDetail" ADD COLUMN IF NOT EXISTS "leaseStatusList" TEXT;`],
          ['HouseDetail.leaseStatusList', `ALTER TABLE "HouseDetail" ADD COLUMN IF NOT EXISTS "leaseStatusList" TEXT;`],
          ['User.canAccessAllData', `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessAllData" BOOLEAN DEFAULT false;`],
          ['Customer.isPinned', `ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "isPinned" BOOLEAN DEFAULT false;`],
          ['Customer.inflowPath', `ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "inflowPath" TEXT;`],
          ['Customer.gender', `ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "gender" TEXT;`],
          ['CustomerDemand.residenceType', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "residenceType" TEXT;`],
          ['CustomerDemand.moveOutPlanDate', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "moveOutPlanDate" TEXT;`],
          ['CustomerDemand.jeonseContractPeriod', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "jeonseContractPeriod" TEXT;`],
          ['CustomerDemand.jeonseRemainingPeriod', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "jeonseRemainingPeriod" TEXT;`],
          ['CustomerDemand.jeonseRenewalClaimUsed', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "jeonseRenewalClaimUsed" TEXT;`],
          ['CustomerDemand.monthlyContractPeriod', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "monthlyContractPeriod" TEXT;`],
          ['CustomerDemand.monthlyRemainingPeriod', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "monthlyRemainingPeriod" TEXT;`],
          ['CustomerDemand.monthlyRenewalClaimUsed', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "monthlyRenewalClaimUsed" TEXT;`],
          ['CustomerDemand.loanRequirement', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "loanRequirement" TEXT;`],
          ['CustomerDemand.minPreferredArea', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "minPreferredArea" DOUBLE PRECISION;`],
          ['CustomerDemand.minPreferredAreaPy', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "minPreferredAreaPy" DOUBLE PRECISION;`],
          ['CustomerDemand.maxPreferredArea', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "maxPreferredArea" DOUBLE PRECISION;`],
          ['CustomerDemand.maxPreferredAreaPy', `ALTER TABLE "CustomerDemand" ADD COLUMN IF NOT EXISTS "maxPreferredAreaPy" DOUBLE PRECISION;`],
          ['Property.propertyName', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "propertyName" TEXT;`],
          ['Property.collateral', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "collateral" TEXT;`],
          ['Property.purchasePrice', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "purchasePrice" TEXT;`],
          ['Property.currentMarketPrice', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "currentMarketPrice" TEXT;`],
          ['Property.marketPriceBasis', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "marketPriceBasis" TEXT;`],
          ['Property.ownerSameAsCustomer', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerSameAsCustomer" BOOLEAN DEFAULT true;`],
          ['Property.ownerCustomerId', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerCustomerId" TEXT;`],
          ['Property.ownerName', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerName" TEXT;`],
          ['Property.ownerGender', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerGender" TEXT;`],
          ['Property.ownerPhone', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerPhone" TEXT;`],
          ['Property.ownerCarrier', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "ownerCarrier" TEXT;`],
          ['Property.inflowPath', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "inflowPath" TEXT;`],
          ['Property.advertisingPlatforms', `ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "advertisingPlatforms" TEXT;`],
          ['ApartmentDetail.pyeongType', `ALTER TABLE "ApartmentDetail" ADD COLUMN IF NOT EXISTS "pyeongType" TEXT;`],
        ];
        for (const [colKey, sql] of pgMigrations) {
          if (!have.has(colKey)) {
            await prisma.$executeRawUnsafe(sql).catch(() => {});
          }
        }
      }
    }

    globalForPrisma.dbInitialized = true;
  } catch (err) {
    console.error('[DB Init Error] 자동 스키마 점검 중 오류 (무시 가능):', err);
  } finally {
    isInitializingSchema = false;
  }
}

// 로컬 SQLite(file:) 환경에서만 최초 임포트 시 스키마 자동 보정 실행 (PostgreSQL 락 충돌 원천 차단)
if (activeDbUrl.startsWith('file:')) {
  ensureDatabaseSchema().catch(() => {});
}
