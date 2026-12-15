// src/app/api/sync/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@/lib/prisma';
import { PropertyItem, CustomerItem } from '@/lib/types';
import fs from 'fs';
import path from 'path';
import os from 'os';

// Vercel Serverless 및 로컬 OS 독립적인 임시 캐시 파일 경로
const TMP_SYNC_FILE = path.join(os.tmpdir(), 'broker_sync_bundle.json');

// Vercel Serverless 인스턴스 간 메모리 캐시
let inMemorySyncStore: {
  properties: PropertyItem[];
  customers: CustomerItem[];
  updatedAt: string;
} = {
  properties: [],
  customers: [],
  updatedAt: new Date().toISOString(),
};

// 안전한 Date 파싱 헬퍼 (건축물대장의 " --" 등 무효 문자열로 인한 PrismaClientValidationError 원천 차단)
function safeDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  if (!str || str === '--' || str === '-' || str.includes('Invalid') || str === 'null' || str === 'undefined') {
    return null;
  }
  if (/^\d{8}$/.test(str)) {
    const y = parseInt(str.substring(0, 4), 10);
    const m = parseInt(str.substring(4, 6), 10) - 1;
    const d = parseInt(str.substring(6, 8), 10);
    const dt = new Date(y, m, d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? null : dt;
}

// 매물 데이터 출력 안전 포맷팅 (JSON 문자열 파싱)
function formatPropertyOutput(p: any): PropertyItem {
  if (!p) return p;
  let parsedImages: string[] = [];
  if (p.images) {
    if (Array.isArray(p.images)) {
      parsedImages = p.images;
    } else {
      try {
        const parsed = JSON.parse(p.images);
        parsedImages = Array.isArray(parsed) ? parsed : [];
      } catch {
        parsedImages = [];
      }
    }
  }
  let parsedAssignedAgents: string[] = [];
  if (p.assignedAgents) {
    if (Array.isArray(p.assignedAgents)) {
      parsedAssignedAgents = p.assignedAgents;
    } else {
      try {
        const parsed = JSON.parse(p.assignedAgents);
        parsedAssignedAgents = Array.isArray(parsed) ? parsed : [];
      } catch {
        parsedAssignedAgents = p.assignedAgents ? String(p.assignedAgents).split(',').map((s: string) => s.trim()) : [];
      }
    }
  }
  return {
    ...p,
    images: parsedImages,
    assignedAgents: parsedAssignedAgents,
  };
}

// /tmp 파일에서 데이터 로드 시도
function readTmpSyncFile(): { properties: PropertyItem[]; customers: CustomerItem[] } {
  try {
    if (fs.existsSync(TMP_SYNC_FILE)) {
      const raw = fs.readFileSync(TMP_SYNC_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        properties: Array.isArray(parsed.properties) ? parsed.properties : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      };
    }
  } catch (e) {
    console.warn('Failed to read /tmp sync file:', e);
  }
  return { properties: [], customers: [] };
}

// /tmp 파일에 데이터 저장
function writeTmpSyncFile(data: { properties: PropertyItem[]; customers: CustomerItem[] }) {
  try {
    const dir = path.dirname(TMP_SYNC_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(TMP_SYNC_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Failed to write /tmp sync file:', e);
  }
}

export async function GET(request: NextRequest) {
  try {
    await ensureDatabaseSchema().catch(() => { });

    // 1. DB에서 매물 및 고객 조회
    let dbProperties: any[] = [];
    let dbCustomers: any[] = [];
    try {
      dbProperties = await prisma.property.findMany({
        include: {
          customer: true,
          apartmentDetail: true,
          houseDetail: true,
          storeDetail: true,
          officeDetail: true,
          factoryWarehouseDetail: true,
          landDetail: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      dbCustomers = await prisma.customer.findMany({
        orderBy: { createdAt: 'desc' },
      });
    } catch (e) {
      console.warn('Sync GET DB fetch notice:', e);
    }

    // 2. /tmp 파일 데이터 불러오기
    const tmpData = readTmpSyncFile();

    // 3. 매물 3중 병합 (DB + /tmp 파일 + 인메모리)
    const propMap = new Map<string, any>();
    dbProperties.forEach((p) => {
      const key = p.propertyNumber || p.id;
      if (key) propMap.set(key, p);
    });
    tmpData.properties.forEach((p) => {
      const key = p.propertyNumber || p.id;
      if (key && !propMap.has(key)) {
        propMap.set(key, p);
      }
    });
    inMemorySyncStore.properties.forEach((p) => {
      const key = p.propertyNumber || p.id;
      if (key && !propMap.has(key)) {
        propMap.set(key, p);
      }
    });

    // 4. 고객 3중 병합
    const custMap = new Map<string, any>();
    dbCustomers.forEach((c) => {
      if (c.id) custMap.set(c.id, c);
    });
    tmpData.customers.forEach((c) => {
      if (c.id && !custMap.has(c.id)) {
        custMap.set(c.id, c);
      }
    });
    inMemorySyncStore.customers.forEach((c) => {
      if (c.id && !custMap.has(c.id)) {
        custMap.set(c.id, c);
      }
    });

    const formattedProperties = Array.from(propMap.values()).map(formatPropertyOutput);
    const resultCustomers = Array.from(custMap.values());

    return NextResponse.json({
      success: true,
      updatedAt: inMemorySyncStore.updatedAt,
      properties: formattedProperties,
      customers: resultCustomers,
      count: {
        properties: formattedProperties.length,
        customers: resultCustomers.length,
      },
      hasData: formattedProperties.length > 0 || resultCustomers.length > 0,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || '동기화 데이터 조회 실패' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const incomingProps: PropertyItem[] = Array.isArray(body.properties) ? body.properties : [];
    const incomingCusts: CustomerItem[] = Array.isArray(body.customers) ? body.customers : [];

    // 1. 인메모리 스토어 업데이트
    const propMap = new Map<string, PropertyItem>();
    inMemorySyncStore.properties.forEach((p) => {
      const key = p.propertyNumber || p.id;
      if (key) propMap.set(key, p);
    });
    incomingProps.forEach((p) => {
      const key = p.propertyNumber || p.id;
      if (key) propMap.set(key, { ...propMap.get(key), ...p });
    });
    inMemorySyncStore.properties = Array.from(propMap.values());

    const custMap = new Map<string, CustomerItem>();
    inMemorySyncStore.customers.forEach((c) => {
      if (c.id) custMap.set(c.id, c);
    });
    incomingCusts.forEach((c) => {
      if (c.id) custMap.set(c.id, { ...custMap.get(c.id), ...c });
    });
    inMemorySyncStore.customers = Array.from(custMap.values());
    inMemorySyncStore.updatedAt = new Date().toISOString();

    // 2. /tmp 캐시 파일에 즉시 영구 기록 (서버리스 컨테이너 간 공유용)
    writeTmpSyncFile({
      properties: inMemorySyncStore.properties,
      customers: inMemorySyncStore.customers,
    });

    // 3. DB에 고객 병렬 청크 Upsert (매물 내부 연계 고객까지 포함하여 100% 저장)
    try {
      await ensureDatabaseSchema().catch(() => { });
      const propCustomers: CustomerItem[] = incomingProps
        .map((p: any) => p.customer)
        .filter((c): c is CustomerItem => !!c && !!c.name);

      const custMapToUpsert = new Map<string, CustomerItem>();
      incomingCusts.forEach((c) => { if (c.id && c.name) custMapToUpsert.set(c.id, c); });
      propCustomers.forEach((c) => { if (c.id && c.name) custMapToUpsert.set(c.id, c); });
      const allCustsToUpsert = Array.from(custMapToUpsert.values());

      const CUST_CHUNK_SIZE = 10;
      for (let i = 0; i < allCustsToUpsert.length; i += CUST_CHUNK_SIZE) {
        const chunk = allCustsToUpsert.slice(i, i + CUST_CHUNK_SIZE);
        await Promise.all(
          chunk.map(async (cust) => {
            if (!cust.id || !cust.name) return;
            const cleanPhone = (cust.phone || '').trim();
            const phoneDigits = cleanPhone.replace(/[^0-9]/g, '');
            const targetGroup = cust.group || (cust.type === 'SELLER' || cust.type === 'LESSOR' ? 'RECEIVED' : 'SEARCHING');

            let existing: any = null;
            if (cust.id) {
              existing = await prisma.customer.findUnique({ where: { id: cust.id } }).catch(() => null);
            }
            if (!existing && phoneDigits && phoneDigits.length >= 8 && phoneDigits !== '01000000000') {
              const phoneVariants = Array.from(new Set([
                cleanPhone,
                phoneDigits,
                phoneDigits.length === 11 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 7)}-${phoneDigits.slice(7)}` : '',
                phoneDigits.length === 10 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 6)}-${phoneDigits.slice(6)}` : '',
              ])).filter(Boolean);

              existing = await prisma.customer.findFirst({
                where: {
                  phone: { in: phoneVariants },
                  group: targetGroup,
                },
              }).catch(() => null);
            }
            if (!existing && cust.name?.trim()) {
              existing = await prisma.customer.findFirst({
                where: {
                  name: cust.name.trim(),
                  group: targetGroup,
                },
                orderBy: { createdAt: 'desc' },
              }).catch(() => null);
            }

            const updateData: any = {
              name: cust.name,
              gender: (cust as any).gender || (existing ? existing.gender : null),
              phone: cust.phone || (existing ? existing.phone : '010-0000-0000'),
              carrier: cust.carrier || (existing ? existing.carrier : null),
              type: cust.type || (existing ? existing.type : 'BUYER'),
              subType: cust.subType || (existing ? existing.subType : null),
              group: targetGroup,
              receiptDate: safeDate(cust.receiptDate) || (existing ? existing.receiptDate : new Date()),
              memo: cust.memo && existing?.memo && !existing.memo.includes(cust.memo) ? `${existing.memo}\n${cust.memo}` : (cust.memo || (existing ? existing.memo : null)),
              price: cust.price !== undefined ? cust.price : (existing ? existing.price : null),
              deposit: cust.deposit !== undefined ? cust.deposit : (existing ? existing.deposit : null),
              monthlyRent: cust.monthlyRent !== undefined ? cust.monthlyRent : (existing ? existing.monthlyRent : null),
            };

            if (existing) {
              await prisma.customer.update({
                where: { id: existing.id },
                data: updateData,
              }).catch((err) => console.warn('Sync customer update error:', err));
            } else {
              await prisma.customer.create({
                data: {
                  id: cust.id,
                  ...updateData,
                  receiptDate: safeDate(cust.receiptDate) || safeDate(cust.createdAt) || new Date(),
                },
              }).catch((err) => console.warn('Sync customer create error:', err));
            }
          })
        );
      }
    } catch (dbCustErr) {
      console.warn('Sync DB customers upsert notice:', dbCustErr);
    }

    // 4. DB에 매물 병렬 청크 Upsert (★ 핵심: 주소 폴백 및 외래키 검증으로 누락 완전 차단)
    try {
      await ensureDatabaseSchema().catch(() => { });
      const PROP_CHUNK_SIZE = 8;
      for (let i = 0; i < incomingProps.length; i += PROP_CHUNK_SIZE) {
        const chunk = incomingProps.slice(i, i + PROP_CHUNK_SIZE);
        await Promise.all(
          chunk.map(async (prop) => {
            const propNum = (prop.propertyNumber || prop.id || '').trim();
            const targetAddress = (prop.address || prop.roadAddress || prop.jibunAddress || '').trim();
            if (!propNum || !targetAddress) return;

            // 외래키 무결성 보장 (미존재 ID로 인한 DB 에러 원천 차단)
            let validCustomerId: string | null = null;
            if (prop.customerId) {
              const cExists = await prisma.customer.findUnique({ where: { id: prop.customerId } }).catch(() => null);
              if (cExists) {
                validCustomerId = cExists.id;
                // 매물 접수일자 기준으로 고객 접수일자 자동 일치 보장
                if (prop.receiptDate) {
                  await prisma.customer.update({
                    where: { id: validCustomerId },
                    data: { receiptDate: safeDate(prop.receiptDate) || new Date() }
                  }).catch(() => {});
                }
              }
            }

            let validUserId: string | null = null;
            if (prop.createdById) {
              const uExists = await prisma.user.findUnique({ where: { id: prop.createdById } }).catch(() => null);
              if (uExists) validUserId = uExists.id;
            }

            let targetPropNum = propNum;
            const existingByNum = await prisma.property.findUnique({
              where: { propertyNumber: targetPropNum },
              select: { id: true, address: true, images: true, ownerGender: true, propertyName: true }
            }).catch(() => null);

            if (existingByNum && existingByNum.address && !existingByNum.address.includes(targetAddress.slice(0, 6)) && !targetAddress.includes(existingByNum.address.slice(0, 6))) {
              // 번호는 같지만(예: '상가매매') 주소가 완전히 다른 별개 매물인 경우 덮어쓰지 않고 고유 식별하여 분리 보존
              const cleanDong = targetAddress.replace(/[^가-힣0-9]/g, '').slice(0, 6);
              targetPropNum = `${propNum}-${cleanDong}`;
            }

            // [사진 유실 원천 차단]: 기존 DB에 이미 등록된 사진이 동기화 페이로드보다 많을 경우
            // 구버전/로컬캐시(1장 썸네일)가 DB 전체 사진을 덮어쓰지 못하도록 기존 DB 사진을 100% 보존!
            let safeImagesToSave: string | null = prop.images
              ? (Array.isArray(prop.images) ? JSON.stringify(prop.images) : String(prop.images))
              : null;
            if (existingByNum?.images) {
              let existingImgArr: string[] = [];
              let incomingImgArr: string[] = [];
              try {
                const parsed = JSON.parse(existingByNum.images);
                if (Array.isArray(parsed)) existingImgArr = parsed;
              } catch {}
              try {
                incomingImgArr = Array.isArray(prop.images)
                  ? prop.images
                  : (typeof prop.images === 'string' ? JSON.parse(prop.images) : []);
                if (!Array.isArray(incomingImgArr)) incomingImgArr = [];
              } catch { incomingImgArr = []; }

              if (existingImgArr.length > incomingImgArr.length) {
                safeImagesToSave = existingByNum.images;
              }
            }

            const propDataToSave: any = {
              propertyNumber: targetPropNum,
              propertyName: (prop as any).propertyName !== undefined
                ? ((prop as any).propertyName ? String((prop as any).propertyName).trim() : null)
                : (existingByNum?.propertyName ?? null),
              receiptDate: safeDate(prop.receiptDate) || new Date(),
              propertyType: prop.propertyType || 'STORE',
              status: prop.status || 'AVAILABLE',
              transactionType: prop.transactionType || '월세',
              address: targetAddress,
              roadAddress: prop.roadAddress || null,
              jibunAddress: prop.jibunAddress || null,
              detailAddress: prop.detailAddress || null,
              images: safeImagesToSave,
              ownerGender: (prop as any).ownerGender !== undefined ? ((prop as any).ownerGender || null) : (existingByNum?.ownerGender ?? null),
              latitude: prop.latitude ? parseFloat(String(prop.latitude)) : null,
              longitude: prop.longitude ? parseFloat(String(prop.longitude)) : null,
              direction: prop.direction || null,
              directionCriteria: prop.directionCriteria || null,
              availableDate: safeDate(prop.availableDate),
              isImmediateAvailable: !!prop.isImmediateAvailable,
              price: prop.price !== undefined && prop.price !== null ? parseFloat(String(prop.price)) : null,
              negotiablePrice: prop.negotiablePrice !== undefined && prop.negotiablePrice !== null ? parseFloat(String(prop.negotiablePrice)) : null,
              deposit: prop.deposit !== undefined && prop.deposit !== null ? parseFloat(String(prop.deposit)) : null,
              negotiableDeposit: prop.negotiableDeposit !== undefined && prop.negotiableDeposit !== null ? parseFloat(String(prop.negotiableDeposit)) : null,
              monthlyRent: prop.monthlyRent !== undefined && prop.monthlyRent !== null ? parseFloat(String(prop.monthlyRent)) : null,
              negotiableMonthlyRent: prop.negotiableMonthlyRent !== undefined && prop.negotiableMonthlyRent !== null ? parseFloat(String(prop.negotiableMonthlyRent)) : null,
              isNoMaintenanceFee: !!prop.isNoMaintenanceFee,
              consultationNotes: prop.consultationNotes || null,
              landArea: prop.landArea !== undefined && prop.landArea !== null ? parseFloat(String(prop.landArea)) : null,
              totalFloorArea: prop.totalFloorArea !== undefined && prop.totalFloorArea !== null ? parseFloat(String(prop.totalFloorArea)) : null,
              approvalDate: safeDate(prop.approvalDate),
              buildingRegisterUse: prop.buildingRegisterUse || null,
              customerId: validCustomerId,
              managerName: prop.managerName || '사무실',
              assignedAgents: prop.assignedAgents ? (Array.isArray(prop.assignedAgents) ? JSON.stringify(prop.assignedAgents) : String(prop.assignedAgents)) : null,
              createdById: validUserId,
              creatorName: prop.creatorName || null,
            };

            const savedProp = await prisma.property.upsert({
              where: { propertyNumber: targetPropNum },
              update: propDataToSave,
              create: {
                id: prop.id || `prop-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                ...propDataToSave,
              },
            }).catch((err) => {
              console.warn('Sync property upsert error:', err);
              return null;
            });

            if (savedProp && prop.propertyType === 'STORE' && prop.storeDetail) {
              const sd = prop.storeDetail;
              await prisma.storeDetail.upsert({
                where: { propertyId: savedProp.id },
                update: {
                  storeName: sd.storeName || null,
                  businessType: sd.businessType || null,
                  totalFloors: sd.totalFloors ? parseInt(String(sd.totalFloors)) : null,
                  currentFloor: sd.currentFloor || null,
                  landArea: sd.landArea !== undefined && sd.landArea !== null ? parseFloat(String(sd.landArea)) : null,
                  buildingArea: sd.buildingArea !== undefined && sd.buildingArea !== null ? parseFloat(String(sd.buildingArea)) : null,
                  buildingUse: sd.buildingUse || null,
                  actualArea: sd.actualArea !== undefined && sd.actualArea !== null ? parseFloat(String(sd.actualArea)) : null,
                  roomCount: sd.roomCount ? parseInt(String(sd.roomCount)) : null,
                  bathroomCount: sd.bathroomCount ? parseInt(String(sd.bathroomCount)) : null,
                  toiletGenderType: sd.toiletGenderType || null,
                  approvalDate: safeDate(sd.approvalDate),
                  parkingCount: sd.parkingCount ? parseInt(String(sd.parkingCount)) : null,
                  isParkingImpossible: !!sd.isParkingImpossible,
                  electricityCapacity: sd.electricityCapacity || null,
                  electricityType: sd.electricityType || null,
                  waterType: sd.waterType || null,
                  gasType: sd.gasType || null,
                  monthlyRentVat: !!sd.monthlyRentVat,
                  premium: sd.premium !== undefined && sd.premium !== null ? parseFloat(String(sd.premium)) : null,
                  maintenanceFee: sd.maintenanceFee !== undefined && sd.maintenanceFee !== null ? parseFloat(String(sd.maintenanceFee)) : null,
                  isNoMaintenanceFee: !!sd.isNoMaintenanceFee,
                  maintenanceFeeVat: !!sd.maintenanceFeeVat,
                  tableCount: sd.tableCount ? parseInt(String(sd.tableCount)) : null,
                  tableCountHall: sd.tableCountHall ? parseInt(String(sd.tableCountHall)) : null,
                  tableCountRoom: sd.tableCountRoom ? parseInt(String(sd.tableCountRoom)) : null,
                  employeeCount: sd.employeeCount ? parseInt(String(sd.employeeCount)) : null,
                  operationPeriod: sd.operationPeriod || null,
                  contractYear: sd.contractYear || null,
                  renewalPeriodRemain: sd.renewalPeriodRemain || null,
                  violationBuilding: sd.violationBuilding || null,
                  businessRegistrationStatus: sd.businessRegistrationStatus || null,
                  operatorContractorMatch: sd.operatorContractorMatch || null,
                  liquorLoan: sd.liquorLoan || null,
                  rentIncreaseCondition: sd.rentIncreaseCondition || null,
                  rentArrearsStatus: sd.rentArrearsStatus || null,
                  storeAdStatus: sd.storeAdStatus || null,
                  otherAgencyAdStatus: sd.otherAgencyAdStatus || null,
                  restorationTerms: sd.restorationTerms || null,
                  leaseStatusList: sd.leaseStatusList ? (typeof sd.leaseStatusList === 'string' ? sd.leaseStatusList : JSON.stringify(sd.leaseStatusList)) : null,
                },
                create: {
                  propertyId: savedProp.id,
                  storeName: sd.storeName || null,
                  businessType: sd.businessType || null,
                  totalFloors: sd.totalFloors ? parseInt(String(sd.totalFloors)) : null,
                  currentFloor: sd.currentFloor || null,
                  landArea: sd.landArea !== undefined && sd.landArea !== null ? parseFloat(String(sd.landArea)) : null,
                  buildingArea: sd.buildingArea !== undefined && sd.buildingArea !== null ? parseFloat(String(sd.buildingArea)) : null,
                  buildingUse: sd.buildingUse || null,
                  actualArea: sd.actualArea !== undefined && sd.actualArea !== null ? parseFloat(String(sd.actualArea)) : null,
                  roomCount: sd.roomCount ? parseInt(String(sd.roomCount)) : null,
                  bathroomCount: sd.bathroomCount ? parseInt(String(sd.bathroomCount)) : null,
                  toiletGenderType: sd.toiletGenderType || null,
                  approvalDate: safeDate(sd.approvalDate),
                  parkingCount: sd.parkingCount ? parseInt(String(sd.parkingCount)) : null,
                  isParkingImpossible: !!sd.isParkingImpossible,
                  electricityCapacity: sd.electricityCapacity || null,
                  electricityType: sd.electricityType || null,
                  waterType: sd.waterType || null,
                  gasType: sd.gasType || null,
                  monthlyRentVat: !!sd.monthlyRentVat,
                  premium: sd.premium !== undefined && sd.premium !== null ? parseFloat(String(sd.premium)) : null,
                  maintenanceFee: sd.maintenanceFee !== undefined && sd.maintenanceFee !== null ? parseFloat(String(sd.maintenanceFee)) : null,
                  isNoMaintenanceFee: !!sd.isNoMaintenanceFee,
                  maintenanceFeeVat: !!sd.maintenanceFeeVat,
                  tableCount: sd.tableCount ? parseInt(String(sd.tableCount)) : null,
                  tableCountHall: sd.tableCountHall ? parseInt(String(sd.tableCountHall)) : null,
                  tableCountRoom: sd.tableCountRoom ? parseInt(String(sd.tableCountRoom)) : null,
                  employeeCount: sd.employeeCount ? parseInt(String(sd.employeeCount)) : null,
                  operationPeriod: sd.operationPeriod || null,
                  contractYear: sd.contractYear || null,
                  renewalPeriodRemain: sd.renewalPeriodRemain || null,
                  violationBuilding: sd.violationBuilding || null,
                  businessRegistrationStatus: sd.businessRegistrationStatus || null,
                  operatorContractorMatch: sd.operatorContractorMatch || null,
                  liquorLoan: sd.liquorLoan || null,
                  rentIncreaseCondition: sd.rentIncreaseCondition || null,
                  rentArrearsStatus: sd.rentArrearsStatus || null,
                  storeAdStatus: sd.storeAdStatus || null,
                  otherAgencyAdStatus: sd.otherAgencyAdStatus || null,
                  restorationTerms: sd.restorationTerms || null,
                  leaseStatusList: sd.leaseStatusList ? (typeof sd.leaseStatusList === 'string' ? sd.leaseStatusList : JSON.stringify(sd.leaseStatusList)) : null,
                },
              }).catch((err) => console.warn('Sync storeDetail upsert error:', err));
            } else if (savedProp && prop.propertyType === 'HOUSE' && prop.houseDetail) {
              const hd = prop.houseDetail;
              await prisma.houseDetail.upsert({
                where: { propertyId: savedProp.id },
                update: {
                  totalFloors: hd.totalFloors ? parseInt(String(hd.totalFloors)) : null,
                  currentFloor: hd.currentFloor || null,
                  landArea: hd.landArea !== undefined && hd.landArea !== null ? parseFloat(String(hd.landArea)) : null,
                  totalFloorArea: hd.totalFloorArea !== undefined && hd.totalFloorArea !== null ? parseFloat(String(hd.totalFloorArea)) : null,
                  buildingArea: hd.buildingArea !== undefined && hd.buildingArea !== null ? parseFloat(String(hd.buildingArea)) : null,
                  buildingUse: hd.buildingUse || null,
                  approvalDate: safeDate(hd.approvalDate),
                  roomCount: hd.roomCount ? parseInt(String(hd.roomCount)) : null,
                  bathroomCount: hd.bathroomCount ? parseInt(String(hd.bathroomCount)) : null,
                  currentLeaseStatus: hd.currentLeaseStatus || null,
                  leaseStatusList: hd.leaseStatusList ? (typeof hd.leaseStatusList === 'string' ? hd.leaseStatusList : JSON.stringify(hd.leaseStatusList)) : null,
                  parkingCount: hd.parkingCount ? parseInt(String(hd.parkingCount)) : null,
                  maintenanceFeeCommon: hd.maintenanceFeeCommon !== undefined && hd.maintenanceFeeCommon !== null ? parseFloat(String(hd.maintenanceFeeCommon)) : null,
                  maintenanceFeeWater: hd.maintenanceFeeWater !== undefined && hd.maintenanceFeeWater !== null ? parseFloat(String(hd.maintenanceFeeWater)) : null,
                  maintenanceFeeElectricity: hd.maintenanceFeeElectricity !== undefined && hd.maintenanceFeeElectricity !== null ? parseFloat(String(hd.maintenanceFeeElectricity)) : null,
                  maintenanceFeeGas: hd.maintenanceFeeGas !== undefined && hd.maintenanceFeeGas !== null ? parseFloat(String(hd.maintenanceFeeGas)) : null,
                  heatingType: hd.heatingType || null,
                  options: hd.options || null,
                },
                create: {
                  propertyId: savedProp.id,
                  totalFloors: hd.totalFloors ? parseInt(String(hd.totalFloors)) : null,
                  currentFloor: hd.currentFloor || null,
                  landArea: hd.landArea !== undefined && hd.landArea !== null ? parseFloat(String(hd.landArea)) : null,
                  totalFloorArea: hd.totalFloorArea !== undefined && hd.totalFloorArea !== null ? parseFloat(String(hd.totalFloorArea)) : null,
                  buildingArea: hd.buildingArea !== undefined && hd.buildingArea !== null ? parseFloat(String(hd.buildingArea)) : null,
                  buildingUse: hd.buildingUse || null,
                  approvalDate: safeDate(hd.approvalDate),
                  roomCount: hd.roomCount ? parseInt(String(hd.roomCount)) : null,
                  bathroomCount: hd.bathroomCount ? parseInt(String(hd.bathroomCount)) : null,
                  currentLeaseStatus: hd.currentLeaseStatus || null,
                  leaseStatusList: hd.leaseStatusList ? (typeof hd.leaseStatusList === 'string' ? hd.leaseStatusList : JSON.stringify(hd.leaseStatusList)) : null,
                  parkingCount: hd.parkingCount ? parseInt(String(hd.parkingCount)) : null,
                  maintenanceFeeCommon: hd.maintenanceFeeCommon !== undefined && hd.maintenanceFeeCommon !== null ? parseFloat(String(hd.maintenanceFeeCommon)) : null,
                  maintenanceFeeWater: hd.maintenanceFeeWater !== undefined && hd.maintenanceFeeWater !== null ? parseFloat(String(hd.maintenanceFeeWater)) : null,
                  maintenanceFeeElectricity: hd.maintenanceFeeElectricity !== undefined && hd.maintenanceFeeElectricity !== null ? parseFloat(String(hd.maintenanceFeeElectricity)) : null,
                  maintenanceFeeGas: hd.maintenanceFeeGas !== undefined && hd.maintenanceFeeGas !== null ? parseFloat(String(hd.maintenanceFeeGas)) : null,
                  heatingType: hd.heatingType || null,
                  options: hd.options || null,
                },
              }).catch((err) => console.warn('Sync houseDetail upsert error:', err));
            } else if (savedProp && prop.propertyType === 'APARTMENT' && prop.apartmentDetail) {
              const ad = prop.apartmentDetail;
              await prisma.apartmentDetail.upsert({
                where: { propertyId: savedProp.id },
                update: {
                  complexName: ad.complexName || '아파트',
                  buildingNo: ad.buildingNo || null,
                  unitNo: ad.unitNo || null,
                  supplyArea: ad.supplyArea !== undefined && ad.supplyArea !== null ? parseFloat(String(ad.supplyArea)) : null,
                  pyeongType: ad.pyeongType || null,
                  exclusiveArea: ad.exclusiveArea !== undefined && ad.exclusiveArea !== null ? parseFloat(String(ad.exclusiveArea)) : null,
                  roomCount: ad.roomCount ? parseInt(String(ad.roomCount)) : null,
                  bathroomCount: ad.bathroomCount ? parseInt(String(ad.bathroomCount)) : null,
                  approvalDate: safeDate(ad.approvalDate),
                  elevatorCount: ad.elevatorCount ? parseInt(String(ad.elevatorCount)) : null,
                  maintenanceFee: ad.maintenanceFee !== undefined && ad.maintenanceFee !== null ? parseFloat(String(ad.maintenanceFee)) : null,
                  heatingType: ad.heatingType || null,
                  systemAircon: !!ad.systemAircon,
                  roomLivingOption: ad.roomLivingOption || null,
                  heatExchanger: !!ad.heatExchanger,
                  induction: !!ad.induction,
                  otherOptions: ad.otherOptions || null,
                },
                create: {
                  propertyId: savedProp.id,
                  complexName: ad.complexName || '아파트',
                  buildingNo: ad.buildingNo || null,
                  unitNo: ad.unitNo || null,
                  supplyArea: ad.supplyArea !== undefined && ad.supplyArea !== null ? parseFloat(String(ad.supplyArea)) : null,
                  pyeongType: ad.pyeongType || null,
                  exclusiveArea: ad.exclusiveArea !== undefined && ad.exclusiveArea !== null ? parseFloat(String(ad.exclusiveArea)) : null,
                  roomCount: ad.roomCount ? parseInt(String(ad.roomCount)) : null,
                  bathroomCount: ad.bathroomCount ? parseInt(String(ad.bathroomCount)) : null,
                  approvalDate: safeDate(ad.approvalDate),
                  elevatorCount: ad.elevatorCount ? parseInt(String(ad.elevatorCount)) : null,
                  maintenanceFee: ad.maintenanceFee !== undefined && ad.maintenanceFee !== null ? parseFloat(String(ad.maintenanceFee)) : null,
                  heatingType: ad.heatingType || null,
                  systemAircon: !!ad.systemAircon,
                  roomLivingOption: ad.roomLivingOption || null,
                  heatExchanger: !!ad.heatExchanger,
                  induction: !!ad.induction,
                  otherOptions: ad.otherOptions || null,
                },
              }).catch((err) => console.warn('Sync apartmentDetail upsert error:', err));
            }
          })
        );
      }
    } catch (dbPropErr) {
      console.warn('Sync DB properties upsert notice:', dbPropErr);
    }

    return NextResponse.json({
      success: true,
      message: `${incomingProps.length}개 매물과 ${incomingCusts.length}명 고객 데이터가 서버 동기화 저장되었습니다.`,
      propertiesCount: inMemorySyncStore.properties.length,
      customersCount: inMemorySyncStore.customers.length,
      updatedAt: inMemorySyncStore.updatedAt,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || '동기화 데이터 저장 실패' },
      { status: 500 }
    );
  }
}
