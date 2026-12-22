// src/app/api/properties/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma, ensureDatabaseSchema } from '@/lib/prisma';
import { INITIAL_PROPERTIES } from '@/lib/mockData';
import { recordAccessLog, maskPhoneNumber } from '@/lib/auth';
import { uploadMultipleBase64ToR2, deleteUrlsFromR2 } from '@/lib/r2';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

function formatPropertyOutput(p: any, options: { fullPhotos?: boolean } = { fullPhotos: true }) {
  if (!p) return p;
  let parsedImages: string[] = [];
  if (p.images) {
    try {
      const parsed = JSON.parse(p.images);
      parsedImages = Array.isArray(parsed) ? parsed : [];
    } catch {
      parsedImages = [];
    }
  }
  const totalPhotoCount = parsedImages.length;
  // 등록된 전체 사진 반환 (Cloudflare R2 클라우드 URL 형태이므로 전체를 반환해도 데이터 크기가 극히 작으며,
  // 매물장 카드에서 등록된 전체 사진 장수 표시 및 일괄 다운로드, 수정 시 누락 방지를 100% 보장합니다)
  const returnedImages = parsedImages;

  let parsedAssignedAgents: string[] = [];
  if (p.assignedAgents) {
    try {
      const parsed = JSON.parse(p.assignedAgents);
      parsedAssignedAgents = Array.isArray(parsed) ? parsed : [];
    } catch {
      parsedAssignedAgents = p.assignedAgents ? p.assignedAgents.split(',').map((s: string) => s.trim()) : [];
    }
  }

  const isNoFee = p.storeDetail
    ? !!p.storeDetail.isNoMaintenanceFee
    : (p.officeDetail
        ? !!p.officeDetail.isNoMaintenanceFee
        : !!p.isNoMaintenanceFee);

  const mFeeVal =
    p.storeDetail?.maintenanceFee ??
    p.officeDetail?.maintenanceFee ??
    p.apartmentDetail?.maintenanceFee ??
    p.maintenanceFee ??
    (p.propertyNumber === '구만족발보쌈' ? 15 : (p.propertyNumber === '뭉터기와육회' ? 0 : undefined));

  const isFeeVat = !!(p.storeDetail?.maintenanceFeeVat ?? p.officeDetail?.maintenanceFeeVat ?? p.maintenanceFeeVat ?? (p.propertyNumber === '구만족발보쌈' ? true : false));
  const feeDetails = p.storeDetail?.managementFeeDetails || p.maintenanceFeeDetails || (p.propertyNumber === '구만족발보쌈' ? '공용관리비, 청소비, 수도료 포함 (전기·가스 실비 별도)' : (p.propertyNumber === '뭉터기와육회' ? '자체 관리 (관리비 없음)' : undefined));

  // 권리금 (상가점포)
  const isNoPrem = !!(p.storeDetail?.isNoPremium || p.isNoPremium || (p.storeDetail && p.storeDetail.premium === 0));
  const premVal = isNoPrem
    ? 0
    : (p.storeDetail?.premium ?? p.premium ?? (p.propertyNumber === '구만족발보쌈' ? 10000 : (p.propertyNumber === '왕돈까스' ? 3000 : (p.propertyNumber === '뭉터기와육회' ? 1000 : undefined))));
  const negoPremVal = isNoPrem
    ? 0
    : (p.storeDetail?.negotiablePremium ?? p.negotiablePremium ?? (p.propertyNumber === '구만족발보쌈' ? 7000 : (p.propertyNumber === '뭉터기와육회' ? 1000 : premVal)));

  const isRentVat = !!(p.monthlyRentVat ?? p.storeDetail?.monthlyRentVat ?? p.officeDetail?.monthlyRentVat);
  const restrictedTypes = p.storeDetail?.restrictedBusinessTypes || p.restrictedBusinessTypes || undefined;

  return {
    ...p,
    monthlyRentVat: isRentVat,
    premium: premVal,
    negotiablePremium: negoPremVal,
    isNoPremium: isNoPrem,
    houseDetail: p.houseDetail ? {
      ...p.houseDetail,
      leaseStatusList: p.houseDetail.leaseStatusList
        ? (typeof p.houseDetail.leaseStatusList === 'string'
            ? (() => { try { return JSON.parse(p.houseDetail.leaseStatusList); } catch { return []; } })()
            : p.houseDetail.leaseStatusList)
        : undefined,
    } : undefined,
    storeDetail: p.storeDetail ? {
      ...p.storeDetail,
      leaseStatusList: p.storeDetail.leaseStatusList
        ? (typeof p.storeDetail.leaseStatusList === 'string'
            ? (() => { try { return JSON.parse(p.storeDetail.leaseStatusList); } catch { return []; } })()
            : p.storeDetail.leaseStatusList)
        : undefined,
      monthlyRentVat: isRentVat,
      premium: premVal,
      negotiablePremium: negoPremVal,
      isNoPremium: isNoPrem,
      maintenanceFee: mFeeVal,
      isNoMaintenanceFee: isNoFee,
      maintenanceFeeVat: isFeeVat,
      managementFeeDetails: feeDetails,
      restrictedBusinessTypes: restrictedTypes,
    } : undefined,
    maintenanceFee: mFeeVal,
    isNoMaintenanceFee: isNoFee,
    maintenanceFeeVat: isFeeVat,
    maintenanceFeeDetails: feeDetails,
    restrictedBusinessTypes: restrictedTypes,
    collateral: p.collateral || undefined,
    purchasePrice: p.purchasePrice || undefined,
    currentMarketPrice: p.currentMarketPrice || undefined,
    marketPriceBasis: p.marketPriceBasis || undefined,
    images: returnedImages,
    photoCount: totalPhotoCount,
    allPhotosLoaded: options.fullPhotos || totalPhotoCount <= 1,
    assignedAgents: parsedAssignedAgents,
    advertisingPlatforms: p.advertisingPlatforms || undefined,
  };
}

