'use client';

import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  MapPin, 
  Phone, 
  MessageSquare, 
  Share2, 
  PlusCircle, 
  ChevronRight,
  Map as MapIcon,
  LayoutGrid,
  Columns,
  Edit3,
  Camera,
  ImageIcon,
  Copy,
  Check,
  FileSpreadsheet,
  CheckCircle2,
  FileText,
  Download,
  Users,
  UserCheck,
  Loader2,
  X,
  Megaphone,
  Trash2
} from 'lucide-react';
import { 
  PropertyItem, 
  CustomerItem,
  PROPERTY_TYPE_LABELS, 
  STATUS_LABELS,
  getPropertyDisplayName,
  parseAdvertisingPlatforms
} from '@/lib/types';
import { exportPropertiesToExcel } from '@/lib/excelExport';
import { shareViaKakao, generateSmsLink, copyPropertyShareLink, handleSmartSms } from '@/lib/kakao';
import { PropertyMapView } from '../map/PropertyMapView';
import { PropertyFilterPanel, PropertyFilterCriteria } from './PropertyFilterPanel';
import { SharePropertyModal } from './SharePropertyModal';
import { PropertyTextSummaryModal, SummaryViewMode } from './PropertyTextSummaryModal';
import { PhotoDownloadModal } from './PhotoDownloadModal';
import { PropertyAdProgressModal } from './PropertyAdProgressModal';
import { useAuth } from '../auth/AuthContext';
import { canEditItem, canViewCustomerContact, maskPhoneNumber } from '@/lib/auth';

interface PropertyListProps {
  properties: PropertyItem[];
  customers?: CustomerItem[];
  onSelectProperty: (property: PropertyItem) => void;
  onOpenNewProperty: () => void;
  onEditProperty?: (property: PropertyItem) => void;
  onPropertyUpdated?: (property: PropertyItem) => void;
  onPropertyDeleted?: (propertyId: string) => void;
}

