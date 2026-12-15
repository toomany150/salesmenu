// src/app/api/public-data/location-commercial/route.ts
// 카카오 로컬 API + 소상공인시장진흥공단(SEMAS) 상권정보 API + 브이월드 토지특성 API
// 실시간 입지분석 & 상권분석 통합 엔진

import { NextRequest, NextResponse } from 'next/server';

const DEFAULT_DATA_GO_KR_KEY =
  '4de555ece087423fee940e78733bdb484d9196e0dc54fb0e64b78754894af96d';
const DEFAULT_KAKAO_KEY = 'ab4074f3fc327e405a625fc856bee022';
const DEFAULT_VWORLD_KEY = '98A53FD9-F542-32C4-9589-78A54E531AF7';

export interface NearbyPlaceItem {
  name: string;
  category: string;
  distance: number; // meters
  walkMinutes: number;
  roadAddress?: string;
  address?: string;
}

export interface CategorySummary {
  code: string;
  label: string;
  totalCount: number;
  nearest: NearbyPlaceItem | null;
  items: NearbyPlaceItem[];
}

export interface IndustryBreakdownItem {
  name: string;
  count: number;
  ratio: number; // percentage (0-100)
}

export interface CommercialZoneInfo {
  zoneNo: string;
  zoneName: string;
  area: number;
  sigungu: string;
  stdDate?: string;
}

export interface LandContextInfo {
  zoningArea?: string;
  landCategory?: string;
  landUseStatus?: string;
  roadAccess?: string;
  terrainShape?: string;
  officialPricePerSqm?: number;
  officialPricePerPyeong?: number;
  stdYear?: string;
}

export interface LocationCommercialAnalysisResult {
  queryAddress: string;
  roadAddress: string;
  jibunAddress: string;
  regionName: string;
  coordinates: { x: number; y: number };
  radius: number;
  propertyType?: string;
  propertyTitle?: string;
  analyzedAt: string;

  // 종합 점수 & 등급
  overallScore: number;
  overallGrade: string;
  subScores: {
    traffic: number; // max 25
    education: number; // max 20
    infra: number; // max 30
    commercial: number; // max 25
  };

  // 입지분석 상세
  location: {
    nearestSubway: NearbyPlaceItem | null;
    subways: NearbyPlaceItem[];
    stationTier: string; // 초역세권 / 역세권 / 도보권 / 버스연계권
    schools: NearbyPlaceItem[];
    elementaryCount: number;
    middleHighCount: number;
    kindergartens: CategorySummary;
    academies: CategorySummary;
    marts: CategorySummary;
    conveniences: CategorySummary;
    hospitals: CategorySummary;
    pharmacies: CategorySummary;
    banks: CategorySummary;
    publicOffices: CategorySummary;
    cultures: CategorySummary;
    parkings: CategorySummary;
    apartments: NearbyPlaceItem[];
    apartmentTotalCount: number;
    landContext: LandContextInfo;
    highlights: string[];
  };

  // 상권분석 상세
  commercial: {
    dataSource: 'SEMAS_AND_KAKAO' | 'KAKAO_ONLY';
    majorZones: CommercialZoneInfo[];
    commercialType: string; // 예: 역세권 중심 상권
    commercialTypeDesc: string;
    totalStoreCount: number;
    analyzedSampleCount: number;
    kakaoFoodCount: number;
    kakaoCafeCount: number;
    kakaoConvenienceCount: number;
    kakaoAcademyCount: number;
    kakaoHospitalCount: number;
    largeCategories: IndustryBreakdownItem[];
    midCategories: IndustryBreakdownItem[];
    smallCategories: IndustryBreakdownItem[];
    saturatedIndustries: Array<{ name: string; count: number; ratio: number; note: string }>;
    recommendedIndustries: Array<{ name: string; reason: string }>;
    highlights: string[];
  };

  // 실무용 자동 요약문
  summaries: {
    kakaoBriefing: string;
    naverBlogSummary: string;
    fullReportText: string;
  };
}

function walkMin(meters: number): number {
  if (!meters || meters <= 0) return 1;
  return Math.max(1, Math.round(meters / 67));
}

function getKakaoHeaders(kakaoKey: string) {
  return {
    Authorization: `KakaoAK ${kakaoKey}`,
    KA: 'sdk/1.0.0 os/javascript lang/ko device/web origin/https://salesmenu.vercel.app',
    Origin: 'https://salesmenu.vercel.app',
  };
}

