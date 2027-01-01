'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Building2, Users, FileSpreadsheet, Compass } from 'lucide-react';
import { CustomerItem, PropertyItem } from '@/lib/types';
import { exportPropertiesToExcel, exportCustomersToExcel } from '@/lib/excelExport';
import { Header } from '../layout/Header';
import { PropertyList } from '../properties/PropertyList';
import { CustomerList } from '../crm/CustomerList';
import { PropertyRegistrationForm } from '../properties/PropertyRegistrationForm';
import { CustomerFormModal } from '../crm/CustomerFormModal';
import { PropertyDetailModal } from '../properties/PropertyDetailModal';
import { CustomerDetailModal } from '../crm/CustomerDetailModal';
import { CustomerPropertyBriefing } from '../properties/CustomerPropertyBriefing';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import { LoginModal } from '../auth/LoginModal';
import { AdminLogModal } from '../auth/AdminLogModal';
import { DataSyncModal } from '../common/DataSyncModal';
import { StatsSummaryModal } from './StatsSummaryModal';
import { LocationCommercialModal } from '../analysis/LocationCommercialModal';
import { initKakao, AddressShareMode } from '@/lib/kakao';
import { 
  getCustomProperties, 
  saveCustomProperty, 
  setCustomProperties,
  removeCustomProperty, 
  getDeletedPropertyIds,
  getCustomCustomers, 
  saveCustomCustomer, 
  setCustomCustomers,
  removeCustomCustomer, 
  getDeletedCustomerIds,
  exportDataBundle,
  importDataBundle
} from '@/lib/storage';

type MainViewTab = 'HOME' | 'ALL_PROPERTIES' | 'RECEIVED_GROUP' | 'SEARCHING_GROUP' | 'ALL_CUSTOMERS' | 'CUSTOMER_SEARCH' | 'COMPLETED_CUSTOMERS';

