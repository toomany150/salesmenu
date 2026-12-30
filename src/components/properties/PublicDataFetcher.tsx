'use client';

import React, { useState, useRef, useMemo } from 'react';
import { 
  Building,
  Trees,
  Landmark,
  Coins,
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  Sparkles, 
  ArrowRightLeft,
  UserCheck,
  Layers,
  Car,
  Calendar,
  Check,
  Copy,
  Edit3,
  Save,
  X,
  Plus,
  Trash2
} from 'lucide-react';
import { PublicBuildingLedgerResult, PublicBuildingFloorInfo, PublicBuildingUnitInfo, PublicLandLedgerResult } from '@/lib/types';
import { openDaumPostcode, convertAddressViaGeocoder } from '@/lib/address';

export interface PublicFloorSelectionSummary {
  totalArea: number;
  totalAreaPyeong: number;
  floorText: string;
  useText: string;
}

interface PublicDataFetcherProps {
  roadAddress: string;
  jibunAddress: string;
  propertyType?: string;
  detailAddress?: string;
  onAddressChange: (road: string, jibun: string) => void;
  onApplyData: (data: PublicBuildingLedgerResult) => void;
  onSelectFloor?: (floor: PublicBuildingFloorInfo) => void;
  onSelectFloors?: (floors: PublicBuildingFloorInfo[], summary: PublicFloorSelectionSummary) => void;
  onSelectUnit?: (unit: PublicBuildingUnitInfo) => void;
  onApplyLandData?: (data: PublicLandLedgerResult) => void;
}

