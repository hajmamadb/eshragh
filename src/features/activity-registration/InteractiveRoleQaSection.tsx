import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Compass,
  HelpCircle,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { D4StatusChip } from '../../components/ui/StatusBadge';
import { toPersianDigits } from '../../lib/normalization';
import { runInteractiveRoleQa } from '../../services/activity.service';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  InteractiveQaOption,
  InteractiveQaResolution,
  InteractiveQaResponse,
  InteractiveQaTurnMessage,
  ProfileActivityCard,
  RoleInitialRequirement,
  RoleSkillVerdict,
} from '../../types/activity';

export interface InteractiveQaFocusRequest {
  cardId?: string;
  roleName?: string;
  specialty?: string;
  triggerKey: number;
}

interface InteractiveRoleQaSectionProps {
  cards: ProfileActivityCard[];
  focusedRequest?: InteractiveQaFocusRequest | null;
  showManualSelector?: boolean;
  onReturnToDashboard: () => void;
  onApplyResolution: (payload: {
    cardId: string | null;
    resolution: InteractiveQaResolution;
    targetRole: string;
    targetSpecialty: string;
    model: string;
    history: InteractiveQaTurnMessage[];
  }) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const FALLBACK_ESHRAGH_ROLES_LIST: Array<{ name: string; shortDesc: string }> = [
  { name: 'آفرینشگر', shortDesc: 'تولید مستقیم اثر رسانه‌ای، متن، ویدئو، صوت یا گرافیک' },
  { name: 'توزیعگر', shortDesc: 'اداره کانال و صفحه، نشر هدفمند و رشد مخاطب' },
  { name: 'متفکر رسانه', shortDesc: 'تحلیل گفتمان، ایده‌پردازی و راهبرد محتوایی' },
  { name: 'پیشران', shortDesc: 'راهبری تیم، پویش‌ها و هماهنگی کنشگران' },
  { name: 'تعاملگر', shortDesc: 'گفت‌وگو با مخاطبان، اقناع و پاسخ‌گویی در فضای عمومی' },
  { name: 'سفیر', shortDesc: 'ترویج گفتمان و پیوند میان زیست‌بوم‌های جدید' },
  { name: 'مرجع پاسخ', shortDesc: 'پاسخ‌گویی تخصصی و مستند به پرسش‌ها و شبهات' },
  { name: 'فناور', shortDesc: 'توسعه ابزار دیجیتال، ربات، وب‌سایت و هوش مصنوعی' },
];

interface UncertainQueueItem {
  id: string;
  cardId: string;
  cardTitle: string;
  roleName: string;
  specialty: string;
  confidencePercent: number;
  reasonLabel: string;
}

export const InteractiveRoleQaSection: React.FC<InteractiveRoleQaSectionProps> = ({
  cards,
  focusedRequest,
  showManualSelector = true,
  onReturnToDashboard,
  onApplyResolution,
  onNotify,
}) => {
  const ESHRAGH_ROLES_LIST = getReferenceCatalogList<{ name: string; shortDesc: string }>(
    'eshragh_core_roles',
    FALLBACK_ESHRAGH_ROLES_LIST
  );
  const sectionRef = useRef<HTMLElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const [selectedCardId, setSelectedCardId] = useState<string>(cards[0]?.id || 'standalone');
  const [selectedRole, setSelectedRole] = useState<string>(
    cards[0]?.detectedRoles?.[0] || cards[0]?.detectedRole || 'آفرینشگر'
  );
  const [specialtyInput, setSpecialtyInput] = useState<string>(cards[0]?.detectedSpecialty || '');
  const [goalNoteInput, setGoalNoteInput] = useState<string>('');

  const [sessionState, setSessionState] = useState<'idle' | 'asking' | 'resolved'>('idle');
  const [messages, setMessages] = useState<InteractiveQaTurnMessage[]>([]);
  const [currentTurn, setCurrentTurn] = useState<number>(0);
  const [currentResponse, setCurrentResponse] = useState<InteractiveQaResponse | null>(null);
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [showOptionalNote, setShowOptionalNote] = useState<boolean>(false);
  const [turnExtraNote, setTurnExtraNote] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedOnce, setAppliedOnce] = useState<boolean>(false);

