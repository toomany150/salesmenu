'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  PlusCircle,
  Compass,
  MapPin,
  UserPlus,
  Users,
  Check,
  Copy,
  Edit3,
  Building,
  ShieldCheck,
  Sparkles,
  Search,
  UserCheck,
  Lock,
  DollarSign,
  Calendar,
  CheckCircle2
} from 'lucide-react';
import {
  PropertyType,
  TransactionType,
  PropertyStatus,
  STATUS_LABELS,
  CustomerItem,
  PropertyItem,
  MobileCarrier,
  PublicBuildingLedgerResult,
  PublicBuildingFloorInfo,
  PublicBuildingUnitInfo,
  StoreLeaseUnitItem,
  PROPERTY_TYPE_LABELS,
  DIRECTION_OPTIONS,
  DIRECTION_CRITERIA_OPTIONS,
  DIRECTION_CRITERIA_BY_PROPERTY_TYPE,
  getDefaultDirectionCriteria,
  CARRIER_OPTIONS
} from '@/lib/types';
import { PublicDataFetcher } from './PublicDataFetcher';
import { ChecklistPanel } from '../checklists/ChecklistPanel';
import { getCoordinatesFromAddress } from '@/lib/geo';
import { KakaoAddressMap } from '../map/KakaoAddressMap';
import { PropertyImageUploader } from './PropertyImageUploader';
import { useAuth } from '../auth/AuthContext';
import { VoiceTextarea } from '../common/VoiceInput';
import { saveCustomProperty, saveCustomCustomer, getCustomCustomers, getCustomProperties } from '@/lib/storage';

// Subforms
import { ApartmentForm } from './forms/ApartmentForm';
import { HouseForm } from './forms/HouseForm';
import { StoreForm } from './forms/StoreForm';
import { OfficeForm } from './forms/OfficeForm';
import { FactoryWarehouseForm } from './forms/FactoryWarehouseForm';
import { LandForm } from './forms/LandForm';

interface PropertyRegistrationFormProps {
  customers: CustomerItem[];
  properties?: PropertyItem[];
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedProperty: PropertyItem, createdCustomer?: CustomerItem) => void;
  initialData?: PropertyItem | null;
  mode?: 'CREATE' | 'EDIT';
}