function cleanAddressForGeocode(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+\d+동(?:\s+\d+호)?.*$/, '')
    .replace(/\s+[A-Za-z]동.*$/, '')
    .replace(/\s+\d+호.*$/, '')
    .replace(/\s+\d+층.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function geocodeAddress(address: string, kakaoKey: string) {
  const headers = getKakaoHeaders(kakaoKey);
  const queries = Array.from(new Set([cleanAddressForGeocode(address), address.trim()].filter(Boolean)));

  for (const q of queries) {
    try {
      const res = await fetch(
        `https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(q)}`,
        { headers, next: { revalidate: 3600 } }
      );
      if (res.ok) {
        const data = await res.json();
        const doc = data?.documents?.[0];
        if (doc && doc.x && doc.y) {
          const addr = doc.address || {};
          const road = doc.road_address || {};
          const regionName = [addr.region_1depth_name, addr.region_2depth_name, addr.region_3depth_name]
            .filter(Boolean)
            .join(' ');
          return {
            x: parseFloat(doc.x),
            y: parseFloat(doc.y),
            roadAddress: road.address_name || '',
            jibunAddress: addr.address_name || doc.address_name || q,
            regionName: regionName || '',
            bCode: addr.b_code || '',
            mainNo: addr.main_address_no || '',
            subNo: addr.sub_address_no || '',
            mountainYn: addr.mountain_yn || 'N',
          };
        }
      }
    } catch {
      // retry next
    }
  }

  // Fallback: Kakao keyword search (for landmark / building names like 은마아파트, 사상역 etc.)
  try {
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(address.trim())}&size=3`,
      { headers, next: { revalidate: 3600 } }
    );
    if (res.ok) {
      const data = await res.json();
      const doc = data?.documents?.[0];
      if (doc && doc.x && doc.y) {
        // Resolve bCode via coord2address
        let bCode = '';
        let mainNo = '';
        let subNo = '';
        let mountainYn = 'N';
        let regionName = '';
        try {
          const cRes = await fetch(
            `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${doc.x}&y=${doc.y}`,
            { headers, next: { revalidate: 3600 } }
          );
          if (cRes.ok) {
            const cData = await cRes.json();
            const cDoc = cData?.documents?.[0];
            if (cDoc?.address) {
              regionName = [
                cDoc.address.region_1depth_name,
                cDoc.address.region_2depth_name,
                cDoc.address.region_3depth_name,
              ]
                .filter(Boolean)
                .join(' ');
              mainNo = cDoc.address.main_address_no || '';
              subNo = cDoc.address.sub_address_no || '';
              mountainYn = cDoc.address.mountain_yn || 'N';
            }
          }
          const rRes = await fetch(
            `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${doc.x}&y=${doc.y}`,
            { headers, next: { revalidate: 3600 } }
          );
          if (rRes.ok) {
            const rData = await rRes.json();
            const bDoc = rData?.documents?.find((d: any) => d.region_type === 'B');
            if (bDoc?.code) bCode = bDoc.code;
          }
        } catch {
          // ignore secondary reverse geocode error
        }
        return {
          x: parseFloat(doc.x),
          y: parseFloat(doc.y),
          roadAddress: doc.road_address_name || '',
          jibunAddress: doc.address_name || address.trim(),
          regionName,
          bCode,
          mainNo,
          subNo,
          mountainYn,
        };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

async function fetchKakaoCategory(
  code: string,
  label: string,
  x: number,
  y: number,
  radius: number,
  kakaoKey: string,
  size = 10
): Promise<CategorySummary> {
  try {
    const url = `https://dapi.kakao.com/v2/local/search/category.json?category_group_code=${code}&x=${x}&y=${y}&radius=${radius}&sort=distance&size=${size}`;
    const res = await fetch(url, {
      headers: getKakaoHeaders(kakaoKey),
      next: { revalidate: 3600 },
    });
    if (!res.ok) {
      return { code, label, totalCount: 0, nearest: null, items: [] };
    }
    const data = await res.json();
    const totalCount = Number(data?.meta?.total_count || 0);
    const docs: any[] = data?.documents || [];
    const items: NearbyPlaceItem[] = docs.map((d) => {
      const dist = parseInt(d.distance || '0', 10) || 0;
      return {
        name: d.place_name || '',
        category: d.category_name || label,
        distance: dist,
        walkMinutes: walkMin(dist),
        roadAddress: d.road_address_name || '',
        address: d.address_name || '',
      };
    });
    return {
      code,
      label,
      totalCount,
      nearest: items[0] || null,
      items,
    };
  } catch {
    return { code, label, totalCount: 0, nearest: null, items: [] };
  }
}