  // Sync default card when cards list changes
  useEffect(() => {
    if (selectedCardId !== 'standalone' && !cards.some((c) => c.id === selectedCardId)) {
      const fallback = cards[0];
      setSelectedCardId(fallback?.id || 'standalone');
      if (fallback) {
        setSelectedRole(fallback.detectedRoles?.[0] || fallback.detectedRole || 'آفرینشگر');
        setSpecialtyInput(fallback.detectedSpecialty || '');
      }
    }
  }, [cards, selectedCardId]);

  // Discover uncertain / pending items across existing profile cards
  const uncertainQueue = useMemo<UncertainQueueItem[]>(() => {
    const items: UncertainQueueItem[] = [];
    const seen = new Set<string>();

    for (const card of cards) {
      const cardConfidence =
        typeof card.aiConfidencePercent === 'number'
          ? card.aiConfidencePercent
          : card.aiConfidence === 'high'
          ? 92
          : card.aiConfidence === 'medium'
          ? 76
          : 62;

      for (const v of card.roleSkillVerdicts || []) {
        if (v.status === 'user_claimed_needs_docs' || v.confidencePercent < 90) {
          const key = `${card.id}::${v.name}`;
          if (!seen.has(key)) {
            seen.add(key);
            items.push({
              id: key,
              cardId: card.id,
              cardTitle: card.title,
              roleName: v.itemType === 'role' ? v.name : card.detectedRole || 'آفرینشگر',
              specialty: card.detectedSpecialty || v.name,
              confidencePercent: Math.min(89, v.confidencePercent || cardConfidence),
              reasonLabel:
                v.status === 'user_claimed_needs_docs'
                  ? 'نیازمند تکمیل شواهد یا ارسال مستندات'
                  : 'اطمینان هوش مصنوعی زیر ۹۰٪',
            });
          }
        }
      }

      const unverifiedEnvs = card.environments.filter((e) => e.verificationStatus !== 'verified');
      if (cardConfidence < 90 || unverifiedEnvs.length > 0) {
        const primaryRole = card.detectedRoles?.[0] || card.detectedRole || 'آفرینشگر';
        const key = `${card.id}::${primaryRole}`;
        if (!seen.has(key)) {
          seen.add(key);
          items.push({
            id: key,
            cardId: card.id,
            cardTitle: card.title,
            roleName: primaryRole,
            specialty: card.detectedSpecialty || 'تخصص رسانه‌ای',
            confidencePercent: Math.min(89, cardConfidence),
            reasonLabel:
              cardConfidence < 90
                ? 'اطمینان فعلی کمتر از ۹۰٪'
                : 'نقش در انتظار احراز قطعی',
          });
        }
      }
    }

    return items.slice(0, 6);
  }, [cards]);

  const activeCard = useMemo(
    () => (selectedCardId === 'standalone' ? null : cards.find((c) => c.id === selectedCardId) || null),
    [cards, selectedCardId]
  );