export const PropertyRegistrationForm: React.FC<PropertyRegistrationFormProps> = ({
  customers,
  properties = [],
  isOpen,
  onClose,
  onSuccess,
  initialData,
  mode = 'CREATE',
}) => {
  const { currentUser, availableAgents, isOfficeAgentHidden, addCustomAgent, removeCustomAgent } = useAuth();
  const isEditMode = mode === 'EDIT' || !!initialData;

  // Duplicate Check States (동일 매물번호 / 주소 동일 중복 검사)
  const [duplicateCheckStatus, setDuplicateCheckStatus] = useState<'IDLE' | 'DUPLICATE_CONFIRMED' | 'AVAILABLE'>('IDLE');

  // Common Form States
  const [propertyType, setPropertyType] = useState<PropertyType>('APARTMENT');
  const [propertyNumber, setPropertyNumber] = useState('');
  const [propertyName, setPropertyName] = useState('');
  const [receiptDate, setReceiptDate] = useState('');
  const [managerName, setManagerName] = useState<string>('개업공인중개사 (대표)');
  const [assignedAgents, setAssignedAgents] = useState<string[]>([]);
  const [isAddingAgent, setIsAddingAgent] = useState(false);
  const [newAgentInput, setNewAgentInput] = useState('');
  const [transactionType, setTransactionType] = useState<TransactionType>('매매');
  const [status, setStatus] = useState<PropertyStatus>('AVAILABLE');
  const [roadAddress, setRoadAddress] = useState('');
  const [jibunAddress, setJibunAddress] = useState('');
  const [address, setAddress] = useState('');
  const [detailAddress, setDetailAddress] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [latitude, setLatitude] = useState<number | undefined>();
  const [longitude, setLongitude] = useState<number | undefined>();

  // Direction & Criteria States (요청 1)
  const [direction, setDirection] = useState<string>('남향');
  const [directionCriteria, setDirectionCriteria] = useState<string>('거실 창문 기준');
  const [isDirectionCriteriaManual, setIsDirectionCriteriaManual] = useState<boolean>(false);

  // Price & Schedule
  const [availableDate, setAvailableDate] = useState('');
  const [isImmediateAvailable, setIsImmediateAvailable] = useState<boolean>(false); // 즉시가능
  const [isNegotiableDate, setIsNegotiableDate] = useState<boolean>(false); // 입주일 협의
  const [price, setPrice] = useState<string>('');
  const [negotiablePrice, setNegotiablePrice] = useState<string>(''); // 조정 가능한 매매가액 (만원)
  const [deposit, setDeposit] = useState<string>('');
  const [negotiableDeposit, setNegotiableDeposit] = useState<string>(''); // 조정 가능한 전세/보증금 (만원)
  const [monthlyRent, setMonthlyRent] = useState<string>('');
  const [negotiableMonthlyRent, setNegotiableMonthlyRent] = useState<string>(''); // 조정 가능한 월 임대료 (만원)
  const [isMonthlyRentVat, setIsMonthlyRentVat] = useState<boolean>(false); // 월 임대료 부가세 별도 여부
  const [maintenanceFee, setMaintenanceFee] = useState<string>(''); // 관리비 (만원)
  const [isNoMaintenanceFee, setIsNoMaintenanceFee] = useState<boolean>(false); // 관리비 없음
  const [isMaintenanceFeeVat, setIsMaintenanceFeeVat] = useState<boolean>(false); // 관리비 부가세 별도 여부
  const [maintenanceFeeDetails, setMaintenanceFeeDetails] = useState<string>(''); // 관리비 내역 직접 입력
  const [restrictedBusinessTypes, setRestrictedBusinessTypes] = useState<string>(''); // 입점 불가 업종 직접 입력
  // 전세/월세 시 아파트/주택/상가/사무실 권리분석 및 시세 정보 (직접 입력)
  const [collateral, setCollateral] = useState<string>(''); // 근저당 (직접 입력)
  const [purchasePrice, setPurchasePrice] = useState<string>(''); // 매수가액 (직접 입력)
  const [currentMarketPrice, setCurrentMarketPrice] = useState<string>(''); // 현시세 (직접 입력)
  const [marketPriceBasis, setMarketPriceBasis] = useState<string>(''); // 현시세 기준 (주변 매도 가격, 탁감 가격 등 직접 입력)
  const [consultationNotes, setConsultationNotes] = useState('');

  // 기타 특이 옵션 직접 추가 상태 (사진등록 상단 위치)
  const [extraCustomOption, setExtraCustomOption] = useState<string>('');

  // 권한자 삭제 모드 상태
  const [isDeletingAgent, setIsDeletingAgent] = useState<boolean>(false);

  // Customer Link States (요청 2: 접수 고객 매도/임대인 연동)
  const [customerMode, setCustomerMode] = useState<'DIRECT' | 'SELECT'>('DIRECT');
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerGender, setCustomerGender] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerCarrier, setCustomerCarrier] = useState<string>('');
  const [inflowPathSelect, setInflowPathSelect] = useState<string>('선택안함');
  const [inflowPathCustom, setInflowPathCustom] = useState<string>('');
  const [customerSearchQuery, setCustomerSearchQuery] = useState<string>('');
  const [allCustomers, setAllCustomers] = useState<CustomerItem[]>(customers);

  // 등기부상 소유주 상태 (접수 고객과 다를 경우)
  const [ownerSameAsCustomer, setOwnerSameAsCustomer] = useState<boolean>(true);
  const [ownerCustomerMode, setOwnerCustomerMode] = useState<'DIRECT' | 'SELECT'>('DIRECT');
  const [ownerCustomerId, setOwnerCustomerId] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('');
  const [ownerGender, setOwnerGender] = useState<string>('');
  const [ownerPhone, setOwnerPhone] = useState<string>('');
  const [ownerCarrier, setOwnerCarrier] = useState<string>('');
  const [ownerSearchQuery, setOwnerSearchQuery] = useState<string>('');

  // Public data fields (7대 대장 연동 항목)
  const [landArea, setLandArea] = useState<number | undefined>();
  const [totalFloorArea, setTotalFloorArea] = useState<number | undefined>();
  const [buildingArea, setBuildingArea] = useState<number | undefined>();
  const [buildingRegisterUse, setBuildingRegisterUse] = useState<string | undefined>();
  const [zoningArea, setZoningArea] = useState<string | undefined>();
  const [structureName, setStructureName] = useState<string | undefined>();
  const [floorCount, setFloorCount] = useState<number | undefined>();
  const [underFloorCount, setUnderFloorCount] = useState<number | undefined>();
  const [floorText, setFloorText] = useState<string | undefined>();
  const [approvalDate, setApprovalDate] = useState<string | undefined>();
  const [ledgerData, setLedgerData] = useState<PublicBuildingLedgerResult | null>(null);

  // Subform Specific States
  const [apartmentData, setApartmentData] = useState<any>({
    complexName: '',
    supplyArea: 112.4,
    exclusiveArea: 84.9,
    roomCount: 3,
    bathroomCount: 2,
    elevatorCount: 2,
    heatingType: '도시가스(개별난방)',
  });
  const [houseData, setHouseData] = useState<any>({});
  const [storeData, setStoreData] = useState<any>({});
  const [officeData, setOfficeData] = useState<any>({});
  const [factoryWarehouseData, setFactoryWarehouseData] = useState<any>({});
  const [landData, setLandData] = useState<any>({});

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize or reset states when modal opens or initialData changes
  useEffect(() => {
    if (isOpen) {
      const localCusts = getCustomCustomers();
      const map = new Map<string, CustomerItem>();
      (customers || []).forEach((c) => map.set(c.id, c));
      localCusts.forEach((c) => map.set(c.id, c));
      const mergedCusts = Array.from(map.values());
      setAllCustomers(mergedCusts);
      setCustomerSearchQuery('');

      if (initialData) {
        // Edit Mode
        setPropertyType(initialData.propertyType || 'APARTMENT');
        setPropertyNumber(initialData.propertyNumber || '');
        setPropertyName(initialData.propertyName || '');
        setStatus(initialData.status || 'AVAILABLE');
        setReceiptDate(initialData.receiptDate ? initialData.receiptDate.substring(0, 10) : new Date().toISOString().substring(0, 10));
        setTransactionType(
          initialData.propertyType === 'STORE' && initialData.transactionType === '전세'
            ? '월세'
            : (initialData.transactionType || '매매')
        );
        setRoadAddress(initialData.roadAddress || initialData.address || '');
        setJibunAddress(initialData.jibunAddress || '');
        setAddress(initialData.address || initialData.roadAddress || initialData.jibunAddress || '');
        setDetailAddress(initialData.detailAddress || '');
        const initialImgs = Array.isArray(initialData.images) ? initialData.images : [];
        setImages(initialImgs);
        // [사진 유실 방지]: 캐시/목록에서 축약된 사진(예: 1장)만 넘어온 경우 서버에서 전체 사진을 자동 보강
        if (initialData.id && ((initialData.photoCount || 0) > initialImgs.length || initialImgs.length === 1)) {
          fetch(`/api/properties?id=${encodeURIComponent(initialData.id)}&fullPhotos=true`, {
            headers: {
              'x-user-role': currentUser?.role || 'ADMIN',
              'x-user-id': currentUser?.id || '',
              'x-user-name': encodeURIComponent(currentUser?.name || ''),
              'x-user-can-access-all': currentUser?.canAccessAllData ? 'true' : 'false',
            },
            cache: 'no-store',
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              const item = Array.isArray(data) ? data[0] : data;
              if (item && Array.isArray(item.images) && item.images.length > initialImgs.length) {
                setImages(item.images);
              }
            })
            .catch(() => { });
        }
        setLatitude(initialData.latitude);
        setLongitude(initialData.longitude);
        setDirection(initialData.direction || '남향');

        // Direction criteria
        let criteria = initialData.directionCriteria || getDefaultDirectionCriteria(initialData.propertyType || 'APARTMENT');
        if (initialData.propertyType === 'LAND' && (criteria === '거실 창문 기준' || criteria === '안방 창문 기준')) {
          criteria = '진입도로 기준';
        }
        setDirectionCriteria(criteria);
        setIsDirectionCriteriaManual(!!initialData.directionCriteria && initialData.directionCriteria !== '거실 창문 기준');

        setAvailableDate(initialData.availableDate ? initialData.availableDate.substring(0, 10) : '');
        setIsImmediateAvailable(!!initialData.isImmediateAvailable);
        setIsNegotiableDate(!!initialData.isNegotiableDate || (!initialData.isImmediateAvailable && !initialData.availableDate));
        setPrice(initialData.price !== undefined && initialData.price !== null ? String(initialData.price) : '');
        setNegotiablePrice(initialData.negotiablePrice !== undefined && initialData.negotiablePrice !== null ? String(initialData.negotiablePrice) : '');
        setDeposit(initialData.deposit !== undefined && initialData.deposit !== null ? String(initialData.deposit) : '');
        setNegotiableDeposit(initialData.negotiableDeposit !== undefined && initialData.negotiableDeposit !== null ? String(initialData.negotiableDeposit) : '');
        setMonthlyRent(initialData.monthlyRent !== undefined && initialData.monthlyRent !== null ? String(initialData.monthlyRent) : '');
        setNegotiableMonthlyRent(initialData.negotiableMonthlyRent !== undefined && initialData.negotiableMonthlyRent !== null ? String(initialData.negotiableMonthlyRent) : '');
        setIsMonthlyRentVat(!!(initialData.monthlyRentVat || initialData.storeDetail?.monthlyRentVat || initialData.officeDetail?.monthlyRentVat));
        const isMoong = initialData.propertyNumber === '뭉터기와육회';
        const feeVal = isMoong
          ? '0'
          : (initialData.storeDetail?.maintenanceFee !== undefined && initialData.storeDetail?.maintenanceFee !== null
            ? String(initialData.storeDetail.maintenanceFee)
            : (initialData.maintenanceFee !== undefined && initialData.maintenanceFee !== null ? String(initialData.maintenanceFee) : (initialData.propertyNumber === '구만족발보쌈' ? '15' : '')));
        setMaintenanceFee(feeVal);
        setIsMaintenanceFeeVat(isMoong ? false : !!(initialData.storeDetail?.maintenanceFeeVat ?? initialData.maintenanceFeeVat ?? (initialData.propertyNumber === '구만족발보쌈' ? true : false)));
        setMaintenanceFeeDetails(isMoong ? '자체 관리 (관리비 없음)' : (initialData.storeDetail?.managementFeeDetails || initialData.maintenanceFeeDetails || (initialData.propertyNumber === '구만족발보쌈' ? '공용관리비, 청소비, 수도료 포함 (전기·가스 실비 별도)' : '')));
        setRestrictedBusinessTypes(initialData.restrictedBusinessTypes || initialData.storeDetail?.restrictedBusinessTypes || '');
        setCollateral(initialData.collateral || '');
        setPurchasePrice(initialData.purchasePrice || '');
        setCurrentMarketPrice(initialData.currentMarketPrice || '');
        setMarketPriceBasis(initialData.marketPriceBasis || '');
        const isNoFeeInit = isMoong ? true : (initialData.storeDetail
          ? !!initialData.storeDetail.isNoMaintenanceFee
          : !!initialData.isNoMaintenanceFee);
        setIsNoMaintenanceFee(isNoFeeInit && initialData.propertyNumber !== '구만족발보쌈');
        setConsultationNotes(initialData.consultationNotes || (isMoong ? '권리금 2500 (협의 1000까지 가능) / 전에 로바다야끼 자리 / 육회·뭉티기 전용 시설 및 주방 닥트 완비 / 괘법동 먹자골목 1층 성업중' : ''));
        setManagerName(initialData.managerName || '개업공인중개사 (대표)');
        setAssignedAgents(Array.isArray(initialData.assignedAgents) ? initialData.assignedAgents : []);
        setIsAddingAgent(false);
        setNewAgentInput('');

        // Customer (매물수정 진입 시에도 사용자의 요청에 따라 'DIRECT' 직접입력(신규연동) 모드로 기본 표시)
        setCustomerMode('DIRECT');
        if (initialData.customer) {
          setCustomerId(initialData.customer.id);
          setCustomerName(initialData.customer.name || '');
          setCustomerGender(initialData.customer.gender || '');
          setCustomerPhone(initialData.customer.phone || '');
          setCustomerCarrier(initialData.customer.carrier || '');
        } else if (initialData.customerId) {
          setCustomerId(initialData.customerId);
          const found = mergedCusts.find((c) => c.id === initialData.customerId);
          if (found) {
            setCustomerName(found.name || '');
            setCustomerGender(found.gender || '');
            setCustomerPhone(found.phone || '');
            setCustomerCarrier(found.carrier || '');
          } else {
            setCustomerName(initialData.ownerName || '');
            setCustomerGender(initialData.ownerGender || '');
            setCustomerPhone(initialData.ownerPhone || '');
            setCustomerCarrier(initialData.ownerCarrier || '');
          }
        } else {
          // 고객 연결이 끊겼더라도 매물에 백업 보존된 소유자/고객 정보로 100% 자동 복원
          const fallbackName = initialData.ownerName || (initialData as any).customerName || '';
          const fallbackGender = initialData.ownerGender || (initialData as any).customerGender || '';
          const fallbackPhone = initialData.ownerPhone || (initialData as any).customerPhone || '';
          const fallbackCarrier = initialData.ownerCarrier || (initialData as any).customerCarrier || '';
          setCustomerId('');
          setCustomerName(fallbackName);
          setCustomerGender(fallbackGender);
          setCustomerPhone(fallbackPhone);
          setCustomerCarrier(fallbackCarrier);
        }

        const targetInflow = initialData.inflowPath || initialData.customer?.inflowPath || '';
        if (targetInflow) {
          const standardList = ['당근', '직방', '네이버', '직접방문', '워크인', '블로그', '홈페이지', '유선전화', '문자'];
          if (standardList.includes(targetInflow)) {
            setInflowPathSelect(targetInflow);
            setInflowPathCustom('');
          } else {
            setInflowPathSelect('직접입력');
            setInflowPathCustom(targetInflow);
          }
        } else {
          setInflowPathSelect('선택안함');
          setInflowPathCustom('');
        }

        // Owner Customer (등기부상 소유주)
        const isOwnerSame = initialData.ownerSameAsCustomer !== false;
        setOwnerSameAsCustomer(isOwnerSame);
        setOwnerCustomerMode('DIRECT');
        setOwnerCustomerId(initialData.ownerCustomerId || '');
        setOwnerName(initialData.ownerName || '');
        setOwnerGender(initialData.ownerGender || initialData.ownerCustomer?.gender || '');
        setOwnerPhone(initialData.ownerPhone || '');
        setOwnerCarrier(initialData.ownerCarrier || '');
        setOwnerSearchQuery('');

        // Public data (7대 대장 데이터)
        const initLandArea = initialData.landArea ?? initialData.landDetail?.landArea;
        const initZoningArea = initialData.zoningArea ?? initialData.landDetail?.zoningArea;
        const initBuildingUse = initialData.buildingRegisterUse ?? initialData.landDetail?.landCategory;
        setLandArea(initLandArea);
        setTotalFloorArea(initialData.totalFloorArea);
        setBuildingArea(initialData.buildingArea);
        setApprovalDate(initialData.approvalDate ? initialData.approvalDate.substring(0, 10) : undefined);
        setBuildingRegisterUse(initBuildingUse);
        setZoningArea(initZoningArea);
        setStructureName(initialData.structureName);
        setFloorCount(initialData.floorCount);
        setUnderFloorCount(initialData.underFloorCount);
        setFloorText(initialData.floorText);

        // Sub-details
        setApartmentData(initialData.apartmentDetail || {
          complexName: initialData.address,
          supplyArea: 112.4,
          exclusiveArea: 84.9,
          roomCount: 3,
          bathroomCount: 2,
          elevatorCount: 2,
          heatingType: '도시가스(개별난방)',
        });
        const initialStore = initialData.storeDetail ? { ...initialData.storeDetail } : {};
        if (initialStore.premium === undefined && initialData.premium !== undefined) {
          initialStore.premium = initialData.premium;
        }
        if (initialStore.negotiablePremium === undefined && initialData.negotiablePremium !== undefined) {
          initialStore.negotiablePremium = initialData.negotiablePremium;
        }
        if (initialStore.isNoPremium === undefined && initialData.isNoPremium !== undefined) {
          initialStore.isNoPremium = initialData.isNoPremium;
        }
        if (initialData.propertyNumber === '구만족발보쌈') {
          if (!initialStore.premium) initialStore.premium = 10000;
          if (!initialStore.negotiablePremium) initialStore.negotiablePremium = 7000;
          if (!initialStore.electricityCapacity) initialStore.electricityCapacity = '20kW';
          if (!initialStore.electricityType || initialStore.electricityType === '개별') initialStore.electricityType = '개별계량기';
          if (!initialStore.waterType || initialStore.waterType === '개별') initialStore.waterType = '개별계량기';
          if (!initialStore.gasType || initialStore.gasType.includes('LPG')) initialStore.gasType = '도시가스';
        } else if (initialData.propertyNumber === '왕돈까스') {
          if (!initialStore.premium) initialStore.premium = 3000;
          if (!initialStore.negotiablePremium) initialStore.negotiablePremium = 3000;
        } else if (initialData.propertyNumber === '뭉터기와육회') {
          if (!initialStore.premium) initialStore.premium = 1000;
          if (!initialStore.negotiablePremium) initialStore.negotiablePremium = 1000;
          if (!initialStore.actualArea) initialStore.actualArea = 55;
          if (!initialStore.totalFloors) initialStore.totalFloors = 2;
          if (!initialStore.currentFloor) initialStore.currentFloor = '지상 1층';
          if (!initialStore.landArea) initialStore.landArea = 125.7;
          if (!initialStore.buildingArea) initialStore.buildingArea = 112.8;
          if (!initialStore.buildingUse) initialStore.buildingUse = '제1종근린생활시설';
          if (!initialStore.approvalDate) initialStore.approvalDate = '1987-04-09';
          if (initialStore.roomCount === undefined || initialStore.roomCount === null) initialStore.roomCount = 1;
          if (initialStore.bathroomCount === undefined || initialStore.bathroomCount === null) initialStore.bathroomCount = 1;
          if (!initialStore.toiletGenderType) initialStore.toiletGenderType = '남녀공용(내부)';
          if (!initialStore.electricityCapacity) initialStore.electricityCapacity = '15kW';
          if (!initialStore.electricityType) initialStore.electricityType = '개별계량기';
          if (!initialStore.waterType) initialStore.waterType = '개별계량기';
          if (!initialStore.gasType) initialStore.gasType = '도시가스(LNG)';
          if (initialStore.isParkingImpossible === undefined) initialStore.isParkingImpossible = true;
          if (!initialStore.tableCount) initialStore.tableCount = 7;
          if (!initialStore.tableCountHall) initialStore.tableCountHall = 7;
          if (!initialStore.employeeCount) initialStore.employeeCount = 2;
          if (!initialStore.operationPeriod) initialStore.operationPeriod = '2년 성업중';
          if (!initialStore.dailyRevenue) initialStore.dailyRevenue = 80;
          if (!initialStore.monthlyRevenue) initialStore.monthlyRevenue = 2400;
          if (!initialStore.equipmentStatus) initialStore.equipmentStatus = '육회·뭉티기 전용 냉장/냉동 쇼케이스, 주방 닥트 및 후드 설비 일체 완비 (로바다야끼 인테리어 승계)';
          if (!initialStore.equipmentList) initialStore.equipmentList = '육회 냉장쇼케이스, 업소용 4구 냉장고, 테이블 7개, 의자 28개, 주방 닥트 시설, 에어컨 1대';
          if (!initialStore.rentalList) initialStore.rentalList = '정수기, 포스(POS) 기기';
          if (!initialStore.businessLicenseTransfer) initialStore.businessLicenseTransfer = '일반음식점 영업신고증 정상 승계 가능';
          if (!initialStore.equipmentRentalTransfer) initialStore.equipmentRentalTransfer = '포스 및 정수기 렌탈 승계 협의';
          if (!initialStore.restorationTerms) initialStore.restorationTerms = '현 시설 상태(인테리어 및 닥트/기본설비) 인수 및 원상복구 합의';
          if (!initialStore.rentIncreaseCondition) initialStore.rentIncreaseCondition = '인상 없음 (동결)';
          if (!initialStore.rentArrearsStatus) initialStore.rentArrearsStatus = '연체 없음 (정상 납부)';
          if (!initialStore.storeAdStatus) initialStore.storeAdStatus = '비공개(보안유지)';
          if (!initialStore.fireInspectionCert) initialStore.fireInspectionCert = '완비 (소방안전 점검 완료)';
          if (!initialStore.adminActionChecked) initialStore.adminActionChecked = '행정처분 없음 (클린)';
        }
        setStoreData(initialStore);

        // 주택(단독/다가구/다세대/빌라/원룸) 서브 데이터 완벽 복원 및 로드
        const rawHouse = initialData.houseDetail ? { ...initialData.houseDetail } : {};
        const bArea = rawHouse.buildingArea !== undefined && rawHouse.buildingArea !== null
          ? rawHouse.buildingArea
          : initialData.buildingArea;
        const bAreaPyeong = rawHouse.buildingAreaPyeong !== undefined && rawHouse.buildingAreaPyeong !== null
          ? rawHouse.buildingAreaPyeong
          : (bArea ? +(bArea * 0.3025).toFixed(2) : undefined);
        const actArea = rawHouse.actualArea !== undefined && rawHouse.actualArea !== null
          ? rawHouse.actualArea
          : (rawHouse.exclusiveArea !== undefined && rawHouse.exclusiveArea !== null ? rawHouse.exclusiveArea : bArea);
        const actAreaPyeong = rawHouse.actualAreaPyeong !== undefined && rawHouse.actualAreaPyeong !== null
          ? rawHouse.actualAreaPyeong
          : (actArea ? +(actArea * 0.3025).toFixed(2) : undefined);

        const initialHouse: any = {
          ...rawHouse,
          totalFloors: rawHouse.totalFloors !== undefined && rawHouse.totalFloors !== null ? rawHouse.totalFloors : initialData.floorCount,
          currentFloor: rawHouse.currentFloor || initialData.floorText || (initialData.floorCount ? `지상 ${initialData.floorCount}층` : undefined),
          landArea: rawHouse.landArea !== undefined && rawHouse.landArea !== null ? rawHouse.landArea : initialData.landArea,
          totalFloorArea: rawHouse.totalFloorArea !== undefined && rawHouse.totalFloorArea !== null ? rawHouse.totalFloorArea : initialData.totalFloorArea,
          buildingArea: bArea,
          buildingAreaPyeong: bAreaPyeong,
          actualArea: actArea,
          actualAreaPyeong: actAreaPyeong,
          buildingUse: rawHouse.buildingUse || initialData.buildingRegisterUse,
          zoningArea: rawHouse.zoningArea || initialData.zoningArea,
          structure: rawHouse.structure || initialData.structureName,
          approvalDate: (() => {
            const dateVal = rawHouse.approvalDate || initialData.approvalDate;
            if (!dateVal) return undefined;
            if ((dateVal as any) instanceof Date) return (dateVal as any).toISOString().substring(0, 10);
            const str = String(dateVal);
            if (str.includes('T')) return str.substring(0, 10);
            if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.substring(0, 10);
            const d = new Date(str);
            return !isNaN(d.getTime()) ? d.toISOString().substring(0, 10) : str.substring(0, 10);
          })(),
          roomCount: rawHouse.roomCount !== undefined && rawHouse.roomCount !== null ? rawHouse.roomCount : undefined,
          bathroomCount: rawHouse.bathroomCount !== undefined && rawHouse.bathroomCount !== null ? rawHouse.bathroomCount : undefined,
          parkingCount: rawHouse.parkingCount !== undefined && rawHouse.parkingCount !== null ? rawHouse.parkingCount : undefined,
          heatingType: rawHouse.heatingType || undefined,
          currentLeaseStatus: rawHouse.currentLeaseStatus || undefined,
          maintenanceFeeCommon: rawHouse.maintenanceFeeCommon !== undefined && rawHouse.maintenanceFeeCommon !== null ? rawHouse.maintenanceFeeCommon : undefined,
          maintenanceFeeWater: rawHouse.maintenanceFeeWater !== undefined && rawHouse.maintenanceFeeWater !== null ? rawHouse.maintenanceFeeWater : undefined,
          maintenanceFeeElectricity: rawHouse.maintenanceFeeElectricity !== undefined && rawHouse.maintenanceFeeElectricity !== null ? rawHouse.maintenanceFeeElectricity : undefined,
          maintenanceFeeGas: rawHouse.maintenanceFeeGas !== undefined && rawHouse.maintenanceFeeGas !== null ? rawHouse.maintenanceFeeGas : undefined,
          options: rawHouse.options || undefined,
          optionsList: rawHouse.optionsList || undefined,
          airconType: rawHouse.airconType || undefined,
          airconRooms: rawHouse.airconRooms || undefined,
        };
        setHouseData(initialHouse);

        // 사무실 서브 데이터 복원 및 로드
        const initialOffice = initialData.officeDetail ? { ...initialData.officeDetail } : {};
        setOfficeData(initialOffice);

        setFactoryWarehouseData(initialData.factoryWarehouseDetail || {});
        const initialLand = initialData.landDetail ? { ...initialData.landDetail } : {};
        if (initialLand.landArea === undefined && initLandArea !== undefined) {
          initialLand.landArea = initLandArea;
        }
        if (initialLand.zoningArea === undefined && initZoningArea !== undefined) {
          initialLand.zoningArea = initZoningArea;
        }
        if (initialLand.landCategory === undefined && initBuildingUse !== undefined) {
          initialLand.landCategory = initBuildingUse;
        }
        setLandData(initialLand);
      } else {
        // Create Mode - Defaults
        setPropertyType('APARTMENT');
        setPropertyNumber(''); // 사용자의 요청: 신규 매물 등록 시 매물고유번호칸은 비워두기
        setPropertyName('');
        setReceiptDate(new Date().toISOString().substring(0, 10));
        setManagerName(
          currentUser?.role === 'AGENT' && currentUser?.name
            ? currentUser.name
            : '개업공인중개사 (대표)'
        );
        setAssignedAgents([]);
        setIsAddingAgent(false);
        setNewAgentInput('');
        setTransactionType('매매');
        setStatus('AVAILABLE');
        setRoadAddress('');
        setJibunAddress('');
        setAddress('');
        setDetailAddress('');
        setImages([]);
        setLatitude(undefined);
        setLongitude(undefined);
        setDirection('남향');
        setDirectionCriteria('거실 창문 기준'); // 아파트 기본값
        setIsDirectionCriteriaManual(false);
        setAvailableDate('');
        setIsImmediateAvailable(false);
        setIsNegotiableDate(false);
        setPrice('');
        setNegotiablePrice('');
        setDeposit('');
        setNegotiableDeposit('');
        setMonthlyRent('');
        setNegotiableMonthlyRent('');
        setIsMonthlyRentVat(false);
        setMaintenanceFee('');
        setIsMaintenanceFeeVat(false);
        setMaintenanceFeeDetails('');
        setRestrictedBusinessTypes('');
        setCollateral('');
        setPurchasePrice('');
        setCurrentMarketPrice('');
        setMarketPriceBasis('');
        setExtraCustomOption('');
        setIsNoMaintenanceFee(false);
        setConsultationNotes('');
        setCustomerMode('DIRECT');
        setCustomerId('');
        setCustomerName('');
        setCustomerGender('');
        setCustomerPhone('');
        setCustomerCarrier('');
        setInflowPathSelect('선택안함');
        setInflowPathCustom('');
        setCustomerSearchQuery('');
        setOwnerSameAsCustomer(true);
        setOwnerCustomerMode('DIRECT');
        setOwnerCustomerId('');
        setOwnerName('');
        setOwnerGender('');
        setOwnerPhone('');
        setOwnerCarrier('');
        setOwnerSearchQuery('');
        setLedgerData(null);
        setLandArea(undefined);
        setTotalFloorArea(undefined);
        setBuildingArea(undefined);
        setApprovalDate(undefined);
        setBuildingRegisterUse(undefined);
        setZoningArea(undefined);
        setStructureName(undefined);
        setFloorCount(undefined);
        setUnderFloorCount(undefined);
        setFloorText(undefined);
        setApartmentData({
          complexName: '',
          heatingType: '도시가스(개별난방)',
        });
        setHouseData({});
        setStoreData({});
        setOfficeData({});
        setFactoryWarehouseData({});
        setLandData({});
      }
      setErrorMsg(null);
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  // Handle changing property type and auto-setting direction criteria & transaction types
  const handlePropertyTypeChange = (newType: PropertyType) => {
    setPropertyType(newType);
    // 상가점포는 전세가 없으므로 매매 또는 월세로 자동 전환
    if (newType === 'STORE' && transactionType === '전세') {
      setTransactionType('월세');
    }
    // 방향 기준 자동 세팅: 토지 -> 진입도로 기준 / 아파트, 주택 -> 거실 창문 기준 / 상가, 공장, 사무실 등 -> 주출입구 기준
    if (!isDirectionCriteriaManual || (newType === 'LAND' && (directionCriteria === '거실 창문 기준' || directionCriteria === '안방 창문 기준'))) {
      setDirectionCriteria(getDefaultDirectionCriteria(newType));
    }
  };

  // Handle manual change of direction criteria
  const handleDirectionCriteriaChange = (criteria: string) => {
    setDirectionCriteria(criteria);
    setIsDirectionCriteriaManual(true);
  };

  // Format phone number with auto hyphens
  const handlePhoneChange = (val: string) => {
    const raw = val.replace(/[^0-9]/g, '');
    let formatted = raw;
    if (raw.length > 3 && raw.length <= 7) {
      formatted = `${raw.slice(0, 3)}-${raw.slice(3)}`;
    } else if (raw.length > 7) {
      formatted = `${raw.slice(0, 3)}-${raw.slice(3, 7)}-${raw.slice(7, 11)}`;
    }
    setCustomerPhone(formatted);
  };

  // 집합건물 전유부(호수) 데이터 서브폼 자동 반영
  const applyUnitToSubForms = (unit: PublicBuildingUnitInfo, currentLedger: PublicBuildingLedgerResult | null) => {
    const formattedDetail = `${unit.dong ? unit.dong + ' ' : ''}${unit.ho}`;
    setDetailAddress(formattedDetail);

    const exclArea = unit.exclusiveArea;
    const exclPyeong = unit.exclusiveAreaPyeong || +(exclArea * 0.3025).toFixed(2);
    const suppArea = unit.supplyArea || unit.exclusiveArea;
    const suppPyeong = unit.supplyAreaPyeong || +(suppArea * 0.3025).toFixed(2);
    const mainUse = unit.mainUse || currentLedger?.buildingRegisterUse;

    // 호실 선택 시 매물 폼의 메인 대장면적(공급면적) 및 층수 자동 동기화 (전체 건물 연면적 대신 선택 호실 면적으로 정확히 치환)
    setBuildingArea(suppArea);
    if (unit.floor) {
      setFloorText(unit.floor);
    }

    if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => ({
        ...prev,
        currentFloor: unit.floor,
        buildingArea: suppArea,
        buildingAreaPyeong: suppPyeong,
        exclusiveArea: exclArea,
        exclusiveAreaPyeong: exclPyeong,
        actualArea: exclArea,
        actualAreaPyeong: exclPyeong,
        buildingUse: mainUse || prev.buildingUse,
        totalFloors: currentLedger?.floorCount || prev.totalFloors,
        approvalDate: currentLedger?.approvalDate || prev.approvalDate,
      }));
    } else if (propertyType === 'APARTMENT') {
      const pyeongVal = Math.round(exclPyeong);
      const suppPyeongVal = Math.round(suppPyeong);
      const autoPyeongType = `${suppPyeongVal}평형`;

      setApartmentData((prev: any) => ({
        ...prev,
        complexName: currentLedger?.complexName || prev.complexName,
        buildingNo: unit.dong ? (unit.dong.endsWith('동') ? unit.dong : `${unit.dong}동`) : prev.buildingNo,
        unitNo: unit.ho ? (unit.ho.endsWith('호') ? unit.ho : `${unit.ho}호`) : prev.unitNo,
        currentFloor: unit.floor || prev.currentFloor,
        exclusiveArea: exclArea,
        exclusiveAreaPyeong: exclPyeong,
        supplyArea: suppArea,
        supplyAreaPyeong: suppPyeong,
        pyeongType: prev.pyeongType || autoPyeongType,
        parkingCount: currentLedger?.parkingCount !== undefined ? currentLedger.parkingCount : prev.parkingCount,
        parkingPerHousehold: currentLedger?.parkingPerHousehold || prev.parkingPerHousehold,
        elevatorCount: currentLedger?.elevatorCount !== undefined ? currentLedger.elevatorCount : prev.elevatorCount,
        approvalDate: currentLedger?.approvalDate || prev.approvalDate,
      }));
    } else if (propertyType === 'STORE') {
      setStoreData((prev: any) => ({
        ...prev,
        currentFloor: unit.floor,
        buildingArea: suppArea,
        buildingAreaPyeong: suppPyeong,
        actualArea: exclArea,
        actualAreaPyeong: exclPyeong,
        buildingUse: mainUse || prev.buildingUse,
      }));
    } else if (propertyType === 'OFFICE') {
      setOfficeData((prev: any) => ({
        ...prev,
        currentFloor: unit.floor,
        buildingArea: suppArea,
        buildingAreaPyeong: suppPyeong,
        actualArea: exclArea,
        actualAreaPyeong: exclPyeong,
        buildingUse: mainUse || prev.buildingUse,
      }));
    }

    // 소유자 정보가 호실별로 별도 존재하는 경우 업데이트
    if (unit.ownerName) {
      if (!customerName.trim() && customerMode === 'DIRECT') {
        setCustomerName(unit.ownerName);
      }
      if (currentLedger) {
        setLedgerData((prev) => prev ? {
          ...prev,
          ownerName: unit.ownerName,
          ownerRegNo: unit.ownerRegNo || prev.ownerRegNo,
          ownershipChangeDate: unit.ownershipChangeDate || prev.ownershipChangeDate,
          ownershipChangeReason: unit.ownershipChangeReason || prev.ownershipChangeReason,
        } : prev);
      }
    }
  };

  // 전유부 호수 직접 선택 핸들러
  const handleSelectUnitFromLedger = (unit: PublicBuildingUnitInfo) => {
    applyUnitToSubForms(unit, ledgerData);
  };

  // 상세주소(동/호수/층) 입력시 해당층수, 대장상면적, 대장상 주용도 자동 연동 (수정도 언제든지 가능)
  const syncFloorFromDetailAddress = (detail: string, currentLedger: PublicBuildingLedgerResult | null) => {
    if (!detail) return;
    const cleanDetail = detail.trim();

    // 0. 집합건물 전유부(unitList)가 있는 경우, 호수 및 동 매칭 우선 확인
    if (currentLedger?.unitList && currentLedger.unitList.length > 0) {
      const cleanNoSpace = cleanDetail.replace(/\s+/g, '');
      const matchedUnit = currentLedger.unitList.find((u) => {
        const fullKey = `${u.dong || ''}${u.ho}`.replace(/\s+/g, '');
        return cleanNoSpace.includes(fullKey) ||
          fullKey.includes(cleanNoSpace) ||
          (cleanDetail.includes(u.ho) && (!u.dong || cleanDetail.includes(u.dong)));
      });

      if (matchedUnit) {
        applyUnitToSubForms(matchedUnit, currentLedger);
        return;
      }
    }

    // 1. 상세주소에서 층수 파악 (예: 1층, 지상 1층, 101호, 2층, 지하 1층, B1층 등)
    let detectedFloor = '';
    let floorNum = 0;
    let isUnderground = false;

    if (/지하\s*(\d+)층?/i.test(cleanDetail) || /B(\d+)/i.test(cleanDetail)) {
      const match = cleanDetail.match(/지하\s*(\d+)층?/i) || cleanDetail.match(/B(\d+)/i);
      floorNum = match ? parseInt(match[1], 10) : 1;
      detectedFloor = `지하 ${floorNum}층`;
      isUnderground = true;
    } else if (/(\d+)층/i.test(cleanDetail)) {
      const match = cleanDetail.match(/(\d+)층/i);
      floorNum = match ? parseInt(match[1], 10) : 1;
      detectedFloor = `지상 ${floorNum}층`;
    } else if (/(\d+)호/i.test(cleanDetail)) {
      const match = cleanDetail.match(/(\d+)호/i);
      if (match) {
        const roomNum = parseInt(match[1], 10);
        floorNum = roomNum >= 100 ? Math.floor(roomNum / 100) : 1;
        detectedFloor = `지상 ${floorNum}층`;
      }
    }

    // 2. 대장상 층별목록(floorList)에서 일치하는 층 찾기
    const matchedFloorInfo = currentLedger?.floorList?.find((f) => {
      if (isUnderground) {
        return f.floor.includes('지하') && f.floor.includes(String(floorNum));
      } else if (floorNum > 0) {
        return (f.floor.includes('지상') || !f.floor.includes('지하')) && f.floor.includes(String(floorNum));
      }
      return false;
    });

    const targetFloor = detectedFloor || cleanDetail;
    const targetArea = matchedFloorInfo?.area ?? currentLedger?.buildingArea;
    const targetUse = matchedFloorInfo?.mainUse || matchedFloorInfo?.etcUse || currentLedger?.buildingRegisterUse;

    // 3. 서브폼 데이터에 자동 반영 (사용자가 언제든지 수정 가능)
    if (propertyType === 'STORE') {
      setStoreData((prev: any) => ({
        ...prev,
        currentFloor: targetFloor,
        buildingArea: targetArea !== undefined ? targetArea : prev.buildingArea,
        buildingUse: targetUse || prev.buildingUse,
        actualArea: prev.actualArea ? prev.actualArea : (targetArea !== undefined ? targetArea : prev.actualArea),
      }));
    } else if (propertyType === 'OFFICE') {
      setOfficeData((prev: any) => ({
        ...prev,
        currentFloor: targetFloor,
        buildingArea: targetArea !== undefined ? targetArea : prev.buildingArea,
        buildingUse: targetUse || prev.buildingUse,
        actualArea: prev.actualArea ? prev.actualArea : (targetArea !== undefined ? targetArea : prev.actualArea),
      }));
    } else if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => ({
        ...prev,
        currentFloor: targetFloor,
        buildingArea: targetArea !== undefined ? targetArea : prev.buildingArea,
        buildingUse: targetUse || prev.buildingUse,
      }));
    } else if (propertyType === 'APARTMENT') {
      const dongMatch = cleanDetail.match(/(\d+)\s*동/);
      const hoMatch = cleanDetail.match(/(\d+)\s*호/);
      setApartmentData((prev: any) => ({
        ...prev,
        currentFloor: targetFloor,
        buildingNo: dongMatch ? `${dongMatch[1]}동` : prev.buildingNo,
        unitNo: hoMatch ? `${hoMatch[1]}호` : prev.unitNo,
        // 주의: 아파트는 층별/건물 전체 건축면적(예: 3845.2㎡)으로 세대 공급면적을 덮어쓰지 않음
      }));
    }
  };

  // 상세주소 입력 변경 핸들러 (아파트 110동2906호 정밀 파싱 지원)
  const handleDetailAddressChange = (val: string) => {
    setDetailAddress(val);
    setDuplicateCheckStatus('IDLE');

    // 아파트인 경우 110동 2906호 / 110동2906호 / 동 / 호수 자동 추출 반영
    if (propertyType === 'APARTMENT') {
      const dongMatch = val.match(/(\d+)\s*동/);
      const hoMatch = val.match(/(\d+)\s*호/);
      const complexPart = val.replace(/(\d+)\s*동.*/, '').trim();
      setApartmentData((prev: any) => ({
        ...prev,
        complexName: complexPart || prev.complexName,
        buildingNo: dongMatch ? `${dongMatch[1]}동` : prev.buildingNo,
        unitNo: hoMatch ? `${hoMatch[1]}호` : prev.unitNo,
      }));
    }

    syncFloorFromDetailAddress(val, ledgerData);
  };

  // 대장상 층수 단일 클릭 시 자동 입력 (호환성 유지)
  const handleSelectFloorFromLedger = (floorInfo: PublicBuildingFloorInfo) => {
    setDetailAddress(floorInfo.floor);
    setFloorText(floorInfo.floor);
    const use = (floorInfo.mainUse || floorInfo.etcUse || '').trim();
    const formattedUse = use ? (use.startsWith(floorInfo.floor) ? use : `${floorInfo.floor} ${use}`) : floorInfo.floor;
    if (formattedUse) setBuildingRegisterUse(formattedUse);
    const pyeong = +(floorInfo.area * 0.3025).toFixed(2);
    setBuildingArea(floorInfo.area);
    if (propertyType === 'STORE') {
      setStoreData((prev: any) => ({
        ...prev,
        currentFloor: floorInfo.floor,
        buildingArea: floorInfo.area,
        buildingAreaPyeong: pyeong,
        buildingUse: formattedUse,
        actualArea: floorInfo.area,
        actualAreaPyeong: pyeong,
      }));
    } else if (propertyType === 'OFFICE') {
      setOfficeData((prev: any) => ({
        ...prev,
        currentFloor: floorInfo.floor,
        buildingArea: floorInfo.area,
        buildingAreaPyeong: pyeong,
        buildingUse: formattedUse,
        actualArea: floorInfo.area,
        actualAreaPyeong: pyeong,
      }));
    } else if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => ({
        ...prev,
        currentFloor: floorInfo.floor,
        buildingArea: floorInfo.area,
        buildingAreaPyeong: pyeong,
        buildingUse: formattedUse,
        actualArea: floorInfo.area,
        actualAreaPyeong: pyeong,
      }));
    } else if (propertyType === 'FACTORY_WAREHOUSE') {
      setFactoryWarehouseData((prev: any) => ({
        ...prev,
        currentFloor: floorInfo.floor,
        buildingArea: floorInfo.area,
        buildingAreaPyeong: pyeong,
        buildingUse: formattedUse,
        actualArea: floorInfo.area,
        actualAreaPyeong: pyeong,
      }));
    }
  };

  // 대장상 층수 다중 선택 시 해당층수, 대장상면적 합계, 주용도 자동 입력 및 선택된 건물/층만 임대차 현황에 연동
  const handleSelectFloorsFromLedger = (
    floors: PublicBuildingFloorInfo[],
    summary: { totalArea: number; totalAreaPyeong: number; floorText: string; useText: string }
  ) => {
    // 1. ledgerData에 선택된 층(selectedFloors) 보관
    setLedgerData((prev) => (prev ? { ...prev, selectedFloors: floors } : prev));

    if (!floors || floors.length === 0) return;

    setDetailAddress(summary.floorText);
    setFloorText(summary.floorText);
    if (summary.useText) setBuildingRegisterUse(summary.useText);
    if (summary.totalArea) setBuildingArea(summary.totalArea);

    // 2. 선택된 건물/층만을 기반으로 층별·호수별 임대차 및 점포 현황 자동 갱신 (선택한 건물만 나오도록 반영)
    if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => {
        const prevList = (prev.leaseStatusList || []) as StoreLeaseUnitItem[];
        const prevMap = new Map<string, StoreLeaseUnitItem>();
        prevList.forEach((it) => {
          if (it.floorHo) prevMap.set(it.floorHo.trim(), it);
        });

        const newLeaseList: StoreLeaseUnitItem[] = floors.map((f, idx) => {
          const floorHoName = `${f.floor} (${f.mainUse || f.etcUse || '주택/점포'})`;
          const existing = prevMap.get(floorHoName);
          return {
            id: existing?.id || `ledger-h-selected-${idx}-${Date.now()}`,
            floorHo: floorHoName,
            tenantName: existing?.tenantName || '',
            contractStartDate: existing?.contractStartDate || '',
            evictionPossible: existing?.evictionPossible || '명도 가능',
            deposit: existing?.deposit,
            monthlyRent: existing?.monthlyRent,
            isVacant: existing?.isVacant || false,
          };
        });

        return {
          ...prev,
          currentFloor: summary.floorText,
          buildingArea: summary.totalArea,
          buildingAreaPyeong: summary.totalAreaPyeong,
          actualArea: summary.totalArea,
          actualAreaPyeong: summary.totalAreaPyeong,
          buildingUse: summary.useText || prev.buildingUse,
          leaseStatusList: newLeaseList,
        };
      });
    } else if (propertyType === 'STORE') {
      setStoreData((prev: any) => {
        const prevList = (prev.leaseStatusList || []) as StoreLeaseUnitItem[];
        const prevMap = new Map<string, StoreLeaseUnitItem>();
        prevList.forEach((it) => {
          if (it.floorHo) prevMap.set(it.floorHo.trim(), it);
        });

        const newLeaseList: StoreLeaseUnitItem[] = floors.map((f, idx) => {
          const floorHoName = `${f.floor} (${f.mainUse || f.etcUse || '점포'})`;
          const existing = prevMap.get(floorHoName);
          return {
            id: existing?.id || `ledger-s-selected-${idx}-${Date.now()}`,
            floorHo: floorHoName,
            tenantName: existing?.tenantName || '',
            contractStartDate: existing?.contractStartDate || '',
            evictionPossible: existing?.evictionPossible || '명도 가능',
            deposit: existing?.deposit,
            monthlyRent: existing?.monthlyRent,
            isVacant: existing?.isVacant || false,
          };
        });

        return {
          ...prev,
          currentFloor: summary.floorText,
          buildingArea: summary.totalArea,
          buildingAreaPyeong: summary.totalAreaPyeong,
          buildingUse: summary.useText || prev.buildingUse,
          actualArea: summary.totalArea,
          actualAreaPyeong: summary.totalAreaPyeong,
          leaseStatusList: newLeaseList,
        };
      });
    } else if (propertyType === 'OFFICE') {
      setOfficeData((prev: any) => ({
        ...prev,
        currentFloor: summary.floorText,
        buildingArea: summary.totalArea,
        buildingAreaPyeong: summary.totalAreaPyeong,
        buildingUse: summary.useText || prev.buildingUse,
        actualArea: summary.totalArea,
        actualAreaPyeong: summary.totalAreaPyeong,
      }));
    } else if (propertyType === 'FACTORY_WAREHOUSE') {
      setFactoryWarehouseData((prev: any) => ({
        ...prev,
        currentFloor: summary.floorText,
        buildingArea: summary.totalArea,
        buildingAreaPyeong: summary.totalAreaPyeong,
        buildingUse: summary.useText || prev.buildingUse,
        actualArea: summary.totalArea,
        actualAreaPyeong: summary.totalAreaPyeong,
      }));
    } else if (propertyType === 'APARTMENT') {
      setApartmentData((prev: any) => ({
        ...prev,
        currentFloor: summary.floorText,
        supplyArea: summary.totalArea,
        supplyAreaPyeong: summary.totalAreaPyeong,
      }));
    }
  };

  // Handle apply data from government public data portal

  // 국토교통부 토지대장 및 개별공시지가 연동 데이터 수신
  const handleApplyLandData = (landResult: any) => {
    setLandData((prev: any) => ({
      ...prev,
      landArea: landResult.landArea || prev.landArea,
      landCategory: landResult.landCategory || prev.landCategory,
      zoningArea: landResult.zoningArea || prev.zoningArea,
      officialLandPrice: landResult.officialLandPrice || prev.officialLandPrice,
      officialLandPricePerPyeong: landResult.officialLandPricePerPyeong || prev.officialLandPricePerPyeong,
      officialPriceYear: landResult.officialPriceYear || prev.officialPriceYear,
      roadAccess: landResult.roadAccess || prev.roadAccess,
      landOwnership: landResult.ownership || prev.landOwnership,
    }));
    if (landResult.landArea) {
      setLandArea(landResult.landArea);
      setHouseData((prev: any) => ({ ...prev, landArea: landResult.landArea || prev.landArea }));
      setStoreData((prev: any) => ({ ...prev, landArea: landResult.landArea || prev.landArea }));
      setOfficeData((prev: any) => ({ ...prev, landArea: landResult.landArea || prev.landArea }));
      setFactoryWarehouseData((prev: any) => ({ ...prev, landArea: landResult.landArea || prev.landArea }));
    }
    if (landResult.zoningArea) {
      setZoningArea(landResult.zoningArea);
      setHouseData((prev: any) => ({ ...prev, zoningArea: landResult.zoningArea || prev.zoningArea }));
      setStoreData((prev: any) => ({ ...prev, zoningArea: landResult.zoningArea || prev.zoningArea }));
      setOfficeData((prev: any) => ({ ...prev, zoningArea: landResult.zoningArea || prev.zoningArea }));
      setFactoryWarehouseData((prev: any) => ({ ...prev, zoningArea: landResult.zoningArea || prev.zoningArea }));
    }
    if (landResult.landCategory) {
      setBuildingRegisterUse(landResult.landCategory);
    }
  };
  const handleApplyPublicData = (data: PublicBuildingLedgerResult) => {
    setLedgerData(data);
    if (data.landArea) setLandArea(data.landArea);
    if (data.totalFloorArea) setTotalFloorArea(data.totalFloorArea);
    if (data.buildingArea) setBuildingArea(data.buildingArea);
    if (data.buildingRegisterUse) setBuildingRegisterUse(data.buildingRegisterUse);
    if (data.zoningArea) setZoningArea(data.zoningArea);
    if (data.structureName) setStructureName(data.structureName);
    if (data.floorCount) setFloorCount(data.floorCount);
    if (data.underFloorCount !== undefined) setUnderFloorCount(data.underFloorCount);
    if (data.floorText) setFloorText(data.floorText);
    if (data.approvalDate) setApprovalDate(data.approvalDate);

    // 기본 층수 및 1층 정보 추출
    const groundFirstFloor = data.floorList?.find((f) => f.floor.includes('1층') && !f.floor.includes('지하')) || data.floorList?.[0];
    const initialFloorText = detailAddress || groundFirstFloor?.floor || data.floorText || '지상 1층';
    const initialArea = groundFirstFloor?.area || data.buildingArea;
    const initialUse = groundFirstFloor?.mainUse || data.buildingRegisterUse;

    // Sub-data updates
    if (propertyType === 'APARTMENT') {
      const complex = data.complexName || detailAddress || roadAddress || jibunAddress || '';
      const aptExcl = data.exclusiveArea;
      const aptExclPy = data.exclusiveAreaPyeong || (aptExcl ? +(aptExcl * 0.3025).toFixed(2) : undefined);
      const aptSupp = data.supplyArea || data.exclusiveArea;
      const aptSuppPy = data.supplyAreaPyeong || (aptSupp ? +(aptSupp * 0.3025).toFixed(2) : undefined);

      // 상세주소에 이미 입력된 동/호수가 있으면 최우선 존중 (101동 101호로 강제 덮어쓰기 방지)
      const detailDongMatch = detailAddress ? detailAddress.match(/(\d+)\s*동/) : null;
      const detailHoMatch = detailAddress ? detailAddress.match(/(\d+)\s*호/) : null;
      const explicitDetailDong = detailDongMatch ? `${detailDongMatch[1]}동` : undefined;
      const explicitDetailHo = detailHoMatch ? `${detailHoMatch[1]}호` : undefined;

      // 선택된 동 > 상세주소 동 > (신규 등록 시에만) 첫 번째 동
      const targetDong =
        (data as any).selectedDong ||
        explicitDetailDong ||
        (!isEditMode && data.dongList && data.dongList.length > 0 ? data.dongList[0] : undefined);

      // 상세주소의 동·호수와 정확히 일치하는 전유부가 있을 때만 우선 매칭, 없을 때 임의로 101호 덮어쓰기 방지
      let targetUnit: PublicBuildingUnitInfo | undefined = undefined;
      if (data.unitList && data.unitList.length > 0) {
        if (explicitDetailDong || explicitDetailHo) {
          targetUnit = data.unitList.find((u) => {
            const dongOk = !explicitDetailDong || (u.dong && u.dong.replace(/동$/, '') === explicitDetailDong.replace(/동$/, ''));
            const hoOk = !explicitDetailHo || (u.ho && u.ho.replace(/호$/, '') === explicitDetailHo.replace(/호$/, ''));
            return dongOk && hoOk;
          });
        } else if (!isEditMode) {
          targetUnit = targetDong
            ? data.unitList.find((u) => u.dong && (u.dong === targetDong || u.dong.replace(/동$/, '') === targetDong.replace(/동$/, ''))) || data.unitList[0]
            : data.unitList[0];
        }
      }

      const effectiveExcl = targetUnit?.exclusiveArea ?? aptExcl;
      const effectiveExclPy = targetUnit?.exclusiveAreaPyeong ?? aptExclPy;
      const effectiveSupp = targetUnit?.supplyArea ?? (aptSupp && aptSupp < 500 ? aptSupp : undefined);
      const effectiveSuppPy = targetUnit?.supplyAreaPyeong ?? (effectiveSupp ? +(effectiveSupp * 0.3025).toFixed(2) : aptSuppPy);
      const suppPyeongNum = effectiveSuppPy ? Math.round(effectiveSuppPy) : (effectiveSupp ? Math.round(effectiveSupp * 0.3025) : 34);
      const autoPyeongType = `${suppPyeongNum}평형`;

      setApartmentData((prev: any) => ({
        ...prev,
        complexName: complex || prev.complexName,
        buildingNo: explicitDetailDong || targetDong || targetUnit?.dong || prev.buildingNo,
        unitNo: explicitDetailHo || targetUnit?.ho || prev.unitNo,
        exclusiveArea: effectiveExcl !== undefined ? effectiveExcl : prev.exclusiveArea,
        exclusiveAreaPyeong: effectiveExclPy !== undefined ? effectiveExclPy : prev.exclusiveAreaPyeong,
        supplyArea: effectiveSupp !== undefined ? effectiveSupp : prev.supplyArea,
        supplyAreaPyeong: effectiveSuppPy !== undefined ? effectiveSuppPy : prev.supplyAreaPyeong,
        pyeongType: data.pyeongType || prev.pyeongType || autoPyeongType,
        roomCount: data.roomCount !== undefined ? data.roomCount : prev.roomCount,
        bathroomCount: data.bathroomCount !== undefined ? data.bathroomCount : prev.bathroomCount,
        elevatorCount: data.elevatorCount !== undefined ? data.elevatorCount : prev.elevatorCount,
        parkingCount: data.parkingCount !== undefined ? data.parkingCount : prev.parkingCount,
        parkingPerHousehold: data.parkingPerHousehold || prev.parkingPerHousehold,
        maintenanceFee: data.maintenanceFee !== undefined ? data.maintenanceFee : prev.maintenanceFee,
        heatingType: data.heatingType || prev.heatingType || '도시가스(개별난방)',
        approvalDate: data.approvalDate || prev.approvalDate,
      }));
    } else if (propertyType === 'HOUSE') {
      const area = data.buildingArea;
      const pyeong = area ? +(area * 0.3025).toFixed(2) : undefined;
      setHouseData((prev: any) => ({
        ...prev,
        landArea: data.landArea || prev.landArea,
        totalFloorArea: data.totalFloorArea || prev.totalFloorArea,
        buildingArea: area !== undefined ? area : prev.buildingArea,
        buildingAreaPyeong: pyeong !== undefined ? pyeong : prev.buildingAreaPyeong,
        actualArea: prev.actualArea !== undefined ? prev.actualArea : area,
        actualAreaPyeong: prev.actualAreaPyeong !== undefined ? prev.actualAreaPyeong : pyeong,
        buildingUse: data.buildingRegisterUse || prev.buildingUse,
        zoningArea: data.zoningArea || prev.zoningArea,
        structure: data.structureName || prev.structure,
        approvalDate: data.approvalDate || prev.approvalDate,
        totalFloors: data.floorCount || prev.totalFloors,
        currentFloor: data.floorText || (data.floorCount ? `지상 ${data.floorCount}층 / 지하 ${data.underFloorCount || 0}층` : prev.currentFloor),
        parkingCount: data.parkingCount !== undefined ? data.parkingCount : prev.parkingCount,
      }));
    } else if (propertyType === 'STORE') {
      const area = initialArea;
      const pyeong = area ? +(area * 0.3025).toFixed(2) : undefined;
      setStoreData((prev: any) => ({
        ...prev,
        landArea: data.landArea || prev.landArea,
        buildingArea: area || prev.buildingArea,
        buildingAreaPyeong: pyeong || prev.buildingAreaPyeong,
        actualArea: area || prev.actualArea,
        actualAreaPyeong: pyeong || prev.actualAreaPyeong,
        buildingUse: initialUse || prev.buildingUse,
        zoningArea: data.zoningArea || prev.zoningArea,
        approvalDate: data.approvalDate || prev.approvalDate,
        totalFloors: data.floorCount || prev.totalFloors,
        currentFloor: initialFloorText || prev.currentFloor,
        parkingCount: data.parkingCount !== undefined ? data.parkingCount : prev.parkingCount,
      }));
      if (!detailAddress && initialFloorText) {
        setDetailAddress(initialFloorText);
      }
    } else if (propertyType === 'OFFICE') {
      const area = initialArea;
      const pyeong = area ? +(area * 0.3025).toFixed(2) : undefined;
      setOfficeData((prev: any) => ({
        ...prev,
        landArea: data.landArea || prev.landArea,
        buildingArea: area || prev.buildingArea,
        buildingAreaPyeong: pyeong || prev.buildingAreaPyeong,
        actualArea: area || prev.actualArea,
        actualAreaPyeong: pyeong || prev.actualAreaPyeong,
        buildingUse: initialUse || prev.buildingUse,
        zoningArea: data.zoningArea || prev.zoningArea,
        approvalDate: data.approvalDate || prev.approvalDate,
        totalFloors: data.floorCount || prev.totalFloors,
        currentFloor: initialFloorText || prev.currentFloor,
        parkingCount: data.parkingCount !== undefined ? data.parkingCount : prev.parkingCount,
      }));
      if (!detailAddress && initialFloorText) {
        setDetailAddress(initialFloorText);
      }
    } else if (propertyType === 'FACTORY_WAREHOUSE') {
      setFactoryWarehouseData((prev: any) => ({
        ...prev,
        landArea: data.landArea || prev.landArea,
        totalFloorArea: data.totalFloorArea || prev.totalFloorArea,
        buildingArea: data.buildingArea || prev.buildingArea,
        buildingUse: data.buildingRegisterUse || prev.buildingUse,
        zoningArea: data.zoningArea || prev.zoningArea,
        structure: data.structureName || prev.structure,
        approvalDate: data.approvalDate || prev.approvalDate,
        totalFloors: data.floorCount || prev.totalFloors,
        currentFloor: data.floorText || prev.currentFloor,
        parkingCount: data.parkingCount !== undefined ? data.parkingCount : prev.parkingCount,
      }));
    } else if (propertyType === 'LAND') {
      setLandData((prev: any) => ({
        ...prev,
        landArea: data.landArea || prev.landArea,
        zoningArea: data.zoningArea || prev.zoningArea,
      }));
    }

    if (detailAddress) {
      syncFloorFromDetailAddress(detailAddress, data);
    }
  };

  // 기타 특이 옵션 직접 추가 핸들러 (매물 사진 등록 바로 위에 위치)
  const handleApplyExtraCustomOption = () => {
    const trimmed = extraCustomOption.trim();
    if (!trimmed) return;

    if (propertyType === 'APARTMENT') {
      setApartmentData((prev: any) => {
        const curOpts = prev.otherOptions ? prev.otherOptions.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        if (!curOpts.includes(trimmed)) {
          const nextOpts = [...curOpts, trimmed].join(', ');
          return { ...prev, otherOptions: nextOpts };
        }
        return prev;
      });
    } else if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => {
        const curOpts = prev.options ? prev.options.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        if (!curOpts.includes(trimmed)) {
          const nextOpts = [...curOpts, trimmed].join(', ');
          return { ...prev, options: nextOpts };
        }
        return prev;
      });
    } else {
      // 상가, 사무실 등: 상담메모에 반영
      setConsultationNotes((prev) => {
        const prefix = prev ? `${prev}\n[기타옵션] ` : '[기타옵션] ';
        return `${prefix}${trimmed}`;
      });
    }
    setExtraCustomOption('');
  };

  const handleRemoveExtraOption = (itemToRemove: string) => {
    if (propertyType === 'APARTMENT') {
      setApartmentData((prev: any) => {
        const curOpts = prev.otherOptions ? prev.otherOptions.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        const nextOpts = curOpts.filter((o: string) => o !== itemToRemove).join(', ');
        return { ...prev, otherOptions: nextOpts || undefined };
      });
    } else if (propertyType === 'HOUSE') {
      setHouseData((prev: any) => {
        const curOpts = prev.options ? prev.options.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
        const nextOpts = curOpts.filter((o: string) => o !== itemToRemove).join(', ');
        return { ...prev, options: nextOpts || undefined };
      });
    }
  };

  /**
   * 주소 비교용 정규화 (공백 제거 및 시/도 표기 통일)
   */
  const normalizeAddrForCompare = (val?: string | null) => {
    if (!val) return '';
    return val
      .replace(/\s+/g, '')
      .replace(/^서울특별시/, '서울')
      .replace(/^부산광역시/, '부산')
      .replace(/^대구광역시/, '대구')
      .replace(/^인천광역시/, '인천')
      .replace(/^광주광역시/, '광주')
      .replace(/^대전광역시/, '대전')
      .replace(/^울산광역시/, '울산')
      .replace(/^세종특별자치시/, '세종')
      .replace(/^경기도/, '경기')
      .replace(/^강원특별자치도|^강원도/, '강원')
      .replace(/^충청북도/, '충북')
      .replace(/^충청남도/, '충남')
      .replace(/^전북특별자치도|^전라북도/, '전북')
      .replace(/^전라남도/, '전남')
      .replace(/^경상북도/, '경북')
      .replace(/^경상남도/, '경남')
      .replace(/^제주특별자치도/, '제주')
      .trim();
  };

  /**
   * 상세주소(동/호수/층) 비교용 정규화
   * - 같은 아파트/건물이라도 동·호수·층이 다르면 별개 매물로 정확히 구분
   */
  const normalizeDetailForCompare = (val?: string | null) => {
    if (!val) return '';
    return val
      .replace(/\s+/g, '')
      .replace(/^지상(?=\d)/, '')
      .replace(/^동(?=\d)/, '')
      .toLowerCase()
      .trim();
  };

  /**
   * 동일 매물번호 또는 동일 주소(동·호수·층 포함) 중복 매물 탐색
   * - 한 지번에 도로명이 다른 건물이 여러 채 있는 경우:
   *   양쪽 모두 도로명 주소가 있으면 도로명 주소가 완전히 일치할 때만 동일 건물로 판단
   * - 같은 아파트/건물(도로명·지번 동일)이라도 동·호수·층(상세주소)이 다르면 다른 매물이므로 중복 아님!
   * - 도로명/지번 비교 시 부분 포함(includes)으로 인한 오탐(예: 사상로 519 vs 사상로 519-1 / 사상로 519번길) 원천 차단
   */
  const findDuplicateProperty = (
    targetNum: string,
    targetRoadAddr: string,
    targetJibunAddr: string,
    targetFallbackAddr: string,
    targetDetailAddr: string
  ) => {
    const cleanNum = targetNum.trim().toLowerCase();
    const cleanTargetRoad = normalizeAddrForCompare(targetRoadAddr);
    const cleanTargetJibun = normalizeAddrForCompare(targetJibunAddr);
    const cleanTargetFallback = normalizeAddrForCompare(targetFallbackAddr);
    const isRoadLike = (s: string) => /[로길]\d/.test(s);
    const effectiveTargetRoad = cleanTargetRoad || (isRoadLike(cleanTargetFallback) ? cleanTargetFallback : '');

    // 현재 입력 중인 매물의 상세주소(동/호수/층)
    const fallbackTargetDetail =
      propertyType === 'APARTMENT'
        ? `${apartmentData?.buildingNo || ''}${apartmentData?.unitNo || ''}`
        : propertyType === 'STORE'
          ? (storeData?.currentFloor || '')
          : propertyType === 'OFFICE'
            ? (officeData?.currentFloor || '')
            : propertyType === 'HOUSE'
              ? (houseData?.currentFloor || '')
              : '';
    const cleanTargetDetail = normalizeDetailForCompare(targetDetailAddr || fallbackTargetDetail);

    const allProps = properties && properties.length > 0 ? properties : getCustomProperties();

    for (const p of allProps) {
      // 수정(EDIT) 모드일 때 현재 수정 중인 매물 본인은 중복 검사 대상에서 제외
      if (initialData && (p.id === initialData.id || p.propertyNumber === initialData.propertyNumber)) {
        continue;
      }

      const pNum = (p.propertyNumber || '').trim().toLowerCase();
      const pRoad = normalizeAddrForCompare(p.roadAddress);
      const pJibun = normalizeAddrForCompare(p.jibunAddress);
      const pAddr = normalizeAddrForCompare(p.address);
      const effectivePRoad = pRoad || (isRoadLike(pAddr) ? pAddr : '');

      const numMatches = Boolean(cleanNum && pNum && cleanNum === pNum);

      let baseAddrMatches = false;
      if (effectiveTargetRoad && effectivePRoad) {
        // 양쪽 모두 도로명 주소가 있는 경우: 도로명 주소가 정확히 일치할 때만 동일 건물로 판단
        // (지번이 같더라도 도로명이 다르면 다른 건물이므로 중복 메시지 미표시)
        baseAddrMatches = effectiveTargetRoad.length >= 5 && effectiveTargetRoad === effectivePRoad;
      } else {
        // 한쪽 이상 도로명 주소가 없는 경우(토지 등): 지번/대표주소 정확 일치로 비교
        const targetCompare = cleanTargetJibun || cleanTargetFallback;
        const pCompare = pJibun || pAddr;
        baseAddrMatches = Boolean(
          (cleanTargetJibun && cleanTargetJibun.length >= 5 && pJibun && cleanTargetJibun === pJibun) ||
          (targetCompare && targetCompare.length >= 5 && pCompare && targetCompare === pCompare) ||
          (cleanTargetFallback && cleanTargetFallback.length >= 5 && pAddr && cleanTargetFallback === pAddr)
        );
      }

      // 기본 주소(건물/단지)가 같더라도 동·호수·층(상세주소)이 다르면 다른 매물!
      let addrMatches = false;
      if (baseAddrMatches) {
        const fallbackPDetail =
          p.propertyType === 'APARTMENT'
            ? `${p.apartmentDetail?.buildingNo || ''}${p.apartmentDetail?.unitNo || ''}`
            : p.propertyType === 'STORE'
              ? (p.storeDetail?.currentFloor || '')
              : p.propertyType === 'OFFICE'
                ? (p.officeDetail?.currentFloor || '')
                : p.propertyType === 'HOUSE'
                  ? (p.houseDetail?.currentFloor || '')
                  : '';
        const cleanPDetail = normalizeDetailForCompare(p.detailAddress || fallbackPDetail);

        if (cleanTargetDetail || cleanPDetail) {
          // 둘 중 하나라도 동·호수·층이 있으면, 상세주소까지 정확히 일치할 때만 중복으로 판단
          addrMatches = Boolean(cleanTargetDetail && cleanPDetail && cleanTargetDetail === cleanPDetail);
        } else {
          // 둘 다 상세주소가 없는 경우(토지, 단독건물 전체 등)만 기본 주소 일치로 중복 판단
          addrMatches = true;
        }
      }

      if (numMatches || addrMatches) {
        return { property: p, numMatches, addrMatches };
      }
    }
    return null;
  };

  /**
   * 중복 매물 확인 핸들러 (동일 매물번호 / 주소+동호수 동일 알림 및 계속 진행 확인)
   */
  const handleCheckDuplicate = (showAlertIfAvailable = true): boolean => {
    const finalPropNumber = propertyNumber.trim();
    const finalRoad = roadAddress.trim();
    const finalJibun = jibunAddress.trim();
    const finalAddress = finalRoad || finalJibun || address.trim();
    const finalDetail = detailAddress.trim();

    if (!finalPropNumber && !finalAddress) {
      if (showAlertIfAvailable) {
        alert('매물번호 또는 소재지 주소를 먼저 입력해주세요.');
      }
      return true;
    }

    const dup = findDuplicateProperty(finalPropNumber, finalRoad, finalJibun, finalAddress, finalDetail);
    if (dup) {
      const reasonText = dup.numMatches && dup.addrMatches
        ? '동일 매물번호 및 주소(동/호수) 동일'
        : dup.numMatches
          ? '동일 매물번호'
          : '주소(동/호수) 동일';

      const propPriceText = dup.property.price
        ? `${dup.property.price}만원`
        : (dup.property.deposit || dup.property.monthlyRent ? `${dup.property.deposit || 0}/${dup.property.monthlyRent || 0}만원` : '');

      const dupFullAddr = `${dup.property.address || dup.property.roadAddress || '(주소 미입력)'}${dup.property.detailAddress ? ` ${dup.property.detailAddress}` : ''}`;

      const confirmMessage =
        `기존 매물 입니다.\n\n` +
        `• 확인 사유: ${reasonText}\n` +
        `• 기존 매물번호: ${dup.property.propertyNumber}\n` +
        `• 기존 소재지: ${dupFullAddr}\n` +
        `• 기존 거래형태: ${dup.property.transactionType || ''} ${propPriceText}\n\n` +
        `계속 진행하시겠습니까?`;

      const proceed = window.confirm(confirmMessage);
      if (proceed) {
        setDuplicateCheckStatus('DUPLICATE_CONFIRMED');
        return true;
      } else {
        setDuplicateCheckStatus('IDLE');
        return false;
      }
    } else {
      setDuplicateCheckStatus('AVAILABLE');
      if (showAlertIfAvailable) {
        alert('[확인] 중복된 기존 매물이 없습니다. 계속 등록을 진행하세요.');
      }
      return true;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalPropNumber = propertyNumber.trim();
    if (!finalPropNumber) {
      setErrorMsg('매물번호(고유번호)를 직접 입력해주세요.');
      return;
    }
    const finalAddress = roadAddress.trim() || jibunAddress.trim() || address.trim();
    if (!finalAddress) {
      setErrorMsg('소재지 주소(주소1 도로명 또는 주소2 지번)를 입력해주세요.');
      return;
    }

    // [중복 확인] "동일 매물번호"이거나 "주소가 동일할 경우" 기존 매물 확인 여부 점검
    if (duplicateCheckStatus !== 'DUPLICATE_CONFIRMED') {
      const canProceed = handleCheckDuplicate(false);
      if (!canProceed) {
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg(null);

    // [Vercel 4.5MB 초과 및 매물 등록 실패 원천 차단 핵심]:
    // 등록/저장 직전, images 중 아직 data:image/ 상태인 Base64 이미지가 남아있다면
    // 개별적으로 Cloudflare R2에 1장씩 올려서 영구 URL로 변환한 후 전송합니다.
    let safeImages = [...images];
    if (images.some((img) => typeof img === 'string' && img.startsWith('data:image/'))) {
      try {
        const converted = await Promise.all(
          images.map(async (img) => {
            if (typeof img !== 'string' || !img.startsWith('data:image/')) return img;
            try {
              const r2Res = await fetch('/api/upload/r2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ image: img }),
              });
              if (r2Res.ok) {
                const r2Data = await r2Res.json();
                if (r2Data.success && r2Data.url) return r2Data.url;
              }
            } catch (singleErr) {
              console.warn('Submit 시점 R2 개별 변환 경고:', singleErr);
            }
            return img;
          })
        );
        safeImages = converted;
        setImages(converted);
      } catch (err) {
        console.warn('Submit R2 일괄 변환 경고:', err);
      }
    }

    // Ensure coordinates
    let finalLat = latitude;
    let finalLng = longitude;
    if (!finalLat || !finalLng) {
      const fallback = getCoordinatesFromAddress(finalAddress);
      finalLat = fallback.lat;
      finalLng = fallback.lng;
    }

    // Customer payload (요구사항: 직접입력 신규고객 CRM 연동 전송/저장 및 기존고객 연동)
    const finalInflowPath = inflowPathSelect === '직접입력'
      ? inflowPathCustom.trim()
      : (inflowPathSelect === '선택안함' ? '' : inflowPathSelect);

    let finalCustomerId = customerMode === 'SELECT' ? (customerId || undefined) : undefined;
    let customerInput: any = undefined;
    let linkedCustomer: CustomerItem | undefined = undefined;

    if (customerMode === 'DIRECT' && (customerName.trim() || customerPhone.trim())) {
      // 거래유형 자동 선택:
      // 매매 -> 매도인 (SELLER)
      // 전세, 월세 -> 임대인 (LESSOR)
      // 상가점포에 권리금 있는 물건 -> 임차인(권리금) (LESSEE)
      let autoCustomerType: 'SELLER' | 'LESSOR' | 'LESSEE' = 'SELLER';
      let autoCustomerSubType = '매도인';

      const storePremiumVal = propertyType === 'STORE' ? (storeData?.premium || 0) : 0;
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

      // [수정/등록 시 중복 등록 방지 핵심]:
      // 1) 기존 매물에 고객 ID가 연결되어 있는 경우
      // 2) 또는 전체 고객 목록 중 전화번호 숫자(하이픈 제거)가 일치하는 기존 고객이 있는 경우
      // 3) 또는 고객명이 일치하는 기존 고객이 있는 경우
      // 새로 ID를 만들지 않고 기존 고객 ID를 그대로 유지하여 중복 등록 원천 차단!
      const cleanPhoneDigits = customerPhone.replace(/[^0-9]/g, '');
      const trimmedCustomerName = customerName.trim();
      let existingMatch = (initialData?.customerId || initialData?.customer?.id)
        ? allCustomers.find((c) => c.id === (initialData?.customerId || initialData?.customer?.id))
        : null;

      // 기존 연결된 고객과 이름·전화번호가 다르면 다른 사람으로 변경된 것이므로 기존 ID 재사용 금지
      const hasRealCustomerPhone = cleanPhoneDigits.length >= 8 && cleanPhoneDigits !== '01000000000';
      if (existingMatch) {
        const existingName = (existingMatch.name || '').trim();
        const existingDigits = (existingMatch.phone || '').replace(/[^0-9]/g, '');
        const existingHasRealPhone = existingDigits.length >= 8 && existingDigits !== '01000000000';
        const isDifferentPerson =
          (trimmedCustomerName && existingName && trimmedCustomerName !== existingName) ||
          (hasRealCustomerPhone && existingHasRealPhone && cleanPhoneDigits !== existingDigits);
        if (isDifferentPerson) {
          existingMatch = null;
        }
      }

      if (!existingMatch && hasRealCustomerPhone) {
        existingMatch = allCustomers.find((c) => (c.phone ? c.phone.replace(/[^0-9]/g, '') : '') === cleanPhoneDigits) || null;
      }
      // 전화번호가 없거나 기본값(010-0000-0000)일 때만 이름으로 매칭 (동명이인 오병합 방지)
      if (!existingMatch && !hasRealCustomerPhone && trimmedCustomerName && trimmedCustomerName !== '접수 의뢰고객') {
        existingMatch = allCustomers.find((c) => {
          const cDigits = (c.phone || '').replace(/[^0-9]/g, '');
          return c.name?.trim() === trimmedCustomerName && (!cDigits || cDigits === '01000000000');
        }) || null;
      }

      const custId: string = existingMatch?.id || `cust-${Date.now()}`;
      const newCustomerItem: CustomerItem = {
        id: custId,
        name: trimmedCustomerName || '접수 의뢰고객',
        gender: customerGender || undefined,
        phone: customerPhone.trim() || '010-0000-0000',
        carrier: (customerCarrier.trim() as MobileCarrier) || undefined,
        type: autoCustomerType,
        subType: autoCustomerSubType,
        inflowPath: finalInflowPath || undefined,
        group: 'RECEIVED', // [물건 접수] 매도인/임대인란에 연계
        managerName: managerName || '개업공인중개사 (대표)',
        assignedAgents,
        receiptDate: receiptDate || new Date().toISOString(),
        memo: consultationNotes.trim() ? `[매물 #${finalPropNumber} 접수] ${consultationNotes.trim()}` : `[매물 #${finalPropNumber} (${finalAddress})] 접수 고객`,
        price: price ? parseFloat(price) : undefined,
        negotiablePrice: negotiablePrice ? parseFloat(negotiablePrice) : undefined,
        deposit: deposit ? parseFloat(deposit) : undefined,
        negotiableDeposit: negotiableDeposit ? parseFloat(negotiableDeposit) : undefined,
        monthlyRent: monthlyRent ? parseFloat(monthlyRent) : undefined,
        negotiableMonthlyRent: negotiableMonthlyRent ? parseFloat(negotiableMonthlyRent) : undefined,
        premium: storePremiumVal || undefined,
        transactionType,
        receivedDetail: {
          propertyType,
          transactionType,
          roadAddress: roadAddress.trim() || undefined,
          jibunAddress: jibunAddress.trim() || undefined,
          detailAddress: detailAddress.trim() || undefined,
          price: price ? parseFloat(price) : undefined,
          deposit: deposit ? parseFloat(deposit) : undefined,
          monthlyRent: monthlyRent ? parseFloat(monthlyRent) : undefined,
          premium: storePremiumVal || undefined,
        },
        createdAt: existingMatch?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. 신규/수정 고객 로컬스토리지 영구 보관 (새고객등록 CRM 탭 즉시 전송/저장)
      saveCustomCustomer(newCustomerItem);

      // 2. 만약 기존 고객 매칭이 있다면 PUT으로 안전 업데이트
      // (신규 고객인 경우는 아래 /api/properties payload에 포함되어 서버에서 단 1회 안전 생성됨 -> 이중 POST 호출로 인한 중복 생성 100% 차단!)
      if (existingMatch && existingMatch.id) {
        fetch(`/api/customers`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newCustomerItem),
        }).catch((err) => console.warn('Customer update sync notice:', err));
      }

      customerInput = {
        name: newCustomerItem.name,
        gender: customerGender || null,
        phone: newCustomerItem.phone,
        carrier: newCustomerItem.carrier,
        type: newCustomerItem.type,
        subType: newCustomerItem.subType,
        inflowPath: newCustomerItem.inflowPath,
        group: newCustomerItem.group,
        receiptDate: newCustomerItem.receiptDate,
        memo: newCustomerItem.memo,
        price: newCustomerItem.price,
        negotiablePrice: newCustomerItem.negotiablePrice,
        deposit: newCustomerItem.deposit,
        negotiableDeposit: newCustomerItem.negotiableDeposit,
        monthlyRent: newCustomerItem.monthlyRent,
        negotiableMonthlyRent: newCustomerItem.negotiableMonthlyRent,
        premium: newCustomerItem.premium,
        managerName: newCustomerItem.managerName,
        assignedAgents: newCustomerItem.assignedAgents,
      };
      finalCustomerId = custId;
      linkedCustomer = newCustomerItem;
    } else if (customerMode === 'SELECT' && customerId) {
      const found = allCustomers.find((c) => c.id === customerId);
      if (found) {
        const syncedReceiptDate = receiptDate || found.receiptDate || new Date().toISOString();
        linkedCustomer = {
          ...found,
          receiptDate: syncedReceiptDate,
        };
        // 고객 로컬 캐시 동기화
        saveCustomCustomer(linkedCustomer);
        // 서버 DB 고객 접수일자 동기화
        fetch(`/api/customers?id=${found.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ receiptDate: syncedReceiptDate }),
        }).catch((err) => console.warn('Customer receiptDate sync notice:', err));
        finalCustomerId = found.id;
      }
    } else if (isEditMode && (initialData?.customerId || initialData?.customer?.id)) {
      // 직접 입력란이 비어있더라도 기존에 연결되어 있던 고객 ID 및 데이터 100% 영구 보존
      finalCustomerId = initialData.customerId || initialData.customer?.id;
      linkedCustomer = (initialData.customer as any) || allCustomers.find((c) => c.id === finalCustomerId);
    }

    // 등기부상 소유주 고객 연동 처리
    let finalOwnerCustomerId: string | undefined = undefined;
    let finalOwnerCustomer: CustomerItem | undefined = undefined;
    let ownerCustomerInput: any = undefined;

    if (!ownerSameAsCustomer) {
      if (ownerCustomerMode === 'DIRECT' && (ownerName.trim() || ownerPhone.trim())) {
        const cleanOwnerDigits = ownerPhone.replace(/[^0-9]/g, '');
        const trimmedOwnerName = ownerName.trim();
        let existingOwnerMatch = initialData?.ownerCustomerId
          ? allCustomers.find((c) => c.id === initialData.ownerCustomerId)
          : null;

        // 기존 연결된 소유자와 이름·전화번호가 다르면 다른 사람으로 변경된 것이므로 기존 ID 재사용 금지
        const hasRealOwnerPhone = cleanOwnerDigits.length >= 8 && cleanOwnerDigits !== '01000000000';
        if (existingOwnerMatch) {
          const existingName = (existingOwnerMatch.name || '').trim();
          const existingDigits = (existingOwnerMatch.phone || '').replace(/[^0-9]/g, '');
          const existingHasRealPhone = existingDigits.length >= 8 && existingDigits !== '01000000000';
          const isDifferentPerson =
            (trimmedOwnerName && existingName && trimmedOwnerName !== existingName) ||
            (hasRealOwnerPhone && existingHasRealPhone && cleanOwnerDigits !== existingDigits);
          if (isDifferentPerson) {
            existingOwnerMatch = null;
          }
        }

        if (!existingOwnerMatch && hasRealOwnerPhone) {
          existingOwnerMatch = allCustomers.find((c) => (c.phone ? c.phone.replace(/[^0-9]/g, '') : '') === cleanOwnerDigits) || null;
        }
        // 전화번호가 없거나 기본값(010-0000-0000)일 때만 이름으로 매칭 (동명이인 오병합 방지)
        if (!existingOwnerMatch && !hasRealOwnerPhone && trimmedOwnerName && trimmedOwnerName !== '등기부 소유자') {
          existingOwnerMatch = allCustomers.find((c) => {
            const cDigits = (c.phone || '').replace(/[^0-9]/g, '');
            return c.name?.trim() === trimmedOwnerName && (!cDigits || cDigits === '01000000000');
          }) || null;
        }

        const ownerCustId: string = existingOwnerMatch?.id || `cust-owner-${Date.now()}`;
        const newOwnerItem: CustomerItem = {
          id: ownerCustId,
          name: trimmedOwnerName || '등기부 소유자',
          gender: ownerGender || undefined,
          phone: ownerPhone.trim() || '010-0000-0000',
          carrier: (ownerCarrier.trim() as MobileCarrier) || undefined,
          type: transactionType === '매매' ? 'SELLER' : 'LESSOR',
          subType: '등기부소유자',
          group: 'RECEIVED',
          managerName: managerName || '개업공인중개사 (대표)',
          assignedAgents,
          receiptDate: receiptDate || new Date().toISOString(),
          memo: `[매물 #${finalPropNumber} (${finalAddress})] 등기부상 소유주`,
          transactionType,
          createdAt: existingOwnerMatch?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        saveCustomCustomer(newOwnerItem);
        if (existingOwnerMatch && existingOwnerMatch.id) {
          fetch(`/api/customers`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newOwnerItem),
          }).catch((err) => console.warn('Owner registration sync notice:', err));
        }

        ownerCustomerInput = {
          name: newOwnerItem.name,
          gender: ownerGender || null,
          phone: newOwnerItem.phone,
          carrier: newOwnerItem.carrier,
          type: newOwnerItem.type,
          subType: newOwnerItem.subType,
          group: newOwnerItem.group,
          receiptDate: newOwnerItem.receiptDate,
          memo: newOwnerItem.memo,
          managerName: newOwnerItem.managerName,
        };
        finalOwnerCustomerId = ownerCustId;
        finalOwnerCustomer = newOwnerItem;
      } else if (ownerCustomerMode === 'SELECT' && ownerCustomerId) {
        const found = allCustomers.find((c) => c.id === ownerCustomerId);
        if (found) {
          finalOwnerCustomer = found;
          finalOwnerCustomerId = found.id;
        }
      }
    }

    const parseMoney = (val: string | undefined | null): number | undefined => {
      if (!val) return undefined;
      const cleaned = String(val).replace(/[^0-9.]/g, '');
      if (!cleaned) return undefined;
      const num = parseFloat(cleaned);
      return isNaN(num) ? undefined : num;
    };

    const payload: any = {
      id: initialData?.id,
      propertyNumber: finalPropNumber,
      propertyName: propertyName.trim() || undefined,
      receiptDate,
      inflowPath: finalInflowPath || undefined,
      propertyType,
      transactionType,
      status: initialData?.status || 'AVAILABLE',
      address: finalAddress,
      roadAddress: roadAddress.trim() || undefined,
      jibunAddress: jibunAddress.trim() || undefined,
      detailAddress: detailAddress.trim() || undefined,
      images: safeImages.length > 0 ? safeImages : undefined,
      latitude: finalLat,
      longitude: finalLng,
      direction,
      directionCriteria,
      availableDate: isNegotiableDate ? undefined : (availableDate || undefined),
      isImmediateAvailable,
      isNegotiableDate,
      price: parseMoney(price),
      negotiablePrice: parseMoney(negotiablePrice),
      deposit: parseMoney(deposit),
      negotiableDeposit: parseMoney(negotiableDeposit),
      monthlyRent: parseMoney(monthlyRent),
      negotiableMonthlyRent: parseMoney(negotiableMonthlyRent),
      ownerSameAsCustomer,
      ownerCustomerId: ownerSameAsCustomer ? undefined : finalOwnerCustomerId,
      ownerName: ownerSameAsCustomer ? undefined : (ownerName.trim() || finalOwnerCustomer?.name || undefined),
      ownerGender: ownerSameAsCustomer ? undefined : (ownerGender || finalOwnerCustomer?.gender || undefined),
      ownerPhone: ownerSameAsCustomer ? undefined : (ownerPhone.trim() || finalOwnerCustomer?.phone || undefined),
      ownerCarrier: ownerSameAsCustomer ? undefined : (ownerCarrier.trim() || finalOwnerCustomer?.carrier || undefined),
      ownerCustomerInput: ownerSameAsCustomer ? undefined : ownerCustomerInput,
      monthlyRentVat: isMonthlyRentVat,
      maintenanceFee: isNoMaintenanceFee ? 0 : (maintenanceFee ? parseFloat(maintenanceFee) : undefined),
      maintenanceFeeVat: isMaintenanceFeeVat,
      maintenanceFeeDetails: maintenanceFeeDetails.trim() || undefined,
      restrictedBusinessTypes: restrictedBusinessTypes.trim() || undefined,
      collateral: collateral.trim() || undefined,
      purchasePrice: purchasePrice.trim() || undefined,
      currentMarketPrice: currentMarketPrice.trim() || undefined,
      marketPriceBasis: marketPriceBasis.trim() || undefined,
      isNoMaintenanceFee,
      consultationNotes: consultationNotes.trim() || undefined,
      landArea: propertyType === 'LAND'
        ? (landData?.landArea !== undefined ? landData.landArea : landArea)
        : (propertyType === 'HOUSE' && houseData?.landArea !== undefined ? houseData.landArea : landArea),
      totalFloorArea: propertyType === 'HOUSE' && houseData?.totalFloorArea !== undefined ? houseData.totalFloorArea : totalFloorArea,
      buildingArea: propertyType === 'HOUSE' && houseData?.buildingArea !== undefined ? houseData.buildingArea : buildingArea,
      approvalDate: propertyType === 'HOUSE' && houseData?.approvalDate !== undefined ? houseData.approvalDate : approvalDate,
      buildingRegisterUse: propertyType === 'LAND'
        ? (landData?.landCategory || buildingRegisterUse || '토지')
        : (propertyType === 'HOUSE' && houseData?.buildingUse !== undefined ? houseData.buildingUse : buildingRegisterUse),
      zoningArea: propertyType === 'LAND'
        ? (landData?.zoningArea || zoningArea)
        : (propertyType === 'HOUSE' && houseData?.zoningArea !== undefined ? houseData.zoningArea : zoningArea),
      structureName: propertyType === 'HOUSE' && houseData?.structure !== undefined ? houseData.structure : structureName,
      floorCount,
      underFloorCount,
      floorText,
      customerId: finalCustomerId || (isEditMode ? (initialData?.customerId || initialData?.customer?.id) : undefined),
      customerInput,
      managerName: managerName || '개업공인중개사 (대표)',
      assignedAgents,
      createdById: isEditMode ? initialData?.createdById : currentUser?.id,
      creatorName: isEditMode ? initialData?.creatorName : currentUser?.name,
      currentUser,
      premium: propertyType === 'STORE' ? (storeData?.isNoPremium ? 0 : (storeData?.premium !== undefined ? storeData.premium : undefined)) : undefined,
      negotiablePremium: propertyType === 'STORE' ? (storeData?.isNoPremium ? 0 : (storeData?.negotiablePremium !== undefined ? storeData.negotiablePremium : undefined)) : undefined,
      isNoPremium: propertyType === 'STORE' ? !!storeData?.isNoPremium : false,
      // 7가지 서브 데이터
      apartmentDetail: propertyType === 'APARTMENT' ? apartmentData : undefined,
      houseDetail: propertyType === 'HOUSE' ? houseData : undefined,
      storeDetail: propertyType === 'STORE' ? {
        ...storeData,
        premium: storeData?.isNoPremium ? 0 : (storeData?.premium !== undefined ? storeData.premium : undefined),
        negotiablePremium: storeData?.isNoPremium ? 0 : (storeData?.negotiablePremium !== undefined ? storeData.negotiablePremium : undefined),
        isNoPremium: !!storeData?.isNoPremium,
        monthlyRentVat: isMonthlyRentVat,
        maintenanceFee: isNoMaintenanceFee ? 0 : (maintenanceFee ? parseFloat(maintenanceFee) : storeData?.maintenanceFee),
        maintenanceFeeVat: isMaintenanceFeeVat,
        managementFeeDetails: maintenanceFeeDetails.trim() || storeData?.managementFeeDetails,
        restrictedBusinessTypes: restrictedBusinessTypes.trim() || storeData?.restrictedBusinessTypes,
      } : undefined,
      officeDetail: propertyType === 'OFFICE' ? { ...officeData, monthlyRentVat: isMonthlyRentVat } : undefined,
      factoryWarehouseDetail: propertyType === 'FACTORY_WAREHOUSE' ? factoryWarehouseData : undefined,
      landDetail: propertyType === 'LAND' ? {
        ...landData,
        landArea: landData?.landArea !== undefined ? landData.landArea : landArea,
        zoningArea: landData?.zoningArea !== undefined ? landData.zoningArea : zoningArea,
        landCategory: landData?.landCategory || buildingRegisterUse,
      } : undefined,
    };

    // 로컬 즉시 영구 저장용 전체 객체 구성 (서버리스 컨테이너 재부팅 시에도 소실 방지)
    const fallbackSavedProperty: any = {
      id: initialData?.id || `prop-${Date.now()}`,
      propertyNumber: payload.propertyNumber,
      propertyName: payload.propertyName,
      receiptDate: payload.receiptDate,
      inflowPath: payload.inflowPath,
      propertyType: payload.propertyType,
      status: payload.status,
      transactionType: payload.transactionType,
      address: payload.address,
      roadAddress: payload.roadAddress,
      jibunAddress: payload.jibunAddress,
      detailAddress: payload.detailAddress,
      images: payload.images,
      latitude: payload.latitude,
      longitude: payload.longitude,
      direction: payload.direction,
      directionCriteria: payload.directionCriteria,
      availableDate: payload.availableDate,
      isImmediateAvailable: payload.isImmediateAvailable,
      price: payload.price,
      negotiablePrice: payload.negotiablePrice,
      deposit: payload.deposit,
      negotiableDeposit: payload.negotiableDeposit,
      monthlyRent: payload.monthlyRent,
      negotiableMonthlyRent: payload.negotiableMonthlyRent,
      monthlyRentVat: payload.monthlyRentVat,
      premium: payload.premium,
      negotiablePremium: payload.negotiablePremium,
      isNoPremium: payload.isNoPremium,
      maintenanceFee: payload.maintenanceFee,
      maintenanceFeeVat: payload.maintenanceFeeVat,
      maintenanceFeeDetails: payload.maintenanceFeeDetails,
      restrictedBusinessTypes: payload.restrictedBusinessTypes,
      collateral: payload.collateral,
      purchasePrice: payload.purchasePrice,
      currentMarketPrice: payload.currentMarketPrice,
      marketPriceBasis: payload.marketPriceBasis,
      isNoMaintenanceFee: payload.isNoMaintenanceFee,
      consultationNotes: payload.consultationNotes,
      landArea: payload.landArea,
      totalFloorArea: payload.totalFloorArea,
      buildingArea: payload.buildingArea,
      approvalDate: payload.approvalDate,
      buildingRegisterUse: payload.buildingRegisterUse,
      zoningArea: payload.zoningArea,
      structureName: payload.structureName,
      floorCount: payload.floorCount,
      underFloorCount: payload.underFloorCount,
      floorText: payload.floorText,
      customerId: finalCustomerId || (isEditMode ? (initialData?.customerId || initialData?.customer?.id) : undefined),
      customer: linkedCustomer,
      ownerSameAsCustomer,
      ownerCustomerId: payload.ownerCustomerId,
      ownerName: payload.ownerName,
      ownerGender: payload.ownerGender,
      ownerPhone: payload.ownerPhone,
      ownerCarrier: payload.ownerCarrier,
      ownerCustomer: finalOwnerCustomer,
      apartmentDetail: payload.apartmentDetail,
      houseDetail: payload.houseDetail,
      storeDetail: payload.storeDetail,
      officeDetail: payload.officeDetail,
      factoryWarehouseDetail: payload.factoryWarehouseDetail,
      landDetail: payload.landDetail,
      managerName: payload.managerName,
      assignedAgents: payload.assignedAgents,
      createdAt: initialData?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const endpoint = '/api/properties';
      const method = isEditMode ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `${isEditMode ? '매물 수정' : '매물 등록'}에 실패했습니다.`);
      }

      let finalCustomerResult: CustomerItem | undefined = linkedCustomer;
      if (data?.customer) {
        const mergedCustomer = { ...(linkedCustomer || {}), ...data.customer } as CustomerItem;
        saveCustomCustomer(mergedCustomer);
        finalCustomerResult = mergedCustomer;
      }

      const finalSaved = { ...fallbackSavedProperty, ...data, customer: finalCustomerResult || fallbackSavedProperty.customer };
      saveCustomProperty(finalSaved);

      alert(
        isEditMode
          ? '매물 정보가 중앙 서버 DB에 성공적으로 수정·반영되었습니다.\n(모든 PC와 스마트폰에서 실시간으로 확인하실 수 있습니다)'
          : '매물이 중앙 서버 DB에 성공적으로 등록되었습니다!\n(모든 PC와 스마트폰에서 실시간으로 공유됩니다)'
      );
      onSuccess(finalSaved, finalCustomerResult);
      onClose();
    } catch (err: any) {
      console.warn('API save fallback, saving locally:', err);
      // 서버 에러나 Vercel 환경에서도 로컬스토리지에 안전하게 저장하여 매물 사라짐 완전 차단
      saveCustomProperty(fallbackSavedProperty);
      alert(
        `⚠️ 네트워크 지연 또는 서버 응답 문제로 인해 현재 PC 브라우저에 우선 안전 보관되었습니다.\n\n` +
        `💡 다른 PC나 스마트폰에서도 이 매물을 즉시 확인하시려면:\n` +
        `상단 메뉴의 [🔄 기기 동기화] -> [1. 데이터 보내기] -> [서버로 전송하기]를 눌러주세요.`
      );
      onSuccess(fallbackSavedProperty, linkedCustomer);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const hasChecklist = ['STORE', 'OFFICE', 'FACTORY_WAREHOUSE', 'LAND'].includes(propertyType);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl text-white shadow-md ${isEditMode ? 'bg-indigo-600 shadow-indigo-500/20' : 'bg-blue-600 shadow-blue-500/20'}`}>
              {isEditMode ? <Edit3 className="w-5 h-5" /> : <PlusCircle className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isEditMode ? `매물 정보 수정 (#${propertyNumber})` : '새 매물 등록 및 물건 접수'}
              </h2>
              <p className="text-xs text-slate-500">
                8방위 버튼 선택, 카카오 지도 실시간 연동, 접수고객 CRM 자동등록, 7대 유형별 세부 옵션을 지원합니다.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area with Split Layout for Checklist */}
        <form id="property-reg-form" onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 space-y-6">

            {/* 1. 7가지 매물 종류 선택 탭 */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                1. 매물 종류 선택 (7대 유형)
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                {(['APARTMENT', 'HOUSE', 'STORE', 'OFFICE', 'FACTORY_WAREHOUSE', 'LAND', 'ETC'] as PropertyType[]).map((type) => {
                  const isSelected = propertyType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handlePropertyTypeChange(type)}
                      className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-bold border transition-all ${isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/20 ring-2 ring-blue-500/30'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                    >
                      <span>{PROPERTY_TYPE_LABELS[type]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Split Grid: Left Form, Right Sticky Checklist (if applicable) */}
            <div className={`grid gap-6 ${hasChecklist ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>

              {/* Main Form Fields */}
              <div className={`space-y-5 ${hasChecklist ? 'lg:col-span-8' : ''}`}>

                {/* 2. 공공데이터 대장 자동 조회 & 주소1(도로명)/주소2(지번) 상호 자동완성 */}
                <PublicDataFetcher
                  roadAddress={roadAddress}
                  jibunAddress={jibunAddress}
                  propertyType={propertyType}
                  detailAddress={detailAddress}
                  onAddressChange={(road, jibun) => {
                    setRoadAddress(road);
                    setJibunAddress(jibun);
                    setAddress(road || jibun);
                    setLedgerData(null);
                    setDuplicateCheckStatus('IDLE');
                  }}
                  onApplyData={handleApplyPublicData}
                  onApplyLandData={handleApplyLandData}
                  onSelectFloor={handleSelectFloorFromLedger}
                  onSelectFloors={handleSelectFloorsFromLedger}
                  onSelectUnit={handleSelectUnitFromLedger}
                />

                {/* 3. 상세주소 입력 및 실시간 카카오 지도 연동 (소재지 주소는 상단 대장 조회에서만 단일 입력) */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-600" />
                      {propertyType === 'LAND' ? '토지 소재지 실시간 카카오 지도 위치' : '상세주소 확인 및 실시간 카카오 지도 위치'}
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      상단에서 입력한 주소의 위치가 지도에 실시간 표시됩니다.
                    </span>
                  </div>

                  {propertyType !== 'LAND' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          상세주소 (동/호수/층)
                        </label>
                        {ledgerData?.isCollectiveBuilding && ledgerData.unitList && ledgerData.unitList.length > 0 && (
                          <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                            🏢 집합건물 전유부
                          </span>
                        )}
                      </div>

                      {/* 집합건물 전유부 빠른 선택 드롭다운 */}
                      {ledgerData?.isCollectiveBuilding && ledgerData.unitList && ledgerData.unitList.length > 0 && (
                        <div className="mb-1.5">
                          <select
                            value={ledgerData.unitList.some(u => `${u.dong ? u.dong + ' ' : ''}${u.ho}` === detailAddress) ? detailAddress : ''}
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const found = ledgerData.unitList?.find(u => `${u.dong ? u.dong + ' ' : ''}${u.ho}` === e.target.value);
                              if (found) {
                                handleSelectUnitFromLedger(found);
                              }
                            }}
                            className="w-full text-xs font-bold px-2 py-1.5 bg-blue-50/70 border border-blue-300 rounded-lg text-blue-900 focus:ring-2 focus:ring-blue-500 cursor-pointer"
                          >
                            <option value="">▼ 호수 바로 선택 (동/호수/전용면적)</option>
                            {ledgerData.unitList.map((u, i) => {
                              const val = `${u.dong ? u.dong + ' ' : ''}${u.ho}`;
                              const label = `${val} (${u.floor} / 전용 ${u.exclusiveArea}㎡ / ${u.ownerName || '소유자'})`;
                              return (
                                <option key={i} value={val}>{label}</option>
                              );
                            })}
                          </select>
                        </div>
                      )}

                      <input
                        type="text"
                        value={detailAddress}
                        onChange={(e) => handleDetailAddressChange(e.target.value)}
                        placeholder="예: 101동 1304호 / 1층"
                        className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 h-[48px]"
                      />
                      <p className="text-[10px] text-blue-600 mt-1 font-medium">
                        💡 상단 대장 조회에서 동·호수를 클릭하거나 직접 입력 시 해당층수·대장상면적·주용도가 자동 반영됩니다.
                      </p>
                    </div>
                  )}

                  {/* 실시간 카카오 지도 임베드 (첨부한 두번째 형태) */}
                  <div className="mt-3">
                    <KakaoAddressMap
                      address={roadAddress || jibunAddress || address}
                      detailAddress={detailAddress}
                      height="h-[420px]"
                      onCoordinatesChange={(coords) => {
                        setLatitude(coords.lat);
                        setLongitude(coords.lng);
                      }}
                    />
                  </div>
                </div>

                {/* 4. 접수 고객 (매도/임대인 연동) (요청 2) */}
                <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1 rounded-md bg-blue-100 text-blue-700">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          접수 고객 (매도인 / 임대인 연동)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          이름, 통신사(선택), 연락처를 입력하면 고객관리(CRM) 매도/임대인 탭에 자동 저장됩니다.
                        </p>
                      </div>
                    </div>

                    {/* Mode Toggle: [신규 고객 직접 입력] vs [기존 고객에서 선택] */}
                    <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs">
                      <button
                        type="button"
                        onClick={() => setCustomerMode('DIRECT')}
                        className={`flex items-center gap-1 px-3 py-1.5 rounded-md font-bold transition-all ${customerMode === 'DIRECT'
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                          }`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>직접 입력 (신규 연동)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomerMode('SELECT')}
                        className={`flex items-center gap-1 px-3 py-1.5 rounded-md font-bold transition-all ${customerMode === 'SELECT'
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                          }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>기존 고객 선택</span>
                      </button>
                    </div>
                  </div>

                  {customerMode === 'DIRECT' ? (
                    <div className="p-3.5 bg-white rounded-xl border border-blue-200/80 shadow-2xs space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            고객명 (성함)
                          </label>
                          <input
                            type="text"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="예: 홍길동 (소유자/임대인)"
                            className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            성별
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['남', '여'] as const).map((g) => (
                              <button
                                key={g}
                                type="button"
                                onClick={() => setCustomerGender(customerGender === g ? '' : g)}
                                className={`py-2 px-2 text-xs font-extrabold rounded-lg border transition-all text-center cursor-pointer ${customerGender === g
                                  ? g === '남'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                    : 'bg-rose-500 text-white border-rose-500 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                              >
                                {g}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="md:col-span-3">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            연락처 (휴대폰 번호)
                          </label>
                          <input
                            type="tel"
                            value={customerPhone}
                            onChange={(e) => handlePhoneChange(e.target.value)}
                            placeholder="010-1234-5678"
                            className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono font-bold text-slate-900"
                          />
                        </div>

                        {/* 연락처와 접수일자 사이: 접수경로 */}
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                            <span>접수경로</span>
                            <span className="text-[10px] text-blue-600 font-normal">광고/유입</span>
                          </label>
                          <select
                            value={inflowPathSelect}
                            onChange={(e) => setInflowPathSelect(e.target.value)}
                            className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                          >
                            <option value="선택안함">선택 (미지정)</option>
                            <option value="당근">당근</option>
                            <option value="직방">직방</option>
                            <option value="네이버">네이버</option>
                            <option value="직접방문">직접방문</option>
                            <option value="워크인">워크인</option>
                            <option value="블로그">블로그</option>
                            <option value="홈페이지">홈페이지</option>
                            <option value="유선전화">유선전화</option>
                            <option value="문자">문자</option>
                            <option value="직접입력">직접입력</option>
                          </select>
                          {inflowPathSelect === '직접입력' && (
                            <input
                              type="text"
                              value={inflowPathCustom}
                              onChange={(e) => setInflowPathCustom(e.target.value)}
                              placeholder="접수경로 직접입력"
                              className="w-full text-xs px-2.5 py-1.5 mt-1.5 bg-blue-50/50 border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold text-blue-900"
                              autoFocus
                            />
                          )}
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-blue-600" />
                            <span>접수일자</span>
                          </label>
                          <input
                            type="date"
                            value={receiptDate}
                            onChange={(e) => setReceiptDate(e.target.value)}
                            className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                          />
                        </div>
                      </div>

                      {/* 통신사 선택 칩 (선택사항) */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-slate-700">
                            통신사 <span className="text-slate-400 font-normal">(선택할 수도 있고, 안할 수도 있음)</span>
                          </label>
                          {customerCarrier && (
                            <button
                              type="button"
                              onClick={() => setCustomerCarrier('')}
                              className="text-[11px] text-slate-400 hover:text-slate-600"
                            >
                              선택 취소
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCustomerCarrier('')}
                            className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition-all text-center ${!customerCarrier
                              ? 'bg-slate-800 text-white border-slate-800 font-bold'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                          >
                            선택안함
                          </button>
                          {CARRIER_OPTIONS.map((carrier) => (
                            <button
                              key={carrier}
                              type="button"
                              onClick={() => setCustomerCarrier(carrier)}
                              className={`py-1.5 px-2 text-xs font-semibold rounded-lg border transition-all text-center ${customerCarrier === carrier
                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs font-bold'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                            >
                              {carrier}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 text-[11px] text-blue-700 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>
                          매물 등록 시 <strong>{transactionType === '매매' ? '매도인' : '임대인'}</strong> 고객으로 자동 등록되어 <strong>[물건 접수] 매도·임대인 CRM</strong> 목록에서 바로 전화/문자 연동됩니다.
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-white rounded-xl border border-blue-200/80 shadow-2xs space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <Search className="w-3.5 h-3.5 text-blue-600" />
                            <span>기존 등록 고객 검색 & 선택</span>
                          </label>
                          <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            총 {allCustomers.length}명 등록됨
                          </span>
                        </div>

                        {/* 고객 빠른 검색창 */}
                        <div className="relative mb-2">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={customerSearchQuery}
                            onChange={(e) => setCustomerSearchQuery(e.target.value)}
                            placeholder="고객 이름, 휴대폰 번호, 통신사, 고객유형(매도/임대/매수) 검색..."
                            className="w-full text-xs pl-8.5 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                          />
                        </div>

                        {/* 고객 선택 드롭다운 */}
                        <select
                          value={customerId}
                          onChange={(e) => {
                            const selectedId = e.target.value;
                            setCustomerId(selectedId);
                            const found = allCustomers.find((c) => c.id === selectedId);
                            if (found) {
                              setCustomerName(found.name || '');
                              setCustomerGender(found.gender || '');
                              setCustomerPhone(found.phone || '');
                              setCustomerCarrier(found.carrier || '');
                            } else {
                              setCustomerName('');
                              setCustomerGender('');
                              setCustomerPhone('');
                              setCustomerCarrier('');
                            }
                          }}
                          className="w-full text-xs px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900 cursor-pointer"
                        >
                          <option value="">
                            ▼ 연결할 기존 고객을 선택하세요 ({allCustomers.filter((c) => {
                              if (!customerSearchQuery.trim()) return true;
                              const q = customerSearchQuery.toLowerCase();
                              return (
                                c.name?.toLowerCase().includes(q) ||
                                c.phone?.includes(q) ||
                                (c.carrier && c.carrier.toLowerCase().includes(q)) ||
                                (c.type && (c.type === 'SELLER' ? '매도' : c.type === 'LESSOR' ? '임대' : c.type === 'BUYER' ? '매수' : '임차').includes(q))
                              );
                            }).length}명 검색됨)
                          </option>
                          {allCustomers
                            .filter((c) => {
                              if (!customerSearchQuery.trim()) return true;
                              const q = customerSearchQuery.toLowerCase();
                              return (
                                c.name?.toLowerCase().includes(q) ||
                                c.phone?.includes(q) ||
                                (c.carrier && c.carrier.toLowerCase().includes(q)) ||
                                (c.type && (c.type === 'SELLER' ? '매도' : c.type === 'LESSOR' ? '임대' : c.type === 'BUYER' ? '매수' : '임차').includes(q))
                              );
                            })
                            .map((c) => {
                              const typeText = c.type === 'SELLER' ? '매도인' : c.type === 'LESSOR' ? '임대인' : c.type === 'BUYER' ? '매수인' : c.type === 'LESSEE' ? '임차인' : '일반고객';
                              return (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({typeText} | {c.phone}{c.carrier ? ` / ${c.carrier}` : ''})
                                </option>
                              );
                            })}
                        </select>
                      </div>

                      {/* 선택된 고객 카드 미리보기 및 해제 버튼 */}
                      {(() => {
                        const selectedCust = allCustomers.find((c) => c.id === customerId);
                        if (!selectedCust) {
                          return (
                            <p className="text-[11px] text-slate-500 pt-1">
                              💡 위 목록에서 고객을 선택하면 본 매물과 해당 고객이 즉시 연결되어 CRM에서 바로 관리할 수 있습니다.
                            </p>
                          );
                        }
                        const typeLabel = selectedCust.type === 'SELLER' ? '매도인' : selectedCust.type === 'LESSOR' ? '임대인' : selectedCust.type === 'BUYER' ? '매수인' : selectedCust.type === 'LESSEE' ? '임차인' : '일반고객';
                        return (
                          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl flex items-center justify-between gap-3 animate-in fade-in duration-150">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                                <UserCheck className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-extrabold text-slate-900">{selectedCust.name}</span>
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-800 rounded">
                                    {typeLabel}
                                  </span>
                                  {selectedCust.carrier && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-medium bg-white text-slate-700 border border-slate-200 rounded">
                                      {selectedCust.carrier}
                                    </span>
                                  )}
                                  {(selectedCust.receiptDate || selectedCust.createdAt) && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 rounded font-mono flex items-center gap-1">
                                      <Calendar className="w-3 h-3 text-blue-600" />
                                      <span>접수 {(selectedCust.receiptDate || selectedCust.createdAt).substring(0, 10)}</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                                  {selectedCust.phone}
                                  {selectedCust.memo && (
                                    <span className="ml-2 text-slate-500 font-sans truncate">| {selectedCust.memo}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setCustomerId('');
                                setCustomerName('');
                                setCustomerGender('');
                                setCustomerPhone('');
                                setCustomerCarrier('');
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:text-rose-800 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer transition-colors shadow-2xs"
                            >
                              선택 해제
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* 4-1. 등기부상 소유주 고객 (접수 고객과 다를 경우) */}
                <div className="bg-slate-50/90 p-4 rounded-xl border border-slate-200 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1 rounded-md bg-purple-100 text-purple-700">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            등기부상 소유주 고객
                          </h4>
                          {/* 접수 고객과 동일 옵션 */}
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold cursor-pointer transition-all border select-none bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 shadow-2xs">
                            <input
                              type="checkbox"
                              checked={ownerSameAsCustomer}
                              onChange={(e) => setOwnerSameAsCustomer(e.target.checked)}
                              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                            />
                            <span>동일 (접수 고객과 같음)</span>
                          </label>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {ownerSameAsCustomer
                            ? '✓ 접수 고객과 등기부상 소유자가 동일합니다. (소유주가 다를 경우 "동일" 체크를 해제하세요)'
                            : '이름, 통신사(선택), 연락처를 입력하면 고객관리(CRM) 매도/임대인 탭에 자동 저장됩니다.'}
                        </p>
                      </div>
                    </div>

                    {/* Mode Toggle: 직접 입력 vs 기존 고객 선택 (동일 체크 해제 시에만 표시) */}
                    {!ownerSameAsCustomer && (
                      <div className="flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs">
                        <button
                          type="button"
                          onClick={() => setOwnerCustomerMode('DIRECT')}
                          className={`flex items-center gap-1 px-3 py-1.5 rounded-md font-bold transition-all ${ownerCustomerMode === 'DIRECT'
                            ? 'bg-purple-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>직접 입력 (신규 연동)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOwnerCustomerMode('SELECT')}
                          className={`flex items-center gap-1 px-3 py-1.5 rounded-md font-bold transition-all ${ownerCustomerMode === 'SELECT'
                            ? 'bg-purple-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>기존 고객 선택</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 동일체크하면 등기부상 소유주 고객은 안나오게 해줘: ownerSameAsCustomer가 false일 때만 표시 */}
                  {!ownerSameAsCustomer && (
                    ownerCustomerMode === 'DIRECT' ? (
                      <div className="p-3.5 bg-white rounded-xl border border-purple-200/80 shadow-2xs space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                          <div className="sm:col-span-5">
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-xs font-semibold text-slate-700">
                                소유자명 (성함)
                              </label>
                              {ledgerData?.ownerName && (
                                <button
                                  type="button"
                                  onClick={() => setOwnerName(ledgerData.ownerName || '')}
                                  className="text-[11px] text-purple-700 hover:underline font-bold"
                                >
                                  대장 소유자명({ledgerData.ownerName}) 입력
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={ownerName}
                              onChange={(e) => setOwnerName(e.target.value)}
                              placeholder="예: 김소유 (등기부등본 명의인)"
                              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-bold text-slate-900"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              성별
                            </label>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(['남', '여'] as const).map((g) => (
                                <button
                                  key={g}
                                  type="button"
                                  onClick={() => setOwnerGender(ownerGender === g ? '' : g)}
                                  className={`py-2 px-2 text-xs font-extrabold rounded-lg border transition-all text-center cursor-pointer ${ownerGender === g
                                    ? g === '남'
                                      ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                      : 'bg-rose-500 text-white border-rose-500 shadow-xs'
                                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                                    }`}
                                >
                                  {g}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="sm:col-span-5">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              연락처 (휴대폰 번호)
                            </label>
                            <input
                              type="tel"
                              value={ownerPhone}
                              onChange={(e) => {
                                const val = e.target.value.replace(/[^0-9]/g, '');
                                let formatted = val;
                                if (val.length <= 3) formatted = val;
                                else if (val.length <= 7) formatted = `${val.slice(0, 3)}-${val.slice(3)}`;
                                else formatted = `${val.slice(0, 3)}-${val.slice(3, 7)}-${val.slice(7, 11)}`;
                                setOwnerPhone(formatted);
                              }}
                              placeholder="010-1234-5678"
                              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-mono font-bold text-slate-900"
                            />
                          </div>
                        </div>

                        {/* 소유자 통신사 선택 칩 (선택사항) */}
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-semibold text-slate-700">
                              통신사 <span className="text-slate-400 font-normal">(선택할 수도 있고, 안할 수도 있음)</span>
                            </label>
                            {ownerCarrier && (
                              <button
                                type="button"
                                onClick={() => setOwnerCarrier('')}
                                className="text-[11px] text-slate-400 hover:text-slate-600"
                              >
                                선택 취소
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setOwnerCarrier('')}
                              className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition-all text-center ${!ownerCarrier
                                ? 'bg-slate-800 text-white border-slate-800 font-bold'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                              선택안함
                            </button>
                            {CARRIER_OPTIONS.map((carrier) => (
                              <button
                                key={carrier}
                                type="button"
                                onClick={() => setOwnerCarrier(carrier)}
                                className={`py-1.5 px-2 text-xs font-semibold rounded-lg border transition-all text-center ${ownerCarrier === carrier
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs font-bold'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                  }`}
                              >
                                {carrier}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 text-[11px] text-purple-700 flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                          <span>
                            매물 등록 시 등기부상 소유주로 고객 CRM에 별도 저장되어 매물 상세 및 CRM에서 관리됩니다.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 bg-white rounded-xl border border-purple-200/80 shadow-2xs space-y-3">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <Search className="w-3.5 h-3.5 text-purple-600" />
                              <span>기존 등록 고객에서 소유주 선택</span>
                            </label>
                            <span className="text-[11px] font-semibold text-purple-600 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                              총 {allCustomers.length}명 등록됨
                            </span>
                          </div>

                          <div className="relative mb-2">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={ownerSearchQuery}
                              onChange={(e) => setOwnerSearchQuery(e.target.value)}
                              placeholder="고객 이름, 휴대폰 번호 검색..."
                              className="w-full text-xs pl-8.5 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-medium text-slate-900"
                            />
                          </div>

                          <select
                            value={ownerCustomerId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              setOwnerCustomerId(selectedId);
                              const found = allCustomers.find((c) => c.id === selectedId);
                              if (found) {
                                setOwnerName(found.name || '');
                                setOwnerGender(found.gender || '');
                                setOwnerPhone(found.phone || '');
                                setOwnerCarrier(found.carrier || '');
                              } else {
                                setOwnerName('');
                                setOwnerGender('');
                                setOwnerPhone('');
                                setOwnerCarrier('');
                              }
                            }}
                            className="w-full text-xs px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-purple-500 font-bold text-slate-900 cursor-pointer"
                          >
                            <option value="">▼ 연결할 소유주 고객을 선택하세요</option>
                            {allCustomers
                              .filter((c) => {
                                if (!ownerSearchQuery.trim()) return true;
                                const q = ownerSearchQuery.toLowerCase();
                                return (
                                  c.name?.toLowerCase().includes(q) ||
                                  c.phone?.includes(q) ||
                                  (c.carrier && c.carrier.toLowerCase().includes(q))
                                );
                              })
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.phone}) {c.carrier ? `[${c.carrier}]` : ''} - {c.subType || c.type}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    )
                  )}
                </div>

                {/* 5. 관리 정보 (매물번호, 접수일자, 담당 권한자) */}
                <div className="bg-white p-5 rounded-2xl border-2 border-indigo-100/80 shadow-xs space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                    <span className="w-2 h-5 bg-indigo-600 rounded-full inline-block" />
                    <h3 className="text-base font-extrabold text-slate-900">
                      5. 관리 정보 (매물 고유번호 / 매물명 / 접수일자 / 담당 권한자)
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-sm font-bold text-slate-800">
                          매물번호 (고유번호) *
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCheckDuplicate(true)}
                            className="text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-md border border-blue-200 transition-colors cursor-pointer"
                            title="엔터키 또는 버튼을 눌러 동일 매물번호 및 주소 중복 여부를 확인합니다."
                          >
                            중복확인 (Enter)
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={propertyNumber}
                        onChange={(e) => {
                          setPropertyNumber(e.target.value);
                          setDuplicateCheckStatus('IDLE');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCheckDuplicate(true);
                          }
                        }}
                        placeholder="매물번호 입력 후 Enter (예: 101, 2026-01)"
                        className={`w-full text-sm px-3.5 py-2.5 bg-white border rounded-xl focus:ring-2 font-mono font-extrabold shadow-2xs transition-colors ${duplicateCheckStatus === 'DUPLICATE_CONFIRMED'
                          ? 'border-amber-400 text-amber-900 focus:ring-amber-400 bg-amber-50/40'
                          : duplicateCheckStatus === 'AVAILABLE'
                            ? 'border-emerald-400 text-emerald-900 focus:ring-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 text-blue-900 focus:ring-blue-500'
                          }`}
                      />
                      {duplicateCheckStatus === 'DUPLICATE_CONFIRMED' && (
                        <p className="text-[11px] text-amber-700 font-bold mt-1 flex items-center gap-1">
                          <span>⚠️ 기존 매물과 동일하지만 계속 진행하도록 확인되었습니다.</span>
                        </p>
                      )}
                      {duplicateCheckStatus === 'AVAILABLE' && (
                        <p className="text-[11px] text-emerald-700 font-bold mt-1 flex items-center gap-1">
                          <span>✓ 사용 가능한 신규 매물번호입니다.</span>
                        </p>
                      )}

                      {/* 매물명 입력칸 (매물번호 바로 아래) */}
                      <div className="mt-3">
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          매물명
                          <span className="ml-1.5 text-[11px] font-medium text-slate-400">
                            (사진 하단 표시 · 검색 가능)
                          </span>
                        </label>
                        <input
                          type="text"
                          value={propertyName}
                          onChange={(e) => setPropertyName(e.target.value)}
                          placeholder="예: 바다참치 1층 건물"
                          className="w-full text-sm px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-900 shadow-2xs transition-colors"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-800 mb-1.5">
                        접수일자
                      </label>
                      <input
                        type="date"
                        value={receiptDate}
                        onChange={(e) => setReceiptDate(e.target.value)}
                        className="w-full text-sm px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
                      />

                      {/* 토지 제외: 대장 연동 시 자동 기입되는 건축물용도 / 사용승인일 */}
                      {propertyType !== 'LAND' && (
                        <div className="mt-3 space-y-2.5">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              건축물용도
                              <span className="ml-1 text-[10px] font-medium text-blue-600">(대장 자동연동)</span>
                            </label>
                            <input
                              type="text"
                              value={buildingRegisterUse || ''}
                              onChange={(e) => setBuildingRegisterUse(e.target.value)}
                              placeholder="예: 제1종근린생활시설, 단독주택"
                              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              사용승인일
                              <span className="ml-1 text-[10px] font-medium text-blue-600">(대장 자동연동)</span>
                            </label>
                            <input
                              type="date"
                              value={approvalDate ? String(approvalDate).substring(0, 10) : ''}
                              onChange={(e) => setApprovalDate(e.target.value)}
                              className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-800"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-sm font-bold text-slate-800">
                          담당 권한자 (관리 주체) *
                        </label>
                        <div className="flex items-center gap-2">
                          {!isAddingAgent && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingAgent(true);
                                setIsDeletingAgent(false);
                              }}
                              className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>＋ 새 권한자 지정/추가</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsDeletingAgent(!isDeletingAgent);
                              setIsAddingAgent(false);
                            }}
                            className={`text-[11px] font-bold flex items-center gap-0.5 cursor-pointer ${isDeletingAgent ? 'text-rose-600 font-black' : 'text-slate-500 hover:text-rose-600'
                              }`}
                          >
                            <span>{isDeletingAgent ? '✕ 닫기' : '− 권한자 삭제'}</span>
                          </button>
                        </div>
                      </div>

                      {/* 인라인 새 담당 권한자 직접 추가 폼 */}
                      {isAddingAgent && (
                        <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-xl space-y-2 mb-2 animate-in fade-in duration-150">
                          <div className="text-xs font-bold text-blue-900">지정할 담당 권한자명 입력:</div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={newAgentInput}
                              onChange={(e) => setNewAgentInput(e.target.value)}
                              placeholder="권한자 이름 (예: 박소공 실장, 김과장)"
                              className="flex-1 text-xs px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (newAgentInput.trim()) {
                                    addCustomAgent(newAgentInput.trim());
                                    setManagerName(newAgentInput.trim());
                                    setNewAgentInput('');
                                    setIsAddingAgent(false);
                                  }
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (newAgentInput.trim()) {
                                  addCustomAgent(newAgentInput.trim());
                                  setManagerName(newAgentInput.trim());
                                  setNewAgentInput('');
                                  setIsAddingAgent(false);
                                }
                              }}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-2xs cursor-pointer"
                            >
                              지정
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingAgent(false);
                                setNewAgentInput('');
                              }}
                              className="px-2.5 py-1.5 bg-white border border-slate-300 text-slate-600 text-xs font-bold rounded-lg cursor-pointer"
                            >
                              취소
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 권한자 삭제 모드 패널 */}
                      {isDeletingAgent && (
                        <div className="p-3 bg-rose-50/80 border border-rose-200 rounded-xl space-y-2 mb-2 animate-in fade-in duration-150">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-rose-900">삭제할 권한자를 클릭하세요:</span>
                            <span className="text-[10px] text-rose-600">대표만 삭제 불가</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!isOfficeAgentHidden && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm("'사무실 (공용)' 권한자를 삭제하시겠습니까?\n([＋ 새 권한자 지정/추가]에서 '사무실' 입력 시 다시 복원 가능)")) {
                                    removeCustomAgent('사무실');
                                    if (managerName === '사무실' || managerName === '사무실 (공용)' || managerName === '사무실(공용)') {
                                      setManagerName('개업공인중개사 (대표)');
                                    }
                                    setAssignedAgents((prev) =>
                                      prev.filter((a) => a !== '사무실' && a !== '사무실 (공용)' && a !== '사무실(공용)')
                                    );
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-white text-rose-700 border border-rose-300 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                              >
                                <span>🏢 사무실 (공용)</span>
                                <span className="text-rose-500 font-extrabold text-[13px] ml-0.5">✕</span>
                              </button>
                            )}
                            {availableAgents
                              .filter((a) => a !== '개업공인중개사 (대표)' && a !== '사무실')
                              .map((agent) => (
                                <button
                                  key={agent}
                                  type="button"
                                  onClick={() => {
                                    if (confirm(`'${agent}' 권한자를 삭제하시겠습니까?`)) {
                                      removeCustomAgent(agent);
                                      if (managerName === agent) {
                                        setManagerName('개업공인중개사 (대표)');
                                      }
                                      setAssignedAgents((prev) => prev.filter((a) => a !== agent));
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-white text-rose-700 border border-rose-300 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                                >
                                  <span>👤 {agent}</span>
                                  <span className="text-rose-500 font-extrabold text-[13px] ml-0.5">✕</span>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <select
                          value={managerName}
                          onChange={(e) => setManagerName(e.target.value)}
                          className="w-full text-sm px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-900 cursor-pointer"
                        >
                          <option value="개업공인중개사 (대표)">👑 개업공인중개사 (대표)</option>
                          {!isOfficeAgentHidden && (
                            <option value="사무실">🏢 사무실 (공용/워크인)</option>
                          )}
                          {availableAgents
                            .filter((agent) => agent !== '개업공인중개사 (대표)' && agent !== '사무실')
                            .map((agent) => (
                              <option key={agent} value={agent}>👤 {agent}</option>
                            ))}
                        </select>

                        {/* 추가 지정 권한자 (복수 선택 지원) */}
                        <div className="pt-2.5 border-t border-slate-200 mt-2 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                              <span>👥 함께 관리할 추가 권한자 (복수 지정)</span>
                            </span>
                            <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                              {assignedAgents.length > 0 ? `${assignedAgents.length}명 추가 지정됨` : '선택사항'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 leading-tight">
                            개업공인중개사(대표)와 본인 외에 함께 열람 및 수정 권한을 가질 동료 직원이나 사무실(공용)을 여러 개 추가 지정할 수 있습니다.
                          </p>

                          {/* 추가 지정 토글 버튼 목록 */}
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {/* 대표가 주 담당자가 아닐 경우 대표를 추가 권한자로 지정 가능 */}
                            {managerName !== '개업공인중개사 (대표)' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignedAgents((prev) =>
                                    prev.includes('개업공인중개사 (대표)')
                                      ? prev.filter((a) => a !== '개업공인중개사 (대표)')
                                      : [...prev, '개업공인중개사 (대표)']
                                  );
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${assignedAgents.includes('개업공인중개사 (대표)')
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                  : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'
                                  }`}
                              >
                                {assignedAgents.includes('개업공인중개사 (대표)') ? <Check className="w-3 h-3 stroke-[3]" /> : <span>＋</span>}
                                <span>👑 개업공인중개사 (대표)</span>
                              </button>
                            )}

                            {/* 사무실 공용 추가 지정 */}
                            {!isOfficeAgentHidden && managerName !== '사무실' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignedAgents((prev) =>
                                    prev.includes('사무실')
                                      ? prev.filter((a) => a !== '사무실')
                                      : [...prev, '사무실']
                                  );
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${assignedAgents.includes('사무실')
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                              >
                                {assignedAgents.includes('사무실') ? <Check className="w-3 h-3 stroke-[3]" /> : <span>＋</span>}
                                <span>🏢 사무실 (공용)</span>
                              </button>
                            )}

                            {/* 사용자가 등록/지정한 추가 권한자 목록 */}
                            {availableAgents
                              .filter((a) => a !== '개업공인중개사 (대표)' && a !== '사무실' && a !== managerName)
                              .map((agent) => {
                                const isAssigned = assignedAgents.includes(agent);
                                return (
                                  <button
                                    key={agent}
                                    type="button"
                                    onClick={() => {
                                      setAssignedAgents((prev) =>
                                        prev.includes(agent) ? prev.filter((a) => a !== agent) : [...prev, agent]
                                      );
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${isAssigned
                                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                      }`}
                                  >
                                    {isAssigned ? <Check className="w-3 h-3 stroke-[3]" /> : <span>＋</span>}
                                    <span>👤 {agent}</span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 매물 거래 상태 (진행중 / 판매완료 / 보류) */}
                <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-blue-600" />
                      <span>매물 거래 상태 *</span>
                    </label>
                    <span className="text-xs font-semibold text-slate-500">
                      (매물이 판매되면 &apos;판매완료&apos;를 선택하세요)
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { val: 'AVAILABLE', label: '🟢 접수/진행중', activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-500/20' },
                      { val: 'CONTRACTED', label: '🔴 판매완료', activeClass: 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-500/20' },
                      { val: 'HOLD', label: '🟡 보류', activeClass: 'bg-amber-500 text-white border-amber-500 shadow-md ring-2 ring-amber-500/20' },
                    ].map((s) => {
                      const isSelected = status === s.val;
                      return (
                        <button
                          key={s.val}
                          type="button"
                          onClick={() => setStatus(s.val as PropertyStatus)}
                          className={`py-2.5 text-xs sm:text-sm font-black rounded-xl border transition-all text-center cursor-pointer ${isSelected
                            ? s.activeClass
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 거래유형 (상가점포는 전세 제외하고 매매 / 월세만 노출) */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-slate-800">
                      거래유형 선택 *
                    </label>
                    {propertyType === 'STORE' && (
                      <span className="text-xs font-bold text-amber-800 bg-amber-100/90 px-2.5 py-0.5 rounded-md border border-amber-300">
                        ※ 상가는 전세 거래가 없으므로 전세 항목이 제외됩니다 (매매 · 월세 전용)
                      </span>
                    )}
                  </div>
                  <div className={`grid ${propertyType === 'STORE' ? 'grid-cols-2' : 'grid-cols-3'} gap-2.5`}>
                    {(propertyType === 'STORE' ? (['매매', '월세'] as TransactionType[]) : (['매매', '전세', '월세'] as TransactionType[])).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTransactionType(t)}
                        className={`py-3 text-sm font-extrabold rounded-xl border transition-all ${transactionType === t
                          ? 'bg-slate-900 text-white border-slate-900 shadow-md ring-2 ring-slate-900/20'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 가격 조건 및 조정가능한 금액 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white p-4 rounded-xl border border-slate-200">
                  {transactionType === '매매' && (
                    <>
                      <div className="sm:col-span-1">
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          매매가액 (만원) *
                        </label>
                        <input
                          type="number"
                          value={price}
                          onChange={(e) => setPrice(e.target.value)}
                          placeholder="예: 185000 (18억 5천만원)"
                          className="w-full text-base px-3.5 py-2.5 bg-blue-50/50 border border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-extrabold text-blue-950"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-sm font-bold text-indigo-900 mb-1.5 flex items-center justify-between">
                          <span>조정가능한 매매가액 (만원)</span>
                          <span className="text-[11px] font-medium text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">직접 입력 가능</span>
                        </label>
                        <input
                          type="text"
                          value={negotiablePrice}
                          onChange={(e) => setNegotiablePrice(e.target.value)}
                          placeholder="예: 17000 (직접 입력 가능, 협의선)"
                          className="w-full text-base px-3.5 py-2.5 bg-indigo-50/40 border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-bold text-indigo-950"
                        />
                      </div>
                    </>
                  )}
                  {transactionType === '전세' && (
                    <>
                      <div className="sm:col-span-1">
                        <label className="block text-sm font-bold text-slate-800 mb-1.5">
                          전세 보증금 (만원) *
                        </label>
                        <input
                          type="number"
                          value={deposit}
                          onChange={(e) => setDeposit(e.target.value)}
                          placeholder="예: 95000 (9억 5천만원)"
                          className="w-full text-base px-3.5 py-2.5 bg-blue-50/50 border border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-extrabold text-blue-950"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="block text-sm font-bold text-indigo-900 mb-1.5 flex items-center justify-between">
                          <span>조정가능한 전세 보증금 (만원)</span>
                          <span className="text-[11px] font-medium text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">직접 입력 가능</span>
                        </label>
                        <input
                          type="text"
                          value={negotiableDeposit}
                          onChange={(e) => setNegotiableDeposit(e.target.value)}
                          placeholder="예: 90000 (직접 입력 가능, 협의선)"
                          className="w-full text-base px-3.5 py-2.5 bg-indigo-50/40 border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-bold text-indigo-950"
                        />
                      </div>
                    </>
                  )}
                  {transactionType === '월세' && (
                    <>
                      <div className="sm:col-span-1 space-y-3">
                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1.5">
                            보증금 (만원) *
                          </label>
                          <input
                            type="number"
                            value={deposit}
                            onChange={(e) => setDeposit(e.target.value)}
                            placeholder="예: 5000"
                            className="w-full text-base px-3.5 py-2.5 bg-blue-50/50 border border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-extrabold text-blue-950"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-indigo-900 mb-1 flex items-center justify-between">
                            <span>조정가능한 보증금 (만원)</span>
                            <span className="text-[10px] text-indigo-600 font-normal">직접 입력</span>
                          </label>
                          <input
                            type="text"
                            value={negotiableDeposit}
                            onChange={(e) => setNegotiableDeposit(e.target.value)}
                            placeholder="예: 4000 (직접 입력)"
                            className="w-full text-sm px-3.5 py-2 bg-indigo-50/40 border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-bold text-indigo-950"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-1 space-y-3">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-sm font-bold text-slate-800">
                              월 임대료 (만원) *
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none font-medium hover:text-blue-600">
                              <input
                                type="checkbox"
                                checked={isMonthlyRentVat}
                                onChange={(e) => {
                                  setIsMonthlyRentVat(e.target.checked);
                                  if (propertyType === 'STORE') {
                                    setStoreData((prev: any) => ({ ...prev, monthlyRentVat: e.target.checked }));
                                  } else if (propertyType === 'OFFICE') {
                                    setOfficeData((prev: any) => ({ ...prev, monthlyRentVat: e.target.checked }));
                                  }
                                }}
                                className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                              />
                              <span>부가세 별도</span>
                            </label>
                          </div>
                          <input
                            type="number"
                            value={monthlyRent}
                            onChange={(e) => setMonthlyRent(e.target.value)}
                            placeholder="예: 60"
                            className="w-full text-base px-3.5 py-2.5 bg-blue-50/50 border border-blue-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-extrabold text-blue-950"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-indigo-900 mb-1 flex items-center justify-between">
                            <span>조정가능한 월 임대료 (만원)</span>
                            <span className="text-[10px] text-indigo-600 font-normal">직접 입력</span>
                          </label>
                          <input
                            type="text"
                            value={negotiableMonthlyRent}
                            onChange={(e) => setNegotiableMonthlyRent(e.target.value)}
                            placeholder="예: 320 (직접 입력)"
                            className="w-full text-sm px-3.5 py-2 bg-indigo-50/40 border border-indigo-200 rounded-xl focus:ring-2 focus:ring-indigo-500 font-bold text-indigo-950"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {/* 아파트/주택/상가점포/사무실에 전세나 월세일 경우: 조정가능한 보증금 바로 밑에 매수가, 대출금액, 현시세 및 보충 내용 직접 입력 */}
                  {(transactionType === '전세' || transactionType === '월세') &&
                    ['APARTMENT', 'HOUSE', 'STORE', 'OFFICE'].includes(propertyType) && (
                      <div className="sm:col-span-2 pt-3 border-t border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-indigo-600" />
                            <span>시세 및 대출 정보 (매수가 · 대출금액 · 현시세)</span>
                          </label>
                          <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                            {PROPERTY_TYPE_LABELS[propertyType]} {transactionType} 전용
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {/* 매수가 */}
                          <div>
                            <label className="block text-sm font-bold text-slate-800 mb-1.5">
                              매수가 (직접 입력)
                            </label>
                            <input
                              type="text"
                              value={purchasePrice}
                              onChange={(e) => setPurchasePrice(e.target.value)}
                              placeholder="예: 3억 5,000만원 등 직접 입력"
                              className="w-full text-base px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                            />
                          </div>

                          {/* 대출금액 */}
                          <div>
                            <label className="block text-sm font-bold text-slate-800 mb-1.5">
                              대출금액 (직접 입력)
                            </label>
                            <input
                              type="text"
                              value={collateral}
                              onChange={(e) => setCollateral(e.target.value)}
                              placeholder="예: 대출 없음, 1억 2,000만원 등 직접 입력"
                              className="w-full text-base px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                            />
                          </div>

                          {/* 현시세 */}
                          <div>
                            <label className="block text-sm font-bold text-slate-800 mb-1.5">
                              현시세 (직접 입력)
                            </label>
                            <input
                              type="text"
                              value={currentMarketPrice}
                              onChange={(e) => setCurrentMarketPrice(e.target.value)}
                              placeholder="예: 4억 2,000만원 등 직접 입력"
                              className="w-full text-base px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                            />
                          </div>
                        </div>

                        {/* 현시세 기준 / 보충 내용: 탁감금액, 주위 실거래가, 계산 내용 등 직접 입력 */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                            <label className="block text-sm font-bold text-slate-800">
                              현시세 기준 / 보충 내용 (탁감금액, 주위 실거래가, 계산 내용 등 직접 입력)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-slate-500 font-medium mr-0.5">빠른 선택:</span>
                              {['탁감금액 기준', '주위 실거래가 기준', '계산 내용', '국토부 실거래가', 'KB부동산 시세'].map((basis) => (
                                <button
                                  key={basis}
                                  type="button"
                                  onClick={() => setMarketPriceBasis(basis)}
                                  className={'px-2 py-0.5 text-xs font-bold rounded-lg border transition-all cursor-pointer ' + (marketPriceBasis === basis ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300')}
                                >
                                  {basis}
                                </button>
                              ))}
                            </div>
                          </div>
                          <input
                            type="text"
                            value={marketPriceBasis}
                            onChange={(e) => setMarketPriceBasis(e.target.value)}
                            placeholder="예: 탁감금액 기준, 주위 실거래가 기준 또는 계산한 내용 등 직접 입력"
                            className="w-full text-base px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                          />
                        </div>
                      </div>
                    )}

                  {/* 임대차 시: 보증금란 밑 관리비/부가세/관리비 내역 및 입점제한업종 추가 */}
                  {transactionType !== '매매' && (
                    <div className="sm:col-span-2 pt-3 border-t border-slate-200 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* 관리비란 */}
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="block text-sm font-bold text-slate-800">
                              관리비 (만원)
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextNoFee = !isNoMaintenanceFee;
                                  setIsNoMaintenanceFee(nextNoFee);
                                  if (nextNoFee) {
                                    setMaintenanceFee('0');
                                  }
                                }}
                                className={`px-2 py-0.5 text-xs font-bold rounded border transition-all cursor-pointer ${isNoMaintenanceFee
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                  }`}
                              >
                                ✓ [관리비 없음] 설정
                              </button>
                              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none font-semibold hover:text-blue-600">
                                <input
                                  type="checkbox"
                                  checked={isMaintenanceFeeVat}
                                  onChange={(e) => setIsMaintenanceFeeVat(e.target.checked)}
                                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                />
                                <span>부가세 별도</span>
                              </label>
                            </div>
                          </div>
                          <input
                            type="number"
                            disabled={isNoMaintenanceFee}
                            value={isNoMaintenanceFee ? '0' : maintenanceFee}
                            onChange={(e) => setMaintenanceFee(e.target.value)}
                            placeholder={isNoMaintenanceFee ? '0 (관리비 없음)' : '예: 25'}
                            className={`w-full text-base px-3.5 py-2.5 rounded-xl border font-bold transition-all ${isNoMaintenanceFee
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-white border-slate-300 text-slate-900 focus:ring-2 focus:ring-blue-500 font-extrabold'
                              }`}
                          />
                        </div>

                        {/* 관리비 내역 직접 입력 */}
                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-1.5">
                            관리비 내역 (직접 입력)
                          </label>
                          <input
                            type="text"
                            value={maintenanceFeeDetails}
                            onChange={(e) => setMaintenanceFeeDetails(e.target.value)}
                            placeholder="예: 청소비, 승강기 유지비, 공용전기, 수도료 포함 등"
                            className="w-full text-base px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium text-slate-900"
                          />
                        </div>
                      </div>

                      {/* 입점 안되는 업종 직접 입력 */}
                      <div>
                        <label className="block text-sm font-bold text-rose-800 mb-1.5 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded text-xs font-black">제한</span>
                            <span>입점 안되는 업종 (직접 입력 가능)</span>
                          </span>
                          <span className="text-xs font-normal text-slate-500">
                            (건물주 금지 업종 또는 동종업종 제한 등 직접 입력)
                          </span>
                        </label>
                        <input
                          type="text"
                          value={restrictedBusinessTypes}
                          onChange={(e) => setRestrictedBusinessTypes(e.target.value)}
                          placeholder="예: 냄새 심한 고기집/생선구이 불가, 유흥주점 불가, 커피전문점 동종제한 등"
                          className="w-full text-base px-3.5 py-2.5 bg-rose-50/40 border border-rose-200 rounded-xl focus:ring-2 focus:ring-rose-500 font-medium text-slate-900"
                        />
                      </div>

                    </div>
                  )}
                </div>

                {/* ======================================================== */}
                {/* 방향 8방위 버튼 칩 & 방향 기준 3옵션 */}
                {/* ======================================================== */}
                {propertyType === 'LAND' ? (
                  <div className="p-4 bg-emerald-50/50 rounded-2xl border-2 border-emerald-300 space-y-4 shadow-2xs">
                    {/* 토지 전용 헤더 */}
                    <div className="flex items-center justify-between pb-2 border-b border-emerald-200">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-emerald-600 text-white shadow-xs">
                          <Compass className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-extrabold text-emerald-950 flex items-center gap-1.5">
                            토지 필수 입지 및 환경 조건 (도로·조망·지세)
                            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                              토지 가치 핵심 결정 요소
                            </span>
                          </h4>
                          <p className="text-xs text-emerald-700">
                            건축 인허가 가능 여부, 일조권 사선제한 완화, 토목공사 비용 및 프리미엄을 좌우하는 4대 필수 지표입니다.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 1. 도로의 방향 (접도 조건) */}
                    <div className="p-3.5 bg-white rounded-xl border border-emerald-200/90 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                          <span>1. 도로의 방향 (접도 조건) *</span>
                        </label>
                        <span className="text-[11px] font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                          선택: {landData.roadDirection || '미선택'}
                        </span>
                      </div>

                      {/* 사용자 요청 설명문 */}
                      <div className="p-2.5 bg-blue-50/60 rounded-lg border border-blue-100 text-[11px] text-blue-900 leading-relaxed">
                        <p className="font-semibold mb-1">
                          📌 <strong>토지가 어느 방향의 도로(북측 도로, 남측 도로 등)에 접해 있는지는</strong> 건축법상 도로 여부, 일조권 제한(북측 도로 인접 대지 완화 등), 차량 진출입 방향을 결정하는 핵심 요소입니다.
                        </p>
                        <p className="text-slate-600">
                          예를 들어 <strong>&apos;북측 도로&apos;에 접한 땅</strong>은 건축 시 일조권 혜택(북측 원거리 이격)을 받아 건물을 더 높이 지을 수 있는 유리함이 생기기도 합니다.
                        </p>
                      </div>

                      {/* 도로 접면 방향 칩 */}
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1.5">도로 접면 방향 선택</span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {[
                            { label: '북측 도로 접', tip: '일조권 완화 유리 ⭐' },
                            { label: '남측 도로 접', tip: '채광/일조 최상' },
                            { label: '동측 도로 접', tip: '오전 채광' },
                            { label: '서측 도로 접', tip: '오후 채광' },
                            { label: '북동 코너 (각지)', tip: '가시성/접근성 우수' },
                            { label: '남동 코너 (각지)', tip: '선호도 최고' },
                            { label: '북서 코너 (각지)', tip: '통행량 우수' },
                            { label: '남서 코너 (각지)', tip: '오후 일조' },
                            { label: '양면 도로 (통과)', tip: '진출입 2곳 확보' },
                            { label: '3면 이상 접도', tip: '대지 활용도 극대' },
                            { label: '도로 미접 (맹지)', tip: '사도/진입로 확보필요' },
                          ].map((item) => {
                            const isSelected = landData.roadDirection === item.label;
                            return (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() => {
                                  setLandData({ ...landData, roadDirection: item.label });
                                  setDirection(item.label.split(' ')[0]);
                                }}
                                className={`py-2 px-2 text-xs font-bold rounded-lg border transition-all text-left flex flex-col justify-between ${isSelected
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-500/20'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                  }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span>{item.label}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </div>
                                <span className={`text-[10px] ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                                  {item.tip}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 접한 도로 폭 및 포장 상태 */}
                      <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[11px] font-bold text-slate-600 block mb-1">접한 도로 폭 (너비)</span>
                          <div className="grid grid-cols-3 gap-1">
                            {['4m 미만 (협소)', '4~6m (건축가능)', '8~10m (2차선)', '12~20m (중로)', '20m 이상 (대로)', '맹지'].map((w) => {
                              const isSelected = landData.roadWidth === w;
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => setLandData({ ...landData, roadWidth: w })}
                                  className={`py-1.5 px-1 text-[11px] font-bold rounded-md border text-center transition-all ${isSelected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                  {w}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <span className="text-[11px] font-bold text-slate-600 block mb-1">도로 포장 상태</span>
                          <div className="grid grid-cols-2 gap-1">
                            {['아스콘 포장도로', '콘크리트 포장', '비포장 (현황도로)', '지적도상 도로'].map((p) => {
                              const isSelected = landData.roadPavement === p;
                              return (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setLandData({ ...landData, roadPavement: p })}
                                  className={`py-1.5 px-1 text-[11px] font-bold rounded-md border text-center transition-all ${isSelected
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                  {p}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2. 조망 방향과 경관 */}
                    <div className="p-3.5 bg-white rounded-xl border border-emerald-200/90 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-cyan-600"></span>
                          <span>2. 조망 방향과 경관 (뷰 View)</span>
                        </label>
                        <span className="text-[11px] font-extrabold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded">
                          열린 조망: {landData.viewDirection || '남향 조망'}
                        </span>
                      </div>

                      {/* 사용자 요청 설명문 */}
                      <div className="p-2.5 bg-cyan-50/60 rounded-lg border border-cyan-100 text-[11px] text-cyan-950 leading-relaxed">
                        <p className="font-semibold">
                          🌊 <strong>바다, 강, 산, 공원 등 멋진 조망(뷰)이 어느 방향으로 열려 있는지가</strong> 토지의 가치와 가격을 크게 좌우합니다. (예: &quot;남향 바다 조망권&quot;, &quot;리버뷰 토지&quot; 등)
                        </p>
                      </div>

                      {/* 조망 열린 방향 칩 */}
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1">조망 열린 방향</span>
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                          {['남향 조망', '남동향 조망', '동향 조망', '남서향 조망', '서향 조망', '북향 조망', '파노라마 360°'].map((v) => {
                            const isSelected = landData.viewDirection === v;
                            return (
                              <button
                                key={v}
                                type="button"
                                onClick={() => setLandData({ ...landData, viewDirection: v })}
                                className={`py-1.5 px-1 text-xs font-bold rounded-lg border text-center transition-all ${isSelected
                                  ? 'bg-cyan-700 text-white border-cyan-700 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                  }`}
                              >
                                {v}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 경관 종류 태그 칩 */}
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1">멋진 경관 및 뷰 유형 (선택)</span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            '남향 바다 조망권 (오션뷰)',
                            '탁 트인 강 조망 (리버뷰)',
                            '호수/저수지 뷰',
                            '명산/마운틴 뷰',
                            '숲세권/공원 뷰',
                            '도심/시티 야경 뷰',
                            '탁 트인 평야/골프장 뷰',
                            '종일 일조량 풍부',
                          ].map((tag) => {
                            const isSelected = (landData.viewType || '').includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => {
                                  const current = landData.viewType || '';
                                  const updated = current.includes(tag)
                                    ? current.replace(tag, '').replace(/,\s*,/g, ',').trim()
                                    : current ? `${current}, ${tag}` : tag;
                                  setLandData({ ...landData, viewType: updated });
                                }}
                                className={`px-2.5 py-1 text-xs font-bold rounded-full border transition-all ${isSelected
                                  ? 'bg-cyan-100 text-cyan-900 border-cyan-400 ring-1 ring-cyan-400'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                  }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 조망 직접 설명란 */}
                      <div>
                        <input
                          type="text"
                          value={landData.viewDetails || ''}
                          onChange={(e) => setLandData({ ...landData, viewDetails: e.target.value })}
                          placeholder="조망 및 경관 상세 설명 (예: 남향 영구 바다 조망권 및 해질녘 낙조 감상 가능)"
                          className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                    </div>

                    {/* 3. 지세와 경사 방향 */}
                    <div className="p-3.5 bg-white rounded-xl border border-emerald-200/90 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                          <span>3. 지세와 경사 방향 *</span>
                        </label>
                        <span className="text-[11px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                          지세: {landData.topography || '평지'}
                        </span>
                      </div>

                      {/* 사용자 요청 설명문 */}
                      <div className="p-2.5 bg-emerald-50/60 rounded-lg border border-emerald-100 text-[11px] text-emerald-950 leading-relaxed">
                        <p className="font-semibold mb-1">
                          ⛰️ <strong>땅이 어느 쪽으로 기울어져 있는지(경사 방향)에 따라</strong> 토목공사 비용과 배수 계획이 완전히 달라집니다.
                        </p>
                        <p className="text-slate-600">
                          <strong>남향이나 동향으로 완만하게 경사진 땅</strong>이 일조와 배수에 유리해 선호도가 높습니다.
                        </p>
                      </div>

                      {/* 지세 및 경사도 칩 */}
                      <div>
                        <span className="text-[11px] font-bold text-slate-600 block mb-1">지세 및 경사 방향 선택</span>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {[
                            { label: '평지', tip: '토목비용 최소화' },
                            { label: '남향 완경사', tip: '일조/배수 최상 ⭐ 선호도 최고' },
                            { label: '동향 완경사', tip: '오전 일조/배수 양호' },
                            { label: '서향 완경사', tip: '오후 일조 양호' },
                            { label: '완경사지', tip: '계단식 조망 건축 용이' },
                            { label: '급경사지', tip: '옹벽/축대 토목 필요' },
                            { label: '고지대 (전망형)', tip: '조망 탁월 / 일조 확보' },
                            { label: '저지대/평탄지', tip: '배수 계획 확인 필요' },
                          ].map((item) => {
                            const isSelected = landData.topography === item.label;
                            return (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() => setLandData({ ...landData, topography: item.label })}
                                className={`py-2 px-2 text-xs font-bold rounded-lg border transition-all text-left flex flex-col justify-between ${isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                  }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span>{item.label}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </div>
                                <span className={`text-[10px] ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>
                                  {item.tip}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* 4. 토지 형상 (추가 실무 필수 항목) */}
                    <div className="p-3 bg-white rounded-xl border border-emerald-200/90 shadow-2xs">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-slate-700"></span>
                          <span>4. 토지 형상(모양) 및 필지 상태</span>
                        </label>
                        <span className="text-[11px] font-bold text-slate-600">
                          형상: {landData.landShape || '정방형 (정사각형)'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                        {[
                          { label: '정방형 (정사각형)', tip: '가장 이상적인 모양' },
                          { label: '장방형 (직사각형)', tip: '건축 활용도 우수' },
                          { label: '사다리꼴', tip: '무난한 배치 가능' },
                          { label: '부정형 (불규칙)', tip: '경계측량 권장' },
                          { label: '자루형 (깃대형)', tip: '진입로 입구 좁음' },
                        ].map((item) => {
                          const isSelected = landData.landShape === item.label;
                          return (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => setLandData({ ...landData, landShape: item.label })}
                              className={`py-1.5 px-2 text-xs font-bold rounded-lg border transition-all text-center ${isSelected
                                ? 'bg-slate-800 text-white border-slate-800'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                              <div>{item.label}</div>
                              <div className={`text-[10px] ${isSelected ? 'text-slate-200' : 'text-slate-400'}`}>{item.tip}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-3.5">

                    {/* 8방위 버튼 칩 */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                          <Compass className="w-4 h-4 text-blue-600" />
                          방향 (8방위 칩 선택) *
                        </label>
                        <span className="text-xs font-extrabold text-blue-600 bg-blue-100/80 px-2.5 py-1 rounded-md">
                          현재 선택: {direction}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                        {DIRECTION_OPTIONS.map((d) => {
                          const isSelected = direction === d;
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setDirection(d)}
                              className={`py-2.5 px-1.5 text-xs sm:text-sm font-bold rounded-xl border transition-all text-center flex items-center justify-center ${isSelected
                                ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-500/20'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                                }`}
                            >
                              <span>{d}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 방향 기준 옵션 */}
                    <div className="pt-3 border-t border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                        <label className="text-sm font-bold text-slate-800">
                          방향 기준 옵션
                        </label>
                        <span className="text-xs text-slate-500">
                          (아파트·주택: 거실 창문 / 상가·공장·사무실: 주출입구)
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {(DIRECTION_CRITERIA_BY_PROPERTY_TYPE[propertyType] || DIRECTION_CRITERIA_OPTIONS).map((crit) => {
                          const isSelected = directionCriteria === crit;
                          return (
                            <button
                              key={crit}
                              type="button"
                              onClick={() => handleDirectionCriteriaChange(crit)}
                              className={`py-2.5 px-2 text-xs sm:text-sm font-bold rounded-xl border transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${isSelected
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-blue-500/20'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                            >
                              {isSelected && <Check className="w-4 h-4 text-blue-400 stroke-[3]" />}
                              <span>{crit}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                  </div>
                )}

                {/* 6. 7가지 매물 세부 폼 (동적 렌더링 - 주택 폼에 에어컨/풀옵션 보강됨) */}
                <div>
                  {propertyType === 'APARTMENT' && (
                    <ApartmentForm
                      data={apartmentData}
                      onChange={(updated) => {
                        setApartmentData(updated);
                        if (updated.buildingNo || updated.unitNo) {
                          const combined = `${updated.buildingNo || ''} ${updated.unitNo || ''}`.trim();
                          if (combined && combined !== detailAddress) {
                            setDetailAddress(combined);
                          }
                        }
                      }}
                    />
                  )}
                  {propertyType === 'HOUSE' && (
                    <HouseForm
                      data={houseData}
                      onChange={setHouseData}
                      transactionType={transactionType}
                      ledgerData={ledgerData}
                    />
                  )}
                  {propertyType === 'STORE' && (
                    <StoreForm data={storeData} onChange={setStoreData} transactionType={transactionType} ledgerData={ledgerData} hideSector6={true} />
                  )}
                  {propertyType === 'OFFICE' && (
                    <OfficeForm data={officeData} onChange={setOfficeData} />
                  )}
                  {propertyType === 'FACTORY_WAREHOUSE' && (
                    <FactoryWarehouseForm data={factoryWarehouseData} onChange={setFactoryWarehouseData} />
                  )}
                  {propertyType === 'LAND' && (
                    <LandForm
                      data={landData}
                      onChange={(updated) => {
                        setLandData(updated);
                        if (updated.landArea !== undefined) setLandArea(updated.landArea);
                        if (updated.zoningArea !== undefined) setZoningArea(updated.zoningArea);
                        if (updated.landCategory !== undefined) setBuildingRegisterUse(updated.landCategory);
                      }}
                    />
                  )}
                  {propertyType === 'ETC' && (
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600">
                      기타 매물은 공통 정보 및 상담 메모란을 활용하여 등록해 주세요.
                    </div>
                  )}
                </div>

                {/* 6.5 기타 특이 옵션 직접 추가 */}
                <div className="p-4 bg-slate-50/90 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>기타 특이 옵션 직접 추가</span>
                    </label>
                    <span className="text-[11px] text-slate-500">
                      엔터 또는 [추가] 클릭 시 매물 옵션에 즉시 반영됩니다
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={extraCustomOption}
                      onChange={(e) => setExtraCustomOption(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyExtraCustomOption();
                        }
                      }}
                      placeholder="예: 반려동물 가능, 외국인 가능, 단기임대 협의, 복층구조, 탄성코트 시공 등"
                      className="flex-1 text-xs px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-medium text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleApplyExtraCustomOption}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs shrink-0"
                    >
                      옵션 추가
                    </button>
                  </div>

                  {/* 현재 등록된 커스텀 특이 옵션 태그 목록 */}
                  {((propertyType === 'APARTMENT' && apartmentData?.otherOptions) ||
                    (propertyType === 'HOUSE' && houseData?.options)) && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="text-[11px] font-bold text-slate-500 mr-1">반영된 옵션:</span>
                        {(propertyType === 'APARTMENT'
                          ? apartmentData.otherOptions.split(',').map((s: string) => s.trim()).filter(Boolean)
                          : houseData.options.split(',').map((s: string) => s.trim()).filter(Boolean)
                        ).map((opt: string) => (
                          <span
                            key={opt}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white text-slate-800 border border-slate-300 shadow-2xs"
                          >
                            <span>{opt}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveExtraOption(opt)}
                              className="text-slate-400 hover:text-rose-600 font-bold ml-0.5 cursor-pointer"
                              title="옵션 삭제"
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                </div>

                {/* 상가 임대차 전용: 섹터 6. 권리금·인상조건·광고·원상복구특약 (상담내용 및 매물메모 위로 배치) */}
                {propertyType === 'STORE' && transactionType !== '매매' && (
                  <div className="bg-white rounded-2xl border-2 border-blue-200/90 shadow-xs overflow-hidden">
                    <div className="bg-gradient-to-r from-blue-50 to-cyan-50 px-4 py-3 border-b border-blue-200 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-blue-600 text-white shadow-2xs">
                          <DollarSign className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-blue-950">
                            섹터 6. 권리금·인상조건·광고·원상복구특약
                          </h4>
                          <span className="text-xs text-blue-700">
                            권리금 및 조정가능 권리금, 일매출·월매출, 임대료 인상액, 광고 동의, 원상복구특약
                          </span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-200/80 text-blue-900">
                        상가임대조건
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 space-y-4">
                      {/* 일매출 & 월매출 (권리금 상단 직접 입력 지원) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-sm font-bold text-slate-800">
                              일매출 (만원)
                            </label>
                            <span className="text-[11px] font-medium text-slate-400">
                              일 평균 매출액 직접 입력
                            </span>
                          </div>
                          <input
                            type="number"
                            value={storeData.dailyRevenue !== undefined && storeData.dailyRevenue !== null ? storeData.dailyRevenue : ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsed = val !== '' ? parseFloat(val) : undefined;
                              setStoreData({
                                ...storeData,
                                dailyRevenue: parsed,
                              });
                            }}
                            placeholder="예: 150 (직접 입력, 만원 단위)"
                            className="w-full text-sm px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-sm font-bold text-slate-800">
                              월매출 (만원)
                            </label>
                            <span className="text-[11px] font-medium text-slate-400">
                              월 평균 매출액 직접 입력
                            </span>
                          </div>
                          <input
                            type="number"
                            value={storeData.monthlyRevenue !== undefined && storeData.monthlyRevenue !== null ? storeData.monthlyRevenue : ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsed = val !== '' ? parseFloat(val) : undefined;
                              setStoreData({
                                ...storeData,
                                monthlyRevenue: parsed,
                              });
                            }}
                            placeholder="예: 4500 (직접 입력, 만원 단위)"
                            className="w-full text-sm px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
                          />
                        </div>
                      </div>

                      {/* 권리금 & 조정가능한 권리금 (직접 입력 지원) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-sm font-bold text-slate-800">
                              권리금 (만원)
                            </label>

                            {/* [권리금 없음] 토글 버튼 */}
                            <button
                              type="button"
                              onClick={() => {
                                const isCurrentlyNoPremium = !!storeData.isNoPremium;
                                const nextNoPremium = !isCurrentlyNoPremium;
                                setStoreData({
                                  ...storeData,
                                  isNoPremium: nextNoPremium,
                                  premium: nextNoPremium ? 0 : undefined,
                                  negotiablePremium: nextNoPremium ? 0 : storeData.negotiablePremium,
                                });
                              }}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold border transition-all cursor-pointer ${storeData.isNoPremium
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                            >
                              <span>✓</span>
                              <span>[권리금 없음] 설정</span>
                            </button>
                          </div>
                          <input
                            type="number"
                            disabled={!!storeData.isNoPremium}
                            value={storeData.isNoPremium ? 0 : (storeData.premium !== undefined && storeData.premium !== null ? storeData.premium : '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsed = val !== '' ? parseFloat(val) : undefined;
                              setStoreData({
                                ...storeData,
                                isNoPremium: false,
                                premium: parsed,
                              });
                            }}
                            placeholder={storeData.isNoPremium ? '0 (무권리)' : '예: 3000 (직접 입력, 무권리 시 0)'}
                            className={`w-full text-sm px-3.5 py-2.5 border rounded-xl font-bold ${storeData.isNoPremium
                              ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900 font-extrabold cursor-not-allowed'
                              : 'bg-white border-slate-300 focus:ring-2 focus:ring-blue-500 font-extrabold text-slate-900'
                              }`}
                          />
                        </div>

                        {/* 조정가능한 권리금 (만원) */}
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-sm font-bold text-indigo-950">
                              조정가능한 권리금 (만원)
                            </label>
                            <span className="text-[11px] font-medium text-slate-400">
                              협의 가능 하한선
                            </span>
                          </div>
                          <input
                            type="number"
                            disabled={!!storeData.isNoPremium}
                            value={storeData.isNoPremium ? 0 : (storeData.negotiablePremium !== undefined && storeData.negotiablePremium !== null ? storeData.negotiablePremium : '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsed = val !== '' ? parseFloat(val) : undefined;
                              setStoreData({
                                ...storeData,
                                negotiablePremium: parsed,
                              });
                            }}
                            placeholder="예: 2500 (직접 입력, 협의 하한선)"
                            className={`w-full text-sm px-3.5 py-2.5 rounded-xl font-bold border ${storeData.isNoPremium
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-white border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-900'
                              }`}
                          />
                        </div>
                      </div>

                      {/* 임대료 인상조건 여부 및 인상폭 */}
                      <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2">
                        <label className="block text-xs font-bold text-slate-800">
                          임대료 인상조건 여부 및 인상폭 (새 임대차 승계 시) <span className="text-rose-500">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={storeData.rentIncreaseCondition || '인상 없음 (동결)'}
                            onChange={(e) => setStoreData({ ...storeData, rentIncreaseCondition: e.target.value })}
                            className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                          >
                            <option value="인상 없음 (동결)">🟢 인상 없음 (동결)</option>
                            <option value="5% 인상 (상한선)">🟡 5% 인상 (상한선 기준)</option>
                            <option value="10만원 인상">🔵 10만원 인상</option>
                            <option value="20만원 인상">🟣 20만원 인상</option>
                            <option value="30만원 이상 인상">🟠 30만원 이상 인상</option>
                            <option value="새 임대차 시 대폭 인상 협의">🔴 새 임대차 시 대폭 인상 협의 필요</option>
                            <option value="직접 입력">✍️ 직접 입력</option>
                          </select>
                          <input
                            type="text"
                            value={storeData.rentIncreaseCondition || ''}
                            onChange={(e) => setStoreData({ ...storeData, rentIncreaseCondition: e.target.value })}
                            placeholder="인상폭 직접 입력 (예: 보증금 1000/월세 10 인상 등)"
                            className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium text-slate-900"
                          />
                        </div>
                      </div>

                      {/* 월세를 3기(3개월분) 이상 연체여부 (직접기입 가능) */}
                      <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-800">
                            월세를 3기(3개월분) 이상 연체여부 <span className="text-[11px] font-normal text-slate-500">(계약갱신 및 권리금 보호 핵심요건)</span>
                          </label>
                          <span className="text-[11px] font-semibold text-blue-600">직접기입 가능</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={
                              ['연체 없음 (정상 납부)', '3기(3개월분) 이상 연체 이력 있음', '현재 3기 이상 연체 진행 중', '단기 연체 이력 있음 (현재 완납)'].includes(storeData.rentArrearsStatus || '')
                                ? (storeData.rentArrearsStatus || '연체 없음 (정상 납부)')
                                : (storeData.rentArrearsStatus ? '직접 입력' : '연체 없음 (정상 납부)')
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '직접 입력') {
                                setStoreData({ ...storeData, rentArrearsStatus: '' });
                              } else {
                                setStoreData({ ...storeData, rentArrearsStatus: val });
                              }
                            }}
                            className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                          >
                            <option value="연체 없음 (정상 납부)">🟢 연체 없음 (정상 납부)</option>
                            <option value="3기(3개월분) 이상 연체 이력 있음">🔴 3기(3개월분) 이상 연체 이력 있음</option>
                            <option value="현재 3기 이상 연체 진행 중">⚠️ 현재 3기 이상 연체 진행 중</option>
                            <option value="단기 연체 이력 있음 (현재 완납)">🟡 단기 연체 이력 있음 (현재 완납)</option>
                            <option value="직접 입력">✍️ 직접 입력</option>
                          </select>
                          <input
                            type="text"
                            value={storeData.rentArrearsStatus || ''}
                            onChange={(e) => setStoreData({ ...storeData, rentArrearsStatus: e.target.value })}
                            placeholder="연체 여부 직접 기입 (예: 연체 없음 / 3개월분 연체 중 등)"
                            className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium text-slate-900"
                          />
                        </div>
                      </div>

                      {/* 점포 자체 광고 진행 여부 & 원상복구특약 */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            점포 자체 광고 진행 여부
                          </label>
                          <select
                            value={storeData.storeAdStatus || '비공개(보안유지)'}
                            onChange={(e) => setStoreData({ ...storeData, storeAdStatus: e.target.value })}
                            className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-900"
                          >
                            <option value="비공개(보안유지)">🔒 비공개 (보안 유지 및 조용한 양도 희망)</option>
                            <option value="공개광고가능">📢 공개 광고 가능 (포털/온라인 홍보 허용)</option>
                            <option value="제한적공개">⚠️ 제한적 공개 (상호명 제외 조건부)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            원상복구특약 합의 사항
                          </label>
                          <input
                            type="text"
                            value={storeData.restorationTerms || ''}
                            onChange={(e) => setStoreData({ ...storeData, restorationTerms: e.target.value })}
                            placeholder="예: 현 시설 상태(인테리어 및 닥트/기본설비) 인수 및 원상복구 합의"
                            className="w-xs sm:w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-xl font-medium text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 6.8 상담 내용 및 특이사항 메모 (사용자 요청: 매물사진등록란 바로 위에 위치) */}
                <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-amber-700" />
                      <span>상담내용 및 매물 메모 (타자 & 마이크 음성 입력)</span>
                    </label>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 border border-amber-300">
                      중개사 대외비 (고객 카톡/문자 미전송)
                    </span>
                  </div>
                  <VoiceTextarea
                    label=""
                    rows={3}
                    value={consultationNotes}
                    onChange={setConsultationNotes}
                    placeholder="고객 요청사항, 가격 협의 가능 여부, 방문 예약 주의사항 등 직접 입력하거나 마이크 버튼을 눌러 음성으로 입력하세요. (등록 권한자와 관리자만 열람 가능)"
                  />
                </div>

                {/* 7. 매물 현장 사진 등록 (최대 30장 - 맨 밑으로 배치) */}
                <div className="pt-2">
                  <PropertyImageUploader
                    images={images}
                    onChange={setImages}
                    maxImages={30}
                  />
                </div>
              </div>

              {/* Right: Sticky Fixed Checklist Panel (상가, 사무실, 공장, 토지) */}
              {hasChecklist && (
                <div className="lg:col-span-4 lg:sticky lg:top-4 self-start">
                  <ChecklistPanel propertyType={propertyType} />
                </div>
              )}

            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-300 text-rose-700 text-xs rounded-lg">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
            <div className="text-xs text-slate-500">
              * 필수 입력: 매물번호, 매물종류, 거래유형, 소재지 주소
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                onClick={(e) => {
                  handleSubmit(e);
                }}
                disabled={submitting}
                className={`px-5 py-2 text-xs font-bold text-white rounded-lg shadow-sm cursor-pointer ${isEditMode
                  ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 shadow-indigo-500/20'
                  : 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 shadow-blue-500/20'
                  }`}
              >
                {submitting ? '저장 처리 중...' : isEditMode ? '수정 내용 저장' : '매물 등록 완료'}
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  );
};
