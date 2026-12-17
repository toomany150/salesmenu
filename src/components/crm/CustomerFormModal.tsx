'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  UserPlus, 
  Phone, 
  Target,
  ShieldCheck,
  UserCheck,
  Building2,
  Building,
  Car,
  Calendar,
  AlertTriangle,
  Sparkles,
  Volume2,
  Copy,
  Check,
  CheckCircle2,
  Ban,
  Store,
  DollarSign,
  HelpCircle,
  MapPin,
  Home,
  Loader2
} from 'lucide-react';
import { 
  MobileCarrier, 
  CustomerType, 
  CARRIER_OPTIONS, 
  PropertyType, 
  TransactionType,
  PROPERTY_TYPE_LABELS,
  PROPERTY_TYPE_ORDER,
  CustomerItem,
  CustomerStatus,
  CUSTOMER_STATUS_LABELS,
  PublicBuildingLedgerResult,
  PublicBuildingUnitInfo
} from '@/lib/types';
import { useAuth } from '@/components/auth/AuthContext';
import { openDaumPostcode, convertAddressViaGeocoder } from '@/lib/address';
import { VoiceInput, VoiceTextarea } from '@/components/common/VoiceInput';
import { KakaoAddressMap } from '@/components/map/KakaoAddressMap';
import { saveCustomCustomer, getCustomCustomers } from '@/lib/storage';

interface CustomerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (customer: any) => void;
  defaultGroup?: 'RECEIVED' | 'SEARCHING';
  mode?: 'CREATE' | 'EDIT';
  initialData?: CustomerItem | null;
}

// 금액 한글 변환 헬퍼 (만원 단위 -> 억/만원 표시)
export function formatKoreanMoney(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '';
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (isNaN(num) || num <= 0) return '';
  
  const eok = Math.floor(num / 10000);
  const man = Math.round(num % 10000);
  
  if (eok > 0 && man > 0) {
    return `${eok}억 ${man.toLocaleString()}만 원`;
  } else if (eok > 0) {
    return `${eok}억 원`;
  } else {
    return `${man.toLocaleString()}만 원`;
  }
}