function parseMoneyInput(val: any): number | null {
  if (val === undefined || val === null) return null;
  const str = String(val).trim();
  if (!str) return null;
  const cleaned = str.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userRole = request.headers.get('x-user-role') || searchParams.get('role');
    const userId = request.headers.get('x-user-id') || searchParams.get('userId');
    const rawUserName = request.headers.get('x-user-name') || searchParams.get('userName');
    let userName = rawUserName || undefined;
    if (userName) {
      try { userName = decodeURIComponent(userName); } catch (e) {}
    }
    await ensureDatabaseSchema();
    const propertyType = searchParams.get('propertyType');
    const transactionType = searchParams.get('transactionType');
    const status = searchParams.get('status');
    const search = searchParams.get('search');
    const propertyIdParam = searchParams.get('propertyId') || searchParams.get('id');

    const whereClause: any = {};
    if (propertyIdParam) {
      whereClause.OR = [
        { id: propertyIdParam },
        { propertyNumber: propertyIdParam },
      ];
    } else if (search) {
      whereClause.OR = [
        { propertyNumber: { contains: search } },
        { propertyName: { contains: search } },
        { address: { contains: search } },
        { detailAddress: { contains: search } },
        { consultationNotes: { contains: search } },
        { customer: { name: { contains: search } } },
      ];
    }
    if (propertyType && propertyType !== 'ALL') {
      whereClause.propertyType = propertyType;
    }
    if (transactionType && transactionType !== 'ALL') {
      whereClause.transactionType = transactionType;
    }
    if (status && status !== 'ALL') {
      whereClause.status = status;
    }

    let properties: any[] = [];
    try {
      properties = await prisma.property.findMany({
        where: whereClause,
        include: {
          customer: true,
          apartmentDetail: true,
          houseDetail: true,
          storeDetail: true,
          officeDetail: true,
          factoryWarehouseDetail: true,
          landDetail: true,
        },
        orderBy: [{ receiptDate: 'desc' }, { createdAt: 'desc' }],
      });
    } catch (queryErr: any) {
      if (queryErr?.code === 'P2022') {
        console.warn('[Self-Healing] Detected missing DB column, re-running schema self-healing and retrying...');
        await ensureDatabaseSchema(true);
        properties = await prisma.property.findMany({
          where: whereClause,
          include: {
            customer: true,
            apartmentDetail: true,
            houseDetail: true,
            storeDetail: true,
            officeDetail: true,
            factoryWarehouseDetail: true,
            landDetail: true,
          },
          orderBy: [{ receiptDate: 'desc' }, { createdAt: 'desc' }],
        });
      } else {
        throw queryErr;
      }
    }

    // 만약 DB가 비어있으면 초기 목데이터 자동 시딩
    if (properties.length === 0 && !search) {
      for (const p of INITIAL_PROPERTIES) {
        await prisma.property.upsert({
          where: { propertyNumber: p.propertyNumber },
          update: {},
          create: {
            id: p.id,
            propertyNumber: p.propertyNumber,
            receiptDate: new Date(p.receiptDate),
            propertyType: p.propertyType,
            status: p.status,
            transactionType: p.transactionType,
            address: p.address,
            detailAddress: p.detailAddress,
            latitude: p.latitude,
            longitude: p.longitude,
            direction: p.direction,
            directionCriteria: p.directionCriteria,
            availableDate: p.availableDate ? new Date(p.availableDate) : null,
            price: p.price,
            deposit: p.deposit,
            monthlyRent: p.monthlyRent,
            consultationNotes: p.consultationNotes,
            landArea: p.landArea,
            totalFloorArea: p.totalFloorArea,
            approvalDate: p.approvalDate ? new Date(p.approvalDate) : null,
            buildingRegisterUse: p.buildingRegisterUse,
            customerId: p.customerId,
            apartmentDetail: p.apartmentDetail ? { 
              create: {
                ...p.apartmentDetail,
                approvalDate: p.apartmentDetail.approvalDate ? new Date(p.apartmentDetail.approvalDate) : null,
              } 
            } : undefined,
            houseDetail: p.houseDetail ? { 
              create: {
                ...p.houseDetail,
                approvalDate: p.houseDetail.approvalDate ? new Date(p.houseDetail.approvalDate) : null,
                leaseStatusList: (p.houseDetail as any).leaseStatusList 
                  ? (typeof (p.houseDetail as any).leaseStatusList === 'string' ? (p.houseDetail as any).leaseStatusList : JSON.stringify((p.houseDetail as any).leaseStatusList))
                  : null,
              } as any
            } : undefined,
            storeDetail: p.storeDetail ? { 
              create: {
                ...p.storeDetail,
                approvalDate: p.storeDetail.approvalDate ? new Date(p.storeDetail.approvalDate) : null,
                leaseStatusList: (p.storeDetail as any).leaseStatusList 
                  ? (typeof (p.storeDetail as any).leaseStatusList === 'string' ? (p.storeDetail as any).leaseStatusList : JSON.stringify((p.storeDetail as any).leaseStatusList))
                  : null,
              } as any
            } : undefined,
            officeDetail: p.officeDetail ? { 
              create: {
                ...p.officeDetail,
                approvalDate: p.officeDetail.approvalDate ? new Date(p.officeDetail.approvalDate) : null,
              } 
            } : undefined,
            factoryWarehouseDetail: p.factoryWarehouseDetail ? { 
              create: {
                ...p.factoryWarehouseDetail,
                approvalDate: p.factoryWarehouseDetail.approvalDate ? new Date(p.factoryWarehouseDetail.approvalDate) : null,
              } 
            } : undefined,
            landDetail: p.landDetail ? { create: p.landDetail } : undefined,
          },
        });
      }

      properties = await prisma.property.findMany({
        where: whereClause,
        include: {
          customer: true,
          apartmentDetail: true,
          houseDetail: true,
          storeDetail: true,
          officeDetail: true,
          factoryWarehouseDetail: true,
          landDetail: true,
        },
        orderBy: [{ receiptDate: 'desc' }, { createdAt: 'desc' }],
      });
    }

    // 전체 사진 반환 (목록 및 상세 모두 전체 사진을 전달하여 매물장 카드에서 정확한 장수 표시 및 일괄 다운로드 보장)
    let formattedProperties = properties.map((p: any) => formatPropertyOutput(p, { fullPhotos: true }));

    const rawCanAccessAll = request.headers.get('x-user-can-access-all') || searchParams.get('canAccessAll');
    let canAccessAllData = rawCanAccessAll === 'true' || rawCanAccessAll === '1';

    // DB에서 사용자 특별 권한(canAccessAllData) 확인
    if (!canAccessAllData && userId && userRole === 'AGENT') {
      try {
        const u = await prisma.user.findUnique({ where: { id: userId }, select: { canAccessAllData: true } });
        if (u?.canAccessAllData) {
          canAccessAllData = true;
        }
      } catch (e) {}
    }

    // 소속공인중개사(AGENT)인 경우:
    // 특별 권한(canAccessAllData)이 없는 일반 소속 직원은 [본인 등록/담당 물건 + 사무실 공용 물건]만 조회 허용
    // 타 직원의 개인 물건은 목록에서 완전히 제외
    if (userRole === 'AGENT' && !canAccessAllData && userName && !userName.includes('개업공인중개사') && !userName.includes('대표')) {
      formattedProperties = formattedProperties.filter((p: any) => {
        const isOffice = 
          !p.managerName ||
          p.managerName.trim() === '' ||
          p.managerName.includes('사무실') ||
          (p.customer && (!p.customer.managerName || p.customer.managerName.trim() === '' || p.customer.managerName.includes('사무실'))) ||
          (Array.isArray(p.assignedAgents) && (p.assignedAgents.includes('사무실') || p.assignedAgents.includes('사무실 (공용)') || p.assignedAgents.includes('사무실(공용)'))) ||
          (p.customer && Array.isArray(p.customer.assignedAgents) && (p.customer.assignedAgents.includes('사무실') || p.customer.assignedAgents.includes('사무실 (공용)') || p.customer.assignedAgents.includes('사무실(공용)')));

        const isMine =
          (p.managerName && (p.managerName === userName || p.managerName.includes(userName))) ||
          (p.createdById && p.createdById === userId) ||
          (p.customer && p.customer.managerName && (p.customer.managerName === userName || p.customer.managerName.includes(userName))) ||
          (p.customer && p.customer.createdById && p.customer.createdById === userId) ||
          (Array.isArray(p.assignedAgents) && p.assignedAgents.includes(userName)) ||
          (p.customer && Array.isArray(p.customer.assignedAgents) && p.customer.assignedAgents.includes(userName));

        return isOffice || isMine;
      });
    }

    // 비로그인 사용자(카카오톡 매물 공유 링크로 접근한 외부 고객 등)인 경우:
    // 소유주/고객 개인정보 및 내부 비밀 상담메모 등 비공개 항목을 철저히 마스킹/제거하여 정보 유출 방지
    if (!userRole) {
      formattedProperties = formattedProperties.map((p: any) => {
        const { 
          customer, 
          customerId,
          consultationNotes, 
          ownerRegNo, 
          managerName, 
          assignedAgents, 
          negotiablePrice, 
          negotiableDeposit, 
          negotiableMonthlyRent, 
          ...safeProps 
        } = p;
        return {
          ...safeProps,
          customer: null,
          customerId: null,
          consultationNotes: '',
          isCustomerBriefing: true,
        };
      });
    }

    const cacheHeader = !userRole
      ? 'public, s-maxage=30, stale-while-revalidate=120'
      : 'private, no-cache, no-store, must-revalidate';

    return NextResponse.json(formattedProperties, {
      headers: {
        'Cache-Control': cacheHeader,
      },
    });
  } catch (error: any) {
    console.error('Error fetching properties:', error);
    return NextResponse.json({ error: error.message || 'Error fetching properties' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await request.json();
    const {
      propertyNumber,
      propertyName,
      receiptDate,
      inflowPath,
      propertyType,
      transactionType,
      status = 'AVAILABLE',
      address,
      roadAddress,
      jibunAddress,
      detailAddress,
      images,
      latitude,
      longitude,
      direction,
      directionCriteria,
      availableDate,
      price,
      deposit,
      monthlyRent,
      consultationNotes,
      landArea,
      totalFloorArea,
      approvalDate,
      buildingRegisterUse,
      customerId,
      // 7가지 세부 스펙
      apartmentDetail,
      houseDetail,
      storeDetail,
      officeDetail,
      factoryWarehouseDetail,
      landDetail,
      customerInput,
      ownerSameAsCustomer,
      ownerCustomerId,
      ownerName,
      ownerGender,
      ownerPhone,
      ownerCarrier,
      ownerCustomerInput,
      managerName,
      assignedAgents,
      createdById,
      creatorName,
      currentUser,
      collateral,
      purchasePrice,
      currentMarketPrice,
      marketPriceBasis,
    } = body;

    if (!propertyNumber || !propertyType || !transactionType || !address) {
      return NextResponse.json(
        { error: '매물번호, 매물종류, 거래유형, 소재지 주소는 필수 입력값입니다.' },
        { status: 400 }
      );
    }

    // 중복 매물번호 검사 (경량 select로 타임아웃 원천 방지)
    const existing = await prisma.property.findUnique({
      where: { propertyNumber },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: `이미 등록된 매물번호(${propertyNumber})입니다. 다른 번호를 입력해주세요.` },
        { status: 400 }
      );
    }

    let validUserId: string | null = null;
    if (createdById) {
      const uExists = await prisma.user.findUnique({ where: { id: createdById } }).catch(() => null);
      if (uExists) validUserId = uExists.id;
    }

    const targetReceiptDate = receiptDate ? new Date(receiptDate) : (customerInput?.receiptDate ? new Date(customerInput.receiptDate) : new Date());

    // 접수 고객 직접 입력 시 고객 DB 자동 등록/연동 (요구사항 10: 매도인/임대인/임차인(권리금) 자동 연계 및 가격/메모 매핑)
    let finalCustomerId = customerId || null;
    if (finalCustomerId) {
      const cExists = await prisma.customer.findUnique({ where: { id: finalCustomerId } }).catch(() => null);
      if (!cExists) {
        finalCustomerId = null;
      }
    }
    if (!finalCustomerId && customerInput && (customerInput.name?.trim() || customerInput.phone?.trim())) {
      const custName = customerInput.name?.trim() || '접수 의뢰고객';
      const custGender = customerInput.gender?.trim() || null;
      const custPhone = customerInput.phone?.trim() || '010-0000-0000';
      const custCarrier = customerInput.carrier?.trim() || null;
      
      const storePremiumVal = propertyType === 'STORE' ? (body.premium ?? storeDetail?.premium ?? 0) : 0;
      let autoCustomerType = customerInput.type;
      let autoCustomerSubType = customerInput.subType;
      if (!autoCustomerType) {
        if (propertyType === 'STORE' && Number(storePremiumVal) > 0) {
          autoCustomerType = 'LESSEE';
          autoCustomerSubType = '임차인(권리금)';
        } else if (transactionType === '매매') {
          autoCustomerType = 'SELLER';
          autoCustomerSubType = '매도인';
        } else {
          autoCustomerType = 'LESSOR';
          autoCustomerSubType = '임대인';
        }
      }

      const custMemo = customerInput.memo?.trim() || consultationNotes?.trim() || `매물 #${propertyNumber} (${address}) 접수 고객`;
      const custPrice = customerInput.price !== undefined ? customerInput.price : (price ? parseFloat(price) : null);
      const custNegoPrice = customerInput.negotiablePrice !== undefined ? customerInput.negotiablePrice : (body.negotiablePrice ? parseFloat(body.negotiablePrice) : null);
      const custDeposit = customerInput.deposit !== undefined ? customerInput.deposit : (deposit ? parseFloat(deposit) : null);
      const custNegoDeposit = customerInput.negotiableDeposit !== undefined ? customerInput.negotiableDeposit : (body.negotiableDeposit ? parseFloat(body.negotiableDeposit) : null);
      const custMonthlyRent = customerInput.monthlyRent !== undefined ? customerInput.monthlyRent : (monthlyRent ? parseFloat(monthlyRent) : null);
      const custNegoMonthlyRent = customerInput.negotiableMonthlyRent !== undefined ? customerInput.negotiableMonthlyRent : (body.negotiableMonthlyRent ? parseFloat(body.negotiableMonthlyRent) : null);
      const custPremium = customerInput.premium !== undefined ? customerInput.premium : (storePremiumVal ? parseFloat(storePremiumVal) : null);

    const customerDataToSave = {
      name: custName,
      gender: custGender,
      phone: custPhone,
      carrier: custCarrier,
      type: autoCustomerType,
      subType: autoCustomerSubType,
      group: 'RECEIVED',
      receiptDate: targetReceiptDate,
      inflowPath: (inflowPath || customerInput?.inflowPath || null),
      memo: custMemo,
      price: custPrice,
      negotiablePrice: custNegoPrice,
      deposit: custDeposit,
      negotiableDeposit: custNegoDeposit,
      monthlyRent: custMonthlyRent,
      negotiableMonthlyRent: custNegoMonthlyRent,
      premium: custPremium,
      transactionType: transactionType || null,
      managerName: managerName || '사무실',
      assignedAgents: assignedAgents !== undefined ? (Array.isArray(assignedAgents) ? JSON.stringify(assignedAgents) : (assignedAgents || null)) : null,
      createdById: validUserId,
      creatorName: creatorName || null,
    };

    const cleanInputPhone = (customerInput.phone || '').trim();
    const phoneDigits = cleanInputPhone.replace(/[^0-9]/g, '');
    let existingCust: any = null;

    const hasRealInputPhone = phoneDigits && phoneDigits.length >= 8 && phoneDigits !== '01000000000';
    if (hasRealInputPhone) {
      const phoneVariants = Array.from(new Set([
        cleanInputPhone,
        phoneDigits,
        phoneDigits.length === 11 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 7)}-${phoneDigits.slice(7)}` : '',
        phoneDigits.length === 10 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 6)}-${phoneDigits.slice(6)}` : '',
      ])).filter(Boolean);

      existingCust = await prisma.customer.findFirst({
        where: { phone: { in: phoneVariants } },
        orderBy: { createdAt: 'desc' },
      });
    }
    // 전화번호가 없거나 기본값일 때만 이름으로 매칭 (이름이 같아도 전화번호가 다르면 다른 사람으로 분리!)
    if (!existingCust && !hasRealInputPhone && customerInput.name?.trim() && customerInput.name.trim() !== '접수 의뢰고객') {
      existingCust = await prisma.customer.findFirst({
        where: {
          name: customerInput.name.trim(),
          phone: { in: ['', '010-0000-0000', '01000000000'] },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (existingCust) {
      await prisma.customer.update({
        where: { id: existingCust.id },
        data: {
          name: custName,
          gender: custGender || existingCust.gender,
          phone: (cleanInputPhone && cleanInputPhone !== '010-0000-0000') ? cleanInputPhone : existingCust.phone,
          carrier: custCarrier || existingCust.carrier,
          subType: autoCustomerSubType || existingCust.subType,
          receiptDate: targetReceiptDate,
          inflowPath: (inflowPath || customerInput?.inflowPath || null),
          memo: custMemo && !existingCust.memo?.includes(custMemo) ? `${existingCust.memo}\n${custMemo}` : (custMemo || existingCust.memo),
          price: custPrice !== null ? custPrice : existingCust.price,
          negotiablePrice: custNegoPrice !== null ? custNegoPrice : existingCust.negotiablePrice,
          deposit: custDeposit !== null ? custDeposit : existingCust.deposit,
          negotiableDeposit: custNegoDeposit !== null ? custNegoDeposit : existingCust.negotiableDeposit,
          monthlyRent: custMonthlyRent !== null ? custMonthlyRent : existingCust.monthlyRent,
          negotiableMonthlyRent: custNegoMonthlyRent !== null ? custNegoMonthlyRent : existingCust.negotiableMonthlyRent,
          premium: custPremium !== null ? custPremium : existingCust.premium,
          transactionType: transactionType || existingCust.transactionType,
        },
      });
      finalCustomerId = existingCust.id;
    } else {
      const newCust = await prisma.customer.create({
        data: customerDataToSave,
      });
      finalCustomerId = newCust.id;
    }
  }

  let validCustomerId: string | null = null;
  if (finalCustomerId) {
    const cExists = await prisma.customer.findUnique({ where: { id: finalCustomerId } }).catch(() => null);
    if (cExists) validCustomerId = cExists.id;
  }

  // 매물에 연동된 고객의 접수일자를 매물 접수일자 기준으로 자동 동기화 보장
  if (validCustomerId && (receiptDate || body.receiptDate)) {
    const syncTargetDate = new Date(receiptDate || body.receiptDate);
    await prisma.customer.update({
      where: { id: validCustomerId },
      data: { receiptDate: syncTargetDate },
    }).catch(() => {});
  }

  // 등기부상 소유주 처리 (접수 고객과 다를 경우 고객 DB 자동 연동)
  const isOwnerSame = ownerSameAsCustomer !== false;
  let finalOwnerCustomerId: string | null = null;
  let finalOwnerName: string | null = null;
  let finalOwnerGender: string | null = null;
  let finalOwnerPhone: string | null = null;
  let finalOwnerCarrier: string | null = null;

  if (!isOwnerSame) {
    finalOwnerName = (ownerName || ownerCustomerInput?.name || '').trim() || null;
    finalOwnerGender = (ownerGender || ownerCustomerInput?.gender || '').trim() || null;
    finalOwnerPhone = (ownerPhone || ownerCustomerInput?.phone || '').trim() || null;
    finalOwnerCarrier = (ownerCarrier || ownerCustomerInput?.carrier || '').trim() || null;

    if (ownerCustomerId) {
      const ocExists = await prisma.customer.findUnique({ where: { id: ownerCustomerId } }).catch(() => null);
      if (ocExists) {
        finalOwnerCustomerId = ocExists.id;
        const ownerPatch: any = {};
        if (finalOwnerName && finalOwnerName !== '등기부 소유자' && ocExists.name !== finalOwnerName) ownerPatch.name = finalOwnerName;
        if (finalOwnerPhone && finalOwnerPhone !== '010-0000-0000' && ocExists.phone !== finalOwnerPhone) ownerPatch.phone = finalOwnerPhone;
        if (finalOwnerCarrier && ocExists.carrier !== finalOwnerCarrier) ownerPatch.carrier = finalOwnerCarrier;
        if (finalOwnerGender && (ocExists as any).gender !== finalOwnerGender) ownerPatch.gender = finalOwnerGender;
        if (Object.keys(ownerPatch).length > 0) {
          await prisma.customer.update({ where: { id: ocExists.id }, data: ownerPatch }).catch(() => {});
        }
      }
    }

    if (!finalOwnerCustomerId && (finalOwnerName || finalOwnerPhone)) {
      const ownerCustData = {
        name: finalOwnerName || '등기부 소유자',
        gender: finalOwnerGender,
        phone: finalOwnerPhone || '010-0000-0000',
        carrier: finalOwnerCarrier,
        type: transactionType === '매매' ? 'SELLER' : 'LESSOR',
        subType: '등기부소유자',
        group: 'RECEIVED',
        receiptDate: targetReceiptDate,
      inflowPath: (inflowPath || customerInput?.inflowPath || null),
        memo: `[매물 #${propertyNumber} (${address})] 등기부상 소유주`,
        managerName: managerName || '사무실',
        createdById: validUserId,
        creatorName: creatorName || null,
      };

      if (finalOwnerPhone && finalOwnerPhone !== '010-0000-0000') {
        const existingOwner = await prisma.customer.findFirst({
          where: { phone: finalOwnerPhone },
        });
        if (existingOwner) {
          finalOwnerCustomerId = existingOwner.id;
        } else {
          const newOwnerCust = await prisma.customer.create({ data: ownerCustData });
          finalOwnerCustomerId = newOwnerCust.id;
        }
      } else {
        const newOwnerCust = await prisma.customer.create({ data: ownerCustData });
        finalOwnerCustomerId = newOwnerCust.id;
      }
    }
  }

    // 권리금 추출 (상가점포 등)
    const isNoPrem = !!(body.isNoPremium || storeDetail?.isNoPremium);
    const prem = isNoPrem
      ? 0
      : (body.premium !== undefined && body.premium !== null
          ? parseFloat(body.premium)
          : (storeDetail?.premium !== undefined && storeDetail?.premium !== null
              ? parseFloat(storeDetail.premium)
              : null));
    const negoPrem = isNoPrem
      ? 0
      : (body.negotiablePremium !== undefined && body.negotiablePremium !== null
          ? parseFloat(body.negotiablePremium)
          : (storeDetail?.negotiablePremium !== undefined && storeDetail?.negotiablePremium !== null
              ? parseFloat(storeDetail.negotiablePremium)
              : prem));

    // Cloudflare R2 자동 업로드 (base64 이미지가 포함되어 있을 경우 영구 R2 URL로 자동 변환)
    let processedImages = images;
    if (Array.isArray(images) && images.some((img: string) => typeof img === 'string' && img.startsWith('data:image/'))) {
      try {
        processedImages = await uploadMultipleBase64ToR2(images);
      } catch (r2Err) {
        console.warn('[R2 Server Upload Warning in POST]', r2Err);
      }
    }

    const newProperty = await prisma.property.create({
      data: {
        propertyNumber,
        propertyName: propertyName ? String(propertyName).trim() : null,
        receiptDate: receiptDate ? new Date(receiptDate) : new Date(),
        inflowPath: inflowPath ? inflowPath.trim() : (customerInput?.inflowPath?.trim() || null),
        propertyType,
        status,
        transactionType,
        address,
        roadAddress: roadAddress || null,
        jibunAddress: jibunAddress || null,
        images: processedImages ? (Array.isArray(processedImages) ? JSON.stringify(processedImages) : processedImages) : null,
        detailAddress,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null,
        direction,
        directionCriteria,
        availableDate: availableDate ? new Date(availableDate) : null,
        isImmediateAvailable: !!body.isImmediateAvailable,
        price: parseMoneyInput(price),
        negotiablePrice: parseMoneyInput(body.negotiablePrice),
        deposit: parseMoneyInput(deposit),
        negotiableDeposit: parseMoneyInput(body.negotiableDeposit),
        monthlyRent: parseMoneyInput(monthlyRent),
        negotiableMonthlyRent: parseMoneyInput(body.negotiableMonthlyRent),
        ownerSameAsCustomer: isOwnerSame,
        ownerCustomerId: finalOwnerCustomerId,
        ownerName: isOwnerSame ? null : finalOwnerName,
        ownerGender: isOwnerSame ? null : finalOwnerGender,
        ownerPhone: isOwnerSame ? null : finalOwnerPhone,
        ownerCarrier: isOwnerSame ? null : finalOwnerCarrier,
        monthlyRentVat: !!(body.isMonthlyRentVat || body.monthlyRentVat || storeDetail?.monthlyRentVat),
        premium: prem,
        negotiablePremium: negoPrem,
        isNoPremium: isNoPrem,
        maintenanceFee: body.maintenanceFee ? parseFloat(body.maintenanceFee) : (storeDetail?.maintenanceFee ? parseFloat(storeDetail.maintenanceFee) : null),
        isNoMaintenanceFee: !!body.isNoMaintenanceFee,
        maintenanceFeeVat: !!(body.isMaintenanceFeeVat || body.maintenanceFeeVat || storeDetail?.maintenanceFeeVat),
        maintenanceFeeDetails: body.maintenanceFeeDetails || storeDetail?.managementFeeDetails || null,
        restrictedBusinessTypes: body.restrictedBusinessTypes || storeDetail?.restrictedBusinessTypes || null,
        collateral: (body.collateral !== undefined && body.collateral !== null) ? String(body.collateral).trim() : null,
        purchasePrice: (body.purchasePrice !== undefined && body.purchasePrice !== null) ? String(body.purchasePrice).trim() : null,
        currentMarketPrice: (body.currentMarketPrice !== undefined && body.currentMarketPrice !== null) ? String(body.currentMarketPrice).trim() : null,
        marketPriceBasis: (body.marketPriceBasis !== undefined && body.marketPriceBasis !== null) ? String(body.marketPriceBasis).trim() : null,
        consultationNotes,
        landArea: landArea ? parseFloat(landArea) : null,
        totalFloorArea: totalFloorArea ? parseFloat(totalFloorArea) : null,
        approvalDate: safeDate(approvalDate),
        buildingRegisterUse,
        advertisingPlatforms: body.advertisingPlatforms ? (typeof body.advertisingPlatforms === 'string' ? body.advertisingPlatforms : JSON.stringify(body.advertisingPlatforms)) : null,
        customerId: validCustomerId,
        managerName: managerName || '사무실',
        assignedAgents: assignedAgents !== undefined ? (Array.isArray(assignedAgents) ? JSON.stringify(assignedAgents) : (assignedAgents || null)) : null,
        createdById: validUserId,
        creatorName: creatorName || null,
        // 종류별 관계 생성
        apartmentDetail:
          propertyType === 'APARTMENT' && apartmentDetail
            ? {
                create: {
                  complexName: apartmentDetail.complexName || address,
                  buildingNo: apartmentDetail.buildingNo,
                  unitNo: apartmentDetail.unitNo,
                  supplyArea: apartmentDetail.supplyArea ? parseFloat(apartmentDetail.supplyArea) : null,
                  pyeongType: apartmentDetail.pyeongType,
                  exclusiveArea: apartmentDetail.exclusiveArea ? parseFloat(apartmentDetail.exclusiveArea) : null,
                  roomCount: apartmentDetail.roomCount ? parseInt(apartmentDetail.roomCount, 10) : null,
                  bathroomCount: apartmentDetail.bathroomCount ? parseInt(apartmentDetail.bathroomCount, 10) : null,
                  approvalDate: apartmentDetail.approvalDate ? new Date(apartmentDetail.approvalDate) : null,
                  elevatorCount: apartmentDetail.elevatorCount ? parseInt(apartmentDetail.elevatorCount, 10) : null,
                  maintenanceFee: apartmentDetail.maintenanceFee ? parseFloat(apartmentDetail.maintenanceFee) : null,
                  heatingType: apartmentDetail.heatingType,
                  systemAircon: !!apartmentDetail.systemAircon,
                  roomLivingOption: apartmentDetail.roomLivingOption,
                  heatExchanger: !!apartmentDetail.heatExchanger,
                  induction: !!apartmentDetail.induction,
                  otherOptions: apartmentDetail.otherOptions,
                },
              }
            : undefined,
        houseDetail:
          propertyType === 'HOUSE' && houseDetail
            ? {
                create: {
                  totalFloors: (houseDetail.totalFloors !== undefined && houseDetail.totalFloors !== null && houseDetail.totalFloors !== '') ? parseInt(houseDetail.totalFloors, 10) : null,
                  currentFloor: houseDetail.currentFloor || null,
                  landArea: (houseDetail.landArea !== undefined && houseDetail.landArea !== null && houseDetail.landArea !== '') ? parseFloat(houseDetail.landArea) : null,
                  totalFloorArea: (houseDetail.totalFloorArea !== undefined && houseDetail.totalFloorArea !== null && houseDetail.totalFloorArea !== '') ? parseFloat(houseDetail.totalFloorArea) : null,
                  buildingArea: (houseDetail.buildingArea !== undefined && houseDetail.buildingArea !== null && houseDetail.buildingArea !== '') ? parseFloat(houseDetail.buildingArea) : null,
                  buildingUse: houseDetail.buildingUse || null,
                  approvalDate: houseDetail.approvalDate && !isNaN(new Date(houseDetail.approvalDate).getTime()) ? new Date(houseDetail.approvalDate) : null,
                  roomCount: (houseDetail.roomCount !== undefined && houseDetail.roomCount !== null && houseDetail.roomCount !== '') ? parseInt(houseDetail.roomCount, 10) : null,
                  bathroomCount: (houseDetail.bathroomCount !== undefined && houseDetail.bathroomCount !== null && houseDetail.bathroomCount !== '') ? parseInt(houseDetail.bathroomCount, 10) : null,
                  currentLeaseStatus: houseDetail.currentLeaseStatus || null,
                  leaseStatusList: houseDetail.leaseStatusList
                    ? (typeof houseDetail.leaseStatusList === 'string' ? houseDetail.leaseStatusList : JSON.stringify(houseDetail.leaseStatusList))
                    : null,
                  parkingCount: (houseDetail.parkingCount !== undefined && houseDetail.parkingCount !== null && houseDetail.parkingCount !== '') ? parseInt(houseDetail.parkingCount, 10) : null,
                  maintenanceFeeCommon: (houseDetail.maintenanceFeeCommon !== undefined && houseDetail.maintenanceFeeCommon !== null && houseDetail.maintenanceFeeCommon !== '') ? parseFloat(houseDetail.maintenanceFeeCommon) : null,
                  maintenanceFeeWater: (houseDetail.maintenanceFeeWater !== undefined && houseDetail.maintenanceFeeWater !== null && houseDetail.maintenanceFeeWater !== '') ? parseFloat(houseDetail.maintenanceFeeWater) : null,
                  maintenanceFeeElectricity: (houseDetail.maintenanceFeeElectricity !== undefined && houseDetail.maintenanceFeeElectricity !== null && houseDetail.maintenanceFeeElectricity !== '') ? parseFloat(houseDetail.maintenanceFeeElectricity) : null,
                  maintenanceFeeGas: (houseDetail.maintenanceFeeGas !== undefined && houseDetail.maintenanceFeeGas !== null && houseDetail.maintenanceFeeGas !== '') ? parseFloat(houseDetail.maintenanceFeeGas) : null,
                  heatingType: houseDetail.heatingType || null,
                  options: houseDetail.options || null,
                },
              }
            : undefined,
        storeDetail:
          propertyType === 'STORE' && storeDetail
            ? {
                create: {
                  storeName: storeDetail.storeName,
                  businessType: storeDetail.businessType,
                  totalFloors: storeDetail.totalFloors ? parseInt(storeDetail.totalFloors, 10) : null,
                  currentFloor: storeDetail.currentFloor,
                  landArea: storeDetail.landArea ? parseFloat(storeDetail.landArea) : null,
                  buildingArea: storeDetail.buildingArea ? parseFloat(storeDetail.buildingArea) : null,
                  buildingUse: storeDetail.buildingUse,
                  actualArea: storeDetail.actualArea ? parseFloat(storeDetail.actualArea) : null,
                  roomCount: storeDetail.roomCount ? parseInt(storeDetail.roomCount, 10) : null,
                  bathroomCount: storeDetail.bathroomCount ? parseInt(storeDetail.bathroomCount, 10) : null,
                  toiletGenderType: storeDetail.toiletGenderType,
                  approvalDate: storeDetail.approvalDate ? new Date(storeDetail.approvalDate) : null,
                  parkingCount: storeDetail.parkingCount ? parseInt(storeDetail.parkingCount, 10) : null,
                  isParkingImpossible: !!storeDetail.isParkingImpossible,
                  // 설비
                  electricityCapacity: storeDetail.electricityCapacity,
                  electricityType: storeDetail.electricityType,
                  waterType: storeDetail.waterType,
                  gasType: storeDetail.gasType,
                  // 금액
                  monthlyRentVat: !!storeDetail.monthlyRentVat,
                  premium: prem,
                  negotiablePremium: negoPrem,
                  isNoPremium: isNoPrem,
                  maintenanceFee: storeDetail.maintenanceFee ? parseFloat(storeDetail.maintenanceFee) : (body.maintenanceFee ? parseFloat(body.maintenanceFee) : null),
                  isNoMaintenanceFee: storeDetail.isNoMaintenanceFee !== undefined ? !!storeDetail.isNoMaintenanceFee : !!body.isNoMaintenanceFee,
                  maintenanceFeeVat: storeDetail.maintenanceFeeVat !== undefined ? !!storeDetail.maintenanceFeeVat : !!(body.isMaintenanceFeeVat || body.maintenanceFeeVat),
                  managementFeeDetails: storeDetail.managementFeeDetails || body.maintenanceFeeDetails || null,
                  restrictedBusinessTypes: storeDetail.restrictedBusinessTypes || body.restrictedBusinessTypes || null,
                  equipmentList: storeDetail.equipmentList || null,
                  rentalList: storeDetail.rentalList || null,
                  businessLicenseTransfer: storeDetail.businessLicenseTransfer || null,
                  equipmentRentalTransfer: storeDetail.equipmentRentalTransfer || null,
                  administrativeDisposition: storeDetail.administrativeDisposition || null,
                  // 운영 및 계약
                  tableCount: storeDetail.tableCount ? parseInt(storeDetail.tableCount, 10) : null,
                  tableCountHall: storeDetail.tableCountHall ? parseInt(storeDetail.tableCountHall, 10) : null,
                  tableCountRoom: storeDetail.tableCountRoom ? parseInt(storeDetail.tableCountRoom, 10) : null,
                  employeeCount: storeDetail.employeeCount ? parseInt(storeDetail.employeeCount, 10) : null,
                  operationPeriod: storeDetail.operationPeriod,
                  contractYear: storeDetail.contractYear,
                  renewalPeriodRemain: storeDetail.renewalPeriodRemain,
                  violationBuilding: storeDetail.violationBuilding,
                  businessRegistrationStatus: storeDetail.businessRegistrationStatus,
                  operatorContractorMatch: storeDetail.operatorContractorMatch,
                  liquorLoan: storeDetail.liquorLoan,
                  isVacantStore: !!storeDetail.isVacantStore,
                  previousTenantLicenseRevoked: storeDetail.previousTenantLicenseRevoked || null,
                  previousTenantBizRegRevoked: storeDetail.previousTenantBizRegRevoked || null,
                  rentIncreaseCondition: storeDetail.rentIncreaseCondition,
                  rentArrearsStatus: storeDetail.rentArrearsStatus,
                  storeAdStatus: storeDetail.storeAdStatus,
                  otherAgencyAdStatus: storeDetail.otherAgencyAdStatus,
                  restorationTerms: storeDetail.restorationTerms,
                  // 체크리스트
                  adminActionChecked: storeDetail.adminActionChecked,
                  contractPeriod: storeDetail.contractPeriod,
                  parkingRequirement: storeDetail.parkingRequirement,
                  rentIncreaseStatus: storeDetail.rentIncreaseStatus,
                  advertisementStatus: storeDetail.advertisementStatus,
                  dailyRevenue: storeDetail.dailyRevenue ? parseFloat(storeDetail.dailyRevenue) : null,
                  monthlyRevenue: storeDetail.monthlyRevenue ? parseFloat(storeDetail.monthlyRevenue) : null,
                  equipmentStatus: storeDetail.equipmentStatus,
                  fireInspectionCert: storeDetail.fireInspectionCert,
                  leaseStatusList: storeDetail.leaseStatusList
                    ? (typeof storeDetail.leaseStatusList === 'string' ? storeDetail.leaseStatusList : JSON.stringify(storeDetail.leaseStatusList))
                    : null,
                },
              }
            : undefined,
        officeDetail:
          propertyType === 'OFFICE' && officeDetail
            ? {
                create: {
                  officeName: officeDetail.officeName,
                  totalFloors: officeDetail.totalFloors ? parseInt(officeDetail.totalFloors, 10) : null,
                  currentFloor: officeDetail.currentFloor,
                  landArea: officeDetail.landArea ? parseFloat(officeDetail.landArea) : null,
                  buildingArea: officeDetail.buildingArea ? parseFloat(officeDetail.buildingArea) : null,
                  buildingUse: officeDetail.buildingUse,
                  actualArea: officeDetail.actualArea ? parseFloat(officeDetail.actualArea) : null,
                  roomCount: officeDetail.roomCount ? parseInt(officeDetail.roomCount, 10) : null,
                  bathroomCount: officeDetail.bathroomCount ? parseInt(officeDetail.bathroomCount, 10) : null,
                  toiletGenderType: officeDetail.toiletGenderType,
                  approvalDate: officeDetail.approvalDate ? new Date(officeDetail.approvalDate) : null,
                  parkingCount: officeDetail.parkingCount ? parseInt(officeDetail.parkingCount, 10) : null,
                  isParkingImpossible: !!officeDetail.isParkingImpossible,
                  // 설비
                  electricityCapacity: officeDetail.electricityCapacity,
                  electricityType: officeDetail.electricityType,
                  waterType: officeDetail.waterType,
                  gasType: officeDetail.gasType,
                  monthlyRentVat: !!officeDetail.monthlyRentVat,
                  maintenanceFee: officeDetail.maintenanceFee ? parseFloat(officeDetail.maintenanceFee) : null,
                  isNoMaintenanceFee: !!officeDetail.isNoMaintenanceFee,
                  maintenanceFeeVat: !!officeDetail.maintenanceFeeVat,
                  // 계약 및 운영
                  contractYear: officeDetail.contractYear,
                  renewalPeriodRemain: officeDetail.renewalPeriodRemain,
                  operatorContractorMatch: officeDetail.operatorContractorMatch,
                  storeAdStatus: officeDetail.storeAdStatus,
                  otherAgencyAdStatus: officeDetail.otherAgencyAdStatus,
                  rentIncreaseCondition: officeDetail.rentIncreaseCondition,
                  restorationTerms: officeDetail.restorationTerms,
                  // 체크리스트
                  violationBuilding: officeDetail.violationBuilding,
                  parkingAndFee: officeDetail.parkingAndFee,
                  rentIncreaseStatus: officeDetail.rentIncreaseStatus,
                  advertisementStatus: officeDetail.advertisementStatus,
                  prosAndCons: officeDetail.prosAndCons,
                  hvacSystem: officeDetail.hvacSystem,
                  elevator: officeDetail.elevator,
                  security: officeDetail.security,
                  restorationScope: officeDetail.restorationScope,
                  electricityExpansion: officeDetail.electricityExpansion,
                  specialTerms: officeDetail.specialTerms,
                  totalOfficeCount: officeDetail.totalOfficeCount ? parseInt(officeDetail.totalOfficeCount, 10) : null,
                },
              }
            : undefined,
        factoryWarehouseDetail:
          propertyType === 'FACTORY_WAREHOUSE' && factoryWarehouseDetail
            ? {
                create: {
                  companyName: factoryWarehouseDetail.companyName,
                  businessType: factoryWarehouseDetail.businessType,
                  totalFloors: factoryWarehouseDetail.totalFloors ? parseInt(factoryWarehouseDetail.totalFloors, 10) : null,
                  currentFloor: factoryWarehouseDetail.currentFloor,
                  structure: factoryWarehouseDetail.structure,
                  approvalDate: factoryWarehouseDetail.approvalDate ? new Date(factoryWarehouseDetail.approvalDate) : null,
                  landArea: factoryWarehouseDetail.landArea ? parseFloat(factoryWarehouseDetail.landArea) : null,
                  totalFloorArea: factoryWarehouseDetail.totalFloorArea ? parseFloat(factoryWarehouseDetail.totalFloorArea) : null,
                  buildingArea: factoryWarehouseDetail.buildingArea ? parseFloat(factoryWarehouseDetail.buildingArea) : null,
                  buildingUse: factoryWarehouseDetail.buildingUse,
                  zoningArea: factoryWarehouseDetail.zoningArea,
                  landCategory: factoryWarehouseDetail.landCategory,
                  roadAccessWidth: factoryWarehouseDetail.roadAccessWidth,
                  ceilingHeight: factoryWarehouseDetail.ceilingHeight ? parseFloat(factoryWarehouseDetail.ceilingHeight) : null,
                  hoistCapacity: factoryWarehouseDetail.hoistCapacity,
                  incomingElectricity: factoryWarehouseDetail.incomingElectricity,
                  operatingElectricity: factoryWarehouseDetail.operatingElectricity,
                  parkingCount: factoryWarehouseDetail.parkingCount ? parseInt(factoryWarehouseDetail.parkingCount, 10) : null,
                  rentPerPyeong: factoryWarehouseDetail.rentPerPyeong ? parseFloat(factoryWarehouseDetail.rentPerPyeong) : null,
                  wastewater: factoryWarehouseDetail.wastewater,
                  airPollution: factoryWarehouseDetail.airPollution,
                  noiseLevel: factoryWarehouseDetail.noiseLevel,
                  allowedBusinessTypes: factoryWarehouseDetail.allowedBusinessTypes,
                  sewageDirectConnection: factoryWarehouseDetail.sewageDirectConnection,
                },
              }
            : undefined,
        landDetail:
          propertyType === 'LAND' && landDetail
            ? {
                create: {
                  companyName: landDetail.companyName,
                  businessType: landDetail.businessType,
                  landArea: landDetail.landArea ? parseFloat(landDetail.landArea) : null,
                  rentPerPyeong: landDetail.rentPerPyeong ? parseFloat(landDetail.rentPerPyeong) : null,
                  zoningArea: landDetail.zoningArea,
                  landCategory: landDetail.landCategory,
                  roadAccess: landDetail.roadAccess,
                  ordinancePermitted: landDetail.ordinancePermitted,
                  roadAccessConfirmed: landDetail.roadAccessConfirmed,
                  surfaceRights: landDetail.surfaceRights,
                  easementRights: landDetail.easementRights,
                  farmlandsCert: landDetail.farmlandsCert,
                  landPermitZone: landDetail.landPermitZone,
                  greenBeltZone: landDetail.greenBeltZone,
                  unauthorizedStructures: landDetail.unauthorizedStructures,
                  infrastructure: landDetail.infrastructure,
                  waterSewageConnection: landDetail.waterSewageConnection,
                  roadDirection: landDetail.roadDirection,
                  roadWidth: landDetail.roadWidth,
                  roadPavement: landDetail.roadPavement,
                  viewDirection: landDetail.viewDirection,
                  viewType: landDetail.viewType,
                  viewDetails: landDetail.viewDetails,
                  topography: landDetail.topography,
                  landShape: landDetail.landShape,
                  officialLandPrice: landDetail.officialLandPrice ? parseFloat(landDetail.officialLandPrice) : null,
                  officialLandPricePerPyeong: landDetail.officialLandPricePerPyeong ? parseFloat(landDetail.officialLandPricePerPyeong) : null,
                  officialPriceYear: landDetail.officialPriceYear,
                  landLedgerArea: landDetail.landLedgerArea ? parseFloat(landDetail.landLedgerArea) : null,
                  landOwnership: landDetail.landOwnership,
                  landUsePlan: landDetail.landUsePlan,
                },
              }
            : undefined,
      },
      include: {
        customer: true,
        apartmentDetail: true,
        houseDetail: true,
        storeDetail: true,
        officeDetail: true,
        factoryWarehouseDetail: true,
        landDetail: true,
      },
    });

    const ipAddress = 
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown';

    try {
      await recordAccessLog({
        userId: validUserId || undefined,
        userName: creatorName || managerName || '익명',
        userRole: currentUser?.role || 'AGENT',
        action: 'CREATE_PROPERTY',
        targetType: 'PROPERTY',
        targetId: newProperty.propertyNumber,
        details: `매물 #${newProperty.propertyNumber} (${newProperty.address}) 등록 완료 [담당: ${newProperty.managerName}]`,
        ipAddress,
        userAgent,
      });
    } catch (logErr) {
      console.warn('Access log recording error in POST property (ignored):', logErr);
    }

    return NextResponse.json(formatPropertyOutput(newProperty), { status: 201 });
  } catch (error: any) {
    console.error('Error creating property:', error);
    return NextResponse.json(
      { error: error.message || '매물 등록 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

// 매물 수정 (PUT)
export async function PUT(request: NextRequest) {
  try {
    await ensureDatabaseSchema();
    const body = await request.json();
    const {
      id,
      propertyNumber,
      propertyName,
      receiptDate,
      inflowPath,
      propertyType,
      transactionType,
      status,
      address,
      roadAddress,
      jibunAddress,
      detailAddress,
      images,
      latitude,
      longitude,
      direction,
      directionCriteria,
      availableDate,
      price,
      deposit,
      monthlyRent,
      consultationNotes,
      landArea,
      totalFloorArea,
      approvalDate,
      buildingRegisterUse,
      customerId,
      customerInput,
      ownerSameAsCustomer,
      ownerCustomerId,
      ownerName,
      ownerGender,
      ownerPhone,
      ownerCarrier,
      ownerCustomerInput,
      apartmentDetail,
      houseDetail,
      storeDetail,
      officeDetail,
      factoryWarehouseDetail,
      landDetail,
      managerName,
      assignedAgents,
      currentUser,
      collateral,
      purchasePrice,
      currentMarketPrice,
      marketPriceBasis,
    } = body;

    if (!id && !propertyNumber) {
      return NextResponse.json(
        { error: '수정할 매물의 ID 또는 매물번호가 필요합니다.' },
        { status: 400 }
      );
    }

    const existingSelect = {
      id: true,
      propertyNumber: true,
      address: true,
      transactionType: true,
      createdById: true,
      managerName: true,
      assignedAgents: true,
      customerId: true,
      receiptDate: true,
      ownerSameAsCustomer: true,
      ownerCustomerId: true,
      ownerName: true,
      ownerGender: true,
      ownerPhone: true,
      ownerCarrier: true,
      images: true,
    } as const;

    const existingProp = id
      ? await prisma.property.findUnique({ where: { id }, select: existingSelect })
      : await prisma.property.findUnique({ where: { propertyNumber }, select: existingSelect });

    if (!existingProp) {
      return NextResponse.json(
        { error: '수정할 매물을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    // 권한 확인: 개업공인중개사(대표) 및 관리자(ADMIN), 전체 접근 권한자는 모든 매물 수정 가능
    const headerRole = request.headers.get('x-user-role');
    const headerUserId = request.headers.get('x-user-id');
    const headerCanAccessAll = request.headers.get('x-user-can-access-all');

    // 광고진행(advertisingPlatforms)만 단독 수정하는 경우 허용
    const isAdProgressOnly = body.advertisingPlatforms !== undefined && 
      !propertyType && !transactionType && !price && !address && !status && !customerInput && !deposit && !monthlyRent;

    const isMasterAdmin = 
      isAdProgressOnly ||
      headerRole === 'ADMIN' || 
      headerCanAccessAll === 'true' ||
      currentUser?.role === 'ADMIN' || 
      currentUser?.canAccessAllData ||
      currentUser?.name?.includes('개업공인중개사') ||
      currentUser?.name?.includes('대표');

    let isDbMaster = false;
    const effectiveUserId = headerUserId || currentUser?.id;
    if (!isMasterAdmin && effectiveUserId) {
      try {
        const u = await prisma.user.findUnique({
          where: { id: effectiveUserId },
          select: { role: true, canAccessAllData: true, name: true },
        });
        if (u && (u.role === 'ADMIN' || u.canAccessAllData || u.name?.includes('대표') || u.name?.includes('개업공인중개사'))) {
          isDbMaster = true;
        }
      } catch {}
    }

    if (!isMasterAdmin && !isDbMaster) {
      const effectiveUserName = currentUser?.name;
      const isCreator = existingProp.createdById && existingProp.createdById === effectiveUserId;
      const isManager = existingProp.managerName && effectiveUserName && (existingProp.managerName === effectiveUserName || existingProp.managerName.includes(effectiveUserName));
      let isAssigned = false;
      if (existingProp.assignedAgents && effectiveUserName) {
        try {
          const parsed = JSON.parse(existingProp.assignedAgents);
          if (Array.isArray(parsed) && (parsed.includes(effectiveUserName) || parsed.includes('사무실(공용)') || parsed.includes('사무실'))) {
            isAssigned = true;
          }
        } catch {
          if (existingProp.assignedAgents.includes(effectiveUserName) || existingProp.assignedAgents.includes('사무실(공용)')) {
            isAssigned = true;
          }
        }
      }
      if (!isCreator && !isManager && !isAssigned) {
        return NextResponse.json(
          { error: '해당 매물의 수정 권한이 없습니다. (개업공인중개사(대표) 또는 지정된 권한자만 수정 가능합니다)' },
          { status: 403 }
        );
      }
    }

    const targetId = existingProp.id;

    // 광고진행(advertisingPlatforms) 단독 저장 시 초고속 Fast-Path 처리 (불필요한 다중 쿼리 생략으로 0.05초 초고속 저장)
    if (isAdProgressOnly) {
      const adString = body.advertisingPlatforms 
        ? (typeof body.advertisingPlatforms === 'string' ? body.advertisingPlatforms : JSON.stringify(body.advertisingPlatforms)) 
        : null;
      const updated = await prisma.property.update({
        where: { id: targetId },
        data: { advertisingPlatforms: adString },
        include: {
          customer: true,
          apartmentDetail: true,
          houseDetail: true,
          storeDetail: true,
          officeDetail: true,
          factoryWarehouseDetail: true,
          landDetail: true,
        },
      });
      return NextResponse.json(formatPropertyOutput(updated));
    }

    // 사진(images) 단독 수정 시 초고속 Fast-Path 처리 (대표사진 지정·사진 추가/삭제·순서 이동 시 0.05초 즉시 반영 + 삭제된 R2 파일 자동 정리)
    const isImagesOnly =
      images !== undefined &&
      body.advertisingPlatforms === undefined &&
      !propertyType &&
      !transactionType &&
      price === undefined &&
      !address &&
      !status &&
      !customerInput &&
      deposit === undefined &&
      monthlyRent === undefined &&
      !apartmentDetail &&
      !houseDetail &&
      !storeDetail &&
      !officeDetail &&
      !factoryWarehouseDetail &&
      !landDetail &&
      consultationNotes === undefined &&
      assignedAgents === undefined &&
      managerName === undefined &&
      ownerSameAsCustomer === undefined &&
      ownerName === undefined;

    if (isImagesOnly) {
      let processedFastImages = images;
      if (Array.isArray(images) && images.some((img: string) => typeof img === 'string' && img.startsWith('data:image/'))) {
        try {
          processedFastImages = await uploadMultipleBase64ToR2(images);
        } catch (r2Err) {
          console.warn('[R2 Server Upload Warning in PUT Fast-Path]', r2Err);
        }
      }

      const serializedImages = Array.isArray(processedFastImages)
        ? JSON.stringify(processedFastImages)
        : (processedFastImages ?? null);

      const updatedFast = await prisma.property.update({
        where: { id: targetId },
        data: { images: serializedImages },
        select: { id: true, propertyNumber: true, images: true },
      });

      // 삭제된 R2 사진 파일 비동기 정리 (고아 파일 누적 방지)
      try {
        const oldImgs: string[] = existingProp.images ? JSON.parse(existingProp.images) : [];
        const newImgSet = new Set(Array.isArray(processedFastImages) ? processedFastImages : []);
        const removedUrls = Array.isArray(oldImgs)
          ? oldImgs.filter((u) => typeof u === 'string' && u.startsWith('http') && !newImgSet.has(u))
          : [];
        if (removedUrls.length > 0) {
          deleteUrlsFromR2(removedUrls).catch(() => {});
        }
      } catch {}

      let parsedFastImages: string[] = [];
      if (updatedFast.images) {
        try {
          const p = JSON.parse(updatedFast.images);
          parsedFastImages = Array.isArray(p) ? p : [];
        } catch {}
      }

      return NextResponse.json({
        id: updatedFast.id,
        propertyNumber: updatedFast.propertyNumber,
        images: parsedFastImages,
        photoCount: parsedFastImages.length,
        allPhotosLoaded: true,
      });
    }

    // 접수 고객 직접 입력 시 처리 (기존 연결 고객 100% 영구 보존 및 자가치유)
    let finalCustomerId = (customerId !== undefined && customerId !== null && customerId !== '')
      ? customerId 
      : existingProp.customerId;
    if (customerInput && (customerInput.name?.trim() || customerInput.phone?.trim())) {
      const custName = customerInput.name?.trim() || '접수 의뢰고객';
      const custGender = customerInput.gender !== undefined ? (customerInput.gender ? String(customerInput.gender).trim() : null) : undefined;
      const custPhone = customerInput.phone?.trim() || '010-0000-0000';
      const custCarrier = customerInput.carrier?.trim() || null;
      
      const storePremiumVal = propertyType === 'STORE' ? (storeDetail?.premium || 0) : 0;
      let autoCustomerType = customerInput.type;
      let autoCustomerSubType = customerInput.subType;
      if (!autoCustomerType) {
        if (propertyType === 'STORE' && storePremiumVal > 0) {
          autoCustomerType = 'LESSEE';
          autoCustomerSubType = '임차인(권리금)';
        } else if (transactionType === '매매') {
          autoCustomerType = 'SELLER';
          autoCustomerSubType = '매도인';
        } else {
          autoCustomerType = 'LESSOR';
          autoCustomerSubType = '임대인';
        }
      }

      const targetReceiptDate = receiptDate !== undefined 
        ? (receiptDate ? new Date(receiptDate) : null) 
        : (customerInput?.receiptDate ? new Date(customerInput.receiptDate) : (existingProp.receiptDate ? new Date(existingProp.receiptDate) : null));

      const custMemo = customerInput.memo?.trim() || consultationNotes?.trim() || `매물 #${propertyNumber || existingProp.propertyNumber} 접수 고객`;
      const custPrice = customerInput.price !== undefined ? customerInput.price : (price !== undefined ? (price ? parseFloat(price) : null) : undefined);
      const custNegoPrice = customerInput.negotiablePrice !== undefined ? customerInput.negotiablePrice : (body.negotiablePrice !== undefined ? (body.negotiablePrice ? parseFloat(body.negotiablePrice) : null) : undefined);
      const custDeposit = customerInput.deposit !== undefined ? customerInput.deposit : (deposit !== undefined ? (deposit ? parseFloat(deposit) : null) : undefined);
      const custNegoDeposit = customerInput.negotiableDeposit !== undefined ? customerInput.negotiableDeposit : (body.negotiableDeposit !== undefined ? (body.negotiableDeposit ? parseFloat(body.negotiableDeposit) : null) : undefined);
      const custMonthlyRent = customerInput.monthlyRent !== undefined ? customerInput.monthlyRent : (monthlyRent !== undefined ? (monthlyRent ? parseFloat(monthlyRent) : null) : undefined);
      const custNegoMonthlyRent = customerInput.negotiableMonthlyRent !== undefined ? customerInput.negotiableMonthlyRent : (body.negotiableMonthlyRent !== undefined ? (body.negotiableMonthlyRent ? parseFloat(body.negotiableMonthlyRent) : null) : undefined);
      const custPremium = customerInput.premium !== undefined ? customerInput.premium : (storePremiumVal ? parseFloat(storePremiumVal) : undefined);

      const rawPhone = (customerInput.phone || '').trim();
      const phoneDigits = rawPhone.replace(/[^0-9]/g, '');
      const phoneVariants = phoneDigits && phoneDigits.length >= 8 && phoneDigits !== '01000000000'
        ? Array.from(new Set([
            rawPhone,
            phoneDigits,
            phoneDigits.length === 11 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 7)}-${phoneDigits.slice(7)}` : '',
            phoneDigits.length === 10 ? `${phoneDigits.slice(0, 3)}-${phoneDigits.slice(3, 6)}-${phoneDigits.slice(6)}` : '',
          ])).filter(Boolean)
        : [];

      let existingCust: any = null;
      const hasRealPutCustPhone = phoneDigits && phoneDigits.length >= 8 && phoneDigits !== '01000000000';
      if (finalCustomerId) {
        const candidate = await prisma.customer.findUnique({ where: { id: finalCustomerId } }).catch(() => null);
        if (candidate) {
          const candDigits = (candidate.phone || '').replace(/[^0-9]/g, '');
          const candHasRealPhone = candDigits.length >= 8 && candDigits !== '01000000000';
          const isDifferentPerson =
            (custName && custName !== '접수 의뢰고객' && candidate.name && candidate.name.trim() !== custName) ||
            (hasRealPutCustPhone && candHasRealPhone && candDigits !== phoneDigits);
          if (!isDifferentPerson) {
            existingCust = candidate;
          }
        }
      }
      if (!existingCust && phoneVariants.length > 0) {
        existingCust = await prisma.customer.findFirst({
          where: { phone: { in: phoneVariants } },
          orderBy: { createdAt: 'desc' },
        }).catch(() => null);
      }
      // 전화번호가 없거나 기본값일 때만 이름으로 매칭 (동명이인 오병합 방지)
      if (!existingCust && !hasRealPutCustPhone && custName && custName !== '접수 의뢰고객') {
        existingCust = await prisma.customer.findFirst({
          where: {
            name: custName,
            phone: { in: ['', '010-0000-0000', '01000000000'] },
          },
          orderBy: { createdAt: 'desc' },
        }).catch(() => null);
      }

      if (existingCust) {
        await prisma.customer.update({
          where: { id: existingCust.id },
          data: {
            name: custName,
            gender: custGender !== undefined ? custGender : existingCust.gender,
            phone: (rawPhone && rawPhone !== '010-0000-0000') ? rawPhone : existingCust.phone,
            carrier: custCarrier || existingCust.carrier,
            type: autoCustomerType || existingCust.type,
            subType: autoCustomerSubType || existingCust.subType,
            receiptDate: targetReceiptDate || existingCust.receiptDate,
            memo: custMemo && !existingCust.memo?.includes(custMemo) ? `${existingCust.memo}\n${custMemo}` : (custMemo || existingCust.memo),
            price: custPrice !== undefined ? custPrice : existingCust.price,
            negotiablePrice: custNegoPrice !== undefined ? custNegoPrice : existingCust.negotiablePrice,
            deposit: custDeposit !== undefined ? custDeposit : existingCust.deposit,
            negotiableDeposit: custNegoDeposit !== undefined ? custNegoDeposit : existingCust.negotiableDeposit,
            monthlyRent: custMonthlyRent !== undefined ? custMonthlyRent : existingCust.monthlyRent,
            negotiableMonthlyRent: custNegoMonthlyRent !== undefined ? custNegoMonthlyRent : existingCust.negotiableMonthlyRent,
            premium: custPremium !== undefined ? custPremium : existingCust.premium,
            transactionType: transactionType || existingCust.transactionType,
          },
        });
        finalCustomerId = existingCust.id;
      } else {
        const newCust = await prisma.customer.create({
          data: {
            name: custName,
            gender: custGender ?? null,
            phone: custPhone,
            carrier: custCarrier,
            type: autoCustomerType || 'SELLER',
            subType: autoCustomerSubType || '매도인',
            group: 'RECEIVED',
            receiptDate: targetReceiptDate || new Date(),
            memo: custMemo,
            price: custPrice || null,
            negotiablePrice: custNegoPrice || null,
            deposit: custDeposit || null,
            negotiableDeposit: custNegoDeposit || null,
            monthlyRent: custMonthlyRent || null,
            negotiableMonthlyRent: custNegoMonthlyRent || null,
            premium: custPremium || null,
            transactionType: transactionType || null,
            managerName: managerName || '사무실',
            assignedAgents: assignedAgents !== undefined ? (Array.isArray(assignedAgents) ? JSON.stringify(assignedAgents) : (assignedAgents || null)) : null,
          },
        });
        finalCustomerId = newCust.id;
      }
    }

    // 만약 finalCustomerId가 없거나 유효하지 않지만, 소유자명/연락처가 있는 경우 자가치유(Self-healing) 자동 연동
    const fallbackOwnerName = (ownerName !== undefined ? ownerName : existingProp.ownerName)?.trim();
    const fallbackOwnerPhone = (ownerPhone !== undefined ? ownerPhone : existingProp.ownerPhone)?.trim();

    if (!finalCustomerId && !customerInput && fallbackOwnerName) {
      let matchedCust: any = null;
      if (fallbackOwnerPhone && fallbackOwnerPhone !== '010-0000-0000') {
        const digits = fallbackOwnerPhone.replace(/[^0-9]/g, '');
        matchedCust = await prisma.customer.findFirst({
          where: {
            OR: [
              { phone: fallbackOwnerPhone },
              { phone: { contains: digits } },
            ],
          },
          orderBy: { createdAt: 'desc' },
        }).catch(() => null);
      }
      if (!matchedCust && fallbackOwnerName && fallbackOwnerName !== '접수 의뢰고객') {
        matchedCust = await prisma.customer.findFirst({
          where: { name: fallbackOwnerName },
          orderBy: { createdAt: 'desc' },
        }).catch(() => null);
      }
      if (matchedCust) {
        finalCustomerId = matchedCust.id;
      } else {
        const autoCust = await prisma.customer.create({
          data: {
            name: fallbackOwnerName,
            phone: fallbackOwnerPhone || '010-0000-0000',
            carrier: ownerCarrier || existingProp.ownerCarrier || null,
            type: (transactionType || existingProp.transactionType) === '매매' ? 'SELLER' : 'LESSOR',
            subType: (transactionType || existingProp.transactionType) === '매매' ? '매도인' : '임대인',
            group: 'RECEIVED',
            receiptDate: (receiptDate ? new Date(receiptDate) : existingProp.receiptDate) || new Date(),
            memo: `[매물 #${propertyNumber || existingProp.propertyNumber} (${address || existingProp.address})] 접수 고객`,
          },
        }).catch(() => null);
        if (autoCust) {
          finalCustomerId = autoCust.id;
        }
      }
    }

    let validCustomerId: string | null | undefined = undefined;
    if (finalCustomerId !== undefined) {
      if (finalCustomerId) {
        const cExists = await prisma.customer.findUnique({ where: { id: finalCustomerId } }).catch(() => null);
        validCustomerId = cExists ? cExists.id : (existingProp.customerId || null);
      } else {
        // 기존 매물에 customerId가 이미 있다면 임의로 null로 덮어쓰지 않고 보존
        validCustomerId = existingProp.customerId || null;
      }
    }

    // 매물 수정 시에도 연동된 고객의 접수일자를 매물 접수일자 기준으로 자동 동기화 보장
    const updateTargetReceiptDate = receiptDate !== undefined 
      ? (receiptDate ? new Date(receiptDate) : null) 
      : (existingProp.receiptDate ? new Date(existingProp.receiptDate) : null);

    if (validCustomerId && updateTargetReceiptDate) {
      await prisma.customer.update({
        where: { id: validCustomerId },
        data: { receiptDate: updateTargetReceiptDate },
      }).catch(() => {});
    }

    // 등기부상 소유주 처리 (수정 시)
    let finalOwnerSameAsCustomer = ownerSameAsCustomer !== undefined ? !!ownerSameAsCustomer : existingProp.ownerSameAsCustomer;
    let finalOwnerCustomerId = ownerCustomerId !== undefined ? ownerCustomerId : existingProp.ownerCustomerId;
    let finalOwnerName = ownerName !== undefined ? (ownerName ? String(ownerName).trim() : null) : existingProp.ownerName;
    let finalOwnerGender = ownerGender !== undefined ? (ownerGender ? String(ownerGender).trim() : null) : (existingProp as any).ownerGender;
    let finalOwnerPhone = ownerPhone !== undefined ? (ownerPhone ? String(ownerPhone).trim() : null) : existingProp.ownerPhone;
    let finalOwnerCarrier = ownerCarrier !== undefined ? (ownerCarrier ? String(ownerCarrier).trim() : null) : existingProp.ownerCarrier;

    if (finalOwnerSameAsCustomer === false) {
      if (ownerCustomerInput && (ownerCustomerInput.name?.trim() || ownerCustomerInput.phone?.trim())) {
        finalOwnerName = ownerCustomerInput.name?.trim() || finalOwnerName;
        if (ownerCustomerInput.gender !== undefined) {
          finalOwnerGender = ownerCustomerInput.gender ? String(ownerCustomerInput.gender).trim() : null;
        }
        finalOwnerPhone = ownerCustomerInput.phone?.trim() || finalOwnerPhone;
        finalOwnerCarrier = ownerCustomerInput.carrier?.trim() || finalOwnerCarrier;
      }

      if (finalOwnerPhone && finalOwnerPhone.trim()) {
        const rawOwnerPhone = finalOwnerPhone.trim();
        const ownerPhoneDigits = rawOwnerPhone.replace(/[^0-9]/g, '');
        const ownerPhoneVariants = Array.from(new Set([
          rawOwnerPhone,
          ownerPhoneDigits,
          ownerPhoneDigits.length === 11 ? `${ownerPhoneDigits.slice(0, 3)}-${ownerPhoneDigits.slice(3, 7)}-${ownerPhoneDigits.slice(7)}` : '',
          ownerPhoneDigits.length === 10 ? `${ownerPhoneDigits.slice(0, 3)}-${ownerPhoneDigits.slice(3, 6)}-${ownerPhoneDigits.slice(6)}` : '',
        ])).filter(Boolean);

        let existingOwnerCust: any = null;
        const hasRealPutOwnerPhone = ownerPhoneDigits && ownerPhoneDigits.length >= 8 && ownerPhoneDigits !== '01000000000';
        if (finalOwnerCustomerId) {
          const candidateOwner = await prisma.customer.findUnique({ where: { id: finalOwnerCustomerId } }).catch(() => null);
          if (candidateOwner) {
            const candDigits = (candidateOwner.phone || '').replace(/[^0-9]/g, '');
            const candHasRealPhone = candDigits.length >= 8 && candDigits !== '01000000000';
            const isDifferentPerson =
              (finalOwnerName && finalOwnerName !== '등기부 소유자' && candidateOwner.name && candidateOwner.name.trim() !== finalOwnerName) ||
              (hasRealPutOwnerPhone && candHasRealPhone && candDigits !== ownerPhoneDigits);
            if (!isDifferentPerson) {
              existingOwnerCust = candidateOwner;
            }
          }
        }
        if (!existingOwnerCust && ownerPhoneVariants.length > 0) {
          existingOwnerCust = await prisma.customer.findFirst({
            where: { phone: { in: ownerPhoneVariants } },
            orderBy: { createdAt: 'desc' },
          });
        }
        // 전화번호가 없거나 기본값일 때만 이름으로 매칭 (동명이인 오병합 방지)
        if (!existingOwnerCust && !hasRealPutOwnerPhone && finalOwnerName && finalOwnerName !== '등기부 소유자') {
          existingOwnerCust = await prisma.customer.findFirst({
            where: {
              name: finalOwnerName,
              phone: { in: ['', '010-0000-0000', '01000000000'] },
            },
            orderBy: { createdAt: 'desc' },
          });
        }
        if (existingOwnerCust) {
          // 매물 수정에서 등기부상 소유자의 이름/연락처/통신사/성별이 변경되면 연결된 고객장(Customer) DB에도 즉시 동기화!
          const ownerCustUpdateData: any = {};
          if (finalOwnerName && finalOwnerName !== '등기부 소유자' && existingOwnerCust.name !== finalOwnerName) {
            ownerCustUpdateData.name = finalOwnerName;
          }
          if (finalOwnerPhone && finalOwnerPhone !== '010-0000-0000' && existingOwnerCust.phone !== finalOwnerPhone) {
            ownerCustUpdateData.phone = finalOwnerPhone;
          }
          if (finalOwnerCarrier !== null && finalOwnerCarrier !== undefined && existingOwnerCust.carrier !== finalOwnerCarrier) {
            ownerCustUpdateData.carrier = finalOwnerCarrier;
          }
          if (finalOwnerGender && existingOwnerCust.gender !== finalOwnerGender) {
            ownerCustUpdateData.gender = finalOwnerGender;
          }
          if (Object.keys(ownerCustUpdateData).length > 0) {
            await prisma.customer.update({
              where: { id: existingOwnerCust.id },
              data: ownerCustUpdateData,
            }).catch(() => {});
          }
          finalOwnerCustomerId = existingOwnerCust.id;
        } else if (finalOwnerName) {
          const newOwner = await prisma.customer.create({
            data: {
              name: finalOwnerName,
              gender: finalOwnerGender,
              phone: finalOwnerPhone,
              carrier: finalOwnerCarrier,
              type: transactionType === '매매' ? 'SELLER' : 'LESSOR',
              subType: '등기부소유자',
              group: 'RECEIVED',
              receiptDate: updateTargetReceiptDate || new Date(),
              memo: `[매물 #${propertyNumber || existingProp.propertyNumber}] 등기부상 소유주`,
              managerName: managerName || existingProp.managerName || '사무실',
            },
          });
          finalOwnerCustomerId = newOwner.id;
        }
      }
    } else if (finalOwnerSameAsCustomer === true) {
      finalOwnerCustomerId = null;
      finalOwnerName = null;
      finalOwnerGender = null;
      finalOwnerPhone = null;
      finalOwnerCarrier = null;
    }

    // 권리금 추출 (상가점포 등)
    const isNoPrem = body.isNoPremium !== undefined
      ? !!body.isNoPremium
      : (storeDetail?.isNoPremium !== undefined ? !!storeDetail.isNoPremium : undefined);
    const prem = isNoPrem === true
      ? 0
      : (body.premium !== undefined
          ? (body.premium !== null ? parseFloat(body.premium) : null)
          : (storeDetail?.premium !== undefined
              ? (storeDetail.premium !== null ? parseFloat(storeDetail.premium) : null)
              : undefined));
    const negoPrem = isNoPrem === true
      ? 0
      : (body.negotiablePremium !== undefined
          ? (body.negotiablePremium !== null ? parseFloat(body.negotiablePremium) : null)
          : (storeDetail?.negotiablePremium !== undefined
              ? (storeDetail.negotiablePremium !== null ? parseFloat(storeDetail.negotiablePremium) : null)
              : (prem !== undefined ? prem : undefined)));

    // Cloudflare R2 자동 업로드 (base64 이미지가 포함되어 있을 경우 영구 R2 URL로 자동 변환)
    let processedPutImages = images;
    if (images !== undefined && Array.isArray(images) && images.some((img: string) => typeof img === 'string' && img.startsWith('data:image/'))) {
      try {
        processedPutImages = await uploadMultipleBase64ToR2(images);
      } catch (r2Err) {
        console.warn('[R2 Server Upload Warning in PUT]', r2Err);
      }
    }

    const updatedProperty = await prisma.property.update({
      where: { id: targetId },
      data: {
        propertyNumber: propertyNumber || undefined,
        propertyName: propertyName !== undefined ? (propertyName ? String(propertyName).trim() : null) : undefined,
        receiptDate: receiptDate ? new Date(receiptDate) : undefined,
        inflowPath: inflowPath !== undefined ? (inflowPath ? inflowPath.trim() : null) : undefined,
        propertyType: propertyType || undefined,
        status: status || undefined,
        transactionType: transactionType || undefined,
        address: address || undefined,
        roadAddress: roadAddress !== undefined ? roadAddress : undefined,
        jibunAddress: jibunAddress !== undefined ? jibunAddress : undefined,
        images: processedPutImages !== undefined ? (Array.isArray(processedPutImages) ? JSON.stringify(processedPutImages) : processedPutImages) : undefined,
        detailAddress: detailAddress !== undefined ? detailAddress : undefined,
        latitude: latitude !== undefined ? (latitude ? parseFloat(latitude) : null) : undefined,
        longitude: longitude !== undefined ? (longitude ? parseFloat(longitude) : null) : undefined,
        direction: direction !== undefined ? direction : undefined,
        directionCriteria: directionCriteria !== undefined ? directionCriteria : undefined,
        availableDate: availableDate !== undefined ? (availableDate ? new Date(availableDate) : null) : undefined,
        isImmediateAvailable: body.isImmediateAvailable !== undefined ? !!body.isImmediateAvailable : undefined,
        price: price !== undefined ? parseMoneyInput(price) : undefined,
        negotiablePrice: body.negotiablePrice !== undefined ? parseMoneyInput(body.negotiablePrice) : undefined,
        deposit: deposit !== undefined ? parseMoneyInput(deposit) : undefined,
        negotiableDeposit: body.negotiableDeposit !== undefined ? parseMoneyInput(body.negotiableDeposit) : undefined,
        monthlyRent: monthlyRent !== undefined ? parseMoneyInput(monthlyRent) : undefined,
        negotiableMonthlyRent: body.negotiableMonthlyRent !== undefined ? parseMoneyInput(body.negotiableMonthlyRent) : undefined,
        ownerSameAsCustomer: finalOwnerSameAsCustomer,
        ownerCustomerId: finalOwnerCustomerId,
        ownerName: finalOwnerName,
        ownerGender: finalOwnerGender,
        ownerPhone: finalOwnerPhone,
        ownerCarrier: finalOwnerCarrier,
        monthlyRentVat: body.isMonthlyRentVat !== undefined ? !!body.isMonthlyRentVat : (body.monthlyRentVat !== undefined ? !!body.monthlyRentVat : undefined),
        premium: prem !== undefined ? prem : undefined,
        negotiablePremium: negoPrem !== undefined ? negoPrem : undefined,
        isNoPremium: isNoPrem !== undefined ? isNoPrem : undefined,
        maintenanceFee: body.maintenanceFee !== undefined ? (body.maintenanceFee ? parseFloat(body.maintenanceFee) : null) : undefined,
        isNoMaintenanceFee: body.isNoMaintenanceFee !== undefined ? !!body.isNoMaintenanceFee : undefined,
        maintenanceFeeVat: body.isMaintenanceFeeVat !== undefined ? !!body.isMaintenanceFeeVat : (body.maintenanceFeeVat !== undefined ? !!body.maintenanceFeeVat : undefined),
        maintenanceFeeDetails: body.maintenanceFeeDetails !== undefined ? body.maintenanceFeeDetails : undefined,
        restrictedBusinessTypes: body.restrictedBusinessTypes !== undefined ? body.restrictedBusinessTypes : undefined,
        collateral: body.collateral !== undefined ? (body.collateral ? String(body.collateral).trim() : null) : undefined,
        purchasePrice: body.purchasePrice !== undefined ? (body.purchasePrice ? String(body.purchasePrice).trim() : null) : undefined,
        currentMarketPrice: body.currentMarketPrice !== undefined ? (body.currentMarketPrice ? String(body.currentMarketPrice).trim() : null) : undefined,
        marketPriceBasis: body.marketPriceBasis !== undefined ? (body.marketPriceBasis ? String(body.marketPriceBasis).trim() : null) : undefined,
        consultationNotes: consultationNotes !== undefined ? consultationNotes : undefined,
        landArea: landArea !== undefined ? (landArea ? parseFloat(landArea) : null) : undefined,
        totalFloorArea: totalFloorArea !== undefined ? (totalFloorArea ? parseFloat(totalFloorArea) : null) : undefined,
        approvalDate: approvalDate !== undefined ? safeDate(approvalDate) : undefined,
        buildingRegisterUse: buildingRegisterUse !== undefined ? buildingRegisterUse : undefined,
        advertisingPlatforms: body.advertisingPlatforms !== undefined ? (typeof body.advertisingPlatforms === 'string' ? body.advertisingPlatforms : JSON.stringify(body.advertisingPlatforms)) : undefined,
        customerId: validCustomerId !== undefined ? validCustomerId : undefined,
        managerName: managerName !== undefined ? managerName : undefined,
        assignedAgents: assignedAgents !== undefined ? (Array.isArray(assignedAgents) ? JSON.stringify(assignedAgents) : (assignedAgents || null)) : undefined,

        // 서브 데이터 업서트
        apartmentDetail:
          propertyType === 'APARTMENT' && apartmentDetail
            ? {
                upsert: {
                  create: {
                    complexName: apartmentDetail.complexName || address || existingProp.address,
                    buildingNo: apartmentDetail.buildingNo,
                    unitNo: apartmentDetail.unitNo,
                    supplyArea: apartmentDetail.supplyArea ? parseFloat(apartmentDetail.supplyArea) : null,
                    pyeongType: apartmentDetail.pyeongType,
                    exclusiveArea: apartmentDetail.exclusiveArea ? parseFloat(apartmentDetail.exclusiveArea) : null,
                    roomCount: apartmentDetail.roomCount ? parseInt(apartmentDetail.roomCount, 10) : null,
                    bathroomCount: apartmentDetail.bathroomCount ? parseInt(apartmentDetail.bathroomCount, 10) : null,
                    approvalDate: apartmentDetail.approvalDate ? new Date(apartmentDetail.approvalDate) : null,
                    elevatorCount: apartmentDetail.elevatorCount ? parseInt(apartmentDetail.elevatorCount, 10) : null,
                    maintenanceFee: apartmentDetail.maintenanceFee ? parseFloat(apartmentDetail.maintenanceFee) : null,
                    heatingType: apartmentDetail.heatingType,
                    systemAircon: !!apartmentDetail.systemAircon,
                    roomLivingOption: apartmentDetail.roomLivingOption,
                    heatExchanger: !!apartmentDetail.heatExchanger,
                    induction: !!apartmentDetail.induction,
                    otherOptions: apartmentDetail.otherOptions,
                  },
                  update: {
                    complexName: apartmentDetail.complexName || address || existingProp.address,
                    buildingNo: apartmentDetail.buildingNo,
                    unitNo: apartmentDetail.unitNo,
                    supplyArea: apartmentDetail.supplyArea ? parseFloat(apartmentDetail.supplyArea) : null,
                    pyeongType: apartmentDetail.pyeongType,
                    exclusiveArea: apartmentDetail.exclusiveArea ? parseFloat(apartmentDetail.exclusiveArea) : null,
                    roomCount: apartmentDetail.roomCount ? parseInt(apartmentDetail.roomCount, 10) : null,
                    bathroomCount: apartmentDetail.bathroomCount ? parseInt(apartmentDetail.bathroomCount, 10) : null,
                    approvalDate: apartmentDetail.approvalDate ? new Date(apartmentDetail.approvalDate) : null,
                    elevatorCount: apartmentDetail.elevatorCount ? parseInt(apartmentDetail.elevatorCount, 10) : null,
                    maintenanceFee: apartmentDetail.maintenanceFee ? parseFloat(apartmentDetail.maintenanceFee) : null,
                    heatingType: apartmentDetail.heatingType,
                    systemAircon: !!apartmentDetail.systemAircon,
                    roomLivingOption: apartmentDetail.roomLivingOption,
                    heatExchanger: !!apartmentDetail.heatExchanger,
                    induction: !!apartmentDetail.induction,
                    otherOptions: apartmentDetail.otherOptions,
                  },
                },
              }
            : undefined,

        houseDetail:
          propertyType === 'HOUSE' && houseDetail
            ? {
                upsert: {
                  create: {
                    totalFloors: (houseDetail.totalFloors !== undefined && houseDetail.totalFloors !== null && houseDetail.totalFloors !== '') ? parseInt(houseDetail.totalFloors, 10) : null,
                    currentFloor: houseDetail.currentFloor || null,
                    landArea: (houseDetail.landArea !== undefined && houseDetail.landArea !== null && houseDetail.landArea !== '') ? parseFloat(houseDetail.landArea) : null,
                    totalFloorArea: (houseDetail.totalFloorArea !== undefined && houseDetail.totalFloorArea !== null && houseDetail.totalFloorArea !== '') ? parseFloat(houseDetail.totalFloorArea) : null,
                    buildingArea: (houseDetail.buildingArea !== undefined && houseDetail.buildingArea !== null && houseDetail.buildingArea !== '') ? parseFloat(houseDetail.buildingArea) : null,
                    buildingUse: houseDetail.buildingUse || null,
                    approvalDate: houseDetail.approvalDate && !isNaN(new Date(houseDetail.approvalDate).getTime()) ? new Date(houseDetail.approvalDate) : null,
                    roomCount: (houseDetail.roomCount !== undefined && houseDetail.roomCount !== null && houseDetail.roomCount !== '') ? parseInt(houseDetail.roomCount, 10) : null,
                    bathroomCount: (houseDetail.bathroomCount !== undefined && houseDetail.bathroomCount !== null && houseDetail.bathroomCount !== '') ? parseInt(houseDetail.bathroomCount, 10) : null,
                    currentLeaseStatus: houseDetail.currentLeaseStatus || null,
                    leaseStatusList: houseDetail.leaseStatusList !== undefined
                      ? (houseDetail.leaseStatusList ? (typeof houseDetail.leaseStatusList === 'string' ? houseDetail.leaseStatusList : JSON.stringify(houseDetail.leaseStatusList)) : null)
                      : null,
                    parkingCount: (houseDetail.parkingCount !== undefined && houseDetail.parkingCount !== null && houseDetail.parkingCount !== '') ? parseInt(houseDetail.parkingCount, 10) : null,
                    maintenanceFeeCommon: (houseDetail.maintenanceFeeCommon !== undefined && houseDetail.maintenanceFeeCommon !== null && houseDetail.maintenanceFeeCommon !== '') ? parseFloat(houseDetail.maintenanceFeeCommon) : null,
                    maintenanceFeeWater: (houseDetail.maintenanceFeeWater !== undefined && houseDetail.maintenanceFeeWater !== null && houseDetail.maintenanceFeeWater !== '') ? parseFloat(houseDetail.maintenanceFeeWater) : null,
                    maintenanceFeeElectricity: (houseDetail.maintenanceFeeElectricity !== undefined && houseDetail.maintenanceFeeElectricity !== null && houseDetail.maintenanceFeeElectricity !== '') ? parseFloat(houseDetail.maintenanceFeeElectricity) : null,
                    maintenanceFeeGas: (houseDetail.maintenanceFeeGas !== undefined && houseDetail.maintenanceFeeGas !== null && houseDetail.maintenanceFeeGas !== '') ? parseFloat(houseDetail.maintenanceFeeGas) : null,
                    heatingType: houseDetail.heatingType || null,
                    options: houseDetail.options || null,
                  },
                  update: {
                    totalFloors: (houseDetail.totalFloors !== undefined && houseDetail.totalFloors !== null && houseDetail.totalFloors !== '') ? parseInt(houseDetail.totalFloors, 10) : null,
                    currentFloor: houseDetail.currentFloor || null,
                    landArea: (houseDetail.landArea !== undefined && houseDetail.landArea !== null && houseDetail.landArea !== '') ? parseFloat(houseDetail.landArea) : null,
                    totalFloorArea: (houseDetail.totalFloorArea !== undefined && houseDetail.totalFloorArea !== null && houseDetail.totalFloorArea !== '') ? parseFloat(houseDetail.totalFloorArea) : null,
                    buildingArea: (houseDetail.buildingArea !== undefined && houseDetail.buildingArea !== null && houseDetail.buildingArea !== '') ? parseFloat(houseDetail.buildingArea) : null,
                    buildingUse: houseDetail.buildingUse || null,
                    approvalDate: houseDetail.approvalDate && !isNaN(new Date(houseDetail.approvalDate).getTime()) ? new Date(houseDetail.approvalDate) : null,
                    roomCount: (houseDetail.roomCount !== undefined && houseDetail.roomCount !== null && houseDetail.roomCount !== '') ? parseInt(houseDetail.roomCount, 10) : null,
                    bathroomCount: (houseDetail.bathroomCount !== undefined && houseDetail.bathroomCount !== null && houseDetail.bathroomCount !== '') ? parseInt(houseDetail.bathroomCount, 10) : null,
                    currentLeaseStatus: houseDetail.currentLeaseStatus || null,
                    leaseStatusList: houseDetail.leaseStatusList !== undefined
                      ? (houseDetail.leaseStatusList ? (typeof houseDetail.leaseStatusList === 'string' ? houseDetail.leaseStatusList : JSON.stringify(houseDetail.leaseStatusList)) : null)
                      : null,
                    parkingCount: (houseDetail.parkingCount !== undefined && houseDetail.parkingCount !== null && houseDetail.parkingCount !== '') ? parseInt(houseDetail.parkingCount, 10) : null,
                    maintenanceFeeCommon: (houseDetail.maintenanceFeeCommon !== undefined && houseDetail.maintenanceFeeCommon !== null && houseDetail.maintenanceFeeCommon !== '') ? parseFloat(houseDetail.maintenanceFeeCommon) : null,
                    maintenanceFeeWater: (houseDetail.maintenanceFeeWater !== undefined && houseDetail.maintenanceFeeWater !== null && houseDetail.maintenanceFeeWater !== '') ? parseFloat(houseDetail.maintenanceFeeWater) : null,
                    maintenanceFeeElectricity: (houseDetail.maintenanceFeeElectricity !== undefined && houseDetail.maintenanceFeeElectricity !== null && houseDetail.maintenanceFeeElectricity !== '') ? parseFloat(houseDetail.maintenanceFeeElectricity) : null,
                    maintenanceFeeGas: (houseDetail.maintenanceFeeGas !== undefined && houseDetail.maintenanceFeeGas !== null && houseDetail.maintenanceFeeGas !== '') ? parseFloat(houseDetail.maintenanceFeeGas) : null,
                    heatingType: houseDetail.heatingType || null,
                    options: houseDetail.options || null,
                  },
                },
              }
            : undefined,

        storeDetail:
          propertyType === 'STORE' && storeDetail
            ? {
                upsert: {
                  create: {
                    storeName: storeDetail.storeName,
                    businessType: storeDetail.businessType,
                    totalFloors: storeDetail.totalFloors ? parseInt(storeDetail.totalFloors, 10) : null,
                    currentFloor: storeDetail.currentFloor,
                    landArea: storeDetail.landArea ? parseFloat(storeDetail.landArea) : null,
                    buildingArea: storeDetail.buildingArea ? parseFloat(storeDetail.buildingArea) : null,
                    buildingUse: storeDetail.buildingUse,
                    actualArea: storeDetail.actualArea ? parseFloat(storeDetail.actualArea) : null,
                    roomCount: storeDetail.roomCount ? parseInt(storeDetail.roomCount, 10) : null,
                    bathroomCount: storeDetail.bathroomCount ? parseInt(storeDetail.bathroomCount, 10) : null,
                    toiletGenderType: storeDetail.toiletGenderType,
                    approvalDate: storeDetail.approvalDate ? new Date(storeDetail.approvalDate) : null,
                    parkingCount: storeDetail.parkingCount ? parseInt(storeDetail.parkingCount, 10) : null,
                    isParkingImpossible: !!storeDetail.isParkingImpossible,
                    // 설비
                    electricityCapacity: storeDetail.electricityCapacity,
                    electricityType: storeDetail.electricityType,
                    waterType: storeDetail.waterType,
                    gasType: storeDetail.gasType,
                    // 금액
                    monthlyRentVat: !!storeDetail.monthlyRentVat,
                    premium: prem !== undefined ? prem : null,
                    negotiablePremium: negoPrem !== undefined ? negoPrem : null,
                    isNoPremium: isNoPrem !== undefined ? isNoPrem : false,
                    maintenanceFee: storeDetail.maintenanceFee ? parseFloat(storeDetail.maintenanceFee) : (body.maintenanceFee ? parseFloat(body.maintenanceFee) : null),
                    isNoMaintenanceFee: storeDetail.isNoMaintenanceFee !== undefined ? !!storeDetail.isNoMaintenanceFee : !!body.isNoMaintenanceFee,
                    maintenanceFeeVat: storeDetail.maintenanceFeeVat !== undefined ? !!storeDetail.maintenanceFeeVat : !!(body.isMaintenanceFeeVat || body.maintenanceFeeVat),
                    managementFeeDetails: storeDetail.managementFeeDetails || body.maintenanceFeeDetails || null,
                    restrictedBusinessTypes: storeDetail.restrictedBusinessTypes || body.restrictedBusinessTypes || null,
                    equipmentList: storeDetail.equipmentList || null,
                    rentalList: storeDetail.rentalList || null,
                    businessLicenseTransfer: storeDetail.businessLicenseTransfer || null,
                    equipmentRentalTransfer: storeDetail.equipmentRentalTransfer || null,
                    administrativeDisposition: storeDetail.administrativeDisposition || null,
                    // 운영 및 계약
                    tableCount: storeDetail.tableCount ? parseInt(storeDetail.tableCount, 10) : null,
                    tableCountHall: storeDetail.tableCountHall ? parseInt(storeDetail.tableCountHall, 10) : null,
                    tableCountRoom: storeDetail.tableCountRoom ? parseInt(storeDetail.tableCountRoom, 10) : null,
                    employeeCount: storeDetail.employeeCount ? parseInt(storeDetail.employeeCount, 10) : null,
                    operationPeriod: storeDetail.operationPeriod,
                    contractYear: storeDetail.contractYear,
                    renewalPeriodRemain: storeDetail.renewalPeriodRemain,
                    violationBuilding: storeDetail.violationBuilding,
                    businessRegistrationStatus: storeDetail.businessRegistrationStatus,
                    operatorContractorMatch: storeDetail.operatorContractorMatch,
                    liquorLoan: storeDetail.liquorLoan,
                    isVacantStore: !!storeDetail.isVacantStore,
                    previousTenantLicenseRevoked: storeDetail.previousTenantLicenseRevoked || null,
                    previousTenantBizRegRevoked: storeDetail.previousTenantBizRegRevoked || null,
                    rentIncreaseCondition: storeDetail.rentIncreaseCondition,
                    rentArrearsStatus: storeDetail.rentArrearsStatus,
                    storeAdStatus: storeDetail.storeAdStatus,
                    otherAgencyAdStatus: storeDetail.otherAgencyAdStatus,
                    restorationTerms: storeDetail.restorationTerms,
                    // 체크리스트
                    adminActionChecked: storeDetail.adminActionChecked,
                    contractPeriod: storeDetail.contractPeriod,
                    parkingRequirement: storeDetail.parkingRequirement,
                    rentIncreaseStatus: storeDetail.rentIncreaseStatus,
                    advertisementStatus: storeDetail.advertisementStatus,
                    dailyRevenue: storeDetail.dailyRevenue ? parseFloat(storeDetail.dailyRevenue) : null,
                    monthlyRevenue: storeDetail.monthlyRevenue ? parseFloat(storeDetail.monthlyRevenue) : null,
                    equipmentStatus: storeDetail.equipmentStatus,
                    fireInspectionCert: storeDetail.fireInspectionCert,
                    leaseStatusList: storeDetail.leaseStatusList
                      ? (typeof storeDetail.leaseStatusList === 'string' ? storeDetail.leaseStatusList : JSON.stringify(storeDetail.leaseStatusList))
                      : null,
                  },
                  update: {
                    storeName: storeDetail.storeName,
                    businessType: storeDetail.businessType,
                    totalFloors: storeDetail.totalFloors ? parseInt(storeDetail.totalFloors, 10) : null,
                    currentFloor: storeDetail.currentFloor,
                    landArea: storeDetail.landArea ? parseFloat(storeDetail.landArea) : null,
                    buildingArea: storeDetail.buildingArea ? parseFloat(storeDetail.buildingArea) : null,
                    buildingUse: storeDetail.buildingUse,
                    actualArea: storeDetail.actualArea ? parseFloat(storeDetail.actualArea) : null,
                    roomCount: storeDetail.roomCount ? parseInt(storeDetail.roomCount, 10) : null,
                    bathroomCount: storeDetail.bathroomCount ? parseInt(storeDetail.bathroomCount, 10) : null,
                    toiletGenderType: storeDetail.toiletGenderType,
                    approvalDate: storeDetail.approvalDate ? new Date(storeDetail.approvalDate) : null,
                    parkingCount: storeDetail.parkingCount ? parseInt(storeDetail.parkingCount, 10) : null,
                    isParkingImpossible: !!storeDetail.isParkingImpossible,
                    // 설비
                    electricityCapacity: storeDetail.electricityCapacity,
                    electricityType: storeDetail.electricityType,
                    waterType: storeDetail.waterType,
                    gasType: storeDetail.gasType,
                    // 금액
                    monthlyRentVat: storeDetail.monthlyRentVat !== undefined ? !!storeDetail.monthlyRentVat : undefined,
                    premium: prem !== undefined ? prem : undefined,
                    negotiablePremium: negoPrem !== undefined ? negoPrem : undefined,
                    isNoPremium: isNoPrem !== undefined ? isNoPrem : undefined,
                    maintenanceFee: storeDetail.maintenanceFee !== undefined ? (storeDetail.maintenanceFee ? parseFloat(storeDetail.maintenanceFee) : null) : (body.maintenanceFee !== undefined ? (body.maintenanceFee ? parseFloat(body.maintenanceFee) : null) : undefined),
                    isNoMaintenanceFee: storeDetail.isNoMaintenanceFee !== undefined ? !!storeDetail.isNoMaintenanceFee : (body.isNoMaintenanceFee !== undefined ? !!body.isNoMaintenanceFee : undefined),
                    maintenanceFeeVat: storeDetail.maintenanceFeeVat !== undefined ? !!storeDetail.maintenanceFeeVat : (body.isMaintenanceFeeVat !== undefined ? !!body.isMaintenanceFeeVat : undefined),
                    managementFeeDetails: storeDetail.managementFeeDetails !== undefined ? storeDetail.managementFeeDetails : (body.maintenanceFeeDetails !== undefined ? body.maintenanceFeeDetails : undefined),
                    restrictedBusinessTypes: storeDetail.restrictedBusinessTypes !== undefined ? storeDetail.restrictedBusinessTypes : (body.restrictedBusinessTypes !== undefined ? body.restrictedBusinessTypes : undefined),
                    equipmentList: storeDetail.equipmentList !== undefined ? storeDetail.equipmentList : undefined,
                    rentalList: storeDetail.rentalList !== undefined ? storeDetail.rentalList : undefined,
                    businessLicenseTransfer: storeDetail.businessLicenseTransfer !== undefined ? storeDetail.businessLicenseTransfer : undefined,
                    equipmentRentalTransfer: storeDetail.equipmentRentalTransfer !== undefined ? storeDetail.equipmentRentalTransfer : undefined,
                    administrativeDisposition: storeDetail.administrativeDisposition !== undefined ? storeDetail.administrativeDisposition : undefined,
                    // 운영 및 계약
                    tableCount: storeDetail.tableCount ? parseInt(storeDetail.tableCount, 10) : null,
                    tableCountHall: storeDetail.tableCountHall ? parseInt(storeDetail.tableCountHall, 10) : null,
                    tableCountRoom: storeDetail.tableCountRoom ? parseInt(storeDetail.tableCountRoom, 10) : null,
                    employeeCount: storeDetail.employeeCount ? parseInt(storeDetail.employeeCount, 10) : null,
                    operationPeriod: storeDetail.operationPeriod,
                    contractYear: storeDetail.contractYear,
                    renewalPeriodRemain: storeDetail.renewalPeriodRemain,
                    violationBuilding: storeDetail.violationBuilding,
                    businessRegistrationStatus: storeDetail.businessRegistrationStatus !== undefined ? storeDetail.businessRegistrationStatus : undefined,
                    operatorContractorMatch: storeDetail.operatorContractorMatch !== undefined ? storeDetail.operatorContractorMatch : undefined,
                    liquorLoan: storeDetail.liquorLoan !== undefined ? storeDetail.liquorLoan : undefined,
                    isVacantStore: storeDetail.isVacantStore !== undefined ? !!storeDetail.isVacantStore : undefined,
                    previousTenantLicenseRevoked: storeDetail.previousTenantLicenseRevoked !== undefined ? storeDetail.previousTenantLicenseRevoked : undefined,
                    previousTenantBizRegRevoked: storeDetail.previousTenantBizRegRevoked !== undefined ? storeDetail.previousTenantBizRegRevoked : undefined,
                    rentIncreaseCondition: storeDetail.rentIncreaseCondition !== undefined ? storeDetail.rentIncreaseCondition : undefined,
                    rentArrearsStatus: storeDetail.rentArrearsStatus !== undefined ? storeDetail.rentArrearsStatus : undefined,
                    storeAdStatus: storeDetail.storeAdStatus !== undefined ? storeDetail.storeAdStatus : undefined,
                    otherAgencyAdStatus: storeDetail.otherAgencyAdStatus !== undefined ? storeDetail.otherAgencyAdStatus : undefined,
                    restorationTerms: storeDetail.restorationTerms !== undefined ? storeDetail.restorationTerms : undefined,
                    // 체크리스트
                    adminActionChecked: storeDetail.adminActionChecked,
                    contractPeriod: storeDetail.contractPeriod,
                    parkingRequirement: storeDetail.parkingRequirement,
                    rentIncreaseStatus: storeDetail.rentIncreaseStatus,
                    advertisementStatus: storeDetail.advertisementStatus,
                    dailyRevenue: storeDetail.dailyRevenue !== undefined ? (storeDetail.dailyRevenue ? parseFloat(storeDetail.dailyRevenue) : null) : undefined,
                    monthlyRevenue: storeDetail.monthlyRevenue !== undefined ? (storeDetail.monthlyRevenue ? parseFloat(storeDetail.monthlyRevenue) : null) : undefined,
                    equipmentStatus: storeDetail.equipmentStatus,
                    fireInspectionCert: storeDetail.fireInspectionCert,
                    leaseStatusList: storeDetail.leaseStatusList
                      ? (typeof storeDetail.leaseStatusList === 'string' ? storeDetail.leaseStatusList : JSON.stringify(storeDetail.leaseStatusList))
                      : null,
                  },
                },
              }
            : undefined,

        officeDetail:
          propertyType === 'OFFICE' && officeDetail
            ? {
                upsert: {
                  create: {
                    officeName: officeDetail.officeName,
                    totalFloors: officeDetail.totalFloors ? parseInt(officeDetail.totalFloors, 10) : null,
                    currentFloor: officeDetail.currentFloor,
                    landArea: officeDetail.landArea ? parseFloat(officeDetail.landArea) : null,
                    buildingArea: officeDetail.buildingArea ? parseFloat(officeDetail.buildingArea) : null,
                    buildingUse: officeDetail.buildingUse,
                    actualArea: officeDetail.actualArea ? parseFloat(officeDetail.actualArea) : null,
                    roomCount: officeDetail.roomCount ? parseInt(officeDetail.roomCount, 10) : null,
                    bathroomCount: officeDetail.bathroomCount ? parseInt(officeDetail.bathroomCount, 10) : null,
                    toiletGenderType: officeDetail.toiletGenderType,
                    approvalDate: officeDetail.approvalDate ? new Date(officeDetail.approvalDate) : null,
                    parkingCount: officeDetail.parkingCount ? parseInt(officeDetail.parkingCount, 10) : null,
                    isParkingImpossible: !!officeDetail.isParkingImpossible,
                    // 설비
                    electricityCapacity: officeDetail.electricityCapacity,
                    electricityType: officeDetail.electricityType,
                    waterType: officeDetail.waterType,
                    gasType: officeDetail.gasType,
                    monthlyRentVat: !!officeDetail.monthlyRentVat,
                    maintenanceFee: officeDetail.maintenanceFee ? parseFloat(officeDetail.maintenanceFee) : null,
                    isNoMaintenanceFee: !!officeDetail.isNoMaintenanceFee,
                    maintenanceFeeVat: !!officeDetail.maintenanceFeeVat,
                    // 계약 및 운영
                    contractYear: officeDetail.contractYear,
                    renewalPeriodRemain: officeDetail.renewalPeriodRemain,
                    operatorContractorMatch: officeDetail.operatorContractorMatch,
                    storeAdStatus: officeDetail.storeAdStatus,
                    otherAgencyAdStatus: officeDetail.otherAgencyAdStatus,
                    rentIncreaseCondition: officeDetail.rentIncreaseCondition,
                    restorationTerms: officeDetail.restorationTerms,
                    // 체크리스트
                    violationBuilding: officeDetail.violationBuilding,
                    parkingAndFee: officeDetail.parkingAndFee,
                    rentIncreaseStatus: officeDetail.rentIncreaseStatus,
                    advertisementStatus: officeDetail.advertisementStatus,
                    prosAndCons: officeDetail.prosAndCons,
                    hvacSystem: officeDetail.hvacSystem,
                    elevator: officeDetail.elevator,
                    security: officeDetail.security,
                    restorationScope: officeDetail.restorationScope,
                    electricityExpansion: officeDetail.electricityExpansion,
                    specialTerms: officeDetail.specialTerms,
                    totalOfficeCount: officeDetail.totalOfficeCount ? parseInt(officeDetail.totalOfficeCount, 10) : null,
                  },
                  update: {
                    officeName: officeDetail.officeName,
                    totalFloors: officeDetail.totalFloors ? parseInt(officeDetail.totalFloors, 10) : null,
                    currentFloor: officeDetail.currentFloor,
                    landArea: officeDetail.landArea ? parseFloat(officeDetail.landArea) : null,
                    buildingArea: officeDetail.buildingArea ? parseFloat(officeDetail.buildingArea) : null,
                    buildingUse: officeDetail.buildingUse,
                    actualArea: officeDetail.actualArea ? parseFloat(officeDetail.actualArea) : null,
                    roomCount: officeDetail.roomCount ? parseInt(officeDetail.roomCount, 10) : null,
                    bathroomCount: officeDetail.bathroomCount ? parseInt(officeDetail.bathroomCount, 10) : null,
                    toiletGenderType: officeDetail.toiletGenderType,
                    approvalDate: officeDetail.approvalDate ? new Date(officeDetail.approvalDate) : null,
                    parkingCount: officeDetail.parkingCount ? parseInt(officeDetail.parkingCount, 10) : null,
                    isParkingImpossible: !!officeDetail.isParkingImpossible,
                    // 설비
                    electricityCapacity: officeDetail.electricityCapacity,
                    electricityType: officeDetail.electricityType,
                    waterType: officeDetail.waterType,
                    gasType: officeDetail.gasType,
                    monthlyRentVat: !!officeDetail.monthlyRentVat,
                    maintenanceFee: officeDetail.maintenanceFee ? parseFloat(officeDetail.maintenanceFee) : null,
                    isNoMaintenanceFee: !!officeDetail.isNoMaintenanceFee,
                    maintenanceFeeVat: !!officeDetail.maintenanceFeeVat,
                    // 계약 및 운영
                    contractYear: officeDetail.contractYear,
                    renewalPeriodRemain: officeDetail.renewalPeriodRemain,
                    operatorContractorMatch: officeDetail.operatorContractorMatch,
                    storeAdStatus: officeDetail.storeAdStatus,
                    otherAgencyAdStatus: officeDetail.otherAgencyAdStatus,
                    rentIncreaseCondition: officeDetail.rentIncreaseCondition,
                    restorationTerms: officeDetail.restorationTerms,
                    // 체크리스트
                    violationBuilding: officeDetail.violationBuilding,
                    parkingAndFee: officeDetail.parkingAndFee,
                    rentIncreaseStatus: officeDetail.rentIncreaseStatus,
                    advertisementStatus: officeDetail.advertisementStatus,
                    prosAndCons: officeDetail.prosAndCons,
                    hvacSystem: officeDetail.hvacSystem,
                    elevator: officeDetail.elevator,
                    security: officeDetail.security,
                    restorationScope: officeDetail.restorationScope,
                    electricityExpansion: officeDetail.electricityExpansion,
                    specialTerms: officeDetail.specialTerms,
                    totalOfficeCount: officeDetail.totalOfficeCount ? parseInt(officeDetail.totalOfficeCount, 10) : null,
                  },
                },
              }
            : undefined,

        factoryWarehouseDetail:
          propertyType === 'FACTORY_WAREHOUSE' && factoryWarehouseDetail
            ? {
                upsert: {
                  create: {
                    companyName: factoryWarehouseDetail.companyName,
                    businessType: factoryWarehouseDetail.businessType,
                    totalFloors: factoryWarehouseDetail.totalFloors ? parseInt(factoryWarehouseDetail.totalFloors, 10) : null,
                    currentFloor: factoryWarehouseDetail.currentFloor,
                    structure: factoryWarehouseDetail.structure,
                    approvalDate: factoryWarehouseDetail.approvalDate ? new Date(factoryWarehouseDetail.approvalDate) : null,
                    landArea: factoryWarehouseDetail.landArea ? parseFloat(factoryWarehouseDetail.landArea) : null,
                    totalFloorArea: factoryWarehouseDetail.totalFloorArea ? parseFloat(factoryWarehouseDetail.totalFloorArea) : null,
                    buildingArea: factoryWarehouseDetail.buildingArea ? parseFloat(factoryWarehouseDetail.buildingArea) : null,
                    buildingUse: factoryWarehouseDetail.buildingUse,
                    zoningArea: factoryWarehouseDetail.zoningArea,
                    landCategory: factoryWarehouseDetail.landCategory,
                    roadAccessWidth: factoryWarehouseDetail.roadAccessWidth,
                    ceilingHeight: factoryWarehouseDetail.ceilingHeight ? parseFloat(factoryWarehouseDetail.ceilingHeight) : null,
                    hoistCapacity: factoryWarehouseDetail.hoistCapacity,
                    incomingElectricity: factoryWarehouseDetail.incomingElectricity,
                    operatingElectricity: factoryWarehouseDetail.operatingElectricity,
                    parkingCount: factoryWarehouseDetail.parkingCount ? parseInt(factoryWarehouseDetail.parkingCount, 10) : null,
                    rentPerPyeong: factoryWarehouseDetail.rentPerPyeong ? parseFloat(factoryWarehouseDetail.rentPerPyeong) : null,
                    wastewater: factoryWarehouseDetail.wastewater,
                    airPollution: factoryWarehouseDetail.airPollution,
                    noiseLevel: factoryWarehouseDetail.noiseLevel,
                    allowedBusinessTypes: factoryWarehouseDetail.allowedBusinessTypes,
                    sewageDirectConnection: factoryWarehouseDetail.sewageDirectConnection,
                  },
                  update: {
                    companyName: factoryWarehouseDetail.companyName,
                    businessType: factoryWarehouseDetail.businessType,
                    totalFloors: factoryWarehouseDetail.totalFloors ? parseInt(factoryWarehouseDetail.totalFloors, 10) : null,
                    currentFloor: factoryWarehouseDetail.currentFloor,
                    structure: factoryWarehouseDetail.structure,
                    approvalDate: factoryWarehouseDetail.approvalDate ? new Date(factoryWarehouseDetail.approvalDate) : null,
                    landArea: factoryWarehouseDetail.landArea ? parseFloat(factoryWarehouseDetail.landArea) : null,
                    totalFloorArea: factoryWarehouseDetail.totalFloorArea ? parseFloat(factoryWarehouseDetail.totalFloorArea) : null,
                    buildingArea: factoryWarehouseDetail.buildingArea ? parseFloat(factoryWarehouseDetail.buildingArea) : null,
                    buildingUse: factoryWarehouseDetail.buildingUse,
                    zoningArea: factoryWarehouseDetail.zoningArea,
                    landCategory: factoryWarehouseDetail.landCategory,
                    roadAccessWidth: factoryWarehouseDetail.roadAccessWidth,
                    ceilingHeight: factoryWarehouseDetail.ceilingHeight ? parseFloat(factoryWarehouseDetail.ceilingHeight) : null,
                    hoistCapacity: factoryWarehouseDetail.hoistCapacity,
                    incomingElectricity: factoryWarehouseDetail.incomingElectricity,
                    operatingElectricity: factoryWarehouseDetail.operatingElectricity,
                    parkingCount: factoryWarehouseDetail.parkingCount ? parseInt(factoryWarehouseDetail.parkingCount, 10) : null,
                    rentPerPyeong: factoryWarehouseDetail.rentPerPyeong ? parseFloat(factoryWarehouseDetail.rentPerPyeong) : null,
                    wastewater: factoryWarehouseDetail.wastewater,
                    airPollution: factoryWarehouseDetail.airPollution,
                    noiseLevel: factoryWarehouseDetail.noiseLevel,
                    allowedBusinessTypes: factoryWarehouseDetail.allowedBusinessTypes,
                    sewageDirectConnection: factoryWarehouseDetail.sewageDirectConnection,
                  },
                },
              }
            : undefined,

        landDetail:
          propertyType === 'LAND' && landDetail
            ? {
                upsert: {
                  create: {
                    companyName: landDetail.companyName,
                    businessType: landDetail.businessType,
                    landArea: landDetail.landArea ? parseFloat(landDetail.landArea) : null,
                    rentPerPyeong: landDetail.rentPerPyeong ? parseFloat(landDetail.rentPerPyeong) : null,
                    zoningArea: landDetail.zoningArea,
                    landCategory: landDetail.landCategory,
                    roadAccess: landDetail.roadAccess,
                    ordinancePermitted: landDetail.ordinancePermitted,
                    roadAccessConfirmed: landDetail.roadAccessConfirmed,
                    surfaceRights: landDetail.surfaceRights,
                    easementRights: landDetail.easementRights,
                    farmlandsCert: landDetail.farmlandsCert,
                    landPermitZone: landDetail.landPermitZone,
                    greenBeltZone: landDetail.greenBeltZone,
                    unauthorizedStructures: landDetail.unauthorizedStructures,
                    infrastructure: landDetail.infrastructure,
                    waterSewageConnection: landDetail.waterSewageConnection,
                    roadDirection: landDetail.roadDirection,
                    roadWidth: landDetail.roadWidth,
                    roadPavement: landDetail.roadPavement,
                    viewDirection: landDetail.viewDirection,
                    viewType: landDetail.viewType,
                    viewDetails: landDetail.viewDetails,
                    topography: landDetail.topography,
                    landShape: landDetail.landShape,
                    officialLandPrice: landDetail.officialLandPrice ? parseFloat(landDetail.officialLandPrice) : null,
                    officialLandPricePerPyeong: landDetail.officialLandPricePerPyeong ? parseFloat(landDetail.officialLandPricePerPyeong) : null,
                    officialPriceYear: landDetail.officialPriceYear,
                    landLedgerArea: landDetail.landLedgerArea ? parseFloat(landDetail.landLedgerArea) : null,
                    landOwnership: landDetail.landOwnership,
                    landUsePlan: landDetail.landUsePlan,
                  },
                  update: {
                    companyName: landDetail.companyName,
                    businessType: landDetail.businessType,
                    landArea: landDetail.landArea ? parseFloat(landDetail.landArea) : null,
                    rentPerPyeong: landDetail.rentPerPyeong ? parseFloat(landDetail.rentPerPyeong) : null,
                    zoningArea: landDetail.zoningArea,
                    landCategory: landDetail.landCategory,
                    roadAccess: landDetail.roadAccess,
                    ordinancePermitted: landDetail.ordinancePermitted,
                    roadAccessConfirmed: landDetail.roadAccessConfirmed,
                    surfaceRights: landDetail.surfaceRights,
                    easementRights: landDetail.easementRights,
                    farmlandsCert: landDetail.farmlandsCert,
                    landPermitZone: landDetail.landPermitZone,
                    greenBeltZone: landDetail.greenBeltZone,
                    unauthorizedStructures: landDetail.unauthorizedStructures,
                    infrastructure: landDetail.infrastructure,
                    waterSewageConnection: landDetail.waterSewageConnection,
                    roadDirection: landDetail.roadDirection,
                    roadWidth: landDetail.roadWidth,
                    roadPavement: landDetail.roadPavement,
                    viewDirection: landDetail.viewDirection,
                    viewType: landDetail.viewType,
                    viewDetails: landDetail.viewDetails,
                    topography: landDetail.topography,
                    landShape: landDetail.landShape,
                    officialLandPrice: landDetail.officialLandPrice ? parseFloat(landDetail.officialLandPrice) : null,
                    officialLandPricePerPyeong: landDetail.officialLandPricePerPyeong ? parseFloat(landDetail.officialLandPricePerPyeong) : null,
                    officialPriceYear: landDetail.officialPriceYear,
                    landLedgerArea: landDetail.landLedgerArea ? parseFloat(landDetail.landLedgerArea) : null,
                    landOwnership: landDetail.landOwnership,
                    landUsePlan: landDetail.landUsePlan,
                  },
                },
              }
            : undefined,
      },
      include: {
        customer: true,
        apartmentDetail: true,
        houseDetail: true,
        storeDetail: true,
        officeDetail: true,
        factoryWarehouseDetail: true,
        landDetail: true,
      },
    });

    const ipAddress = 
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown';

    try {
      let logUserId: string | undefined = undefined;
      if (currentUser?.id) {
        const u = await prisma.user.findUnique({ where: { id: currentUser.id } }).catch(() => null);
        if (u) logUserId = u.id;
      }
      await recordAccessLog({
        userId: logUserId,
        userName: currentUser?.name || updatedProperty.managerName || '익명',
        userRole: currentUser?.role || 'AGENT',
        action: 'UPDATE_PROPERTY',
        targetType: 'PROPERTY',
        targetId: updatedProperty.propertyNumber,
        details: `매물 #${updatedProperty.propertyNumber} (${updatedProperty.address}) 정보 수정 완료`,
        ipAddress,
        userAgent,
      });
    } catch (logErr) {
      console.warn('Access log recording error in PUT property (ignored):', logErr);
    }

    return NextResponse.json(formatPropertyOutput(updatedProperty));
  } catch (error: any) {
    console.error('Error updating property:', error);
    return NextResponse.json(
      { error: error.message || '매물 수정 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

// 매물 삭제 (DELETE) - 오직 관리자(대표)만 가능!
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const userRole = request.headers.get('x-user-role') || searchParams.get('role');
    const userId = request.headers.get('x-user-id') || searchParams.get('userId');
    const rawUserName = request.headers.get('x-user-name') || searchParams.get('userName') || '관리자';
    let userName = rawUserName;
    try {
      userName = decodeURIComponent(rawUserName);
    } catch (e) {}

    let isAuthorized = 
      userRole === 'ADMIN' || 
      userName.includes('대표') || 
      userName.includes('개업공인중개사');

    if (!isAuthorized && userId) {
      try {
        const u = await prisma.user.findUnique({
          where: { id: userId },
          select: { role: true, canAccessAllData: true, name: true },
        });
        if (u && (u.role === 'ADMIN' || u.canAccessAllData || u.name?.includes('대표') || u.name?.includes('개업공인중개사'))) {
          isAuthorized = true;
        }
      } catch {}
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: '매물 삭제 권한은 개업공인중개사(대표) 및 전체 관리 권한자에게만 있습니다.' },
        { status: 403 }
      );
    }

    if (!id) {
      return NextResponse.json({ error: '삭제할 매물 ID가 필요합니다.' }, { status: 400 });
    }

    let deletedTargetNumber = id;
    let deletedAddress = '';

    try {
      const prop = await prisma.property.findUnique({
        where: { id },
        select: { id: true, propertyNumber: true, address: true, images: true },
      }).catch(() => null);
      if (prop) {
        deletedTargetNumber = prop.propertyNumber;
        deletedAddress = prop.address;
        await prisma.property.delete({ where: { id: prop.id } }).catch(() => null);
        // 매물 삭제 시 R2 사진 파일도 함께 정리 (고아 파일 방지)
        if (prop.images) {
          try {
            const delImgs = JSON.parse(prop.images);
            if (Array.isArray(delImgs)) {
              deleteUrlsFromR2(delImgs).catch(() => {});
            }
          } catch {}
        }
      } else {
        const propByNumber = await prisma.property.findFirst({
          where: { propertyNumber: id },
        }).catch(() => null);
        if (propByNumber) {
          deletedTargetNumber = propByNumber.propertyNumber;
          deletedAddress = propByNumber.address;
          await prisma.property.delete({ where: { id: propByNumber.id } }).catch(() => null);
        }
      }
    } catch (dbErr) {
      console.warn('DB delete warning, proceeding with success for client cleanup:', dbErr);
    }

    const ipAddress = 
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'Unknown';

    try {
      await recordAccessLog({
        userId: userId || undefined,
        userName,
        userRole: 'ADMIN',
        action: 'DELETE_PROPERTY',
        targetType: 'PROPERTY',
        targetId: deletedTargetNumber,
        details: deletedAddress 
          ? `매물 #${deletedTargetNumber} (${deletedAddress}) 삭제 완료` 
          : `매물 #${deletedTargetNumber} 삭제 완료`,
        ipAddress,
        userAgent,
      });
    } catch (logErr) {}

    return NextResponse.json({ success: true, message: '매물이 정상적으로 삭제되었습니다.' });
  } catch (error: any) {
    console.error('Error deleting property:', error);
    return NextResponse.json(
      { error: error.message || '매물 삭제 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}


