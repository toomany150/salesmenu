// src/components/properties/PropertyFilterPanel.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Search, 
  RotateCcw, 
  UserCheck, 
  Building2, 
  DollarSign, 
  SlidersHorizontal,
  PlusCircle,
  Maximize2,
  Compass,
  CheckSquare,
  Square
} from 'lucide-react';
import { 
  PropertyItem, 
  PropertyType, 
  TransactionType, 
  CustomerItem, 
  PROPERTY_TYPE_LABELS, 
  DIRECTION_OPTIONS,
  getPropertyDisplayName,
} from '@/lib/types';
import { useAuth } from '../auth/AuthContext';
import { canAccessItem } from '@/lib/auth';

export type AreaTargetType = 'EXCLUSIVE' | 'SUPPLY' | 'LAND' | 'BUILDING';

export interface PropertyFilterCriteria {
  searchQuery: string;
  status: string; // 'ALL' | 'AVAILABLE' | 'CONTRACTED' | 'HOLD'
  propertyType: string; // 'ALL' or joined selected PropertyTypes (하위호환)
  propertyTypes: string[]; // 복수 선택된 매물종류 (빈 배열이면 전체)
  transactionType: string; // 'ALL' or joined selected TransactionTypes (하위호환)
  transactionTypes: string[]; // 복수 선택된 거래종류 (빈 배열이면 전체)
  // Price (in 만원)
  minPrice?: number;
  maxPrice?: number;
  minDeposit?: number;
  maxDeposit?: number;
  minMonthlyRent?: number;
  maxMonthlyRent?: number;
  // Area (평 & ㎡)
  areaType: AreaTargetType;
  minPyeong?: number;
  maxPyeong?: number;
  minM2?: number;
  maxM2?: number;
  // Direction
  direction?: string;
  // Special options
  isFullOption?: boolean;
  hasElevator?: boolean;
  hasParking?: boolean;
  // Region Filter (시/구/동)
  targetCity?: string;
  targetGu?: string;
  targetDong?: string;
  // Floor Filter (지하/1층/2층 등 복수 선택 지원)
  floorFilter?: string;
  floorFilters?: string[];
  customFloorInput?: string;
  // Matched Customer ID
  matchedCustomerId?: string;
}

interface PropertyFilterPanelProps {
  properties: PropertyItem[];
  customers: CustomerItem[];
  onFilterChange: (filtered: PropertyItem[], criteria: PropertyFilterCriteria) => void;
  onOpenNewProperty?: () => void;
  className?: string;
}