// 상가점포, 사무실, 공장/창고, 기타 여부 확인 헬퍼
export const isCommercialOrEtcType = (type: PropertyType): boolean => {
  return type === 'STORE' || type === 'OFFICE' || type === 'FACTORY_WAREHOUSE' || type === 'ETC';
};

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  defaultGroup = 'RECEIVED',
  mode = 'CREATE',
  initialData = null,
}) => {
  const { currentUser, availableAgents, addCustomAgent } = useAuth();
  
  // 1. 고객 기본 정보
  const [status, setStatus] = useState<CustomerStatus>('ACTIVE');
  const [receiptDate, setReceiptDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [name, setName] = useState('');
  const [carrier, setCarrier] = useState<MobileCarrier>('SK');
  const [inflowPathSelect, setInflowPathSelect] = useState<string>('선택안함');
  const [inflowPathCustom, setInflowPathCustom] = useState<string>('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<CustomerType>(defaultGroup === 'RECEIVED' ? 'SELLER' : 'BUYER');
  const [subType, setSubType] = useState<string>(
    defaultGroup === 'RECEIVED' ? '매도인' : '매수인'
  );
  const [memo, setMemo] = useState('');
  const [managerName, setManagerName] = useState<string>('개업공인중개사 (대표)');
  const [assignedAgents, setAssignedAgents] = useState<string[]>([]);
  const [isAddingAgent, setIsAddingAgent] = useState(false);
  const [newAgentInput, setNewAgentInput] = useState('');

  // 1-2. [물건 접수] 매도인/임대인/임차인(권리금) 물건 상세 정보 상태
  const [recvPropertyType, setRecvPropertyType] = useState<PropertyType>('APARTMENT');
  const [recvTransactionType, setRecvTransactionType] = useState<string>('매매');
  // 희망 가격
  const [recvPrice, setRecvPrice] = useState('');
  const [recvJeonse, setRecvJeonse] = useState('');
  const [recvDeposit, setRecvDeposit] = useState('');
  const [recvMonthlyRent, setRecvMonthlyRent] = useState('');
  const [recvPremium, setRecvPremium] = useState('');
  // 조정할 수 있는 가격 (네고선)
  const [recvNegoPrice, setRecvNegoPrice] = useState('');
  const [recvNegoJeonse, setRecvNegoJeonse] = useState('');
  const [recvNegoDeposit, setRecvNegoDeposit] = useState('');
  const [recvNegoMonthlyRent, setRecvNegoMonthlyRent] = useState('');
  const [recvNegoPremium, setRecvNegoPremium] = useState('');
  // 위치 및 층수
  const [recvFloorAndUnit, setRecvFloorAndUnit] = useState('');
  const [recvMoveInTiming, setRecvMoveInTiming] = useState('즉시가능');
  const [recvRoadAddress, setRecvRoadAddress] = useState('');
  const [recvJibunAddress, setRecvJibunAddress] = useState('');
  const [recvDetailAddress, setRecvDetailAddress] = useState('');
  // 실거래시 지원세부사항 (렌트프리, 인테리어비용지원 등)
  const [recvDealSupport, setRecvDealSupport] = useState('');
  // 공실 및 이전 업종
  const [recvIsEmpty, setRecvIsEmpty] = useState(false);
  const [recvEmptyPeriod, setRecvEmptyPeriod] = useState('');
  const [recvPreviousBusiness, setRecvPreviousBusiness] = useState('');
  // 주거용 특화 (반려동물/외국인)
  const [recvPetAllowed, setRecvPetAllowed] = useState<'YES' | 'NO' | 'DISCUSS'>('YES');
  const [recvForeignerAllowed, setRecvForeignerAllowed] = useState<'YES' | 'NO' | 'DISCUSS'>('YES');
  // 상가/사무실 특화 (주차)
  const [recvParkingAvailable, setRecvParkingAvailable] = useState<'YES' | 'NO' | 'DISCUSS'>('YES');
  const [recvParkingCount, setRecvParkingCount] = useState('');
  // 상가 임대 특화 (임차거부 업종)
  const [recvRestrictedBusinesses, setRecvRestrictedBusinesses] = useState('');

  // 1-3. [공공데이터 건축물대장 자동 연동]
  const [recvLedgerData, setRecvLedgerData] = useState<PublicBuildingLedgerResult | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  // 집합건물 전유부(동/호수) 선택 상태
  const [recvSelectedDong, setRecvSelectedDong] = useState<string>('ALL');
  const [recvSelectedUnitKey, setRecvSelectedUnitKey] = useState<string | null>(null);
  // 물건 주소 접힘/펼침 상태 (주소 입력 후 확정 주소 카드로 전환)
  const [isEditingRecvAddress, setIsEditingRecvAddress] = useState(false);
  // 도로명 / 지번 개별 복사 피드백 상태
  const [copiedRecvType, setCopiedRecvType] = useState<'road' | 'jibun' | null>(null);

  const handleCopyRecvAddress = (text: string, type: 'road' | 'jibun') => {
    if (!text) return;
    const clean = text.trim();
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(clean).then(() => {
        setCopiedRecvType(type);
        setTimeout(() => setCopiedRecvType(null), 2000);
      }).catch(() => fallbackCopyRecv(clean, type));
    } else {
      fallbackCopyRecv(clean, type);
    }
  };

  const fallbackCopyRecv = (text: string, type: 'road' | 'jibun') => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedRecvType(type);
      setTimeout(() => setCopiedRecvType(null), 2000);
    } catch {
      alert('주소 복사에 실패했습니다.');
    }
  };

  const debounceAddressRef = useRef<NodeJS.Timeout | null>(null);

  const handleSelectRecvUnit = (unit: PublicBuildingUnitInfo) => {
    const key = `${unit.dong || ''}_${unit.ho}`;
    setRecvSelectedUnitKey(key);
    const fullHo = `${unit.dong ? unit.dong + ' ' : ''}${unit.ho}`;
    setRecvFloorAndUnit(`${unit.floor} ${fullHo}`);
    setRecvDetailAddress(fullHo);

    // 고객 성명이 비어있고 매도인/임대인인 경우 소유자명 자동 입력
    if (!name.trim() && unit.ownerName) {
      setName(unit.ownerName);
    }

    // 메모에 선택 전유부 정보 상세 기록
    const unitTag = `[대장 전유부: ${fullHo} (${unit.floor}) / 전용: ${unit.exclusiveArea}㎡ (${unit.exclusiveAreaPyeong || +(unit.exclusiveArea * 0.3025).toFixed(1)}평) / 공급: ${unit.supplyArea || unit.exclusiveArea}㎡ / 소유: ${unit.ownerName || '확인요망'}]`;
    setMemo((prev) => (prev ? `${prev}\n${unitTag}` : unitTag));
  };

  const handleRecvRoadAddressChange = (val: string) => {
    setRecvRoadAddress(val);
    setRecvLedgerData(null);
    setRecvSelectedUnitKey(null);
    setLedgerError(null);
    if (debounceAddressRef.current) clearTimeout(debounceAddressRef.current);
    if (!val || val.trim().length < 5) return;
    debounceAddressRef.current = setTimeout(async () => {
      const converted = await convertAddressViaGeocoder(val.trim());
      if (converted && converted.jibunAddress) {
        setRecvJibunAddress(converted.jibunAddress);
      }
    }, 600);
  };

  const handleRecvJibunAddressChange = (val: string) => {
    setRecvJibunAddress(val);
    setRecvLedgerData(null);
    setRecvSelectedUnitKey(null);
    setLedgerError(null);
    if (debounceAddressRef.current) clearTimeout(debounceAddressRef.current);
    if (!val || val.trim().length < 5) return;
    debounceAddressRef.current = setTimeout(async () => {
      const converted = await convertAddressViaGeocoder(val.trim());
      if (converted && converted.roadAddress) {
        setRecvRoadAddress(converted.roadAddress);
      }
    }, 600);
  };

  const handleOpenRecvPostcode = () => {
    openDaumPostcode((result) => {
      setRecvRoadAddress(result.roadAddress);
      setRecvJibunAddress(result.jibunAddress);
      setIsEditingRecvAddress(false);
      setRecvLedgerData(null);
      setRecvSelectedUnitKey(null);
      setLedgerError(null);
    });
  };

  // 대장 정보 불러오기 핸들러 (고객 접수 물건용)
  const fetchCustomerRecvLedger = async () => {
    const target = (recvRoadAddress || recvJibunAddress).trim();
    if (!target) {
      alert('물건 주소(도로명 또는 지번)를 먼저 입력해주세요.');
      return;
    }
    setLoadingLedger(true);
    setLedgerError(null);
    try {
      const typeParam = recvPropertyType ? `&propertyType=${encodeURIComponent(recvPropertyType)}` : '';
      const detailParam = recvDetailAddress ? `&detailAddress=${encodeURIComponent(recvDetailAddress)}` : '';
      const res = await fetch(`/api/public-data/building-ledger?address=${encodeURIComponent(target)}${typeParam}${detailParam}`);
      const data: PublicBuildingLedgerResult = await res.json();
      if (!res.ok) {
        throw new Error((data as any).error || '대장 정보 조회 중 오류가 발생했습니다.');
      }
      setRecvLedgerData(data);
      setRecvSelectedUnitKey(null);
      setRecvSelectedDong('ALL');

      // 상세주소와 일치하는 호실이 있으면 자동 선택
      if (data.isCollectiveBuilding && data.unitList && data.unitList.length > 0 && recvDetailAddress) {
        const cleanD = recvDetailAddress.trim().replace(/\s+/g, '');
        const matched = data.unitList.find(u => {
          const full = `${u.dong || ''}${u.ho}`.replace(/\s+/g, '');
          return cleanD.includes(full) || full.includes(cleanD) || (cleanD.includes(u.ho) && (!u.dong || cleanD.includes(u.dong)));
        });
        if (matched) {
          handleSelectRecvUnit(matched);
        }
      }

      // 자동 연동: 층수/호수
      if (!recvFloorAndUnit && data.floorText) {
        setRecvFloorAndUnit(data.floorText);
      }
      // 주차대수 연동
      if (data.parkingCount !== undefined && data.parkingCount !== null) {
        setRecvParkingCount(String(data.parkingCount));
        setRecvParkingAvailable(data.parkingCount > 0 ? 'YES' : 'NO');
      }
      // 메모에 자동 기록 (이미 기록되지 않은 경우)
      const ledgerTag = `[대장정보: ${data.buildingRegisterUse || '건축물'} / 면적: ${data.buildingArea || 0}㎡ / 층수: ${data.floorText || ''} / 주차: ${data.parkingCount || 0}대 / 소유: ${data.ownerName || '소유자'}]`;
      if (!memo.includes('대장정보')) {
        setMemo((prev) => (prev ? `${prev}\n${ledgerTag}` : ledgerTag));
      }
    } catch (err: any) {
      setLedgerError(err.message || '대장 정보 조회 중 문제가 발생했습니다.');
    } finally {
      setLoadingLedger(false);
    }
  };

  // 2. 희망 조건 기본 항목 (물건 찾음 탐색 모드)
  const [targetPropertyType, setTargetPropertyType] = useState<PropertyType>('APARTMENT');
  const [targetTransactionType, setTargetTransactionType] = useState<TransactionType>('월세');
  const [targetRegion, setTargetRegion] = useState('');
  const [regionReason, setRegionReason] = useState(''); // 희망지역/상권 이유

  // 희망 매물 종류 변경 핸들러: 상가점포, 사무실, 공장, 기타일 때는 전세가 없으므로 월세로 자동 전환
  const handleTargetPropertyTypeChange = (newType: PropertyType) => {
    setTargetPropertyType(newType);
    if (isCommercialOrEtcType(newType) && targetTransactionType === '전세') {
      setTargetTransactionType('월세');
    }
  };

  // 층수 항목
  const [preferredFloor, setPreferredFloor] = useState('1층 선호');

  // 면적 (최소/최대 ㎡ <-> 평 실시간 양방향 자동 환산)
  const [minPreferredArea, setMinPreferredArea] = useState('');
  const [minPreferredAreaPy, setMinPreferredAreaPy] = useState('');
  const [maxPreferredArea, setMaxPreferredArea] = useState('');
  const [maxPreferredAreaPy, setMaxPreferredAreaPy] = useState('');

  // 주차 요건 (매물등록란 형식 반영)
  const [isParkingImpossible, setIsParkingImpossible] = useState(false);
  const [parkingCount, setParkingCount] = useState<string>('');
  const [parkingRequirement, setParkingRequirement] = useState('');

  // 입주 및 오픈 시기 & 이유
  const [moveInTiming, setMoveInTiming] = useState('즉시가능');
  const [moveInReason, setMoveInReason] = useState('');

  // 금액 항목 (매매가 / 전세가 / 보증금 / 월세)
  const [targetPrice, setTargetPrice] = useState('');
  const [targetJeonse, setTargetJeonse] = useState('');
  const [targetDeposit, setTargetDeposit] = useState('');
  const [targetMonthlyRent, setTargetMonthlyRent] = useState('');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [maxBudgetReason, setMaxBudgetReason] = useState('');

  // 공통 심층 상담 체크 사항
  const [nonNegotiableCondition, setNonNegotiableCondition] = useState(''); // 절대로 양보할 수 없는 최우선 조건 하나
  const [negotiableCondition, setNegotiableCondition] = useState(''); // 매물이 정말 좋을 경우 가장 포기하기 쉬운 조건
  const [requirements, setRequirements] = useState('');

  // <상가 전용 심층 상담 항목>
  const [premiumLimit, setPremiumLimit] = useState(''); // 권리금 상한선 (만원)
  const [premiumReason, setPremiumReason] = useState(''); // 권리금 상한 이유
  const [minRequiredArea, setMinRequiredArea] = useState(''); // 최소 필요 면적 (㎡)
  const [minRequiredAreaPy, setMinRequiredAreaPy] = useState(''); // 최소 필요 면적 (평)
  const [minAreaReason, setMinAreaReason] = useState(''); // 최소 필요 면적 이유
  const [previousVisitedProps, setPreviousVisitedProps] = useState(''); // 둘러본 매물 및 계약하지 않은 이유

  // 2-2. 매수인 / 임차인 현재 거주형태 및 대출 계획
  const [residenceType, setResidenceType] = useState<string>(''); // 자가, 전세, 보증금,월세
  const [moveOutPlanDate, setMoveOutPlanDate] = useState<string>(''); // 자가일 경우 이사 예정일
  const [jeonseContractPeriod, setJeonseContractPeriod] = useState<string>(''); // 전세 최초계약기간
  const [jeonseRemainingPeriod, setJeonseRemainingPeriod] = useState<string>(''); // 전세 남은 기간
  const [jeonseRenewalClaimUsed, setJeonseRenewalClaimUsed] = useState<string>(''); // 전세 임차갱신권 행사여부
  const [monthlyContractPeriod, setMonthlyContractPeriod] = useState<string>(''); // 보증금,월세 최초계약기간
  const [monthlyRemainingPeriod, setMonthlyRemainingPeriod] = useState<string>(''); // 보증금,월세 남은 기간
  const [monthlyRenewalClaimUsed, setMonthlyRenewalClaimUsed] = useState<string>(''); // 보증금,월세 임차갱신권 행사여부
  const [loanRequirement, setLoanRequirement] = useState<string>(''); // 매매나 월세일 경우 대출여부

  // UI 상태
  const [copiedBriefing, setCopiedBriefing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Set default manager or populate existing data when modal opens
  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'EDIT' && initialData) {
      setStatus(initialData.status || 'ACTIVE');
      setReceiptDate(
        initialData.receiptDate
          ? new Date(initialData.receiptDate).toISOString().split('T')[0]
          : initialData.createdAt
          ? new Date(initialData.createdAt).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0]
      );
      setName(initialData.name || '');
      setPhone(initialData.phone || '');
      setCarrier((initialData.carrier as MobileCarrier) || 'SK');
      if (initialData.inflowPath) {
        const standardList = ['당근', '직방', '네이버', '직접방문', '워크인', '블로그', '홈페이지', '유선전화', '문자'];
        if (standardList.includes(initialData.inflowPath)) {
          setInflowPathSelect(initialData.inflowPath);
          setInflowPathCustom('');
        } else {
          setInflowPathSelect('직접입력');
          setInflowPathCustom(initialData.inflowPath);
        }
      } else {
        setInflowPathSelect('선택안함');
        setInflowPathCustom('');
      }
      setType((initialData.type as CustomerType) || 'SELLER');
      setSubType(initialData.subType || (initialData.type === 'SELLER' ? '매도인' : '매수인'));
      setMemo(initialData.memo || '');
      setManagerName(initialData.managerName || '개업공인중개사 (대표)');
      setAssignedAgents(Array.isArray(initialData.assignedAgents) ? initialData.assignedAgents : []);

      if (initialData.demands && initialData.demands.length > 0) {
        const d = initialData.demands[0];
        if (d.targetPropertyType) setTargetPropertyType(d.targetPropertyType as PropertyType);
        if (d.targetTransactionType) setTargetTransactionType(d.targetTransactionType as TransactionType);
        if (d.targetRegion) setTargetRegion(d.targetRegion);
        if (d.regionReason) setRegionReason(d.regionReason);
        if (d.preferredFloor) setPreferredFloor(d.preferredFloor);
        const initMinArea = d.minPreferredArea !== undefined && d.minPreferredArea !== null ? d.minPreferredArea : d.preferredArea;
        const initMinAreaPy = d.minPreferredAreaPy !== undefined && d.minPreferredAreaPy !== null ? d.minPreferredAreaPy : d.preferredAreaPy;
        if (initMinArea) setMinPreferredArea(String(initMinArea));
        if (initMinAreaPy) setMinPreferredAreaPy(String(initMinAreaPy));
        if (d.maxPreferredArea) setMaxPreferredArea(String(d.maxPreferredArea));
        if (d.maxPreferredAreaPy) setMaxPreferredAreaPy(String(d.maxPreferredAreaPy));
        if (d.targetPrice) setTargetPrice(String(d.targetPrice));
        if (d.targetJeonse) setTargetJeonse(String(d.targetJeonse));
        if (d.minDeposit) setTargetDeposit(String(d.minDeposit));
        if (d.minMonthlyRent) setTargetMonthlyRent(String(d.minMonthlyRent));
        if (d.maxBudget) setMaxBudget(String(d.maxBudget));
        if (d.maxBudgetReason) setMaxBudgetReason(d.maxBudgetReason);
        if (d.moveInTiming) setMoveInTiming(d.moveInTiming);
        if (d.moveInReason) setMoveInReason(d.moveInReason);
        if (d.residenceType) setResidenceType(d.residenceType);
        if (d.moveOutPlanDate) setMoveOutPlanDate(d.moveOutPlanDate);
        if (d.jeonseContractPeriod) setJeonseContractPeriod(d.jeonseContractPeriod);
        if (d.jeonseRemainingPeriod) setJeonseRemainingPeriod(d.jeonseRemainingPeriod);
        if (d.jeonseRenewalClaimUsed) setJeonseRenewalClaimUsed(d.jeonseRenewalClaimUsed);
        if (d.monthlyContractPeriod) setMonthlyContractPeriod(d.monthlyContractPeriod);
        if (d.monthlyRemainingPeriod) setMonthlyRemainingPeriod(d.monthlyRemainingPeriod);
        if (d.monthlyRenewalClaimUsed) setMonthlyRenewalClaimUsed(d.monthlyRenewalClaimUsed);
        if (d.loanRequirement) setLoanRequirement(d.loanRequirement);
        if (d.nonNegotiableCondition) setNonNegotiableCondition(d.nonNegotiableCondition);
        if (d.negotiableCondition) setNegotiableCondition(d.negotiableCondition);
        if (d.requirements) setRequirements(d.requirements);
      }

      // 접수 물건 가격 및 조정가능 가격 로드 (매도인/임대인/임차인(권리금))
      const linkedProp = initialData.properties && initialData.properties.length > 0 ? initialData.properties[0] : null;
      const effectiveTxType = initialData.transactionType || linkedProp?.transactionType || (initialData.type === 'SELLER' ? '매매' : '월세');
      setRecvTransactionType(effectiveTxType);

      const effectivePrice = initialData.price !== undefined && initialData.price !== null ? initialData.price : linkedProp?.price;
      if (effectivePrice !== undefined && effectivePrice !== null) setRecvPrice(String(effectivePrice));

      const effectiveNegoPrice = initialData.negotiablePrice !== undefined && initialData.negotiablePrice !== null ? initialData.negotiablePrice : linkedProp?.negotiablePrice;
      if (effectiveNegoPrice !== undefined && effectiveNegoPrice !== null) setRecvNegoPrice(String(effectiveNegoPrice));

      const effectiveDeposit = initialData.deposit !== undefined && initialData.deposit !== null ? initialData.deposit : linkedProp?.deposit;
      if (effectiveDeposit !== undefined && effectiveDeposit !== null) {
        if (effectiveTxType === '전세') setRecvJeonse(String(effectiveDeposit));
        else setRecvDeposit(String(effectiveDeposit));
      }

      const effectiveNegoDeposit = initialData.negotiableDeposit !== undefined && initialData.negotiableDeposit !== null ? initialData.negotiableDeposit : linkedProp?.negotiableDeposit;
      if (effectiveNegoDeposit !== undefined && effectiveNegoDeposit !== null) {
        if (effectiveTxType === '전세') setRecvNegoJeonse(String(effectiveNegoDeposit));
        else setRecvNegoDeposit(String(effectiveNegoDeposit));
      }

      const effectiveMonthlyRent = initialData.monthlyRent !== undefined && initialData.monthlyRent !== null ? initialData.monthlyRent : linkedProp?.monthlyRent;
      if (effectiveMonthlyRent !== undefined && effectiveMonthlyRent !== null) setRecvMonthlyRent(String(effectiveMonthlyRent));

      const effectiveNegoMonthlyRent = initialData.negotiableMonthlyRent !== undefined && initialData.negotiableMonthlyRent !== null ? initialData.negotiableMonthlyRent : linkedProp?.negotiableMonthlyRent;
      if (effectiveNegoMonthlyRent !== undefined && effectiveNegoMonthlyRent !== null) setRecvNegoMonthlyRent(String(effectiveNegoMonthlyRent));

      const effectivePremium = initialData.premium !== undefined && initialData.premium !== null ? initialData.premium : (linkedProp?.storeDetail?.premium || undefined);
      if (effectivePremium !== undefined && effectivePremium !== null) setRecvPremium(String(effectivePremium));

      const effectiveNegoPremium = initialData.negotiablePremium !== undefined && initialData.negotiablePremium !== null ? initialData.negotiablePremium : undefined;
      if (effectiveNegoPremium !== undefined && effectiveNegoPremium !== null) setRecvNegoPremium(String(effectiveNegoPremium));
    } else {
      setStatus('ACTIVE');
      setReceiptDate(new Date().toISOString().split('T')[0]);
      setName('');
      setPhone('');
      setCarrier('SK');
      setInflowPathSelect('선택안함');
      setInflowPathCustom('');
      setType(defaultGroup === 'RECEIVED' ? 'SELLER' : 'BUYER');
      setSubType(defaultGroup === 'RECEIVED' ? '매도인' : '매수인');
      setMemo('');
      setManagerName(
        currentUser?.role === 'AGENT' && currentUser?.name 
          ? currentUser.name 
          : '개업공인중개사 (대표)'
      );
      setAssignedAgents([]);

      // [물건 접수] 매도/임대 물건 상태 완전 초기화 (이전 대장 및 물건 정보 잔류 방지)
      setRecvPropertyType('APARTMENT');
      setRecvTransactionType('매매');
      setRecvPrice('');
      setRecvJeonse('');
      setRecvDeposit('');
      setRecvMonthlyRent('');
      setRecvPremium('');
      setRecvNegoPrice('');
      setRecvNegoJeonse('');
      setRecvNegoDeposit('');
      setRecvNegoMonthlyRent('');
      setRecvNegoPremium('');
      setRecvFloorAndUnit('');
      setRecvMoveInTiming('즉시가능');
      setRecvRoadAddress('');
      setRecvJibunAddress('');
      setRecvDetailAddress('');
      setRecvDealSupport('');
      setRecvIsEmpty(false);
      setRecvEmptyPeriod('');
      setRecvPreviousBusiness('');
      setRecvPetAllowed('YES');
      setRecvForeignerAllowed('YES');
      setRecvParkingAvailable('YES');
      setRecvParkingCount('');
      setRecvRestrictedBusinesses('');
      setRecvLedgerData(null);
      setLedgerError(null);

      // [물건 찾음] 매수/임차 희망 조건 상태 완전 초기화
      setTargetPropertyType('APARTMENT');
      setTargetTransactionType(defaultGroup === 'RECEIVED' ? '매매' : '월세');
      setTargetRegion('');
      setRegionReason('');
      setMinBudget('');
      setMaxBudget('');
      setMaxBudgetReason('');
      setTargetPrice('');
      setTargetJeonse('');
      setTargetDeposit('');
      setTargetMonthlyRent('');
      setPreferredFloor('');
      setMinPreferredArea('');
      setMinPreferredAreaPy('');
      setMaxPreferredArea('');
      setMaxPreferredAreaPy('');
      setParkingRequirement('');
      setMoveInTiming('즉시가능');
      setMoveInReason('');
      setResidenceType('');
      setMoveOutPlanDate('');
      setJeonseContractPeriod('');
      setJeonseRemainingPeriod('');
      setJeonseRenewalClaimUsed('');
      setMonthlyContractPeriod('');
      setMonthlyRemainingPeriod('');
      setMonthlyRenewalClaimUsed('');
      setLoanRequirement('');
      setNonNegotiableCondition('');
      setNegotiableCondition('');
      setPremiumLimit('');
      setPremiumReason('');
      setMinRequiredArea('');
      setMinRequiredAreaPy('');
      setMinAreaReason('');
      setPreviousVisitedProps('');
      setRequirements('');
    }

    setIsAddingAgent(false);
    setNewAgentInput('');
  }, [isOpen, mode, initialData, currentUser, defaultGroup]);

  // 면적 양방향 환산 핸들러 (최소 / 최대)
  const handleMinAreaSqmChange = (val: string) => {
    setMinPreferredArea(val);
    if (!val || isNaN(parseFloat(val))) {
      setMinPreferredAreaPy('');
    } else {
      const py = (parseFloat(val) / 3.305785).toFixed(1);
      setMinPreferredAreaPy(py);
    }
  };

  const handleMinAreaPyChange = (val: string) => {
    setMinPreferredAreaPy(val);
    if (!val || isNaN(parseFloat(val))) {
      setMinPreferredArea('');
    } else {
      const sqm = (parseFloat(val) * 3.305785).toFixed(1);
      setMinPreferredArea(sqm);
    }
  };

  const handleMaxAreaSqmChange = (val: string) => {
    setMaxPreferredArea(val);
    if (!val || isNaN(parseFloat(val))) {
      setMaxPreferredAreaPy('');
    } else {
      const py = (parseFloat(val) / 3.305785).toFixed(1);
      setMaxPreferredAreaPy(py);
    }
  };

  const handleMaxAreaPyChange = (val: string) => {
    setMaxPreferredAreaPy(val);
    if (!val || isNaN(parseFloat(val))) {
      setMaxPreferredArea('');
    } else {
      const sqm = (parseFloat(val) * 3.305785).toFixed(1);
      setMaxPreferredArea(sqm);
    }
  };

  const setQuickAreaRange = (minPyVal: string, maxPyVal: string) => {
    if (minPyVal) {
      handleMinAreaPyChange(minPyVal);
    } else {
      setMinPreferredArea('');
      setMinPreferredAreaPy('');
    }
    if (maxPyVal) {
      handleMaxAreaPyChange(maxPyVal);
    } else {
      setMaxPreferredArea('');
      setMaxPreferredAreaPy('');
    }
  };

  // 상가 최소 면적 양방향 환산 핸들러
  const handleStoreMinAreaSqmChange = (val: string) => {
    setMinRequiredArea(val);
    if (!val || isNaN(parseFloat(val))) {
      setMinRequiredAreaPy('');
    } else {
      const py = (parseFloat(val) / 3.305785).toFixed(1);
      setMinRequiredAreaPy(py);
    }
  };

  const handleStoreMinAreaPyChange = (val: string) => {
    setMinRequiredAreaPy(val);
    if (!val || isNaN(parseFloat(val))) {
      setMinRequiredArea('');
    } else {
      const sqm = (parseFloat(val) * 3.305785).toFixed(1);
      setMinRequiredArea(sqm);
    }
  };

  if (!isOpen) return null;

  const isSearching = type === 'BUYER' || type === 'LESSEE';

  // 주차 요건 종합 텍스트
  const getFullParkingSummary = () => {
    if (isParkingImpossible) return '주차 무관 / 필요없음';
    const parts: string[] = [];
    if (parkingCount) parts.push(`최소 ${parkingCount}대 필수`);
    if (parkingRequirement) parts.push(parkingRequirement);
    return parts.length > 0 ? parts.join(', ') : '주차 조건 협의';
  };

  // 예산/금액 요약 텍스트
  const getBudgetSummary = () => {
    if (targetTransactionType === '매매') {
      return targetPrice ? `매매 ${formatKoreanMoney(targetPrice)}` : '매매가 협의';
    } else if (targetTransactionType === '전세') {
      return targetJeonse ? `전세 ${formatKoreanMoney(targetJeonse)}` : '전세가 협의';
    } else {
      const dep = targetDeposit ? `보증금 ${formatKoreanMoney(targetDeposit)}` : '보증금 협의';
      const rent = targetMonthlyRent ? `월세 ${formatKoreanMoney(targetMonthlyRent)}` : '월세 협의';
      return `${dep} / ${rent}`;
    }
  };

  // 실시간 고객 상담 브리핑 낭독 가이드 대본 생성
  const generateBriefingScript = () => {
    const custName = name.trim() || '고객';
    const propTypeLabel = PROPERTY_TYPE_LABELS[targetPropertyType] || '매물';
    const regionText = targetRegion.trim() ? `'${targetRegion.trim()}'` : '원하시는 지역';
    const regionReasonText = regionReason.trim() ? ` (선정 이유: ${regionReason.trim()})` : '';
    const floorText = preferredFloor ? `'${preferredFloor}'` : '층수 무관';
    let areaText = '적정 면적';
    if (minPreferredAreaPy && maxPreferredAreaPy) {
      areaText = `'${minPreferredAreaPy}평 ~ ${maxPreferredAreaPy}평 (${minPreferredArea}㎡ ~ ${maxPreferredArea}㎡)'`;
    } else if (minPreferredAreaPy) {
      areaText = `'최소 ${minPreferredAreaPy}평 (${minPreferredArea}㎡) 이상'`;
    } else if (maxPreferredAreaPy) {
      areaText = `'최대 ${maxPreferredAreaPy}평 (${maxPreferredArea}㎡) 이하'`;
    } else if (minPreferredArea) {
      areaText = `'최소 ${minPreferredArea}㎡ 이상'`;
    }
    const budgetText = getBudgetSummary();
    const parkingText = getFullParkingSummary();
    const timingText = moveInTiming ? `'${moveInTiming}'` : '협의';
    const timingReasonText = moveInReason.trim() ? ` (사유: ${moveInReason.trim()})` : '';

    let script = `"${custName}님, 지금까지 말씀해주신 조건을 제가 종합하여 소리 내어 확인해 드리겠습니다.\n\n`;
    script += `1. 찾으시는 물건은 [${regionText}${regionReasonText}] 부근의 [${propTypeLabel}] [${targetTransactionType}] 매물입니다.\n`;
    script += `2. 층수는 [${floorText}], 실면적은 [${areaText}], 주차는 [${parkingText}] 조건을 희망하십니다.\n`;
    script += `3. 예산은 [${budgetText}] 수준이며, 입주/오픈은 [${timingText}${timingReasonText}]을 목표로 하고 계십니다.\n`;

    if (residenceType) {
      let resDesc = `현재 [${residenceType}] 거주 중`;
      if (residenceType === '자가' && moveOutPlanDate) resDesc += ` (이사 예정: ${moveOutPlanDate})`;
      else if (residenceType === '전세' && (jeonseContractPeriod || jeonseRemainingPeriod)) resDesc += ` (계약: ${jeonseContractPeriod || ''}, 잔여: ${jeonseRemainingPeriod || ''})`;
      else if (residenceType === '보증금,월세' && (monthlyContractPeriod || monthlyRemainingPeriod)) resDesc += ` (계약: ${monthlyContractPeriod || ''}, 잔여: ${monthlyRemainingPeriod || ''})`;
      script += `4. 현재 거주 형태는 [${resDesc}]이시며`;
      if (loanRequirement) script += `, 자금은 [${loanRequirement}] 계획이십니다.\n`;
      else script += `입니다.\n`;
    } else if (loanRequirement) {
      script += `4. 자금 대출 계획은 [${loanRequirement}]입니다.\n`;
    }

    if (targetPropertyType === 'STORE') {
      if (premiumLimit) {
        script += `4. 상가 권리금은 [최대 ${formatKoreanMoney(premiumLimit)} 이내]${premiumReason ? ` (${premiumReason})` : ''}를 상한선으로 보시며,\n`;
      }
      if (minRequiredAreaPy || minRequiredArea) {
        script += `5. 영업에 필요한 최소 실면적은 [최소 ${minRequiredAreaPy ? minRequiredAreaPy + '평' : minRequiredArea + '㎡'}]${minAreaReason ? ` (${minAreaReason})` : ''}입니다.\n`;
      }
    }

    if (nonNegotiableCondition.trim()) {
      script += `★ 특히 여러 조건 중에서도 [${nonNegotiableCondition.trim()}] 조건을 '절대로 양보할 수 없는 최우선 1순위 조건'으로 꼽아주셨습니다.\n`;
    }

    if (negotiableCondition.trim()) {
      script += `★ 반면에 매물이 정말 마음에 든다면 [${negotiableCondition.trim()}] 부분은 '가장 유연하게 양보하거나 조율할 수 있는 조건'으로 말씀해 주셨습니다.\n\n`;
    }

    script += `제가 정리해 드린 상담 내용이 손님께서 생각하신 조건과 정확히 일치하실까요?"`;
    return script;
  };

  const handleCopyBriefing = () => {
    const text = generateBriefingScript();
    navigator.clipboard.writeText(text);
    setCopiedBriefing(true);
    setTimeout(() => setCopiedBriefing(false), 2500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      setErrorMsg('고객명을 입력해주세요.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('전화번호를 입력해주세요.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const group = isSearching ? 'SEARCHING' : 'RECEIVED';
    const finalInflowPath = inflowPathSelect === '직접입력'
      ? inflowPathCustom.trim()
      : (inflowPathSelect === '선택안함' ? '' : inflowPathSelect);

    const payload: any = {
      name: name.trim(),
      carrier: isSearching ? undefined : carrier,
      phone: phone.trim(),
      type,
      subType,
      inflowPath: finalInflowPath || undefined,
      group,
      status,
      receiptDate,
      memo: memo.trim() || undefined,
      managerName: managerName || '개업공인중개사 (대표)',
      assignedAgents,
      createdById: currentUser?.id,
      creatorName: currentUser?.name,
      currentUser,
    };

    if (!isSearching) {
      payload.transactionType = recvTransactionType;
      payload.price = recvPrice ? parseFloat(recvPrice) : undefined;
      payload.negotiablePrice = recvNegoPrice ? parseFloat(recvNegoPrice) : undefined;
      payload.deposit = recvTransactionType === '전세' ? (recvJeonse ? parseFloat(recvJeonse) : undefined) : (recvDeposit ? parseFloat(recvDeposit) : undefined);
      payload.negotiableDeposit = recvTransactionType === '전세' ? (recvNegoJeonse ? parseFloat(recvNegoJeonse) : undefined) : (recvNegoDeposit ? parseFloat(recvNegoDeposit) : undefined);
      payload.monthlyRent = recvMonthlyRent ? parseFloat(recvMonthlyRent) : undefined;
      payload.negotiableMonthlyRent = recvNegoMonthlyRent ? parseFloat(recvNegoMonthlyRent) : undefined;
      payload.premium = recvPremium ? parseFloat(recvPremium) : undefined;
      payload.negotiablePremium = recvNegoPremium ? parseFloat(recvNegoPremium) : undefined;

      payload.receivedDetail = {
        propertyType: recvPropertyType,
        transactionType: recvTransactionType,
        price: recvPrice ? parseFloat(recvPrice) : undefined,
        jeonse: recvJeonse ? parseFloat(recvJeonse) : undefined,
        deposit: recvDeposit ? parseFloat(recvDeposit) : undefined,
        monthlyRent: recvMonthlyRent ? parseFloat(recvMonthlyRent) : undefined,
        premium: recvPremium ? parseFloat(recvPremium) : undefined,
        negotiablePrice: recvNegoPrice ? parseFloat(recvNegoPrice) : undefined,
        negotiableJeonse: recvNegoJeonse ? parseFloat(recvNegoJeonse) : undefined,
        negotiableDeposit: recvNegoDeposit ? parseFloat(recvNegoDeposit) : undefined,
        negotiableMonthlyRent: recvNegoMonthlyRent ? parseFloat(recvNegoMonthlyRent) : undefined,
        negotiablePremium: recvNegoPremium ? parseFloat(recvNegoPremium) : undefined,
        floorAndUnit: recvFloorAndUnit.trim() || undefined,
        moveInTiming: recvMoveInTiming.trim() || undefined,
        roadAddress: recvRoadAddress.trim() || undefined,
        jibunAddress: recvJibunAddress.trim() || undefined,
        detailAddress: recvDetailAddress.trim() || undefined,
        dealSupportDetails: recvDealSupport.trim() || undefined,
        isEmpty: recvIsEmpty,
        emptyPeriodOrMoveOutDate: recvEmptyPeriod.trim() || undefined,
        previousBusiness: recvPreviousBusiness.trim() || undefined,
        petAllowed: recvPetAllowed,
        foreignerAllowed: recvForeignerAllowed,
        parkingAvailable: recvParkingAvailable,
        parkingDetails: recvParkingCount.trim() || undefined,
        restrictedBusinesses: recvRestrictedBusinesses.trim() || undefined,
      };

      // 고객 상담 메모에 물건 접수 주요 정보 자동 보존
      const recvSummaryParts: string[] = [];
      if (recvRoadAddress || recvJibunAddress) recvSummaryParts.push(`소재지: ${recvRoadAddress || recvJibunAddress} ${recvDetailAddress}`.trim());
      if (recvFloorAndUnit) recvSummaryParts.push(`층/호수: ${recvFloorAndUnit}`);
      if (recvPrice) recvSummaryParts.push(`희망매매: ${formatKoreanMoney(recvPrice)}`);
      if (recvDeposit || recvMonthlyRent) recvSummaryParts.push(`보증금/월세: ${formatKoreanMoney(recvDeposit)}/${formatKoreanMoney(recvMonthlyRent)}`);
      if (recvPremium) recvSummaryParts.push(`권리금: ${formatKoreanMoney(recvPremium)}`);
      if (recvDealSupport) recvSummaryParts.push(`거래지원: ${recvDealSupport}`);
      if (recvIsEmpty) recvSummaryParts.push(`공실(전업종: ${recvPreviousBusiness || '미상'})`);
      if (recvRestrictedBusinesses) recvSummaryParts.push(`임차거부업종: ${recvRestrictedBusinesses}`);

      if (recvSummaryParts.length > 0) {
        const extraNote = `\n[접수물건 정보] ${recvSummaryParts.join(' | ')}`;
        payload.memo = payload.memo ? `${payload.memo}${extraNote}` : extraNote.trim();
      }
    } else {
      payload.demand = {
        targetPropertyType,
        targetTransactionType,
        targetRegion: targetRegion.trim() || undefined,
        regionReason: regionReason.trim() || undefined,
        maxBudget: maxBudget ? parseFloat(maxBudget) : undefined,
        maxBudgetReason: maxBudgetReason.trim() || undefined,
        targetPrice: targetPrice ? parseFloat(targetPrice) : undefined,
        targetJeonse: targetJeonse ? parseFloat(targetJeonse) : undefined,
        minDeposit: targetDeposit ? parseFloat(targetDeposit) : undefined,
        maxDeposit: targetDeposit ? parseFloat(targetDeposit) : undefined,
        minMonthlyRent: targetMonthlyRent ? parseFloat(targetMonthlyRent) : undefined,
        maxMonthlyRent: targetMonthlyRent ? parseFloat(targetMonthlyRent) : undefined,
        preferredFloor: preferredFloor.trim() || undefined,
        minPreferredArea: minPreferredArea ? parseFloat(minPreferredArea) : undefined,
        minPreferredAreaPy: minPreferredAreaPy ? parseFloat(minPreferredAreaPy) : undefined,
        maxPreferredArea: maxPreferredArea ? parseFloat(maxPreferredArea) : undefined,
        maxPreferredAreaPy: maxPreferredAreaPy ? parseFloat(maxPreferredAreaPy) : undefined,
        preferredArea: minPreferredArea ? parseFloat(minPreferredArea) : (maxPreferredArea ? parseFloat(maxPreferredArea) : undefined),
        preferredAreaPy: minPreferredAreaPy ? parseFloat(minPreferredAreaPy) : (maxPreferredAreaPy ? parseFloat(maxPreferredAreaPy) : undefined),
        parkingRequirement: getFullParkingSummary(),
        moveInTiming: moveInTiming.trim() || undefined,
        moveInReason: moveInReason.trim() || undefined,
        residenceType: residenceType.trim() || undefined,
        moveOutPlanDate: moveOutPlanDate.trim() || undefined,
        jeonseContractPeriod: jeonseContractPeriod.trim() || undefined,
        jeonseRemainingPeriod: jeonseRemainingPeriod.trim() || undefined,
        jeonseRenewalClaimUsed: jeonseRenewalClaimUsed.trim() || undefined,
        monthlyContractPeriod: monthlyContractPeriod.trim() || undefined,
        monthlyRemainingPeriod: monthlyRemainingPeriod.trim() || undefined,
        monthlyRenewalClaimUsed: monthlyRenewalClaimUsed.trim() || undefined,
        loanRequirement: loanRequirement.trim() || undefined,
        nonNegotiableCondition: nonNegotiableCondition.trim() || undefined,
        negotiableCondition: negotiableCondition.trim() || undefined,
        premiumLimit: premiumLimit ? parseFloat(premiumLimit) : undefined,
        premiumReason: premiumReason.trim() || undefined,
        minRequiredArea: minRequiredArea ? parseFloat(minRequiredArea) : undefined,
        minRequiredAreaPy: minRequiredAreaPy ? parseFloat(minRequiredAreaPy) : undefined,
        minAreaReason: minAreaReason.trim() || undefined,
        previousVisitedProps: previousVisitedProps.trim() || undefined,
        requirements: requirements.trim() || undefined,
      };
    }

    const localCusts = getCustomCustomers();
    const cleanPhoneDigits = phone.trim().replace(/[^0-9]/g, '');
    const cleanName = name.trim();

    let existingCustMatch = (mode === 'EDIT' && initialData?.id)
      ? localCusts.find((c: CustomerItem) => c.id === initialData.id)
      : null;

    if (!existingCustMatch && cleanPhoneDigits.length >= 8 && cleanPhoneDigits !== '01000000000') {
      existingCustMatch = localCusts.find((c: CustomerItem) => (c.phone ? c.phone.replace(/[^0-9]/g, '') : '') === cleanPhoneDigits) || null;
    }
    if (!existingCustMatch && cleanName) {
      existingCustMatch = localCusts.find((c: CustomerItem) => (c.name || '').trim() === cleanName) || null;
    }

    if (existingCustMatch?.id || (mode === 'EDIT' && initialData?.id)) {
      payload.id = existingCustMatch?.id || initialData?.id;
    }

    const finalCustId = existingCustMatch?.id || (mode === 'EDIT' && initialData?.id ? initialData.id : `cust-${Date.now()}`);
    const fallbackSavedCustomer: CustomerItem = {
      id: finalCustId,
      name: payload.name,
      carrier: payload.carrier,
      phone: payload.phone,
      type: payload.type,
      subType: payload.subType,
      inflowPath: payload.inflowPath,
      group: payload.group,
      status: payload.status,
      receiptDate: payload.receiptDate,
      memo: payload.memo,
      price: payload.price,
      negotiablePrice: payload.negotiablePrice,
      deposit: payload.deposit,
      negotiableDeposit: payload.negotiableDeposit,
      monthlyRent: payload.monthlyRent,
      negotiableMonthlyRent: payload.negotiableMonthlyRent,
      premium: payload.premium,
      negotiablePremium: payload.negotiablePremium,
      transactionType: payload.transactionType,
      receivedDetail: payload.receivedDetail,
      managerName: payload.managerName,
      assignedAgents: payload.assignedAgents,
      createdById: currentUser?.id,
      creatorName: currentUser?.name,
      createdAt: existingCustMatch?.createdAt || (mode === 'EDIT' && initialData?.createdAt ? initialData.createdAt : new Date().toISOString()),
      updatedAt: new Date().toISOString(),
      demands: payload.demand ? [{
        id: (initialData?.demands && initialData.demands[0]?.id) || (existingCustMatch?.demands && existingCustMatch.demands[0]?.id) || `dem-${Date.now()}`,
        customerId: finalCustId,
        targetPropertyType: payload.demand.targetPropertyType,
        targetTransactionType: payload.demand.targetTransactionType,
        targetRegion: payload.demand.targetRegion,
        regionReason: payload.demand.regionReason,
        maxBudget: payload.demand.maxBudget,
        maxBudgetReason: payload.demand.maxBudgetReason,
        targetPrice: payload.demand.targetPrice,
        targetJeonse: payload.demand.targetJeonse,
        minDeposit: payload.demand.minDeposit,
        maxDeposit: payload.demand.maxDeposit,
        minMonthlyRent: payload.demand.minMonthlyRent,
        maxMonthlyRent: payload.demand.maxMonthlyRent,
        preferredFloor: payload.demand.preferredFloor,
        minPreferredArea: payload.demand.minPreferredArea,
        minPreferredAreaPy: payload.demand.minPreferredAreaPy,
        maxPreferredArea: payload.demand.maxPreferredArea,
        maxPreferredAreaPy: payload.demand.maxPreferredAreaPy,
        preferredArea: payload.demand.preferredArea,
        preferredAreaPy: payload.demand.preferredAreaPy,
        parkingRequirement: payload.demand.parkingRequirement,
        moveInTiming: payload.demand.moveInTiming,
        moveInReason: payload.demand.moveInReason,
        nonNegotiableCondition: payload.demand.nonNegotiableCondition,
        negotiableCondition: payload.demand.negotiableCondition,
        premiumLimit: payload.demand.premiumLimit,
        premiumReason: payload.demand.premiumReason,
        minRequiredArea: payload.demand.minRequiredArea,
        minRequiredAreaPy: payload.demand.minRequiredAreaPy,
        minAreaReason: payload.demand.minAreaReason,
        previousVisitedProps: payload.demand.previousVisitedProps,
        requirements: payload.demand.requirements,
        status: 'ACTIVE',
        createdAt: (initialData?.demands && initialData.demands[0]?.createdAt) || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }] : undefined,
    };

    try {
      const isUpdating = Boolean(existingCustMatch?.id || (mode === 'EDIT' && initialData?.id));
      const res = await fetch('/api/customers', {
        method: isUpdating ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': currentUser?.role || '',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.name || ''),
          'x-user-can-access-all': currentUser?.canAccessAllData ? 'true' : 'false',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '고객 등록 또는 수정에 실패했습니다.');
      }
      const finalSaved = { ...fallbackSavedCustomer, ...data };
      saveCustomCustomer(finalSaved);
      alert(isUpdating ? '고객 정보가 성공적으로 수정되었습니다. (서버 DB 즉시 반영 완료)' : '신규 고객이 성공적으로 등록되었습니다. (서버 DB 즉시 반영 완료)');
      onSuccess(finalSaved);
      onClose();
    } catch (err: any) {
      console.error('Customer API save error:', err);
      saveCustomCustomer(fallbackSavedCustomer);
      alert(`⚠️ 서버 DB 저장 중 오류가 발생하여 이 PC에만 임시 보관되었습니다.\n사유: ${err?.message || '네트워크/권한 오류'}\n(다른 컴퓨터에 반영하려면 다시 저장하거나 동기화를 확인해주세요.)`);
      onSuccess(fallbackSavedCustomer);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-indigo-50/40 to-blue-50/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-600 text-white shadow-xs">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {mode === 'EDIT' ? '고객 정보 및 상담 내용 수정' : '신규 고객 및 심층 상담장 등록'}
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                  {isSearching ? '🎯 매수 / 임차 상담 모드' : '📋 물건 접수 모드'}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                {mode === 'EDIT'
                  ? '지정된 권한자 및 개업공인중개사(대표)만 수정할 수 있습니다.'
                  : '고객 기본 인적사항과 함께 희망 조건, 양보 불가 1순위 조건, 실시간 브리핑 가이드를 작성합니다.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form id="customer-form" onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            
            {/* ────────────────────────────────────────────────────────── */}
            {/* 섹션 1. 고객 구분 및 기본 정보 */}
            {/* ────────────────────────────────────────────────────────── */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-4 shadow-2xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  고객 그룹 및 구분 *
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {/* [물건 접수] 매도/임대인/임차인(권리금원함) */}
                  <div className={`p-3 rounded-xl border-2 transition-all ${
                    !isSearching ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20' : 'border-slate-200 bg-slate-50/70'
                  }`}>
                    <span className="text-xs font-black text-blue-900 block mb-2 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      [물건 접수] 매도인 / 임대인 / 임차인(권리금원함)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => { setType('SELLER'); setSubType('SELLER'); }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          type === 'SELLER' && subType !== 'LESSEE_PREMIUM'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        매도인
                      </button>
                      <button
                        type="button"
                        onClick={() => { setType('LESSOR'); setSubType('LESSOR'); }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          type === 'LESSOR' && subType !== 'LESSEE_PREMIUM'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        임대인
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setType('LESSOR');
                          setSubType('LESSEE_PREMIUM');
                          if (recvPropertyType !== 'STORE' && recvPropertyType !== 'OFFICE') {
                            setRecvPropertyType('STORE');
                          }
                          setRecvTransactionType('월세');
                        }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          subType === 'LESSEE_PREMIUM'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-blue-800 border-blue-300 hover:bg-blue-100/50'
                        }`}
                      >
                        임차인(권리금)
                      </button>
                    </div>
                  </div>

                  {/* [물건 찾음] 매수/임차인/임차인(권리금가능) */}
                  <div className={`p-3 rounded-xl border-2 transition-all ${
                    isSearching ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20' : 'border-slate-200 bg-slate-50/70'
                  }`}>
                    <span className="text-xs font-black text-indigo-900 block mb-2 flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-indigo-600" />
                      [물건 찾음] 매수인 / 임차인 / 임차인(권리금가능)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => { setType('BUYER'); setSubType('BUYER'); }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          type === 'BUYER' && subType !== 'LESSEE_PREMIUM_OK'
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        매수인
                      </button>
                      <button
                        type="button"
                        onClick={() => { setType('LESSEE'); setSubType('LESSEE'); }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          type === 'LESSEE' && subType !== 'LESSEE_PREMIUM_OK'
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        임차인
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setType('LESSEE');
                          setSubType('LESSEE_PREMIUM_OK');
                          if (targetPropertyType !== 'STORE' && targetPropertyType !== 'OFFICE') {
                            setTargetPropertyType('STORE');
                          }
                          setTargetTransactionType('월세');
                        }}
                        className={`py-2 px-1 text-xs font-bold rounded-lg border transition-all text-center ${
                          subType === 'LESSEE_PREMIUM_OK'
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-white text-indigo-800 border-indigo-300 hover:bg-indigo-100/50'
                        }`}
                      >
                        임차인(권리금가능)
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 고객 기본 인적사항 & 접수일자 & 문의경로 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">고객명 *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="예: 홍길동"
                    required
                    className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">전화번호 *</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="예: 010-1234-5678"
                    required
                    className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>접수일자 *</span>
                  </label>
                  <input
                    type="date"
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                    required
                    className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold text-slate-800"
                  />
                </div>

                <div>
                  {!isSearching ? (
                    <>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        통신사 (매도/임대인)
                      </label>
                      <select
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value as MobileCarrier)}
                        className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold text-slate-800"
                      >
                        {CARRIER_OPTIONS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        상담 구분
                      </label>
                      <div className="text-xs px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-bold text-slate-700 truncate">
                        {subType === 'LESSEE_PREMIUM_OK' ? '임차인 권리금가능' : (type === 'BUYER' ? '매수인' : '임차인')}
                      </div>
                    </>
                  )}
                </div>

                {/* 접수경로 (당근, 직방, 네이버, 직접방문, 워크인, 블로그, 홈페이지, 유선전화, 문자, 직접입력) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span>접수경로</span>
                    <span className="text-[10px] text-blue-600 font-normal">광고/유입</span>
                  </label>
                  <select
                    value={inflowPathSelect}
                    onChange={(e) => setInflowPathSelect(e.target.value)}
                    className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-semibold text-slate-800"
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
              </div>

              {/* 진행상태 선택 (상담/계약 완료 처리) */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  <span>상담 및 고객 진행상태 선택</span>
                  <span className="text-[11px] font-normal text-slate-500">(완료 선택 시 목록 및 상세에서 완료 표시 및 스탬프 표시)</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setStatus('ACTIVE')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all flex items-center justify-center gap-1.5 ${
                      status === 'ACTIVE'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-500/20'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-300 inline-block"></span>
                    <span>🟢 진행중 (상담/탐색)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('COMPLETED')}
                    className={`py-2 px-3 text-xs font-black rounded-lg border transition-all flex items-center justify-center gap-1.5 ${
                      status === 'COMPLETED'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-500/30'
                        : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>🔴 상담 및 계약 완료</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('HOLD')}
                    className={`py-2 px-3 text-xs font-bold rounded-lg border transition-all flex items-center justify-center gap-1.5 ${
                      status === 'HOLD'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-500/20'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-300 inline-block"></span>
                    <span>🟡 보류 / 대기</span>
                  </button>
                </div>
              </div>

              {/* 담당 권한자 (관리 주체) 공통 섹션 */}
              <div className="p-3 bg-slate-50/90 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    <span>고객 담당 권한자 (관리 주체) *</span>
                  </label>
                  {!isAddingAgent && (
                    <button
                      type="button"
                      onClick={() => setIsAddingAgent(true)}
                      className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>＋ 새 권한자 지정/추가</span>
                    </button>
                  )}
                </div>

                {/* 인라인 새 담당 권한자 직접 추가 폼 */}
                {isAddingAgent && (
                  <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg space-y-1.5 animate-in fade-in duration-150">
                    <div className="text-[11px] font-bold text-blue-900">지정할 담당 권한자명:</div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newAgentInput}
                        onChange={(e) => setNewAgentInput(e.target.value)}
                        placeholder="권한자 이름 (예: 박소공 실장, 김과장)"
                        className="flex-1 text-xs px-2.5 py-1.5 bg-white border border-blue-300 rounded-md focus:ring-2 focus:ring-blue-500 font-bold text-slate-900"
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
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-md cursor-pointer"
                      >
                        지정
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingAgent(false);
                          setNewAgentInput('');
                        }}
                        className="px-2.5 py-1.5 bg-white border border-slate-300 text-slate-600 text-xs font-bold rounded-md cursor-pointer"
                      >
                        취소
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    className="flex-1 text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-bold text-slate-900 cursor-pointer"
                  >
                    <option value="개업공인중개사 (대표)">👑 개업공인중개사 (대표)</option>
                    <option value="사무실">🏢 사무실 (공용/워크인)</option>
                    {availableAgents
                      .filter((agent) => agent !== '개업공인중개사 (대표)' && agent !== '사무실')
                      .map((agent) => (
                        <option key={agent} value={agent}>👤 {agent}</option>
                      ))}
                  </select>

                  <span className={`px-2.5 py-1 rounded text-xs font-black border shrink-0 text-center ${
                    managerName === '개업공인중개사 (대표)'
                      ? 'bg-purple-100 text-purple-900 border-purple-300'
                      : managerName === '사무실'
                      ? 'bg-slate-100 text-slate-800 border-slate-300'
                      : 'bg-blue-100 text-blue-900 border-blue-300'
                  }`}>
                    {managerName === '개업공인중개사 (대표)' ? '👑 개업공인중개사 (대표)' : managerName === '사무실' ? '🏢 사무실 (공용)' : `👤 ${managerName} 전담`}
                  </span>
                </div>

                {/* 추가 지정 권한자 (복수 선택 지원) */}
                <div className="pt-2 border-t border-slate-200 mt-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                      <span>👥 함께 관리할 추가 권한자 (복수 지정)</span>
                    </span>
                    <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                      {assignedAgents.length > 0 ? `${assignedAgents.length}명 추가 지정됨` : '선택사항'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight">
                    개업공인중개사(대표) 및 본인 외에 함께 열람·수정할 수 있는 권한자를 여러 개 추가 지정할 수 있습니다.
                  </p>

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
                        className={`px-2 py-0.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                          assignedAgents.includes('개업공인중개사 (대표)')
                            ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                            : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-50'
                        }`}
                      >
                        {assignedAgents.includes('개업공인중개사 (대표)') ? <Check className="w-3 h-3 stroke-[3]" /> : <span>＋</span>}
                        <span>👑 개업공인중개사 (대표)</span>
                      </button>
                    )}

                    {/* 사무실 공용 추가 지정 */}
                    {managerName !== '사무실' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignedAgents((prev) => 
                            prev.includes('사무실') 
                              ? prev.filter((a) => a !== '사무실') 
                              : [...prev, '사무실']
                          );
                        }}
                        className={`px-2 py-0.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                          assignedAgents.includes('사무실')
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
                            className={`px-2 py-0.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1 cursor-pointer ${
                              isAssigned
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

              {/* 상담 메모 및 고객 특이사항 (직접 타자 또는 마이크 음성 입력 가능) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    📝 상담 메모 및 고객 특이사항
                    <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded font-normal">타자 & 마이크 음성 입력</span>
                  </span>
                </label>
                <VoiceTextarea
                  value={memo}
                  onChange={setMemo}
                  rows={2}
                  placeholder="예: 선호 상담시간 오후 2~5시, 기존 방문 손님, 특정 학군 선호 등 직접 입력하거나 마이크 버튼을 눌러 음성으로 입력하세요."
                  className="text-xs"
                />
              </div>
            </div>

            {/* ────────────────────────────────────────────────────────── */}
            {/* 섹션 2. [물건 찾음] 매수인 / 임차인 희망 매물 조건 서브폼 */}
            {/* ────────────────────────────────────────────────────────── */}
            {isSearching && (
              <div className="space-y-5 animate-in fade-in duration-200">
                
                {/* 2-1. 공통 매물 유형 & 거래유형 & 층수 */}
                <div className="p-4 bg-indigo-50/40 rounded-xl border-2 border-indigo-200/90 space-y-4">
                  <div className="flex items-center justify-between border-b border-indigo-200/80 pb-2.5">
                    <h3 className="text-xs font-black text-indigo-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-indigo-600" />
                      [공통 희망 조건] 매물 종류 · 층수 · 지역 · 면적 · 주차 · 일정
                    </h3>
                    <span className="text-[11px] font-bold text-indigo-700 bg-white px-2 py-0.5 rounded-full border border-indigo-200">
                      기본 탐색 스펙
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        희망 매물 종류 {subType === 'LESSEE_PREMIUM_OK' && <span className="text-indigo-600 font-extrabold">(상가/사무실 전용)</span>}
                      </label>
                      <select
                        value={targetPropertyType}
                        onChange={(e) => handleTargetPropertyTypeChange(e.target.value as PropertyType)}
                        className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      >
                        {subType === 'LESSEE_PREMIUM_OK' ? (
                          <>
                            <option value="STORE">상가점포</option>
                            <option value="OFFICE">사무실</option>
                          </>
                        ) : (
                          PROPERTY_TYPE_ORDER.map((p) => (
                            <option key={p} value={p}>{PROPERTY_TYPE_LABELS[p]}</option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        희망 거래 유형 {subType === 'LESSEE_PREMIUM_OK' && <span className="text-indigo-600 font-extrabold">(보증금/월세 전용)</span>}
                      </label>
                      <select
                        value={targetTransactionType}
                        onChange={(e) => setTargetTransactionType(e.target.value as TransactionType)}
                        className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      >
                        {subType === 'LESSEE_PREMIUM_OK' ? (
                          <option value="월세">보증금 / 월세</option>
                        ) : (
                          <>
                            <option value="월세">월세 (보증금 / 월차임)</option>
                            <option value="매매">매매</option>
                            {!isCommercialOrEtcType(targetPropertyType) && <option value="전세">전세</option>}
                          </>
                        )}
                      </select>
                    </div>

                    {/* 희망 층수 */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                        <span>희망하는 층수</span>
                        <span className="text-[10px] text-slate-400 font-normal">빠른선택/직접입력</span>
                      </label>
                      <input
                        type="text"
                        value={preferredFloor}
                        onChange={(e) => setPreferredFloor(e.target.value)}
                        placeholder="예: 1층 선호, 2층 이하, 로얄층"
                        className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {['1층 선호', '2층', '3층 이하', '고층/로얄층', '지하', '층수 무관'].map((fl) => (
                          <button
                            key={fl}
                            type="button"
                            onClick={() => setPreferredFloor(fl)}
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors ${
                              preferredFloor === fl
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {fl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 희망 지역 / 상권 및 그 이유 */}
                  <div className="space-y-2 pt-1 border-t border-indigo-100">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {targetPropertyType === 'APARTMENT' || targetPropertyType === 'HOUSE' ? '희망 지역 *' : '희망 지역 / 상권 *'}
                      </label>
                      <input
                        type="text"
                        value={targetRegion}
                        onChange={(e) => setTargetRegion(e.target.value)}
                        placeholder={
                          targetPropertyType === 'APARTMENT' || targetPropertyType === 'HOUSE'
                            ? '예: 강남구 대치동 학군지, 역세권 도보 5분 이내 아파트 단지, 학군 우수 지역 등'
                            : '예: 강남구 역삼/선릉 먹자골목, 역세권 도보 5분 이내 메인대로변'
                        }
                        className="w-full text-xs font-medium px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <span className="text-indigo-600">📍</span>
                          {targetPropertyType === 'APARTMENT' || targetPropertyType === 'HOUSE' ? '희망지역 선정이유' : '희망지역/상권을 선정한 이유'}
                        </span>
                        <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded font-normal">음성 입력 지원</span>
                      </label>
                      <VoiceInput
                        value={regionReason}
                        onChange={setRegionReason}
                        placeholder={
                          targetPropertyType === 'APARTMENT' || targetPropertyType === 'HOUSE'
                            ? '예: 직주근접, 자녀 통학 편의, 조용한 주거환경, 대단지 인프라 우수 등'
                            : '예: 기존 단골 고객층 흡수 유리, 배후 3,000세대 대단지 아파트 배후수요, 직장과 도보 10분 이내 등'
                        }
                        className="text-xs text-slate-800"
                      />
                    </div>
                  </div>

                  {/* 희망 전용면적 범위 (최소면적 ~ 최대면적, 평 ↔ ㎡ 양방향 실시간 자동 환산) */}
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                        <span>희망 전용면적 범위 (최소면적 ~ 최대면적 | 실시간 자동 환산)</span>
                      </label>
                      <span className="text-[11px] text-slate-500">1평 = 3.3058㎡</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* 1. 최소 희망면적 */}
                      <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                            최소 희망면적
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">이상</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[11px] font-medium text-slate-600 block mb-1">최소 전용 (㎡)</span>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                value={minPreferredArea}
                                onChange={(e) => handleMinAreaSqmChange(e.target.value)}
                                placeholder="예: 33.1"
                                className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg pr-7 focus:bg-white focus:ring-2 focus:ring-blue-500"
                              />
                              <span className="absolute right-2.5 top-1.5 text-xs font-bold text-slate-400">㎡</span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[11px] font-medium text-slate-600 block mb-1">최소 실평수 (평)</span>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                value={minPreferredAreaPy}
                                onChange={(e) => handleMinAreaPyChange(e.target.value)}
                                placeholder="예: 10"
                                className="w-full text-xs font-bold px-2.5 py-1.5 bg-blue-50/50 border border-blue-300 rounded-lg pr-7 focus:bg-white focus:ring-2 focus:ring-blue-500 text-blue-900"
                              />
                              <span className="absolute right-2.5 top-1.5 text-xs font-bold text-blue-600">평</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 2. 최대 희망면적 */}
                      <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                            최대 희망면적
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">이하</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[11px] font-medium text-slate-600 block mb-1">최대 전용 (㎡)</span>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                value={maxPreferredArea}
                                onChange={(e) => handleMaxAreaSqmChange(e.target.value)}
                                placeholder="예: 49.6"
                                className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg pr-7 focus:bg-white focus:ring-2 focus:ring-blue-500"
                              />
                              <span className="absolute right-2.5 top-1.5 text-xs font-bold text-slate-400">㎡</span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[11px] font-medium text-slate-600 block mb-1">최대 실평수 (평)</span>
                            <div className="relative">
                              <input
                                type="number"
                                step="any"
                                value={maxPreferredAreaPy}
                                onChange={(e) => handleMaxAreaPyChange(e.target.value)}
                                placeholder="예: 15"
                                className="w-full text-xs font-bold px-2.5 py-1.5 bg-blue-50/50 border border-blue-300 rounded-lg pr-7 focus:bg-white focus:ring-2 focus:ring-blue-500 text-blue-900"
                              />
                              <span className="absolute right-2.5 top-1.5 text-xs font-bold text-blue-600">평</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 빠른 범위 선택 버튼 */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-400 font-semibold mr-1">빠른 범위 선택:</span>
                      {[
                        { label: '10~15평 (33~50㎡)', minPy: '10', maxPy: '15' },
                        { label: '15~20평 (50~66㎡)', minPy: '15', maxPy: '20' },
                        { label: '20~30평 (66~99㎡)', minPy: '20', maxPy: '30' },
                        { label: '30~50평 (99~165㎡)', minPy: '30', maxPy: '50' },
                        { label: '50~100평 (165~331㎡)', minPy: '50', maxPy: '100' },
                        { label: '100평 이상', minPy: '100', maxPy: '' },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => setQuickAreaRange(item.minPy, item.maxPy)}
                          className="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 hover:bg-blue-100 hover:text-blue-800 text-slate-600 rounded border border-slate-200 transition-colors"
                        >
                          {item.label}
                        </button>
                      ))}
                      {(minPreferredArea || maxPreferredArea) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMinPreferredArea('');
                            setMinPreferredAreaPy('');
                            setMaxPreferredArea('');
                            setMaxPreferredAreaPy('');
                          }}
                          className="px-2 py-0.5 text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded border border-rose-200 transition-colors"
                        >
                          초기화
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 2-1-2. 매수인 / 임차인 현재 거주형태 및 대출 계획 상세 정보 */}
                  {/* 희망거래유형이 월세이고 희망 매물 종류가 상가점포, 사무실, 공장, 기타인 경우 비노출(삭제) */}
                  {!(targetTransactionType === '월세' && isCommercialOrEtcType(targetPropertyType)) && (
                    <div className="p-3.5 bg-white rounded-xl border border-indigo-200 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between border-b border-indigo-50 pb-2">
                        <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Home className="w-3.5 h-3.5 text-indigo-600" />
                          <span>매수인 · 임차인 현재 거주 및 대출 정보</span>
                        </label>
                        <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                          직접 입력 지원
                        </span>
                      </div>

                      {/* 고객 거주형태 */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-slate-700">고객 거주형태</span>
                          <span className="text-[10px] text-slate-400">자가 / 전세 / 보증금,월세 선택 및 직접입력</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 mb-2">
                          {[
                            { key: '자가', label: '🏠 자가' },
                            { key: '전세', label: '🔑 전세' },
                            { key: '보증금,월세', label: '💵 보증금,월세' },
                          ].map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setResidenceType(residenceType === tab.key ? '' : tab.key)}
                              className={`py-2 px-2 text-xs font-black rounded-lg border transition-all text-center ${
                                residenceType === tab.key
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={residenceType}
                          onChange={(e) => setResidenceType(e.target.value)}
                          placeholder="직접입력: 예: 자가, 전세, 보증금,월세, 부모님 동거, 사택 등"
                          className="w-full text-xs font-medium px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                        />
                      </div>

                      {/* 자가일 경우: 이사 예정일 (직접입력가능) */}
                      {residenceType === '자가' && (
                        <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 space-y-1.5 animate-in fade-in duration-200">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-amber-950 flex items-center gap-1">
                              <span>🏠 자가 거주 — 이사 예정일</span>
                            </label>
                            <span className="text-[10px] text-amber-700 font-semibold">직접 입력 가능</span>
                          </div>
                          <input
                            type="text"
                            value={moveOutPlanDate}
                            onChange={(e) => setMoveOutPlanDate(e.target.value)}
                            placeholder="예: 2026년 12월 말 예정 / 매도 완료 후 즉시 이사 / 잔금일 조율 가능 등 직접입력"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-amber-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                      )}

                      {/* 전세일 경우: 최초계약기간 / 남은 기간 / 임차갱신권 행사여부 */}
                      {residenceType === '전세' && (
                        <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 space-y-2.5 animate-in fade-in duration-200">
                          <div className="text-xs font-bold text-blue-950 flex items-center justify-between">
                            <span>🔑 전세 거주 — 세부 계약 일정 및 갱신권</span>
                            <span className="text-[10px] text-blue-700 font-semibold">직접 입력</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                최초 계약기간
                              </label>
                              <input
                                type="text"
                                value={jeonseContractPeriod}
                                onChange={(e) => setJeonseContractPeriod(e.target.value)}
                                placeholder="예: 2년 (2024.03 ~ 2026.03)"
                                className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                남은 기간
                              </label>
                              <input
                                type="text"
                                value={jeonseRemainingPeriod}
                                onChange={(e) => setJeonseRemainingPeriod(e.target.value)}
                                placeholder="예: 약 5개월 남음 / 2026년 10월 만기"
                                className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center justify-between">
                              <span>임차갱신권(계약갱신요구권) 행사여부</span>
                              <span className="text-[10px] text-slate-400">선택 또는 직접입력</span>
                            </label>
                            <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                              {['미행사 (행사 가능)', '행사 완료 (소진)', '미행사 (불행사 합의)'].map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setJeonseRenewalClaimUsed(opt)}
                                  className={`py-1 px-1.5 text-[10px] font-bold rounded border transition-colors truncate ${
                                    jeonseRenewalClaimUsed === opt
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                                  title={opt}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={jeonseRenewalClaimUsed}
                              onChange={(e) => setJeonseRenewalClaimUsed(e.target.value)}
                              placeholder="직접입력: 예: 미행사 상태이며 이번에 이사 예정"
                              className="w-full text-xs font-medium px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                            />
                          </div>
                        </div>
                      )}

                      {/* 보증금,월세일 경우: 최초계약기간 / 남은 기간 / 임차갱신권 행사여부 */}
                      {residenceType === '보증금,월세' && (
                        <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-2.5 animate-in fade-in duration-200">
                          <div className="text-xs font-bold text-emerald-950 flex items-center justify-between">
                            <span>💵 보증금,월세 거주 — 세부 계약 일정 및 갱신권</span>
                            <span className="text-[10px] text-emerald-700 font-semibold">직접 입력</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                최초 계약기간
                              </label>
                              <input
                                type="text"
                                value={monthlyContractPeriod}
                                onChange={(e) => setMonthlyContractPeriod(e.target.value)}
                                placeholder="예: 1년 또는 2년 (2024.05 ~ 2025.05)"
                                className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                남은 기간
                              </label>
                              <input
                                type="text"
                                value={monthlyRemainingPeriod}
                                onChange={(e) => setMonthlyRemainingPeriod(e.target.value)}
                                placeholder="예: 약 3개월 남음 / 2026년 8월 만기"
                                className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center justify-between">
                              <span>임차갱신권 행사여부</span>
                              <span className="text-[10px] text-slate-400">선택 또는 직접입력</span>
                            </label>
                            <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                              {['미행사 (행사 가능)', '행사 완료 (소진)', '미행사 (불행사 합의)'].map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setMonthlyRenewalClaimUsed(opt)}
                                  className={`py-1 px-1.5 text-[10px] font-bold rounded border transition-colors truncate ${
                                    monthlyRenewalClaimUsed === opt
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                  }`}
                                  title={opt}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={monthlyRenewalClaimUsed}
                              onChange={(e) => setMonthlyRenewalClaimUsed(e.target.value)}
                              placeholder="직접입력: 예: 1회 행사 완료 후 이번에 만기 퇴거"
                              className="w-full text-xs font-medium px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                            />
                          </div>
                        </div>
                      )}

                      {/* 매매나 월세일 경우 대출여부 */}
                      <div className="p-3 bg-purple-50/60 rounded-xl border border-purple-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                            <span>💰 대출 여부 (매매 담보대출 / 전월세 보증금 대출)</span>
                            {(targetTransactionType === '매매' || targetTransactionType === '월세') && (
                              <span className="px-1.5 py-0.5 bg-purple-200 text-purple-900 text-[10px] font-extrabold rounded">
                                {targetTransactionType} 필수확인
                              </span>
                            )}
                          </label>
                          <span className="text-[10px] text-purple-700 font-semibold">직접 입력 가능</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-1">
                          {[
                            '대출 필요 (약 40~50%)',
                            '대출 필요 (최대한도)',
                            '대출 불필요 (자부담)',
                            '대출 기승인/상담중',
                          ].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setLoanRequirement(opt)}
                              className={`py-1 px-1.5 text-[10px] font-bold rounded border transition-colors truncate ${
                                loanRequirement === opt
                                  ? 'bg-purple-600 text-white border-purple-600'
                                  : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-100'
                              }`}
                              title={opt}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={loanRequirement}
                          onChange={(e) => setLoanRequirement(e.target.value)}
                          placeholder="직접입력: 예: 주택담보대출 3억원 필요 / 버팀목 대출 가능여부 확인 요망 등"
                          className="w-full text-xs font-bold px-3 py-2 bg-white border border-purple-300 rounded-lg text-purple-950 focus:ring-2 focus:ring-purple-500"
                        />
                      </div>
                    </div>
                  )}

                  {/* 주차 요건 (매물등록란 형식 반영) */}
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Car className="w-4 h-4 text-indigo-600" />
                        주차 요건 (매물등록 형식)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isParkingImpossible;
                          setIsParkingImpossible(next);
                          if (next) {
                            setParkingCount('0');
                            setParkingRequirement('주차 무관 / 필요없음');
                          } else {
                            setParkingCount('1');
                            setParkingRequirement('');
                          }
                        }}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${
                          isParkingImpossible
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        <Ban className="w-3 h-3" />
                        <span>[주차 무관 / 불필요] 로 설정</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          최소 필요 주차 대수
                        </label>
                        <input
                          type="number"
                          disabled={isParkingImpossible}
                          value={isParkingImpossible ? 0 : parkingCount}
                          onChange={(e) => setParkingCount(e.target.value)}
                          placeholder={isParkingImpossible ? '주차 무관' : '예: 2'}
                          className={`w-full text-xs font-bold px-3 py-2 border rounded-lg ${
                            isParkingImpossible
                              ? 'bg-slate-100 text-slate-400 cursor-not-allowed border-slate-200'
                              : 'bg-white border-slate-300 text-slate-900 focus:ring-2 focus:ring-indigo-500'
                          }`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          주차 세부 요건 및 선호사항
                        </label>
                        <input
                          type="text"
                          value={parkingRequirement}
                          onChange={(e) => setParkingRequirement(e.target.value)}
                          placeholder="예: 자주식 선호, 방문객 1시간 무료 주차 필수, 대형 SUV 진입 가능 등"
                          className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {['자주식 선호', '기계식 가능', '방문객 주차 필수', '화물/탑차 진입', '인근 공영주차장 이용가능'].map((pChip) => (
                        <button
                          key={pChip}
                          type="button"
                          onClick={() => {
                            if (parkingRequirement.includes(pChip)) return;
                            setParkingRequirement(parkingRequirement ? `${parkingRequirement}, ${pChip}` : pChip);
                          }}
                          className="px-2 py-0.5 text-[10px] font-semibold bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 rounded border border-slate-200"
                        >
                          +{pChip}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 희망 입주시기/오픈시기 및 그 이유 */}
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-emerald-600" />
                        희망 입주시기 / 오픈시기 및 그 이유
                      </label>
                      <div className="flex gap-1">
                        {['즉시가능', '1개월 이내', '2~3개월 이내', '일정 협의'].map((timing) => (
                          <button
                            key={timing}
                            type="button"
                            onClick={() => setMoveInTiming(timing)}
                            className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors ${
                              moveInTiming === timing
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {timing === '즉시가능' ? '⚡ ' + timing : timing}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          희망 시기 (직접 입력 또는 칩 선택)
                        </label>
                        <input
                          type="text"
                          value={moveInTiming}
                          onChange={(e) => setMoveInTiming(e.target.value)}
                          placeholder="예: 2026년 11월 중순, 즉시 입주 가능 등"
                          className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg text-emerald-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          입주/오픈 시기 선정 이유
                        </label>
                        <input
                          type="text"
                          value={moveInReason}
                          onChange={(e) => setMoveInReason(e.target.value)}
                          placeholder="예: 현 임차 매장 만료일 11월 30일, 프랜차이즈 가맹 본사 승인 일정 등"
                          className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 희망 매매가액 / 전세가액 / 보증금 / 월세란 */}
                  <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-amber-600" />
                        희망 가격/예산 입력 (매매가액 / 전세가액 / 보증금 / 월세)
                      </label>
                      <span className="text-[11px] text-slate-400 font-semibold">단위: 만원</span>
                    </div>

                    {targetTransactionType === '매매' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                          <span>희망 매매가액</span>
                          {targetPrice && (
                            <span className="text-xs font-black text-blue-700">
                              ≒ {formatKoreanMoney(targetPrice)}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          value={targetPrice}
                          onChange={(e) => setTargetPrice(e.target.value)}
                          placeholder="예: 150000 (15억원)"
                          className="w-full text-sm font-black px-3.5 py-2.5 bg-blue-50/30 border border-blue-300 rounded-lg text-blue-950 focus:bg-white"
                        />
                      </div>
                    )}

                    {targetTransactionType === '전세' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                          <span>희망 전세가액</span>
                          {targetJeonse && (
                            <span className="text-xs font-black text-indigo-700">
                              ≒ {formatKoreanMoney(targetJeonse)}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          value={targetJeonse}
                          onChange={(e) => setTargetJeonse(e.target.value)}
                          placeholder="예: 50000 (5억원)"
                          className="w-full text-sm font-black px-3.5 py-2.5 bg-indigo-50/30 border border-indigo-300 rounded-lg text-indigo-950 focus:bg-white"
                        />
                      </div>
                    )}

                    {targetTransactionType === '월세' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                            <span>희망 보증금</span>
                            {targetDeposit && (
                              <span className="text-xs font-black text-emerald-700">
                                ≒ {formatKoreanMoney(targetDeposit)}
                              </span>
                            )}
                          </label>
                          <input
                            type="number"
                            value={targetDeposit}
                            onChange={(e) => setTargetDeposit(e.target.value)}
                            placeholder="예: 5000 (5,000만원)"
                            className="w-full text-sm font-black px-3.5 py-2.5 bg-emerald-50/30 border border-emerald-300 rounded-lg text-emerald-950 focus:bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                            <span>희망 월세 (월차임)</span>
                            {targetMonthlyRent && (
                              <span className="text-xs font-black text-amber-700">
                                ≒ {formatKoreanMoney(targetMonthlyRent)}
                              </span>
                            )}
                          </label>
                          <input
                            type="number"
                            value={targetMonthlyRent}
                            onChange={(e) => setTargetMonthlyRent(e.target.value)}
                            placeholder="예: 300 (300만원)"
                            className="w-full text-sm font-black px-3.5 py-2.5 bg-amber-50/30 border border-amber-300 rounded-lg text-amber-950 focus:bg-white"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1 flex items-center justify-between">
                          <span>최대 한도 예산 (선택)</span>
                          {maxBudget && (
                            <span className="text-xs font-black text-blue-700">
                              ≒ {formatKoreanMoney(maxBudget)}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          value={maxBudget}
                          onChange={(e) => setMaxBudget(e.target.value)}
                          placeholder="예: 50000 (최대 예산)"
                          className="w-full text-xs font-bold px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center justify-between">
                          <span>최대 한도 예산 이유</span>
                          <span className="text-[10px] text-blue-700 bg-blue-50 px-1 rounded font-medium">음성 지원</span>
                        </label>
                        <VoiceInput
                          value={maxBudgetReason}
                          onChange={setMaxBudgetReason}
                          placeholder="예: 대출 가능 한도 초과 불가, 보유 자기자본 한계 등"
                          className="text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* ────────────────────────────────────────────────────────── */}
                {/* 2-2. <상가 전용 심층 상담란> (targetPropertyType === 'STORE') */}
                {/* ────────────────────────────────────────────────────────── */}
                {targetPropertyType === 'STORE' && (
                  <div className="p-4 bg-amber-50/50 rounded-xl border-2 border-amber-300/80 space-y-4">
                    <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                      <h3 className="text-xs font-black text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                        <Store className="w-4 h-4 text-amber-600" />
                        [상가점포 전문 심층 상담 체크리스트]
                      </h3>
                      <span className="text-[11px] font-bold text-amber-800 bg-white px-2 py-0.5 rounded-full border border-amber-300">
                        상가 필터링 핵심
                      </span>
                    </div>

                    {/* 권리금 상한선 & 이유 */}
                    <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-800 flex items-center gap-1">
                          <span>권리금 상한선 및 그 이유</span>
                          {premiumLimit && (
                            <span className="text-xs font-black text-amber-700 ml-2">
                              ≒ {formatKoreanMoney(premiumLimit)}
                            </span>
                          )}
                        </label>
                        <div className="flex gap-1">
                          {[
                            { label: '무권리 선호', val: '0' },
                            { label: '최대 2천', val: '2000' },
                            { label: '최대 5천', val: '5000' },
                            { label: '최대 1억', val: '10000' },
                          ].map((prem) => (
                            <button
                              key={prem.label}
                              type="button"
                              onClick={() => setPremiumLimit(prem.val)}
                              className="px-2 py-0.5 text-[10px] font-bold bg-amber-100/70 hover:bg-amber-200 text-amber-900 rounded border border-amber-300 transition-colors"
                            >
                              {prem.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            권리금 상한선 (만원)
                          </label>
                          <input
                            type="number"
                            value={premiumLimit}
                            onChange={(e) => setPremiumLimit(e.target.value)}
                            placeholder="예: 3000 (3,000만원 또는 0: 무권리)"
                            className="w-full text-xs font-bold px-3 py-2 bg-amber-50/30 border border-amber-300 rounded-lg text-amber-950 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center justify-between">
                            <span>권리금 상한 설정 이유</span>
                            <span className="text-[10px] text-amber-700 bg-amber-50 px-1 rounded">음성 지원</span>
                          </label>
                          <VoiceInput
                            value={premiumReason}
                            onChange={setPremiumReason}
                            placeholder="예: 초기 인테리어 전면 철거 필요, 창업 예산 한도 초과 불가 등"
                            className="text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 최소필요 면적 & 이유 */}
                    <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-800">
                          최소 필요 면적 및 그 이유
                        </label>
                        <span className="text-[11px] text-slate-400">영업 한계 마지노선</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            최소 면적 (㎡)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={minRequiredArea}
                            onChange={(e) => handleStoreMinAreaSqmChange(e.target.value)}
                            placeholder="예: 49.6"
                            className="w-full text-xs font-bold px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            최소 실평수 (평)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={minRequiredAreaPy}
                            onChange={(e) => handleStoreMinAreaPyChange(e.target.value)}
                            placeholder="예: 15"
                            className="w-full text-xs font-bold px-3 py-2 bg-amber-50/40 border border-amber-300 rounded-lg text-amber-900"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center justify-between">
                            <span>최소 면적 요구 이유</span>
                            <span className="text-[10px] text-amber-700 bg-amber-50 px-1 rounded">음성 지원</span>
                          </label>
                          <VoiceInput
                            value={minAreaReason}
                            onChange={setMinAreaReason}
                            placeholder="예: 4인 테이블 10개 및 5평 주방 집기 배치 필수"
                            className="text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 지금까지 어떤 매물들을 둘러보았고 왜 계약하지 않았는지 */}
                    <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-1.5">
                      <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                        지금까지 둘러본 매물과 계약하지 않은 이유 (필수 질문)
                      </label>
                      <VoiceTextarea
                        rows={2}
                        value={previousVisitedProps}
                        onChange={setPreviousVisitedProps}
                        placeholder="예: 인근 ○○빌딩 1층 봤으나 주방 덕트 옥상입상 불가로 탈락, △△상가는 권리금 8천 요구가 과다하여 포기 등"
                        className="text-xs p-2.5 bg-amber-50/20 border border-amber-200 rounded-lg focus:ring-2 focus:ring-amber-500 focus:bg-white text-slate-900"
                      />
                      <p className="text-[11px] text-amber-800">
                        ※ 손님이 계약을 포기했던 치명적 원인을 파악하면 부적합한 매물 브리핑으로 인한 시간 낭비를 사전에 100% 방지할 수 있습니다.
                      </p>
                    </div>
                  </div>
                )}

                {/* ────────────────────────────────────────────────────────── */}
                {/* 2-3. 공통 체크 사항 (절대 양보 불가 1순위 & 가장 포기하기 쉬운 조건) */}
                {/* ────────────────────────────────────────────────────────── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  
                  {/* 양보 불가 조건 */}
                  <div className="p-3.5 bg-rose-50/60 rounded-xl border-2 border-rose-300 space-y-2">
                    <label className="text-xs font-black text-rose-950 flex items-center gap-1.5">
                      <span className="p-1 rounded-md bg-rose-600 text-white text-[10px]">1순위</span>
                      절대로 양보할 수 없는 최우선 조건 하나 *
                    </label>
                    <p className="text-[11px] text-rose-800 leading-tight">
                      &quot;나열한 여러 조건 중 어떤 것이 절대 포기 못할 1순위인가요?&quot; 질문 (음성 마이크 지원)
                    </p>
                    <VoiceInput
                      value={nonNegotiableCondition}
                      onChange={setNonNegotiableCondition}
                      placeholder="예: 1층 전면 노출 필수 / 주차 최소 2대 / 예산 3천 초과 절대불가"
                      className="text-xs font-bold border-rose-300 focus:ring-rose-500 text-rose-900"
                    />
                    <div className="flex flex-wrap gap-1">
                      {['1층 전면 노출', '주차 2대 필수', '예산 초과 절대불가', '역세권 도보 5분', '즉시 입주'].map((cond) => (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => setNonNegotiableCondition(cond)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-white text-rose-700 hover:bg-rose-100 rounded border border-rose-200"
                        >
                          {cond}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 포기 가능한 조건 */}
                  <div className="p-3.5 bg-emerald-50/60 rounded-xl border-2 border-emerald-300 space-y-2">
                    <label className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                      <span className="p-1 rounded-md bg-emerald-600 text-white text-[10px]">조율</span>
                      매물이 정말 좋을 경우 가장 포기하기 쉬운 조건 *
                    </label>
                    <p className="text-[11px] text-emerald-800 leading-tight">
                      &quot;원하는 입지나 조건이 완벽하다면 어떤 조건을 가장 먼저 양보할 수 있나요?&quot; (음성 마이크 지원)
                    </p>
                    <VoiceInput
                      value={negotiableCondition}
                      onChange={setNegotiableCondition}
                      placeholder="예: 인테리어 좋다면 월세 30만 상향 가능 / 2층도 검토 / 주차 인근 공영 활용"
                      className="text-xs font-bold border-emerald-300 focus:ring-emerald-500 text-emerald-900"
                    />
                    <div className="flex flex-wrap gap-1">
                      {['월세 20~30만 상향 가능', '2층/지하도 검토', '면적 약간 작아도 무방', '주차 인근 공영 활용', '입주시점 조율'].map((cond) => (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => setNegotiableCondition(cond)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-white text-emerald-700 hover:bg-emerald-100 rounded border border-emerald-200"
                        >
                          {cond}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* ────────────────────────────────────────────────────────── */}
                {/* 2-4. [손님 브리핑 낭독 가이드] 실시간 텍스트 대본 카드 */}
                {/* ────────────────────────────────────────────────────────── */}
                <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 text-white border-2 border-indigo-400/40 shadow-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                        <Volume2 className="w-4 h-4 text-indigo-300 animate-pulse" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-indigo-200 flex items-center gap-1.5">
                          고객 상담 실시간 브리핑 낭독 가이드
                        </h4>
                        <span className="text-[11px] text-indigo-300/80">
                          (지금까지 파악한 조건들을 종합하여 손님에게 소리 내어 직접 읽어주세요)
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyBriefing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-all active:scale-95 shadow-xs"
                    >
                      {copiedBriefing ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          <span className="text-emerald-200">복사 완료!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>대본 복사</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-lg bg-black/40 border border-indigo-500/30 font-sans text-xs text-slate-200 leading-relaxed whitespace-pre-line select-all">
                    {generateBriefingScript()}
                  </div>

                  <p className="text-[11px] text-indigo-300/70 italic text-right">
                    💡 고객에게 파악된 조건을 구두로 낭독해 드리면 중개 전문성에 대한 신뢰도가 급상승합니다.
                  </p>
                </div>

              </div>
            )}

            {/* ────────────────────────────────────────────────────────── */}
            {/* 섹션 3. [물건 접수] 매도인 / 임대인 / 임차인(권리금) 물건 상세 정보 */}
            {/* ────────────────────────────────────────────────────────── */}
            {!isSearching && (
              <div className="space-y-4 animate-in fade-in duration-200">
                <div className="p-4 bg-blue-50/50 rounded-xl border-2 border-blue-200 space-y-4">
                  <div className="flex items-center justify-between border-b border-blue-200/80 pb-2.5">
                    <h3 className="text-xs font-black text-blue-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-blue-600" />
                      [물건 접수 상세] 매물 종류 · 거래유형 · 희망/조정 가격 · 주소 · 특약/지원
                    </h3>
                    <span className="text-[11px] font-bold text-blue-700 bg-white px-2 py-0.5 rounded-full border border-blue-200">
                      내놓는 물건 스펙
                    </span>
                  </div>

                  {/* 3-1. 매물 종류 & 거래 유형 & 층수/동호수 & 입주시기 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        매물 종류 * {subType === 'LESSEE_PREMIUM' && <span className="text-blue-600 font-extrabold">(상가/사무실 전용)</span>}
                      </label>
                      <select
                        value={recvPropertyType}
                        onChange={(e) => setRecvPropertyType(e.target.value as PropertyType)}
                        className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      >
                        {subType === 'LESSEE_PREMIUM' ? (
                          <>
                            <option value="STORE">상가점포</option>
                            <option value="OFFICE">사무실</option>
                          </>
                        ) : (
                          PROPERTY_TYPE_ORDER.map((p) => (
                            <option key={p} value={p}>{PROPERTY_TYPE_LABELS[p]}</option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        거래 유형 * {subType === 'LESSEE_PREMIUM' && <span className="text-blue-600 font-extrabold">(보증금/월세 전용)</span>}
                      </label>
                      <select
                        value={recvTransactionType}
                        onChange={(e) => setRecvTransactionType(e.target.value as any)}
                        className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900"
                      >
                        {subType === 'LESSEE_PREMIUM' ? (
                          <option value="월세">보증금 / 월세</option>
                        ) : (
                          <>
                            <option value="매매">매매</option>
                            <option value="전세">전세</option>
                            <option value="월세">월세</option>
                            <option value="임대">임대 (보증금/월세)</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-bold text-slate-700">매물 층수나 동호수</label>
                        {recvLedgerData?.isCollectiveBuilding && recvLedgerData.unitList && (
                          <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-1 rounded">
                            집합건물 전유부
                          </span>
                        )}
                      </div>
                      {recvLedgerData?.isCollectiveBuilding && recvLedgerData.unitList && recvLedgerData.unitList.length > 0 && (
                        <div className="mb-1">
                          <select
                            value={recvLedgerData.unitList.some(u => `${u.dong ? u.dong + ' ' : ''}${u.ho}` === recvFloorAndUnit) ? recvFloorAndUnit : ''}
                            onChange={(e) => {
                              const found = recvLedgerData.unitList?.find(u => `${u.dong ? u.dong + ' ' : ''}${u.ho}` === e.target.value);
                              if (found) {
                                const val = `${found.dong ? found.dong + ' ' : ''}${found.ho}`;
                                setRecvFloorAndUnit(val);
                                const unitTag = `[전유부: ${val} / ${found.floor} / 전용: ${found.exclusiveArea}㎡ / 용도: ${found.mainUse}${found.ownerName ? ` / 소유: ${found.ownerName}` : ''}]`;
                                setMemo((prev) => (prev ? `${prev}\n${unitTag}` : unitTag));
                              }
                            }}
                            className="w-full text-xs font-bold px-2 py-1 bg-blue-50/80 border border-blue-300 rounded-md text-blue-900 cursor-pointer"
                          >
                            <option value="">▼ 호수 바로 선택 (동/호수/전용면적)</option>
                            {recvLedgerData.unitList.map((u, i) => {
                              const val = `${u.dong ? u.dong + ' ' : ''}${u.ho}`;
                              return (
                                <option key={i} value={val}>{val} ({u.floor}, 전용 {u.exclusiveArea}㎡)</option>
                              );
                            })}
                          </select>
                        </div>
                      )}
                      <input
                        type="text"
                        value={recvFloorAndUnit}
                        onChange={(e) => setRecvFloorAndUnit(e.target.value)}
                        placeholder="예: 3층 301호 / 가동 201호"
                        className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">입주시기 및 오픈시기</label>
                      <input
                        type="text"
                        value={recvMoveInTiming}
                        onChange={(e) => setRecvMoveInTiming(e.target.value)}
                        placeholder="예: 즉시가능 / 협의 / 11월말"
                        className="w-full text-xs font-semibold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* 3-2. 물건 주소 및 공공 건축물대장 연동 (확정 주소란 도로명 / 지번 분리 및 복사) */}
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-2.5">
                    {(recvRoadAddress || recvJibunAddress) && !isEditingRecvAddress ? (
                      <div className="space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 text-[11px] font-bold bg-blue-600 text-white rounded-md flex items-center gap-1 shadow-2xs shrink-0">
                              <Check className="w-3 h-3 stroke-[3]" />
                              확정 주소
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">
                              도로명 및 지번 주소 분리 / 원클릭 복사
                            </span>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                            <button
                              type="button"
                              onClick={() => setIsEditingRecvAddress(true)}
                              className="px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 transition-colors cursor-pointer"
                            >
                              주소 변경 / 재입력 ✏️
                            </button>
                            <button
                              type="button"
                              onClick={fetchCustomerRecvLedger}
                              disabled={loadingLedger || (!recvRoadAddress && !recvJibunAddress)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 rounded-lg shadow-2xs transition-all cursor-pointer"
                            >
                              {loadingLedger ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>대장 조회중...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="w-3 h-3 text-yellow-300" />
                                  <span>대장정보 불러오기</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* 도로명 주소 & 지번 주소 분리 표시 및 개별 복사 버튼 */}
                        <div className="grid grid-cols-1 gap-2">
                          {/* 1. 도로명 주소 */}
                          <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50/90 hover:bg-blue-50/40 rounded-lg border border-slate-200/90 transition-colors">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="px-2 py-0.5 text-[10px] font-extrabold bg-blue-100 text-blue-800 rounded shrink-0">
                                도로명 주소
                              </span>
                              <span className="text-xs font-extrabold text-slate-900 break-all select-all">
                                {recvRoadAddress || '(도로명 주소 미입력)'}
                              </span>
                            </div>
                            {recvRoadAddress && (
                              <button
                                type="button"
                                onClick={() => handleCopyRecvAddress(recvRoadAddress, 'road')}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-blue-700 bg-white hover:bg-blue-50 active:scale-95 border border-blue-300 rounded-md transition-all shadow-2xs shrink-0 cursor-pointer"
                                title="도로명 주소 클립보드 복사"
                              >
                                {copiedRecvType === 'road' ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                                    <span className="text-emerald-700 font-extrabold">복사 완료!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3 text-blue-600" />
                                    <span>도로명 복사</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          {/* 2. 지번 주소 */}
                          <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-50/90 hover:bg-amber-50/40 rounded-lg border border-slate-200/90 transition-colors">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="px-2 py-0.5 text-[10px] font-extrabold bg-amber-100 text-amber-800 rounded shrink-0">
                                지번 주소
                              </span>
                              <span className="text-xs font-bold text-slate-800 break-all select-all">
                                {recvJibunAddress || '(지번 주소 미입력)'}
                              </span>
                            </div>
                            {recvJibunAddress && (
                              <button
                                type="button"
                                onClick={() => handleCopyRecvAddress(recvJibunAddress, 'jibun')}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-amber-800 bg-white hover:bg-amber-50 active:scale-95 border border-amber-300 rounded-md transition-all shadow-2xs shrink-0 cursor-pointer"
                                title="지번 주소 클립보드 복사"
                              >
                                {copiedRecvType === 'jibun' ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                                    <span className="text-emerald-700 font-extrabold">복사 완료!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3 text-amber-700" />
                                    <span>지번 복사</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* 상세 주소 입력 / 확인 */}
                        <div>
                          <input
                            type="text"
                            value={recvDetailAddress}
                            onChange={(e) => setRecvDetailAddress(e.target.value)}
                            placeholder="상세 주소 (동, 층, 호수 등)"
                            className="w-full text-xs px-3 py-1.5 bg-slate-50/50 focus:bg-white border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-blue-600" />
                            <span>물건 주소 및 공공 건축물대장 연동</span>
                          </label>
                          <div className="flex items-center gap-1.5 self-end sm:self-auto">
                            {(recvRoadAddress || recvJibunAddress) && (
                              <button
                                type="button"
                                onClick={() => setIsEditingRecvAddress(false)}
                                className="px-2.5 py-1 text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 rounded-lg border border-slate-300 transition-colors shadow-2xs cursor-pointer"
                              >
                                확정 주소로 접기 ✓
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleOpenRecvPostcode}
                              className="px-2.5 py-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-300 transition-colors shadow-2xs cursor-pointer"
                            >
                              우편번호/주소 검색
                            </button>
                            <button
                              type="button"
                              onClick={fetchCustomerRecvLedger}
                              disabled={loadingLedger || (!recvRoadAddress && !recvJibunAddress)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white rounded-lg transition-all shadow-2xs active:scale-95 cursor-pointer"
                            >
                              {loadingLedger ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>대장 조회중...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="w-3 h-3 text-yellow-300" />
                                  <span>대장정보 불러오기</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] font-bold text-slate-600">도로명 주소</span>
                              {recvRoadAddress && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyRecvAddress(recvRoadAddress, 'road')}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                                  title="도로명 주소 복사"
                                >
                                  <Copy className="w-2.5 h-2.5" />
                                  <span>도로명 복사</span>
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={recvRoadAddress}
                              onChange={(e) => handleRecvRoadAddressChange(e.target.value)}
                              placeholder="도로명 주소 입력 시 지번 자동 변환"
                              className="w-full text-xs px-3 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] font-bold text-slate-600">지번 주소</span>
                              {recvJibunAddress && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyRecvAddress(recvJibunAddress, 'jibun')}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded cursor-pointer"
                                  title="지번 주소 복사"
                                >
                                  <Copy className="w-2.5 h-2.5" />
                                  <span>지번 복사</span>
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={recvJibunAddress}
                              onChange={(e) => handleRecvJibunAddressChange(e.target.value)}
                              placeholder="지번 주소 입력 시 도로명 자동 변환"
                              className="w-full text-xs px-3 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                        </div>

                        <div>
                          <input
                            type="text"
                            value={recvDetailAddress}
                            onChange={(e) => setRecvDetailAddress(e.target.value)}
                            placeholder="상세 주소 (동, 층, 호수 등)"
                            className="w-full text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                          />
                        </div>
                      </>
                    )}

                    {/* 에러 메시지 표시 */}
                    {ledgerError && (
                      <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>{ledgerError}</span>
                      </div>
                    )}

                    {/* 대장 정보 불러오기 성공 시 요약 카드 */}
                    {recvLedgerData && (
                      <div className="p-3.5 bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-slate-50 rounded-xl border border-blue-200 text-xs space-y-3 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between border-b border-blue-200/70 pb-2 flex-wrap gap-1.5">
                          <div className="flex items-center gap-1.5 font-bold text-blue-900 flex-wrap">
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>건축물대장 정보 연동 완료</span>
                            {recvLedgerData.complexName && (
                              <span className="text-[11px] font-black text-blue-950 bg-blue-100 px-2 py-0.5 rounded border border-blue-300">
                                건물명: {recvLedgerData.complexName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200 font-bold">
                              출처: {recvLedgerData.isCollectiveBuilding ? '집합건축물대장(표제부/전유부) 정밀 연동' : '일반건축물대장(갑) 정밀 연동'}
                            </span>
                            {recvLedgerData.approvalDate && (
                              <span className="text-[11px] text-slate-500 font-medium">
                                사용승인: {recvLedgerData.approvalDate}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* 표제부 핵심 항목 그리드 */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          <div className="bg-white/90 p-2.5 rounded-lg border border-slate-200 shadow-2xs">
                            <span className="text-slate-500 block text-[10px] font-medium">대장상 주용도</span>
                            <span className="font-bold text-slate-900 truncate block mt-0.5" title={recvLedgerData.buildingRegisterUse}>
                              {recvLedgerData.buildingRegisterUse || '일반건축물'}
                            </span>
                          </div>
                          <div className="bg-white/90 p-2.5 rounded-lg border border-slate-200 shadow-2xs">
                            <span className="text-slate-500 block text-[10px] font-medium">대장상 면적</span>
                            <span className="font-bold text-slate-900 mt-0.5 block">
                              {recvLedgerData.buildingArea ? `${recvLedgerData.buildingArea}㎡ (${(recvLedgerData.buildingArea * 0.3025).toFixed(1)}평)` : '-'}
                            </span>
                          </div>
                          <div className="bg-white/90 p-2.5 rounded-lg border border-slate-200 shadow-2xs">
                            <span className="text-slate-500 block text-[10px] font-medium">층수 구조</span>
                            <span className="font-bold text-slate-900 mt-0.5 block">
                              {recvLedgerData.floorText || `지상 ${recvLedgerData.floorCount || 0}층`}
                            </span>
                          </div>
                          <div className="bg-white/90 p-2.5 rounded-lg border border-slate-200 shadow-2xs">
                            <span className="text-slate-500 block text-[10px] font-medium">소유자 / 주차</span>
                            <span className="font-bold text-slate-900 truncate block mt-0.5">
                              {recvLedgerData.ownerName || '소유자확인'} / {recvLedgerData.parkingCount !== undefined ? `${recvLedgerData.parkingCount}대` : '확인요망'}
                            </span>
                          </div>
                        </div>

                        {/* 🏢 집합건축물 전유부(각 동·호수) 선택 섹션 */}
                        {recvLedgerData.isCollectiveBuilding && recvLedgerData.unitList && recvLedgerData.unitList.length > 0 && (
                          <div className="bg-white border-2 border-blue-400 rounded-xl p-3.5 space-y-3 shadow-xs">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-blue-200">
                              <div className="flex items-center gap-1.5">
                                <div className="p-1 rounded-md bg-blue-600 text-white shadow-2xs">
                                  <Building className="w-3.5 h-3.5" />
                                </div>
                                <div>
                                  <div className="text-xs font-black text-blue-950 flex items-center gap-1.5 flex-wrap">
                                    🏢 집합건축물 전유부(각 동·호수) 선택
                                    <span className="px-1.5 py-0.2 text-[10px] font-bold bg-blue-600 text-white rounded">
                                      {recvLedgerData.buildingCategoryName || '집합건축물'}
                                    </span>
                                    <span className="px-1.5 py-0.2 text-[10px] font-semibold bg-blue-100 text-blue-800 rounded border border-blue-200">
                                      총 {recvLedgerData.unitList.length}개 호실
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-blue-800 mt-0.5">
                                    💡 원하시는 동·호수를 클릭하시면 고객 매물 층수/동호수, 상세주소, 전용면적, 소유자 정보가 자동 입력됩니다.
                                  </p>
                                </div>
                              </div>

                              {/* 동 선택 탭 (가동, 나동 / 101동 등) */}
                              {recvLedgerData.dongList && recvLedgerData.dongList.length > 1 && (
                                <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-blue-200 shadow-2xs shrink-0 self-start sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() => setRecvSelectedDong('ALL')}
                                    className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                                      recvSelectedDong === 'ALL'
                                        ? 'bg-blue-600 text-white shadow-2xs'
                                        : 'text-slate-600 hover:bg-slate-200/70'
                                    }`}
                                  >
                                    전체 ({recvLedgerData.unitList.length})
                                  </button>
                                  {recvLedgerData.dongList.map((d) => {
                                    const count = recvLedgerData.unitList?.filter((u) => u.dong === d).length || 0;
                                    return (
                                      <button
                                        key={d}
                                        type="button"
                                        onClick={() => setRecvSelectedDong(d)}
                                        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                                          recvSelectedDong === d
                                            ? 'bg-blue-600 text-white shadow-2xs'
                                            : 'text-slate-600 hover:bg-slate-200/70'
                                        }`}
                                      >
                                        {d} ({count})
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* 전유부 호수 카드 그리드 */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
                              {recvLedgerData.unitList
                                .filter((unit) => recvSelectedDong === 'ALL' || unit.dong === recvSelectedDong)
                                .map((unit, idx) => {
                                  const unitKey = `${unit.dong || ''}_${unit.ho}`;
                                  const isSelected = recvSelectedUnitKey === unitKey;
                                  return (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() => handleSelectRecvUnit(unit)}
                                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between group ${
                                        isSelected
                                          ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-400 shadow-md scale-[1.02]'
                                          : 'bg-slate-50 hover:bg-blue-50/80 border-slate-200 hover:border-blue-300 shadow-2xs'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1 mb-1">
                                        <span className={`text-xs font-black tracking-tight ${isSelected ? 'text-white' : 'text-slate-900 group-hover:text-blue-700'}`}>
                                          {unit.dong ? `${unit.dong} ` : ''}{unit.ho}
                                        </span>
                                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                                          isSelected ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-700'
                                        }`}>
                                          {unit.floor.replace('지상 ', '')}
                                        </span>
                                      </div>

                                      <div className="space-y-0.5 mt-0.5">
                                        <div className={`text-[11px] font-extrabold flex items-center justify-between ${
                                          isSelected ? 'text-blue-100' : 'text-blue-700'
                                        }`}>
                                          <span>전용</span>
                                          <span>{unit.exclusiveArea}㎡</span>
                                        </div>
                                        <div className={`text-[10px] font-medium flex items-center justify-between ${
                                          isSelected ? 'text-blue-200' : 'text-slate-500'
                                        }`}>
                                          <span>실평수</span>
                                          <span>{unit.exclusiveAreaPyeong || +(unit.exclusiveArea * 0.3025).toFixed(1)}평</span>
                                        </div>
                                        {unit.ownerName && (
                                          <div className={`text-[10px] pt-1 mt-1 border-t truncate font-semibold ${
                                            isSelected ? 'border-blue-500/80 text-amber-200' : 'border-slate-200 text-slate-600'
                                          }`}>
                                            소유: {unit.ownerName}
                                          </div>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                            </div>

                            {/* 선택된 호수 상세 안내 및 해제 버튼 */}
                            {(() => {
                              const currentSelected = recvLedgerData.unitList.find((u) => `${u.dong || ''}_${u.ho}` === recvSelectedUnitKey);
                              if (!currentSelected) return null;
                              return (
                                <div className="p-2.5 bg-blue-100/70 border border-blue-300 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-black text-blue-900 flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                                      선택된 전유부: {currentSelected.dong ? `${currentSelected.dong} ` : ''}{currentSelected.ho}
                                    </span>
                                    <span className="text-slate-300">|</span>
                                    <span className="text-slate-700">층수: <strong>{currentSelected.floor}</strong></span>
                                    <span className="text-slate-300">|</span>
                                    <span className="text-slate-700">전용(실평수): <strong className="text-blue-700">{currentSelected.exclusiveArea}㎡ ({currentSelected.exclusiveAreaPyeong || +(currentSelected.exclusiveArea * 0.3025).toFixed(1)}평)</strong></span>
                                    <span className="text-slate-300">|</span>
                                    <span className="text-slate-700">공급(대장상): <strong>{currentSelected.supplyArea || currentSelected.exclusiveArea}㎡</strong></span>
                                    {currentSelected.ownerName && (
                                      <>
                                        <span className="text-slate-300">|</span>
                                        <span className="text-slate-700">소유자: <strong className="text-purple-700">{currentSelected.ownerName}</strong> ({currentSelected.ownerRegNo || '-'})</span>
                                      </>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setRecvSelectedUnitKey(null)}
                                    className="text-[11px] text-slate-500 hover:text-rose-600 underline font-medium cursor-pointer"
                                  >
                                    호수 선택 해제
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* 대장상 소유자 정보 카드 (전유부 선택 시 전유부 소유자 정확 연동) */}
                        {(() => {
                          const currentSelected = recvLedgerData.unitList?.find((u) => `${u.dong || ''}_${u.ho}` === recvSelectedUnitKey);
                          const activeOwner = currentSelected?.ownerName || recvLedgerData.ownerName || '소유자';
                          const activeRegNo = currentSelected?.ownerRegNo || recvLedgerData.ownerRegNo || '******-1******';
                          const activeDate = currentSelected?.ownershipChangeDate || recvLedgerData.ownershipChangeDate || '2016-09-10';
                          const activeReason = currentSelected?.ownershipChangeReason || recvLedgerData.ownershipChangeReason || '매매';

                          return (
                            <div className="bg-amber-50/80 border border-amber-200/90 rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between pb-1 border-b border-amber-200/70">
                                <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                                  <UserCheck className="w-4 h-4 text-amber-700" />
                                  대장상 소유자 정보 (소유권 현황)
                                  {currentSelected && (
                                    <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-bold">
                                      {currentSelected.dong ? `${currentSelected.dong} ` : ''}{currentSelected.ho} 전유부 소유권
                                    </span>
                                  )}
                                </span>
                                <span className="text-[10px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded font-bold border border-amber-200">
                                  {currentSelected
                                    ? '집합건축물대장(전유부) 소유자란'
                                    : (recvLedgerData.isCollectiveBuilding ? '집합건축물대장(표제부) 소유자현황' : '건축물대장(갑) 소유자란')}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                <div className="bg-white/95 p-2 rounded-lg border border-amber-200/70">
                                  <span className="text-[10px] text-slate-500 block font-medium">성명 (명칭)</span>
                                  <span className="font-black text-slate-900 text-xs mt-0.5 block">{activeOwner}</span>
                                </div>
                                <div className="bg-white/95 p-2 rounded-lg border border-amber-200/70">
                                  <span className="text-[10px] text-slate-500 block font-medium">주민(법인)등록번호</span>
                                  <span className="font-bold text-slate-800 text-xs mt-0.5 block">{activeRegNo}</span>
                                </div>
                                <div className="bg-white/95 p-2 rounded-lg border border-amber-200/70">
                                  <span className="text-[10px] text-slate-500 block font-medium">소유권 변동일</span>
                                  <span className="font-bold text-blue-900 text-xs mt-0.5 block">{activeDate}</span>
                                </div>
                                <div className="bg-white/95 p-2 rounded-lg border border-amber-200/70">
                                  <span className="text-[10px] text-slate-500 block font-medium">변동원인</span>
                                  <span className="font-bold text-slate-800 text-xs mt-0.5 block">{activeReason}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* 대장상 층별 개요 (층수별 용도 및 면적) */}
                        {recvLedgerData.floorList && recvLedgerData.floorList.length > 0 && (
                          <div className="space-y-1 pt-1">
                            <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                              <Building className="w-3.5 h-3.5 text-blue-600" />
                              층수에 따른 용도 및 면적 현황 (대장상 층별개요)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-1.5">
                              {recvLedgerData.floorList.map((fl, i) => (
                                <div key={i} className="p-2 rounded-lg bg-white border border-slate-200">
                                  <div className="flex items-center justify-between text-blue-700 font-bold mb-0.5">
                                    <span>{fl.floor}</span>
                                    <span>{fl.area}㎡</span>
                                  </div>
                                  <div className="text-[11px] text-slate-800 font-semibold truncate" title={fl.mainUse}>
                                    {fl.mainUse}
                                  </div>
                                  {fl.etcUse && (
                                    <div className="text-[10px] text-slate-500 truncate" title={fl.etcUse}>
                                      {fl.etcUse}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="text-[10px] text-blue-700 flex items-center justify-between pt-1">
                          <span>💡 매물 층수/동호수 및 주차대수, 상담 메모에 대장 스펙이 자동 반영되었습니다.</span>
                          <button
                            type="button"
                            onClick={() => {
                              setRecvLedgerData(null);
                              setRecvSelectedUnitKey(null);
                            }}
                            className="text-slate-400 hover:text-slate-600 hover:underline cursor-pointer"
                          >
                            초기화
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 실시간 카카오 지도 연동 (첨부한 두번째 형태) */}
                    {(recvRoadAddress || recvJibunAddress) && (
                      <div className="pt-2">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-blue-600" />
                            <span>소재지 실시간 카카오 지도 연동</span>
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {recvRoadAddress || recvJibunAddress} {recvDetailAddress ? `(${recvDetailAddress})` : ''}
                          </span>
                        </div>
                        <KakaoAddressMap
                          address={recvRoadAddress || recvJibunAddress}
                          detailAddress={recvDetailAddress}
                          height="h-[420px]"
                        />
                      </div>
                    )}
                  </div>

                  {/* 3-3. 희망 가격 (매매가 / 전세가 / 보증금 / 월세 / 권리금) & 조정할 수 있는 가격 */}
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-3">
                    <h4 className="text-xs font-black text-slate-800 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        💰 희망 가격 & 조정할 수 있는 가격 (단위: 만원)
                      </span>
                      <span className="text-[11px] font-normal text-slate-500">
                        의뢰받은 희망가와 협의 가능한 한도선을 미리 기록하여 최적 매칭
                      </span>
                    </h4>

                    {/* 매매의 경우 */}
                    {recvTransactionType === '매매' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-2.5 bg-blue-50/40 rounded-lg border border-blue-200">
                          <label className="block text-xs font-bold text-blue-900 mb-1">희망 매매가액 (만원)</label>
                          <input
                            type="number"
                            value={recvPrice}
                            onChange={(e) => setRecvPrice(e.target.value)}
                            placeholder="예: 50000 (5억원)"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <label className="block text-xs font-bold text-slate-700 mb-1">조정할 수 있는 매매가액 (만원)</label>
                          <input
                            type="number"
                            value={recvNegoPrice}
                            onChange={(e) => setRecvNegoPrice(e.target.value)}
                            placeholder="예: 48000 (최저선 4억 8천)"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                    )}

                    {/* 전세의 경우 */}
                    {recvTransactionType === '전세' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-2.5 bg-blue-50/40 rounded-lg border border-blue-200">
                          <label className="block text-xs font-bold text-blue-900 mb-1">희망 전세가액 (만원)</label>
                          <input
                            type="number"
                            value={recvJeonse}
                            onChange={(e) => setRecvJeonse(e.target.value)}
                            placeholder="예: 30000 (3억원)"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <label className="block text-xs font-bold text-slate-700 mb-1">조정할 수 있는 전세가액 (만원)</label>
                          <input
                            type="number"
                            value={recvNegoJeonse}
                            onChange={(e) => setRecvNegoJeonse(e.target.value)}
                            placeholder="예: 28000"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                    )}

                    {/* 월세/임대의 경우 */}
                    {(recvTransactionType === '월세' || recvTransactionType === '임대') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                        <div className="p-2 bg-blue-50/40 rounded-lg border border-blue-200">
                          <label className="block text-[11px] font-bold text-blue-900 mb-1">희망 보증금 (만원)</label>
                          <input
                            type="number"
                            value={recvDeposit}
                            onChange={(e) => setRecvDeposit(e.target.value)}
                            placeholder="예: 3000"
                            className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="p-2 bg-blue-50/40 rounded-lg border border-blue-200">
                          <label className="block text-[11px] font-bold text-blue-900 mb-1">희망 월세 (만원)</label>
                          <input
                            type="number"
                            value={recvMonthlyRent}
                            onChange={(e) => setRecvMonthlyRent(e.target.value)}
                            placeholder="예: 250"
                            className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">조정 보증금 (만원)</label>
                          <input
                            type="number"
                            value={recvNegoDeposit}
                            onChange={(e) => setRecvNegoDeposit(e.target.value)}
                            placeholder="예: 2000"
                            className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">조정 월세 (만원)</label>
                          <input
                            type="number"
                            value={recvNegoMonthlyRent}
                            onChange={(e) => setRecvNegoMonthlyRent(e.target.value)}
                            placeholder="예: 230"
                            className="w-full text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                    )}

                    {/* 권리금 (상가이거나 임차인(권리금원함)인 경우 또는 필요 시) */}
                    {(recvPropertyType === 'STORE' || subType === 'LESSEE_PREMIUM') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                        <div className="p-2.5 bg-amber-50/50 rounded-lg border border-amber-200">
                          <label className="block text-xs font-bold text-amber-900 mb-1">희망 권리금 (만원)</label>
                          <input
                            type="number"
                            value={recvPremium}
                            onChange={(e) => setRecvPremium(e.target.value)}
                            placeholder="예: 5000 (무권리면 0 입력)"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-amber-300 rounded-lg text-amber-950"
                          />
                        </div>
                        <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <label className="block text-xs font-bold text-slate-700 mb-1">조정할 수 있는 권리금 (만원)</label>
                          <input
                            type="number"
                            value={recvNegoPremium}
                            onChange={(e) => setRecvNegoPremium(e.target.value)}
                            placeholder="예: 3500 (최저 수용 가능선)"
                            className="w-full text-xs font-bold px-3 py-2 bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3-4. 실거래 시 지원 세부사항 (렌트프리, 인테리어비용지원 등) */}
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-2">
                    <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        🎁 실거래 시 지원 세부사항 (렌트프리, 인테리어비용지원 등)
                        <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded font-normal">음성 마이크 지원</span>
                      </span>
                    </label>
                    <VoiceInput
                      value={recvDealSupport}
                      onChange={setRecvDealSupport}
                      placeholder="예: 렌트프리 1개월 제공 가능, 인테리어 공사기간 2주 협의, 시설비 일부 감액 등"
                      className="text-xs font-semibold"
                    />
                    <div className="flex flex-wrap gap-1">
                      {['렌트프리 1개월', '렌트프리 2개월', '인테리어 공사기간 15일 지원', '인테리어 비용 협의 지원', '시설 무상 승계'].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setRecvDealSupport((prev) => prev ? `${prev}, ${tag}` : tag)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded border border-blue-200"
                        >
                          +{tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3-5. 물건 비어있음 여부 / 빈 시기나 이사시기 / 전에 하던 업종 */}
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        물건 공실 여부 및 이사/전 업종 정보
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRecvIsEmpty(true)}
                          className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all ${
                            recvIsEmpty
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          현재 공실 상태
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecvIsEmpty(false)}
                          className={`px-3 py-1 text-xs font-bold rounded-lg border transition-all ${
                            !recvIsEmpty
                              ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          현재 운영/거주 중
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          {recvIsEmpty ? '공실이 된 시기 (빈 시기)' : '이사/퇴거 예정 시기'}
                        </label>
                        <input
                          type="text"
                          value={recvEmptyPeriod}
                          onChange={(e) => setRecvEmptyPeriod(e.target.value)}
                          placeholder={recvIsEmpty ? "예: 2024년 6월부터 공실 (약 3개월째)" : "예: 2024년 11월 30일 이사 확정"}
                          className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          전에 하던 업종 (또는 현재 업종)
                        </label>
                        <input
                          type="text"
                          value={recvPreviousBusiness}
                          onChange={(e) => setRecvPreviousBusiness(e.target.value)}
                          placeholder="예: 카페(일반음식점), 의류매장, 미용실, IT사무실 등"
                          className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3-6. 주거용 vs 상업용 조건부 특화 항목 */}
                  {/* 주거용(아파트/주택): 반려동물/외국인 가능 여부 */}
                  {(recvPropertyType === 'APARTMENT' || recvPropertyType === 'HOUSE') ? (
                    <div className="p-3.5 bg-amber-50/40 rounded-xl border border-amber-200 space-y-2.5">
                      <span className="text-xs font-black text-amber-950 block">
                        🏠 주거용 필수 확인 조건 (반려동물 및 외국인 거주)
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">반려동물 가능 여부</label>
                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { label: '가능', val: 'YES' },
                              { label: '불가', val: 'NO' },
                              { label: '협의', val: 'DISCUSS' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => setRecvPetAllowed(opt.val as any)}
                                className={`py-1.5 text-xs font-bold rounded-lg border transition-all ${
                                  recvPetAllowed === opt.val
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">외국인 입주 가능 여부</label>
                          <div className="grid grid-cols-3 gap-1">
                            {[
                              { label: '가능', val: 'YES' },
                              { label: '불가', val: 'NO' },
                              { label: '협의', val: 'DISCUSS' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => setRecvForeignerAllowed(opt.val as any)}
                                className={`py-1.5 text-xs font-bold rounded-lg border transition-all ${
                                  recvForeignerAllowed === opt.val
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* 상가/사무실 등 나머지: 주차 가능 여부 및 상가 임차거부 업종 */
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">
                          🚗 주차 가능 여부 및 조건
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="flex gap-1">
                            {[
                              { label: '가능', val: 'YES' },
                              { label: '불가', val: 'NO' },
                              { label: '협의', val: 'DISCUSS' },
                            ].map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => setRecvParkingAvailable(opt.val as any)}
                                className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                                  recvParkingAvailable === opt.val
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={recvParkingCount}
                              onChange={(e) => setRecvParkingCount(e.target.value)}
                              placeholder="예: 무료 1대 가능 / 기계식 / 인근 공영주차장 이용"
                              className="w-full text-xs px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                        </div>
                      </div>

                      {/* 상가 임대의 경우 임차 거부 업종 */}
                      {recvPropertyType === 'STORE' && (
                        <div className="pt-2 border-t border-slate-200">
                          <label className="block text-xs font-bold text-rose-900 mb-1 flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              🚫 상가 임대 시 임차 거부 업종
                              <span className="text-[10px] text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded font-normal">음성 마이크 지원</span>
                            </span>
                          </label>
                          <VoiceInput
                            value={recvRestrictedBusinesses}
                            onChange={setRecvRestrictedBusinesses}
                            placeholder="예: 고기구이(냄새/연기), 유흥주점/단란주점 사절, 소음 유발 업종, 종교시설 불가 등"
                            className="text-xs font-semibold border-rose-300 focus:ring-rose-500"
                          />
                          <div className="flex flex-wrap gap-1 mt-1">
                            {['유흥/주점 불가', '고기구이(냄새/연기) 불가', '소음 유발 업종 사절', '종교시설 불가'].map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => setRecvRestrictedBusinesses((prev) => prev ? `${prev}, ${r}` : r)}
                                className="px-2 py-0.5 text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 rounded border border-rose-200"
                              >
                                +{r}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg font-bold">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
            <div className="text-xs text-slate-500">
              {isSearching ? (
                <span className="font-semibold text-indigo-700">
                  ✨ 희망조건 및 브리핑 카드가 함께 저장되어 매칭과 재상담에 활용됩니다.
                </span>
              ) : (
                <span>매도/임대 고객 기본 인적사항이 등록됩니다.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-xl shadow-md shadow-blue-500/20 active:scale-95 transition-all cursor-pointer"
              >
                {submitting ? '처리 중...' : mode === 'EDIT' ? '고객 정보 수정 완료' : '신규 고객 등록 완료'}
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  );
};