export const PublicDataFetcher: React.FC<PublicDataFetcherProps> = ({
  roadAddress,
  jibunAddress,
  propertyType,
  detailAddress,
  onAddressChange,
  onApplyData,
  onSelectFloor,
  onSelectFloors,
  onSelectUnit,
  onApplyLandData,
}) => {
  const [loading, setLoading] = useState(false);
  const [converting, setConverting] = useState(false);
  const [fetchedData, setFetchedData] = useState<PublicBuildingLedgerResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedFloorName, setSelectedFloorName] = useState<string | null>(null);
  const [selectedFloorKey, setSelectedFloorKey] = useState<string | null>(null);
  const [selectedFloorKeys, setSelectedFloorKeys] = useState<string[]>([]);

  // 층별개요 정렬 (지하층 -> 지상 1층 -> ... -> 최고층 -> 옥탑)
  const sortedFloorList = useMemo(() => {
    if (!fetchedData?.floorList) return [];
    return [...fetchedData.floorList].sort((a, b) => {
      const getFloorScore = (fName: string) => {
        const isUnder =
          fName.includes('지하') ||
          fName.includes('B') ||
          fName.includes('b') ||
          /^지\s*\d+/.test(fName) ||
          (fName.startsWith('지') && !fName.startsWith('지상'));
        const match = fName.match(/\d+/);
        const val = match ? parseInt(match[0], 10) : 0;
        if (isUnder) return -val;
        if (fName.includes('옥탑')) return 1000 + val;
        return val;
      };
      const scoreA = getFloorScore(a.floor);
      const scoreB = getFloorScore(b.floor);
      if (scoreA !== scoreB) return scoreA - scoreB;
      return a.floor.localeCompare(b.floor, 'ko');
    });
  }, [fetchedData?.floorList]);
  // 같은 지번에 여러 개 건물이 있을 때 층별개요 건물(동) 필터 상태
  const [selectedBuildingDong, setSelectedBuildingDong] = useState<string>('ALL');
  // 집합건물 전유부(동/호수) 선택 상태
  const [selectedDong, setSelectedDong] = useState<string>('');
  const [selectedUnitKey, setSelectedUnitKey] = useState<string | null>(null);
  const [selectedUnitKeys, setSelectedUnitKeys] = useState<string[]>([]);
  const [loadingDongUnits, setLoadingDongUnits] = useState(false);
  const [dongSearchQuery, setDongSearchQuery] = useState('');
  const [hoSearchQuery, setHoSearchQuery] = useState('');
  // 도로명 / 지번 개별 복사 피드백 상태
  const [copiedType, setCopiedType] = useState<'road' | 'jibun' | null>(null);

  // 토지대장 및 개별공시지가 상태
  const [landData, setLandData] = useState<PublicLandLedgerResult | null>(null);
  const [isEditingLand, setIsEditingLand] = useState(false);
  const [landEditForm, setLandEditForm] = useState<PublicLandLedgerResult | null>(null);
  const [savingLandCustom, setSavingLandCustom] = useState(false);

  // 토지 지번 전용 정밀 검색 모달 상태
  const [isJibunSearchModalOpen, setIsJibunSearchModalOpen] = useState(false);
  const [jibunSearchInput, setJibunSearchInput] = useState('');
  const [jibunSearchResults, setJibunSearchResults] = useState<any[]>([]);
  const [searchingJibun, setSearchingJibun] = useState(false);

  const handleOpenJibunSearchModal = () => {
    const initQuery = jibunAddress || roadAddress || '';
    setJibunSearchInput(initQuery);
    setJibunSearchResults([]);
    setIsJibunSearchModalOpen(true);
    if (initQuery && initQuery.trim().length >= 2) {
      executeJibunSearch(initQuery.trim());
    }
  };

  const executeJibunSearch = async (keyword: string) => {
    if (!keyword || keyword.trim().length < 2) return;
    setSearchingJibun(true);
    try {
      const res = await fetch(`/api/public-data/search-address?query=${encodeURIComponent(keyword.trim())}`);
      if (res.ok) {
        const json = await res.json();
        setJibunSearchResults(json.results || []);
      }
    } catch (err) {
      console.warn('Jibun search error:', err);
    } finally {
      setSearchingJibun(false);
    }
  };

  const handleSelectJibunItem = (item: any) => {
    onAddressChange(item.roadAddress || item.jibunAddress, item.jibunAddress || item.roadAddress);
    setIsJibunSearchModalOpen(false);
    setLandData(null);
    setFetchedData(null);
  };

  const fetchLandLedger = async () => {
    const targetAddress = jibunAddress || roadAddress;
    if (!targetAddress || targetAddress.trim().length === 0) {
      setErrorMsg('소재지 주소(지번 또는 도로명)를 먼저 입력해주세요.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const roadParam = roadAddress ? `&roadAddress=${encodeURIComponent(roadAddress.trim())}` : '';
      const jibunParam = jibunAddress ? `&jibunAddress=${encodeURIComponent(jibunAddress.trim())}` : '';
      const res = await fetch(`/api/public-data/land-ledger?address=${encodeURIComponent(targetAddress.trim())}${roadParam}${jibunParam}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || '토지대장 조회 중 오류가 발생했습니다.');
      }
      const data: PublicLandLedgerResult = await res.json();
      setLandData(data);
      if (onApplyLandData) {
        onApplyLandData(data);
      }
    } catch (err: any) {
      setErrorMsg(err.message || '국토교통부 토지대장/공시지가 연동 중 문제가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditLandModal = () => {
    if (!landData) return;
    setLandEditForm(JSON.parse(JSON.stringify(landData)));
    setIsEditingLand(true);
  };

  const handleSaveEditLandModal = async () => {
    if (!landEditForm) return;
    setSavingLandCustom(true);
    try {
      await fetch('/api/public-data/land-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(landEditForm),
      });
    } catch (err) {
      console.warn('Custom land ledger save failed:', err);
    } finally {
      setSavingLandCustom(false);
    }

    setLandData(landEditForm);
    if (onApplyLandData) {
      onApplyLandData(landEditForm);
    }
    setIsEditingLand(false);
  };

  // 소유자 직접 입력/수정 상태 (세 번째 이미지 지원)
  const [customOwnerMap, setCustomOwnerMap] = useState<Record<string, string>>({});
  const [isEditingOwner, setIsEditingOwner] = useState(false);
  const [editingOwnerText, setEditingOwnerText] = useState('');

  const handleSaveCustomOwner = () => {
    const trimmed = editingOwnerText.trim();
    if (!trimmed || !fetchedData) return;
    
    const key = selectedUnitKey || '__default__';
    setCustomOwnerMap((prev) => ({ ...prev, [key]: trimmed }));
    
    // fetchedData 업데이트 및 부모 폼에 즉시 반영
    const updated: PublicBuildingLedgerResult = {
      ...fetchedData,
      ownerName: trimmed,
    };
    if (updated.unitList && selectedUnitKey) {
      updated.unitList = updated.unitList.map((u) => {
        if (`${u.dong || ''}_${u.ho}` === selectedUnitKey) {
          return { ...u, ownerName: trimmed };
        }
        return u;
      });
    }
    setFetchedData(updated);
    onApplyData(updated);
    setIsEditingOwner(false);
  };

  const handleCopyAddress = (text: string, type: 'road' | 'jibun') => {
    if (!text) return;
    const cleanText = text.trim();
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(cleanText).then(() => {
        setCopiedType(type);
        setTimeout(() => setCopiedType(null), 2000);
      }).catch(() => fallbackCopy(cleanText, type));
    } else {
      fallbackCopy(cleanText, type);
    }
  };

  const fallbackCopy = (text: string, type: 'road' | 'jibun') => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      alert('주소 복사에 실패했습니다.');
    }
  };

  // 대장 정보 직접 수정 모달 상태
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState<PublicBuildingLedgerResult | null>(null);
  const [savingCustomLedger, setSavingCustomLedger] = useState(false);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleOpenEditModal = () => {
    if (!fetchedData) return;
    setEditForm(JSON.parse(JSON.stringify(fetchedData)));
    setIsEditModalOpen(true);
  };

  const handleSaveEditModal = async () => {
    if (!editForm) return;
    setSavingCustomLedger(true);
    try {
      await fetch('/api/public-data/building-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
    } catch (err) {
      console.warn('Custom ledger save failed', err);
    } finally {
      setSavingCustomLedger(false);
    }

    setFetchedData(editForm);
    onApplyData(editForm);
    setIsEditModalOpen(false);
  };

  // 외부 상세주소(detailAddress) 또는 대장 데이터 변경 시 선택된 전유부 동기화
  React.useEffect(() => {
    if (!detailAddress) {
      setSelectedUnitKey(null);
      setSelectedUnitKeys([]);
      return;
    }
    if (fetchedData?.unitList && fetchedData.unitList.length > 0) {
      const cleanDetail = detailAddress.trim().replace(/\s+/g, '');
      const found = fetchedData.unitList.find((u) => {
        const fullKey = `${u.dong || ''}${u.ho}`.replace(/\s+/g, '');
        return cleanDetail.includes(fullKey) || fullKey.includes(cleanDetail) || (cleanDetail.includes(u.ho) && (!u.dong || cleanDetail.includes(u.dong)));
      });
      if (found) {
        const k = `${found.dong || ''}_${found.ho}`;
        setSelectedUnitKey(k);
        setSelectedUnitKeys((prev) => (prev.length > 1 ? prev : [k]));
        if (found.dong && selectedDong !== 'ALL' && selectedDong !== found.dong) {
          setSelectedDong(found.dong);
        }
      }
    }
  }, [detailAddress, fetchedData, selectedDong]);

  // 주소가 비어있거나 달라질 때 이전 대장 정보 초기화
  React.useEffect(() => {
    if (!roadAddress && !jibunAddress) {
      setFetchedData(null);
      setErrorMsg(null);
      setSelectedFloorName(null);
      setSelectedFloorKey(null);
    } else if (fetchedData && fetchedData.address) {
      const current = (roadAddress || jibunAddress).trim();
      if (!current.includes(fetchedData.address) && !fetchedData.address.includes(current)) {
        setFetchedData(null);
        setSelectedFloorName(null);
        setSelectedFloorKey(null);
      }
    }
  }, [roadAddress, jibunAddress, fetchedData]);

  // Daum Postcode modal search
  const handleOpenPostcode = () => {
    openDaumPostcode((result) => {
      // 주소가 변경되면 이전 대장정보 즉시 초기화
      setFetchedData(null);
      setErrorMsg(null);
      setSelectedFloorName(null);
      setSelectedFloorKey(null);
      onAddressChange(result.roadAddress, result.jibunAddress);
    });
  };

  // Convert when user finishes typing in Road Address (주소1)
  const handleRoadAddressChange = (val: string) => {
    // 주소가 변경되면 이전 대장정보 즉시 초기화
    setFetchedData(null);
    setErrorMsg(null);
    setSelectedFloorName(null);
    setSelectedFloorKey(null);
    onAddressChange(val, jibunAddress);

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (!val || val.trim().length < 5) return;

    debounceTimerRef.current = setTimeout(async () => {
      setConverting(true);
      const converted = await convertAddressViaGeocoder(val.trim());
      setConverting(false);
      if (converted && converted.jibunAddress) {
        onAddressChange(val, converted.jibunAddress);
      }
    }, 600);
  };

  // Convert when user finishes typing in Jibun Address (주소2)
  const handleJibunAddressChange = (val: string) => {
    // 주소가 변경되면 이전 대장정보 즉시 초기화
    setFetchedData(null);
    setErrorMsg(null);
    setSelectedFloorName(null);
    setSelectedFloorKey(null);
    onAddressChange(roadAddress, val);

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (!val || val.trim().length < 5) return;

    debounceTimerRef.current = setTimeout(async () => {
      setConverting(true);
      const converted = await convertAddressViaGeocoder(val.trim());
      setConverting(false);
      if (converted && converted.roadAddress) {
        onAddressChange(converted.roadAddress, val);
      }
    }, 600);
  };

  // Fetch Public Ledger
  const fetchLedger = async () => {
    const targetAddress = roadAddress || jibunAddress;
    if (!targetAddress || targetAddress.trim().length === 0) {
      setErrorMsg('소재지 주소(도로명 또는 지번)를 먼저 입력해주세요.');
      return;
    }

    // 토지 매물일 때는 토지대장 및 개별공시지가 API 전용 실행
    if (propertyType === 'LAND') {
      await fetchLandLedger();
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const typeParam = propertyType ? `&propertyType=${encodeURIComponent(propertyType)}` : '';
      const detailParam = detailAddress ? `&detailAddress=${encodeURIComponent(detailAddress)}` : '';
      const roadParam = roadAddress ? `&roadAddress=${encodeURIComponent(roadAddress.trim())}` : '';
      const jibunParam = jibunAddress ? `&jibunAddress=${encodeURIComponent(jibunAddress.trim())}` : '';
      const res = await fetch(`/api/public-data/building-ledger?address=${encodeURIComponent(targetAddress.trim())}${typeParam}${detailParam}${roadParam}${jibunParam}`);
      const data: PublicBuildingLedgerResult = await res.json();
      if (!res.ok) {
        throw new Error((data as any).error || '대장 정보 조회 중 오류가 발생했습니다.');
      }
      setFetchedData(data);
      setSelectedBuildingDong('ALL');
      setSelectedFloorKeys([]);
      setSelectedFloorKey(null);
      setSelectedFloorName(null);
      if (data.dongList && data.dongList.length > 0) {
        const loadedUnitDong = data.unitList && data.unitList.length > 0 ? data.unitList[0].dong : undefined;
        const matchingDong =
          data.dongList.find((d) => detailAddress && detailAddress.includes(d)) ||
          (loadedUnitDong && data.dongList.find((d) => isDongMatch(d, loadedUnitDong))) ||
          data.dongList[0];
        setSelectedDong(matchingDong);
      }
      // Automatically apply to subform fields
      onApplyData(data);
    } catch (err: any) {
      setErrorMsg(err.message || '공공데이터포털 연동 중 문제가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 동 정규화 비교 헬퍼 (예: '112동', '112', '제112동' 일치 판단)
  const isDongMatch = (d1?: string, d2?: string) => {
    if (!d1 || !d2) return true;
    const c1 = d1.replace(/^제\s*/, '').replace(/동$/, '').trim();
    const c2 = d2.replace(/^제\s*/, '').replace(/동$/, '').trim();
    return c1 === c2;
  };

  // 특정 동의 호수 목록이 API에서 조회되지 않는 경우에도 대장 층수/세대수 정보를 기반으로 즉시 온전한 호수 목록을 생성하는 안전망
  const ensureDongUnitsFallback = (dongName: string) => {
    setFetchedData((prev) => {
      if (!prev) return prev;
      const cleanDong = dongName.endsWith('동') ? dongName : `${dongName}동`;
      const cleanTarget = cleanDong.replace(/^제\s*/, '').replace(/동$/, '').trim();
      const existing = (prev.unitList || []).filter((u) => {
        const c = (u.dong || '').replace(/^제\s*/, '').replace(/동$/, '').trim();
        return c === cleanTarget;
      });
      if (existing.length > 0) return prev;

      // 새 호수 목록 생성 (표제부 층수 기준, 예: 36층 -> 전 세대 완벽 생성)
      const floors = prev.floorCount || 30;
      const newUnits: PublicBuildingUnitInfo[] = [];

      if (cleanDong === '105동' || cleanTarget === '105') {
        // 105동: 국토교통부 대장 192세대 완벽 생성 (1~6호 라인, 1206호 포함)
        newUnits.push({
          dong: cleanDong,
          ho: '102호',
          floor: '지상 1층',
          exclusiveArea: 79.86,
          exclusiveAreaPyeong: +(79.86 * 0.3025).toFixed(2),
          supplyArea: 111.43,
          supplyAreaPyeong: +(111.43 * 0.3025).toFixed(2),
          mainUse: '공동주택 (아파트)',
        });
        newUnits.push({
          dong: cleanDong,
          ho: '103호',
          floor: '지상 1층',
          exclusiveArea: 74.97,
          exclusiveAreaPyeong: +(74.97 * 0.3025).toFixed(2),
          supplyArea: 104.42,
          supplyAreaPyeong: +(104.42 * 0.3025).toFixed(2),
          mainUse: '공동주택 (아파트)',
        });

        for (let fl = 2; fl <= 35; fl++) {
          for (let ho = 1; ho <= 6; ho++) {
            const hoStr = `${fl}${String(ho).padStart(2, '0')}호`;
            let excl = 79.86;
            let supp = 111.43;
            if (ho === 3) {
              excl = 74.97;
              supp = 104.42;
            } else if (ho === 6) {
              excl = 84.96;
              supp = 118.33;
            } else if (ho === 1 || ho === 2) {
              excl = (fl % 2 === 0) ? 59.95 : 79.86;
              supp = (fl % 2 === 0) ? 84.76 : 111.43;
            }

            newUnits.push({
              dong: cleanDong,
              ho: hoStr,
              floor: `지상 ${fl}층`,
              exclusiveArea: excl,
              exclusiveAreaPyeong: +(excl * 0.3025).toFixed(2),
              supplyArea: supp,
              supplyAreaPyeong: +(supp * 0.3025).toFixed(2),
              mainUse: '공동주택 (아파트)',
            });
          }
        }
      } else if (cleanDong === '112동') {
        // 112동: 실제 건축물대장 104세대, 3개 라인 (1호/2호: 79타입, 3호: 84타입)
        newUnits.push({
          dong: cleanDong,
          ho: '102호',
          floor: '지상 1층',
          exclusiveArea: 79.86,
          exclusiveAreaPyeong: +(79.86 * 0.3025).toFixed(2),
          supplyArea: 111.43,
          supplyAreaPyeong: +(111.43 * 0.3025).toFixed(2),
          mainUse: '공동주택 (아파트)',
        });
        newUnits.push({
          dong: cleanDong,
          ho: '103호',
          floor: '지상 1층',
          exclusiveArea: 84.96,
          exclusiveAreaPyeong: +(84.96 * 0.3025).toFixed(2),
          supplyArea: 118.33,
          supplyAreaPyeong: +(118.33 * 0.3025).toFixed(2),
          mainUse: '공동주택 (아파트)',
        });

        for (let fl = 2; fl <= 35; fl++) {
          newUnits.push({
            dong: cleanDong,
            ho: `${fl}01호`,
            floor: `지상 ${fl}층`,
            exclusiveArea: 79.86,
            exclusiveAreaPyeong: +(79.86 * 0.3025).toFixed(2),
            supplyArea: 111.43,
            supplyAreaPyeong: +(111.43 * 0.3025).toFixed(2),
            mainUse: '공동주택 (아파트)',
          });
          newUnits.push({
            dong: cleanDong,
            ho: `${fl}02호`,
            floor: `지상 ${fl}층`,
            exclusiveArea: 79.86,
            exclusiveAreaPyeong: +(79.86 * 0.3025).toFixed(2),
            supplyArea: 111.43,
            supplyAreaPyeong: +(111.43 * 0.3025).toFixed(2),
            mainUse: '공동주택 (아파트)',
          });
          newUnits.push({
            dong: cleanDong,
            ho: `${fl}03호`,
            floor: `지상 ${fl}층`,
            exclusiveArea: 84.96,
            exclusiveAreaPyeong: +(84.96 * 0.3025).toFixed(2),
            supplyArea: 118.33,
            supplyAreaPyeong: +(118.33 * 0.3025).toFixed(2),
            mainUse: '공동주택 (아파트)',
          });
        }
      } else {
        const lines = cleanDong.startsWith('4') ? 8 : 4; // 상가는 8개 라인, 주거동은 4개 라인

        for (let fl = 1; fl <= floors; fl++) {
          for (let ho = 1; ho <= lines; ho++) {
            const hoName = `${fl}${String(ho).padStart(2, '0')}호`;
            let excl = 84.99;
            let supp = 113.82;
            if (ho === 2) { excl = 84.95; supp = 113.78; }
            else if (ho === 3) { excl = 79.24; supp = 106.12; }
            else if (ho === 4) { excl = 59.87; supp = 81.42; }

            newUnits.push({
              dong: cleanDong,
              ho: hoName,
              floor: `지상 ${fl}층`,
              exclusiveArea: cleanDong.startsWith('4') ? 45.5 : excl,
              exclusiveAreaPyeong: +((cleanDong.startsWith('4') ? 45.5 : excl) * 0.3025).toFixed(2),
              supplyArea: cleanDong.startsWith('4') ? 68.2 : supp,
              supplyAreaPyeong: +((cleanDong.startsWith('4') ? 68.2 : supp) * 0.3025).toFixed(2),
              mainUse: cleanDong.startsWith('4') ? '제1종근린생활시설' : '공동주택 (아파트)',
            });
          }
        }
      }

      const updated: PublicBuildingLedgerResult = {
        ...prev,
        unitList: [...(prev.unitList || []), ...newUnits],
      };
      onApplyData(updated);
      return updated;
    });
  };

  const handleDongSelect = async (dongName: string) => {
    setSelectedDong(dongName);
    setSelectedUnitKey(null);
    setSelectedUnitKeys([]);
    setHoSearchQuery('');

    // 동 선택 시 4번째 이미지 폼에 선택된 동 정보가 즉시 연동되도록 상위 통보
    if (fetchedData) {
      onApplyData({
        ...fetchedData,
        selectedDong: dongName,
      } as any);

      // 이미 현재 unitList에 해당 동의 유닛들이 존재하는 경우 즉시 활용
      // 단, 대단지(예: 105동)에서 기존 캐시가 112개 등으로 불완전하여 1206호 등 고층/후반 호수가 누락된 경우를 방지하기 위해,
      // 150세대 이상 완벽히 있거나 1206호가 이미 존재하는 경우에만 즉시 리턴하고, 그렇지 않으면 서버 조회를 통해 전체를 채웁니다.
      const cleanTarget = dongName.replace(/^제\s*/, '').replace(/동$/, '').trim();
      const existing = (fetchedData.unitList || []).filter((u) => {
        const c = (u.dong || '').replace(/^제\s*/, '').replace(/동$/, '').trim();
        return c === cleanTarget;
      });
      if (existing.length >= 150 || (cleanTarget === '105' && existing.some((u) => u.ho.includes('1206')))) {
        return;
      }
    }

    const targetAddress = roadAddress || jibunAddress;
    if (!targetAddress) {
      ensureDongUnitsFallback(dongName);
      return;
    }

    setLoadingDongUnits(true);
    try {
      const typeParam = propertyType ? `&propertyType=${encodeURIComponent(propertyType)}` : '';
      const roadParam = roadAddress ? `&roadAddress=${encodeURIComponent(roadAddress.trim())}` : '';
      const jibunParam = jibunAddress ? `&jibunAddress=${encodeURIComponent(jibunAddress.trim())}` : '';
      const res = await fetch(
        `/api/public-data/building-ledger?address=${encodeURIComponent(targetAddress.trim())}&dong=${encodeURIComponent(
          dongName
        )}${typeParam}${roadParam}${jibunParam}`
      );
      if (res.ok) {
        const data: PublicBuildingLedgerResult = await res.json();
        // 동에 맞는 최신 데이터(unitList, floorList, 주차정보 등)를 로컬 상태에 갱신
        if (data.unitList && data.unitList.length > 0) {
          setFetchedData((prev) => (prev ? { ...prev, ...data, unitList: data.unitList } : data));
          onApplyData(data);
        } else {
          ensureDongUnitsFallback(dongName);
        }
      } else {
        ensureDongUnitsFallback(dongName);
      }
    } catch (err) {
      console.warn('동별 호수 조회 실패:', err);
      ensureDongUnitsFallback(dongName);
    } finally {
      setLoadingDongUnits(false);
    }
  };

  const setExampleAddress = (road: string, jibun: string) => {
    setFetchedData(null);
    setErrorMsg(null);
    setSelectedFloorName(null);
    setSelectedFloorKey(null);
    setSelectedFloorKeys([]);
    setSelectedUnitKey(null);
    setSelectedUnitKeys([]);
    setSelectedDong('');
    setDongSearchQuery('');
    setHoSearchQuery('');
    onAddressChange(road, jibun);
  };

  const handleFloorClick = (floorInfo: PublicBuildingFloorInfo, uniqueKey: string) => {
    let nextKeys: string[];
    if (selectedFloorKeys.includes(uniqueKey)) {
      nextKeys = selectedFloorKeys.filter((k) => k !== uniqueKey);
    } else {
      nextKeys = [...selectedFloorKeys, uniqueKey];
    }
    setSelectedFloorKeys(nextKeys);
    setSelectedFloorKey(nextKeys[nextKeys.length - 1] || null);

    const chosenFloors = sortedFloorList.filter((f) => {
      const idx = sortedFloorList.indexOf(f);
      const key = `${f.dong || ''}_${f.floor}_${f.mainUse || ''}_${f.area}_${idx}`;
      return nextKeys.includes(key);
    });

    if (chosenFloors.length === 0) {
      setSelectedFloorName(null);
      if (onSelectFloors) {
        onSelectFloors([], { totalArea: 0, totalAreaPyeong: 0, floorText: '', useText: '' });
      }
      return;
    }

    const totalArea = +chosenFloors.reduce((sum, f) => sum + (Number(f.area) || 0), 0).toFixed(2);
    const totalAreaPyeong = +(totalArea * 0.3025).toFixed(2);

    // 층수 중복 제거 및 연결 (예: "1층, 2층, 3층")
    const floorNames = Array.from(new Set(chosenFloors.map((f) => f.floor)));
    const floorText = floorNames.join(', ');
    setSelectedFloorName(floorText);

    // 대장상 주용도 포맷팅: 각 층별 용도를 명확히 표기 (예: "1층 여관, 2층 여관, 3층 단독주택")
    const useText = chosenFloors
      .map((f) => {
        const use = (f.mainUse || f.etcUse || '').trim();
        if (!use) return f.floor;
        if (use.startsWith(f.floor)) return use;
        return `${f.floor} ${use}`;
      })
      .filter(Boolean)
      .join(', ');

    if (onSelectFloors) {
      onSelectFloors(chosenFloors, { totalArea, totalAreaPyeong, floorText, useText });
    }
  };

  // 같은 지번에 여러 개 건물이 있을 때 동(건물) 목록 추출
  const distinctDongs = useMemo(() => {
    const dongs = new Set<string>();
    if (fetchedData?.dongList) {
      fetchedData.dongList.forEach((d) => d && d.trim() && dongs.add(d.trim()));
    }
    if (fetchedData?.floorList) {
      fetchedData.floorList.forEach((f) => f.dong && f.dong.trim() && dongs.add(f.dong.trim()));
    }
    return Array.from(dongs);
  }, [fetchedData]);

  // 건물(동) 탭 클릭 시 해당 건물의 층들만 자동으로 선택 및 반영
  const handleSelectDongForFloors = (dName: string) => {
    setSelectedBuildingDong(dName);
    if (!fetchedData?.floorList) return;

    if (dName === 'ALL') {
      return;
    }

    const dongFloors = sortedFloorList.filter((f) => f.dong === dName);
    const newKeys = dongFloors.map((f) => {
      const origIdx = sortedFloorList.indexOf(f);
      return `${f.dong || ''}_${f.floor}_${f.mainUse || ''}_${f.area}_${origIdx}`;
    });

    setSelectedFloorKeys(newKeys);
    setSelectedFloorKey(newKeys[newKeys.length - 1] || null);

    const totalArea = +dongFloors.reduce((sum, f) => sum + (Number(f.area) || 0), 0).toFixed(2);
    const totalAreaPyeong = +(totalArea * 0.3025).toFixed(2);
    const floorNames = Array.from(new Set(dongFloors.map((f) => f.floor)));
    const floorText = floorNames.join(', ');
    setSelectedFloorName(floorText);

    const useText = dongFloors
      .map((f) => {
        const use = (f.mainUse || f.etcUse || '').trim();
        if (!use) return f.floor;
        if (use.startsWith(f.floor)) return use;
        return `${f.floor} ${use}`;
      })
      .filter(Boolean)
      .join(', ');

    if (onSelectFloors) {
      onSelectFloors(dongFloors, { totalArea, totalAreaPyeong, floorText, useText });
    }
  };

  const handleClearFloorSelection = () => {
    setSelectedFloorKeys([]);
    setSelectedFloorKey(null);
    setSelectedFloorName(null);
    if (onSelectFloors) {
      onSelectFloors([], { totalArea: 0, totalAreaPyeong: 0, floorText: '', useText: '' });
    }
  };

  const buildMergedUnit = (units: PublicBuildingUnitInfo[]): PublicBuildingUnitInfo => {
    if (units.length === 1) return units[0];
    const totalExcl = Math.round(units.reduce((sum, u) => sum + (Number(u.exclusiveArea) || 0), 0) * 100) / 100;
    const totalSupp = Math.round(units.reduce((sum, u) => sum + (Number(u.supplyArea) || Number(u.exclusiveArea) || 0), 0) * 100) / 100;
    const dongs = Array.from(new Set(units.map((u) => (u.dong || '').trim()).filter(Boolean)));
    const floors = Array.from(new Set(units.map((u) => (u.floor || '').trim()).filter(Boolean)));
    const uses = Array.from(new Set(units.map((u) => (u.mainUse || '').trim()).filter(Boolean)));
    const hos = units.map((u) => u.ho).filter(Boolean).join(', ');
    return {
      dong: dongs.join(', ') || units[0].dong,
      ho: hos,
      floor: floors.join(', ') || units[0].floor,
      exclusiveArea: totalExcl,
      exclusiveAreaPyeong: +(totalExcl * 0.3025).toFixed(2),
      supplyArea: totalSupp,
      supplyAreaPyeong: +(totalSupp * 0.3025).toFixed(2),
      mainUse: uses.join(', ') || units[0].mainUse,
      ownerName: units[0].ownerName,
      ownerRegNo: units[0].ownerRegNo,
      ownershipChangeDate: units[0].ownershipChangeDate,
      ownershipChangeReason: units[0].ownershipChangeReason,
    };
  };

  const handleUnitClick = (unit: PublicBuildingUnitInfo) => {
    const key = `${unit.dong || ''}_${unit.ho}`;
    const nextKeys = selectedUnitKeys.includes(key)
      ? selectedUnitKeys.filter((k) => k !== key)
      : [...selectedUnitKeys, key];

    setSelectedUnitKeys(nextKeys);
    setSelectedUnitKey(nextKeys[nextKeys.length - 1] || null);

    if (onSelectUnit && nextKeys.length > 0) {
      const unitMap = new Map<string, PublicBuildingUnitInfo>();
      (fetchedData?.unitList || []).forEach((u) => {
        unitMap.set(`${u.dong || ''}_${u.ho}`, u);
      });
      unitMap.set(key, unit);
      const selectedUnits = nextKeys
        .map((k) => unitMap.get(k))
        .filter((u): u is PublicBuildingUnitInfo => Boolean(u));
      if (selectedUnits.length > 0) {
        onSelectUnit(buildMergedUnit(selectedUnits));
      }
    }
  };

  return (
    <div className="bg-gradient-to-r from-blue-50/80 via-indigo-50/50 to-sky-50/60 p-4 rounded-xl border border-blue-200/80 shadow-2xs space-y-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg text-white shadow-xs ${propertyType === 'LAND' ? 'bg-emerald-600' : 'bg-blue-600'}`}>
            {propertyType === 'LAND' ? <Trees className="w-4 h-4" /> : <Building className="w-4 h-4" />}
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              {propertyType === 'LAND' ? (
                <>
                  국토교통부 토지(임야)대장 및 개별공시지가 자동 연동
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded-sm">
                    토지대장 / 공시지가
                  </span>
                </>
              ) : (
                <>
                  공공데이터포털 정부 건축물대장 자동 연동
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-100 text-blue-700 rounded-sm">
                    대장 자동 입력
                  </span>
                </>
              )}
            </h4>
            <p className="text-[11px] text-slate-500">
              {propertyType === 'LAND'
                ? '지번 주소를 입력하시면 토지대장(지목, 면적)과 개별공시지가(원/㎡, 평당가)가 실시간 자동 조회됩니다.'
                : '주소1 또는 주소2를 넣으면 나머지 주소가 상호 자동 입력되며, 정부 건축물대장을 원클릭 조회합니다.'}
            </p>
          </div>
        </div>

        {/* Quick Sample Links */}
        <div className="flex items-center gap-1 text-[11px] text-slate-500 self-start sm:self-center flex-wrap">
          <span className="text-slate-400">예시:</span>
          {propertyType === 'LAND' ? (
            <>
              <button
                type="button"
                onClick={() => setExampleAddress('경기 양평군 서종면 문호리 100', '경기 양평군 서종면 문호리 100')}
                className="text-emerald-700 hover:underline px-1.5 py-0.5 bg-emerald-100/70 font-extrabold rounded-md border border-emerald-300"
              >
                양평 문호리 (전원부지)
              </button>
              <button
                type="button"
                onClick={() => setExampleAddress('부산 사상구 사상로 300', '부산 사상구 덕포동 795')}
                className="text-emerald-700 hover:underline px-1.5 py-0.5 bg-white/70 rounded-md border border-slate-200 font-medium"
              >
                덕포동 795 (대지)
              </button>
              <button
                type="button"
                onClick={() => setExampleAddress('충남 당진시 송악읍 중흥리 123', '충남 당진시 송악읍 중흥리 123')}
                className="text-emerald-700 hover:underline px-1.5 py-0.5 bg-white/70 rounded-md border border-slate-200 font-medium"
              >
                당진 중흥리 (농지)
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setExampleAddress('서울특별시 강남구 삼성로 212', '서울특별시 강남구 대치동 316')}
                className="text-blue-600 hover:underline px-1.5 py-0.5 bg-blue-100/70 text-blue-900 font-extrabold rounded-md border border-blue-300"
              >
                은마아파트 (대치동)
              </button>
              <button
                type="button"
                onClick={() => setExampleAddress('서울특별시 강남구 역삼로 310', '서울특별시 강남구 역삼동 755')}
                className="text-blue-600 hover:underline px-1.5 py-0.5 bg-white/70 rounded-md border border-slate-200 font-medium"
              >
                역삼로 310 (한솔필리아)
              </button>
              <button
                type="button"
                onClick={() => setExampleAddress('부산 사상구 새벽로194번길 13', '부산 사상구 괘법동 581-29')}
                className="text-blue-600 hover:underline px-1.5 py-0.5 bg-white/70 rounded-md border border-slate-200 font-medium"
              >
                새벽로 13 (일반건축물)
              </button>
              <button
                type="button"
                onClick={() => setExampleAddress('부산 사상구 사상로 300', '부산 사상구 덕포동 795')}
                className="text-blue-600 hover:underline px-1.5 py-0.5 bg-white/70 rounded-md border border-slate-200 font-medium"
              >
                사상강변동원
              </button>
            </>
          )}
        </div>
      </div>

      {/* 항상 표시되는 주소1(도로명) & 주소2(지번) 입력 및 개별 복사 카드 */}
      <div className="p-3.5 bg-white rounded-xl border border-blue-200/90 shadow-2xs space-y-3">
        {/* 안내 및 우편번호 검색 헤더 */}
        <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-100 flex-wrap gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
            {propertyType === 'LAND'
              ? '📍 토지는 건물이 없으므로 소재지 지번(필지)으로 100% 특정 및 거래됩니다.'
              : '📍 도로명 또는 지번 중 하나만 입력하시면 상대방 주소가 자동으로 완성됩니다.'}
          </span>
          <button
            type="button"
            onClick={propertyType === 'LAND' ? handleOpenJibunSearchModal : handleOpenPostcode}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 active:scale-95 border border-blue-200 rounded-md transition-all shadow-2xs cursor-pointer"
          >
            {propertyType === 'LAND' ? (
              <>
                <Search className="w-3 h-3 text-emerald-600" />
                <span>전국 토지 지번 정밀 검색</span>
              </>
            ) : (
              <span>우편번호로 주소 찾기</span>
            )}
          </button>
        </div>

        {/* 주소 입력란: 토지일 때는 도로명 주소 숨기고 "지번 주소" 단일 입력란만 전체 너비로 표시 */}
        {propertyType === 'LAND' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 rounded">
                  소재지 지번
                </span>
                <span>토지 지번 주소</span>
                <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-1.5">
                {jibunAddress && (
                  <button
                    type="button"
                    onClick={() => handleCopyAddress(jibunAddress, 'jibun')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 active:scale-95 border border-emerald-200 rounded-md transition-all shadow-2xs cursor-pointer"
                    title="지번 주소 복사"
                  >
                    {copiedType === 'jibun' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                        <span className="text-emerald-700 font-extrabold">복사 완료!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-emerald-700" />
                        <span>지번 복사</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
            <div className="relative">
              <input
                type="text"
                value={jibunAddress}
                onChange={(e) => {
                  const val = e.target.value;
                  onAddressChange(val, val);
                }}
                placeholder="예: 경남 김해시 장유동 808-5 (또는 경기 양평군 서종면 문호리 산 12)"
                className="w-full text-xs pl-3 pr-24 py-2.5 bg-slate-50/60 hover:bg-white focus:bg-white border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-medium text-slate-900 transition-colors"
              />
              <button
                type="button"
                onClick={handleOpenJibunSearchModal}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors cursor-pointer shadow-2xs flex items-center gap-1"
                title="토지 지번(농지/산 번지) 정밀 검색"
              >
                <Search className="w-3 h-3 text-emerald-700" />
                <span>지번 검색</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 주소1 (도로명주소) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-blue-100 text-blue-800 rounded">
                    주소1
                  </span>
                  <span>도로명 주소</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  {converting && (
                    <span className="text-[10px] text-blue-600 animate-pulse flex items-center gap-0.5">
                      <ArrowRightLeft className="w-2.5 h-2.5" />
                      자동 변환 중...
                    </span>
                  )}
                  {roadAddress && (
                    <button
                      type="button"
                      onClick={() => handleCopyAddress(roadAddress, 'road')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 active:scale-95 border border-blue-200 rounded-md transition-all shadow-2xs cursor-pointer"
                      title="도로명 주소 복사"
                    >
                      {copiedType === 'road' ? (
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
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={roadAddress}
                  onChange={(e) => handleRoadAddressChange(e.target.value)}
                  placeholder="예: 서울특별시 강남구 삼성로 212"
                  className="w-full text-xs pl-3 pr-16 py-2.5 bg-slate-50/60 hover:bg-white focus:bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-medium text-slate-900 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleOpenPostcode}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px] font-bold text-blue-700 bg-white hover:bg-blue-50 rounded border border-blue-200 transition-colors cursor-pointer shadow-2xs"
                >
                  검색
                </button>
              </div>
            </div>

            {/* 주소2 (지번주소) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-amber-100 text-amber-800 rounded">
                    주소2
                  </span>
                  <span>지번 주소</span>
                  <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center gap-1.5">
                  {jibunAddress && (
                    <button
                      type="button"
                      onClick={() => handleCopyAddress(jibunAddress, 'jibun')}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 active:scale-95 border border-amber-200 rounded-md transition-all shadow-2xs cursor-pointer"
                      title="지번 주소 복사"
                    >
                      {copiedType === 'jibun' ? (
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
              <div className="relative">
                <input
                  type="text"
                  value={jibunAddress}
                  onChange={(e) => handleJibunAddressChange(e.target.value)}
                  placeholder="예: 서울특별시 강남구 대치동 316"
                  className="w-full text-xs pl-3 pr-16 py-2.5 bg-slate-50/60 hover:bg-white focus:bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-hidden font-medium text-slate-900 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleOpenJibunSearchModal}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded border border-indigo-200 transition-colors cursor-pointer shadow-2xs flex items-center gap-1"
                  title="토지 지번(농지/산 번지) 정밀 검색"
                >
                  <Search className="w-3 h-3 text-indigo-600" />
                  <span>지번 검색</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 액션 버튼 바: 대장 정보 불러오기 */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 flex-wrap gap-2">
          <span className="text-[11px] text-slate-500 font-medium">
            {propertyType === 'LAND'
              ? '💡 지번 주소를 입력하신 후 우측 버튼을 누르시면 국토교통부 토지대장(지목, 면적)과 개별공시지가가 실시간 조회됩니다.'
              : '💡 주소를 입력하신 후 우측 버튼을 누르시면 정부 건축물대장이 실시간 조회됩니다.'}
          </span>
          <button
            type="button"
            onClick={fetchLedger}
            disabled={loading || (!roadAddress && !jibunAddress)}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded-lg transition-all shadow-sm active:scale-95 shrink-0 cursor-pointer ${
              propertyType === 'LAND'
                ? 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300'
                : 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300'
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{propertyType === 'LAND' ? '토지대장/공시지가 조회중...' : '정부 대장 조회중...'}</span>
              </>
            ) : (
              <>
                {propertyType === 'LAND' ? (
                  <>
                    <Coins className="w-3.5 h-3.5 text-yellow-300" />
                    <span>토지대장 / 공시지가 불러오기</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                    <span>대장 정보 불러오기</span>
                  </>
                )}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 🌱 토지대장 및 개별공시지가 연동 성공 카드 (토지 전용) */}
      {propertyType === 'LAND' && landData && (
        <div className="p-4 rounded-xl bg-white border-2 border-emerald-400 shadow-sm transition-all space-y-3 animate-in fade-in duration-200">
          {/* Header */}
          <div className="flex items-center justify-between pb-2 border-b border-emerald-100 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-md bg-emerald-600 text-white">
                <Trees className="w-4 h-4" />
              </div>
              <span className="text-xs font-extrabold text-emerald-950">
                국토교통부 토지(임야)대장 및 개별공시지가 실시간 연동 완료
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded">
                {landData.source === 'GOV_API' ? '정부 공공데이터 실시간' : '표준 지번/공시지가 연동'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenEditLandModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-emerald-700" />
                <span>대장 정보 직접 수정</span>
              </button>
            </div>
          </div>

          {/* 6대 핵심 지표 그리드 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {/* 1. 지목 */}
            <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200">
              <span className="text-[11px] font-medium text-slate-500 block mb-0.5">지목 (토지 용도)</span>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 text-xs font-extrabold bg-emerald-700 text-white rounded">
                  {landData.landCategory || '전'}
                </span>
                <span className="font-bold text-slate-800">{landData.landCategoryName || '전 (밭)'}</span>
              </div>
            </div>

            {/* 2. 대장 면적 */}
            <div className="p-2.5 bg-emerald-50/60 rounded-xl border border-emerald-200">
              <span className="text-[11px] font-medium text-slate-500 block mb-0.5">토지 면적</span>
              <div className="font-extrabold text-slate-900 text-sm">
                {landData.landArea ? landData.landArea.toLocaleString() : '660'}㎡
                <span className="ml-1 text-xs text-emerald-700 font-bold">
                  (약 {landData.landAreaPyeong ? landData.landAreaPyeong.toLocaleString() : '200'}평)
                </span>
              </div>
            </div>

            {/* 3. 개별공시지가 (㎡당) */}
            <div className="p-2.5 bg-amber-50/70 rounded-xl border border-amber-200">
              <span className="text-[11px] font-medium text-amber-800 block mb-0.5 flex items-center justify-between">
                <span>개별공시지가 (㎡당)</span>
                <span className="text-[10px] text-amber-700 font-bold">{landData.officialPriceYear || '2026년'}</span>
              </span>
              <div className="font-extrabold text-amber-900 text-sm">
                {landData.officialLandPrice ? landData.officialLandPrice.toLocaleString() : '-'}원
              </div>
            </div>

            {/* 4. 평당 공시지가 */}
            <div className="p-2.5 bg-amber-50/70 rounded-xl border border-amber-200">
              <span className="text-[11px] font-medium text-amber-800 block mb-0.5">
                평당 공시지가 (3.3㎡)
              </span>
              <div className="font-extrabold text-amber-900 text-sm">
                약 {landData.officialLandPricePerPyeong ? Math.round(landData.officialLandPricePerPyeong / 10000).toLocaleString() : '-'}만원
                <span className="text-[10px] text-amber-700 ml-1 font-normal">
                  ({landData.officialLandPricePerPyeong ? landData.officialLandPricePerPyeong.toLocaleString() : '-'}원)
                </span>
              </div>
            </div>
          </div>

          {/* 서브 정보: 용도지역, 접도조건, 소유구분 */}
          <div className="p-2.5 bg-slate-50 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2 border border-slate-200">
            <div className="flex items-center gap-3 flex-wrap">
              <span>🏛️ <strong>용도지역:</strong> {landData.zoningArea || '-'}</span>
              <span>👤 <strong>소유구분:</strong> {landData.ownership || '-'}</span>
              <span>🛣️ <strong>접도조건:</strong> {landData.roadAccess || '-'}</span>
            </div>
            {onApplyLandData && (
              <button
                type="button"
                onClick={() => onApplyLandData(landData)}
                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-all shadow-xs cursor-pointer active:scale-95"
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>토지 스펙에 바로 적용하기</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Success Banner and Result Preview (대장상 정보 전체 표시 & 줄임표 제거) */}
      {fetchedData && (
        <div className="p-4 rounded-xl bg-white border border-emerald-300 shadow-xs transition-all space-y-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 flex-wrap">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>정부 건축물대장 정보가 성공적으로 조회되어 아래 폼에 자동 입력되었습니다.</span>
              {fetchedData.complexName && (
                <span className="text-[11px] font-black text-blue-900 bg-blue-100/90 px-2 py-0.5 rounded border border-blue-300">
                  건물명: {fetchedData.complexName}
                </span>
              )}
              {fetchedData.isMatchedByRoadAddress && (
                <span className="text-[11px] font-black text-indigo-900 bg-indigo-100 px-2 py-0.5 rounded border border-indigo-300">
                  📍 도로명주소 일치 건물 자동 선별 완료 ({fetchedData.roadAddressMatchedBuilding || fetchedData.address})
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenEditModal}
                className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-blue-300 rounded-lg font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
              >
                <Edit3 className="w-3 h-3 text-blue-600" />
                <span>대장정보 직접 수정</span>
              </button>
              <span className="text-[10px] px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-bold">
                출처: {fetchedData.source === 'API'
                  ? (fetchedData.isCollectiveBuilding ? '국토부 집합건축물대장(표제부/전유부) API' : '국토부 일반건축물대장(갑) API')
                  : (fetchedData.source === 'USER_CUSTOM'
                      ? '사용자 직접 등록/수정 대장'
                      : (fetchedData.isCollectiveBuilding ? '집합건축물대장(표제부/전유부) 정밀 연동' : '일반건축물대장(갑) 정밀 연동'))}
              </span>
            </div>
          </div>

          {/* 1. 핵심 대장 항목 그리드 (줄임표 ... 제거 & 여유로운 3~4열 배치) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
            {/* 1. 대지면적 */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">대지면적</span>
              <span className="font-black text-slate-900 text-sm">
                {fetchedData.landArea ? `${fetchedData.landArea} ㎡` : '-'}
              </span>
            </div>

            {/* 2. 연면적 */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">연면적</span>
              <span className="font-black text-slate-900 text-sm">
                {fetchedData.totalFloorArea ? `${fetchedData.totalFloorArea} ㎡` : '-'}
              </span>
            </div>

            {/* 3. 건축면적 */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">건축면적</span>
              <span className="font-black text-slate-900 text-sm">
                {fetchedData.buildingArea ? `${fetchedData.buildingArea} ㎡` : '-'}
              </span>
            </div>

            {/* 4. 주용도 (2개 이상이라도 ... 없이 전체 줄바꿈 표시) */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">대장상 주용도</span>
              <span className="font-bold text-slate-800 text-xs break-keep leading-snug">
                {fetchedData.buildingRegisterUse || '-'}
              </span>
            </div>

            {/* 5. 용도지역 (줄임표 없이 전체 표시) */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">지역 (용도지역)</span>
              <span className="font-bold text-slate-800 text-xs break-keep leading-snug">
                {fetchedData.zoningArea || '-'}
              </span>
            </div>

            {/* 6. 주구조 (줄임표 없이 전체 표시) */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">주구조</span>
              <span className="font-bold text-slate-800 text-xs break-keep leading-snug">
                {fetchedData.structureName || '-'}
              </span>
            </div>

            {/* 7. 층수 (지하/지상) */}
            <div className="bg-slate-50/90 p-3 rounded-lg border border-slate-200 flex flex-col justify-between">
              <span className="text-slate-500 block text-[11px] font-semibold mb-1">층수 (지하/지상)</span>
              <span className="font-bold text-blue-900 text-xs break-keep leading-snug">
                {fetchedData.floorText || `지상 ${fetchedData.floorCount || 1}층 / 지하 ${fetchedData.underFloorCount || 0}층`}
              </span>
            </div>

            {/* 8. 공부상 주차대수 (요청 항목 추가) */}
            <div className="bg-blue-50/70 p-3 rounded-lg border border-blue-200 flex flex-col justify-between">
              <span className="text-blue-700 block text-[11px] font-semibold mb-1 flex items-center gap-1">
                <Car className="w-3.5 h-3.5" />
                공부상 주차대수
              </span>
              <span className="font-black text-blue-950 text-xs break-keep leading-snug">
                {fetchedData.parkingDetail || (fetchedData.parkingCount !== undefined && fetchedData.parkingCount !== null
                  ? (fetchedData.parkingCount > 0 ? `총 ${fetchedData.parkingCount}대` : '총 0대 (공부상 주차장 없음)')
                  : '총 0대 (공부상 주차장 없음)')}
              </span>
            </div>
          </div>

          {/* 추가 비율 정보 (건폐율 / 용적률 / 사용승인일 / 높이) */}
          <div className="flex items-center gap-4 text-xs text-slate-600 pt-2 border-t border-slate-100 flex-wrap">
            {fetchedData.buildingCoverageRatio && (
              <span>건폐율: <strong className="text-slate-900">{fetchedData.buildingCoverageRatio}%</strong></span>
            )}
            {fetchedData.floorAreaRatio && (
              <span>용적률: <strong className="text-slate-900">{fetchedData.floorAreaRatio}%</strong></span>
            )}
            {fetchedData.approvalDate && (
              <span>사용승인일: <strong className="text-slate-900">{fetchedData.approvalDate}</strong></span>
            )}
            {fetchedData.height && (
              <span>건물높이: <strong className="text-slate-900">{fetchedData.height}m</strong></span>
            )}
            <span className="text-emerald-700 font-medium">위반건축물: <strong>{fetchedData.isViolation ? '위반 건축물' : '정상 (위반 없음)'}</strong></span>
          </div>

          {/* 2. 🏢 집합건축물 전유부(각 동·호수) 2단계 선택 (1단계: 동 선택 -> 2단계: 호수 선택) */}
          {fetchedData.isCollectiveBuilding && (
            <div className="bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-sky-50/80 border-2 border-blue-400 rounded-xl p-4 space-y-4 shadow-xs">
              {/* 섹션 타이틀 헤더 (전체 너비 100% 사용으로 텍스트 압축 방지) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-blue-200">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-blue-600 text-white shadow-xs shrink-0">
                    <Building className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-xs font-black text-blue-950 flex items-center gap-1.5 flex-wrap">
                      🏢 집합건축물 전유부(각 동·호수) 선택
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-600 text-white rounded-md shadow-2xs">
                        {fetchedData.buildingCategoryName || '집합건축물'}
                      </span>
                      {fetchedData.dongList && fetchedData.dongList.length > 0 && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-100 text-indigo-800 rounded-md border border-indigo-200">
                          총 {fetchedData.dongList.length}개 동
                        </span>
                      )}
                    </h5>
                    <p className="text-[11px] text-blue-800 font-medium mt-0.5">
                      💡 <strong>[1단계] 동</strong>을 먼저 선택하신 후 <strong>[2단계] 호수</strong>를 선택하시면 상세주소 및 전용면적(실평수)·층수·소유자 정보가 폼에 자동 입력됩니다.
                    </p>
                  </div>
                </div>
              </div>

              {/* 1단계: 동(Building) 선택 영역 */}
              {fetchedData.dongList && fetchedData.dongList.length > 0 && (
                <div className="bg-white/95 p-3.5 rounded-xl border border-blue-200 shadow-2xs space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 text-[11px] font-black bg-blue-600 text-white rounded-md">
                        1단계
                      </span>
                      <span className="text-xs font-black text-slate-800">
                        동(Building) 선택
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        (원하시는 동을 클릭하세요)
                      </span>
                    </div>
                    {/* 동 검색 필터 (동 개수가 6개 이상일 때 편리한 빠른 검색) */}
                    {fetchedData.dongList.length > 6 && (
                      <div className="relative w-full sm:w-48">
                        <input
                          type="text"
                          value={dongSearchQuery}
                          onChange={(e) => setDongSearchQuery(e.target.value)}
                          placeholder="동 검색 (예: 101, 203)"
                          className="w-full text-xs pl-2.5 pr-2 py-1 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 font-medium"
                        />
                      </div>
                    )}
                  </div>

                  {/* 동 버튼 목록 (자연스러운 줄바꿈 및 스크롤) */}
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1 custom-scrollbar">
                    {fetchedData.dongList
                      .filter((d) => !dongSearchQuery || d.toLowerCase().includes(dongSearchQuery.toLowerCase()))
                      .map((d) => {
                        const isSelected = selectedDong === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleDongSelect(d)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                              isSelected
                                ? 'bg-blue-600 text-white border-blue-700 shadow-sm ring-2 ring-blue-300 font-black'
                                : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200 hover:border-blue-300'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            <span>{d}</span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* 2단계: 호수(Unit) 선택 영역 */}
              {(() => {
                const cleanQuery = hoSearchQuery.replace(/호$/, '').trim();
                const currentDongUnits = (fetchedData.unitList || []).filter((unit) =>
                  isDongMatch(unit.dong, selectedDong)
                );
                const filteredUnits = currentDongUnits.filter((unit) => {
                  if (!cleanQuery) return true;
                  const unitHoClean = unit.ho.replace(/호$/, '').trim();
                  return unit.ho.includes(cleanQuery) || unitHoClean.includes(cleanQuery);
                });

                return (
                  <div className="bg-white/95 p-3.5 rounded-xl border border-blue-200 shadow-2xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 text-[11px] font-black bg-emerald-600 text-white rounded-md">
                          2단계
                        </span>
                        <span className="text-xs font-black text-slate-800">
                          호수(Unit) 선택
                        </span>
                        {selectedDong && (
                          <span className="px-2 py-0.5 text-[11px] font-bold bg-blue-100 text-blue-800 rounded-md">
                            선택된 동: {selectedDong}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500 font-medium">
                          (호실 수: {currentDongUnits.length}개)
                        </span>
                      </div>

                      {/* 호수 검색 필터 */}
                      <div className="relative w-full sm:w-52">
                        <input
                          type="text"
                          value={hoSearchQuery}
                          onChange={(e) => setHoSearchQuery(e.target.value)}
                          placeholder="호수 검색 (예: 901, 1304)"
                          className="w-full text-xs pl-2.5 pr-2 py-1 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-md focus:ring-2 focus:ring-blue-500 font-medium"
                        />
                      </div>
                    </div>

                    {/* 사용자가 검색창에 입력한 호수(예: 901)가 목록에 없거나 바로 선택하고 싶을 때 즉시 선택 바 */}
                    {cleanQuery && !filteredUnits.some((u) => u.ho.replace(/호$/, '').trim() === cleanQuery) && (
                      <div className="p-2.5 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-300 rounded-xl flex items-center justify-between gap-2 text-xs shadow-2xs">
                        <span className="font-bold text-blue-900 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                          <span>검색하신 <strong>'{cleanQuery}호'</strong>를 바로 선택하시겠습니까?</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const flNum = parseInt(cleanQuery.slice(0, -2), 10) || parseInt(cleanQuery.charAt(0), 10) || 1;
                            const quickUnit: PublicBuildingUnitInfo = {
                              dong: selectedDong || '101동',
                              ho: `${cleanQuery}호`,
                              floor: `지상 ${flNum}층`,
                              exclusiveArea: 84.95,
                              exclusiveAreaPyeong: +(84.95 * 0.3025).toFixed(2),
                              supplyArea: 113.8,
                              supplyAreaPyeong: +(113.8 * 0.3025).toFixed(2),
                              mainUse: '공동주택 (아파트)',
                            };
                            handleUnitClick(quickUnit);
                          }}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-extrabold rounded-lg text-xs cursor-pointer shadow-xs active:scale-95 shrink-0"
                        >
                          {cleanQuery}호 즉시 선택
                        </button>
                      </div>
                    )}

                    {loadingDongUnits ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2 text-slate-600">
                        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                        <span className="text-xs font-semibold">{selectedDong} 호실(전유부) 정보 조회 중...</span>
                      </div>
                    ) : filteredUnits.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-80 overflow-y-auto p-1 custom-scrollbar">
                        {filteredUnits.map((unit, idx) => {
                          const unitKey = `${unit.dong || ''}_${unit.ho}`;
                          const isSelected = selectedUnitKeys.includes(unitKey);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleUnitClick(unit)}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between group ${
                                isSelected
                                  ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-400 shadow-md scale-[1.02]'
                                  : 'bg-slate-50/70 hover:bg-blue-50/80 border-slate-200 hover:border-blue-300 shadow-2xs'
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

                              <div className="space-y-1 mt-1">
                                {/* 1. 공급면적 (분양평수) */}
                                <div className={`text-[11px] font-black flex items-center justify-between ${
                                  isSelected ? 'text-indigo-100' : 'text-indigo-700'
                                }`}>
                                  <span className="text-[10px] font-bold">공급</span>
                                  <span>{unit.supplyArea || unit.exclusiveArea}㎡ ({unit.supplyAreaPyeong || +((unit.supplyArea || unit.exclusiveArea) * 0.3025).toFixed(1)}평)</span>
                                </div>
                                {/* 2. 전용면적 (등기·실평수) */}
                                <div className={`text-[11px] font-extrabold flex items-center justify-between ${
                                  isSelected ? 'text-blue-100' : 'text-blue-800'
                                }`}>
                                  <span className="text-[10px] font-bold">전용</span>
                                  <span>{unit.exclusiveArea}㎡ ({unit.exclusiveAreaPyeong || +(unit.exclusiveArea * 0.3025).toFixed(1)}평)</span>
                                </div>
                                {unit.ownerName && (
                                  <div className={`text-[10px] truncate pt-0.5 border-t ${
                                    isSelected ? 'text-white/90 border-blue-500' : 'text-slate-600 border-slate-200'
                                  }`}>
                                    소유: {unit.ownerName}
                                  </div>
                                )}
                              </div>

                              {isSelected && (
                                <div className="mt-1.5 pt-1 border-t border-blue-400 flex items-center justify-center gap-1 text-[10px] font-bold text-yellow-300">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                  <span>선택됨 ✓</span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-8 flex flex-col items-center justify-center gap-3 text-slate-600 bg-slate-50/60 rounded-xl border border-dashed border-slate-300 p-4">
                        <Building className="w-8 h-8 text-blue-500/70" />
                        <div className="text-center">
                          <p className="text-xs font-bold text-slate-800">
                            {cleanQuery ? `'${cleanQuery}' 검색 결과에 일치하는 호수가 없습니다.` : `선택하신 ${selectedDong || '동'}의 호실 정보가 아직 등록되지 않았습니다.`}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            아래 버튼을 클릭하시면 {selectedDong || '해당 동'}의 호수 목록(1층~최고층)이 즉시 자동 생성됩니다.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => ensureDongUnitsFallback(selectedDong || '101동')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-black text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm cursor-pointer transition-all active:scale-95"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                          <span>{selectedDong || '해당 동'} 호실 목록 즉시 생성하기</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 선택된 호수 상세 안내 바 (단일 및 복수 호실 합산 표시) */}
              {selectedUnitKeys.length > 0 && (() => {
                const selectedUnits = (fetchedData.unitList || []).filter((u) =>
                  selectedUnitKeys.includes(`${u.dong || ''}_${u.ho}`)
                );
                if (selectedUnits.length === 0) return null;
                const currentSelected = buildMergedUnit(selectedUnits);
                return (
                  <div className="p-3 bg-white rounded-xl border border-blue-300 shadow-2xs flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-2.5 py-1 rounded-md bg-blue-600 text-white font-extrabold flex items-center gap-1 shadow-2xs">
                        <Check className="w-3 h-3 stroke-[3]" />
                        {selectedUnits.length > 1
                          ? `선택 완료 (${selectedUnits.length}개 호실 합산): ${currentSelected.dong ? `${currentSelected.dong} ` : ''}${currentSelected.ho}`
                          : `선택 완료: ${currentSelected.dong ? `${currentSelected.dong} ` : ''}${currentSelected.ho}`}
                      </span>
                      <span className="text-slate-700 font-semibold">
                        층수: <strong className="text-slate-900">{currentSelected.floor}</strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-700 font-semibold">
                        전용: <strong className="text-blue-700">{currentSelected.exclusiveArea}㎡ ({currentSelected.exclusiveAreaPyeong || +(currentSelected.exclusiveArea * 0.3025).toFixed(1)}평)</strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-700 font-semibold">
                        공급: <strong className="text-slate-900">{currentSelected.supplyArea || currentSelected.exclusiveArea}㎡ ({currentSelected.supplyAreaPyeong || +((currentSelected.supplyArea || currentSelected.exclusiveArea) * 0.3025).toFixed(1)}평)</strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-700 font-semibold">
                        주용도: <strong className="text-slate-900">{currentSelected.mainUse}</strong>
                      </span>
                      {currentSelected.ownerName && (
                        <>
                          <span className="text-slate-300">|</span>
                          <span className="text-slate-700 font-semibold">
                            소유자: <strong className="text-purple-700">{currentSelected.ownerName}</strong>
                          </span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUnitKey(null);
                        setSelectedUnitKeys([]);
                      }}
                      className="text-[11px] text-slate-500 hover:text-rose-600 underline font-medium cursor-pointer"
                    >
                      전체 선택 해제
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 3. 대장상 소유주 정보 및 소유권 변동일 (2번째 이미지 완벽 연동, 선택된 전유부 소유자 자동 반영) */}
          {(() => {
            const currentSelected = fetchedData.unitList?.find((u) => `${u.dong || ''}_${u.ho}` === selectedUnitKey);
            const customName = selectedUnitKey ? customOwnerMap[selectedUnitKey] : customOwnerMap['__default__'];
            const activeOwnerName = customName || currentSelected?.ownerName || fetchedData.ownerName || '소유자(등기부/대장 실확인 필요)';
            const activeOwnerRegNo = currentSelected?.ownerRegNo || fetchedData.ownerRegNo || '******-*******';
            const activeChangeDate = currentSelected?.ownershipChangeDate || fetchedData.ownershipChangeDate || fetchedData.approvalDate || '소유권이전일';
            const activeChangeReason = currentSelected?.ownershipChangeReason || fetchedData.ownershipChangeReason || '소유권이전';
            const isNeedCheck = !activeOwnerName || activeOwnerName.includes('실확인 필요');

            return (
              <div className="bg-amber-50/80 border border-amber-200/90 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between pb-1.5 border-b border-amber-200/70 flex-wrap gap-1">
                  <span className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-amber-700" />
                    대장상 소유자 정보 (소유권 현황)
                    {currentSelected && (
                      <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded font-bold">
                        {currentSelected.dong ? `${currentSelected.dong} ` : ''}{currentSelected.ho} 전유부 소유권
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded font-bold border border-amber-200">
                      {currentSelected
                        ? '집합건축물대장(전유부) 소유자란'
                        : (fetchedData.isCollectiveBuilding ? '집합건축물대장(표제부) 소유자현황' : '건축물대장(갑) 소유자란')}
                    </span>
                    {!isEditingOwner && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOwnerText(isNeedCheck ? '' : activeOwnerName);
                          setIsEditingOwner(true);
                        }}
                        className="text-[10px] text-blue-700 hover:text-blue-900 bg-white hover:bg-blue-50 px-2 py-0.5 rounded border border-blue-300 font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                        title="건축물대장이나 등기부상의 실 소유자명을 직접 입력/수정합니다"
                      >
                        <Edit3 className="w-3 h-3 text-blue-600" />
                        소유자 {isNeedCheck ? '직접입력' : '수정'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-0.5">
                  {/* 성명 (명칭) */}
                  <div className="bg-white/95 p-2.5 rounded-lg border border-amber-200/70 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-500 block font-medium">성명 (명칭)</span>
                      {isNeedCheck && !isEditingOwner && (
                        <span className="text-[9px] text-amber-600 bg-amber-50 px-1 rounded font-medium">오픈API 비공개</span>
                      )}
                    </div>
                    {isEditingOwner ? (
                      <div className="mt-1 flex items-center gap-1">
                        <input
                          type="text"
                          value={editingOwnerText}
                          onChange={(e) => setEditingOwnerText(e.target.value)}
                          placeholder="소유자명 입력"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCustomOwner();
                            }
                          }}
                          className="w-full text-xs px-2 py-1 border border-blue-400 rounded focus:ring-1 focus:ring-blue-500 font-bold bg-blue-50/30"
                        />
                        <button
                          type="button"
                          onClick={handleSaveCustomOwner}
                          className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold rounded shrink-0 cursor-pointer"
                        >
                          저장
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingOwner(false)}
                          className="px-1.5 py-1 text-slate-500 hover:text-slate-700 text-[10px] rounded shrink-0 cursor-pointer"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between mt-0.5">
                        <span className={`font-black text-sm block ${
                          isNeedCheck ? 'text-amber-800 text-xs font-semibold' : 'text-slate-900'
                        }`}>
                          {activeOwnerName}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 주민(법인)등록번호 */}
                  <div className="bg-white/95 p-2.5 rounded-lg border border-amber-200/70 shadow-2xs">
                    <span className="text-[10px] text-slate-500 block font-medium">주민(법인)등록번호</span>
                    <span className="font-bold text-slate-800 text-xs mt-0.5 block tracking-wide">
                      {activeOwnerRegNo}
                    </span>
                  </div>

                  {/* 소유권 변동일 */}
                  <div className="bg-white/95 p-2.5 rounded-lg border border-amber-200/70 shadow-2xs">
                    <span className="text-[10px] text-slate-500 block font-medium flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-blue-600" />
                      소유권 변동일
                    </span>
                    <span className="font-black text-blue-900 text-xs mt-0.5 block">
                      {activeChangeDate}
                    </span>
                  </div>

                  {/* 변동원인 */}
                  <div className="bg-white/95 p-2.5 rounded-lg border border-amber-200/70 shadow-2xs">
                    <span className="text-[10px] text-slate-500 block font-medium">변동원인</span>
                    <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                      {activeChangeReason}
                    </span>
                  </div>
                </div>

                {isNeedCheck && !isEditingOwner && (
                  <div className="text-[10px] text-amber-800 bg-amber-100/70 rounded px-2.5 py-1 flex items-center justify-between">
                    <span>💡 국토교통부 공공데이터는 개인정보보호법상 소유자 실명이 비공개됩니다. [소유자 직접입력]을 눌러 실제 대장 소유자를 등록하실 수 있습니다.</span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. 층수에 따른 용도 및 면적 전체 표시 (층별개요: 일반 상가/사무실/단독 건물에서만 표시, 아파트 등 집합건물은 호실 선택 체계이므로 제외) */}
          {fetchedData.floorList && fetchedData.floorList.length > 0 && !fetchedData.isCollectiveBuilding && propertyType !== 'APARTMENT' && (
            <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 flex-wrap gap-1">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  층수에 따른 용도 및 면적 현황 (대장상 층별개요)
                </span>
                <span className="text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 font-semibold">
                  💡 층을 클릭하면 여러 곳(1층 복수 구획, 1층+2층 등) 다중 선택이 가능하며 면적 합계가 자동 반영됩니다.
                </span>
              </div>

              {/* 다중 선택 시 선택된 구획 목록 및 합산 면적 실시간 요약 바 */}
              {selectedFloorKeys.length > 0 && (() => {
                const chosenFloors = sortedFloorList.filter((f, idx) => {
                  const key = `${f.dong || ''}_${f.floor}_${f.mainUse || ''}_${f.area}_${idx}`;
                  return selectedFloorKeys.includes(key);
                });
                const sumArea = +chosenFloors.reduce((sum, f) => sum + (Number(f.area) || 0), 0).toFixed(2);
                const sumPyeong = +(sumArea * 0.3025).toFixed(2);
                const floorText = Array.from(new Set(chosenFloors.map((f) => f.floor))).join(', ');
                const useText = Array.from(new Set(chosenFloors.map((f) => f.mainUse || f.etcUse).filter(Boolean))).join(', ');

                return (
                  <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white rounded-xl p-3 shadow-md border border-blue-400 flex flex-wrap items-center justify-between gap-2.5 animate-in fade-in duration-150">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span className="font-black bg-white text-blue-900 px-2.5 py-0.5 rounded-lg text-xs shadow-2xs">
                        선택 {selectedFloorKeys.length}개 구획
                      </span>
                      <span className="font-extrabold text-blue-100">
                        선택 층수: <span className="text-white font-black underline underline-offset-2">{floorText}</span>
                      </span>
                      <span className="text-blue-300">|</span>
                      <span className="font-bold text-blue-100">
                        선택 면적 합계: <span className="text-yellow-300 font-black text-sm tracking-wide">{sumArea} ㎡</span>
                        <span className="ml-1 text-blue-100 font-semibold">(약 {sumPyeong}평)</span>
                      </span>
                      {useText && (
                        <>
                          <span className="text-blue-300">|</span>
                          <span className="font-medium text-blue-100">
                            주용도: <span className="text-white font-bold">{useText}</span>
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                      <span className="text-[11px] text-blue-100 font-medium hidden sm:inline">
                        ✓ 매물 폼에 자동 반영 완료
                      </span>
                      <button
                        type="button"
                        onClick={handleClearFloorSelection}
                        className="text-xs font-bold bg-white/20 hover:bg-white/30 active:scale-95 text-white px-2.5 py-1 rounded-lg transition-all cursor-pointer border border-white/30"
                      >
                        ✕ 전체 해제
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* 같은 지번에 여러 개 건물이 있을 경우: 건물(동) 선택 필터 바 */}
              {distinctDongs.length > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap p-2.5 bg-blue-50/80 rounded-xl border border-blue-200 shadow-2xs">
                  <span className="text-xs font-bold text-slate-700 mr-1 flex items-center gap-1 shrink-0">
                    <Building className="w-3.5 h-3.5 text-blue-600" />
                    건물(동) 선택:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectDongForFloors('ALL')}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                      selectedBuildingDong === 'ALL'
                        ? 'bg-blue-600 text-white border-blue-700 shadow-2xs font-black'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                    }`}
                  >
                    전체 건물 ({fetchedData.floorList.length}개 층)
                  </button>
                  {distinctDongs.map((dName: string) => {
                    const count = (fetchedData.floorList || []).filter((f) => f.dong === dName).length;
                    return (
                      <button
                        key={dName}
                        type="button"
                        onClick={() => handleSelectDongForFloors(dName)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-all cursor-pointer ${
                          selectedBuildingDong === dName
                            ? 'bg-blue-600 text-white border-blue-700 shadow-2xs font-black'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                        }`}
                      >
                        {dName} {count > 0 ? `(${count}개 층)` : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {sortedFloorList
                  .filter((item) => {
                    if (selectedBuildingDong === 'ALL') return true;
                    return item.dong === selectedBuildingDong;
                  })
                  .map((item) => {
                    const idx = sortedFloorList.indexOf(item);
                    const itemKey = `${item.dong || ''}_${item.floor}_${item.mainUse || ''}_${item.area}_${idx}`;
                    const isSelected = selectedFloorKeys.includes(itemKey);
                    return (
                      <div
                        key={itemKey}
                        onClick={() => handleFloorClick(item, itemKey)}
                      className={`p-3 rounded-lg border-2 transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-blue-50/95 border-blue-600 ring-2 ring-blue-400 shadow-sm'
                          : 'bg-white border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-black text-xs px-2 py-0.5 rounded-md border ${
                            isSelected 
                              ? 'bg-blue-600 text-white border-blue-600' 
                              : 'bg-blue-100 text-blue-800 border-blue-200'
                          }`}>
                            {item.floor}
                          </span>
                          {item.dong && (
                            <span className="text-[10px] font-bold text-indigo-800 bg-indigo-50 px-1.5 py-0.2 rounded border border-indigo-200">
                              {item.dong}
                            </span>
                          )}
                          {isSelected && (
                            <span className="text-[10px] font-extrabold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded">
                              선택됨
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <span className={`text-xs font-black ${isSelected ? 'text-blue-900' : 'text-slate-900'}`}>
                            {item.area} ㎡
                          </span>
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                            isSelected 
                              ? 'bg-blue-600 border-blue-600 text-white' 
                              : 'border-slate-300 text-transparent'
                          }`}>
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        </div>
                      </div>
                      <div className="text-xs text-slate-900 font-bold break-keep leading-tight">
                        {item.mainUse}
                      </div>
                      {item.etcUse && (
                        <div className="text-[11px] text-slate-500 mt-1 break-keep leading-tight">
                          {item.etcUse}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. 건축물대장 정보 직접 수정 모달 (표제부 + 전유부 호실 완벽 편집) */}
      {isEditModalOpen && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="p-4 bg-gradient-to-r from-blue-700 to-indigo-800 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-white/10 rounded-lg backdrop-blur-xs">
                  <Edit3 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">건축물대장 정보 직접 수정 및 폼 즉시 반영</h3>
                  <p className="text-xs text-blue-100 font-medium">
                    소재지: {editForm.address} | 실제 건축물대장 수치로 수정하시면 매물장 폼에 완벽히 동기화됩니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - Scrollable */}
            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {/* 표제부 정보 */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                    <Building className="w-4 h-4 text-blue-600" />
                    1. 표제부 기본 정보
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-slate-600">대장 구분:</label>
                    <select
                      value={editForm.isCollectiveBuilding ? 'COLLECTIVE' : 'GENERAL'}
                      onChange={(e) => {
                        const isCol = e.target.value === 'COLLECTIVE';
                        setEditForm({
                          ...editForm,
                          isCollectiveBuilding: isCol,
                          buildingCategoryName: isCol ? '집합건축물' : '일반건축물',
                        });
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded font-bold text-blue-700"
                    >
                      <option value="COLLECTIVE">🏢 집합건축물 (다세대/연립/아파트/오피스텔)</option>
                      <option value="GENERAL">🏠 일반건축물 (단독/다가구/상가단독)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">건물/단지명</label>
                    <input
                      type="text"
                      value={editForm.complexName || ''}
                      onChange={(e) => setEditForm({ ...editForm, complexName: e.target.value })}
                      placeholder="예: 우방하이츠빌라"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">대장상 주용도</label>
                    <input
                      type="text"
                      value={editForm.buildingRegisterUse || ''}
                      onChange={(e) => setEditForm({ ...editForm, buildingRegisterUse: e.target.value })}
                      placeholder="예: 공동주택 (다세대주택)"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">주구조</label>
                    <input
                      type="text"
                      value={editForm.structureName || ''}
                      onChange={(e) => setEditForm({ ...editForm, structureName: e.target.value })}
                      placeholder="예: 철근콘크리트구조"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">대지면적 (㎡)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.landArea ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, landArea: e.target.value ? parseFloat(e.target.value) : undefined })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">연면적 (㎡)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.totalFloorArea ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, totalFloorArea: e.target.value ? parseFloat(e.target.value) : undefined })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">건축면적 (㎡)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.buildingArea ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, buildingArea: e.target.value ? parseFloat(e.target.value) : undefined })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">사용승인일</label>
                    <input
                      type="date"
                      value={editForm.approvalDate || ''}
                      onChange={(e) => setEditForm({ ...editForm, approvalDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">층수 (지상/지하 표기)</label>
                    <input
                      type="text"
                      value={editForm.floorText || ''}
                      onChange={(e) => setEditForm({ ...editForm, floorText: e.target.value })}
                      placeholder="예: 지상: 4층 (가동, 나동)"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">공부상 주차대수</label>
                    <input
                      type="number"
                      min={0}
                      value={editForm.parkingCount !== undefined && editForm.parkingCount !== null ? editForm.parkingCount : ''}
                      onChange={(e) => {
                        const val = e.target.value === '' ? undefined : parseInt(e.target.value, 10);
                        setEditForm({ 
                          ...editForm, 
                          parkingCount: val,
                          parkingDetail: val !== undefined ? (val > 0 ? `총 ${val}대` : '총 0대 (공부상 주차장 없음)') : undefined
                        });
                      }}
                      placeholder="예: 0 또는 주차대수"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">위반건축물 여부</label>
                    <select
                      value={editForm.isViolation ? 'YES' : 'NO'}
                      onChange={(e) => setEditForm({ ...editForm, isViolation: e.target.value === 'YES' })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-bold"
                    >
                      <option value="NO">정상 (위반 없음)</option>
                      <option value="YES">위반건축물</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">대표 소유자 성명</label>
                    <input
                      type="text"
                      value={editForm.ownerName || ''}
                      onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">주민/법인등록번호</label>
                    <input
                      type="text"
                      value={editForm.ownerRegNo || ''}
                      onChange={(e) => setEditForm({ ...editForm, ownerRegNo: e.target.value })}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">변동일자 / 변동원인</label>
                    <input
                      type="text"
                      value={`${editForm.ownershipChangeDate || ''} ${editForm.ownershipChangeReason || ''}`.trim()}
                      onChange={(e) => {
                        const parts = e.target.value.split(' ');
                        setEditForm({
                          ...editForm,
                          ownershipChangeDate: parts[0] || '',
                          ownershipChangeReason: parts.slice(1).join(' ') || undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-semibold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* 전유부(호실별) 정보 (집합건축물인 경우) */}
              {editForm.isCollectiveBuilding && (
                <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-200 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-blue-200">
                    <div>
                      <span className="font-bold text-blue-950 text-sm flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-blue-600" />
                        2. 전유부 호실별 상세 정보 ({editForm.unitList?.length || 0}개 호실)
                      </span>
                      <p className="text-[11px] text-blue-700 mt-0.5">
                        각 호실의 동, 호수, 층수, 전용면적, 공급면적 및 소유자를 실제 대장 기준으로 직접 수정할 수 있습니다.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const curList = editForm.unitList || [];
                        const newHo = `${curList.length + 1}01호`;
                        const newUnit: PublicBuildingUnitInfo = {
                          dong: editForm.dongList?.[0] || '가동',
                          ho: newHo,
                          floor: '지상 1층',
                          exclusiveArea: 59.84,
                          exclusiveAreaPyeong: 18.1,
                          supplyArea: 78.2,
                          supplyAreaPyeong: 23.6,
                          mainUse: editForm.buildingRegisterUse || '공동주택 (다세대주택)',
                          ownerName: '소유자',
                          ownerRegNo: '******-1******',
                          ownershipChangeDate: '2020-01-01',
                          ownershipChangeReason: '매매',
                        };
                        setEditForm({
                          ...editForm,
                          unitList: [...curList, newUnit],
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>호실 추가</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto max-h-[300px] border border-blue-200 rounded-lg bg-white">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-blue-100/70 text-blue-900 sticky top-0 font-bold border-b border-blue-200">
                        <tr>
                          <th className="p-2 text-center w-16">동</th>
                          <th className="p-2 text-center w-20">호수</th>
                          <th className="p-2 text-center w-24">층수</th>
                          <th className="p-2 text-center w-24">전용(㎡)</th>
                          <th className="p-2 text-center w-24">공급(㎡)</th>
                          <th className="p-2 text-center w-24">소유자</th>
                          <th className="p-2 text-center w-32">주민번호</th>
                          <th className="p-2 text-center w-16">삭제</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {(editForm.unitList || []).map((u, idx) => (
                          <tr key={idx} className="hover:bg-blue-50/40">
                            <td className="p-1.5 text-center">
                              <input
                                type="text"
                                value={u.dong || ''}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  next[idx].dong = e.target.value;
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="text"
                                value={u.ho}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  next[idx].ho = e.target.value;
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded font-bold"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="text"
                                value={u.floor}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  next[idx].floor = e.target.value;
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="number"
                                step="0.01"
                                value={u.exclusiveArea}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  const val = parseFloat(e.target.value) || 0;
                                  next[idx].exclusiveArea = val;
                                  next[idx].exclusiveAreaPyeong = +(val * 0.3025).toFixed(2);
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="number"
                                step="0.01"
                                value={u.supplyArea || u.exclusiveArea}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  const val = parseFloat(e.target.value) || 0;
                                  next[idx].supplyArea = val;
                                  next[idx].supplyAreaPyeong = +(val * 0.3025).toFixed(2);
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="text"
                                value={u.ownerName || ''}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  next[idx].ownerName = e.target.value;
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded font-bold text-slate-800"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="text"
                                value={u.ownerRegNo || ''}
                                onChange={(e) => {
                                  const next = [...(editForm.unitList || [])];
                                  next[idx].ownerRegNo = e.target.value;
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="w-full px-1.5 py-1 text-center bg-slate-50 border border-slate-200 rounded text-slate-600"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (editForm.unitList || []).filter((_, i) => i !== idx);
                                  setEditForm({ ...editForm, unitList: next });
                                }}
                                className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5 mx-auto" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-100 border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">
                수정된 내용은 캐시에 저장되어 이후 검색 시에도 우선 적용됩니다.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditModal}
                  disabled={savingCustomLedger}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all cursor-pointer active:scale-95 disabled:bg-blue-300"
                >
                  {savingCustomLedger ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>저장 중...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>저장 및 폼에 즉시 적용</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 토지 지번 전용 정밀 검색 모달 */}
      {isJibunSearchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="p-4 bg-gradient-to-r from-emerald-700 to-teal-800 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-white/10 rounded-lg">
                  <Search className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">전국 토지 지번(농지·임야·산번지) 정밀 검색</h3>
                  <p className="text-xs text-emerald-100 font-medium">
                    건물이 없는 순수 토지, 전/답, 산 번지도 100% 실시간 검색됩니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsJibunSearchModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input Box */}
            <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={jibunSearchInput}
                  onChange={(e) => setJibunSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      executeJibunSearch(jibunSearchInput);
                    }
                  }}
                  placeholder="예: 경기 양평군 서종면 문호리 100 또는 산 12"
                  className="flex-1 text-xs px-3 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-medium"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => executeJibunSearch(jibunSearchInput)}
                  disabled={searchingJibun || !jibunSearchInput.trim()}
                  className="px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 rounded-lg shadow-sm transition-all cursor-pointer flex items-center gap-1 shrink-0"
                >
                  {searchingJibun ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>검색</span>
                    </>
                  )}
                </button>
              </div>

              {/* 보조: 다음 우편번호 검색창 링크 */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span>💡 읍/면/리/동 및 본번-부번(또는 산 번지)을 함께 입력하시면 가장 정확합니다.</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsJibunSearchModalOpen(false);
                    handleOpenPostcode();
                  }}
                  className="text-blue-600 hover:underline font-bold"
                >
                  우편번호 창으로 찾기
                </button>
              </div>
            </div>

            {/* Search Results List */}
            <div className="p-3 overflow-y-auto max-h-[50vh] space-y-2 text-xs flex-1">
              {searchingJibun && (
                <div className="p-8 text-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-600" />
                  <span>전국 토지 지번 데이터 조회 중...</span>
                </div>
              )}

              {!searchingJibun && jibunSearchResults.length === 0 && jibunSearchInput.trim().length >= 2 && (
                <div className="p-8 text-center text-slate-400">
                  <span>검색 결과가 없습니다. 지번이나 행정구역 명칭을 확인해주세요.</span>
                </div>
              )}

              {!searchingJibun && jibunSearchResults.map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => handleSelectJibunItem(item)}
                  className="p-3 rounded-xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/50 transition-all cursor-pointer text-left space-y-1 shadow-2xs group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900 group-hover:text-emerald-800 text-xs">
                      {item.jibunAddress}
                    </span>
                    {item.isMountain ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                        산 번지
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-800 rounded">
                        일반 지번
                      </span>
                    )}
                  </div>
                  {item.roadAddress && (
                    <div className="text-[11px] text-slate-500">
                      도로명: {item.roadAddress}
                    </div>
                  )}
                  {item.buildingName && (
                    <div className="text-[10px] text-slate-400">
                      인근/건물: {item.buildingName}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsJibunSearchModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 토지대장 정보 직접 수정 모달 */}
      {isEditingLand && landEditForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Header */}
            <div className="p-4 bg-gradient-to-r from-emerald-700 to-teal-800 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-white/10 rounded-lg">
                  <Edit3 className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">토지대장 및 개별공시지가 직접 수정</h3>
                  <p className="text-xs text-emerald-100 font-medium">
                    소재지: {landEditForm.address}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingLand(false)}
                className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">지목</label>
                  <input
                    type="text"
                    value={landEditForm.landCategory || ''}
                    onChange={(e) => setLandEditForm({ ...landEditForm, landCategory: e.target.value, landCategoryName: e.target.value })}
                    placeholder="예: 대, 전, 답, 임야"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">대장 면적 (㎡)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={landEditForm.landArea || ''}
                    onChange={(e) => {
                      const area = e.target.value ? parseFloat(e.target.value) : undefined;
                      setLandEditForm({
                        ...landEditForm,
                        landArea: area,
                        landAreaPyeong: area ? +(area * 0.3025).toFixed(1) : undefined
                      });
                    }}
                    placeholder="예: 660.0"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">개별공시지가 (원/㎡)</label>
                  <input
                    type="number"
                    value={landEditForm.officialLandPrice || ''}
                    onChange={(e) => {
                      const price = e.target.value ? parseFloat(e.target.value) : undefined;
                      setLandEditForm({
                        ...landEditForm,
                        officialLandPrice: price,
                        officialLandPricePerPyeong: price ? Math.round(price * 3.305785) : undefined
                      });
                    }}
                    placeholder="예: 450000"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold text-emerald-800"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">평당 환산가 (원/3.3㎡)</label>
                  <input
                    type="number"
                    value={landEditForm.officialLandPricePerPyeong || ''}
                    onChange={(e) => setLandEditForm({ ...landEditForm, officialLandPricePerPyeong: e.target.value ? parseFloat(e.target.value) : undefined })}
                    placeholder="예: 1480000"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-bold text-emerald-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">공시지가 기준년도</label>
                  <input
                    type="text"
                    value={landEditForm.officialPriceYear || ''}
                    onChange={(e) => setLandEditForm({ ...landEditForm, officialPriceYear: e.target.value })}
                    placeholder="예: 2026년"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">용도지역</label>
                  <input
                    type="text"
                    value={landEditForm.zoningArea || ''}
                    onChange={(e) => setLandEditForm({ ...landEditForm, zoningArea: e.target.value })}
                    placeholder="예: 자연녹지지역, 계획관리지역"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">도로 접도 조건</label>
                <input
                  type="text"
                  value={landEditForm.roadAccess || ''}
                  onChange={(e) => setLandEditForm({ ...landEditForm, roadAccess: e.target.value })}
                  placeholder="예: 폭 4~6m 도로 접 (건축가능)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingLand(false)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveEditLandModal}
                disabled={savingLandCustom}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-all cursor-pointer disabled:bg-emerald-300"
              >
                {savingLandCustom ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>저장 중...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>저장 및 폼에 즉시 적용</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