  // Scroll smoothly when an external caller triggers focus on a specific role/card
  useEffect(() => {
    if (!focusedRequest) return;
    if (focusedRequest.cardId && cards.some((c) => c.id === focusedRequest.cardId)) {
      setSelectedCardId(focusedRequest.cardId);
    }
    if (focusedRequest.roleName) {
      setSelectedRole(focusedRequest.roleName);
    }
    if (focusedRequest.specialty !== undefined) {
      setSpecialtyInput(focusedRequest.specialty);
    }
    setSessionState('idle');
    setMessages([]);
    setCurrentResponse(null);
    setCurrentTurn(0);
    setSelectedOptionIds([]);
    setErrorMsg(null);
    setAppliedOnce(false);

    setTimeout(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }, [focusedRequest, cards]);

  // Keep latest message visible when new turn arrives
  useEffect(() => {
    if (messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, sessionState]);

  const buildCardContextPayload = (card: ProfileActivityCard | null) => {
    if (!card) return undefined;
    return {
      title: card.title,
      summary: card.summary,
      detectedRoles:
        card.detectedRoles && card.detectedRoles.length > 0
          ? card.detectedRoles
          : [card.detectedRole],
      detectedSpecialty: card.detectedSpecialty,
      detectedTendency: card.detectedTendency,
      detectedSkills: card.detectedSkills,
      contentTopics: card.contentTopics,
      links: card.environments.map((e) => e.url),
      currentConfidencePercent: card.aiConfidencePercent ?? 74,
      existingVerdicts: (card.roleSkillVerdicts || []).map((v) => ({
        itemType: v.itemType,
        name: v.name,
        status: v.status,
        confidencePercent: v.confidencePercent,
      })),
    };
  };

  const startSession = async (override?: {
    cardId?: string;
    roleName?: string;
    specialty?: string;
  }) => {
    const targetCardId = override?.cardId ?? selectedCardId;
    const targetCard =
      targetCardId === 'standalone'
        ? null
        : cards.find((c) => c.id === targetCardId) || null;
    const roleToUse = override?.roleName ?? selectedRole;
    const specToUse = (override?.specialty ?? specialtyInput).trim();

    if (override?.cardId) setSelectedCardId(override.cardId);
    if (override?.roleName) setSelectedRole(override.roleName);
    if (override?.specialty !== undefined) setSpecialtyInput(override.specialty);

    setErrorMsg(null);
    setAppliedOnce(false);
    setSelectedOptionIds([]);
    setTurnExtraNote('');
    setShowOptionalNote(false);
    setIsLoading(true);

    const res = await runInteractiveRoleQa({
      cardContext: buildCardContextPayload(targetCard),
      targetRole: roleToUse,
      targetSpecialty: specToUse || undefined,
      userGoalNote: goalNoteInput.trim() || undefined,
      history: [],
      turnNumber: 0,
    });

    setIsLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      onNotify('error', 'خطا در شروع پرسش و پاسخ هوشمند', res.error);
      return;
    }

    const aiMsg: InteractiveQaTurnMessage = {
      id: `qa-ai-0-${Date.now()}`,
      sender: 'ai',
      text: res.data.aiMessage,
      targetItemType: res.data.targetItemType,
      targetItemName: res.data.targetItemName,
      targetItemDefinition: res.data.targetItemDefinition,
      uncertaintyReason: res.data.uncertaintyReason,
      confidencePercent: res.data.currentConfidencePercent,
      createdAt: new Date().toISOString(),
    };

    setMessages([aiMsg]);
    setCurrentResponse(res.data);
    setCurrentTurn(1);
    setSessionState(res.data.sessionStatus === 'resolved' ? 'resolved' : 'asking');
  };

  const handleSelectOption = (opt: InteractiveQaOption, multiSelect: boolean) => {
    setErrorMsg(null);
    setSelectedOptionIds((prev) => {
      if (multiSelect) {
        return prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id];
      }
      return [opt.id];
    });
  };

  const handleSubmitTurnAnswer = async () => {
    if (!currentResponse?.nextQuestion) return;
    const pickedOptions = currentResponse.nextQuestion.options.filter((o) =>
      selectedOptionIds.includes(o.id)
    );

    if (pickedOptions.length === 0) {
      setErrorMsg('لطفاً حداقل یک گزینه را برای ادامه پرسش و پاسخ انتخاب کنید.');
      return;
    }

    const combinedLabel = pickedOptions.map((o) => o.label).join(' · ');
    const primaryAction =
      pickedOptions.find((o) => o.claimAction === 'confirm_claim')?.claimAction ||
      pickedOptions.find((o) => o.claimAction === 'deny_claim')?.claimAction ||
      'clarify';

    const userMsg: InteractiveQaTurnMessage = {
      id: `qa-user-${currentTurn}-${Date.now()}`,
      sender: 'user',
      text: combinedLabel,
      selectedOptionLabel: combinedLabel,
      claimAction: primaryAction,
      targetItemType: currentResponse.targetItemType,
      targetItemName: currentResponse.targetItemName,
      extraNote: turnExtraNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSelectedOptionIds([]);
    setTurnExtraNote('');
    setShowOptionalNote(false);
    setErrorMsg(null);
    setIsLoading(true);

    const res = await runInteractiveRoleQa({
      cardContext: buildCardContextPayload(activeCard),
      targetRole: selectedRole,
      targetSpecialty: specialtyInput.trim() || undefined,
      userGoalNote: goalNoteInput.trim() || undefined,
      history: nextHistory,
      turnNumber: currentTurn,
    });

    setIsLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error);
      onNotify('error', 'خطا در تحلیل پاسخ', res.error);
      return;
    }