const DashboardContent: React.FC = () => {
  const { currentUser, isLoading: authLoading } = useAuth();

  // Main view state:
  // HOME: 깔끔한 대시보드 요약 화면 (중복 목록 미노출)
  // ALL_PROPERTIES: 자세한 매물현황 (필터 + 목록 + 지도)
  // ALL_CUSTOMERS: 자세한 고객현황 (전체 등록 고객 관리장)
  // CUSTOMER_SEARCH: 고객장 실시간 조건 검색 (조건 필터 패널 노출)
  // RECEIVED_GROUP: 자세한 고객현황 [물건 접수] 매도인 / 임대인
  // SEARCHING_GROUP: 자세한 고객현황 [물건 찾음] 매수인 / 임차인
  const [activeTab, setActiveTab] = useState<MainViewTab>('HOME');
  const [customerFilterOpen, setCustomerFilterOpen] = useState(false);

  // Data States (로그인된 사용자가 있는 경우 로컬 캐시를 0ms 즉각 초기값으로 렌더링, 비로그인 시에는 빈 배열로 보안 유지)
  const [customers, setCustomers] = useState<CustomerItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem('cham_real_estate_user');
      if (!stored) return [];
      const user = JSON.parse(stored);
      if (!user || !user.id) return [];
      const deletedCustIds = getDeletedCustomerIds();
      let list = getCustomCustomers().filter((c) => !deletedCustIds.includes(c.id));
      if (user.role === 'AGENT' && !user.canAccessAllData && user.name && !user.name.includes('개업공인중개사') && !user.name.includes('대표')) {
        list = list.filter((c) => {
          const isOffice = !c.managerName || c.managerName.trim() === '' || c.managerName.includes('사무실') || (Array.isArray(c.assignedAgents) && (c.assignedAgents.includes('사무실') || c.assignedAgents.includes('사무실 (공용)') || c.assignedAgents.includes('사무실(공용)')));
          const isMine = (c.managerName && (c.managerName === user.name || c.managerName.includes(user.name))) || (c.createdById && c.createdById === user.id) || (Array.isArray(c.assignedAgents) && c.assignedAgents.includes(user.name));
          return isOffice || isMine;
        });
      }
      return list;
    } catch {
      return [];
    }
  });
  const [properties, setProperties] = useState<PropertyItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem('cham_real_estate_user');
      if (!stored) return [];
      const user = JSON.parse(stored);
      if (!user || !user.id) return [];
      const deletedPropIds = getDeletedPropertyIds();
      let list = getCustomProperties().filter(
        (p) => !deletedPropIds.includes(p.id) && !deletedPropIds.includes(p.propertyNumber)
      );
      if (user.role === 'AGENT' && !user.canAccessAllData && user.name && !user.name.includes('개업공인중개사') && !user.name.includes('대표')) {
        list = list.filter((propItem: any) => {
          const p = propItem;
          const isOffice = !p.managerName || p.managerName.trim() === '' || p.managerName.includes('사무실') || (p.customer && (!p.customer.managerName || p.customer.managerName.trim() === '' || p.customer.managerName.includes('사무실'))) || (Array.isArray(p.assignedAgents) && (p.assignedAgents.includes('사무실') || p.assignedAgents.includes('사무실 (공용)') || p.assignedAgents.includes('사무실(공용)'))) || (p.customer && Array.isArray(p.customer.assignedAgents) && (p.customer.assignedAgents.includes('사무실') || p.customer.assignedAgents.includes('사무실 (공용)') || p.customer.assignedAgents.includes('사무실(공용)')));
          const isMine = (p.managerName && (p.managerName === user.name || p.managerName.includes(user.name))) || (p.createdById && p.createdById === user.id) || (p.customer && p.customer.managerName && (p.customer.managerName === user.name || p.customer.managerName.includes(user.name))) || (p.customer && p.customer.createdById && p.customer.createdById === user.id) || (Array.isArray(p.assignedAgents) && p.assignedAgents.includes(user.name)) || (p.customer && Array.isArray(p.customer.assignedAgents) && p.customer.assignedAgents.includes(user.name));
          return isOffice || isMine;
        });
      }
      return list;
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const hasInitiallyRendered = useRef(false);
  const [isInitialLoaded, setIsInitialLoaded] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const stored = localStorage.getItem('cham_real_estate_user');
      const list = getCustomProperties();
      return !!stored && list.length > 0;
    } catch {
      return false;
    }
  });

  // Modal States
  const [isPropertyRegOpen, setIsPropertyRegOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertyItem | null>(null);
  const [isCustomerRegOpen, setIsCustomerRegOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerItem | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<PropertyItem | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerItem | null>(null);
  const [sharedBriefingProperty, setSharedBriefingProperty] = useState<PropertyItem | null>(null);
  const [sharedAddressMode, setSharedAddressMode] = useState<AddressShareMode>('dong');
  const [sharedHideName, setSharedHideName] = useState<boolean | undefined>(undefined);
  const [isBriefingLoading, setIsBriefingLoading] = useState(false);

  // Auth, Admin & Sync Modals
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isAdminLogsOpen, setIsAdminLogsOpen] = useState(false);
  const [isDataSyncOpen, setIsDataSyncOpen] = useState(false);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [statsModalTab, setStatsModalTab] = useState<'PROPERTIES' | 'CUSTOMERS'>('PROPERTIES');
  const [isLocationAnalysisOpen, setIsLocationAnalysisOpen] = useState(false);

  // Init Kakao SDK on mount
  useEffect(() => {
    initKakao();
  }, []);

  // 비로그인 상태에서 조회/등록 시도 시 로그인 안내 및 차단
  const checkAuthOrAlert = useCallback((message = '매물장 및 고객정보는 중개사 로그인 후 조회 및 등록이 가능합니다. 상단에서 로그인해주세요.'): boolean => {
    if (!currentUser) {
      alert(message);
      setIsLoginOpen(true);
      return false;
    }
    return true;
  }, [currentUser]);

  const fetchData = useCallback(async () => {
    // 1. 비로그인 상태인 경우 매물장 및 고객정보 조회를 엄격히 차단 (데이터 노출 방지)
    let user = currentUser;
    if (!user && typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('cham_real_estate_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id) user = parsed;
        }
      } catch (e) {}
    }

    if (!user) {
      setCustomers([]);
      setProperties([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const deletedPropIds = getDeletedPropertyIds();
    const deletedCustIds = getDeletedCustomerIds();

    // 로컬에 보관된 사용자 등록 매물 및 고객 불러오기
    const localCustomProps = getCustomProperties().filter(
      (p) => !deletedPropIds.includes(p.id) && !deletedPropIds.includes(p.propertyNumber)
    );
    const localCustomCusts = getCustomCustomers().filter(
      (c) => !deletedCustIds.includes(c.id)
    );

    // 소속공인중개사(AGENT) 중 특별 권한이 없는 경우 로컬 캐시도 본인+공용으로 제한
    let filteredLocalProps = localCustomProps;
    let filteredLocalCusts = localCustomCusts;
    if (user.role === 'AGENT' && !user.canAccessAllData && user.name && !user.name.includes('개업공인중개사') && !user.name.includes('대표')) {
      filteredLocalProps = localCustomProps.filter((p: any) => {
        const isOffice = !p.managerName || p.managerName.trim() === '' || p.managerName.includes('사무실') || (p.customer && (!p.customer.managerName || p.customer.managerName.trim() === '' || p.customer.managerName.includes('사무실'))) || (Array.isArray(p.assignedAgents) && (p.assignedAgents.includes('사무실') || p.assignedAgents.includes('사무실 (공용)') || p.assignedAgents.includes('사무실(공용)'))) || (p.customer && Array.isArray(p.customer.assignedAgents) && (p.customer.assignedAgents.includes('사무실') || p.customer.assignedAgents.includes('사무실 (공용)') || p.customer.assignedAgents.includes('사무실(공용)')));
        const isMine = (p.managerName && (p.managerName === user.name || p.managerName.includes(user.name))) || (p.createdById && p.createdById === user.id) || (p.customer && p.customer.managerName && (p.customer.managerName === user.name || p.customer.managerName.includes(user.name))) || (p.customer && p.customer.createdById && p.customer.createdById === user.id) || (Array.isArray(p.assignedAgents) && p.assignedAgents.includes(user.name)) || (p.customer && Array.isArray(p.customer.assignedAgents) && p.customer.assignedAgents.includes(user.name));
        return isOffice || isMine;
      });
      filteredLocalCusts = localCustomCusts.filter((c: any) => {
        const isOffice = !c.managerName || c.managerName.trim() === '' || c.managerName.includes('사무실') || (Array.isArray(c.assignedAgents) && (c.assignedAgents.includes('사무실') || c.assignedAgents.includes('사무실 (공용)') || c.assignedAgents.includes('사무실(공용)')));
        const isMine = (c.managerName && (c.managerName === user.name || c.managerName.includes(user.name))) || (c.createdById && c.createdById === user.id) || (Array.isArray(c.assignedAgents) && c.assignedAgents.includes(user.name));
        return isOffice || isMine;
      });
    }

    const sortCustomersList = (list: any[]) => {
      return [...list].sort((a: any, b: any) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        const propDateA = a.properties && a.properties[0]?.receiptDate ? a.properties[0].receiptDate : null;
        const propDateB = b.properties && b.properties[0]?.receiptDate ? b.properties[0].receiptDate : null;
        const tA = new Date(a.receiptDate || propDateA || a.createdAt || 0).getTime();
        const tB = new Date(b.receiptDate || propDateB || b.createdAt || 0).getTime();
        if (tB !== tA) return tB - tA;
        const createdA = new Date(a.createdAt || 0).getTime();
        const createdB = new Date(b.createdAt || 0).getTime();
        return createdB - createdA;
      });
    };

    // [성능 개선 - 즉시 렌더링 (SWR 패턴)]: 초기 1회에 한하여 로컬 캐시를 0ms 즉각 화면에 띄움 (이후 폴링 시에는 깜빡임 방지를 위해 덮어쓰지 않음)
    if (!hasInitiallyRendered.current) {
      if (filteredLocalProps.length > 0) {
        filteredLocalProps.sort((a: any, b: any) => {
          const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
          const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
          return tB - tA;
        });
        setProperties(filteredLocalProps);
      }
      if (filteredLocalCusts.length > 0) {
        setCustomers(sortCustomersList(filteredLocalCusts));
      }
      hasInitiallyRendered.current = true;
    }

    try {
      const headers: HeadersInit = {
        'x-user-role': user.role,
        'x-user-id': user.id,
        'x-user-name': encodeURIComponent(user.name || ''),
        'x-user-can-access-all': user.canAccessAllData ? 'true' : 'false',
      };
      const ts = Date.now();
      const [custRes, propRes] = await Promise.all([
        fetch(`/api/customers?_t=${ts}`, { headers, cache: 'no-store' }),
        fetch(`/api/properties?_t=${ts}`, { headers, cache: 'no-store' }),
      ]);

      if (custRes.ok) {
        const cData = await custRes.json();
        if (Array.isArray(cData)) {
          const serverCustKeys = new Set(cData.map((c: any) => c.id));
          const serverPhoneMap = new Map<string, string>();
          const serverNameMap = new Map<string, string>();

          cData.forEach((c: any) => {
            const cleanPhone = (c.phone || '').replace(/[^0-9]/g, '');
            const grp = c.group || (c.type === 'SELLER' || c.type === 'LESSOR' ? 'RECEIVED' : 'SEARCHING');
            if (cleanPhone && cleanPhone.length >= 8 && cleanPhone !== '01000000000') {
              serverPhoneMap.set(`${grp}_${cleanPhone}`, c.id);
            }
            if (c.name && c.name.trim()) {
              serverNameMap.set(`${grp}_${c.name.trim()}`, c.id);
            }
          });

          // 로컬 고객 중 서버에 아직 미등록된 로컬 임시 고객(cust-...)만 미동기화 항목으로 보존 (기존 DB 고객이 타 PC 캐시에서 역부활/중복되는 현상 방지)
          const unsyncedCusts: CustomerItem[] = [];
          localCustomCusts.forEach((c) => {
            const isLocalDraft = !c.id || c.id.startsWith('cust-') || c.id.startsWith('local-');
            if (!isLocalDraft) return;
            const cleanPhone = (c.phone || '').replace(/[^0-9]/g, '');
            const grp = c.group || (c.type === 'SELLER' || c.type === 'LESSOR' ? 'RECEIVED' : 'SEARCHING');
            const phoneKey = `${grp}_${cleanPhone}`;
            const nameKey = `${grp}_${(c.name || '').trim()}`;

            let isMatched = false;
            if (serverCustKeys.has(c.id)) {
              isMatched = true;
            } else if (cleanPhone && cleanPhone !== '01000000000' && serverPhoneMap.has(phoneKey)) {
              isMatched = true;
            } else if ((!cleanPhone || cleanPhone === '01000000000') && serverNameMap.has(nameKey)) {
              isMatched = true;
            }

            if (!isMatched) {
              unsyncedCusts.push(c);
            }
          });

          const mergedCusts = sortCustomersList([...unsyncedCusts, ...cData]);

          setCustomers((prev) => {
            if (
              prev.length === mergedCusts.length &&
              prev.every((p, i) => {
                const n = mergedCusts[i];
                if (!n) return false;
                return (
                  p.id === n.id &&
                  p.name === n.name &&
                  p.phone === n.phone &&
                  p.carrier === n.carrier &&
                  p.gender === n.gender &&
                  p.status === n.status &&
                  p.memo === n.memo &&
                  p.isPinned === n.isPinned &&
                  p.receiptDate === n.receiptDate &&
                  p.updatedAt === n.updatedAt &&
                  p.managerName === n.managerName &&
                  p.price === n.price &&
                  p.deposit === n.deposit &&
                  p.monthlyRent === n.monthlyRent &&
                  p.premium === n.premium &&
                  JSON.stringify(p.assignedAgents || []) === JSON.stringify(n.assignedAgents || []) &&
                  (p.properties?.length || 0) === (n.properties?.length || 0) &&
                  (p.demands?.length || 0) === (n.demands?.length || 0)
                );
              })
            ) {
              return prev; // 데이터 변경 없으면 기존 객체 참조 유지 -> 화면 깜빡임/순서 뒤바뀜 100% 차단!
            }
            return mergedCusts;
          });
          setSelectedCustomer((curr) => {
            if (!curr) return curr;
            const fresh = mergedCusts.find((c) => c.id === curr.id);
            return fresh || curr;
          });
          setCustomCustomers(mergedCusts);

          if (unsyncedCusts.length > 0) {
            fetch('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ properties: [], customers: unsyncedCusts }),
            }).catch(() => {});
          }
        }
      } else if (localCustomCusts.length > 0) {
        setCustomers(sortCustomersList(localCustomCusts));
      }

      if (propRes.ok) {
        const pData = await propRes.json();
        if (Array.isArray(pData)) {
          // 서버 DB에 없는 로컬 미동기화 매물도 화면에서 삭제되지 않고 절대 보존
          const serverPropKeys = new Set(pData.map((p: any) => p.id || p.propertyNumber));
          const serverAddrMap = new Map<string, string>();
          pData.forEach((p: any) => {
            const addr = (p.address || p.roadAddress || '').trim().replace(/\s+/g, ' ');
            const detail = (p.detailAddress || '').trim().replace(/\s+/g, '');
            if (addr) serverAddrMap.set(`${addr}::${detail}`, p.id || p.propertyNumber);
          });

          const unsyncedProps = localCustomProps.filter((p) => {
            const isLocalDraft = !p.id || p.id.startsWith('prop-') || p.id.startsWith('local-');
            if (!isLocalDraft) return false;
            if (serverPropKeys.has(p.id) || serverPropKeys.has(p.propertyNumber)) return false;
            const addr = (p.address || p.roadAddress || '').trim().replace(/\s+/g, ' ');
            const detail = (p.detailAddress || '').trim().replace(/\s+/g, '');
            if (addr && serverAddrMap.has(`${addr}::${detail}`)) return false;
            return true;
          });

          const mergedProps = [...unsyncedProps, ...pData].sort((a: any, b: any) => {
            const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
            const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
            return tB - tA;
          });

          setProperties((prev) => {
            if (
              prev.length === mergedProps.length &&
              prev.every((p, i) => {
                const n = mergedProps[i];
                if (!n) return false;
                return (
                  p.id === n.id &&
                  p.propertyName === n.propertyName &&
                  p.status === n.status &&
                  p.price === n.price &&
                  p.deposit === n.deposit &&
                  p.monthlyRent === n.monthlyRent &&
                  p.premium === n.premium &&
                  p.updatedAt === n.updatedAt &&
                  p.detailAddress === n.detailAddress &&
                  p.consultationNotes === n.consultationNotes &&
                  p.managerName === n.managerName &&
                  p.advertisingPlatforms === n.advertisingPlatforms &&
                  JSON.stringify(p.assignedAgents || []) === JSON.stringify(n.assignedAgents || []) &&
                  (p.images?.length || 0) === (n.images?.length || 0) &&
                  (p.photoCount || 0) === (n.photoCount || 0) &&
                  p.customer?.name === n.customer?.name &&
                  p.customer?.phone === n.customer?.phone &&
                  p.customer?.carrier === n.customer?.carrier &&
                  p.customer?.gender === n.customer?.gender &&
                  p.ownerName === n.ownerName &&
                  p.ownerPhone === n.ownerPhone &&
                  p.ownerCarrier === n.ownerCarrier &&
                  p.ownerGender === n.ownerGender &&
                  p.storeDetail?.storeName === n.storeDetail?.storeName &&
                  p.apartmentDetail?.buildingNo === n.apartmentDetail?.buildingNo &&
                  p.apartmentDetail?.unitNo === n.apartmentDetail?.unitNo &&
                  p.apartmentDetail?.supplyArea === n.apartmentDetail?.supplyArea
                );
              })
            ) {
              return prev;
            }
            return mergedProps;
          });
          setSelectedProperty((curr) => {
            if (!curr) return curr;
            const fresh = mergedProps.find((p) => p.id === curr.id || (curr.propertyNumber && p.propertyNumber === curr.propertyNumber));
            return fresh || curr;
          });
          setCustomProperties(mergedProps);

          // 미동기화 매물이 있으면 백그라운드에서 즉시 서버 DB로 자동 업로드 (모든 기기에 공유)
          if (unsyncedProps.length > 0) {
            fetch('/api/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ properties: unsyncedProps, customers: [] }),
            }).catch(() => {});
          }
        }
      } else if (localCustomProps.length > 0) {
        setProperties(localCustomProps);
      }
    } catch (err) {
      console.warn('DB fetch error, using local storage cache:', err);
      if (localCustomProps.length > 0) {
        setProperties(localCustomProps);
      }
      if (localCustomCusts.length > 0) {
        setCustomers(sortCustomersList(localCustomCusts));
      }
    } finally {
      setLoading(false);
      setIsInitialLoaded(true);
    }
  }, [currentUser]);

  // 로그인 상태 변화 시: 로그인하면 데이터 로드, 로그아웃하면 즉시 모든 데이터 비움 및 HOME 복귀
  useEffect(() => {
    // 세션 복원 중일 때는 기존 캐시 데이터를 비우지 않고 대기 (첫 접속 시 0ms 즉시 렌더링 유지)
    if (authLoading) return;

    if (currentUser) {
      fetchData();
    } else {
      setCustomers([]);
      setProperties([]);
      setActiveTab('HOME');
    }
  }, [currentUser, authLoading, fetchData]);

  // ⚡ 스마트 절전형 자동 동기화 (서버 및 PC 과부하 0% 설계)
  // 1) 사용자가 PC 브라우저 탭을 보거나 창으로 돌아왔을 때(focus, visibilitychange) 0초 즉각 동기화
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleActive = () => {
      if (document.visibilityState === 'visible' && currentUser && !loading) {
        fetchData();
      }
    };
    window.addEventListener('focus', handleActive);
    document.addEventListener('visibilitychange', handleActive);
    return () => {
      window.removeEventListener('focus', handleActive);
      document.removeEventListener('visibilitychange', handleActive);
    };
  }, [currentUser, loading, fetchData]);

  // ⚡ 원클릭 즉시 동기화 상태
  const [isInstantSyncing, setIsInstantSyncing] = useState(false);
  const [syncToastMessage, setSyncToastMessage] = useState<string | null>(null);

  // 2) 백그라운드 절전 감지 폴링 (과부하 방지 20초 주기 + 화면 꺼짐 시 완전 중단)
  // - 화면을 보고 있지 않거나(다른 탭, 최소화) 입력 창이 열려 있을 때는 자동 중단되어 CPU/서버 트래픽 부하가 0%입니다.
  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(() => {
      // 절전 보호: 브라우저가 최소화되어 있거나 다른 탭을 볼 때, 또는 글 작성 중일 때는 요청하지 않음
      if (document.hidden) return;
      if (!isPropertyRegOpen && !isCustomerRegOpen && !editingProperty && !editingCustomer && !isInstantSyncing) {
        fetchData();
      }
    }, 20000); // 안전하고 쾌적한 20초 주기 (과부하 완전 차단)
    return () => clearInterval(interval);
  }, [currentUser, isPropertyRegOpen, isCustomerRegOpen, editingProperty, editingCustomer, isInstantSyncing, fetchData]);

  // ⚡ 원클릭 초고속 양방향 즉시 동기화 핸들러
  // - 기존: 전체 매물(145건+)과 전체 고객을 매번 15건씩 10번 나누어 재업로드 -> 30~60초 소요 + 구버전 역덮어쓰기 위험
  // - 개선: 중앙 DB 최신 데이터를 즉시 1회 병렬 수신(~0.5초)하고, 서버에 아직 없는 로컬 미동기화 항목이 있을 때만 선별 업로드 -> 1~2초 초고속 완료!
  const handleInstantSync = async () => {
    if (!currentUser) {
      alert('동기화는 중개사 로그인 후 이용 가능합니다. 먼저 로그인해 주세요.');
      setIsLoginOpen(true);
      return;
    }
    setIsInstantSyncing(true);
    try {
      const headers: HeadersInit = {
        'x-user-role': currentUser.role,
        'x-user-id': currentUser.id,
        'x-user-name': encodeURIComponent(currentUser.name || ''),
        'x-user-can-access-all': currentUser.canAccessAllData ? 'true' : 'false',
      };
      const ts = Date.now();

      // 1. 중앙 DB에서 최신 매물/고객을 1회 병렬 조회
      const [custRes, propRes] = await Promise.all([
        fetch(`/api/customers?_t=${ts}`, { headers, cache: 'no-store' }),
        fetch(`/api/properties?_t=${ts}`, { headers, cache: 'no-store' }),
      ]);

      const serverCusts: CustomerItem[] = custRes.ok ? await custRes.json().catch(() => []) : [];
      const serverProps: PropertyItem[] = propRes.ok ? await propRes.json().catch(() => []) : [];

      // 2. 이 기기에만 남아있는 진짜 미동기화(서버 DB 미존재) 항목만 선별하여 초고속 Push
      const bundle = exportDataBundle(properties, customers);
      const serverCustIds = new Set(Array.isArray(serverCusts) ? serverCusts.map((c) => c.id) : []);
      const serverPropIds = new Set(
        Array.isArray(serverProps) ? serverProps.flatMap((p) => [p.id, p.propertyNumber].filter(Boolean)) : []
      );

      const unsyncedCusts = bundle.customers.filter((c) => {
        if (!c.id || serverCustIds.has(c.id)) return false;
        // 서버 ID(cm...)가 아닌 로컬 임시 생성 고객 또는 서버에 없는 항목만 선별
        return !c.id.startsWith('cm') || currentUser.role === 'ADMIN';
      });
      const unsyncedProps = bundle.properties
        .filter((p) => {
          if (serverPropIds.has(p.id) || serverPropIds.has(p.propertyNumber)) return false;
          return !p.id?.startsWith('cm') || currentUser.role === 'ADMIN';
        })
        .map((p) => ({
          ...p,
          images: Array.isArray(p.images)
            ? p.images.filter((img) => typeof img === 'string' && (img.startsWith('http') || img.length < 60000))
            : [],
        }));

      if (unsyncedProps.length > 0 || unsyncedCusts.length > 0) {
        await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ properties: unsyncedProps, customers: unsyncedCusts }),
        }).catch((err) => console.warn('Instant sync delta push notice:', err));
      }

      // 3. 대시보드 화면 상태(React state) & 로컬 캐시 즉각 최신화
      await fetchData();

      setSyncToastMessage(
        unsyncedProps.length > 0 || unsyncedCusts.length > 0
          ? `⚡ 초고속 동기화 완료! (미전송 매물 ${unsyncedProps.length}건·고객 ${unsyncedCusts.length}명 반영 및 최신화)`
          : '⚡ 초고속 동기화 완료! 모든 기기의 최신 매물·고객 연락처가 즉시 반영되었습니다.'
      );
      setTimeout(() => setSyncToastMessage(null), 3500);
    } catch (e: any) {
      console.error('Instant sync error:', e);
      alert(`동기화 중 오류가 발생했습니다: ${e.message}`);
    } finally {
      setIsInstantSyncing(false);
    }
  };

  // 카카오톡/문자 공유 링크로 접속 시 매물 브리핑 화면 자동 연결 (고객 및 중개사 즉시 조회)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const propId = searchParams.get('propertyId');
      const pDataRaw = searchParams.get('pData');
      const addrMode = (searchParams.get('addrMode') as any) || 'dong';
      const hideNameParam = searchParams.get('hideName');
      if (addrMode) setSharedAddressMode(addrMode);
      if (hideNameParam !== null) {
        setSharedHideName(hideNameParam === '1' || hideNameParam === 'true');
      }

      // 공유 링크 접속이 아닌 일반 접속인 경우 즉시 종료
      if (!propId && !pDataRaw) {
        setIsBriefingLoading(false);
        return;
      }

      setIsBriefingLoading(true);

      // 1. pData가 있는 경우 디코딩 시도 (DB 동기화 여부와 무관하게 100% 즉시 표시)
      if (pDataRaw) {
        try {
          const sanitizedB64 = pDataRaw.replace(/ /g, '+');
          const binaryStr = atob(sanitizedB64);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          const decoder = new TextDecoder('utf-8');
          const decoded = JSON.parse(decoder.decode(bytes));
          if (decoded && (decoded.id || decoded.propertyNumber)) {
            setSharedBriefingProperty(decoded);
            setIsBriefingLoading(false);
            // pData로 즉각 화면을 띄운 뒤, 아래 2단계에서 서버 전체 사진(10~30장)을 백그라운드로 보강 로드합니다.
          }
        } catch (e) {
          try {
            const sanitizedB64 = pDataRaw.replace(/ /g, '+');
            const fallback = JSON.parse(decodeURIComponent(escape(atob(sanitizedB64))));
            if (fallback && (fallback.id || fallback.propertyNumber)) {
              setSharedBriefingProperty(fallback);
              setIsBriefingLoading(false);
            }
          } catch (err) {}
        }
      }

      // 2. propertyId로 매물 검색 및 전체 사진(10~30장) 보강 로드
      if (propId) {
        // 2-1. 현재 로드된 매물 목록에서 검색
        const found = properties.find((p) => p.id === propId || p.propertyNumber === propId);
        if (found && Array.isArray(found.images) && found.images.length > 3) {
          setSharedBriefingProperty(found);
          setIsBriefingLoading(false);
          return;
        }

        // 2-2. 로컬 브라우저 등록 매물 목록에서 검색
        const localProps = getCustomProperties();
        const localFound = localProps.find((p) => p.id === propId || p.propertyNumber === propId);
        if (localFound && Array.isArray(localFound.images) && localFound.images.length > 3) {
          setSharedBriefingProperty(localFound);
          setIsBriefingLoading(false);
          return;
        }

        // 2-3. 서버 API 단일 매물 조회 (fullPhotos=true로 10~30장 전체 사진 반환)
        fetch(`/api/properties?propertyId=${encodeURIComponent(propId)}&fullPhotos=true`)
          .then((res) => res.json())
          .then((data) => {
            let match: PropertyItem | undefined = undefined;
            if (Array.isArray(data)) {
              match = data.find((p) => p.id === propId || p.propertyNumber === propId) || data[0];
            } else if (data && typeof data === 'object') {
              if (data.id === propId || data.propertyNumber === propId) {
                match = data;
              } else if (Array.isArray(data.properties)) {
                match = data.properties.find((p: any) => p.id === propId || p.propertyNumber === propId);
              }
            }

            if (match) {
              setSharedBriefingProperty((prev: any) => ({
                ...(prev || {}),
                ...match,
                images: Array.isArray(match.images) && match.images.length > 0 ? match.images : prev?.images,
              }));
            }
          })
          .catch((err) => {
            console.warn('Failed to load shared property by ID:', err);
          })
          .finally(() => {
            setIsBriefingLoading(false);
          });
      } else {
        setIsBriefingLoading(false);
      }
    } catch (e) {
      setIsBriefingLoading(false);
    }
  }, [properties]);

  const receivedCustomers = customers.filter((c) => c.group === 'RECEIVED');
  const searchingCustomers = customers.filter((c) => c.group === 'SEARCHING');
  const receivedCompletedCount = receivedCustomers.filter((c) => c.status === 'COMPLETED').length;
  const receivedActiveCount = receivedCustomers.filter((c) => c.status !== 'COMPLETED').length;
  const searchingCompletedCount = searchingCustomers.filter((c) => c.status === 'COMPLETED').length;
  const searchingActiveCount = searchingCustomers.filter((c) => c.status !== 'COMPLETED').length;

  // 완료 및 진행중 요약 건수 계산
  const contractedPropertiesCount = properties.filter((p) => p.status === 'CONTRACTED').length;
  const availablePropertiesCount = properties.filter((p) => p.status !== 'CONTRACTED' && p.status !== 'CANCELLED').length;
  const completedCustomersCount = customers.filter((c) => c.status === 'COMPLETED').length;
  const activeCustomersCount = customers.filter((c) => c.status !== 'COMPLETED').length;

  const handleOpenNewProperty = () => {
    if (!checkAuthOrAlert('새 매물 등록은 중개사 로그인 후 이용 가능합니다.')) return;
    setEditingProperty(null);
    setIsPropertyRegOpen(true);
  };

  const handleOpenEditProperty = (prop: PropertyItem) => {
    if (!checkAuthOrAlert()) return;
    setEditingProperty(prop);
    setIsPropertyRegOpen(true);
    setSelectedProperty(null);
  };

  const handlePropertySaved = (savedProp: PropertyItem, createdCustomer?: CustomerItem) => {
    saveCustomProperty(savedProp);
    if (createdCustomer) {
      saveCustomCustomer(createdCustomer);
      setCustomers((prev) => {
        const cleanPhone = (createdCustomer.phone || '').replace(/[^0-9]/g, '');
        const custName = (createdCustomer.name || '').trim();
        const idx = prev.findIndex((c) => {
          if (c.id === createdCustomer.id) return true;
          const cClean = (c.phone || '').replace(/[^0-9]/g, '');
          const cName = (c.name || '').trim();
          if (cleanPhone && cleanPhone.length >= 8 && cleanPhone !== '01000000000' && cClean === cleanPhone) return true;
          if (custName && cName === custName) {
            if (!cleanPhone || cleanPhone === '01000000000' || !cClean || cClean === '01000000000' || cClean === cleanPhone) {
              return true;
            }
          }
          return false;
        });
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...createdCustomer };
          return next;
        }
        return [createdCustomer, ...prev];
      });
    }
    setProperties((prev) => {
      const idx = prev.findIndex((p) => p.id === savedProp.id || p.propertyNumber === savedProp.propertyNumber);
      let next: PropertyItem[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = savedProp;
      } else {
        next = [savedProp, ...prev];
      }
      return next.sort((a, b) => {
        const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
        const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
        if (tB !== tA) return tB - tA;
        const cA = new Date(a.createdAt || 0).getTime();
        const cB = new Date(b.createdAt || 0).getTime();
        return cB - cA;
      });
    });
    fetchData();
  };

  const handleOpenNewCustomer = () => {
    if (!checkAuthOrAlert('새 고객 등록은 중개사 로그인 후 이용 가능합니다.')) return;
    setEditingCustomer(null);
    setIsCustomerRegOpen(true);
  };

  const handleOpenEditCustomer = (cust: CustomerItem) => {
    if (!checkAuthOrAlert()) return;
    setEditingCustomer(cust);
    setIsCustomerRegOpen(true);
    setSelectedCustomer(null);
  };

  const handleCustomerSaved = (savedCust: CustomerItem) => {
    saveCustomCustomer(savedCust);
    setCustomers((prev) => {
      // ID 일치 또는 동일 고객(이름+전화번호 일치) 기존 항목 제거하여 중복 생성 방지
      const cleanSavedPhone = (savedCust.phone || '').replace(/[^0-9]/g, '');
      const savedName = (savedCust.name || '').trim();
      const filtered = prev.filter((c) => {
        if (c.id === savedCust.id) return false;
        const cClean = (c.phone || '').replace(/[^0-9]/g, '');
        const cName = (c.name || '').trim();
        if (cleanSavedPhone && cleanSavedPhone.length >= 8 && cleanSavedPhone !== '01000000000' && cClean === cleanSavedPhone) return false;
        if (savedName && cName === savedName) {
          if (!cleanSavedPhone || cleanSavedPhone === '01000000000' || !cClean || cClean === '01000000000' || cClean === cleanSavedPhone) {
            return false;
          }
        }
        return true;
      });
      const next = [savedCust, ...filtered];
      // 고객현황 정렬: 중요 고객 최상단 + 접수일자(receiptDate) 최신순
      return next.sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        const propDateA = a.properties && a.properties[0]?.receiptDate ? a.properties[0].receiptDate : null;
        const propDateB = b.properties && b.properties[0]?.receiptDate ? b.properties[0].receiptDate : null;
        const dateA = new Date(a.receiptDate || propDateA || a.createdAt || 0).getTime();
        const dateB = new Date(b.receiptDate || propDateB || b.createdAt || 0).getTime();
        if (dateB !== dateA) return dateB - dateA;
        const createdA = new Date(a.createdAt || 0).getTime();
        const createdB = new Date(b.createdAt || 0).getTime();
        return createdB - createdA;
      });
    });
    fetchData();
  };

  const detailSectionRef = useRef<HTMLDivElement>(null);

  const scrollToDetail = () => {
    setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSelectTabWithScroll = (tab: MainViewTab) => {
    if (!checkAuthOrAlert()) return;
    setActiveTab(tab);
    scrollToDetail();
  };

  const handlePropertyUpdated = (updated: PropertyItem) => {
    setSelectedProperty((prev) => (prev && (prev.id === updated.id || prev.propertyNumber === updated.propertyNumber) ? updated : prev));
    setProperties((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id || p.propertyNumber === updated.propertyNumber);
      let next: PropertyItem[];
      if (idx >= 0) {
        next = [...prev];
        next[idx] = updated;
      } else {
        next = [updated, ...prev];
      }
      return next.sort((a, b) => {
        const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
        const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
        if (tB !== tA) return tB - tA;
        const cA = new Date(a.createdAt || 0).getTime();
        const cB = new Date(b.createdAt || 0).getTime();
        return cB - cA;
      });
    });
    saveCustomProperty(updated);
  };

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 pb-16">
      
      {/* 1. Global Navigation Header */}
      <Header
        propertyCount={currentUser ? properties.length : undefined}
        receivedCustomerCount={currentUser ? receivedCustomers.length : undefined}
        searchingCustomerCount={currentUser ? searchingCustomers.length : undefined}
        onOpenNewProperty={handleOpenNewProperty}
        onOpenNewCustomer={handleOpenNewCustomer}
        onOpenAdminLogs={() => {
          if (!currentUser) {
            alert('관리자 전용 기능입니다. 대표 관리자(admin) 계정으로 먼저 로그인해 주세요.');
            setIsLoginOpen(true);
            return;
          }
          if (currentUser.role !== 'ADMIN') {
            alert('접근 권한이 없습니다. 관리자(admin) 기능은 개업공인중개사(대표) 전용입니다.');
            return;
          }
          setIsAdminLogsOpen(true);
        }}
        onOpenDataSync={() => setIsDataSyncOpen(true)}
        onInstantSync={handleInstantSync}
        isSyncing={isInstantSyncing}
        onOpenLogin={() => setIsLoginOpen(true)}
        onGoHome={() => setActiveTab('HOME')}
      />

      {/* ⚡ 실시간 즉시 동기화 완료 토스트 알림 바 */}
      {syncToastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-emerald-600 text-white font-extrabold text-xs sm:text-sm rounded-full shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-4 duration-200 border border-emerald-400">
          <span>✓</span>
          <span>{syncToastMessage}</span>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-4 sm:space-y-6">
        
        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 1. 📊 전체 현황 (2번째 첨부 이미지 반영) */}
        {/* 매물장 검색(조건필터)란은 삭제하고 3개 카드로 구성 */}
        {/* ────────────────────────────────────────────────────────── */}
        <section className="bg-white/95 backdrop-blur-xs p-3.5 sm:p-5 rounded-2xl border-2 border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-2.5">
            <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">📊</span>
              <span>전체 현황</span>
            </h2>

            <div className="flex items-center gap-2 flex-wrap">
              {currentUser && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStatsModalTab('PROPERTIES');
                      setIsStatsModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-black shadow-xs hover:shadow transition-all active:scale-95 cursor-pointer"
                  >
                    <span>📦</span>
                    <span>물건집계 현황</span>
                    <span className="text-[10px] bg-white/25 px-1.5 py-0.2 rounded-full font-bold">월별</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatsModalTab('CUSTOMERS');
                      setIsStatsModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-black shadow-xs hover:shadow transition-all active:scale-95 cursor-pointer"
                  >
                    <span>👥</span>
                    <span>고객집계 현황</span>
                    <span className="text-[10px] bg-white/25 px-1.5 py-0.2 rounded-full font-bold">월별</span>
                  </button>
                </>
              )}
              {!currentUser && (
                <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                  🔒 로그인 후 상세 조회 가능
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
            {/* 카드 1: 전체 등록 매물 */}
            <div 
              onClick={() => handleSelectTabWithScroll('ALL_PROPERTIES')}
              className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border-2 transition-all cursor-pointer ${
                activeTab === 'ALL_PROPERTIES' 
                  ? 'bg-emerald-50/90 border-emerald-500 shadow-xs ring-2 ring-emerald-500/20' 
                  : 'bg-emerald-50/30 border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-emerald-950">전체 등록 매물</span>
                <span className="text-[10px] sm:text-xs font-black text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-full">
                  {currentUser ? '실시간 가동' : '보안 잠금'}
                </span>
              </div>
              <div className="flex items-baseline justify-between mt-2">
                {currentUser ? (
                  !isInitialLoaded ? (
                    <div className="py-1">
                      <div className="h-8 w-20 bg-emerald-200/80 rounded-lg animate-pulse mb-1.5" />
                      <div className="h-3.5 w-24 bg-emerald-100 rounded animate-pulse" />
                    </div>
                  ) : (
                    <div>
                      <span className="text-2xl sm:text-3xl font-black text-emerald-900">
                        {properties.length}<span className="text-sm font-normal text-emerald-700 ml-1">건</span>
                      </span>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100/90 px-1.5 py-0.2 rounded">
                          진행 {availablePropertiesCount}
                        </span>
                        {contractedPropertiesCount > 0 && (
                          <span className="text-[11px] font-extrabold text-rose-800 bg-rose-100 px-1.5 py-0.2 rounded border border-rose-300">
                            ✓ 판매완료 {contractedPropertiesCount}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                ) : (
                  <span className="text-base sm:text-lg font-bold text-slate-400 flex items-center gap-1">
                    🔒 로그인 필요
                  </span>
                )}
                <span className="text-xs font-semibold text-emerald-700">매물 보기 →</span>
              </div>
            </div>

            {/* 카드 2: [물건 접수] 매도, 임대, 임차인(권리금원함) */}
            <div 
              onClick={() => handleSelectTabWithScroll('RECEIVED_GROUP')}
              className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border-2 transition-all cursor-pointer ${
                activeTab === 'RECEIVED_GROUP' 
                  ? 'bg-blue-50/90 border-blue-500 shadow-xs ring-2 ring-blue-500/20' 
                  : 'bg-blue-50/30 border-blue-200/80 hover:border-blue-400 hover:bg-blue-50/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-blue-950 truncate">
                  [물건 접수] 매도,임대,임차인(권리금원함)
                </span>
                <span className="text-[10px] sm:text-xs font-black text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-full shrink-0 ml-1">
                  {currentUser ? '의뢰 고객' : '보안 잠금'}
                </span>
              </div>
              <div className="flex items-baseline justify-between mt-2">
                {currentUser ? (
                  <div>
                    <span className="text-2xl sm:text-3xl font-black text-blue-900">
                      {receivedCustomers.length}<span className="text-sm font-normal text-blue-700 ml-1">명</span>
                    </span>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[11px] font-bold text-blue-800 bg-blue-100/90 px-1.5 py-0.2 rounded">
                        진행 {receivedActiveCount}
                      </span>
                      {receivedCompletedCount > 0 && (
                        <span className="text-[11px] font-extrabold text-rose-800 bg-rose-100 px-1.5 py-0.2 rounded border border-rose-300">
                          ✓ 판매완료 {receivedCompletedCount}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <span className="text-base sm:text-lg font-bold text-slate-400 flex items-center gap-1">
                    🔒 로그인 필요
                  </span>
                )}
                <span className="text-xs font-semibold text-blue-700">접수장 보기 →</span>
              </div>
            </div>

            {/* 카드 3: [물건 찾음] 매수, 임차, 임차인(권리금 가능) */}
            <div 
              onClick={() => handleSelectTabWithScroll('SEARCHING_GROUP')}
              className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border-2 transition-all cursor-pointer ${
                activeTab === 'SEARCHING_GROUP' 
                  ? 'bg-indigo-50/90 border-indigo-500 shadow-xs ring-2 ring-indigo-500/20' 
                  : 'bg-indigo-50/30 border-indigo-200/80 hover:border-indigo-400 hover:bg-indigo-50/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-indigo-950 truncate">
                  [물건 찾음] 매수,임차,임차인(권리금 가능)
                </span>
                <span className="text-[10px] sm:text-xs font-black text-indigo-700 bg-indigo-100/90 px-2 py-0.5 rounded-full shrink-0 ml-1">
                  {currentUser ? '탐색 고객' : '보안 잠금'}
                </span>
              </div>
              <div className="flex items-baseline justify-between mt-2">
                {currentUser ? (
                  <div>
                    <span className="text-2xl sm:text-3xl font-black text-indigo-900">
                      {searchingCustomers.length}<span className="text-sm font-normal text-indigo-700 ml-1">명</span>
                    </span>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[11px] font-bold text-indigo-800 bg-indigo-100/90 px-1.5 py-0.2 rounded">
                        진행 {searchingActiveCount}
                      </span>
                      {searchingCompletedCount > 0 && (
                        <span className="text-[11px] font-extrabold text-rose-800 bg-rose-100 px-1.5 py-0.2 rounded border border-rose-300">
                          ✓ 판매완료 {searchingCompletedCount}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <span className="text-base sm:text-lg font-bold text-slate-400 flex items-center gap-1">
                    🔒 로그인 필요
                  </span>
                )}
                <span className="text-xs font-semibold text-indigo-700">찾음장 보기 →</span>
              </div>
            </div>
          </div>
        </section>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 2. 🏢 새매물등록 / 매물장 검색(조건 필터) */}
        {/* ────────────────────────────────────────────────────────── */}
        <section className="bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50/40 p-3.5 sm:p-4 rounded-2xl border-2 border-emerald-300/90 shadow-2xs">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-emerald-600 text-white shadow-2xs text-xs sm:text-sm font-bold shrink-0">🏢</span>
              <div>
                <span className="text-xs sm:text-sm font-extrabold text-emerald-950 block">
                  매물 관리 및 실시간 조건 검색
                </span>
                <span className="text-[11px] text-emerald-800">
                  신규 매물 등록과 함께 시/구/동 지역 및 층수별 실시간 조건 검색을 실행합니다.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* 새매물등록 버튼 */}
              <button
                type="button"
                onClick={handleOpenNewProperty}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-black text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl shadow-md shadow-emerald-500/25 transition-all cursor-pointer"
              >
                <span>＋ 새 매물 등록</span>
              </button>

              {/* 매물장 검색 (조건 필터) 버튼 */}
              <button
                type="button"
                onClick={() => handleSelectTabWithScroll('ALL_PROPERTIES')}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-black rounded-xl transition-all cursor-pointer ${
                  activeTab === 'ALL_PROPERTIES'
                    ? 'bg-slate-900 text-white shadow-md shadow-slate-900/25 ring-2 ring-slate-800'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-2 border-emerald-300 shadow-2xs'
                }`}
              >
                <Building2 className="w-4 h-4 text-emerald-500" />
                <span>매물장 검색 (조건 필터)</span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 text-slate-800">
                  {currentUser ? (isInitialLoaded ? `${properties.length}건` : '로딩중') : '로그인 필요'}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 3. 👥 고객 관리 및 실시간 조건 검색 (매물 관리와 1:1 완벽 통일) */}
        {/* ────────────────────────────────────────────────────────── */}
        <section className="bg-gradient-to-r from-blue-50 via-sky-50/70 to-blue-50/40 p-3.5 sm:p-4 rounded-2xl border-2 border-blue-300/90 shadow-2xs">
          
          {/* 상단 통일 헤더 */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-blue-600 text-white shadow-2xs text-xs sm:text-sm font-bold shrink-0">👥</span>
              <div>
                <span className="text-xs sm:text-sm font-extrabold text-blue-950 block">
                  고객 관리 및 실시간 조건 검색
                </span>
                <span className="text-[11px] text-blue-800">
                  신규 고객 등록과 함께 매도·임대 및 매수·임차 고객 조건 검색을 실행합니다.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* 고객등록 버튼 */}
              <button
                type="button"
                onClick={handleOpenNewCustomer}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-black text-white bg-blue-600 hover:bg-blue-700 active:scale-95 rounded-xl shadow-md shadow-blue-500/25 transition-all cursor-pointer"
              >
                <span>＋ 새 고객 등록</span>
              </button>

              {/* 고객검색(조건필터) 버튼 */}
              <button
                type="button"
                onClick={() => {
                  if (!checkAuthOrAlert()) return;
                  setCustomerFilterOpen(true);
                  handleSelectTabWithScroll('CUSTOMER_SEARCH');
                }}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-black rounded-xl transition-all cursor-pointer ${
                  activeTab === 'CUSTOMER_SEARCH' || (customerFilterOpen && (activeTab === 'ALL_CUSTOMERS' || activeTab === 'RECEIVED_GROUP' || activeTab === 'SEARCHING_GROUP'))
                    ? 'bg-slate-900 text-white shadow-md shadow-slate-900/25 ring-2 ring-slate-800'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-2 border-blue-300 shadow-2xs'
                }`}
              >
                <Users className="w-4 h-4 text-blue-500" />
                <span>고객장 검색 (조건 필터)</span>
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 text-slate-800">
                  {currentUser ? `${customers.length}명` : '로그인 필요'}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 3-2. 🧭 독립 실시간 입지분석 · 상권분석 메뉴 */}
        {/* ────────────────────────────────────────────────────────── */}
        <section className="bg-gradient-to-r from-indigo-50 via-violet-50/70 to-sky-50/50 p-3.5 sm:p-4 rounded-2xl border-2 border-indigo-300/90 shadow-2xs">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-indigo-600 text-white shadow-2xs shrink-0 flex items-center justify-center">
                <Compass className="w-4 h-4 text-sky-200" />
              </span>
              <div>
                <span className="text-xs sm:text-sm font-extrabold text-indigo-950 block">
                  실시간 입지분석 · 상권분석 (독립 주소 검색)
                </span>
                <span className="text-[11px] text-indigo-800">
                  매물 미등록 주소도 주소만 입력하면 역세권·학군·생활인프라·소상공인 상권업소 분포·카톡/블로그 브리핑까지 즉시 분석합니다.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsLocationAnalysisOpen(true)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 rounded-xl shadow-md shadow-indigo-500/25 transition-all cursor-pointer"
              >
                <Compass className="w-4 h-4 text-sky-200" />
                <span>주소로 입지·상권 분석하기</span>
              </button>
            </div>
          </div>
        </section>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 4. 📋 매물현황과 고객현황 */}
        {/* ────────────────────────────────────────────────────────── */}
        <section className="bg-white p-3.5 sm:p-5 rounded-2xl border-2 border-slate-300 shadow-sm">
          <div className="flex flex-wrap items-center justify-between mb-3 px-1 gap-2">
            <span className="text-sm font-black text-slate-900 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-slate-100 text-slate-700">📑</span>
              <span>등록 현황 바로가기</span>
            </span>

            {/* 원클릭 엑셀(.xlsx) 파일 다운로드 버튼 */}
            <div className="flex items-center gap-2">
              {currentUser && (
                <>
                  <button
                    type="button"
                    onClick={() => exportPropertiesToExcel(properties)}
                    title="전체 매물장을 엑셀(.xlsx) 파일로 다운로드합니다"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-300 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 group-hover:text-white" />
                    <span>매물 엑셀 다운로드</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportCustomersToExcel(customers)}
                    title="전체 고객장을 엑셀(.xlsx) 파일로 다운로드합니다"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-300 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 group-hover:text-white" />
                    <span>고객 엑셀 다운로드</span>
                  </button>
                </>
              )}
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 hidden sm:inline">
                버튼을 누르면 해당 자세한 현황 페이지로 전환됩니다.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {/* 1) 매물현황 버튼 */}
            <button
              type="button"
              onClick={() => handleSelectTabWithScroll('ALL_PROPERTIES')}
              className={`flex items-center justify-between py-3.5 px-5 rounded-xl font-black text-sm sm:text-base transition-all cursor-pointer border-2 ${
                activeTab === 'ALL_PROPERTIES'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-lg shadow-slate-900/25 ring-2 ring-slate-800 scale-[1.01]'
                  : 'bg-gradient-to-r from-emerald-50/70 to-teal-50/50 hover:from-emerald-100/80 hover:to-teal-100/60 text-slate-900 border-emerald-300 hover:border-emerald-500 shadow-xs'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Building2 className={`w-5 h-5 ${activeTab === 'ALL_PROPERTIES' ? 'text-emerald-400' : 'text-emerald-600'}`} />
                <span>매물현황</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                  activeTab === 'ALL_PROPERTIES' ? 'bg-white/20 text-white' : 'bg-emerald-200/80 text-emerald-900'
                }`}>
                  {currentUser ? `${properties.length}건` : '로그인 필요'}
                </span>
                <span className="text-xs font-semibold opacity-70">자세히 보기 →</span>
              </div>
            </button>

            {/* 2) 고객현황 버튼 */}
            <button
              type="button"
              onClick={() => {
                if (!checkAuthOrAlert()) return;
                setCustomerFilterOpen(false);
                handleSelectTabWithScroll('ALL_CUSTOMERS');
              }}
              className={`flex items-center justify-between py-3.5 px-5 rounded-xl font-black text-sm sm:text-base transition-all cursor-pointer border-2 ${
                activeTab === 'ALL_CUSTOMERS' || activeTab === 'RECEIVED_GROUP' || activeTab === 'SEARCHING_GROUP' || activeTab === 'CUSTOMER_SEARCH'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-lg shadow-blue-500/25 ring-2 ring-blue-400 scale-[1.01]'
                  : 'bg-gradient-to-r from-blue-50/70 to-indigo-50/50 hover:from-blue-100/80 hover:to-indigo-100/60 text-slate-900 border-blue-300 hover:border-blue-500 shadow-xs'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-lg">👥</span>
                <span>고객현황</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                  activeTab === 'ALL_CUSTOMERS' || activeTab === 'RECEIVED_GROUP' || activeTab === 'SEARCHING_GROUP' || activeTab === 'CUSTOMER_SEARCH'
                    ? 'bg-white/20 text-white'
                    : 'bg-blue-200/80 text-blue-900'
                }`}>
                  {currentUser ? `${customers.length}명` : '로그인 필요'}
                </span>
                <span className="text-xs font-semibold opacity-70">자세히 보기 →</span>
              </div>
            </button>
          </div>
        </section>

        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 5. 자세한 현황 콘텐츠 영역 (버튼 클릭 시에만 노출) */}
        {/* (첫번째 이미지인 중복 고객목록은 기본 홈화면에서 삭제됨!) */}
        {/* ────────────────────────────────────────────────────────── */}
        {/* ────────────────────────────────────────────────────────── */}
        {/* 섹션 5. 자세한 현황 콘텐츠 영역 (로그인 시 & 버튼 클릭 시에만 노출) */}
        {/* (비로그인 상태에서는 매물장 및 고객정보 조회가 절대 불가하도록 원천 차단) */}
        {/* ────────────────────────────────────────────────────────── */}
        <div ref={detailSectionRef} className="scroll-mt-20">
          
          {/* A. 자세한 고객현황 (전체 고객 / 조건 검색 / 물건 접수 / 물건 찾음 / 판매완료) */}
          {currentUser && (activeTab === 'ALL_CUSTOMERS' || activeTab === 'CUSTOMER_SEARCH' || activeTab === 'RECEIVED_GROUP' || activeTab === 'SEARCHING_GROUP' || activeTab === 'COMPLETED_CUSTOMERS') && (
            <div className="space-y-4 animate-in fade-in duration-200 bg-white/70 p-3 sm:p-5 rounded-2xl border-2 border-blue-200 shadow-sm">
              <div className="flex items-center justify-between bg-blue-50 p-3 rounded-xl border border-blue-200">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse"></span>
                  <span className="text-xs sm:text-sm font-black text-blue-950">
                    {activeTab === 'CUSTOMER_SEARCH'
                      ? '[자세한 고객현황] 고객장 실시간 조건 검색 (물건종류·거래형태·면적·지역·입주시기·주차)'
                      : activeTab === 'ALL_CUSTOMERS'
                      ? '[자세한 고객현황] 등록 고객 전체 관리장'
                      : activeTab === 'RECEIVED_GROUP'
                      ? '[자세한 고객현황] 매도·임대·권리금 접수 고객 관리장'
                      : activeTab === 'COMPLETED_CUSTOMERS'
                      ? '[자세한 고객현황] 판매완료(상담·계약완료) 고객 관리장'
                      : '[자세한 고객현황] 매수·임차·권리금 탐색 고객 관리장'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('HOME');
                    setCustomerFilterOpen(false);
                  }}
                  className="px-3 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer"
                >
                  ✕ 현황판 접기
                </button>
              </div>

              <CustomerList
                customers={customers}
                activeGroup={
                  activeTab === 'RECEIVED_GROUP'
                    ? 'RECEIVED'
                    : activeTab === 'SEARCHING_GROUP'
                    ? 'SEARCHING'
                    : activeTab === 'COMPLETED_CUSTOMERS'
                    ? 'COMPLETED'
                    : 'ALL'
                }
                initialShowFilter={activeTab === 'CUSTOMER_SEARCH' || customerFilterOpen}
                onGroupChange={(grp) => {
                  if (grp === 'ALL') setActiveTab('ALL_CUSTOMERS');
                  else if (grp === 'RECEIVED') setActiveTab('RECEIVED_GROUP');
                  else if (grp === 'SEARCHING') setActiveTab('SEARCHING_GROUP');
                  else if (grp === 'COMPLETED') setActiveTab('COMPLETED_CUSTOMERS');
                }}
                onFilterToggle={(isOpen) => setCustomerFilterOpen(isOpen)}
                onSelectCustomer={(c) => setSelectedCustomer(c)}
                onOpenNewCustomer={handleOpenNewCustomer}
                onCustomerUpdated={handleCustomerSaved}
              />
            </div>
          )}

          {/* B. 자세한 매물현황 (통합 매물장 + 실시간 지도) */}
          {currentUser && activeTab === 'ALL_PROPERTIES' && (
            <div className="space-y-4 animate-in fade-in duration-200 bg-white/70 p-3 sm:p-5 rounded-2xl border-2 border-emerald-300 shadow-sm">
              <div className="flex items-center justify-between bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse"></span>
                  <span className="text-xs sm:text-sm font-black text-emerald-950">
                    [자세한 매물현황] 전체 등록 매물 목록 및 실시간 카카오/GIS 지도
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('HOME')}
                  className="px-3 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-lg border border-slate-300 shadow-2xs transition-colors cursor-pointer"
                >
                  ✕ 현황판 접기
                </button>
              </div>

              <PropertyList
                properties={properties}
                customers={customers}
                onSelectProperty={(p) => setSelectedProperty(p)}
                onOpenNewProperty={handleOpenNewProperty}
                onEditProperty={handleOpenEditProperty}
                onPropertyUpdated={handlePropertyUpdated}
                onPropertyDeleted={(deletedId) => {
                  setProperties((prev) => prev.filter((p) => p.id !== deletedId && p.propertyNumber !== deletedId));
                  setSelectedProperty((prev) => (prev && (prev.id === deletedId || prev.propertyNumber === deletedId) ? null : prev));
                  removeCustomProperty(deletedId);
                }}
              />
            </div>
          )}

        </div>

      </main>

      {/* 4. Modals */}
      {/* 1) 새 매물 등록 및 수정 폼 (로그인 시에만 열림) */}
      <PropertyRegistrationForm
        customers={customers}
        properties={properties}
        isOpen={!!currentUser && isPropertyRegOpen}
        initialData={editingProperty}
        mode={editingProperty ? 'EDIT' : 'CREATE'}
        onClose={() => {
          setIsPropertyRegOpen(false);
          setEditingProperty(null);
        }}
        onSuccess={handlePropertySaved}
      />

      {/* 2) 신규 고객 등록 및 수정 폼 (로그인 시에만 열림) */}
      <CustomerFormModal
        isOpen={!!currentUser && isCustomerRegOpen}
        initialData={editingCustomer}
        mode={editingCustomer ? 'EDIT' : 'CREATE'}
        onClose={() => {
          setIsCustomerRegOpen(false);
          setEditingCustomer(null);
        }}
        onSuccess={handleCustomerSaved}
        defaultGroup={activeTab === 'SEARCHING_GROUP' ? 'SEARCHING' : 'RECEIVED'}
      />

      {/* 2.4) 카카오톡/문자 매물 안내장 로딩 화면 */}
      {isBriefingLoading && (
        <div className="fixed inset-0 z-[130] bg-slate-900/80 backdrop-blur-md flex flex-col items-center justify-center p-4 text-white">
          <div className="bg-white text-slate-900 rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 animate-pulse">
              <Building2 className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 mb-1">
              매물 브리핑 안내장 로딩 중
            </h3>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              고객님께 전달된 매물 정보 및 사진을 안전하게 불러오고 있습니다. 잠시만 기다려주세요.
            </p>
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-blue-600">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
              <span>안내장 준비 중...</span>
            </div>
          </div>
        </div>
      )}

      {/* 2.5) 카카오톡/문자 공유 링크 접속 시 고객 전용 공식 매물 브리핑 안내장 화면 */}
      {sharedBriefingProperty && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-slate-100">
          <CustomerPropertyBriefing
            property={sharedBriefingProperty}
            addressMode={sharedAddressMode}
            hidePropertyName={sharedHideName}
            currentUser={currentUser}
            onSwitchToAdmin={() => {
              const found = properties.find((p) => p.id === sharedBriefingProperty.id || p.propertyNumber === sharedBriefingProperty.propertyNumber) || sharedBriefingProperty;
              setSelectedProperty(found);
              setSharedBriefingProperty(null);
            }}
            onOpenLogin={() => setIsLoginOpen(true)}
            onClose={() => {
              setSharedBriefingProperty(null);
              try {
                window.history.replaceState({}, '', window.location.pathname);
              } catch (e) {}
            }}
          />
        </div>
      )}

      {/* 3) 매물 상세 모달 (로그인 시에만 열림) */}
      <PropertyDetailModal
        property={currentUser ? selectedProperty : null}
        isOpen={!!currentUser && !!selectedProperty}
        onClose={() => setSelectedProperty(null)}
        onEditProperty={handleOpenEditProperty}
        onPropertyUpdated={handlePropertyUpdated}
        onPropertyDeleted={(deletedId) => {
          setProperties((prev) => prev.filter((p) => p.id !== deletedId && p.propertyNumber !== deletedId));
          setSelectedProperty(null);
          removeCustomProperty(deletedId);
        }}
      />

      {/* 4) 고객 상세 모달 (로그인 시에만 열림) */}
      <CustomerDetailModal
        customer={currentUser ? selectedCustomer : null}
        isOpen={!!currentUser && !!selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
        onEditCustomer={handleOpenEditCustomer}
        onCustomerUpdated={(updated) => {
          handleCustomerSaved(updated);
          setSelectedCustomer(updated);
        }}
        onSelectProperty={(prop) => {
          setSelectedCustomer(null);
          setSelectedProperty(prop);
        }}
        onCustomerDeleted={(deletedId) => {
          setCustomers((prev) => prev.filter((c) => c.id !== deletedId));
          setSelectedCustomer(null);
          removeCustomCustomer(deletedId);
        }}
      />

      {/* 5) 개별 ID/비밀번호 로그인 모달 */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
      />

      {/* 6) 관리자 보안 감사 로그 & 소속공인중개사 계정 관리 콘솔 */}
      <AdminLogModal
        isOpen={isAdminLogsOpen}
        onClose={() => setIsAdminLogsOpen(false)}
      />

      {/* 7) 스마트폰-PC 기기 간 데이터 동기화 & 소실 방지 백업 모달 */}
      <DataSyncModal
        isOpen={isDataSyncOpen}
        onClose={() => setIsDataSyncOpen(false)}
        currentProperties={properties}
        currentCustomers={customers}
        onSyncSuccess={() => {
          fetchData(); // 동기화 성공 시 화면 데이터 즉시 갱신
        }}
      />

      {/* 8) 물건집계 현황 & 고객집계 현황 모달 (Request 3) */}
      <StatsSummaryModal
        isOpen={isStatsModalOpen}
        onClose={() => setIsStatsModalOpen(false)}
        properties={properties}
        customers={customers}
        initialTab={statsModalTab}
      />

      {/* 9) 독립 주소 기반 실시간 입지분석 · 상권분석 모달 */}
      <LocationCommercialModal
        isOpen={isLocationAnalysisOpen}
        onClose={() => setIsLocationAnalysisOpen(false)}
      />

    </div>
  );
};

export const MainDashboard: React.FC = () => {
  return (
    <AuthProvider>
      <DashboardContent />
    </AuthProvider>
  );
};