async function fetchNearbyApartments(
  x: number,
  y: number,
  radius: number,
  kakaoKey: string
): Promise<{ totalCount: number; items: NearbyPlaceItem[] }> {
  try {
    const searchRadius = Math.max(radius, 800);
    const url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(
      '아파트'
    )}&x=${x}&y=${y}&radius=${searchRadius}&sort=distance&size=15`;
    const res = await fetch(url, {
      headers: getKakaoHeaders(kakaoKey),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return { totalCount: 0, items: [] };
    const data = await res.json();
    const docs: any[] = data?.documents || [];

    // 단지명 중복 제거 (예: 101동, 102동, 정문 등 -> 대표 단지명 기준으로 정리)
    const seen = new Set<string>();
    const items: NearbyPlaceItem[] = [];
    for (const d of docs) {
      const cat = String(d.category_name || '');
      if (!cat.includes('아파트') && !cat.includes('주거시설') && !String(d.place_name || '').includes('아파트')) {
        continue;
      }
      const rawName = String(d.place_name || '').trim();
      const baseName = rawName
        .replace(/\s+\d+동.*$/, '')
        .replace(/\s+(정문|후문|상가|관리사무소|주차장|입구).*$/, '')
        .trim();
      if (!baseName || seen.has(baseName)) continue;
      seen.add(baseName);
      const dist = parseInt(d.distance || '0', 10) || 0;
      items.push({
        name: baseName,
        category: '아파트 단지',
        distance: dist,
        walkMinutes: walkMin(dist),
        roadAddress: d.road_address_name || '',
        address: d.address_name || '',
      });
      if (items.length >= 8) break;
    }

    return {
      totalCount: Math.max(items.length, Number(data?.meta?.total_count || 0)),
      items,
    };
  } catch {
    return { totalCount: 0, items: [] };
  }
}

async function fetchSemasCommercialData(x: number, y: number, radius: number, govKey: string) {
  const result = {
    ok: false,
    totalStoreCount: 0,
    analyzedSampleCount: 0,
    majorZones: [] as CommercialZoneInfo[],
    largeCategories: [] as IndustryBreakdownItem[],
    midCategories: [] as IndustryBreakdownItem[],
    smallCategories: [] as IndustryBreakdownItem[],
  };

  try {
    const [storeRes, zoneRes] = await Promise.all([
      fetch(
        `https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInRadius?serviceKey=${encodeURIComponent(
          govKey
        )}&radius=${radius}&cx=${x}&cy=${y}&numOfRows=1000&pageNo=1&type=json`,
        { next: { revalidate: 3600 } }
      ).catch(() => null),
      fetch(
        `https://apis.data.go.kr/B553077/api/open/sdsc2/storeZoneInRadius?serviceKey=${encodeURIComponent(
          govKey
        )}&radius=${Math.max(radius, 500)}&cx=${x}&cy=${y}&type=json`,
        { next: { revalidate: 3600 } }
      ).catch(() => null),
    ]);

    if (storeRes && storeRes.ok) {
      const storeJson = await storeRes.json().catch(() => null);
      const items: any[] = Array.isArray(storeJson?.body?.items) ? storeJson.body.items : [];
      const totalCount = Number(storeJson?.body?.totalCount || items.length || 0);
      if (items.length > 0 || totalCount > 0) {
        result.ok = true;
        result.totalStoreCount = totalCount;
        result.analyzedSampleCount = items.length;

        const largeMap = new Map<string, number>();
        const midMap = new Map<string, number>();
        const smallMap = new Map<string, number>();

        for (const it of items) {
          const l = String(it.indsLclsNm || '').trim();
          const m = String(it.indsMclsNm || '').trim();
          const s = String(it.indsSclsNm || '').trim();
          if (l) largeMap.set(l, (largeMap.get(l) || 0) + 1);
          if (m) midMap.set(m, (midMap.get(m) || 0) + 1);
          if (s) smallMap.set(s, (smallMap.get(s) || 0) + 1);
        }

        const base = Math.max(1, items.length);
        const toSortedList = (map: Map<string, number>, limit: number): IndustryBreakdownItem[] =>
          Array.from(map.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([name, count]) => ({
              name,
              count,
              ratio: +((count / base) * 100).toFixed(1),
            }));

        result.largeCategories = toSortedList(largeMap, 10);
        result.midCategories = toSortedList(midMap, 12);
        result.smallCategories = toSortedList(smallMap, 10);
      }
    }

    if (zoneRes && zoneRes.ok) {
      const zoneJson = await zoneRes.json().catch(() => null);
      const zItems: any[] = Array.isArray(zoneJson?.body?.items) ? zoneJson.body.items : [];
      const seenZone = new Set<string>();
      for (const z of zItems) {
        const name = String(z.mainTrarNm || '').trim();
        if (!name || seenZone.has(name)) continue;
        seenZone.add(name);
        result.majorZones.push({
          zoneNo: String(z.trarNo || ''),
          zoneName: name,
          area: Number(z.trarArea || 0),
          sigungu: `${z.ctprvnNm || ''} ${z.signguNm || ''}`.trim(),
          stdDate: z.stdrDt || undefined,
        });
      }
    }
  } catch (err) {
    console.warn('SEMAS 상권정보 조회 오류:', err);
  }

  return result;
}

async function fetchLandContext(
  bCode: string,
  mountainYn: string,
  mainNo: string,
  subNo: string
): Promise<LandContextInfo> {
  if (!bCode || bCode.length < 10 || !mainNo) return {};
  const gubun = mountainYn === 'Y' ? '2' : '1';
  const pnu = `${bCode.substring(0, 10)}${gubun}${String(mainNo).padStart(4, '0')}${String(subNo || '0').padStart(4, '0')}`;
  if (pnu.length !== 19) return {};

  try {
    const url = `https://api.vworld.kr/ned/data/getLandCharacteristics?key=${DEFAULT_VWORLD_KEY}&domain=https://salesmenu.vercel.app&pnu=${pnu}&format=json&numOfRows=10`;
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (!res.ok) return {};
    const data = await res.json().catch(() => null);
    const fields: any[] = data?.landCharacteristicss?.field || [];
    if (fields.length === 0) return {};

    fields.sort((a, b) => Number(b.stdrYear || 0) - Number(a.stdrYear || 0));
    const latest = fields[0];
    if (!latest) return {};

    const z1 = latest.prposArea1Nm?.trim();
    const z2 = latest.prposArea2Nm?.trim();
    const zoningArea = [z1, z2 && z2 !== '지정되지않음' ? z2 : null].filter(Boolean).join(' / ') || undefined;
    const pricePerSqm = parseInt(latest.pblntfPclnd || '0', 10) || undefined;
    const pricePerPyeong = pricePerSqm ? Math.round(pricePerSqm * 3.305785) : undefined;

    return {
      zoningArea,
      landCategory: latest.lndcgrCodeNm?.trim() || undefined,
      landUseStatus: latest.ladUseSittnNm?.trim() || undefined,
      roadAccess: latest.roadSideCodeNm?.trim() || undefined,
      terrainShape: latest.tpgrphFrmCodeNm?.trim() || undefined,
      officialPricePerSqm: pricePerSqm,
      officialPricePerPyeong: pricePerPyeong,
      stdYear: latest.stdrYear ? `${latest.stdrYear}년` : undefined,
    };
  } catch {
    return {};
  }
}

function classifyGrade(score: number): string {
  if (score >= 90) return 'S';
  if (score >= 82) return 'A+';
  if (score >= 74) return 'A';
  if (score >= 65) return 'B+';
  if (score >= 55) return 'B';
  return 'C';
}