export const PropertyFilterPanel: React.FC<PropertyFilterPanelProps> = ({
  properties,
  customers,
  onFilterChange,
  onOpenNewProperty,
  className = '',
}) => {
  const { currentUser } = useAuth();

  // 1. Text Search & Customer Matching
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');

  // 2. 거래상태: [전체, 거래중, 판매완료, 보류]
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // 3. 매물종류 (복수 선택 가능, 빈 배열 = 전체): [전체, 아파트, 주택, 상가점포, 사무실, 공장/창고, 토지]
  const [propertyTypes, setPropertyTypes] = useState<string[]>([]);

  // 4. 거래종류 (복수 선택 가능, 빈 배열 = 전체): [전체, 매매, 전세, 월세]
  const [transactionTypes, setTransactionTypes] = useState<string[]>([]);

  // 4-1. 원하는 지역 조건: (ㅇㅇ 시, ㅇㅇ 구, ㅇㅇ 동)
  const [targetCity, setTargetCity] = useState<string>('');
  const [targetGu, setTargetGu] = useState<string>('');
  const [targetDong, setTargetDong] = useState<string>('');

  // 4-2. 원하는 층수 조건 (복수 선택 가능, 빈 배열 = 전체): (BASEMENT, 1F, 2F, 3_5F, HIGH_FLOOR)
  const [floorFilters, setFloorFilters] = useState<string[]>([]);
  const [customFloorInput, setCustomFloorInput] = useState<string>('');

  // 복수 선택 토글 헬퍼
  const toggleSelection = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string
  ) => {
    setter((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  // 5. 금액 조건 (만원 단위)
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minDeposit, setMinDeposit] = useState<string>('');
  const [maxDeposit, setMaxDeposit] = useState<string>('');
  const [minMonthlyRent, setMinMonthlyRent] = useState<string>('');
  const [maxMonthlyRent, setMaxMonthlyRent] = useState<string>('');

  // 6. 면적 조건 (평수 ↔ ㎡ 자동연동)
  const [areaType, setAreaType] = useState<AreaTargetType>('EXCLUSIVE');
  const [minPyeong, setMinPyeong] = useState<string>('');
  const [minM2, setMinM2] = useState<string>('');
  const [maxPyeong, setMaxPyeong] = useState<string>('');
  const [maxM2, setMaxM2] = useState<string>('');

  // 7. 선호방향
  const [direction, setDirection] = useState<string>('ALL');

  // 8. 필수옵션
  const [hasParking, setHasParking] = useState(false);
  const [hasElevator, setHasElevator] = useState(false);
  const [isFullOption, setIsFullOption] = useState(false);

  // 면적 자동 환산 핸들러 (1평 = 3.30578㎡)
  const handleMinPyeongChange = (val: string) => {
    setMinPyeong(val);
    if (!val || isNaN(Number(val))) {
      setMinM2('');
    } else {
      const calcM2 = Math.round(parseFloat(val) * 3.30578 * 10) / 10;
      setMinM2(String(calcM2));
    }
  };

  const handleMinM2Change = (val: string) => {
    setMinM2(val);
    if (!val || isNaN(Number(val))) {
      setMinPyeong('');
    } else {
      const calcPy = Math.round((parseFloat(val) / 3.30578) * 10) / 10;
      setMinPyeong(String(calcPy));
    }
  };

  const handleMaxPyeongChange = (val: string) => {
    setMaxPyeong(val);
    if (!val || isNaN(Number(val))) {
      setMaxM2('');
    } else {
      const calcM2 = Math.round(parseFloat(val) * 3.30578 * 10) / 10;
      setMaxM2(String(calcM2));
    }
  };

  const handleMaxM2Change = (val: string) => {
    setMaxM2(val);
    if (!val || isNaN(Number(val))) {
      setMaxPyeong('');
    } else {
      const calcPy = Math.round((parseFloat(val) / 3.30578) * 10) / 10;
      setMaxPyeong(String(calcPy));
    }
  };

  // Searching customers list ([물건 찾음] 고객 목록)
  const searchingCustomers = useMemo(() => {
    return customers.filter((c) => c.group === 'SEARCHING' || c.type === 'BUYER' || c.type === 'LESSEE');
  }, [customers]);

  // When a searching customer is selected, apply their preferences
  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;

    const cust = customers.find((c) => c.id === custId);
    if (!cust) return;

    const demand = cust.demands && cust.demands.length > 0 ? cust.demands[0] : null;
    if (demand) {
      if (demand.targetPropertyType) setPropertyTypes([demand.targetPropertyType]);
      if (demand.targetTransactionType) setTransactionTypes([demand.targetTransactionType]);
      if (demand.minBudget) setMinPrice(String(demand.minBudget));
      if (demand.maxBudget) setMaxPrice(String(demand.maxBudget));
      if (demand.minDeposit) setMinDeposit(String(demand.minDeposit));
      if (demand.maxDeposit) setMaxDeposit(String(demand.maxDeposit));
      if (demand.minMonthlyRent) setMinMonthlyRent(String(demand.minMonthlyRent));
      if (demand.maxMonthlyRent) setMaxMonthlyRent(String(demand.maxMonthlyRent));
      if (demand.minPreferredAreaPy || demand.maxPreferredAreaPy || demand.minPreferredArea || demand.preferredArea) {
        const minPy = demand.minPreferredAreaPy || (demand.minPreferredArea ? Math.round(demand.minPreferredArea / 3.30578) : (demand.preferredAreaPy || (demand.preferredArea ? Math.max(1, Math.round(demand.preferredArea / 3.30578) - 5) : 1)));
        const maxPy = demand.maxPreferredAreaPy || (demand.maxPreferredArea ? Math.round(demand.maxPreferredArea / 3.30578) : (demand.preferredAreaPy ? demand.preferredAreaPy + 5 : (demand.preferredArea ? Math.round(demand.preferredArea / 3.30578) + 10 : 100)));
        handleMinPyeongChange(String(minPy));
        handleMaxPyeongChange(String(maxPy));
      }
    }
  };

  // Helper to extract area based on selected area target type
  const getPropertyArea = (p: PropertyItem, targetType: AreaTargetType): number => {
    switch (targetType) {
      case 'EXCLUSIVE': // 전용면적
        return (
          p.apartmentDetail?.exclusiveArea || 
          p.storeDetail?.actualArea || 
          p.officeDetail?.actualArea || 
          p.houseDetail?.totalFloorArea || 
          p.landArea || 
          0
        );
      case 'SUPPLY': // 공급면적
        return (
          p.apartmentDetail?.supplyArea || 
          p.houseDetail?.totalFloorArea || 
          p.storeDetail?.actualArea || 
          p.officeDetail?.actualArea || 
          0
        );
      case 'LAND': // 대지면적
        return (
          p.landArea || 
          p.landDetail?.landArea || 
          p.houseDetail?.landArea || 
          p.storeDetail?.landArea || 
          p.officeDetail?.landArea || 
          p.factoryWarehouseDetail?.landArea || 
          0
        );
      case 'BUILDING': // 건축면적
        return (
          p.houseDetail?.buildingArea || 
          p.storeDetail?.buildingArea || 
          p.officeDetail?.buildingArea || 
          p.factoryWarehouseDetail?.buildingArea || 
          p.apartmentDetail?.supplyArea || 
          0
        );
      default:
        return 0;
    }
  };

// Normalization helpers for robust matching
const normalizePropertyType = (val?: string): string => {
  if (!val) return '';
  const s = val.trim().toUpperCase();
  if (s === 'APARTMENT' || s === '아파트') return 'APARTMENT';
  if (s === 'HOUSE' || s === '주택' || s === '단독주택' || s === '다세대' || s === '빌라' || s === '다가구') return 'HOUSE';
  if (s === 'STORE' || s === '상가' || s === '상가점포') return 'STORE';
  if (s === 'OFFICE' || s === '사무실') return 'OFFICE';
  if (s === 'FACTORY_WAREHOUSE' || s === '공장' || s === '창고' || s === '공장/창고' || s === '공장창고') return 'FACTORY_WAREHOUSE';
  if (s === 'LAND' || s === '토지') return 'LAND';
  return s;
};

const normalizeStatus = (val?: string): string => {
  if (!val) return '';
  const s = val.trim().toUpperCase();
  if (s === 'AVAILABLE' || s === '거래중' || s === '접수' || s === '대기') return 'AVAILABLE';
  if (s === 'CONTRACTED' || s === '판매완료' || s === '계약완료' || s === '완료') return 'CONTRACTED';
  if (s === 'HOLD' || s === '보류') return 'HOLD';
  if (s === 'CANCELLED' || s === '취소') return 'CANCELLED';
  return s;
};

const normalizeTransactionType = (val?: string): string => {
  if (!val) return '';
  const s = val.trim();
  if (s === '매매' || s === 'SALE') return '매매';
  if (s === '전세' || s === 'JEONSE') return '전세';
  if (s === '월세' || s === 'RENT' || s === 'MONTHLY') return '월세';
  return s;
};

  // Execute filtering
  const filtered = useMemo(() => {
    return properties.filter((p) => {
      // 0. 접근 권한 확인: 대표는 전체, 사무실(공용)은 전체 공개, 그 외에는 본인이 주담당자/추가권한자인 물건만 노출
      if (!canAccessItem(currentUser, p)) {
        return false;
      }

      // 1. Text Search (매물번호, 매물명, 상호명/단지명, 주소, 의뢰고객명, 소유자명, 메모 통합 검색)
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchNum = (p.propertyNumber || '').toLowerCase().includes(q);
        const matchPropName = (p.propertyName || '').toLowerCase().includes(q);
        const matchDisplayName = getPropertyDisplayName(p).toLowerCase().includes(q);
        const matchStoreName = (p.storeDetail?.storeName || '').toLowerCase().includes(q);
        const matchComplexName = (p.apartmentDetail?.complexName || '').toLowerCase().includes(q);
        const matchOfficeName = (p.officeDetail?.officeName || '').toLowerCase().includes(q);
        const matchCompanyName = (
          p.factoryWarehouseDetail?.companyName ||
          p.landDetail?.companyName ||
          ''
        ).toLowerCase().includes(q);
        const matchAddr = (p.address || '').toLowerCase().includes(q);
        const matchRoad = p.roadAddress?.toLowerCase().includes(q) || false;
        const matchJibun = p.jibunAddress?.toLowerCase().includes(q) || false;
        const matchDetail = p.detailAddress?.toLowerCase().includes(q) || false;
        const matchCust = p.customer?.name ? p.customer.name.toLowerCase().includes(q) : false;
        const matchOwner = p.ownerName ? p.ownerName.toLowerCase().includes(q) : false;
        const matchNotes = p.consultationNotes?.toLowerCase().includes(q) || false;
        if (
          !matchNum &&
          !matchPropName &&
          !matchDisplayName &&
          !matchStoreName &&
          !matchComplexName &&
          !matchOfficeName &&
          !matchCompanyName &&
          !matchAddr &&
          !matchRoad &&
          !matchJibun &&
          !matchDetail &&
          !matchCust &&
          !matchOwner &&
          !matchNotes
        ) {
          return false;
        }
      }

      // 2. 거래상태 (전체, 거래중, 판매완료, 보류)
      if (statusFilter !== 'ALL') {
        if (normalizeStatus(p.status) !== normalizeStatus(statusFilter)) return false;
      }

      // 3. 매물종류 (복수 선택 지원: 빈 배열이면 전체, 1개 이상이면 해당 종류 중 하나와 일치 시 표시)
      if (propertyTypes.length > 0) {
        const normP = normalizePropertyType(p.propertyType);
        const matchesAnyType = propertyTypes.some((t) => normalizePropertyType(t) === normP);
        if (!matchesAnyType) return false;
      }

      // 4. 거래종류 (복수 선택 지원: 빈 배열이면 전체, 1개 이상이면 해당 거래유형 중 하나와 일치 시 표시)
      if (transactionTypes.length > 0) {
        const normTx = normalizeTransactionType(p.transactionType);
        const matchesAnyTx = transactionTypes.some((t) => normalizeTransactionType(t) === normTx);
        if (!matchesAnyTx) return false;
      }

      // 5. 금액 조건
      if (p.transactionType === '매매') {
        const price = p.price || 0;
        if (minPrice && price < parseFloat(minPrice)) return false;
        if (maxPrice && price > parseFloat(maxPrice)) return false;
      } else if (p.transactionType === '전세') {
        const deposit = p.deposit || 0;
        if (minPrice && deposit < parseFloat(minPrice)) return false; // 매매가칸과 겸용
        if (maxPrice && deposit > parseFloat(maxPrice)) return false;
        if (minDeposit && deposit < parseFloat(minDeposit)) return false;
        if (maxDeposit && deposit > parseFloat(maxDeposit)) return false;
      } else if (p.transactionType === '월세') {
        const deposit = p.deposit || 0;
        const rent = p.monthlyRent || 0;
        if (minDeposit && deposit < parseFloat(minDeposit)) return false;
        if (maxDeposit && deposit > parseFloat(maxDeposit)) return false;
        if (minMonthlyRent && rent < parseFloat(minMonthlyRent)) return false;
        if (maxMonthlyRent && rent > parseFloat(maxMonthlyRent)) return false;
      }

      // 6. 면적 조건 (평수 ↔ ㎡)
      const areaM2 = getPropertyArea(p, areaType);
      if (minM2 && areaM2 > 0 && areaM2 < parseFloat(minM2)) return false;
      if (maxM2 && areaM2 > 0 && areaM2 > parseFloat(maxM2)) return false;

      // 7. 선호방향
      if (direction !== 'ALL') {
        if (!p.direction || !p.direction.includes(direction)) return false;
      }

      // 8. 필수옵션: 주차가능
      if (hasParking) {
        const parking = 
          (p.houseDetail?.parkingCount || 0) > 0 || 
          (p.storeDetail?.parkingCount || 0) > 0 || 
          (p.officeDetail?.parkingCount || 0) > 0 ||
          (p.factoryWarehouseDetail?.parkingCount || 0) > 0;
        if (!parking) return false;
      }

      // 9. 필수옵션: 엘리베이터
      if (hasElevator) {
        const aptElev = (p.apartmentDetail?.elevatorCount || 0) > 0;
        const houseElev = (p.houseDetail?.options || '').includes('엘리베이터');
        const officeElev = (p.officeDetail?.elevator || '').length > 0;
        if (!aptElev && !houseElev && !officeElev) return false;
      }

      // 10. 필수옵션: 풀옵션
      if (isFullOption) {
        const optionsStr = (p.houseDetail?.options || p.apartmentDetail?.otherOptions || '').toLowerCase();
        const hasAc = optionsStr.includes('에어컨') || optionsStr.includes('에어콘') || p.apartmentDetail?.systemAircon;
        const hasFridge = optionsStr.includes('냉장고');
        const hasWasher = optionsStr.includes('세탁기');
        if (!hasAc && !hasFridge && !hasWasher) return false;
      }

      // 11. 원하는 지역 조건: ㅇㅇ 시 / ㅇㅇ 구 / ㅇㅇ 동
      const combinedAddr = `${p.address} ${p.roadAddress || ''} ${p.jibunAddress || ''} ${p.detailAddress || ''}`.toLowerCase();
      if (targetCity.trim()) {
        const city = targetCity.trim().toLowerCase();
        if (!combinedAddr.includes(city)) return false;
      }
      if (targetGu.trim()) {
        const gu = targetGu.trim().toLowerCase();
        if (!combinedAddr.includes(gu)) return false;
      }
      if (targetDong.trim()) {
        const dong = targetDong.trim().toLowerCase();
        if (!combinedAddr.includes(dong)) return false;
      }

      // 12. 원하는 층수 조건 (복수 선택 + 직접입력 병행 지원: 선택된 층수 조건 중 하나라도 일치하면 표시)
      const trimmedCustomFloor = customFloorInput.trim().toLowerCase();
      if (floorFilters.length > 0 || trimmedCustomFloor) {
        const rawFloorStr = [
          p.floorText || '',
          p.storeDetail?.currentFloor || '',
          p.officeDetail?.currentFloor || '',
          p.houseDetail?.currentFloor || '',
          p.detailAddress || '',
          p.apartmentDetail?.unitNo || '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        // 숫자 층수 추출 (예: "지상 3층", "12층", 아파트 "1003호" -> 10층, "105호" -> 1층)
        const detectedFloors: number[] = [];
        const floorMatches = rawFloorStr.matchAll(/(?:지상\s*)?(\d+)\s*층/g);
        for (const m of floorMatches) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n)) detectedFloors.push(n);
        }
        // "1층" 등 층 표기가 없고 호수만 있는 경우(예: 101동 105호 -> 1층, 1003호 -> 10층)
        if (detectedFloors.length === 0) {
          const hoMatches = rawFloorStr.matchAll(/(\d{3,4})\s*호/g);
          for (const m of hoMatches) {
            const hoNum = parseInt(m[1], 10);
            if (!isNaN(hoNum) && hoNum >= 100) {
              detectedFloors.push(Math.floor(hoNum / 100));
            }
          }
        }

        const isBasementProp =
          rawFloorStr.includes('지하') ||
          /(^|[\s,(])지\s*\d/.test(rawFloorStr) ||
          /(^|[\s,(])b\s*\d/i.test(rawFloorStr) ||
          (p.underFloorCount !== undefined && p.underFloorCount > 0 && detectedFloors.length === 0);

        const matchSingleFloorFilter = (fId: string): boolean => {
          if (fId === 'BASEMENT') {
            return isBasementProp;
          }
          if (fId === '1F') {
            if (isBasementProp && !rawFloorStr.includes('지상 1층') && !rawFloorStr.includes('지상1층')) {
              return detectedFloors.includes(1);
            }
            return (
              detectedFloors.includes(1) ||
              /(^|[^\d])1\s*층/.test(rawFloorStr) ||
              /(^|[^\d])1\s*f\b/i.test(rawFloorStr) ||
              rawFloorStr.trim() === '1' ||
              (detectedFloors.length === 0 && p.floorCount === 1)
            );
          }
          if (fId === '2F') {
            return (
              detectedFloors.includes(2) ||
              /(^|[^\d])2\s*층/.test(rawFloorStr) ||
              /(^|[^\d])2\s*f\b/i.test(rawFloorStr) ||
              rawFloorStr.trim() === '2'
            );
          }
          if (fId === '3_5F') {
            return (
              detectedFloors.some((n) => n >= 3 && n <= 5) ||
              [3, 4, 5].some((n) => new RegExp(`(^|[^\\d])${n}\\s*층`).test(rawFloorStr)) ||
              (detectedFloors.length === 0 && !!p.floorCount && p.floorCount >= 3 && p.floorCount <= 5)
            );
          }
          if (fId === 'HIGH_FLOOR') {
            return (
              rawFloorStr.includes('고층') ||
              rawFloorStr.includes('로얄') ||
              detectedFloors.some((n) => n >= 6) ||
              (detectedFloors.length === 0 && !!p.floorCount && p.floorCount >= 6)
            );
          }
          return false;
        };

        const matchesPreset = floorFilters.some((fId) => matchSingleFloorFilter(fId));
        // 직접 입력은 쉼표(,) 구분으로 여러 층수 입력도 가능 (예: "3층, 7층, 옥탑")
        const matchesCustom = trimmedCustomFloor
          ? trimmedCustomFloor
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .some((token) => rawFloorStr.includes(token))
          : false;

        if (!matchesPreset && !matchesCustom) return false;
      }

      return true;
    }).sort((a, b) => {
      const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
      const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
      if (tB !== tA) return tB - tA;
      const cA = new Date(a.createdAt || 0).getTime();
      const cB = new Date(b.createdAt || 0).getTime();
      return cB - cA;
    });
  }, [
    properties,
    currentUser,
    searchQuery,
    statusFilter,
    propertyTypes,
    transactionTypes,
    targetCity,
    targetGu,
    targetDong,
    floorFilters,
    customFloorInput,
    minPrice,
    maxPrice,
    minDeposit,
    maxDeposit,
    minMonthlyRent,
    maxMonthlyRent,
    areaType,
    minM2,
    maxM2,
    direction,
    hasParking,
    hasElevator,
    isFullOption,
  ]);

  // Sync with parent whenever filtered results change
  useEffect(() => {
    onFilterChange(filtered, {
      searchQuery,
      status: statusFilter,
      propertyType: propertyTypes.length === 0 ? 'ALL' : propertyTypes.join(','),
      propertyTypes,
      transactionType: transactionTypes.length === 0 ? 'ALL' : transactionTypes.join(','),
      transactionTypes,
      targetCity,
      targetGu,
      targetDong,
      floorFilter: floorFilters.length === 0 ? (customFloorInput.trim() ? 'CUSTOM' : 'ALL') : floorFilters.join(','),
      floorFilters,
      customFloorInput,
      minPrice: minPrice ? parseFloat(minPrice) : undefined,
      maxPrice: maxPrice ? parseFloat(maxPrice) : undefined,
      minDeposit: minDeposit ? parseFloat(minDeposit) : undefined,
      maxDeposit: maxDeposit ? parseFloat(maxDeposit) : undefined,
      minMonthlyRent: minMonthlyRent ? parseFloat(minMonthlyRent) : undefined,
      maxMonthlyRent: maxMonthlyRent ? parseFloat(maxMonthlyRent) : undefined,
      areaType,
      minPyeong: minPyeong ? parseFloat(minPyeong) : undefined,
      maxPyeong: maxPyeong ? parseFloat(maxPyeong) : undefined,
      minM2: minM2 ? parseFloat(minM2) : undefined,
      maxM2: maxM2 ? parseFloat(maxM2) : undefined,
      direction,
      hasParking,
      hasElevator,
      isFullOption,
      matchedCustomerId: selectedCustomerId || undefined,
    });
  }, [filtered, statusFilter, propertyTypes, transactionTypes, targetCity, targetGu, targetDong, floorFilters, customFloorInput]);

  // Reset all filters
  const handleReset = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setPropertyTypes([]);
    setTransactionTypes([]);
    setTargetCity('');
    setTargetGu('');
    setTargetDong('');
    setFloorFilters([]);
    setCustomFloorInput('');
    setMinPrice('');
    setMaxPrice('');
    setMinDeposit('');
    setMaxDeposit('');
    setMinMonthlyRent('');
    setMaxMonthlyRent('');
    setMinPyeong('');
    setMinM2('');
    setMaxPyeong('');
    setMaxM2('');
    setDirection('ALL');
    setHasParking(false);
    setHasElevator(false);
    setIsFullOption(false);
    setSelectedCustomerId('');
  };

  const isPriceRangeActive =
    transactionTypes.length === 0 ||
    transactionTypes.includes('매매') ||
    transactionTypes.includes('전세');
  const isRentRangeActive = transactionTypes.includes('월세');

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-3 ${className}`}>
      
      {/* ============================================================== */}
      {/* 1. 5번째 첨부화면 상단부: 스마트 매물장 타이틀 & 새 매물 등록 버튼 */}
      {/* ============================================================== */}
      <div className="bg-gradient-to-r from-slate-900/5 via-slate-800/5 to-transparent px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            스마트 매물장 (아파트·주택·상가·사무실·공장창고·토지)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            각 매물별로 [📞 전화걸기], [💬 문자로 전송], [🟡 카톡 공유] 버튼이 바로 제공됩니다.
          </p>
        </div>

        {onOpenNewProperty && (
          <button
            type="button"
            onClick={onOpenNewProperty}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-all active:scale-95 shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>＋ 새 매물 등록</span>
          </button>
        )}
      </div>

      {/* ============================================================== */}
      {/* 2. 5번째 첨부화면 검색창: 매물검색어 + 고객 매칭 연동 + 초기화 */}
      {/* ============================================================== */}
      <div className="px-5 pt-1">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Keyword Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="매물번호, 매물명, 도로명/지번 주소, 의뢰고객명, 메모 검색..."
              className="w-full pl-9 pr-8 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-medium text-slate-900 shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>

          {/* Customer Demand Link Select (고객 등록 연동 물건 찾기) */}
          {searchingCustomers.length > 0 && (
            <div className="flex items-center gap-1.5 md:w-72 shrink-0">
              <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <select
                value={selectedCustomerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-indigo-50/70 border border-indigo-200 rounded-xl text-indigo-900 font-bold focus:ring-2 focus:ring-indigo-500 shadow-2xs"
              >
                <option value="">👤 [물건 찾음] 고객 조건으로 자동 매칭</option>
                {searchingCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.demands && c.demands[0] ? `${c.demands[0].targetTransactionType} ${c.demands[0].targetPropertyType}` : '조건탐색'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Reset button */}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 rounded-xl border border-slate-200 transition-colors shrink-0 shadow-2xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>조건 초기화</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. 재구성된 상세 필터 바: 거래상태 / 매물종류 / 거래종류 / 금액 / 면적(자동연산) / 선호방향 / 필수옵션 */}
      {/* ============================================================== */}
      <div className="px-5 pb-5 space-y-3 pt-1">
        
        {/* 행 1: [거래상태] | [매물종류] | [거래종류] */}
        <div className="bg-slate-50/90 p-3 rounded-2xl border border-slate-200/90 flex flex-wrap items-center gap-4 text-xs">
          
          {/* (1) 거래상태: [전체 거래중 판매완료 보류] */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-extrabold text-slate-700 shrink-0">거래상태:</span>
            {[
              { id: 'ALL', label: '전체' },
              { id: 'AVAILABLE', label: '⚡ 거래중', activeClass: 'bg-emerald-600 text-white shadow-2xs' },
              { id: 'CONTRACTED', label: '✓ 판매완료', activeClass: 'bg-blue-600 text-white shadow-2xs' },
              { id: 'HOLD', label: '⏸️ 보류', activeClass: 'bg-amber-600 text-white shadow-2xs' },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === st.id
                    ? (st.activeClass || 'bg-slate-900 text-white shadow-2xs')
                    : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="hidden lg:block w-px h-6 bg-slate-300"></div>

          {/* (2) 매물종류 (복수 선택 가능): [전체 아파트 주택 상가점포 사무실 공장/창고 토지] */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-extrabold text-slate-700 shrink-0 flex items-center gap-1">
              <span>매물종류:</span>
              <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                {propertyTypes.length > 0 ? `${propertyTypes.length}개 선택` : '복수선택'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setPropertyTypes([])}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                propertyTypes.length === 0
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              전체
            </button>
            {(['APARTMENT', 'HOUSE', 'STORE', 'OFFICE', 'FACTORY_WAREHOUSE', 'LAND'] as PropertyType[]).map((type) => {
              const isSelected = propertyTypes.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => toggleSelection(setPropertyTypes, type)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-blue-600 text-white shadow-2xs ring-2 ring-blue-300'
                      : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {isSelected && <span className="text-[10px]">✓</span>}
                  <span>{PROPERTY_TYPE_LABELS[type]}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden xl:block w-px h-6 bg-slate-300"></div>

          {/* (3) 거래종류 (복수 선택 가능): [전체 매매 전세 월세] */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-extrabold text-slate-700 shrink-0 flex items-center gap-1">
              <span>거래종류:</span>
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200">
                {transactionTypes.length > 0 ? `${transactionTypes.length}개 선택` : '복수선택'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setTransactionTypes([])}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                transactionTypes.length === 0
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              전체
            </button>
            {(['매매', '전세', '월세'] as const).map((t) => {
              const isSelected = transactionTypes.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleSelection(setTransactionTypes, t)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-2xs ring-2 ring-indigo-300'
                      : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {isSelected && <span className="text-[10px]">✓</span>}
                  <span>{t}</span>
                </button>
              );
            })}
          </div>

        </div>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 행 1-2. [원하는 지역 (ㅇㅇ 시 ㅇㅇ 구 ㅇㅇ 동)] & [원하는 층수 (지하/1층/2층/고층 등)] */}
        {/* ────────────────────────────────────────────────────────── */}
        <div className="bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-slate-50/80 p-3.5 rounded-2xl border border-blue-200/90 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-3.5 text-xs">
          
          {/* 1) 원하는 지역 (ㅇㅇ 시   ㅇㅇ 구   ㅇㅇ 동) */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                <span>📍 원하는 지역 조건 (ㅇㅇ 시 · ㅇㅇ 구 · ㅇㅇ 동)</span>
              </span>
              {(targetCity || targetGu || targetDong) && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetCity('');
                    setTargetGu('');
                    setTargetDong('');
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  지역 초기화
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">시 / 도 (ㅇㅇ 시)</label>
                <input
                  type="text"
                  value={targetCity}
                  onChange={(e) => setTargetCity(e.target.value)}
                  placeholder="예: 서울, 경기, 부산"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 text-xs shadow-2xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">구 / 군 (ㅇㅇ 구)</label>
                <input
                  type="text"
                  value={targetGu}
                  onChange={(e) => setTargetGu(e.target.value)}
                  placeholder="예: 강남구, 서초구"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 text-xs shadow-2xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">동 / 읍 / 면 (ㅇㅇ 동)</label>
                <input
                  type="text"
                  value={targetDong}
                  onChange={(e) => setTargetDong(e.target.value)}
                  placeholder="예: 역삼동, 서초동"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 text-xs shadow-2xs"
                />
              </div>
            </div>

            {/* 빠른 추천 지역 칩 */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[10px] text-slate-400 font-medium">추천:</span>
              {[
                { city: '서울', gu: '강남구', dong: '역삼동', label: '강남구 역삼동' },
                { city: '서울', gu: '서초구', dong: '서초동', label: '서초구 서초동' },
                { city: '부산', gu: '해운대구', dong: '우동', label: '부산 해운대' },
                { city: '경기', gu: '분당구', dong: '정자동', label: '분당 정자동' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    setTargetCity(chip.city);
                    setTargetGu(chip.gu);
                    setTargetDong(chip.dong);
                  }}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-blue-100 text-slate-700 hover:text-blue-800 rounded-md border border-slate-200 transition-colors shadow-2xs cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2) 원하는 층수 조건 (지하/1층/2층/고층 등 복수 선택 가능) */}
          <div className="lg:col-span-5 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-200/80 lg:pl-3.5 pt-2 lg:pt-0">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                <span>🏢 원하는 층수 조건</span>
                <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200">
                  {floorFilters.length > 0 ? `${floorFilters.length}개 선택` : '복수선택'}
                </span>
              </span>
              {(floorFilters.length > 0 || customFloorInput.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setFloorFilters([]);
                    setCustomFloorInput('');
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  층수 초기화
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setFloorFilters([]);
                  setCustomFloorInput('');
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  floorFilters.length === 0 && !customFloorInput.trim()
                    ? 'bg-indigo-600 text-white shadow-2xs ring-2 ring-indigo-300'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                전체
              </button>
              {[
                { id: 'BASEMENT', label: '지하' },
                { id: '1F', label: '1층' },
                { id: '2F', label: '2층' },
                { id: '3_5F', label: '3~5층' },
                { id: 'HIGH_FLOOR', label: '6층+(고층)' },
              ].map((f) => {
                const isSelected = floorFilters.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleSelection(setFloorFilters, f.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-2xs ring-2 ring-indigo-300'
                        : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    {isSelected && <span className="text-[10px]">✓</span>}
                    <span>{f.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 직접 층수 입력 (쉼표로 복수 입력도 가능) */}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[11px] font-bold text-slate-600 shrink-0">직접 입력:</span>
              <input
                type="text"
                value={customFloorInput}
                onChange={(e) => setCustomFloorInput(e.target.value)}
                placeholder="예: 7층, 옥탑, 반지하 (쉼표로 복수 입력 가능)"
                className={`flex-1 px-2.5 py-1 bg-white border rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 shadow-2xs ${
                  customFloorInput.trim() ? 'border-indigo-500 ring-1 ring-indigo-400' : 'border-slate-300'
                }`}
              />
            </div>
          </div>

        </div>

        {/* 행 2: [금액 범위] | [면적 (평수↔㎡ 자동연산 & 전용/공급/대지/건축)] | [선호방향] | [필수옵션] */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          
          {/* (4) 금액 범위: 매매/전세일 경우 매매가 범위, 월세일 경우 보증금/월세 범위 */}
          <div className="md:col-span-4 bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                {isRentRangeActive && !isPriceRangeActive
                  ? '보증금 / 월세 범위 (만원)'
                  : isRentRangeActive && isPriceRangeActive
                    ? '매매가·전세금 / 보증금·월세 범위 (만원)'
                    : '금액 / 매매가 범위 (만원)'}
              </span>
              <span className="text-[10px] text-slate-400 font-mono">1억=10,000</span>
            </div>

            {/* 매매 또는 전세 or 전체 */}
            {isPriceRangeActive && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="최소 금액"
                  className="w-24 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                />
                <span className="text-slate-400">~</span>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="최대 금액"
                  className="w-24 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                />
                <span className="text-slate-500 font-medium text-[11px]">만원</span>

                {/* 퀵 칩 */}
                <div className="flex items-center gap-1 mt-1 flex-wrap">
                  {[
                    { label: '~3억', min: '', max: '30000' },
                    { label: '3억~6억', min: '30000', max: '60000' },
                    { label: '6억~10억', min: '60000', max: '100000' },
                    { label: '10억~', min: '100000', max: '' },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setMinPrice(chip.min);
                        setMaxPrice(chip.max);
                      }}
                      className="px-1.5 py-0.5 text-[10px] bg-white hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded border border-slate-200"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 월세인 경우: 보증금 및 월세 범위 */}
            {isRentRangeActive && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-12 text-slate-500 text-[11px] font-bold">보증금:</span>
                  <input
                    type="number"
                    value={minDeposit}
                    onChange={(e) => setMinDeposit(e.target.value)}
                    placeholder="최소"
                    className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                  />
                  <span className="text-slate-400">~</span>
                  <input
                    type="number"
                    value={maxDeposit}
                    onChange={(e) => setMaxDeposit(e.target.value)}
                    placeholder="최대"
                    className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                  />
                  <span className="text-slate-500 text-[11px]">만</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-12 text-slate-500 text-[11px] font-bold">월세:</span>
                  <input
                    type="number"
                    value={minMonthlyRent}
                    onChange={(e) => setMinMonthlyRent(e.target.value)}
                    placeholder="최소"
                    className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                  />
                  <span className="text-slate-400">~</span>
                  <input
                    type="number"
                    value={maxMonthlyRent}
                    onChange={(e) => setMaxMonthlyRent(e.target.value)}
                    placeholder="최대"
                    className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                  />
                  <span className="text-slate-500 text-[11px]">만</span>
                </div>
              </div>
            )}
          </div>

          {/* (5) 면적: 평수 ↔ 면적 자동 환산 + [전용면적 공급면적 대지면적 건축면적] 선택 */}
          <div className="md:col-span-5 bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-1">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-indigo-600" />
                면적 조건 (평수 ⇄ ㎡ 자동연동)
              </span>
              
              {/* 면적 종류: 전용면적, 공급면적, 대지면적, 건축면적 */}
              <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 text-[11px]">
                {[
                  { id: 'EXCLUSIVE', label: '전용면적' },
                  { id: 'SUPPLY', label: '공급면적' },
                  { id: 'LAND', label: '대지면적' },
                  { id: 'BUILDING', label: '건축면적' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAreaType(item.id as AreaTargetType)}
                    className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${
                      areaType === item.id
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 평수 / ㎡ 양방향 자동 환산 입력 필드 */}
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                {/* 최소 면적 */}
                <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-300">
                  <span className="text-[11px] font-bold text-slate-500 pl-1">최소:</span>
                  <input
                    type="number"
                    value={minPyeong}
                    onChange={(e) => handleMinPyeongChange(e.target.value)}
                    placeholder="평"
                    className="w-14 px-1 py-0.5 text-xs text-right font-bold text-indigo-900 focus:outline-hidden"
                  />
                  <span className="text-slate-400 text-xs">평</span>
                  <span className="text-slate-300">⇄</span>
                  <input
                    type="number"
                    value={minM2}
                    onChange={(e) => handleMinM2Change(e.target.value)}
                    placeholder="㎡"
                    className="w-16 px-1 py-0.5 text-xs text-right font-bold text-indigo-900 focus:outline-hidden"
                  />
                  <span className="text-slate-400 text-xs pr-1">㎡</span>
                </div>

                <span className="text-slate-400 font-bold">~</span>

                {/* 최대 면적 */}
                <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-300">
                  <span className="text-[11px] font-bold text-slate-500 pl-1">최대:</span>
                  <input
                    type="number"
                    value={maxPyeong}
                    onChange={(e) => handleMaxPyeongChange(e.target.value)}
                    placeholder="평"
                    className="w-14 px-1 py-0.5 text-xs text-right font-bold text-indigo-900 focus:outline-hidden"
                  />
                  <span className="text-slate-400 text-xs">평</span>
                  <span className="text-slate-300">⇄</span>
                  <input
                    type="number"
                    value={maxM2}
                    onChange={(e) => handleMaxM2Change(e.target.value)}
                    placeholder="㎡"
                    className="w-16 px-1 py-0.5 text-xs text-right font-bold text-indigo-900 focus:outline-hidden"
                  />
                  <span className="text-slate-400 text-xs pr-1">㎡</span>
                </div>
              </div>

              {/* 퀵 평수 칩 */}
              <div className="flex items-center gap-1 flex-wrap text-[10px]">
                {[
                  { label: '~10평(33㎡)', min: '', max: '10' },
                  { label: '10~20평', min: '10', max: '20' },
                  { label: '20~30평', min: '20', max: '30' },
                  { label: '30~40평(84㎡대)', min: '30', max: '40' },
                  { label: '40평~(132㎡~)', min: '40', max: '' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      handleMinPyeongChange(chip.min);
                      handleMaxPyeongChange(chip.max);
                    }}
                    className="px-1.5 py-0.5 bg-white hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 rounded border border-slate-200 font-medium"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* (6) 선호방향 & (7) 필수옵션 (주차가능, 엘리베이터, 풀옵션) */}
          <div className="md:col-span-3 bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-2">
            
            {/* 선호방향 */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-extrabold text-slate-800 flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-emerald-600" />
                  선호방향
                </span>
              </div>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-slate-800 focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">방향 전체 (무관)</option>
                {DIRECTION_OPTIONS.map((d) => (
                  <option key={d} value={d}>🧭 {d}</option>
                ))}
              </select>
            </div>

            {/* 필수옵션: 주차가능 / 엘리베이터 / 풀옵션 */}
            <div className="pt-1 border-t border-slate-200/80">
              <span className="font-extrabold text-slate-800 block mb-1 text-[11px]">
                필수옵션
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setHasParking(!hasParking)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                    hasParking
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {hasParking ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3 text-slate-400" />}
                  <span>주차가능</span>
                </button>

                <button
                  type="button"
                  onClick={() => setHasElevator(!hasElevator)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                    hasElevator
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {hasElevator ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3 text-slate-400" />}
                  <span>엘리베이터</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsFullOption(!isFullOption)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                    isFullOption
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {isFullOption ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3 text-slate-400" />}
                  <span>풀옵션</span>
                </button>
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};