    const aiMsg: InteractiveQaTurnMessage = {
      id: `qa-ai-${currentTurn}-${Date.now()}`,
      sender: 'ai',
      text: res.data.aiMessage,
      targetItemType: res.data.targetItemType,
      targetItemName: res.data.targetItemName,
      targetItemDefinition: res.data.targetItemDefinition,
      uncertaintyReason: res.data.uncertaintyReason,
      confidencePercent: res.data.currentConfidencePercent,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, aiMsg]);
    setCurrentResponse(res.data);
    setCurrentTurn((prev) => prev + 1);
    setSessionState(res.data.sessionStatus === 'resolved' ? 'resolved' : 'asking');
  };

  const handleResetSession = () => {
    setSessionState('idle');
    setMessages([]);
    setCurrentResponse(null);
    setCurrentTurn(0);
    setSelectedOptionIds([]);
    setTurnExtraNote('');
    setShowOptionalNote(false);
    setErrorMsg(null);
    setAppliedOnce(false);
  };

  const handleCommitResolution = () => {
    if (!currentResponse?.resolution) return;
    onApplyResolution({
      cardId: activeCard ? activeCard.id : null,
      resolution: currentResponse.resolution,
      targetRole: selectedRole,
      targetSpecialty: specialtyInput.trim() || currentResponse.resolution.detectedSpecialty,
      model: currentResponse.model,
      history: messages,
    });
    setAppliedOnce(true);
  };

  const liveConfidence = currentResponse?.currentConfidencePercent ?? 0;

  return (
    <section
      ref={sectionRef}
      aria-labelledby="interactive-qa-heading"
      className="rounded-[16px] border border-ui-border bg-brand-surface p-4 space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-ui-border pb-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 shrink-0 text-brand-tertiary" />
            <h2
              id="interactive-qa-heading"
              className="text-sm font-bold text-brand-primary text-balance"
            >
              پرسش و پاسخ تعاملی احراز نقش و تخصص
            </h2>
          </div>
          <p className="text-[11px] font-normal text-status-gray">
            رفع موارد عدم قطعیت زیر ۹۰٪ با گفت‌وگوی گام‌به‌گام هوشمند و انتخاب گزینه‌ای
          </p>
        </div>

        {sessionState !== 'idle' && (
          <button
            type="button"
            onClick={handleResetSession}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-[8px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>جلسه جدید</span>
          </button>
        )}
      </div>

      {sessionState === 'idle' && !showManualSelector && uncertainQueue.length === 0 && (
        <div className="rounded-[12px] bg-ui-subtle p-3 text-xs text-status-gray">
          موردی برای رفع ابهام در پرونده وجود ندارد. برای ارزیابی نقش جدید، ابزار نقش را از داشبورد
          باز کنید.
        </div>
      )}

      {/* =====================================================================
          STATE 1: IDLE — Select Uncertain Case or Target Role/Specialty
         ===================================================================== */}
      {sessionState === 'idle' && (uncertainQueue.length > 0 || showManualSelector) && (
        <div className="space-y-4">
          {/* Discovered Uncertain Roles/Activities Queue */}
          {uncertainQueue.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-brand-primary">
                  موارد دارای عدم قطعیت در پرونده شما
                </span>
                <span className="text-[11px] font-medium text-status-gray tabular-nums">
                  {toPersianDigits(uncertainQueue.length)} مورد
                </span>
              </div>

              <div className="divide-y divide-ui-border rounded-[12px] border border-ui-border bg-ui-subtle px-3">
                {uncertainQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                        <span>نقش «{item.roleName}»</span>
                        <span aria-hidden="true" className="text-status-gray font-normal">
                          ·
                        </span>
                        <span className="truncate font-medium text-brand-text">
                          {item.specialty}
                        </span>
                      </div>
                      <div className="text-[11px] font-normal text-status-gray truncate">
                        {item.cardTitle} · {item.reasonLabel} · اطمینان فعلی{' '}
                        <span className="font-bold text-brand-primary tabular-nums">
                          {toPersianDigits(item.confidencePercent)}٪
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() =>
                        startSession({
                          cardId: item.cardId,
                          roleName: item.roleName,
                          specialty: item.specialty,
                        })
                      }
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-brand-primary px-3.5 text-xs font-bold text-brand-surface hover:opacity-95 transition-opacity duration-200 disabled:opacity-60 whitespace-nowrap"
                    >
                      {isLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>شروع رفع ابهام</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Custom / Direct Role & Specialty Selector */}
          {showManualSelector && (
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3.5 space-y-3.5">
            <div className="text-xs font-bold text-brand-primary">
              {uncertainQueue.length > 0
                ? 'یا انتخاب دستی نقش و تخصص برای مصاحبه هوشمند'
                : 'انتخاب نقش و تخصص برای ارزیابی و احراز تعاملی'}
            </div>

            {/* Activity Card Selector (if user has cards) */}
            {cards.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="qa-card-selector"
                  className="block text-[11px] font-bold text-brand-primary"
                >
                  فعالیت مرتبط در پرونده
                </label>
                <select
                  id="qa-card-selector"
                  value={selectedCardId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCardId(nextId);
                    const found = cards.find((c) => c.id === nextId);
                    if (found) {
                      setSelectedRole(found.detectedRoles?.[0] || found.detectedRole || 'آفرینشگر');
                      setSpecialtyInput(found.detectedSpecialty || '');
                    }
                  }}
                  className="min-h-[46px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-medium text-brand-text"
                >
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.title} ({card.detectedRole})
                    </option>
                  ))}
                  <option value="standalone">ارزیابی مستقل نقش و تخصص جدید</option>
                </select>
              </div>
            )}

            {/* 8 Official Eshragh Roles Selector Grid */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-brand-primary">نقش مورد بررسی</span>
                <span className="text-status-gray">یک گزینه را لمس کنید</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ESHRAGH_ROLES_LIST.map((role) => {
                  const isActive = selectedRole === role.name;
                  return (
                    <button
                      key={role.name}
                      type="button"
                      onClick={() => setSelectedRole(role.name)}
                      aria-pressed={isActive}
                      className={`flex min-h-[44px] flex-col items-start justify-center rounded-[10px] border px-3 py-2 text-start transition-colors duration-200 ${
                        isActive
                          ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                          : 'border-ui-border-strong bg-brand-surface text-brand-text hover:border-brand-primary/50'
                      }`}
                    >
                      <span className="text-xs font-bold leading-snug">{role.name}</span>
                      <span className="mt-0.5 text-[10px] font-normal text-status-gray line-clamp-1">
                        {role.shortDesc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Specialty Focus */}
            <div className="space-y-1.5">
              <label
                htmlFor="qa-specialty-input"
                className="block text-[11px] font-bold text-brand-primary"
              >
                حوزه تخصصی یا گرایش مورد ادعا{' '}
                <span className="font-normal text-status-gray">(اختیاری)</span>
              </label>
              <input
                id="qa-specialty-input"
                type="text"
                value={specialtyInput}
                onChange={(e) => setSpecialtyInput(e.target.value)}
                placeholder="مثلاً: مستندسازی، پادکست معارفی، پاسخ به شبهات، مدیریت کانال ایتا"
                className="min-h-[46px] w-full rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text placeholder:text-status-gray/60"
              />
            </div>

            {selectedCardId === 'standalone' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="qa-goal-note"
                  className="block text-[11px] font-bold text-brand-primary"
                >
                  شرح کوتاه فعالیت یا سابقه مرتبط{' '}
                  <span className="font-normal text-status-gray">(اختیاری)</span>
                </label>
                <textarea
                  id="qa-goal-note"
                  rows={2}
                  value={goalNoteInput}
                  onChange={(e) => setGoalNoteInput(e.target.value)}
                  placeholder="چند کلمه درباره نوع فعالیت یا خروجی‌های خود بنویسید تا پرسش‌ها دقیق‌تر شوند..."
                  className="w-full rounded-[10px] border border-ui-border-strong bg-brand-surface p-2.5 text-xs text-brand-text placeholder:text-status-gray/60"
                />
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={isLoading}
              onClick={() => startSession()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال آماده‌سازی پرسش نخست...</span>
                </>
              ) : (
                <>
                  <Bot className="h-4 w-4" />
                  <span>شروع پرسش و پاسخ تعاملی هوش مصنوعی</span>
                </>
              )}
            </button>
          </div>
          )}
        </div>
      )}

      {/* =====================================================================
          STATE 2 & 3: ACTIVE INTERACTIVE Q&A THREAD + DEFINITIVE RESOLUTION
         ===================================================================== */}
      {sessionState !== 'idle' && currentResponse && (
        <div className="motion-enter space-y-4">
          {/* Live Certainty Meter toward 90% Threshold */}
          <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck
                  className={`h-4 w-4 shrink-0 ${
                    liveConfidence >= 90 ? 'text-status-green' : 'text-brand-tertiary'
                  }`}
                />
                <span className="font-bold text-brand-primary truncate">
                  ارزیابی {currentResponse.targetItemType === 'specialty' ? 'تخصص' : currentResponse.targetItemType === 'skill' ? 'مهارت' : 'نقش'} «{currentResponse.targetItemName}»
                </span>
              </div>
              <span className="shrink-0 text-xs font-bold text-brand-primary tabular-nums">
                اطمینان {toPersianDigits(liveConfidence)}٪
              </span>
            </div>

            {/* Progress Track with 90% Cutoff Marker */}
            <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-brand-surface border border-ui-border">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  liveConfidence >= 90 ? 'bg-status-green' : 'bg-brand-tertiary'
                }`}
                style={{ width: `${Math.min(100, Math.max(8, liveConfidence))}%` }}
              />
              {/* 90% threshold notch (RTL right-to-left => 90% from start = inset-inline-start 90%) */}
              <div
                title="آستانه قطعیت ۹۰٪"
                className="absolute inset-y-0 start-[90%] w-0.5 bg-brand-gold"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-status-gray">
              <span>
                {sessionState === 'resolved'
                  ? 'گفت‌وگو به تصمیم قطعی رسید'
                  : `نوبت ${toPersianDigits(currentTurn)} · در حال تکمیل شواهد`}
              </span>
              <span className="font-medium text-brand-primary tabular-nums">
                آستانه احراز مستقیم: ۹۰٪
              </span>
            </div>
          </div>

          {/* Official Definition Reference Card */}
          {currentResponse.targetItemDefinition && (
            <div className="rounded-[12px] border border-ui-border bg-ui-primary-soft/50 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-primary">
                <BookOpen className="h-3.5 w-3.5 text-brand-tertiary shrink-0" />
                <span>
                  تعریف رسمی {currentResponse.targetItemType === 'specialty' ? 'تخصص' : currentResponse.targetItemType === 'skill' ? 'مهارت' : 'نقش'} «{currentResponse.targetItemName}»
                </span>
              </div>
              <p className="text-[11px] font-normal text-brand-text leading-relaxed">
                {currentResponse.targetItemDefinition}
              </p>
            </div>
          )}

          {/* Dialogue History Thread */}
          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pe-1">
            {messages.map((msg) => {
              const isAi = msg.sender === 'ai';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isAi ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-[14px] px-3.5 py-2.5 text-xs leading-relaxed space-y-1.5 ${
                      isAi
                        ? 'border border-ui-border bg-ui-subtle text-brand-text'
                        : 'bg-brand-primary text-brand-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[10px]">
                      <span
                        className={`font-bold ${
                          isAi ? 'text-brand-primary' : 'text-brand-surface/85'
                        }`}
                      >
                        {isAi ? 'تحلیلگر هوشمند اشراق' : 'پاسخ شما'}
                      </span>
                      {isAi && typeof msg.confidencePercent === 'number' && (
                        <span className="font-medium text-status-gray tabular-nums">
                          اطمینان {toPersianDigits(msg.confidencePercent)}٪
                        </span>
                      )}
                    </div>

                    <p className="font-normal">{msg.text}</p>

                    {isAi && msg.uncertaintyReason && sessionState === 'asking' && (
                      <p className="pt-1 border-t border-ui-border text-[11px] text-status-gray">
                        <strong className="font-bold text-brand-primary">علت عدم قطعیت: </strong>
                        {msg.uncertaintyReason}
                      </p>
                    )}

                    {!isAi && msg.extraNote && (
                      <p className="pt-1 border-t border-brand-surface/20 text-[11px] text-brand-surface/90">
                        توضیح تکمیلی: {msg.extraNote}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-[14px] border border-ui-border bg-ui-subtle px-3.5 py-2.5 text-xs text-status-gray">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-tertiary" />
                  <span>در حال ارزیابی پاسخ و محاسبه درصد اطمینان...</span>
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Active Question Choice Deck (When Asking) */}
          {sessionState === 'asking' && currentResponse.nextQuestion && (
            <div className="rounded-[14px] border border-ui-border-strong bg-brand-surface p-3.5 space-y-3">
              <div className="flex items-start gap-2">
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-tertiary" />
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs font-bold text-brand-primary leading-relaxed">
                    {currentResponse.nextQuestion.question}
                  </h3>
                  <p className="text-[11px] font-normal text-status-gray">
                    {currentResponse.nextQuestion.multiSelect
                      ? 'می‌توانید یک یا چند گزینه را انتخاب کنید'
                      : 'با لمس یک گزینه پاسخ دهید (بدون نیاز به تایپ)'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {currentResponse.nextQuestion.options.map((opt) => {
                  const isSelected = selectedOptionIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLoading}
                      onClick={() =>
                        handleSelectOption(opt, Boolean(currentResponse.nextQuestion?.multiSelect))
                      }
                      aria-pressed={isSelected}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[12px] border px-3 py-2.5 text-start transition-colors duration-200 disabled:opacity-60 ${
                        isSelected
                          ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                          : 'border-ui-border-strong bg-ui-subtle text-brand-text hover:border-brand-primary/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-snug">{opt.label}</div>
                        {opt.hint && (
                          <div className="mt-0.5 text-[11px] font-normal text-status-gray">
                            {opt.hint}
                          </div>
                        )}
                      </div>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-brand-primary bg-brand-primary text-brand-surface'
                            : 'border-ui-border-strong bg-brand-surface'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Optional 1-line note expander */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowOptionalNote((prev) => !prev)}
                  className="text-[11px] font-bold text-brand-tertiary hover:underline"
                >
                  {showOptionalNote
                    ? 'بستن توضیح تکمیلی'
                    : '+ افزودن شاهد یا توضیح کوتاه (اختیاری)'}
                </button>

                {showOptionalNote && (
                  <input
                    type="text"
                    value={turnExtraNote}
                    onChange={(e) => setTurnExtraNote(e.target.value)}
                    placeholder="مثلاً: لینک یک نمونه‌کار یا اشاره به تعداد آثار تولیدی..."
                    className="min-h-[44px] w-full rounded-[10px] border border-ui-border-strong bg-ui-subtle px-3 text-xs text-brand-text placeholder:text-status-gray/60"
                  />
                )}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[10px] border border-status-red/30 bg-ui-red-soft px-3 py-2 text-xs font-medium text-status-red"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isLoading || selectedOptionIds.length === 0}
                onClick={handleSubmitTurnAnswer}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>در حال پردازش پاسخ...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>ارسال پاسخ و ادامه ارزیابی</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Definitive Resolution Card (When Resolved) */}
          {sessionState === 'resolved' && currentResponse.resolution && (
            <div className="rounded-[14px] border border-brand-primary/30 bg-ui-primary-soft/40 p-3.5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                  <Award className="h-4 w-4 text-brand-gold" />
                  <span>نتیجه قطعی پرسش و پاسخ هوشمند</span>
                </span>
                <D4StatusChip
                  status={
                    currentResponse.resolution.verdicts.some((v) => v.status === 'confirmed_ai')
                      ? 'green'
                      : currentResponse.resolution.verdicts.some(
                          (v) => v.status === 'user_claimed_needs_docs'
                        )
                      ? 'yellow'
                      : 'red'
                  }
                  label={
                    currentResponse.resolution.verdicts.some((v) => v.status === 'confirmed_ai')
                      ? `قطعی · ${toPersianDigits(currentResponse.resolution.finalConfidencePercent)}٪`
                      : currentResponse.resolution.verdicts.some(
                          (v) => v.status === 'user_claimed_needs_docs'
                        )
                      ? 'نیازمند مستندات در داشبورد'
                      : 'عدم احراز قطعی'
                  }
                  compact
                />
              </div>

              <p className="text-xs font-normal text-brand-text leading-relaxed">
                {currentResponse.resolution.summary}
              </p>

              {/* Resolved Role / Specialty / Tendency / Skills Summary */}
              <div className="rounded-[10px] border border-ui-border bg-brand-surface p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-status-gray">نقش‌های مصوب</span>
                  <span className="font-bold text-brand-primary text-end">
                    {currentResponse.resolution.detectedRoles.length > 0
                      ? currentResponse.resolution.detectedRoles.join(' · ')
                      : 'نقشی احراز نشد'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2">
                  <span className="text-status-gray">تخصص قطعی</span>
                  <span className="font-bold text-brand-primary text-end">
                    {currentResponse.resolution.detectedSpecialty}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-ui-border pt-2">
                  <span className="inline-flex items-center gap-1 text-status-gray">
                    <Compass className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>گرایش</span>
                  </span>
                  <span className="font-bold text-brand-text text-end">
                    {currentResponse.resolution.detectedTendency}
                  </span>
                </div>
                {currentResponse.resolution.detectedSkills.length > 0 && (
                  <div className="border-t border-ui-border pt-2 text-[11px] text-status-gray">
                    <span className="font-bold text-brand-primary">مهارت‌ها: </span>
                    <span>{currentResponse.resolution.detectedSkills.join(' · ')}</span>
                  </div>
                )}
              </div>

              {/* Individual Verdicts */}
              <div className="space-y-2">
                {currentResponse.resolution.verdicts.map((v: RoleSkillVerdict) => {
                  const isConfirmed = v.status === 'confirmed_ai';
                  const isDocs = v.status === 'user_claimed_needs_docs';
                  return (
                    <div
                      key={v.id}
                      className={`rounded-[10px] border p-2.5 space-y-1 ${
                        isConfirmed
                          ? 'border-status-green/30 bg-ui-green-soft/60'
                          : isDocs
                          ? 'border-status-yellow/45 bg-ui-yellow-soft/55'
                          : 'border-status-red/30 bg-ui-red-soft/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary">
                          {isConfirmed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-status-green shrink-0" />
                          ) : isDocs ? (
                            <AlertCircle className="h-3.5 w-3.5 text-brand-gold shrink-0" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-status-red shrink-0" />
                          )}
                          <span>
                            {v.itemType === 'role' ? 'نقش' : 'مهارت'} «{v.name}»
                          </span>
                        </span>
                        <span className="text-[11px] font-bold text-brand-primary tabular-nums">
                          {toPersianDigits(v.confidencePercent)}٪
                        </span>
                      </div>
                      <p className="text-[11px] font-normal text-brand-text leading-relaxed">
                        {v.reasoning}
                      </p>
                      {isDocs && v.requiredDocumentHint && (
                        <p className="text-[11px] font-bold text-brand-primary">
                          مستند موردنیاز در داشبورد: {v.requiredDocumentHint}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Commit Action */}
              <button
                type="button"
                onClick={() =>
                  appliedOnce ? onReturnToDashboard() : handleCommitResolution()
                }
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-sm font-bold transition-opacity duration-200 ${
                  appliedOnce
                    ? 'bg-status-green text-brand-surface hover:opacity-90'
                    : 'bg-brand-gradient text-brand-surface hover:opacity-95'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {appliedOnce
                    ? 'نتیجه ذخیره شد؛ بازگشت به داشبورد اصلی'
                    : 'ثبت نتیجه قطعی در پرونده و داشبورد'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export function mergeQaResolutionIntoRequirements(
  existing: RoleInitialRequirement[] | undefined,
  verdicts: RoleSkillVerdict[]
): RoleInitialRequirement[] {
  const preserved = (existing || []).filter(
    (r) =>
      r.id !== 'req-qa-confirmed' &&
      r.id !== 'req-qa-docs' &&
      r.id !== 'req-qa-rejected'
  );
  const confirmed = verdicts.filter((v) => v.status === 'confirmed_ai');
  const docs = verdicts.filter((v) => v.status === 'user_claimed_needs_docs');
  const rejected = verdicts.filter((v) => v.status === 'rejected_ai');

  const additions: RoleInitialRequirement[] = [];
  if (confirmed.length > 0) {
    additions.push({
      id: 'req-qa-confirmed',
      title: `احراز قطعی در پرسش و پاسخ تعاملی (${confirmed.map((c) => c.name).join('، ')})`,
      description:
        'اطمینان هوش مصنوعی بر اساس پاسخ‌های جلسه پرسش و پاسخ تعاملی به بالای ۹۰ درصد رسید.',
      category: 'skill_proof',
      status: 'met',
      aiDecision: 'verified_ai',
      confidencePercent: Math.max(90, confirmed[0].confidencePercent),
      basis: confirmed[0].reasoning,
    });
  }
  if (docs.length > 0) {
    additions.push({
      id: 'req-qa-docs',
      title: `ارسال مستندات احراز برای «${docs.map((d) => d.name).join('، ')}» در داشبورد`,
      description:
        'کنشگر پس از مطالعه تعریف رسمی، مالکیت این عنوان را تأیید کرد و ارسال مستندات پشتیبان در داشبورد فعال شد.',
      category: 'portfolio',
      status: 'needs_action',
      aiDecision: 'requires_docs_dashboard',
      confidencePercent: Math.min(89, docs[0].confidencePercent || 78),
      basis: docs[0].reasoning,
    });
  }
  if (rejected.length > 0) {
    additions.push({
      id: 'req-qa-rejected',
      title: `عدم احراز قطعی برای «${rejected.map((r) => r.name).join('، ')}»`,
      description:
        'بر اساس گفت‌وگوی پرسش و پاسخ تعاملی، شرایط اخذ این نقش/مهارت احراز نشد.',
      category: 'content_standard',
      status: 'needs_action',
      aiDecision: 'not_eligible',
      confidencePercent: 95,
      basis: rejected[0].reasoning,
    });
  }

  return [...additions, ...preserved];
}