function buildCommercialAnalysisInsights(params: {
  radius: number;
  nearestSubway: NearbyPlaceItem | null;
  elementaryCount: number;
  middleHighCount: number;
  academyCount: number;
  apartmentCount: number;
  hospitalCount: number;
  publicOfficeCount: number;
  landContext: LandContextInfo;
  semas: Awaited<ReturnType<typeof fetchSemasCommercialData>>;
  kakaoFood: number;
  kakaoCafe: number;
  kakaoConvenience: number;
}) {
  const {
    radius,
    nearestSubway,
    elementaryCount,
    middleHighCount,
    academyCount,
    apartmentCount,
    hospitalCount,
    publicOfficeCount,
    landContext,
    semas,
    kakaoFood,
    kakaoCafe,
    kakaoConvenience,
  } = params;

  const totalStores = semas.ok ? semas.totalStoreCount : kakaoFood + kakaoCafe + kakaoConvenience + academyCount + hospitalCount;
  const foodRatio = semas.ok
    ? semas.largeCategories.find((c) => c.name.includes('음식'))?.ratio || 0
    : totalStores > 0
    ? +(((kakaoFood + kakaoCafe) / totalStores) * 100).toFixed(1)
    : 0;
  const isCommercialZone = (landContext.zoningArea || '').includes('상업');
  const isStationArea = nearestSubway && nearestSubway.distance <= 550;

  // 상권 유형 자동 분류
  let commercialType = '생활밀착 근린 상권';
  let commercialTypeDesc = '주변 주거지 및 일상 생활 수요를 기반으로 안정적인 고정 고객이 형성된 근린 상권입니다.';

  if (isStationArea && (totalStores >= 250 || semas.majorZones.length > 0)) {
    commercialType = '역세권 핵심 상권';
    commercialTypeDesc = `${nearestSubway?.name} 도보 ${nearestSubway?.walkMinutes}분 거리의 풍부한 유동인구와 다수의 상업시설이 집적된 핵심 상권입니다.`;
  } else if (isCommercialZone && foodRatio >= 40) {
    commercialType = '상업지역 먹자·복합 상권';
    commercialTypeDesc = '상업지역 내 외식·주점·카페 비중이 높아 주간 및 야간 집객력이 뛰어난 복합 상권입니다.';
  } else if (academyCount >= 20 && elementaryCount + middleHighCount >= 2) {
    commercialType = '학세권·학원가 배후 상권';
    commercialTypeDesc = '인근 학교와 학원가가 밀집해 학생·학부모 유동과 생활 편의 수요가 꾸준한 교육 특화 상권입니다.';
  } else if (apartmentCount >= 5 && totalStores >= 80) {
    commercialType = '대단지 배후 항아리 상권';
    commercialTypeDesc = '주변 다수의 아파트 단지를 배후로 두어 평일·주말 구분 없이 생활밀착 업종 수요가 탄탄한 상권입니다.';
  } else if (totalStores >= 200) {
    commercialType = '활성화 중심 상권';
    commercialTypeDesc = `반경 ${radius}m 내 ${totalStores.toLocaleString()}개 점포가 밀집해 집객력과 상권 활성도가 매우 높은 구역입니다.`;
  } else if ((landContext.zoningArea || '').includes('공업')) {
    commercialType = '준공업·업무 복합 상권';
    commercialTypeDesc = '직장인·사업체 수요와 근린 상권이 혼합되어 점심 식사·사무·물류 연계 수요가 형성된 지역입니다.';
  }

  // 경쟁 포화(주의) 업종
  const saturatedIndustries: Array<{ name: string; count: number; ratio: number; note: string }> = [];
  if (semas.ok && semas.midCategories.length > 0) {
    for (const mid of semas.midCategories.slice(0, 4)) {
      if (mid.count >= 12 || mid.ratio >= 8) {
        saturatedIndustries.push({
          name: mid.name,
          count: mid.count,
          ratio: mid.ratio,
          note:
            mid.ratio >= 15
              ? '점포 비중이 매우 높아 차별화 콘셉트·핵심 입지 확보 필수'
              : '동종 경쟁 점포가 다수 분포하여 객단가·특화 전략 권장',
        });
      }
    }
  } else {
    if (kakaoFood >= 30) {
      saturatedIndustries.push({
        name: '일반 음식점',
        count: kakaoFood,
        ratio: totalStores > 0 ? +((kakaoFood / totalStores) * 100).toFixed(1) : 0,
        note: '외식 업종 밀집 구역으로 전문 메뉴·배달 병행 등 차별화 필요',
      });
    }
    if (kakaoCafe >= 15) {
      saturatedIndustries.push({
        name: '카페·음료',
        count: kakaoCafe,
        ratio: totalStores > 0 ? +((kakaoCafe / totalStores) * 100).toFixed(1) : 0,
        note: '저가/프랜차이즈 카페 경쟁이 치열하므로 특화 콘셉트 권장',
      });
    }
  }

  // 입지 기반 유망/추천 업종
  const recommendedIndustries: Array<{ name: string; reason: string }> = [];
  const midMap = new Map(semas.midCategories.map((m) => [m.name, m.count]));
  const hasLowClinic = hospitalCount < 10;
  const hasLowEdu = academyCount < 15;
  const hasLowCafe = kakaoCafe < 15;

  if (apartmentCount >= 4 || elementaryCount >= 1) {
    recommendedIndustries.push({
      name: hasLowEdu ? '교육·학원 / 키즈·예체능' : '생활밀착 반찬·베이커리·무인편의점',
      reason: `인근 배후 주거단지(${apartmentCount}개 단지) 및 학교(${elementaryCount + middleHighCount}개교) 기반 고정 가족 수요 풍부`,
    });
  }
  if (isStationArea || totalStores >= 200) {
    recommendedIndustries.push({
      name: '테이크아웃 전문점 / 프랜차이즈 소형 외식·디저트',
      reason: `${nearestSubway ? `${nearestSubway.name} 도보 ${nearestSubway.walkMinutes}분 ` : ''}높은 보행 유동량으로 회전율 중심 업종 유리`,
    });
  }
  if (hasLowClinic && (apartmentCount >= 3 || totalStores >= 100)) {
    recommendedIndustries.push({
      name: '병의원·치과·한의원 / 웰니스·필라테스',
      reason: '배후 수요 대비 의료·건강관리 시설 밀도가 상대적으로 낮아 틈새 수요 공략 가능',
    });
  } else if (hospitalCount >= 15) {
    recommendedIndustries.push({
      name: '약국·의료기기·건강기능식품 / 1인 시술(네일·피부관리)',
      reason: `반경 내 병의원(${hospitalCount}개소) 집적에 따른 연계 방문객 유입 효과 우수`,
    });
  }
  if (publicOfficeCount >= 1 || (landContext.zoningArea || '').includes('상업') || (landContext.zoningArea || '').includes('준공업')) {
    recommendedIndustries.push({
      name: '전문 사무실·세무/법무/부동산 / 점심 특화 전문식당',
      reason: '관공서·업무·상업 배후로 평일 주간 오피스 및 전문 서비스 수요 안정적',
    });
  }
  if (hasLowCafe && totalStores >= 40) {
    recommendedIndustries.push({
      name: '감성 카페 / 스터디카페·공유오피스',
      reason: `상권 규모 대비 카페 밀도(${kakaoCafe}개소)가 여유로워 목적 방문형 공간 업종 적합`,
    });
  }
  if ((midMap.get('이용·미용') || 0) < 15 && apartmentCount >= 3) {
    recommendedIndustries.push({
      name: '1인 미용실·네일샵·세탁/생활서비스',
      reason: '주거 배후지 내 재방문율이 높은 필수 생활 서비스 수요 안정적',
    });
  }

  // 기본 추천 보강 (최소 3개 유지)
  if (recommendedIndustries.length < 3) {
    recommendedIndustries.push({
      name: '배달 특화 공유주방 / 온라인 겸용 소형 창고·사무실',
      reason: '임대료 효율을 높이면서 광역 배달·비대면 수요까지 흡수 가능',
    });
  }

  const highlights: string[] = [];
  if (semas.majorZones.length > 0) {
    highlights.push(`소상공인시장진흥공단 공식 주요상권 '${semas.majorZones[0].zoneName}' 인접/포함`);
  }
  highlights.push(`반경 ${radius}m 내 총 ${totalStores.toLocaleString()}개 상가업소 분포 (${commercialType})`);
  if (semas.ok && semas.midCategories.length > 0) {
    const top3 = semas.midCategories
      .slice(0, 3)
      .map((m) => `${m.name}(${m.count}개)`)
      .join(', ');
    highlights.push(`핵심 밀집 업종: ${top3}`);
  } else {
    highlights.push(`외식·카페 분포: 음식점 ${kakaoFood}개 · 카페 ${kakaoCafe}개 · 편의점 ${kakaoConvenience}개`);
  }

  return {
    commercialType,
    commercialTypeDesc,
    totalStores,
    saturatedIndustries: saturatedIndustries.slice(0, 4),
    recommendedIndustries: recommendedIndustries.slice(0, 5),
    highlights,
  };
}

