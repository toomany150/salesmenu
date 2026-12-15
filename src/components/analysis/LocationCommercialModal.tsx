'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Search,
  MapPin,
  Train,
  GraduationCap,
  HeartPulse,
  Store,
  Building2,
  TrendingUp,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  Download,
  Loader2,
  Compass,
  BarChart3,
  MessageSquare,
  FileText,
  Car,
  Landmark,
  ShoppingBag,
} from 'lucide-react';
import { openDaumPostcode } from '@/lib/address';
import type { LocationCommercialAnalysisResult } from '@/app/api/public-data/location-commercial/route';

interface LocationCommercialModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAddress?: string;
  initialJibunAddress?: string;
  propertyTitle?: string;
  propertyType?: string;
}

type AnalysisTab = 'OVERVIEW' | 'LOCATION' | 'COMMERCIAL' | 'COPY';

const LARGE_BAR_COLORS = [
  'bg-indigo-600',
  'bg-emerald-600',
  'bg-amber-500',
  'bg-sky-600',
  'bg-rose-500',
  'bg-violet-600',
  'bg-teal-600',
  'bg-orange-500',
  'bg-slate-600',
  'bg-cyan-600',
];

export const LocationCommercialModal: React.FC<LocationCommercialModalProps> = ({
  isOpen,
  onClose,
  initialAddress = '',
  initialJibunAddress = '',
  propertyTitle = '',
  propertyType = '',
}) => {
  const [addressInput, setAddressInput] = useState(initialAddress || initialJibunAddress || '');
  const [radius, setRadius] = useState<300 | 500 | 1000>(500);
  const [activeTab, setActiveTab] = useState<AnalysisTab>('OVERVIEW');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<LocationCommercialAnalysisResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<'kakao' | 'blog' | 'full' | null>(null);
  const [copyPreviewMode, setCopyPreviewMode] = useState<'kakao' | 'blog' | 'full'>('kakao');

  const runAnalysis = useCallback(
    async (targetAddr: string, targetRadius: 300 | 500 | 1000) => {
      const cleaned = targetAddr.trim();
      if (!cleaned) {
        setErrorMsg('분석할 주소(도로명 또는 지번)를 입력해주세요.');
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          address: cleaned,
          radius: String(targetRadius),
        });
        if (propertyType) params.set('propertyType', propertyType);
        if (propertyTitle) params.set('title', propertyTitle);

        const res = await fetch(`/api/public-data/location-commercial?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || '입지·상권 분석 중 오류가 발생했습니다.');
        }
        setResult(data as LocationCommercialAnalysisResult);
      } catch (err: any) {
        setErrorMsg(err.message || '입지·상권 데이터를 불러오지 못했습니다.');
      } finally {
        setLoading(false);
      }
    },
    [propertyTitle, propertyType]
  );

  // 모달이 열릴 때 초기 주소가 있으면 자동 분석 실행
  useEffect(() => {
    if (!isOpen) return;
    const init = (initialAddress || initialJibunAddress || '').trim();
    setAddressInput(init);
    setActiveTab('OVERVIEW');
    setErrorMsg(null);
    if (init) {
      setResult(null);
      runAnalysis(init, radius);
    } else {
      setResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialAddress, initialJibunAddress]);

  if (!isOpen) return null;

  const handleRadiusChange = (nextRadius: 300 | 500 | 1000) => {
    setRadius(nextRadius);
    const target = (addressInput || result?.queryAddress || '').trim();
    if (target) {
      runAnalysis(target, nextRadius);
    }
  };

  const handlePostcodeSearch = () => {
    openDaumPostcode((res) => {
      const nextAddr = res.roadAddress || res.jibunAddress;
      setAddressInput(nextAddr);
      runAnalysis(nextAddr, radius);
    });
  };

  const handleCopyText = async (text: string, key: 'kakao' | 'blog' | 'full') => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      alert('클립보드 복사에 실패했습니다.');
    }
  };

  const handleDownloadReport = () => {
    if (!result) return;
    const safeAddr = (result.propertyTitle || result.roadAddress || result.jibunAddress || '분석결과')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 40);
    const filename = `입지상권분석_${safeAddr}_${result.radius}m.txt`;
    const blob = new Blob(['\uFEFF' + result.summaries.fullReportText], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const gradeBadgeStyle = (grade: string) => {
    if (grade === 'S' || grade === 'A+') return 'bg-emerald-500 text-white border-emerald-300';
    if (grade === 'A' || grade === 'B+') return 'bg-blue-600 text-white border-blue-300';
    return 'bg-amber-500 text-white border-amber-300';
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[93vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* 상단 헤더 */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-500/25 border border-indigo-400/40 shrink-0">
              <Compass className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2 flex-wrap">
                <span>AI 실시간 입지분석 · 상권분석 리포트</span>
                {propertyTitle && (
                  <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-500/25 text-emerald-200 border border-emerald-400/40 rounded-md truncate max-w-[220px]">
                    {propertyTitle}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                소상공인시장진흥공단(SEMAS) · 카카오 로컬 · 브이월드 실시간 공공데이터 통합 연동
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 주소 검색 & 반경 선택 컨트롤 바 */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAnalysis(addressInput, radius);
            }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <div className="relative flex-1">
              <MapPin className="w-4 h-4 text-indigo-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="도로명 주소, 지번 주소 또는 건물명 입력 (예: 부산 사상구 사상로 254)"
                className="w-full pl-9 pr-24 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-hidden font-semibold text-slate-900"
              />
              <button
                type="button"
                onClick={handlePostcodeSearch}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
              >
                주소 검색
              </button>
            </div>

            {/* 반경 선택 */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shrink-0">
              {([300, 500, 1000] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRadiusChange(r)}
                  className={`px-2.5 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer ${
                    radius === r
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {r === 1000 ? '1km' : `${r}m`}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={loading || !addressInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>실시간 분석 중...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>입지·상권 분석</span>
                </>
              )}
            </button>
          </form>

          {/* 빠른 예시 버튼 (독립 조회 시 편리) */}
          {!initialAddress && !initialJibunAddress && (
            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
              <span className="font-semibold text-slate-400">빠른 예시:</span>
              {[
                '부산 사상구 사상로 254',
                '부산 사상구 사상로 300',
                '부산 사상구 광장로 7',
                '부산 부산진구 중앙대로 680',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setAddressInput(sample);
                    runAnalysis(sample, radius);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 font-medium cursor-pointer transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 본문 스크롤 영역 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50/50">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading && !result && (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
              </div>
              <div>
                <p className="text-sm font-black text-slate-800">
                  실시간 입지·상권 데이터를 분석하고 있습니다...
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  지하철·학군·생활인프라(카카오) + 상가업소 분포(소상공인시장진흥공단) + 용도지역·공시지가(브이월드) 조회 중
                </p>
              </div>
            </div>
          )}

          {!loading && !result && !errorMsg && (
            <div className="py-14 flex flex-col items-center justify-center text-center gap-3 bg-white rounded-2xl border border-dashed border-slate-300 p-6">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BarChart3 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-black text-slate-900">
                  분석할 주소를 입력하고 [입지·상권 분석]을 눌러주세요
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  매물 등록 전 사전 검토나 고객 상담 브리핑용으로 전국 모든 주소를 실시간 분석할 수 있습니다.
                </p>
              </div>
            </div>
          )}

          {result && (
            <>
              {/* 1. 종합 스코어 & 상권 정체성 배너 */}
              <div className="rounded-2xl bg-white border-2 border-indigo-200/90 shadow-xs overflow-hidden">
                <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-sky-600 text-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 text-[11px] font-black rounded-full bg-white/20 border border-white/30">
                        반경 {result.radius === 1000 ? '1km' : `${result.radius}m`} 실시간 분석
                      </span>
                      <span className="px-2.5 py-0.5 text-[11px] font-black rounded-full bg-amber-400 text-slate-950">
                        {result.commercial.commercialType}
                      </span>
                      {result.commercial.majorZones.length > 0 && (
                        <span className="px-2.5 py-0.5 text-[11px] font-extrabold rounded-full bg-emerald-400/25 text-emerald-100 border border-emerald-300/40">
                          공식 주요상권: {result.commercial.majorZones[0].zoneName}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base sm:text-lg font-black tracking-tight truncate">
                      {result.roadAddress || result.jibunAddress}
                    </h4>
                    <p className="text-xs text-blue-100">
                      {result.jibunAddress && result.jibunAddress !== result.roadAddress
                        ? `지번: ${result.jibunAddress}`
                        : result.regionName}
                      {result.location.landContext.zoningArea
                        ? ` · 용도지역: ${result.location.landContext.zoningArea}`
                        : ''}
                    </p>
                  </div>

                  {/* 우측 종합 점수 뱃지 */}
                  <div className="flex items-center gap-3 bg-white/15 backdrop-blur-xs px-4 py-2.5 rounded-xl border border-white/25 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] font-semibold text-blue-100">입지·상권 종합점수</div>
                      <div className="text-2xl sm:text-3xl font-black leading-none mt-0.5">
                        {result.overallScore}
                        <span className="text-xs font-semibold text-blue-100 ml-0.5">/100</span>
                      </div>
                    </div>
                    <div
                      className={`w-12 h-12 rounded-xl border-2 flex items-center justify-center text-xl font-black shadow-md ${gradeBadgeStyle(
                        result.overallGrade
                      )}`}
                    >
                      {result.overallGrade}
                    </div>
                  </div>
                </div>

                {/* 4대 세부 점수 바 */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-white">
                  {[
                    { label: '교통 접근성', score: result.subScores.traffic, max: 25, color: 'bg-blue-600' },
                    { label: '학군 · 교육', score: result.subScores.education, max: 20, color: 'bg-emerald-600' },
                    { label: '생활 · 의료 인프라', score: result.subScores.infra, max: 30, color: 'bg-indigo-600' },
                    { label: '상권 · 배후수요', score: result.subScores.commercial, max: 25, color: 'bg-amber-500' },
                  ].map((item) => {
                    const pct = Math.round((item.score / item.max) * 100);
                    return (
                      <div key={item.label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-bold text-slate-700">{item.label}</span>
                          <span className="font-black text-slate-900">
                            {item.score}/{item.max}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${item.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. 탭 네비게이션 */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {[
                  { id: 'OVERVIEW' as const, label: '📊 종합 요약', icon: Sparkles },
                  { id: 'LOCATION' as const, label: '🗺️ 입지분석 상세', icon: MapPin },
                  { id: 'COMMERCIAL' as const, label: '🏪 상권분석 상세', icon: Store },
                  { id: 'COPY' as const, label: '📝 카톡·블로그 요약/다운로드', icon: FileText },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all whitespace-nowrap cursor-pointer border ${
                      activeTab === tab.id
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* ─────────── TAB 1: 종합 요약 ─────────── */}
              {activeTab === 'OVERVIEW' && (
                <div className="space-y-4">
                  {/* 핵심 수치 KPI 4종 */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 mb-1">
                        <Train className="w-3.5 h-3.5" />
                        <span>최인접 지하철역</span>
                      </div>
                      {result.location.nearestSubway ? (
                        <>
                          <div className="text-sm font-black text-slate-900 truncate">
                            {result.location.nearestSubway.name}
                          </div>
                          <div className="text-xs font-semibold text-blue-700 mt-0.5">
                            {result.location.nearestSubway.distance}m · 도보 {result.location.nearestSubway.walkMinutes}분
                          </div>
                        </>
                      ) : (
                        <div className="text-xs font-bold text-slate-500 mt-1">1.5km 내 역 없음</div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 mb-1">
                        <Store className="w-3.5 h-3.5" />
                        <span>반경 {result.radius}m 총 점포수</span>
                      </div>
                      <div className="text-lg font-black text-slate-900">
                        {result.commercial.totalStoreCount.toLocaleString()}
                        <span className="text-xs font-semibold text-slate-500 ml-0.5">개소</span>
                      </div>
                      <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 truncate">
                        {result.commercial.dataSource === 'SEMAS_AND_KAKAO'
                          ? '소상공인진흥공단 공식 집계'
                          : '카카오 로컬 기준 집계'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 mb-1">
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>학군 · 배후단지</span>
                      </div>
                      <div className="text-sm font-black text-slate-900">
                        초 {result.location.elementaryCount} · 중/고 {result.location.middleHighCount} · 학원 {result.location.academies.totalCount}
                      </div>
                      <div className="text-[11px] text-slate-600 font-semibold mt-0.5">
                        인근 아파트 단지 {result.location.apartments.length}개 탐색
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 mb-1">
                        <Landmark className="w-3.5 h-3.5" />
                        <span>용도지역 · 공시지가</span>
                      </div>
                      <div className="text-xs font-black text-slate-900 truncate">
                        {result.location.landContext.zoningArea || '정보 확인 필요'}
                      </div>
                      <div className="text-[11px] text-amber-800 font-semibold mt-1">
                        {result.location.landContext.officialPricePerPyeong
                          ? `평당 약 ${Math.round(
                              result.location.landContext.officialPricePerPyeong / 10000
                            ).toLocaleString()}만원`
                          : result.location.landContext.roadAccess || '브이월드 토지정보'}
                      </div>
                    </div>
                  </div>

                  {/* 좌/우 핵심 하이라이트 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-white border border-blue-200 shadow-2xs space-y-2.5">
                      <h5 className="text-xs font-black text-blue-950 flex items-center gap-1.5 pb-2 border-b border-blue-100">
                        <MapPin className="w-4 h-4 text-blue-600" />
                        <span>입지분석 핵심 포인트</span>
                      </h5>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {result.location.highlights.map((h, i) => (
                          <li key={i} className="flex items-start gap-1.5 leading-relaxed">
                            <span className="text-blue-600 font-black mt-0.5">•</span>
                            <span className="font-medium">{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-2xs space-y-2.5">
                      <h5 className="text-xs font-black text-emerald-950 flex items-center gap-1.5 pb-2 border-b border-emerald-100">
                        <TrendingUp className="w-4 h-4 text-emerald-600" />
                        <span>상권분석 핵심 포인트</span>
                      </h5>
                      <p className="text-xs font-semibold text-emerald-900 bg-emerald-50/80 p-2.5 rounded-lg border border-emerald-100 leading-relaxed">
                        {result.commercial.commercialTypeDesc}
                      </p>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {result.commercial.highlights.map((h, i) => (
                          <li key={i} className="flex items-start gap-1.5 leading-relaxed">
                            <span className="text-emerald-600 font-black mt-0.5">•</span>
                            <span className="font-medium">{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* 유망 추천 업종 미리보기 */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50/90 to-sky-50/80 border border-indigo-200 space-y-2.5">
                    <h5 className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <span>입지·상권 데이터 기반 추천 업종 TOP {result.commercial.recommendedIndustries.length}</span>
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {result.commercial.recommendedIndustries.map((rec, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-white border border-indigo-100 shadow-2xs space-y-1"
                        >
                          <div className="text-xs font-black text-indigo-900 flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px]">
                              추천 {idx + 1}
                            </span>
                            <span>{rec.name}</span>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{rec.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ─────────── TAB 2: 입지분석 상세 ─────────── */}
              {activeTab === 'LOCATION' && (
                <div className="space-y-4">
                  {/* 교통(지하철역) */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <Train className="w-4 h-4 text-blue-600" />
                        <span>교통 · 역세권 분석 (반경 1.5km 내)</span>
                      </h5>
                      <span className="px-2.5 py-0.5 text-[11px] font-bold bg-blue-100 text-blue-800 rounded-full">
                        {result.location.stationTier}
                      </span>
                    </div>
                    {result.location.subways.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {result.location.subways.map((s, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-xl bg-blue-50/60 border border-blue-200/80 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-black text-slate-900 truncate">{s.name}</div>
                              <div className="text-[11px] text-slate-500 truncate">{s.roadAddress || s.address}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-black text-blue-700">{s.distance}m</div>
                              <div className="text-[10px] font-bold text-slate-600">도보 {s.walkMinutes}분</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">반경 1.5km 이내 지하철역이 검색되지 않았습니다.</p>
                    )}
                  </div>

                  {/* 생활/의료/편의 인프라 그리드 */}
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
                    <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <HeartPulse className="w-4 h-4 text-rose-600" />
                      <span>생활 · 의료 · 편의 인프라 (반경 {result.radius}m 기준)</span>
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        { item: result.location.marts, icon: ShoppingBag, color: 'text-emerald-600', note: '반경 1km' },
                        { item: result.location.conveniences, icon: Store, color: 'text-blue-600' },
                        { item: result.location.hospitals, icon: HeartPulse, color: 'text-rose-600' },
                        { item: result.location.pharmacies, icon: HeartPulse, color: 'text-pink-600' },
                        { item: result.location.banks, icon: Landmark, color: 'text-indigo-600' },
                        { item: result.location.publicOffices, icon: Building2, color: 'text-slate-700', note: '반경 800m+' },
                        { item: result.location.parkings, icon: Car, color: 'text-sky-600' },
                        { item: result.location.academies, icon: GraduationCap, color: 'text-violet-600' },
                      ].map(({ item, icon: Icon, color, note }) => (
                        <div key={item.code} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                            <span className="flex items-center gap-1">
                              <Icon className={`w-3.5 h-3.5 ${color}`} />
                              {item.label}
                            </span>
                            {note && <span className="text-[10px] text-slate-400">{note}</span>}
                          </div>
                          <div className="text-lg font-black text-slate-900">{item.totalCount}개</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {item.nearest
                              ? `최인접: ${item.nearest.name} (${item.nearest.distance}m)`
                              : '반경 내 없음'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 학군 & 배후 아파트 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
                      <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 text-emerald-600" />
                        <span>인근 초·중·고교 (반경 1km)</span>
                      </h5>
                      {result.location.schools.length > 0 ? (
                        <div className="space-y-1.5">
                          {result.location.schools.slice(0, 7).map((sc, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-100"
                            >
                              <span className="font-bold text-slate-800 truncate">{sc.name}</span>
                              <span className="text-[11px] font-bold text-emerald-700 shrink-0 ml-2">
                                {sc.distance}m (도보 {sc.walkMinutes}분)
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">반경 1km 이내 초·중·고교가 검색되지 않았습니다.</p>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-2.5">
                      <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-indigo-600" />
                        <span>배후 아파트 주거단지</span>
                      </h5>
                      {result.location.apartments.length > 0 ? (
                        <div className="space-y-1.5">
                          {result.location.apartments.map((apt, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-100"
                            >
                              <span className="font-bold text-slate-800 truncate">{apt.name}</span>
                              <span className="text-[11px] font-bold text-indigo-700 shrink-0 ml-2">
                                {apt.distance}m (도보 {apt.walkMinutes}분)
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">인근 주요 아파트 단지 정보가 적습니다.</p>
                      )}
                    </div>
                  </div>

                  {/* 브이월드 토지/도시계획 현황 */}
                  <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                    <h5 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <Landmark className="w-4 h-4 text-amber-700" />
                      <span>토지 · 도시계획 입지 정보 (브이월드 실시간)</span>
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                      {[
                        { k: '용도지역', v: result.location.landContext.zoningArea || '-' },
                        { k: '지목', v: result.location.landContext.landCategory || '-' },
                        { k: '토지이용상황', v: result.location.landContext.landUseStatus || '-' },
                        { k: '도로접면', v: result.location.landContext.roadAccess || '-' },
                        {
                          k: '공시지가 (㎡당)',
                          v: result.location.landContext.officialPricePerSqm
                            ? `${result.location.landContext.officialPricePerSqm.toLocaleString()}원`
                            : '-',
                        },
                        {
                          k: '평당 공시지가',
                          v: result.location.landContext.officialPricePerPyeong
                            ? `약 ${Math.round(
                                result.location.landContext.officialPricePerPyeong / 10000
                              ).toLocaleString()}만원`
                            : '-',
                        },
                      ].map((row) => (
                        <div key={row.k} className="p-2.5 rounded-xl bg-white border border-amber-200/80">
                          <div className="text-[10px] font-semibold text-amber-800">{row.k}</div>
                          <div className="text-xs font-black text-slate-900 mt-0.5 break-keep">{row.v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ─────────── TAB 3: 상권분석 상세 ─────────── */}
              {activeTab === 'COMMERCIAL' && (
                <div className="space-y-4">
                  {/* 공식 주요상권 & 총 점포수 */}
                  <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-2xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h5 className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                        <Store className="w-4 h-4 text-emerald-600" />
                        <span>소상공인시장진흥공단(SEMAS) · 카카오 상권 현황</span>
                      </h5>
                      <span className="px-2.5 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                        반경 {result.radius}m 총 {result.commercial.totalStoreCount.toLocaleString()}개소
                      </span>
                    </div>

                    {result.commercial.majorZones.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {result.commercial.majorZones.map((z) => (
                          <div
                            key={z.zoneNo || z.zoneName}
                            className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900"
                          >
                            🏷️ 공식 주요상권: <strong>{z.zoneName}</strong>
                            {z.area > 0 && (
                              <span className="text-[11px] text-emerald-700 ml-1.5">
                                (면적 {z.area.toLocaleString()}㎡)
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 대분류 업종 분포 바 차트 */}
                    {result.commercial.largeCategories.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] font-bold text-slate-500">
                          업종 대분류별 점포 구성 (표본 {result.commercial.analyzedSampleCount.toLocaleString()}개소 분석)
                        </div>
                        <div className="space-y-2">
                          {result.commercial.largeCategories.map((cat, idx) => (
                            <div key={cat.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-slate-800">{cat.name}</span>
                                <span className="font-extrabold text-slate-900">
                                  {cat.count.toLocaleString()}개{' '}
                                  <span className="text-slate-500 font-semibold">({cat.ratio}%)</span>
                                </span>
                              </div>
                              <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${LARGE_BAR_COLORS[idx % LARGE_BAR_COLORS.length]}`}
                                  style={{ width: `${Math.max(4, Math.min(100, cat.ratio * 1.8))}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                        {[
                          { label: '음식점', val: result.commercial.kakaoFoodCount },
                          { label: '카페', val: result.commercial.kakaoCafeCount },
                          { label: '편의점', val: result.commercial.kakaoConvenienceCount },
                          { label: '학원', val: result.commercial.kakaoAcademyCount },
                          { label: '병원', val: result.commercial.kakaoHospitalCount },
                        ].map((k) => (
                          <div key={k.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                            <div className="text-[11px] text-slate-500 font-semibold">{k.label}</div>
                            <div className="text-lg font-black text-slate-900 mt-0.5">{k.val}개</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 중분류 TOP 12 세부 업종 분포 */}
                  {result.commercial.midCategories.length > 0 && (
                    <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
                      <h5 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                        <BarChart3 className="w-4 h-4 text-indigo-600" />
                        <span>세부 업종(중분류) 밀집 TOP {result.commercial.midCategories.length}</span>
                      </h5>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {result.commercial.midCategories.map((mid, idx) => (
                          <div
                            key={mid.name}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span className="w-5 h-5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-black flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="text-xs font-bold text-slate-800 truncate">{mid.name}</span>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-black text-slate-900">{mid.count}</span>
                              <span className="text-[10px] text-slate-500 ml-0.5">({mid.ratio}%)</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 경쟁 포화(주의) vs 추천/유망 업종 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2.5">
                      <h5 className="text-xs font-black text-rose-950 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>경쟁 과밀 · 차별화 주의 업종</span>
                      </h5>
                      {result.commercial.saturatedIndustries.length > 0 ? (
                        <div className="space-y-2">
                          {result.commercial.saturatedIndustries.map((s, idx) => (
                            <div key={idx} className="p-2.5 rounded-xl bg-white border border-rose-200/80 space-y-0.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-black text-rose-900">{s.name}</span>
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 rounded-full">
                                  {s.count}개 ({s.ratio}%)
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600">{s.note}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600">특정 업종의 과도한 포화 현상은 크지 않습니다.</p>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                      <h5 className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-emerald-600" />
                        <span>입지 기반 추천 · 유망 업종</span>
                      </h5>
                      <div className="space-y-2">
                        {result.commercial.recommendedIndustries.map((r, idx) => (
                          <div key={idx} className="p-2.5 rounded-xl bg-white border border-emerald-200/80 space-y-0.5">
                            <div className="text-xs font-black text-emerald-900">{r.name}</div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">{r.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ─────────── TAB 4: 카톡·블로그 요약 복사 & 다운로드 ─────────── */}
              {activeTab === 'COPY' && (
                <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-1.5">
                      {[
                        { id: 'kakao' as const, label: '💬 카톡·문자 브리핑용' },
                        { id: 'blog' as const, label: '📝 네이버 블로그·광고용' },
                        { id: 'full' as const, label: '📄 전체 정밀 리포트' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setCopyPreviewMode(m.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                            copyPreviewMode === m.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const txt =
                            copyPreviewMode === 'kakao'
                              ? result.summaries.kakaoBriefing
                              : copyPreviewMode === 'blog'
                              ? result.summaries.naverBlogSummary
                              : result.summaries.fullReportText;
                          handleCopyText(txt, copyPreviewMode);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer active:scale-95 transition-all"
                      >
                        {copiedKey === copyPreviewMode ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>복사 완료!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>현재 문구 복사</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadReport}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer active:scale-95 transition-all"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.txt 다운로드</span>
                      </button>
                    </div>
                  </div>

                  <pre className="w-full p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed max-h-[380px] overflow-y-auto">
                    {copyPreviewMode === 'kakao'
                      ? result.summaries.kakaoBriefing
                      : copyPreviewMode === 'blog'
                      ? result.summaries.naverBlogSummary
                      : result.summaries.fullReportText}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>

        {/* 하단 원클릭 복사·다운로드 액션 바 */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500 font-medium">
            {result
              ? `분석 완료 (${result.analyzedAt}) · 반경 ${result.radius === 1000 ? '1km' : `${result.radius}m`}`
              : '주소를 입력하면 입지·상권 분석 및 홍보 문구가 자동 생성됩니다.'}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {result && (
              <>
                <button
                  type="button"
                  onClick={() => handleCopyText(result.summaries.kakaoBriefing, 'kakao')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black text-amber-950 bg-amber-300 hover:bg-amber-400 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                >
                  {copiedKey === 'kakao' ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>카톡 브리핑 복사됨!</span>
                    </>
                  ) : (
                    <>
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>카톡 브리핑 복사</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyText(result.summaries.naverBlogSummary, 'blog')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                >
                  {copiedKey === 'blog' ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>블로그·광고용 복사됨!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>블로그·광고용 복사</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg shadow-2xs transition-all active:scale-95 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>리포트 다운로드(.txt)</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