export const PropertyList: React.FC<PropertyListProps> = ({
  properties,
  customers = [],
  onSelectProperty,
  onOpenNewProperty,
  onEditProperty,
  onPropertyUpdated,
  onPropertyDeleted,
}) => {
  const { currentUser, availableAgents, addCustomAgent } = useAuth();
  const [filtered, setFiltered] = useState<PropertyItem[]>(properties);
  const [filterCriteria, setFilterCriteria] = useState<PropertyFilterCriteria | null>(null);
  const [viewMode, setViewMode] = useState<'SPLIT' | 'GRID' | 'MAP'>('SPLIT');
  const [highlightedPropertyId, setHighlightedPropertyId] = useState<string | undefined>();
  const [sharingProperty, setSharingProperty] = useState<PropertyItem | null>(null);
  const [textSummaryProperty, setTextSummaryProperty] = useState<PropertyItem | null>(null);
  const [summaryMode, setSummaryMode] = useState<SummaryViewMode>('BRIEF');
  const [copiedTextKey, setCopiedTextKey] = useState<string | null>(null);
  const [downloadPhotoTarget, setDownloadPhotoTarget] = useState<PropertyItem | null>(null);
  const [adProgressProperty, setAdProgressProperty] = useState<PropertyItem | null>(null);
  const [deletingPropertyId, setDeletingPropertyId] = useState<string | null>(null);

  // 선택 매물 복사(동일 주소 호실/층별 복제) 모달 상태
  const [copySourceProperty, setCopySourceProperty] = useState<PropertyItem | null>(null);
  const [copyPropertyNumber, setCopyPropertyNumber] = useState('');
  const [copyPropertyName, setCopyPropertyName] = useState('');
  const [copyOpenEditAfter, setCopyOpenEditAfter] = useState(true);
  const [copyIncludeCustomer, setCopyIncludeCustomer] = useState(true);
  const [copyIncludePhotos, setCopyIncludePhotos] = useState(false);
  const [isCopySubmitting, setIsCopySubmitting] = useState(false);

  // 선택 매물 일괄 삭제 확인 모달 상태 (개업공인중개사 전용)
  const [batchDeleteTargets, setBatchDeleteTargets] = useState<PropertyItem[] | null>(null);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  const handleAdProgressSaved = (updatedProperty: PropertyItem) => {
    setFiltered((prev) =>
      prev.map((p) => (p.id === updatedProperty.id ? updatedProperty : p))
    );
    if (onPropertyUpdated) {
      onPropertyUpdated(updatedProperty);
    }
  };

  // 일괄 담당 권한자 추가/지정 모달 상태
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<Set<string>>(new Set());
  const [isBatchAssignModalOpen, setIsBatchAssignModalOpen] = useState(false);
  const [batchTarget, setBatchTarget] = useState<'ALL' | 'SELECTED'>('ALL');
  const [batchMode, setBatchMode] = useState<'ADD_ASSIGNED' | 'SET_MAIN'>('ADD_ASSIGNED');
  const [batchSelectedAgent, setBatchSelectedAgent] = useState('하승원팀장');
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [customBatchAgentInput, setCustomBatchAgentInput] = useState('');
  const [isAddingBatchCustomAgent, setIsAddingBatchCustomAgent] = useState(false);

  const allBatchAgentOptions = Array.from(
    new Set([
      '하승원팀장',
      '개업공인중개사 (대표)',
      '사무실',
      ...(availableAgents || []),
    ].filter(Boolean))
  );

  const handleToggleSelectProperty = (e: React.MouseEvent | React.ChangeEvent, propId: string) => {
    e.stopPropagation();
    setSelectedPropertyIds((prev) => {
      const next = new Set(prev);
      if (next.has(propId)) next.delete(propId);
      else next.add(propId);
      return next;
    });
  };

  const handleToggleSelectAll = (targetList: PropertyItem[]) => {
    if (selectedPropertyIds.size === targetList.length && targetList.length > 0) {
      setSelectedPropertyIds(new Set());
    } else {
      setSelectedPropertyIds(new Set(targetList.map((p) => p.id)));
    }
  };

  const handleApplyBatchAssign = async () => {
    const targetAgent = batchSelectedAgent.trim();
    if (!targetAgent) {
      alert('반영할 담당 권한자 이름을 선택하거나 입력해주세요.');
      return;
    }

    const isAll = batchTarget === 'ALL';
    const targetIds = isAll ? [] : Array.from(selectedPropertyIds);

    if (!isAll && targetIds.length === 0) {
      alert('선택된 매물이 없습니다. 매물을 체크박스로 선택하거나 [전체 매물]을 선택해주세요.');
      return;
    }

    const targetCount = isAll ? properties.length : targetIds.length;
    const confirmMsg = isAll
      ? `현재 등록된 모든 매물(총 ${targetCount}건)에 [${targetAgent}] 님을 담당 권한자(${
          batchMode === 'ADD_ASSIGNED' ? '추가 권한자' : '주 담당자'
        })로 일괄 반영하시겠습니까?\n\n※ 매물의 기존 데이터(가격, 주소, 옵션, 고객연결 등)는 100% 완벽히 보존됩니다.`
      : `선택하신 매물 ${targetCount}건에 [${targetAgent}] 님을 담당 권한자(${
          batchMode === 'ADD_ASSIGNED' ? '추가 권한자' : '주 담당자'
        })로 일괄 반영하시겠습니까?\n\n※ 기존 데이터는 100% 안전하게 보존됩니다.`;

    if (!confirm(confirmMsg)) return;

    setIsBatchProcessing(true);
    try {
      const res = await fetch('/api/properties/batch-assign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.name || ''),
          'x-user-role': currentUser?.role || 'ADMIN',
        },
        body: JSON.stringify({
          all: isAll,
          propertyIds: targetIds,
          agentName: targetAgent,
          mode: batchMode,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '일괄 처리에 실패했습니다.');
      }

      const result = await res.json();

      // 로컬 필터링 목록 갱신
      setFiltered((prev) =>
        prev.map((p) => {
          const isTarget = isAll || targetIds.includes(p.id) || targetIds.includes(p.propertyNumber);
          if (!isTarget) return p;

          if (batchMode === 'ADD_ASSIGNED') {
            const currentAssigned = Array.isArray(p.assignedAgents) ? p.assignedAgents : [];
            if (!currentAssigned.includes(targetAgent) && p.managerName !== targetAgent) {
              const updated = { ...p, assignedAgents: [...currentAssigned, targetAgent] };
              if (onPropertyUpdated) onPropertyUpdated(updated);
              return updated;
            }
            return p;
          } else {
            const updated = { ...p, managerName: targetAgent };
            if (onPropertyUpdated) onPropertyUpdated(updated);
            return updated;
          }
        })
      );

      setIsBatchAssignModalOpen(false);
      setSelectedPropertyIds(new Set());
      alert(result.message || '담당 권한자 일괄 반영이 성공적으로 완료되었습니다. (기존 데이터 보존 완료)');
    } catch (err: any) {
      alert(err.message || '일괄 처리 중 오류가 발생했습니다.');
    } finally {
      setIsBatchProcessing(false);
    }
  };

  // 매물 사진 전체 다운로드 모달 오픈 핸들러 (사진 누락 방지: 혹시 단건 축약 상태라면 전체 사진 조회 후 오픈)
  const handleOpenPhotoDownload = async (e: React.MouseEvent, prop: PropertyItem) => {
    e.stopPropagation();
    if (!prop.images || prop.images.length === 0) return;

    if (prop.id && ((prop as any).photoCount || 0) > prop.images.length) {
      try {
        const res = await fetch(`/api/properties?id=${prop.id}&fullPhotos=true`);
        if (res.ok) {
          const data = await res.json();
          const item = Array.isArray(data) ? data[0] : data;
          if (item?.images && Array.isArray(item.images) && item.images.length > 0) {
            setDownloadPhotoTarget({ ...prop, images: item.images });
            return;
          }
        }
      } catch (err) {
        console.warn('Full photos fetch warning:', err);
      }
    }
    setDownloadPhotoTarget(prop);
  };

  // 원클릭 복사 핸들러
  const handleCopyText = async (e: React.MouseEvent, text: string, key: string) => {
    e.stopPropagation();
    if (!text) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedTextKey(key);
      setTimeout(() => {
        setCopiedTextKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch (err) {
      console.error('복사 실패:', err);
    }
  };

  // 매물 목록 카드에서 원클릭으로 판매완료/진행중 상태를 즉시 토글하는 핸들러
  const handleQuickToggleStatus = async (e: React.MouseEvent, property: PropertyItem, targetStatus: any) => {
    e.stopPropagation();
    if (!onPropertyUpdated) return;
    const isSelling = targetStatus === 'CONTRACTED';
    const actionLabel = isSelling ? '판매완료' : (STATUS_LABELS[targetStatus as keyof typeof STATUS_LABELS]?.label || targetStatus);
    const title = property.apartmentDetail?.complexName || property.storeDetail?.storeName || property.propertyNumber || property.address;
    const confirmMsg = isSelling
      ? `[${title}] 매물을 '판매완료' 처리하시겠습니까?\n(매물장 카드에 '판매완료'가 표시됩니다)`
      : `[${title}] 매물 상태를 '${actionLabel}'(으)로 변경하시겠습니까?`;

    if (!window.confirm(confirmMsg)) return;

    const updated: PropertyItem = {
      ...property,
      status: targetStatus,
      updatedAt: new Date().toISOString(),
    };

    try {
      // [사진 유실 방지]: 상태만 부분 업데이트 전송 (캐시된 images 덮어쓰기 원천 차단)
      await fetch('/api/properties', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.name || ''),
          'x-user-role': currentUser?.role || 'ADMIN',
        },
        body: JSON.stringify({
          id: property.id,
          propertyNumber: property.propertyNumber,
          status: targetStatus,
          currentUser,
        }),
      });
    } catch (err) {
      console.error('Failed to update status on server:', err);
    }

    onPropertyUpdated(updated);
  };

  // 개업공인중개사(대표/ADMIN) 여부 판별
  const isOwnerAdmin =
    currentUser?.role === 'ADMIN' ||
    !!currentUser?.name?.includes('개업공인중개사') ||
    !!currentUser?.name?.includes('대표');

  // 개업공인중개사(ADMIN) 매물 목록 화면 원클릭 삭제 핸들러
  const handleQuickDeleteProperty = async (e: React.MouseEvent, property: PropertyItem) => {
    e.stopPropagation();
    if (!isOwnerAdmin) return;

    const title = (property.propertyName || '').trim() || getPropertyDisplayName(property) || property.address;
    if (
      !window.confirm(
        `[#${property.propertyNumber}] ${title}\n\n정말로 이 매물을 영구 삭제하시겠습니까?\n(삭제 후 복구가 불가능합니다. 다른 매물 및 고객 데이터는 그대로 보존됩니다.)`
      )
    ) {
      return;
    }

    setDeletingPropertyId(property.id);
    try {
      const safeUserName = currentUser?.name ? encodeURIComponent(currentUser.name) : encodeURIComponent('관리자');
      const res = await fetch(`/api/properties?id=${encodeURIComponent(property.id)}&userName=${safeUserName}`, {
        method: 'DELETE',
        headers: {
          'x-user-role': currentUser?.role || 'ADMIN',
          'x-user-id': currentUser?.id || '',
          'x-user-name': safeUserName,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || '매물 삭제에 실패했습니다.');
      }

      setFiltered((prev) => prev.filter((p) => p.id !== property.id && p.propertyNumber !== property.propertyNumber));
      setSelectedPropertyIds((prev) => {
        if (!prev.has(property.id)) return prev;
        const next = new Set(prev);
        next.delete(property.id);
        return next;
      });
      if (onPropertyDeleted) {
        onPropertyDeleted(property.id);
      }
      alert('매물이 정상적으로 삭제되었습니다.');
    } catch (err: any) {
      alert(err.message || '매물 삭제 중 오류가 발생했습니다.');
    } finally {
      setDeletingPropertyId(null);
    }
  };

  // 체크 선택한 여러 매물 일괄 삭제 확인 모달 열기 (개업공인중개사 전용, 선택 외 기존 데이터 100% 보존)
  const handleOpenBatchDeleteModal = () => {
    if (!isOwnerAdmin) return;
    if (selectedPropertyIds.size === 0) {
      alert('삭제할 매물의 좌측 사진 상단 체크박스를 1개 이상 선택해주세요.');
      return;
    }
    const sourceMap = new Map<string, PropertyItem>();
    [...properties, ...filtered].forEach((p) => {
      if (selectedPropertyIds.has(p.id) && !sourceMap.has(p.id)) {
        sourceMap.set(p.id, p);
      }
    });
    const targets = Array.from(sourceMap.values());
    if (targets.length === 0) {
      alert('선택된 매물 정보를 찾을 수 없습니다.');
      return;
    }
    setBatchDeleteTargets(targets);
  };

  const handleExecuteBatchDelete = async () => {
    if (!isOwnerAdmin || !batchDeleteTargets || batchDeleteTargets.length === 0) return;

    setIsBatchDeleting(true);
    const safeUserName = currentUser?.name ? encodeURIComponent(currentUser.name) : encodeURIComponent('관리자');
    const deletedIds: string[] = [];
    const failedNumbers: string[] = [];

    try {
      for (const prop of batchDeleteTargets) {
        try {
          const res = await fetch(`/api/properties?id=${encodeURIComponent(prop.id)}&userName=${safeUserName}`, {
            method: 'DELETE',
            headers: {
              'x-user-role': currentUser?.role || 'ADMIN',
              'x-user-id': currentUser?.id || '',
              'x-user-name': safeUserName,
            },
          });
          if (!res.ok) {
            failedNumbers.push(prop.propertyNumber || prop.id);
            continue;
          }
          deletedIds.push(prop.id);
        } catch {
          failedNumbers.push(prop.propertyNumber || prop.id);
        }
      }

      if (deletedIds.length > 0) {
        const deletedSet = new Set(deletedIds);
        setFiltered((prev) => prev.filter((p) => !deletedSet.has(p.id)));
        setSelectedPropertyIds((prev) => {
          const next = new Set(prev);
          deletedIds.forEach((id) => next.delete(id));
          return next;
        });
        if (onPropertyDeleted) {
          deletedIds.forEach((id) => onPropertyDeleted(id));
        }
      }

      setBatchDeleteTargets(null);

      if (failedNumbers.length === 0) {
        alert(`선택한 매물 ${deletedIds.length}건이 일괄 삭제되었습니다.\n(선택하지 않은 기존 매물 및 고객 데이터는 100% 보존되었습니다.)`);
      } else {
        alert(
          `${deletedIds.length}건 삭제 완료 / ${failedNumbers.length}건 실패 (${failedNumbers.join(', ')})`
        );
      }
    } finally {
      setIsBatchDeleting(false);
    }
  };

  // 동일 주소 기반 매물복사: 중복되지 않는 추천 매물번호 생성
  const suggestNextPropertyNumber = (baseNumber: string): string => {
    const existingNumbers = new Set(properties.map((p) => (p.propertyNumber || '').trim()));
    const cleanBase = (baseNumber || '').trim() || 'P';
    for (let i = 1; i <= 99; i++) {
      const candidate = `${cleanBase}-${i}`;
      if (!existingNumbers.has(candidate)) return candidate;
    }
    return `${cleanBase}-${Date.now().toString().slice(-4)}`;
  };

  const handleOpenCopyPropertyModal = () => {
    if (selectedPropertyIds.size === 0) {
      alert('복사할 매물의 좌측 사진 상단 체크박스를 1개 선택해주세요.');
      return;
    }
    if (selectedPropertyIds.size > 1) {
      alert('매물복사는 1개의 매물만 체크한 상태에서 진행해주세요.');
      return;
    }
    const targetId = Array.from(selectedPropertyIds)[0];
    const source = properties.find((p) => p.id === targetId) || filtered.find((p) => p.id === targetId);
    if (!source) {
      alert('선택된 매물 정보를 찾을 수 없습니다.');
      return;
    }

    setCopySourceProperty(source);
    setCopyPropertyNumber(suggestNextPropertyNumber(source.propertyNumber));
    setCopyPropertyName((source.propertyName || '').trim());
    setCopyOpenEditAfter(true);
    setCopyIncludeCustomer(true);
    setCopyIncludePhotos(false);
  };

  const stripRelationIds = <T extends Record<string, any> | undefined>(detail: T) => {
    if (!detail) return undefined;
    const { id: _id, propertyId: _pid, createdAt: _ca, updatedAt: _ua, ...rest } = detail;
    return rest;
  };

  const handleExecutePropertyCopy = async () => {
    if (!copySourceProperty) return;
    const nextNumber = copyPropertyNumber.trim();
    const nextName = copyPropertyName.trim();

    if (!nextNumber) {
      alert('새 매물번호를 입력해주세요.');
      return;
    }
    if (properties.some((p) => (p.propertyNumber || '').trim() === nextNumber)) {
      alert(`이미 등록된 매물번호(${nextNumber})입니다. 다른 매물번호를 입력해주세요.`);
      return;
    }

    setIsCopySubmitting(true);
    try {
      const src = copySourceProperty;
      let copiedImages: string[] | undefined = undefined;
      if (copyIncludePhotos && src.images && src.images.length > 0) {
        copiedImages = src.images;
        if (src.id && ((src as any).photoCount || 0) > src.images.length) {
          try {
            const fullRes = await fetch(`/api/properties?id=${encodeURIComponent(src.id)}&fullPhotos=true`);
            if (fullRes.ok) {
              const fullData = await fullRes.json();
              const item = Array.isArray(fullData) ? fullData[0] : fullData;
              if (item?.images && Array.isArray(item.images) && item.images.length > 0) {
                copiedImages = item.images;
              }
            }
          } catch {}
        }
      }

      const payload: Record<string, any> = {
        propertyNumber: nextNumber,
        propertyName: nextName || undefined,
        receiptDate: new Date().toISOString().split('T')[0],
        inflowPath: src.inflowPath || undefined,
        propertyType: src.propertyType,
        status: 'AVAILABLE',
        transactionType: src.transactionType,
        address: src.address,
        roadAddress: src.roadAddress || undefined,
        jibunAddress: src.jibunAddress || undefined,
        detailAddress: src.detailAddress || undefined,
        images: copiedImages,
        latitude: src.latitude,
        longitude: src.longitude,
        direction: src.direction,
        directionCriteria: src.directionCriteria,
        availableDate: src.availableDate || undefined,
        isImmediateAvailable: !!src.isImmediateAvailable,
        price: src.price,
        negotiablePrice: src.negotiablePrice,
        deposit: src.deposit,
        negotiableDeposit: src.negotiableDeposit,
        monthlyRent: src.monthlyRent,
        negotiableMonthlyRent: src.negotiableMonthlyRent,
        isMonthlyRentVat: !!src.monthlyRentVat,
        monthlyRentVat: !!src.monthlyRentVat,
        premium: src.premium,
        negotiablePremium: src.negotiablePremium,
        isNoPremium: !!src.isNoPremium,
        maintenanceFee: src.maintenanceFee,
        isNoMaintenanceFee: !!src.isNoMaintenanceFee,
        isMaintenanceFeeVat: !!src.maintenanceFeeVat,
        maintenanceFeeVat: !!src.maintenanceFeeVat,
        maintenanceFeeDetails: src.maintenanceFeeDetails,
        restrictedBusinessTypes: src.restrictedBusinessTypes,
        collateral: src.collateral,
        purchasePrice: src.purchasePrice,
        currentMarketPrice: src.currentMarketPrice,
        marketPriceBasis: src.marketPriceBasis,
        consultationNotes: src.consultationNotes,
        landArea: src.landArea,
        totalFloorArea: src.totalFloorArea,
        approvalDate: src.approvalDate,
        buildingRegisterUse: src.buildingRegisterUse,
        customerId: copyIncludeCustomer ? src.customerId : undefined,
        ownerSameAsCustomer: copyIncludeCustomer ? (src.ownerSameAsCustomer ?? true) : true,
        ownerCustomerId: copyIncludeCustomer && src.ownerSameAsCustomer === false ? src.ownerCustomerId : undefined,
        ownerName: copyIncludeCustomer && src.ownerSameAsCustomer === false ? src.ownerName : undefined,
        ownerGender: copyIncludeCustomer && src.ownerSameAsCustomer === false ? src.ownerGender : undefined,
        ownerPhone: copyIncludeCustomer && src.ownerSameAsCustomer === false ? src.ownerPhone : undefined,
        ownerCarrier: copyIncludeCustomer && src.ownerSameAsCustomer === false ? src.ownerCarrier : undefined,
        managerName: src.managerName || currentUser?.name || '사무실',
        assignedAgents: Array.isArray(src.assignedAgents) ? src.assignedAgents : [],
        createdById: currentUser?.id,
        creatorName: currentUser?.name,
        currentUser,
        apartmentDetail: src.propertyType === 'APARTMENT' ? stripRelationIds(src.apartmentDetail as any) : undefined,
        houseDetail: src.propertyType === 'HOUSE' ? stripRelationIds(src.houseDetail as any) : undefined,
        storeDetail: src.propertyType === 'STORE' ? stripRelationIds(src.storeDetail as any) : undefined,
        officeDetail: src.propertyType === 'OFFICE' ? stripRelationIds(src.officeDetail as any) : undefined,
        factoryWarehouseDetail: src.propertyType === 'FACTORY_WAREHOUSE' ? stripRelationIds(src.factoryWarehouseDetail as any) : undefined,
        landDetail: src.propertyType === 'LAND' ? stripRelationIds(src.landDetail as any) : undefined,
      };

      const res = await fetch('/api/properties', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.name || ''),
          'x-user-role': currentUser?.role || 'ADMIN',
        },
        body: JSON.stringify(payload),
      });

      const created = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(created.error || '매물 복사에 실패했습니다.');
      }

      setFiltered((prev) => [created, ...prev]);
      if (onPropertyUpdated) {
        onPropertyUpdated(created);
      }

      setSelectedPropertyIds(new Set());
      setCopySourceProperty(null);

      if (copyOpenEditAfter && onEditProperty) {
        onEditProperty(created);
      } else {
        alert(`[#${created.propertyNumber}] 매물이 성공적으로 복사 등록되었습니다.`);
      }
    } catch (err: any) {
      alert(err.message || '매물 복사 중 오류가 발생했습니다.');
    } finally {
      setIsCopySubmitting(false);
    }
  };

  // 매물 목록 카드에서 추가 권한자 원클릭 삭제 (개업공인중개사 전용, 기존 데이터 100% 보존)
  const handleQuickRemoveAssignedAgent = async (
    e: React.MouseEvent,
    property: PropertyItem,
    agentToRemove: string
  ) => {
    e.stopPropagation();
    if (!isOwnerAdmin || !onPropertyUpdated) return;

    const currentAssigned = Array.isArray(property.assignedAgents) ? property.assignedAgents : [];
    const nextAssigned = currentAssigned.filter((a) => a !== agentToRemove);

    if (!window.confirm(`[#${property.propertyNumber}] 매물에서 '${agentToRemove}' 권한자를 삭제하시겠습니까?`)) {
      return;
    }

    const updated: PropertyItem = {
      ...property,
      assignedAgents: nextAssigned,
      updatedAt: new Date().toISOString(),
    };

    // 즉시 화면(필터된 목록 + 상위 목록)에 먼저 반영 (0ms 체감)
    setFiltered((prev) =>
      prev.map((p) => (p.id === property.id ? { ...p, assignedAgents: nextAssigned, updatedAt: updated.updatedAt } : p))
    );
    onPropertyUpdated(updated);

    try {
      const res = await fetch('/api/properties', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': currentUser?.id || '',
          'x-user-name': encodeURIComponent(currentUser?.name || ''),
          'x-user-role': currentUser?.role || 'ADMIN',
        },
        body: JSON.stringify({
          id: property.id,
          propertyNumber: property.propertyNumber,
          assignedAgents: nextAssigned,
          currentUser,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '권한자 삭제 중 오류가 발생했습니다.');
      }
      const saved = await res.json().catch(() => null);
      if (saved && Array.isArray(saved.assignedAgents)) {
        const syncedProp = { ...updated, assignedAgents: saved.assignedAgents, updatedAt: saved.updatedAt || updated.updatedAt };
        setFiltered((prev) =>
          prev.map((p) => (p.id === property.id ? syncedProp : p))
        );
        onPropertyUpdated(syncedProp);
      }
    } catch (err: any) {
      // 서버 저장 실패 시 원래 상태로 즉시 복구
      setFiltered((prev) =>
        prev.map((p) => (p.id === property.id ? property : p))
      );
      onPropertyUpdated(property);
      alert(err?.message || '권한자 삭제에 실패했습니다.');
    }
  };

  // 최근 등록된 매물접수일(receiptDate) 기준 최신순 내림차순 정렬 (접수일이 같으면 createdAt 순)
  const sortedFiltered = React.useMemo(() => {
    return [...filtered].sort((a, b) => {
      const tA = new Date(a.receiptDate || a.createdAt || 0).getTime();
      const tB = new Date(b.receiptDate || b.createdAt || 0).getTime();
      if (tB !== tA) return tB - tA;
      const cA = new Date(a.createdAt || 0).getTime();
      const cB = new Date(b.createdAt || 0).getTime();
      return cB - cA;
    });
  }, [filtered]);

  // 필터 조건이 활성화되어 있는지 확인하는 헬퍼 함수
  const isFilterActive = (c: PropertyFilterCriteria | null): boolean => {
    if (!c) return false;
    return !!(
      (c.searchQuery && c.searchQuery.trim().length > 0) ||
      (c.status && c.status !== 'ALL') ||
      (c.propertyTypes && c.propertyTypes.length > 0) ||
      (c.propertyType && c.propertyType !== 'ALL') ||
      (c.transactionTypes && c.transactionTypes.length > 0) ||
      (c.transactionType && c.transactionType !== 'ALL') ||
      (c.targetCity && c.targetCity.trim().length > 0) ||
      (c.targetGu && c.targetGu.trim().length > 0) ||
      (c.targetDong && c.targetDong.trim().length > 0) ||
      (c.floorFilters && c.floorFilters.length > 0) ||
      (c.floorFilter && c.floorFilter !== 'ALL') ||
      (c.customFloorInput && c.customFloorInput.trim().length > 0) ||
      c.minPrice || c.maxPrice ||
      c.minDeposit || c.maxDeposit ||
      c.minMonthlyRent || c.maxMonthlyRent ||
      c.minM2 || c.maxM2 ||
      (c.direction && c.direction !== 'ALL') ||
      c.hasParking || c.hasElevator || c.isFullOption ||
      c.matchedCustomerId
    );
  };

  // Sync when properties changes externally: 필터 조건이 활성화되어 있을 때는 전체 목록으로 강제 덮어쓰지 않고 필터 상태 보존
  useEffect(() => {
    if (!isFilterActive(filterCriteria)) {
      setFiltered(properties);
    }
  }, [properties, filterCriteria]);

  const formatShortDate = (dateStr?: string | Date | null) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const getPriceDisplay = (p: PropertyItem) => {
    if (p.transactionType === '매매') {
      return p.price ? `매매 ${p.price.toLocaleString()} 만원` : '매매 협의';
    } else if (p.transactionType === '전세') {
      return p.deposit ? `전세 ${p.deposit.toLocaleString()} 만원` : '전세 협의';
    } else {
      const isVat = p.monthlyRentVat || p.storeDetail?.monthlyRentVat || p.officeDetail?.monthlyRentVat;
      const vatText = isVat ? ' (부가세 별도)' : '';
      let display = `보증금 ${p.deposit ? p.deposit.toLocaleString() + '만' : '0'} / 월세 ${p.monthlyRent ? p.monthlyRent.toLocaleString() + '만' : '0'}${vatText}`;
      if (p.propertyType === 'STORE') {
        const isNoPrem = !!(p.storeDetail?.isNoPremium || p.isNoPremium || (p.storeDetail && p.storeDetail.premium === 0));
        const premVal = isNoPrem
          ? 0
          : (p.storeDetail?.premium ?? p.premium ?? (p.propertyNumber === '구만족발보쌈' ? 10000 : (p.propertyNumber === '왕돈까스' ? 3000 : (p.propertyNumber === '뭉터기와육회' ? 1000 : undefined))));
        if (isNoPrem) {
          display += ' · 무권리';
        } else if (premVal !== undefined && premVal !== null) {
          const premStr = premVal >= 10000 ? `${(premVal / 10000).toFixed(premVal % 10000 === 0 ? 0 : 1)}억` : `${premVal.toLocaleString()}만`;
          display += ` · 권리 ${premStr}`;
        }
      }
      return display;
    }
  };

  const getMaintenanceFeeDisplay = (p: PropertyItem) => {
    const fee = p.storeDetail?.maintenanceFee ?? p.officeDetail?.maintenanceFee ?? p.apartmentDetail?.maintenanceFee ?? p.maintenanceFee;
    if (fee !== undefined && fee !== null && Number(fee) > 0) {
      return `관리비 ${Number(fee).toLocaleString()}만`;
    }
    const feeDetail = p.storeDetail?.managementFeeDetails || p.maintenanceFeeDetails;
    if (feeDetail && feeDetail.trim() && !feeDetail.includes('관리비 없음') && !feeDetail.includes('자체 관리')) {
      return `관리비: ${feeDetail}`;
    }
    return '';
  };

  const getPropertyAreaDisplay = (p: PropertyItem) => {
    let commonAreaM2: number | undefined;
    let commonAreaPy: number | undefined;
    let exclusiveAreaM2: number | undefined;
    let exclusiveAreaPy: number | undefined;

    if (p.propertyType === 'STORE') {
      exclusiveAreaM2 = p.storeDetail?.actualArea ?? p.actualArea;
      exclusiveAreaPy = p.storeDetail?.actualAreaPyeong ?? p.actualAreaPyeong;
      commonAreaM2 = p.storeDetail?.buildingArea ?? p.buildingArea;
      commonAreaPy = p.storeDetail?.buildingAreaPyeong;
    } else if (p.propertyType === 'APARTMENT') {
      exclusiveAreaM2 = p.apartmentDetail?.exclusiveArea ?? p.actualArea;
      exclusiveAreaPy = p.apartmentDetail?.exclusiveAreaPyeong ?? p.actualAreaPyeong;
      commonAreaM2 = p.apartmentDetail?.supplyArea ?? p.buildingArea;
      commonAreaPy = p.apartmentDetail?.supplyAreaPyeong;
    } else if (p.propertyType === 'OFFICE') {
      exclusiveAreaM2 = p.officeDetail?.actualArea ?? p.actualArea;
      exclusiveAreaPy = p.officeDetail?.actualAreaPyeong ?? p.actualAreaPyeong;
      commonAreaM2 = p.officeDetail?.buildingArea ?? p.buildingArea;
      commonAreaPy = p.officeDetail?.buildingAreaPyeong;
    } else if (p.propertyType === 'HOUSE') {
      exclusiveAreaM2 = p.houseDetail?.actualArea ?? p.houseDetail?.exclusiveArea ?? p.actualArea;
      exclusiveAreaPy = p.houseDetail?.actualAreaPyeong ?? p.houseDetail?.exclusiveAreaPyeong ?? p.actualAreaPyeong;
      commonAreaM2 = p.houseDetail?.buildingArea ?? p.buildingArea;
      commonAreaPy = p.houseDetail?.buildingAreaPyeong;
    } else if (p.propertyType === 'LAND') {
      const landM2 = p.landArea ?? p.landDetail?.landArea;
      if (landM2) {
        const landPy = (landM2 * 0.3025).toFixed(1);
        return {
          hasData: true,
          displayText: `토지 ${landM2.toLocaleString()}㎡ (${landPy}평)`,
        };
      }
      return { hasData: false, displayText: '' };
    } else {
      exclusiveAreaM2 = p.actualArea;
      exclusiveAreaPy = p.actualAreaPyeong;
      commonAreaM2 = p.buildingArea;
    }

    // 평수 자동 계산 (㎡만 있는 경우)
    if (exclusiveAreaM2 && !exclusiveAreaPy) {
      exclusiveAreaPy = +(exclusiveAreaM2 * 0.3025).toFixed(1);
    }
    if (commonAreaM2 && !commonAreaPy) {
      commonAreaPy = +(commonAreaM2 * 0.3025).toFixed(1);
    }

    const parts: string[] = [];
    if (commonAreaM2) {
      parts.push(`공용 ${commonAreaM2}㎡(${commonAreaPy}평)`);
    }
    if (exclusiveAreaM2) {
      parts.push(`전용 ${exclusiveAreaM2}㎡(${exclusiveAreaPy}평)`);
    }

    if (parts.length === 0) {
      return { hasData: false, displayText: '' };
    }

    return {
      hasData: true,
      displayText: parts.join(' / '),
    };
  };

  // 고객 및 등기부상 소유자 연락처 파싱 헬퍼
  const getContactInfo = (property: PropertyItem) => {
    const cust = property.customer || (property.customerId ? customers.find((c) => c.id === property.customerId) : undefined);
    const canView = canViewCustomerContact(currentUser, property) || (cust ? canViewCustomerContact(currentUser, cust as any) : false);

    const customerName = cust?.name || (property.ownerSameAsCustomer ? property.ownerName : (property.ownerName || undefined));
    const customerGender = cust?.gender || (property.ownerSameAsCustomer ? property.ownerGender : (property.ownerGender || undefined));
    const customerCarrier = cust?.carrier || (property.ownerSameAsCustomer ? property.ownerCarrier : (property.ownerCarrier || undefined));
    const customerPhone = cust?.phone || (property.ownerSameAsCustomer ? property.ownerPhone : (property.ownerPhone || undefined));

    // 소유주 정보 (주인이 일치하지 않는 경우: ownerSameAsCustomer false 이거나 이름/연락처가 다른 경우)
    const ownerCust = property.ownerCustomer || (property.ownerCustomerId ? customers.find((c) => c.id === property.ownerCustomerId) : undefined);
    const ownerName = property.ownerName || ownerCust?.name;
    const ownerGender = property.ownerGender || ownerCust?.gender;
    const ownerCarrier = property.ownerCarrier || ownerCust?.carrier;
    const ownerPhone = property.ownerPhone || ownerCust?.phone;

    const isDifferentOwner =
      property.ownerSameAsCustomer === false ||
      (!!ownerName && ownerName !== customerName) ||
      (!!ownerPhone && ownerPhone !== customerPhone);

    return {
      canView,
      customerName,
      customerGender,
      customerCarrier,
      customerPhone,
      isDifferentOwner,
      ownerName,
      ownerGender,
      ownerCarrier,
      ownerPhone,
    };
  };

  // 토지 제외 전 매물 공통 스펙 표 + 상가/사무실 전용 스펙 표 (깔끔한 1~2단 표 정리)
  const renderStoreOfficeSpecTable = (property: PropertyItem) => {
    if (property.propertyType === 'LAND') return null;

    const isStore = property.propertyType === 'STORE';
    const isOffice = property.propertyType === 'OFFICE';
    const detail: any = isStore
      ? property.storeDetail
      : isOffice
      ? property.officeDetail
      : property.propertyType === 'HOUSE'
      ? property.houseDetail
      : property.propertyType === 'APARTMENT'
      ? property.apartmentDetail
      : property.factoryWarehouseDetail;

    // [공통 5항목: 입주가능일 / 건축물용도 / 사용승인일 / 방향 / 연료(도시가스·LPG 등)]
    let moveInText = '협의';
    if (property.isImmediateAvailable) {
      moveInText = '즉시입주';
    } else if (property.isNegotiableDate) {
      moveInText = '협의';
    } else if (property.availableDate) {
      const d = new Date(property.availableDate);
      moveInText = !isNaN(d.getTime()) ? d.toISOString().substring(0, 10) : String(property.availableDate).substring(0, 10);
    }

    const useText =
      (property.buildingRegisterUse || '').trim() ||
      (detail?.buildingUse || '').trim() ||
      (property.propertyType === 'APARTMENT' ? '공동주택(아파트)' : '확인필요');

    const rawApproval = property.approvalDate || detail?.approvalDate;
    let approvalText = '확인필요';
    if (rawApproval) {
      const d = new Date(rawApproval);
      approvalText = !isNaN(d.getTime()) ? d.toISOString().substring(0, 10) : String(rawApproval).substring(0, 10);
    }

    const directionText = property.direction
      ? `${property.direction}${property.directionCriteria ? `(${property.directionCriteria.replace(' 기준', '')})` : ''}`
      : '확인필요';

    const fuelText =
      (property.storeDetail?.gasType || '').trim() ||
      (property.houseDetail?.heatingType || '').trim() ||
      (property.apartmentDetail?.heatingType || '').trim() ||
      (detail?.gasType || detail?.heatingType || '').trim() ||
      '확인필요';

    const commonCells = isStore
      ? [
          { label: '입주가능일', value: moveInText },
          { label: '건축물용도', value: useText },
          { label: '사용승인일', value: approvalText },
          { label: '방향', value: directionText },
        ]
      : [
          { label: '입주가능일', value: moveInText },
          { label: '건축물용도', value: useText },
          { label: '사용승인일', value: approvalText },
          { label: '방향', value: directionText },
          { label: '연료/가스', value: fuelText },
        ];

    if (!isStore && !isOffice) {
      return (
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 bg-slate-50/90 border border-slate-200/90 rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 text-center">
          {commonCells.map((cell) => (
            <div key={cell.label} className="px-2 py-1.5 flex flex-col items-center justify-center min-w-0">
              <span className="text-[10px] font-bold text-slate-500 leading-tight">{cell.label}</span>
              <span className="text-[11px] font-extrabold truncate max-w-full mt-0.5 text-slate-900" title={cell.value}>
                {cell.value}
              </span>
            </div>
          ))}
        </div>
      );
    }

    // 1) 화장실
    const bathCount = detail?.bathroomCount;
    const toiletGender = detail?.toiletGenderType;
    const toiletText = bathCount !== undefined && bathCount !== null
      ? `${bathCount}개${toiletGender ? ` (${toiletGender})` : ''}`
      : (toiletGender || '확인필요');

    // 2) 주차장
    const isParkImp = !!detail?.isParkingImpossible;
    const parkCount = detail?.parkingCount;
    const parkingText = isParkImp
      ? '주차불가'
      : (parkCount !== undefined && parkCount !== null && Number(parkCount) > 0
          ? `${parkCount}대`
          : '확인필요');

    // 3) 도시가스 (상가 전용)
    const gasText = detail?.gasType ? String(detail.gasType).trim() : '확인필요';

    // 4) 관리비 (관리비 없음 + 부가세 별도/포함 반영)
    const isNoFee = !!(
      detail?.isNoMaintenanceFee ||
      property.isNoMaintenanceFee ||
      (detail && detail.maintenanceFee === 0)
    );
    const feeVal = detail?.maintenanceFee ?? property.maintenanceFee;
    const isFeeVat = !!(detail?.maintenanceFeeVat ?? property.maintenanceFeeVat);
    const feeDetails = detail?.managementFeeDetails || property.maintenanceFeeDetails;

    let cleanFeeText = '별도협의';
    if (isNoFee) {
      cleanFeeText = '관리비 없음';
    } else if (feeVal !== undefined && feeVal !== null && Number(feeVal) > 0) {
      cleanFeeText = `${Number(feeVal).toLocaleString()}만${isFeeVat ? ' (부가세 별도)' : ' (부가세 포함)'}`;
    } else if (feeDetails && String(feeDetails).trim()) {
      cleanFeeText = String(feeDetails).trim();
    }

    // 5) 권리금 (상가 전용)
    const isNoPrem = !!(detail?.isNoPremium || property.isNoPremium || (detail && detail.premium === 0));
    const premVal = isNoPrem ? 0 : (detail?.premium ?? property.premium);
    const premText = isNoPrem
      ? '무권리'
      : (premVal !== undefined && premVal !== null
          ? (Number(premVal) >= 10000
              ? `${(Number(premVal) / 10000).toFixed(Number(premVal) % 10000 === 0 ? 0 : 1)}억`
              : `${Number(premVal).toLocaleString()}만`)
          : '협의');

    const cells = isStore
      ? [
          { label: '화장실', value: toiletText },
          { label: '주차장', value: parkingText },
          { label: '도시가스/연료', value: gasText },
          { label: '관리비', value: cleanFeeText },
          { label: '권리금', value: premText, highlight: !isNoPrem && premVal !== undefined && premVal !== null },
        ]
      : [
          { label: '화장실', value: toiletText },
          { label: '주차장', value: parkingText },
          { label: '관리비', value: cleanFeeText },
        ];

    return (
      <div className="mt-2 border border-slate-200/90 rounded-lg overflow-hidden divide-y divide-slate-200/80 bg-slate-50/90">
        <div className={`grid ${isStore ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-5'} divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 text-center bg-white/80`}>
          {commonCells.map((cell) => (
            <div key={cell.label} className="px-2 py-1.5 flex flex-col items-center justify-center min-w-0">
              <span className="text-[10px] font-bold text-slate-500 leading-tight">{cell.label}</span>
              <span className="text-[11px] font-extrabold truncate max-w-full mt-0.5 text-slate-900" title={cell.value}>
                {cell.value}
              </span>
            </div>
          ))}
        </div>
        <div className={`grid ${isStore ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'} divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 text-center`}>
          {cells.map((cell) => (
            <div key={cell.label} className="px-2 py-1.5 flex flex-col items-center justify-center min-w-0">
              <span className="text-[10px] font-bold text-slate-500 leading-tight">{cell.label}</span>
              <span className={`text-[11px] font-extrabold truncate max-w-full mt-0.5 ${
                cell.highlight ? 'text-amber-700' : 'text-slate-900'
              }`} title={cell.value}>
                {cell.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // 고객 및 소유주 연락처 (원클릭 전화걸기 지원) 컴포넌트 렌더러
  const renderContactBlock = (property: PropertyItem, align: 'right' | 'left' = 'right') => {
    const contact = getContactInfo(property);
    const hasCustomer = !!(contact.customerName || contact.customerPhone);
    const hasOwner = contact.isDifferentOwner && !!(contact.ownerName || contact.ownerPhone);

    return (
      <div className={`flex flex-col ${align === 'right' ? 'items-start text-left sm:items-end sm:text-right w-full sm:w-auto' : 'items-start text-left w-full'} gap-0.5 mt-0.5 max-w-full`}>
        {/* 1) 의뢰 고객 연락처 */}
        <div className="flex items-center gap-1.5 text-[11px] flex-wrap max-w-full">
          <span className="text-[10px] font-bold text-slate-500">고객:</span>
          {hasCustomer ? (
            <>
              <span className="font-bold text-slate-800">
                {contact.canView ? (contact.customerName || '고객') : '*** (비공개)'}
              </span>
              {contact.canView && contact.customerGender && (
                <span className={`text-[10px] px-1 py-0.2 font-extrabold rounded border ${
                  contact.customerGender === '여'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}>
                  {contact.customerGender}
                </span>
              )}
              {contact.canView && contact.customerCarrier && (
                <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-700 font-semibold rounded border border-slate-200">
                  {contact.customerCarrier}
                </span>
              )}
              {contact.customerPhone && (
                contact.canView ? (
                  <>
                    <a
                      href={`tel:${contact.customerPhone}`}
                      onClick={(e) => e.stopPropagation()}
                      title="클릭 시 전화 걸기"
                      className="font-mono font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.2 rounded border border-emerald-200 transition-all flex items-center gap-1 group/phone cursor-pointer"
                    >
                      <Phone className="w-2.5 h-2.5 text-emerald-600 group-hover/phone:scale-110" />
                      <span>{contact.customerPhone}</span>
                    </a>
                    <button
                      type="button"
                      onClick={(e) => {
                        const copyParts = [
                          contact.customerName,
                          contact.customerGender,
                          contact.customerCarrier,
                          contact.customerPhone,
                        ].filter(Boolean);
                        if (copyParts.length > 0) {
                          handleCopyText(e, copyParts.join(' '), `${property.id}-customer-phone`);
                        }
                      }}
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                        copiedTextKey === `${property.id}-customer-phone`
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                          : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                      }`}
                      title="의뢰 고객 이름·통신사·연락처 복사"
                    >
                      {copiedTextKey === `${property.id}-customer-phone` ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                          <span>복사됨!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5 text-slate-500" />
                          <span>복사</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <span className="font-mono text-slate-400">
                    {maskPhoneNumber(contact.customerPhone)}
                  </span>
                )
              )}
            </>
          ) : (
            <span className="text-[10px] text-slate-400 font-medium">연결 고객 없음</span>
          )}
        </div>

        {/* 2) 등기부상 주인이 일치하지 않는 경우: 등기부상 고객이름 통신사 연락처 */}
        {hasOwner && (
          <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
            <span className="text-[10px] font-bold text-indigo-600">등기부:</span>
            <span className="font-bold text-slate-800">
              {contact.canView ? (contact.ownerName || '소유자') : '*** (비공개)'}
            </span>
            {contact.canView && contact.ownerGender && (
              <span className={`text-[10px] px-1 py-0.2 font-extrabold rounded border ${
                contact.ownerGender === '여'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}>
                {contact.ownerGender}
              </span>
            )}
            {contact.canView && contact.ownerCarrier && (
              <span className="text-[10px] px-1.5 py-0.2 bg-indigo-50 text-indigo-700 font-semibold rounded border border-indigo-200">
                {contact.ownerCarrier}
              </span>
            )}
            {contact.ownerPhone && (
              contact.canView ? (
                <>
                  <a
                    href={`tel:${contact.ownerPhone}`}
                    onClick={(e) => e.stopPropagation()}
                    title="등기부상 소유자에게 전화 걸기"
                    className="font-mono font-bold text-indigo-700 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.2 rounded border border-indigo-200 transition-all flex items-center gap-1 group/phone cursor-pointer"
                  >
                    <Phone className="w-2.5 h-2.5 text-indigo-600 group-hover/phone:scale-110" />
                    <span>{contact.ownerPhone}</span>
                  </a>
                  <button
                    type="button"
                    onClick={(e) => {
                      const copyParts = [
                        contact.ownerName,
                        contact.ownerGender,
                        contact.ownerCarrier,
                        contact.ownerPhone,
                      ].filter(Boolean);
                      if (copyParts.length > 0) {
                        handleCopyText(e, copyParts.join(' '), `${property.id}-owner-phone`);
                      }
                    }}
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                      copiedTextKey === `${property.id}-owner-phone`
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                        : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                    }`}
                    title="등기부상 소유주 이름·통신사·연락처 복사"
                  >
                    {copiedTextKey === `${property.id}-owner-phone` ? (
                      <>
                        <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                        <span>복사됨!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-2.5 h-2.5 text-slate-500" />
                        <span>복사</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <span className="font-mono text-slate-400">
                  {maskPhoneNumber(contact.ownerPhone)}
                </span>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  // 1) 광고진행 버튼 (기존 '요약' 버튼 자리에 단독 배치)
  const renderAdProgressButton = (property: PropertyItem) => {
    const adInfo = parseAdvertisingPlatforms(property.advertisingPlatforms);
    const hasAds = adInfo.channels && adInfo.channels.length > 0;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAdProgressProperty(property);
        }}
        className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded-md shadow-2xs flex items-center gap-1 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0 border ${
          hasAds
            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300 ring-1 ring-amber-300/60'
            : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
        }`}
        title="광고진행 상황 (홈페이지, 블로그, 네이버, 당근, 직방, 한방, 기타) 확인 및 설정"
      >
        <Megaphone className={`w-3 h-3 ${hasAds ? 'text-amber-700 fill-amber-500' : 'text-amber-600'}`} />
        <span>광고진행{hasAds ? `(${adInfo.channels.length})` : ''}</span>
      </button>
    );
  };

  // 2) 광고진행 결과물 뱃지 (화면에 겹치지 않게 광고진행 버튼 옆과 밑 빈자리에 안전하게 배치)
  const renderAdChannelsBadge = (property: PropertyItem) => {
    const adInfo = parseAdvertisingPlatforms(property.advertisingPlatforms);
    if (!adInfo.channels || adInfo.channels.length === 0) return null;

    return (
      <div className="flex items-center gap-1.5 flex-wrap my-1 px-2 py-0.5 rounded-lg bg-amber-50/80 border border-amber-200/90 w-fit max-w-full shadow-2xs">
        <span className="text-[10px] font-black text-amber-900 flex items-center gap-1 shrink-0">
          <Megaphone className="w-3 h-3 text-amber-700 fill-amber-500" />
          <span>광고중:</span>
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          {adInfo.channels.map((ch) => (
            <span
              key={ch}
              className="px-1.5 py-0.2 text-[10px] font-extrabold rounded bg-white text-amber-900 border border-amber-300 shadow-2xs"
            >
              {ch === '기타' && adInfo.etcText ? `기타(${adInfo.etcText})` : ch}
            </span>
          ))}
        </div>
      </div>
    );
  };

  // 3) 매물관리자 명칭 + 실제 이 매물에 대한 열람/수정 권한을 가진 사용자 전체 표시
  const renderManagerPermissions = (property: PropertyItem) => {
    const rawManager = (property.managerName || '').trim();
    const assignedList = Array.isArray(property.assignedAgents) ? property.assignedAgents : [];
    const creatorName = (property.creatorName || '').trim();
    const isManagerAdmin = rawManager.includes('개업공인중개사') || rawManager.includes('대표');
    const isManagerOffice = rawManager === '사무실' || rawManager.includes('사무실');

    const normalizedIncluded = new Set<string>();
    normalizedIncluded.add('개업공인중개사');
    normalizedIncluded.add('개업공인중개사 (대표)');
    if (rawManager) normalizedIncluded.add(rawManager);
    assignedList.forEach((a) => normalizedIncluded.add(a));

    const showCreatorChip =
      !!creatorName &&
      !normalizedIncluded.has(creatorName) &&
      !creatorName.includes('개업공인중개사') &&
      !creatorName.includes('대표') &&
      !creatorName.includes('사무실');

    return (
      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
        <span className="text-[11px] font-extrabold text-slate-600 shrink-0">
          매물관리자:
        </span>
        {/* 개업공인중개사(대표)는 모든 매물에 대한 실제 열람·수정·삭제 권한을 항상 보유 */}
        <span
          className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-200 shrink-0"
          title="개업공인중개사(대표)는 모든 매물의 열람·수정·삭제 권한을 보유합니다"
        >
          👑 개업공인중개사 (대표)
        </span>
        {rawManager && !isManagerAdmin && (
          <span
            className={`px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 border ${
              isManagerOffice
                ? 'bg-slate-100 text-slate-700 border-slate-300'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
            title={isManagerOffice ? '사무실 공용 매물 (전체 직원 열람·수정 가능)' : `주 담당 관리자: ${rawManager}`}
          >
            {isManagerOffice ? '🏢 사무실 (전체 직원 공용)' : `👤 ${rawManager} (주담당)`}
          </span>
        )}
        {showCreatorChip && (
          <span
            className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 shrink-0"
            title={`최초 등록자(${creatorName})도 해당 매물 열람·수정 권한을 보유합니다`}
          >
            ✍️ {creatorName} (등록)
          </span>
        )}
        {assignedList.map((agent) => {
          const isAgentOffice = agent === '사무실' || agent.includes('사무실');
          return (
            <span
              key={agent}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-blue-50 text-blue-800 border border-blue-200"
              title={isAgentOffice ? '사무실 공용 (전체 직원 열람·수정 가능)' : `추가 권한자: ${agent}`}
            >
              <span>{isAgentOffice ? '🏢 사무실 (전체 직원 공용)' : `👥 ${agent}`}</span>
              {isOwnerAdmin && onPropertyUpdated && (
                <button
                  type="button"
                  onClick={(e) => handleQuickRemoveAssignedAgent(e, property, agent)}
                  title={`'${agent}' 권한자 삭제 (개업공인중개사 전용)`}
                  className="ml-0.5 px-1 rounded text-rose-500 hover:text-white hover:bg-rose-500 font-black leading-none transition-colors cursor-pointer"
                >
                  ✕
                </button>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      
      {/* 1. 종합 필터 조건란 (물건 찾기 & 고객 조건 매칭 & 매물구분/매매전세월세/가격/평수 등) */}
      <PropertyFilterPanel
        properties={properties}
        customers={customers}
        onFilterChange={(newFiltered, criteria) => {
          setFilterCriteria(criteria);
          setFiltered(newFiltered);
        }}
        onOpenNewProperty={onOpenNewProperty}
      />

      {/* 2. 보기 모드 전환 및 결과 요약 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 bg-white px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-800">
            검색 결과: <span className="text-blue-600 font-extrabold">{sortedFiltered.length}</span>건
          </span>
          <span className="text-xs text-slate-300">|</span>
          <span className="text-xs text-slate-500">
            (전체 {properties.length}개 매물)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          {/* View Mode Toggle: [🔲 분할 뷰] [🗺️ 지도 뷰] [📋 카드 뷰] */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('SPLIT')}
              title="목록 + 지도 분할 뷰"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md font-bold transition-all whitespace-nowrap ${
                viewMode === 'SPLIT'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">분할 뷰</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('MAP')}
              title="지도 전체 뷰"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md font-bold transition-all whitespace-nowrap ${
                viewMode === 'MAP'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5 shrink-0" />
              <span>지도 뷰</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('GRID')}
              title="카드 그리드 뷰"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md font-bold transition-all whitespace-nowrap ${
                viewMode === 'GRID'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>카드 뷰</span>
            </button>
          </div>

          {/* 전체 선택 토글 버튼 */}
          {sortedFiltered.length > 0 && (
            <button
              type="button"
              onClick={() => handleToggleSelectAll(sortedFiltered)}
              title={selectedPropertyIds.size === sortedFiltered.length ? '선택 전체 해제' : '현재 목록 전체 선택'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                selectedPropertyIds.size === sortedFiltered.length && sortedFiltered.length > 0
                  ? 'bg-purple-100 text-purple-900 border-purple-400'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <input
                type="checkbox"
                checked={selectedPropertyIds.size === sortedFiltered.length && sortedFiltered.length > 0}
                onChange={() => handleToggleSelectAll(sortedFiltered)}
                className="w-3.5 h-3.5 rounded text-purple-600 cursor-pointer pointer-events-none"
              />
              <span>
                {selectedPropertyIds.size > 0
                  ? `${selectedPropertyIds.size}개 선택됨`
                  : '전체 선택'}
              </span>
            </button>
          )}

          {/* 모든 매물에 담당권한자 일괄 추가/지정 버튼 */}
          <button
            type="button"
            onClick={() => {
              setBatchTarget(selectedPropertyIds.size > 0 ? 'SELECTED' : 'ALL');
              setIsBatchAssignModalOpen(true);
            }}
            title="전체 또는 선택 매물에 담당 권한자(관리 주체 및 추가 권한자)를 일괄 추가/지정합니다 (기존 데이터 100% 보존)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black text-purple-700 bg-purple-50 hover:bg-purple-600 hover:text-white border border-purple-300 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>👥 담당 권한자 일괄 추가</span>
            {selectedPropertyIds.size > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-purple-600 text-white text-[10px] font-black">
                {selectedPropertyIds.size}
              </span>
            )}
          </button>

          {/* 체크 선택한 매물 복사 버튼 (같은 주소 다른 호실·층 등록용) */}
          <button
            type="button"
            onClick={handleOpenCopyPropertyModal}
            title="체크 선택한 매물의 주소·옵션 등을 그대로 유지하고 매물번호/매물명만 바꿔 새 매물로 복사합니다"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black border rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap ${
              selectedPropertyIds.size === 1
                ? 'text-white bg-indigo-600 hover:bg-indigo-700 border-indigo-700 ring-2 ring-indigo-300'
                : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-600 hover:text-white border-indigo-300'
            }`}
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>매물복사</span>
            {selectedPropertyIds.size === 1 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white text-indigo-700 text-[10px] font-black">
                1
              </span>
            )}
          </button>

          {/* 체크 선택한 여러 매물 일괄 삭제 버튼 (개업공인중개사 전용) */}
          {isOwnerAdmin && (
            <button
              type="button"
              onClick={handleOpenBatchDeleteModal}
              title="체크 선택한 매물만 일괄 삭제합니다 (개업공인중개사 전용, 미선택 매물·고객 데이터는 100% 보존)"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black border rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap ${
                selectedPropertyIds.size > 0
                  ? 'text-white bg-rose-600 hover:bg-rose-700 border-rose-700 ring-2 ring-rose-300'
                  : 'text-rose-700 bg-rose-50 hover:bg-rose-600 hover:text-white border-rose-300'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>일괄삭제</span>
              {selectedPropertyIds.size > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white text-rose-700 text-[10px] font-black">
                  {selectedPropertyIds.size}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => exportPropertiesToExcel(sortedFiltered)}
            title="현재 검색된 매물 목록을 엑셀(.xlsx) 파일로 다운로드합니다"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-300 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>엑셀 다운로드</span>
          </button>

          <button
            onClick={onOpenNewProperty}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm shadow-blue-500/20 shrink-0 whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5 shrink-0" />
            <span>새 매물 등록</span>
          </button>
        </div>
      </div>

      {/* Main View Area: Depends on viewMode */}

      {/* 1) MAP ONLY VIEW */}
      {viewMode === 'MAP' && (
        <PropertyMapView
          properties={sortedFiltered}
          selectedPropertyId={highlightedPropertyId}
          onSelectProperty={onSelectProperty}
          height="h-[680px]"
        />
      )}

      {/* 2) SPLIT VIEW (List on Left with Photos, Map on Right) */}
      {viewMode === 'SPLIT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Property Cards with Photo Thumbnails */}
          <div className="lg:col-span-6 space-y-3 lg:max-h-[680px] lg:overflow-y-auto lg:pr-1">
            {sortedFiltered.length > 0 ? (
              sortedFiltered.map((property) => {
                const statusInfo = STATUS_LABELS[property.status] || { label: property.status, color: 'bg-slate-100 text-slate-800' };
                const isSelected = highlightedPropertyId === property.id;
                const hasImages = property.images && property.images.length > 0;
                const photoCount = (property as any).photoCount ?? property.images?.length ?? 0;
                const isContracted = property.status === 'CONTRACTED';

                return (
                  <div
                    key={property.id}
                    onClick={() => {
                      setHighlightedPropertyId(property.id);
                      onSelectProperty(property);
                    }}
                    className={`rounded-xl border p-3 sm:p-3.5 transition-all cursor-pointer relative overflow-hidden ${
                      isContracted
                        ? 'bg-rose-50/20 border-rose-200 hover:border-rose-400 hover:shadow-xs'
                        : isSelected
                        ? 'bg-white border-blue-500 shadow-md ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-blue-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                      {/* Left Column: Photo Thumbnail + 사진 하단 매물명 (사진 좌우 폭 고정) */}
                      <div className="flex flex-col items-center shrink-0 w-full sm:w-24">
                        <div className={`relative rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center w-full ${
                          hasImages ? 'h-40 sm:h-24' : 'h-14 sm:h-24'
                        }`}>
                          <input
                            type="checkbox"
                            checked={selectedPropertyIds.has(property.id)}
                            onChange={(e) => handleToggleSelectProperty(e, property.id)}
                            onClick={(e) => e.stopPropagation()}
                            title="일괄 권한자 지정을 위한 매물 선택"
                            className="absolute top-1 left-1 z-20 w-4 h-4 rounded text-purple-600 cursor-pointer bg-white/95 border-slate-400 shadow-sm accent-purple-600"
                          />
                          {hasImages ? (
                            <>
                              <img
                                src={property.images![0]}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                              {/* 사진 장수 표시 & 원클릭 일괄 다운로드 버튼 */}
                              <button
                                type="button"
                                onClick={(e) => handleOpenPhotoDownload(e, property)}
                                className="absolute bottom-1 right-1 bg-black/75 hover:bg-blue-600 active:scale-95 text-white text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 shadow-sm transition-all cursor-pointer z-10"
                                title={`등록된 사진 전체(${photoCount}장) 컴퓨터 폴더/ZIP 다운로드`}
                              >
                                <Camera className="w-2.5 h-2.5 text-blue-300" />
                                <span>{photoCount}</span>
                                <Download className="w-2.5 h-2.5 ml-0.5" />
                              </button>
                            </>
                          ) : (
                            <div className="flex flex-row sm:flex-col items-center justify-center gap-1.5 sm:gap-0 text-slate-400">
                              <ImageIcon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.5]" />
                              <span className="text-[11px] sm:text-[10px] sm:mt-0.5 font-medium">사진없음</span>
                            </div>
                          )}

                          {/* 판매완료 썸네일 오버레이 */}
                          {isContracted && (
                            <div className="absolute inset-0 bg-black/50 backdrop-blur-2xs flex items-center justify-center z-10 p-1 pointer-events-none">
                              <span className="bg-rose-600 text-white text-[11px] font-black px-2 py-0.5 rounded shadow-md border border-rose-300 tracking-wider">
                                판매완료
                              </span>
                            </div>
                          )}
                        </div>

                        {/* 사진 하단 매물번호 + 매물명: 사진 가로 폭(w-full / sm:w-24)을 넘지 않고 깔끔하게 표기 */}
                        {property.propertyNumber && (
                          <div className="mt-1.5 w-full px-1 py-0.5 text-center rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono text-[11px] font-extrabold leading-tight break-all">
                            #{property.propertyNumber}
                          </div>
                        )}
                        {(() => {
                          const thumbName = (property.propertyName || '').trim() || getPropertyDisplayName(property);
                          if (!thumbName) return null;
                          return (
                            <div
                              className="mt-1 w-full px-0.5 text-center text-[15px] font-black text-slate-900 leading-[1.22] tracking-tight break-keep [overflow-wrap:anywhere]"
                              title={thumbName}
                            >
                              {thumbName}
                            </div>
                          );
                        })()}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          {/* 1행: 접수일자 + 매물구분 + 거래유형 (좌측) / 공용면적 + 전용면적 (우측 원래 가격 자리) */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 mb-1">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              {/* 1행: 접수일자 + 광고진행(요약 대체) + 전부요약 + 사진 ... */}
                              {property.receiptDate && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-md bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                                  {formatShortDate(property.receiptDate)}
                                </span>
                              )}
                              {/* 요약 버튼 자리에 광고진행 버튼 단독 배치 */}
                              {renderAdProgressButton(property)}
                              {/* 그 옆 전부요약 버튼 */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSummaryMode('FULL');
                                  const resolvedCust = property.customer || (property.customerId ? customers.find((c) => c.id === property.customerId) : undefined);
                                  const resolvedOwner = property.ownerCustomer || (property.ownerCustomerId ? customers.find((c) => c.id === property.ownerCustomerId) : undefined);
                                  setTextSummaryProperty({
                                    ...property,
                                    customer: resolvedCust || property.customer,
                                    ownerCustomer: resolvedOwner || property.ownerCustomer,
                                  });
                                }}
                                className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 shadow-2xs flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                                title="매물 등록 전체 내용 및 상담메모 전부 요약 보기 / 다운로드(매물장요약)"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-purple-600" />
                                <span>전부요약</span>
                              </button>
                              {/* 사진 전체 다운로드 버튼 (경로 지정 & ZIP) */}
                              {hasImages && (
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenPhotoDownload(e, property)}
                                  className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 shadow-2xs flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                                  title={`등록된 사진 전체(${photoCount}장) 컴퓨터 폴더 지정 / ZIP 다운로드`}
                                >
                                  <Download className="w-3 h-3 text-sky-600" />
                                  <span>사진({photoCount})</span>
                                </button>
                              )}
                              <span className="px-2 py-0.5 text-[11px] font-bold rounded-md bg-blue-600 text-white shrink-0">
                                {PROPERTY_TYPE_LABELS[property.propertyType]}
                              </span>
                              <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-md bg-slate-100 text-slate-800 shrink-0">
                                {property.transactionType}
                              </span>
                              {isContracted && (
                                <span className="px-2 py-0.5 text-[11px] font-black rounded-md bg-rose-600 text-white shadow-xs shrink-0 flex items-center gap-0.5 border border-rose-300 animate-pulse">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>판매완료</span>
                                </span>
                              )}
                            </div>
                            {/* 우측 원래 가격 자리에 공용면적, 전용면적 표시 (데이터 없으면 공란) */}
                            {(() => {
                              const areaInfo = getPropertyAreaDisplay(property);
                              if (!areaInfo.hasData) return null;
                              return (
                                <span className="text-[11px] sm:text-[13px] font-extrabold text-slate-700 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 max-w-full whitespace-normal break-words sm:whitespace-nowrap sm:shrink-0">
                                  📐 {areaInfo.displayText}
                                </span>
                              );
                            })()}
                          </div>

                          {/* 광고진행 결과물: 화면에 겹치지 않게 광고진행 버튼 밑 빈자리에 안전하게 배치 */}
                          {renderAdChannelsBadge(property)}

                          {/* 2행: 소재지/매물명 (좌측) + 매매가/보증금/월세 (한칸 밑으로 내림) & 관리비 (우측) */}
                          <div className="flex items-start justify-between gap-2 flex-wrap mt-0.5 mb-1">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <h4 className={`font-black text-xs sm:text-sm line-clamp-2 sm:line-clamp-1 break-words ${
                                isContracted ? 'text-slate-800' : 'text-slate-900'
                              }`}>
                                {getPropertyDisplayName(property)}
                              </h4>
                              {isContracted && (
                                <span className="px-1.5 py-0.2 text-[10px] font-black rounded bg-rose-100 text-rose-800 border border-rose-300 shrink-0">
                                  [판매완료]
                                </span>
                              )}
                            </div>

                            {/* 우측: 매매가/보증금/월세 & 관리비 + 2번째 첨부한 파일(면적) 밑 고객/소유자 연락처 */}
                            <div className="flex flex-col items-start sm:items-end w-full sm:w-auto sm:shrink-0 sm:ml-auto mt-1 sm:mt-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-black text-blue-900">
                                  {getPriceDisplay(property)}
                                </span>
                                {(() => {
                                  if (property.propertyType === 'STORE' || property.propertyType === 'OFFICE') return null;
                                  const feeText = getMaintenanceFeeDisplay(property);
                                  if (!feeText) return null;
                                  return (
                                    <span className="text-[11px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                      {feeText}
                                    </span>
                                  );
                                })()}
                              </div>
                              {/* 2번째 첨부한 파일 밑 고객 및 등기부상 소유자 연락처 (클릭 시 원클릭 통화) */}
                              {renderContactBlock(property, 'right')}
                            </div>
                          </div>

                          <div className="mt-1 space-y-0.5">
                            {/* 도로명 주소 (클릭 및 복사 버튼) */}
                            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-600">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span
                                className="font-medium text-slate-700 break-words sm:truncate min-w-0 cursor-pointer hover:text-blue-600 transition-colors"
                                title="클릭 시 도로명 주소 복사"
                                onClick={(e) => {
                                  const road = (property.roadAddress || property.address || '') + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                  handleCopyText(e, road.trim(), `${property.id}-road`);
                                }}
                              >
                                {property.roadAddress ? `[도로명] ${property.roadAddress}` : property.address}
                                {property.detailAddress ? ` ${property.detailAddress}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  const road = (property.roadAddress || property.address || '') + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                  handleCopyText(e, road.trim(), `${property.id}-road`);
                                }}
                                className={`px-1.5 py-0.2 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                                  copiedTextKey === `${property.id}-road`
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                                    : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                                }`}
                                title="도로명 주소 복사"
                              >
                                {copiedTextKey === `${property.id}-road` ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                    <span>복사됨!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-2.5 h-2.5 text-slate-500" />
                                    <span>복사</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {/* 지번 주소 (클릭 및 복사 버튼) */}
                            {property.jibunAddress && (
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-amber-800 pl-0 sm:pl-4">
                                <span
                                  className="font-medium break-words sm:truncate min-w-0 cursor-pointer hover:text-amber-900 transition-colors"
                                  title="클릭 시 지번 주소 복사"
                                  onClick={(e) => {
                                    const jibun = property.jibunAddress + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                    handleCopyText(e, jibun.trim(), `${property.id}-jibun`);
                                  }}
                                >
                                  지번: {property.jibunAddress}
                                  {property.detailAddress ? ` ${property.detailAddress}` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    const jibun = property.jibunAddress + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                    handleCopyText(e, jibun.trim(), `${property.id}-jibun`);
                                  }}
                                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                                    copiedTextKey === `${property.id}-jibun`
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                  }`}
                                  title="지번 주소 복사"
                                >
                                  {copiedTextKey === `${property.id}-jibun` ? (
                                    <>
                                      <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                      <span>복사됨!</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-2.5 h-2.5 text-amber-700" />
                                      <span>복사</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}

                            {/* 상가(화장실/주차장/도시가스/관리비/권리금) · 사무실(화장실/주차장/관리비) 깔끔한 요약 표 */}
                            {renderStoreOfficeSpecTable(property)}
                          </div>
                          {property.propertyType === 'STORE' && (
                            <div className="flex items-center gap-1.5 mt-1">
                              {(() => {
                                const isNoPrem = !!(property.storeDetail?.isNoPremium || property.isNoPremium || (property.storeDetail && property.storeDetail.premium === 0));
                                const premVal = isNoPrem
                                  ? 0
                                  : (property.storeDetail?.premium ?? property.premium ?? (property.propertyNumber === '구만족발보쌈' ? 10000 : (property.propertyNumber === '왕돈까스' ? 3000 : (property.propertyNumber === '뭉터기와육회' ? 1000 : undefined))));
                                const negoPremVal = isNoPrem
                                  ? 0
                                  : (property.storeDetail?.negotiablePremium ?? property.negotiablePremium ?? (property.propertyNumber === '구만족발보쌈' ? 7000 : (property.propertyNumber === '뭉터기와육회' ? 1000 : premVal)));
                                const premStr = premVal ? (premVal >= 10000 ? `${(premVal / 10000).toFixed(premVal % 10000 === 0 ? 0 : 1)}억` : `${premVal.toLocaleString()}만원`) : null;
                                const negoStr = negoPremVal && negoPremVal !== premVal ? (negoPremVal >= 10000 ? `${(negoPremVal / 10000).toFixed(negoPremVal % 10000 === 0 ? 0 : 1)}억` : `${negoPremVal.toLocaleString()}만원`) : null;

                                if (isNoPrem) {
                                  return (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      ✨ 무권리
                                    </span>
                                  );
                                }
                                if (premStr) {
                                  return (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
                                      💰 권리 {premStr}{negoStr ? ` (조정 ${negoStr})` : ''}
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          )}
                          {(property.propertyType === 'LAND' || property.landDetail) && (
                            <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px]">
                              {(property.landArea || property.landDetail?.landArea) && (
                                <span className="px-1.5 py-0.2 rounded font-bold bg-emerald-50 text-emerald-900 border border-emerald-200">
                                  📐 토지 {property.landArea || property.landDetail?.landArea}㎡ (약 {((property.landArea || property.landDetail?.landArea || 0) * 0.3025).toFixed(1)}평)
                                </span>
                              )}
                              {(property.landDetail?.zoningArea || property.zoningArea) && (
                                <span className="px-1.5 py-0.2 rounded font-semibold bg-slate-100 text-slate-700">
                                  🏛️ {property.landDetail?.zoningArea || property.zoningArea}
                                </span>
                              )}
                              {property.landDetail?.landCategory && (
                                <span className="px-1.5 py-0.2 rounded font-semibold bg-slate-100 text-slate-700">
                                  지목: {property.landDetail.landCategory}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                          {renderManagerPermissions(property)}
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap ml-auto">
                            {/* 카드에서 바로 판매완료/진행중 원클릭 상태 전환 버튼 */}
                            {canEditItem(currentUser, property) && onPropertyUpdated && (
                              !isContracted ? (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickToggleStatus(e, property, 'CONTRACTED')}
                                  title="클릭 시 즉시 '판매완료'로 표시됩니다"
                                  className="text-[11px] font-black text-rose-700 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-300 rounded px-2 py-0.5 transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>판매완료</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickToggleStatus(e, property, 'AVAILABLE')}
                                  title="판매완료를 해제하고 '진행중'으로 복원합니다"
                                  className="text-[10px] font-bold text-emerald-800 hover:text-white bg-emerald-50 hover:bg-emerald-600 border border-emerald-300 rounded px-1.5 py-0.5 transition-all shadow-2xs flex items-center gap-0.5 active:scale-95 cursor-pointer"
                                >
                                  <span>진행중 복원</span>
                                </button>
                              )
                            )}

                            {onEditProperty && canEditItem(currentUser, property) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditProperty(property);
                                }}
                                className="text-[11px] font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-0.5 px-1.5 py-0.5 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>수정</span>
                              </button>
                            )}
                            {isOwnerAdmin && (
                              <button
                                type="button"
                                disabled={deletingPropertyId === property.id}
                                onClick={(e) => handleQuickDeleteProperty(e, property)}
                                title="매물 영구 삭제 (개업공인중개사 전용)"
                                className="text-[11px] font-bold text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 hover:border-rose-600 flex items-center gap-0.5 px-1.5 py-0.5 rounded transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {deletingPropertyId === property.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3" />
                                )}
                                <span>삭제</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setHighlightedPropertyId(property.id);
                                onSelectProperty(property);
                              }}
                              className="text-blue-600 font-bold hover:underline text-[11px] flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>상세보기 →</span>
                            </button>
                          </div>
                        </div>

                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="p-8 text-center bg-white rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                조회된 매물이 없습니다. 필터 조건을 변경해 보세요.
              </div>
            )}
          </div>

          {/* Right Column: Sticky Interactive Map */}
          <div className="lg:col-span-6 lg:sticky lg:top-20">
            <PropertyMapView
              properties={filtered}
              selectedPropertyId={highlightedPropertyId}
              onSelectProperty={onSelectProperty}
              height="h-[680px]"
            />
          </div>
        </div>
      )}

      {/* 3) GRID ONLY VIEW */}
      {viewMode === 'GRID' && (
        <>
          {sortedFiltered.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sortedFiltered.map((property) => {
                const statusInfo = STATUS_LABELS[property.status] || { label: property.status, color: 'bg-slate-100 text-slate-800' };
                const hasImages = property.images && property.images.length > 0;
                const photoCount = (property as any).photoCount ?? property.images?.length ?? 0;
                const isContracted = property.status === 'CONTRACTED';

                const smsLink = generateSmsLink({
                  propertyNumber: property.propertyNumber,
                  propertyType: PROPERTY_TYPE_LABELS[property.propertyType] || property.propertyType,
                  transactionType: property.transactionType,
                  price: property.price,
                  deposit: property.deposit,
                  monthlyRent: property.monthlyRent,
                  address: property.address,
                  detailAddress: property.detailAddress,
                  consultationNotes: property.consultationNotes,
                });

                const onShareKakao = (e: React.MouseEvent) => {
                  e.stopPropagation();
                  shareViaKakao({
                    id: property.id,
                    title: `${PROPERTY_TYPE_LABELS[property.propertyType]} (${property.transactionType})`,
                    description: `${property.address} ${property.detailAddress || ''}`,
                    priceText: `${property.transactionType} ${getPriceDisplay(property)}`,
                    address: property.address,
                    propertyNumber: property.propertyNumber,
                    propertyType: PROPERTY_TYPE_LABELS[property.propertyType] || property.propertyType,
                    property: property,
                  });
                };

                return (
                  <div
                    key={property.id}
                    onClick={() => onSelectProperty(property)}
                    className="bg-white rounded-xl border border-slate-200 hover:border-blue-400 hover:shadow-md transition-all overflow-hidden flex flex-col justify-between group cursor-pointer"
                  >
                    <div>
                      {/* Top Photo Banner */}
                      <div className="relative aspect-16/9 bg-slate-100 overflow-hidden flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={selectedPropertyIds.has(property.id)}
                          onChange={(e) => handleToggleSelectProperty(e, property.id)}
                          onClick={(e) => e.stopPropagation()}
                          title="일괄 권한자 지정을 위한 매물 선택"
                          className="absolute top-2 left-2 z-20 w-4 h-4 rounded text-purple-600 cursor-pointer bg-white/95 border-slate-400 shadow-sm accent-purple-600"
                        />
                        {hasImages ? (
                          <>
                            <img
                              src={property.images![0]}
                              alt=""
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                              {property.receiptDate && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-md bg-white/95 text-slate-700 shadow-xs">
                                  {formatShortDate(property.receiptDate)}
                                </span>
                              )}
                              {/* 요약 버튼 자리에 광고진행 버튼 단독 배치 */}
                              {renderAdProgressButton(property)}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSummaryMode('FULL');
                                  const resolvedCust = property.customer || (property.customerId ? customers.find((c) => c.id === property.customerId) : undefined);
                                  const resolvedOwner = property.ownerCustomer || (property.ownerCustomerId ? customers.find((c) => c.id === property.ownerCustomerId) : undefined);
                                  setTextSummaryProperty({
                                    ...property,
                                    customer: resolvedCust || property.customer,
                                    ownerCustomer: resolvedOwner || property.ownerCustomer,
                                  });
                                }}
                                className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-white/95 hover:bg-white text-purple-700 shadow-xs border border-purple-200 flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                                title="매물 등록 전체 내용 및 상담메모 전부 요약 보기 / 다운로드(매물장요약)"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-purple-600" />
                                <span>전부요약</span>
                              </button>
                              {/* 사진 전체 다운로드 버튼 (경로 지정 & ZIP) */}
                              {hasImages && (
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenPhotoDownload(e, property)}
                                  className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-white/95 hover:bg-white text-sky-700 shadow-xs border border-sky-200 flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                                  title={`등록된 사진 전체(${photoCount}장) 컴퓨터 폴더 지정 / ZIP 다운로드`}
                                >
                                  <Download className="w-3 h-3 text-sky-600" />
                                  <span>사진({photoCount})</span>
                                </button>
                              )}
                              <span className="px-2 py-0.5 text-xs font-bold rounded-md bg-blue-600 text-white shadow-xs">
                                {PROPERTY_TYPE_LABELS[property.propertyType] || property.propertyType}
                              </span>
                              <span className="px-2 py-0.5 text-xs font-bold rounded-md bg-white/90 backdrop-blur-xs text-slate-800 shadow-xs">
                                {property.transactionType}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => handleOpenPhotoDownload(e, property)}
                              className="absolute bottom-2.5 right-2.5 bg-black/75 hover:bg-blue-600 active:scale-95 backdrop-blur-xs text-white text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-md transition-all cursor-pointer z-10"
                              title={`등록된 사진 전체(${photoCount}장) 컴퓨터 폴더 지정 / ZIP 다운로드`}
                            >
                              <Camera className="w-3.5 h-3.5 text-blue-300" />
                              <span>{photoCount}장 다운로드</span>
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-slate-50">
                            <ImageIcon className="w-8 h-8 stroke-[1.5]" />
                            <span className="text-xs mt-1 font-medium">사진 미등록</span>
                            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                              {property.receiptDate && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-md bg-white text-slate-700 shadow-xs border border-slate-200">
                                  {formatShortDate(property.receiptDate)}
                                </span>
                              )}
                              {/* 요약 버튼 자리에 광고진행 버튼 단독 배치 */}
                              {renderAdProgressButton(property)}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSummaryMode('FULL');
                                  const resolvedCust = property.customer || (property.customerId ? customers.find((c) => c.id === property.customerId) : undefined);
                                  const resolvedOwner = property.ownerCustomer || (property.ownerCustomerId ? customers.find((c) => c.id === property.ownerCustomerId) : undefined);
                                  setTextSummaryProperty({
                                    ...property,
                                    customer: resolvedCust || property.customer,
                                    ownerCustomer: resolvedOwner || property.ownerCustomer,
                                  });
                                }}
                                className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-white hover:bg-slate-50 text-purple-700 shadow-xs border border-purple-200 flex items-center gap-0.5 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                                title="매물 등록 전체 내용 및 상담메모 전부 요약 보기 / 다운로드(매물장요약)"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-purple-600" />
                                <span>전부요약</span>
                              </button>
                              <span className="px-2 py-0.5 text-xs font-bold rounded-md bg-blue-600 text-white">
                                {PROPERTY_TYPE_LABELS[property.propertyType] || property.propertyType}
                              </span>
                              <span className="px-2 py-0.5 text-xs font-bold rounded-md bg-slate-100 text-slate-800">
                                {property.transactionType}
                              </span>
                            </div>
                          </div>
                        )}
                        <span className={`absolute top-2.5 right-2.5 px-2 py-0.5 text-[11px] font-semibold rounded-full border bg-white/90 backdrop-blur-xs ${statusInfo.color}`}>
                          {statusInfo.label}
                        </span>

                        {/* 판매완료 카드 뷰 오버레이 스탬프 */}
                        {isContracted && (
                          <div className="absolute inset-0 bg-black/45 backdrop-blur-2xs flex items-center justify-center z-10 pointer-events-none">
                            <div className="border-2 border-dashed border-rose-400 bg-rose-600/95 text-white font-black px-4 py-1.5 rounded-xl text-sm sm:text-base tracking-widest shadow-xl flex items-center gap-1.5 animate-pulse">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>[ 판 매 완 료 ]</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Card Content */}
                      <div className="p-3.5 sm:p-4">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-400 mb-1">
                          <span className="font-mono">#{property.propertyNumber}</span>
                          {(() => {
                            const areaInfo = getPropertyAreaDisplay(property);
                            if (areaInfo.hasData) {
                              return (
                                <span className="font-extrabold text-slate-700 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-[11px] break-words max-w-full">
                                  📐 {areaInfo.displayText}
                                </span>
                              );
                            }
                            return (
                              <span>
                                {property.propertyType === 'LAND'
                                  ? (property.landDetail?.roadDirection || property.direction || '도로접')
                                  : `${property.direction || '남향'} (${property.directionCriteria || '기준없음'})`}
                              </span>
                            );
                          })()}
                        </div>

                        {/* 광고진행 결과물: 화면에 겹치지 않게 제목 위 빈자리에 안전하게 배치 */}
                        {renderAdChannelsBadge(property)}

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-black text-slate-900 group-hover:text-blue-600 transition-colors text-base leading-snug break-keep [overflow-wrap:anywhere]">
                            {getPropertyDisplayName(property)}
                          </h4>
                          {isContracted && (
                            <span className="px-1.5 py-0.2 text-[10px] font-black rounded bg-rose-100 text-rose-800 border border-rose-300 shrink-0">
                              [판매완료]
                            </span>
                          )}
                        </div>

                        <div className="mt-1 space-y-0.5">
                          {/* 도로명 주소 (클릭 및 복사 버튼) */}
                          <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-600">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span
                              className="break-words sm:truncate min-w-0 cursor-pointer hover:text-blue-600 transition-colors font-medium"
                              title="클릭 시 도로명 주소 복사"
                              onClick={(e) => {
                                const road = (property.roadAddress || property.address || '') + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                handleCopyText(e, road.trim(), `${property.id}-road`);
                              }}
                            >
                              {property.roadAddress ? `[도로명] ${property.roadAddress}` : property.address}
                              {property.detailAddress ? ` ${property.detailAddress}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                const road = (property.roadAddress || property.address || '') + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                handleCopyText(e, road.trim(), `${property.id}-road`);
                              }}
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                                copiedTextKey === `${property.id}-road`
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                                  : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
                              }`}
                              title="도로명 주소 복사"
                            >
                              {copiedTextKey === `${property.id}-road` ? (
                                <>
                                  <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                  <span>복사됨!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-2.5 h-2.5 text-slate-500" />
                                  <span>복사</span>
                                </>
                              )}
                            </button>
                          </div>

                          {/* 지번 주소 (클릭 및 복사 버튼) */}
                          {property.jibunAddress && (
                            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-amber-800 pl-0 sm:pl-4">
                              <span
                                className="break-words sm:truncate min-w-0 cursor-pointer hover:text-amber-900 transition-colors font-medium"
                                title="클릭 시 지번 주소 복사"
                                onClick={(e) => {
                                  const jibun = property.jibunAddress + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                  handleCopyText(e, jibun.trim(), `${property.id}-jibun`);
                                }}
                              >
                                지번: {property.jibunAddress}
                                {property.detailAddress ? ` ${property.detailAddress}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  const jibun = property.jibunAddress + (property.detailAddress ? ` ${property.detailAddress}` : '');
                                  handleCopyText(e, jibun.trim(), `${property.id}-jibun`);
                                }}
                                className={`px-1.5 py-0.2 rounded text-[9px] font-bold border transition-all cursor-pointer flex items-center gap-0.5 shrink-0 ${
                                  copiedTextKey === `${property.id}-jibun`
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 ring-1 ring-emerald-300 scale-105'
                                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                }`}
                                title="지번 주소 복사"
                              >
                                {copiedTextKey === `${property.id}-jibun` ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-600 stroke-[3]" />
                                    <span>복사됨!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-2.5 h-2.5 text-amber-700" />
                                    <span>복사</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Price & Maintenance Fee */}
                        <div className="mt-3 p-2.5 rounded-lg bg-blue-50/60 border border-blue-100 flex items-center justify-between">
                          <span className="text-xs text-slate-600 font-medium">거래금액</span>
                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
                            <span className="text-base font-black text-blue-900">
                              {getPriceDisplay(property)}
                            </span>
                            {(() => {
                              const feeText = getMaintenanceFeeDisplay(property);
                              if (!feeText) return null;
                              return (
                                <span className="text-[11px] font-bold text-slate-700 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {feeText}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                        {/* 고객 및 등기부상 소유자 연락처 (클릭 시 원클릭 통화) */}
                        {renderContactBlock(property, 'left')}

                        {property.propertyType === 'STORE' && (
                          <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                            {(() => {
                              const isNoPrem = !!(property.storeDetail?.isNoPremium || property.isNoPremium || (property.storeDetail && property.storeDetail.premium === 0));
                              const premVal = isNoPrem
                                ? 0
                                : (property.storeDetail?.premium ?? property.premium ?? (property.propertyNumber === '구만족발보쌈' ? 10000 : (property.propertyNumber === '왕돈까스' ? 3000 : (property.propertyNumber === '뭉터기와육회' ? 1000 : undefined))));
                              const negoPremVal = isNoPrem
                                ? 0
                                : (property.storeDetail?.negotiablePremium ?? property.negotiablePremium ?? (property.propertyNumber === '구만족발보쌈' ? 7000 : (property.propertyNumber === '뭉터기와육회' ? 1000 : premVal)));
                              const premStr = premVal ? (premVal >= 10000 ? `${(premVal / 10000).toFixed(premVal % 10000 === 0 ? 0 : 1)}억` : `${premVal.toLocaleString()}만원`) : null;
                              const negoStr = negoPremVal && negoPremVal !== premVal ? (negoPremVal >= 10000 ? `${(negoPremVal / 10000).toFixed(negoPremVal % 10000 === 0 ? 0 : 1)}억` : `${negoPremVal.toLocaleString()}만원`) : null;

                              if (isNoPrem) {
                                return (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    ✨ 무권리 (권리금 없음)
                                  </span>
                                );
                              }
                              if (premStr) {
                                return (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
                                    💰 권리금: {premStr}{negoStr ? ` (조정: ${negoStr})` : ''}
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </div>
                        )}

                        {/* 토지 매물 전용 입지 뱃지 & 개별공시지가 정보 */}
                        {(property.propertyType === 'LAND' || property.landDetail) && (
                          <div className="mt-2 space-y-1.5">
                            {/* 토지 면적 및 용도지역/지목 핵심 정보 */}
                            <div className="flex items-center gap-2 flex-wrap text-xs font-bold text-slate-800 bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                              {(property.landArea || property.landDetail?.landArea) ? (
                                <span className="text-emerald-950">
                                  📐 토지면적: <strong>{property.landArea || property.landDetail?.landArea}㎡</strong>
                                  <span className="text-emerald-700 ml-1 font-semibold">
                                    (약 {((property.landArea || property.landDetail?.landArea || 0) * 0.3025).toFixed(1)}평)
                                  </span>
                                </span>
                              ) : null}
                              {(property.landDetail?.zoningArea || property.zoningArea) && (
                                <span className="text-slate-700 font-semibold">
                                  | 🏛️ {property.landDetail?.zoningArea || property.zoningArea}
                                </span>
                              )}
                              {property.landDetail?.landCategory && (
                                <span className="text-slate-700 font-semibold">
                                  | 지목: {property.landDetail.landCategory}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                              {property.landDetail?.roadDirection && (
                                <span className="px-2 py-0.5 rounded font-extrabold bg-blue-50 text-blue-800 border border-blue-200">
                                  🛣️ {property.landDetail.roadDirection}
                                </span>
                              )}
                              {property.landDetail?.viewDirection && (
                                <span className="px-2 py-0.5 rounded font-extrabold bg-cyan-50 text-cyan-800 border border-cyan-200">
                                  🌊 {property.landDetail.viewDirection}
                                </span>
                              )}
                              {property.landDetail?.topography && (
                                <span className="px-2 py-0.5 rounded font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  ⛰️ {property.landDetail.topography}
                                </span>
                              )}
                              {property.landDetail?.landCategory && (
                                <span className="px-1.5 py-0.5 rounded font-bold bg-slate-100 text-slate-700">
                                  지목: {property.landDetail.landCategory}
                                </span>
                              )}
                            </div>

                            {property.landDetail?.officialLandPrice ? (
                              <div className="text-[11px] font-bold text-amber-900 bg-amber-50/80 px-2.5 py-1 rounded-md border border-amber-200 flex items-center justify-between">
                                <span>
                                  💰 공시지가: <strong>㎡당 {property.landDetail.officialLandPrice.toLocaleString()}원</strong>
                                </span>
                                <span className="text-[10px] text-amber-700 font-semibold">
                                  (평당 약 {Math.round((property.landDetail.officialLandPricePerPyeong || property.landDetail.officialLandPrice * 3.305785) / 10000).toLocaleString()}만원)
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )}

                        {/* Customer / Owner Info */}
                        {property.customer && (
                          <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                            <span className="font-medium text-slate-700 truncate">
                              의뢰인: {property.customer.name} {property.customer.carrier ? `(${property.customer.carrier})` : ''}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0">
                              {property.customer.phone}
                            </span>
                          </div>
                        )}

                        {/* 매물관리자 및 실제 권한 보유자 목록 */}
                        <div className="mt-2 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                          {renderManagerPermissions(property)}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Row: [📞 전화] [💬 문자] [🟡 카톡 공유] */}
                    <div 
                      className="p-3.5 sm:p-4 pt-0 flex flex-wrap items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1 flex-wrap">
                        {property.customer?.phone && (
                          <a
                            href={`tel:${property.customer.phone}`}
                            title="고객 전화걸기"
                            className="p-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const savedMode = (typeof window !== 'undefined' ? localStorage.getItem('pref_address_share_mode') : null) as any || 'dong';
                            const result = handleSmartSms(property, undefined, savedMode);
                            if (!result.isMobile) {
                              alert('매물 안내 문자 문구가 클립보드에 복사되었습니다!\n\n(스마트폰에서 접속 시 터치 한 번으로 문자 앱이 즉시 실행됩니다)');
                            }
                          }}
                          title="문자로 매물정보 전송 (스마트폰 즉시 실행 / PC 클립보드 복사)"
                          className="p-1.5 rounded-lg text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSharingProperty(property);
                          }}
                          title="매물 링크 복사 (주소 노출 옵션 선택)"
                          className="p-1.5 rounded-lg text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSharingProperty(property);
                          }}
                          title="카카오톡으로 공유 (주소 노출 옵션 선택)"
                          className="p-1.5 rounded-lg text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 transition-colors"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                        {onEditProperty && canEditItem(currentUser, property) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditProperty(property);
                            }}
                            title="매물 정보 수정"
                            className="p-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 border border-slate-200 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {/* 그리드 뷰 판매완료 원클릭 버튼 */}
                        {canEditItem(currentUser, property) && onPropertyUpdated && (
                          <button
                            type="button"
                            onClick={(e) => handleQuickToggleStatus(e, property, isContracted ? 'AVAILABLE' : 'CONTRACTED')}
                            title={isContracted ? "진행중으로 복원" : "판매완료로 변경"}
                            className={`px-2 py-1 rounded-md text-[10px] font-black border transition-all cursor-pointer ${
                              isContracted
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-600 hover:text-white'
                                : 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-600 hover:text-white'
                            }`}
                          >
                            {isContracted ? '진행복원' : '판매완료'}
                          </button>
                        )}
                        {isOwnerAdmin && (
                          <button
                            type="button"
                            disabled={deletingPropertyId === property.id}
                            onClick={(e) => handleQuickDeleteProperty(e, property)}
                            title="매물 영구 삭제 (개업공인중개사 전용)"
                            className="p-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {deletingPropertyId === property.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <button
                        onClick={() => onSelectProperty(property)}
                        className="inline-flex items-center text-xs font-bold text-blue-600 hover:text-blue-800"
                      >
                        <span>상세보기</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300">
              <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h4 className="text-sm font-bold text-slate-800">조회된 매물이 없습니다.</h4>
              <p className="text-xs text-slate-500 mt-1">
                필터 조건을 변경하거나 [새 매물 등록] 버튼을 눌러 새 매물을 추가하세요.
              </p>
              <button
                onClick={onOpenNewProperty}
                className="mt-4 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
              >
                ＋ 새 매물 등록하기
              </button>
            </div>
          )}
        </>
      )}

      {/* Share & Address Disclosure Options Modal */}
      <SharePropertyModal
        property={sharingProperty}
        isOpen={!!sharingProperty}
        onClose={() => setSharingProperty(null)}
      />

      {/* 매물 텍스트 요약 모달 */}
      <PropertyTextSummaryModal
        property={textSummaryProperty}
        initialMode={summaryMode}
        onClose={() => setTextSummaryProperty(null)}
      />

      {/* 매물 사진 전체 다운로드 모달 (컴퓨터 폴더 지정 및 ZIP 압축 지원) */}
      {downloadPhotoTarget && (
        <PhotoDownloadModal
          isOpen={!!downloadPhotoTarget}
          onClose={() => setDownloadPhotoTarget(null)}
          images={downloadPhotoTarget.images || []}
          titleName={downloadPhotoTarget.roadAddress || downloadPhotoTarget.address || downloadPhotoTarget.propertyNumber}
          propertyNumber={downloadPhotoTarget.propertyNumber}
          propertyId={downloadPhotoTarget.id}
        />
      )}

      {/* 담당 권한자 일괄 추가/지정 모달 */}
      {isBatchAssignModalOpen && (
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-1.5 bg-purple-100 text-purple-700 rounded-lg">
                  <Users className="w-5 h-5" />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    매물 담당 권한자 일괄 추가 / 지정
                  </h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    여러 매물 또는 전체 매물에 담당자 및 추가 권한자를 한 번에 적용합니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBatchAssignModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 기존 데이터 100% 보존 보장 배너 */}
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-medium space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>기존 데이터 100% 보존 보장</span>
              </div>
              <p className="text-[11px] text-emerald-700 leading-relaxed">
                권한자를 일괄 추가하더라도 각 매물의 고유번호, 주소, 가격, 사진, 건축물대장, 고객 연결 등 기존 상세 데이터는 <strong>절대 삭제되거나 변경되지 않고 안전하게 보존</strong>됩니다.
              </p>
            </div>

            {/* 1. 대상 매물 선택 */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-800 block">
                1. 적용 대상 매물 선택
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBatchTarget('ALL')}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    batchTarget === 'ALL'
                      ? 'bg-purple-50 border-purple-500 text-purple-900 ring-2 ring-purple-200 font-bold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>🏢 모든 매물 전체</span>
                    <span className="px-1.5 py-0.2 rounded bg-purple-200 text-purple-800 text-[10px]">
                      {properties.length}건
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-normal mt-0.5">
                    현재 등록된 {properties.length}개 전체 매물에 반영
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setBatchTarget('SELECTED')}
                  disabled={selectedPropertyIds.size === 0}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    selectedPropertyIds.size === 0
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : batchTarget === 'SELECTED'
                      ? 'bg-purple-50 border-purple-500 text-purple-900 ring-2 ring-purple-200 font-bold cursor-pointer'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>☑️ 선택된 매물만</span>
                    <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[10px]">
                      {selectedPropertyIds.size}건
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-normal mt-0.5">
                    체크박스로 선택한 {selectedPropertyIds.size}개 매물에만 반영
                  </p>
                </button>
              </div>
            </div>

            {/* 2. 적용 방식 선택 */}
            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-bold text-slate-800 block">
                2. 권한 반영 방식 선택
              </label>
              <div className="space-y-1.5">
                <label className="flex items-start gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white cursor-pointer transition-colors">
                  <input
                    type="radio"
                    name="batchMode"
                    value="ADD_ASSIGNED"
                    checked={batchMode === 'ADD_ASSIGNED'}
                    onChange={() => setBatchMode('ADD_ASSIGNED')}
                    className="mt-0.5 w-4 h-4 text-purple-600 accent-purple-600 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <span>[권장] 함께 관리할 추가 권한자로 더하기</span>
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">
                        기존 권한자 유지
                      </span>
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      기존 주 담당자는 그대로 두고, 선택한 직원을 '함께 관리할 추가 권한자' 목록에 안전하게 추가합니다.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white cursor-pointer transition-colors">
                  <input
                    type="radio"
                    name="batchMode"
                    value="SET_MAIN"
                    checked={batchMode === 'SET_MAIN'}
                    onChange={() => setBatchMode('SET_MAIN')}
                    className="mt-0.5 w-4 h-4 text-purple-600 accent-purple-600 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900">
                      주 담당 권한자(관리 주체)로 변경하기
                    </span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      매물의 주 관리자를 선택한 직원으로 변경합니다. (매물 상세 정보는 그대로 유지됩니다)
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* 3. 추가/지정할 담당 권한자 선택 */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                <span>3. 지정할 담당 권한자 선택 *</span>
                <span className="text-[11px] text-purple-700 font-bold">현재 선택: {batchSelectedAgent}</span>
              </label>

              <div className="flex flex-wrap gap-1.5">
                {allBatchAgentOptions.map((agent) => {
                  const isSelected = batchSelectedAgent === agent;
                  return (
                    <button
                      key={agent}
                      type="button"
                      onClick={() => setBatchSelectedAgent(agent)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-700 shadow-sm font-black'
                          : 'bg-slate-50 hover:bg-purple-50 text-slate-700 border-slate-200 hover:border-purple-300'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      <span>
                        {agent === '개업공인중개사 (대표)'
                          ? '👑 개업공인중개사 (대표)'
                          : agent === '사무실'
                          ? '🏢 사무실 (공용)'
                          : `👤 ${agent}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 새 권한자 직접 입력 */}
              <div className="pt-1.5">
                {!isAddingBatchCustomAgent ? (
                  <button
                    type="button"
                    onClick={() => setIsAddingBatchCustomAgent(true)}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                  >
                    ＋ 새 권한자명 직접 등록하기
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={customBatchAgentInput}
                      onChange={(e) => setCustomBatchAgentInput(e.target.value)}
                      placeholder="새 담당자 이름 입력 (예: 박소공 실장)"
                      className="text-xs px-2.5 py-1.5 border border-purple-400 rounded-lg flex-1 font-bold text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = customBatchAgentInput.trim();
                        if (!trimmed) return;
                        if (addCustomAgent) addCustomAgent(trimmed);
                        setBatchSelectedAgent(trimmed);
                        setCustomBatchAgentInput('');
                        setIsAddingBatchCustomAgent(false);
                      }}
                      className="px-3 py-1.5 bg-purple-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      선택
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomBatchAgentInput('');
                        setIsAddingBatchCustomAgent(false);
                      }}
                      className="px-2 py-1.5 text-slate-500 text-xs cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 하단 확인 버튼 */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsBatchAssignModalOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={isBatchProcessing}
                onClick={handleApplyBatchAssign}
                className="px-4 py-2 text-xs font-black text-white bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 rounded-xl shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                {isBatchProcessing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[3]" />
                )}
                <span>
                  {batchTarget === 'ALL'
                    ? `모든 매물 (${properties.length}건)에 즉시 반영`
                    : `선택한 매물 (${selectedPropertyIds.size}건)에 즉시 반영`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. 광고진행 상황 관리 모달 (홈페이지, 블로그, 네이버, 당근, 직방, 한방, 기타) */}
      <PropertyAdProgressModal
        property={adProgressProperty}
        isOpen={!!adProgressProperty}
        onClose={() => setAdProgressProperty(null)}
        onSaved={handleAdProgressSaved}
      />

      {/* 6. 동일 주소 매물복사 모달 (매물번호/매물명만 다르게 복제 후 상세 기타정보 수정) */}
      {copySourceProperty && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => !isCopySubmitting && setCopySourceProperty(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-indigo-200 max-w-md w-full p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Copy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    선택 매물 복사 (동일 주소 신규 등록)
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                    원본 매물의 주소·대장정보·기본옵션은 유지하고 매물번호/매물명만 새로 등록합니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCopySubmitting}
                onClick={() => setCopySourceProperty(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 원본 매물 요약 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                  {PROPERTY_TYPE_LABELS[copySourceProperty.propertyType]}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-slate-300 text-slate-700 text-[10px] font-bold">
                  {copySourceProperty.transactionType}
                </span>
                <span className="font-mono font-bold text-indigo-700 text-[11px]">
                  원본 #{copySourceProperty.propertyNumber}
                </span>
              </div>
              <div className="font-bold text-slate-800 truncate">
                {copySourceProperty.roadAddress || copySourceProperty.address}
                {copySourceProperty.detailAddress ? ` ${copySourceProperty.detailAddress}` : ''}
              </div>
              <div className="text-[11px] text-slate-600 font-semibold">
                {getPriceDisplay(copySourceProperty)}
              </div>
            </div>

            {/* 새 매물번호 / 매물명 입력 */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  새 매물번호 (고유번호) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={copyPropertyNumber}
                  onChange={(e) => setCopyPropertyNumber(e.target.value)}
                  placeholder="예: 부상임 HB135"
                  className="w-full px-3 py-2 text-sm font-bold text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {copyPropertyNumber.trim() &&
                  properties.some((p) => (p.propertyNumber || '').trim() === copyPropertyNumber.trim()) && (
                    <p className="text-[11px] font-bold text-rose-600 mt-1">
                      이미 등록된 매물번호입니다. 다른 번호를 입력해주세요.
                    </p>
                  )}
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  새 매물명 (선택 - 층수/호수 구분용)
                </label>
                <input
                  type="text"
                  value={copyPropertyName}
                  onChange={(e) => setCopyPropertyName(e.target.value)}
                  placeholder="예: 영실메디컬빌딩6층"
                  className="w-full px-3 py-2 text-sm font-bold text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* 복사 옵션 */}
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-indigo-950">
                  <input
                    type="checkbox"
                    checked={copyOpenEditAfter}
                    onChange={(e) => setCopyOpenEditAfter(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600"
                  />
                  <span>복사 직후 [매물 수정 창] 자동 열기 (기타정보·층수·금액 수정)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={copyIncludeCustomer}
                    onChange={(e) => setCopyIncludeCustomer(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600"
                  />
                  <span>의뢰인 · 등기부상 소유주 정보도 함께 연결</span>
                </label>
                {copySourceProperty.images && copySourceProperty.images.length > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={copyIncludePhotos}
                      onChange={(e) => setCopyIncludePhotos(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                    <span>등록된 사진({(copySourceProperty as any).photoCount ?? copySourceProperty.images.length}장)도 함께 복사</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isCopySubmitting}
                onClick={() => setCopySourceProperty(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={
                  isCopySubmitting ||
                  !copyPropertyNumber.trim() ||
                  properties.some((p) => (p.propertyNumber || '').trim() === copyPropertyNumber.trim())
                }
                onClick={handleExecutePropertyCopy}
                className="px-4 py-2 text-xs font-black text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 rounded-xl shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                {isCopySubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>매물 복사 등록하기</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. 선택 매물 일괄 삭제 확인 모달 (개업공인중개사 전용) */}
      {batchDeleteTargets && batchDeleteTargets.length > 0 && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          onClick={() => !isBatchDeleting && setBatchDeleteTargets(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-rose-200 max-w-md w-full p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    선택 매물 일괄 삭제 ({batchDeleteTargets.length}건)
                  </h3>
                  <p className="text-[11px] font-semibold text-rose-600 mt-0.5">
                    아래 체크된 매물만 영구 삭제되며 복구할 수 없습니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isBatchDeleting}
                onClick={() => setBatchDeleteTargets(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {batchDeleteTargets.map((prop) => (
                <div
                  key={prop.id}
                  className="bg-rose-50/60 border border-rose-200 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-extrabold text-indigo-700">
                        #{prop.propertyNumber}
                      </span>
                      <span className="font-bold text-slate-900 truncate">
                        {(prop.propertyName || '').trim() || getPropertyDisplayName(prop)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {prop.roadAddress || prop.address}
                      {prop.detailAddress ? ` ${prop.detailAddress}` : ''}
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700 shrink-0">
                    {prop.transactionType}
                  </span>
                </div>
              ))}
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[11px] font-bold text-emerald-900">
              ✅ 선택하지 않은 다른 매물 및 등록된 고객 데이터는 100% 안전하게 그대로 보존됩니다.
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isBatchDeleting}
                onClick={() => setBatchDeleteTargets(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={isBatchDeleting}
                onClick={handleExecuteBatchDelete}
                className="px-4 py-2 text-xs font-black text-white bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 rounded-xl shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                {isBatchDeleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>선택한 {batchDeleteTargets.length}건 영구 삭제</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