function generateSummaries(result: Omit<LocationCommercialAnalysisResult, 'summaries'>) {
  const titleLabel = result.propertyTitle ? `[${result.propertyTitle}] ` : '';
  const addrDisplay = result.roadAddress || result.jibunAddress;
  const sub = result.location.nearestSubway;
  const land = result.location.landContext;
  const topLarge = result.commercial.largeCategories
    .slice(0, 4)
    .map((c) => `${c.name} ${c.count}개(${c.ratio}%)`)
    .join(' · ');
  const topMid = result.commercial.midCategories
    .slice(0, 5)
    .map((c) => `${c.name}(${c.count})`)
    .join(', ');
  const recList = result.commercial.recommendedIndustries
    .slice(0, 3)
    .map((r) => `- ${r.name}: ${r.reason}`)
    .join('\n');

  const kakaoBriefing = [
    `📊 ${titleLabel}입지·상권 핵심 브리핑`,
    `📍 위치: ${addrDisplay}${result.jibunAddress && result.jibunAddress !== addrDisplay ? ` (${result.jibunAddress})` : ''}`,
    `⭐ 종합 평가: ${result.overallScore}점 (${result.overallGrade}등급) | ${result.commercial.commercialType}`,
    '',
    `[1. 입지분석 (반경 ${result.radius}m 기준)]`,
    sub
      ? `🚇 교통: ${sub.name} 직선 ${sub.distance}m (도보 약 ${sub.walkMinutes}분 / ${result.location.stationTier})`
      : `🚇 교통: 반경 1.5km 내 지하철역 없음 (버스·도로망 중심)`,
    `🏫 학군: 초등학교 ${result.location.elementaryCount}개 · 중/고교 ${result.location.middleHighCount}개 · 학원 ${result.location.academies.totalCount}개`,
    `🏥 생활인프라: 병원 ${result.location.hospitals.totalCount} · 약국 ${result.location.pharmacies.totalCount} · 편의점 ${result.location.conveniences.totalCount} · 마트 ${result.location.marts.totalCount} · 주차장 ${result.location.parkings.totalCount}`,
    land.zoningArea
      ? `🗺️ 용도지역: ${land.zoningArea}${land.roadAccess ? ` / 접도: ${land.roadAccess}` : ''}${land.officialPricePerPyeong ? ` / 공시지가 평당 약 ${Math.round(land.officialPricePerPyeong / 10000).toLocaleString()}만원` : ''}`
      : '',
    '',
    `[2. 상권분석 (소상공인진흥공단·카카오 실데이터)]`,
    result.commercial.majorZones.length > 0
      ? `🏷️ 공식 주요상권: ${result.commercial.majorZones.map((z) => z.zoneName).join(', ')}`
      : '',
    `🏪 반경 ${result.radius}m 총 점포수: ${result.commercial.totalStoreCount.toLocaleString()}개소`,
    topMid ? `🔥 주요 밀집 업종: ${topMid}` : `🔥 음식점 ${result.commercial.kakaoFoodCount}개 · 카페 ${result.commercial.kakaoCafeCount}개`,
    `💡 추천 업종:`,
    recList,
    '',
    `📞 상세 상담 및 현장 안내 문의 환영합니다. (참좋은공인중개사사무소)`,
  ]
    .filter((line) => line !== '')
    .join('\n');

  const regionTag = (result.regionName || '').split(' ').filter(Boolean);
  const hashTags = Array.from(
    new Set([
      ...regionTag.map((t) => `#${t.replace(/광역시|특별시|특별자치시|도$/g, '')}부동산`),
      ...regionTag.slice(-1).map((t) => `#${t}상권분석`),
      ...regionTag.slice(-1).map((t) => `#${t}입지분석`),
      sub ? `#${sub.name.replace(/\s+/g, '')}상권` : '#역세권매물',
      '#참좋은공인중개사사무소',
    ])
  ).join(' ');

  const naverBlogSummary = [
    `■ ${titleLabel}${addrDisplay} 입지 및 상권 정밀 분석`,
    '',
    `1. 한눈에 보는 입지 경쟁력 (${result.overallScore}점 / ${result.overallGrade}등급)`,
    ...result.location.highlights.map((h) => `  • ${h}`),
    land.zoningArea
      ? `  • 토지/도시계획: ${land.zoningArea}${land.landCategory ? ` (${land.landCategory})` : ''}${land.roadAccess ? `, ${land.roadAccess}` : ''}`
      : '',
    result.location.apartments.length > 0
      ? `  • 주요 배후 주거단지: ${result.location.apartments.slice(0, 5).map((a) => `${a.name}(${a.distance}m)`).join(', ')}`
      : '',
    '',
    `2. 상권 특성 및 업종 분포 (${result.commercial.commercialType})`,
    `  • ${result.commercial.commercialTypeDesc}`,
    ...result.commercial.highlights.map((h) => `  • ${h}`),
    topLarge ? `  • 업종 대분류 구성: ${topLarge}` : '',
    '',
    `3. 입지 기반 추천 업종 및 활용 포인트`,
    ...result.commercial.recommendedIndustries.slice(0, 4).map((r) => `  ✓ ${r.name} — ${r.reason}`),
    '',
    result.commercial.saturatedIndustries.length > 0
      ? `※ 경쟁 밀집 참고 업종: ${result.commercial.saturatedIndustries.map((s) => `${s.name}(${s.count}개)`).join(', ')}`
      : '',
    '',
    hashTags,
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const fullReportText = [
    '============================================================',
    `  입지분석 및 상권분석 정밀 리포트 (반경 ${result.radius}m)`,
    '============================================================',
    `분석 일시: ${result.analyzedAt}`,
    result.propertyTitle ? `대상 매물: ${result.propertyTitle}` : '',
    `도로명 주소: ${result.roadAddress || '-'}`,
    `지번 주소: ${result.jibunAddress || '-'}`,
    `종합 점수: ${result.overallScore}점 / 100점 (${result.overallGrade}등급)`,
    `  - 교통 접근성: ${result.subScores.traffic}/25점`,
    `  - 학군·교육:   ${result.subScores.education}/20점`,
    `  - 생활 인프라: ${result.subScores.infra}/30점`,
    `  - 상권·배후:   ${result.subScores.commercial}/25점`,
    '',
    '------------------------------------------------------------',
    ' 1. 입지분석 상세',
    '------------------------------------------------------------',
    `[교통] ${sub ? `${sub.name} ${sub.distance}m (도보 ${sub.walkMinutes}분, ${result.location.stationTier})` : '반경 1.5km 내 지하철역 없음'}`,
    result.location.subways.length > 1
      ? `  인근 역: ${result.location.subways.slice(0, 4).map((s) => `${s.name}(${s.distance}m/도보${s.walkMinutes}분)`).join(', ')}`
      : '',
    `[학군] 초등학교 ${result.location.elementaryCount}개, 중/고교 ${result.location.middleHighCount}개, 유치원/어린이집 ${result.location.kindergartens.totalCount}개, 학원 ${result.location.academies.totalCount}개`,
    result.location.schools.length > 0
      ? `  주요 학교: ${result.location.schools.slice(0, 6).map((s) => `${s.name}(${s.distance}m)`).join(', ')}`
      : '',
    `[생활인프라] 대형마트 ${result.location.marts.totalCount}개 | 편의점 ${result.location.conveniences.totalCount}개 | 병원 ${result.location.hospitals.totalCount}개 | 약국 ${result.location.pharmacies.totalCount}개 | 은행 ${result.location.banks.totalCount}개 | 관공서 ${result.location.publicOffices.totalCount}개 | 문화시설 ${result.location.cultures.totalCount}개 | 주차장 ${result.location.parkings.totalCount}개`,
    `[배후 아파트] 주요 단지 ${result.location.apartments.length}개 탐색: ${result.location.apartments.slice(0, 6).map((a) => `${a.name}(${a.distance}m)`).join(', ') || '인근 단지 적음'}`,
    `[토지/용도지역] 용도지역: ${land.zoningArea || '-'} | 지목: ${land.landCategory || '-'} | 접도: ${land.roadAccess || '-'} | 공시지가: ${land.officialPricePerSqm ? `${land.officialPricePerSqm.toLocaleString()}원/㎡ (평당 약 ${land.officialPricePerPyeong?.toLocaleString()}원)` : '-'}`,
    '',
    '------------------------------------------------------------',
    ' 2. 상권분석 상세',
    '------------------------------------------------------------',
    `[상권 유형] ${result.commercial.commercialType}`,
    `  ${result.commercial.commercialTypeDesc}`,
    `[공식 주요상권] ${result.commercial.majorZones.length > 0 ? result.commercial.majorZones.map((z) => `${z.zoneName} (${z.area.toLocaleString()}㎡)`).join(', ') : '해당 없음 (일반 근린/골목 상권)'}`,
    `[반경 ${result.radius}m 총 상가업소] ${result.commercial.totalStoreCount.toLocaleString()}개소`,
    '',
    '[업종 대분류 분포]',
    ...(result.commercial.largeCategories.length > 0
      ? result.commercial.largeCategories.map((c) => `  - ${c.name}: ${c.count}개 (${c.ratio}%)`)
      : [
          `  - 음식점(카카오): ${result.commercial.kakaoFoodCount}개`,
          `  - 카페(카카오): ${result.commercial.kakaoCafeCount}개`,
          `  - 편의점(카카오): ${result.commercial.kakaoConvenienceCount}개`,
        ]),
    '',
    '[업종 중분류 TOP 10]',
    ...(result.commercial.midCategories.length > 0
      ? result.commercial.midCategories.slice(0, 10).map((c, idx) => `  ${idx + 1}. ${c.name}: ${c.count}개 (${c.ratio}%)`)
      : ['  - 소상공인 상권 세부 데이터 없음 (카카오 업종 기준 참고)']),
    '',
    '[경쟁 밀집(주의) 업종]',
    ...(result.commercial.saturatedIndustries.length > 0
      ? result.commercial.saturatedIndustries.map((s) => `  - ${s.name} (${s.count}개 / ${s.ratio}%): ${s.note}`)
      : ['  - 특정 과밀 업종 없음']),
    '',
    '[입지 기반 추천·유망 업종]',
    ...result.commercial.recommendedIndustries.map((r) => `  - ${r.name}: ${r.reason}`),
    '',
    '============================================================',
    '  참좋은공인중개사사무소 | 공공데이터포털·카카오·브이월드 실시간 연동',
    '============================================================',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return { kakaoBriefing, naverBlogSummary, fullReportText };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const address = (searchParams.get('address') || '').trim();
  const radiusRaw = parseInt(searchParams.get('radius') || '500', 10);
  const radius = [300, 500, 1000].includes(radiusRaw) ? radiusRaw : 500;
  const propertyType = (searchParams.get('propertyType') || '').trim() || undefined;
  const propertyTitle = (searchParams.get('title') || '').trim() || undefined;

  if (!address) {
    return NextResponse.json({ error: '분석할 주소(도로명 또는 지번)를 입력해주세요.' }, { status: 400 });
  }

  const kakaoKey =
    process.env.NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY ||
    process.env.NEXT_PUBLIC_KAKAO_MAP_KEY ||
    DEFAULT_KAKAO_KEY;
  const govKey =
    process.env.DATA_GO_KR_API_KEY && process.env.DATA_GO_KR_API_KEY !== 'your-data-go-kr-api-key'
      ? process.env.DATA_GO_KR_API_KEY
      : DEFAULT_DATA_GO_KR_KEY;

  // 1. 좌표 및 행정코드 추출
  const geo = await geocodeAddress(address, kakaoKey);
  if (!geo) {
    return NextResponse.json(
      { error: '입력하신 주소의 좌표를 찾을 수 없습니다. 도로명 또는 지번 주소를 정확히 입력해주세요.' },
      { status: 404 }
    );
  }

  const { x, y } = geo;

  // 2. 카카오 카테고리 + 주변 아파트 + 소상공인 상권정보(SEMAS) + 브이월드 토지특성 병렬 실시간 조회
  const [
    subwaysCat,
    schoolsCat,
    kindergartens,
    academies,
    marts,
    conveniences,
    hospitals,
    pharmacies,
    banks,
    publicOffices,
    cultures,
    parkings,
    foods,
    cafes,
    apartmentsRes,
    semas,
    landContext,
  ] = await Promise.all([
    fetchKakaoCategory('SW8', '지하철역', x, y, Math.max(radius, 1500), kakaoKey, 6),
    fetchKakaoCategory('SC4', '학교', x, y, Math.max(radius, 1000), kakaoKey, 15),
    fetchKakaoCategory('PS3', '어린이집·유치원', x, y, radius, kakaoKey, 8),
    fetchKakaoCategory('AC5', '학원', x, y, radius, kakaoKey, 10),
    fetchKakaoCategory('MT1', '대형마트', x, y, Math.max(radius, 1000), kakaoKey, 6),
    fetchKakaoCategory('CS2', '편의점', x, y, radius, kakaoKey, 8),
    fetchKakaoCategory('HP8', '병원', x, y, radius, kakaoKey, 10),
    fetchKakaoCategory('PM9', '약국', x, y, radius, kakaoKey, 8),
    fetchKakaoCategory('BK9', '은행', x, y, radius, kakaoKey, 8),
    fetchKakaoCategory('PO3', '공공기관', x, y, Math.max(radius, 800), kakaoKey, 6),
    fetchKakaoCategory('CT1', '문화시설', x, y, Math.max(radius, 800), kakaoKey, 6),
    fetchKakaoCategory('PK6', '주차장', x, y, radius, kakaoKey, 8),
    fetchKakaoCategory('FD6', '음식점', x, y, radius, kakaoKey, 10),
    fetchKakaoCategory('CE7', '카페', x, y, radius, kakaoKey, 10),
    fetchNearbyApartments(x, y, radius, kakaoKey),
    fetchSemasCommercialData(x, y, radius, govKey),
    fetchLandContext(geo.bCode, geo.mountainYn, geo.mainNo, geo.subNo),
  ]);

  // 학교 분류 (초등 / 중·고) - 중복 분교/병설유치원 제외 정제
  const realSchools = schoolsCat.items.filter(
    (s) => !s.name.includes('유치원') && (s.name.includes('초등') || s.name.includes('중학교') || s.name.includes('고등학교') || s.name.includes('대학교') || s.category.includes('초등학교') || s.category.includes('중학교') || s.category.includes('고등학교'))
  );
  const elementaryCount = realSchools.filter((s) => s.name.includes('초등') || s.category.includes('초등학교')).length;
  const middleHighCount = realSchools.filter(
    (s) => s.name.includes('중학교') || s.name.includes('고등학교') || s.category.includes('중학교') || s.category.includes('고등학교')
  ).length;

  // 지하철역 역세권 등급
  const nearestSubway = subwaysCat.nearest;
  let stationTier = '버스·간선도로 연계권';
  if (nearestSubway) {
    if (nearestSubway.distance <= 300) stationTier = '초역세권 (도보 4분 이내)';
    else if (nearestSubway.distance <= 550) stationTier = '역세권 (도보 8분 이내)';
    else if (nearestSubway.distance <= 900) stationTier = '도보 역세권 (10분대)';
    else stationTier = '인접 역세권';
  }

  // 3. 항목별 입지·상권 점수 계산 (총 100점)
  // (1) 교통 접근성 (25점)
  let trafficScore = 10;
  if (nearestSubway) {
    if (nearestSubway.distance <= 300) trafficScore = 24;
    else if (nearestSubway.distance <= 550) trafficScore = 21;
    else if (nearestSubway.distance <= 850) trafficScore = 17;
    else if (nearestSubway.distance <= 1200) trafficScore = 14;
    else trafficScore = 11;
  }
  if ((landContext.roadAccess || '').includes('광대') || (landContext.roadAccess || '').includes('중로')) {
    trafficScore = Math.min(25, trafficScore + 2);
  }
  if (subwaysCat.items.length >= 2 && subwaysCat.items[1].distance <= 900) {
    trafficScore = Math.min(25, trafficScore + 2); // 더블 역세권 가산
  }

  // (2) 학군·교육 (20점)
  let educationScore = 6;
  if (elementaryCount >= 1) educationScore += 5;
  if (middleHighCount >= 1) educationScore += 4;
  if (academies.totalCount >= 20) educationScore += 4;
  else if (academies.totalCount >= 8) educationScore += 2;
  if (kindergartens.totalCount >= 3) educationScore += 1;
  educationScore = Math.min(20, educationScore);

  // (3) 생활·의료 인프라 (30점)
  let infraScore = 8;
  if (marts.totalCount >= 1) infraScore += 5;
  if (conveniences.totalCount >= 10) infraScore += 4;
  else if (conveniences.totalCount >= 4) infraScore += 2;
  if (hospitals.totalCount >= 15) infraScore += 5;
  else if (hospitals.totalCount >= 5) infraScore += 3;
  if (pharmacies.totalCount >= 4) infraScore += 2;
  if (banks.totalCount >= 4) infraScore += 2;
  if (publicOffices.totalCount >= 1) infraScore += 2;
  if (parkings.totalCount >= 5) infraScore += 2;
  infraScore = Math.min(30, infraScore);

  // (4) 상권 활성도 & 배후수요 (25점)
  const effectiveStoreCount = semas.ok
    ? semas.totalStoreCount
    : foods.totalCount + cafes.totalCount + conveniences.totalCount + academies.totalCount + hospitals.totalCount;
  let commercialScore = 8;
  if (effectiveStoreCount >= 400) commercialScore += 10;
  else if (effectiveStoreCount >= 200) commercialScore += 8;
  else if (effectiveStoreCount >= 100) commercialScore += 6;
  else if (effectiveStoreCount >= 40) commercialScore += 4;
  else commercialScore += 2;
  if (semas.majorZones.length > 0) commercialScore += 4;
  if (apartmentsRes.items.length >= 5) commercialScore += 3;
  else if (apartmentsRes.items.length >= 2) commercialScore += 2;
  commercialScore = Math.min(25, commercialScore);

  const overallScore = trafficScore + educationScore + infraScore + commercialScore;
  const overallGrade = classifyGrade(overallScore);

  // 입지 하이라이트 요약
  const locationHighlights: string[] = [];
  if (nearestSubway) {
    locationHighlights.push(
      `${nearestSubway.name} 직선 ${nearestSubway.distance}m (도보 약 ${nearestSubway.walkMinutes}분 · ${stationTier})`
    );
  } else {
    locationHighlights.push('지하철역 반경 1.5km 외곽 위치 (간선도로·버스 접근 중심)');
  }
  if (realSchools.length > 0) {
    locationHighlights.push(
      `반경 1km 내 초등학교 ${elementaryCount}개 · 중/고교 ${middleHighCount}개 (최인접: ${realSchools[0].name} ${realSchools[0].distance}m)`
    );
  }
  locationHighlights.push(
    `생활편의 우수: 병원 ${hospitals.totalCount} · 약국 ${pharmacies.totalCount} · 편의점 ${conveniences.totalCount} · 대형마트 ${marts.totalCount}개소`
  );
  if (apartmentsRes.items.length > 0) {
    locationHighlights.push(
      `배후 주거단지: ${apartmentsRes.items.slice(0, 3).map((a) => a.name).join(', ')} 등 인근 아파트 밀집`
    );
  }

  const commInsights = buildCommercialAnalysisInsights({
    radius,
    nearestSubway,
    elementaryCount,
    middleHighCount,
    academyCount: academies.totalCount,
    apartmentCount: apartmentsRes.items.length,
    hospitalCount: hospitals.totalCount,
    publicOfficeCount: publicOffices.totalCount,
    landContext,
    semas,
    kakaoFood: foods.totalCount,
    kakaoCafe: cafes.totalCount,
    kakaoConvenience: conveniences.totalCount,
  });

  const nowStr = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

  const baseResult: Omit<LocationCommercialAnalysisResult, 'summaries'> = {
    queryAddress: address,
    roadAddress: geo.roadAddress,
    jibunAddress: geo.jibunAddress,
    regionName: geo.regionName,
    coordinates: { x, y },
    radius,
    propertyType,
    propertyTitle,
    analyzedAt: nowStr,
    overallScore,
    overallGrade,
    subScores: {
      traffic: trafficScore,
      education: educationScore,
      infra: infraScore,
      commercial: commercialScore,
    },
    location: {
      nearestSubway,
      subways: subwaysCat.items,
      stationTier,
      schools: realSchools.slice(0, 10),
      elementaryCount,
      middleHighCount,
      kindergartens,
      academies,
      marts,
      conveniences,
      hospitals,
      pharmacies,
      banks,
      publicOffices,
      cultures,
      parkings,
      apartments: apartmentsRes.items,
      apartmentTotalCount: apartmentsRes.totalCount,
      landContext,
      highlights: locationHighlights,
    },
    commercial: {
      dataSource: semas.ok ? 'SEMAS_AND_KAKAO' : 'KAKAO_ONLY',
      majorZones: semas.majorZones,
      commercialType: commInsights.commercialType,
      commercialTypeDesc: commInsights.commercialTypeDesc,
      totalStoreCount: commInsights.totalStores,
      analyzedSampleCount: semas.analyzedSampleCount,
      kakaoFoodCount: foods.totalCount,
      kakaoCafeCount: cafes.totalCount,
      kakaoConvenienceCount: conveniences.totalCount,
      kakaoAcademyCount: academies.totalCount,
      kakaoHospitalCount: hospitals.totalCount,
      largeCategories: semas.largeCategories,
      midCategories: semas.midCategories,
      smallCategories: semas.smallCategories,
      saturatedIndustries: commInsights.saturatedIndustries,
      recommendedIndustries: commInsights.recommendedIndustries,
      highlights: commInsights.highlights,
    },
  };

  const summaries = generateSummaries(baseResult);

  return NextResponse.json({
    ...baseResult,
    summaries,
  });
}
